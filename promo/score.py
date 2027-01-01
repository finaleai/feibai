# 宣传片的配乐与音效，全部现场合成，不用采样。
# 用法：python3 promo/score.py <cues.json> <输出.wav>
# 每拍 0.6 秒，拍号与 shots.js 的分镜对应；拍翅、点灯、落笔的时刻取自画面导出的 cues.json。
import json, sys
import numpy as np
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import fftconvolve, butter, sosfilt, lfilter, resample_poly

SR, B, BEATS = 48000, 0.6, 124
T = B * BEATS
N = int(SR * (T + 6))
rng = np.random.default_rng(20)
FEI, BAI = 28, 92                                                                  # 「飞」「白」落笔的拍号
TAU = 2 * np.pi

# ---------------------------------------------------------------- 音高
SEMI = {'C': 0, 'C#': 1, 'D': 2, 'E': 4, 'F#': 6, 'G': 7, 'A': 9, 'B': 11}


def hz(name):
    return 440.0 * 2 ** ((SEMI[name[:-1]] + 12 * (int(name[-1]) + 1) - 69) / 12)


# ---------------------------------------------------------------- 小工具
def t_(dur):
    return np.arange(int(dur * SR)) / SR


def noise(n):
    return rng.standard_normal(n)


def band(x, lo=None, hi=None, order=2):
    if lo and hi:
        return sosfilt(butter(order, [lo, hi], 'bandpass', fs=SR, output='sos'), x)
    return sosfilt(butter(order, lo or hi, 'highpass' if lo else 'lowpass', fs=SR, output='sos'), x)


def peak(x, f, db, q):
    a, w = 10 ** (db / 40), TAU * f / SR
    al = np.sin(w) / (2 * q)
    b = np.array([1 + al * a, -2 * np.cos(w), 1 - al * a])
    d = np.array([1 + al / a, -2 * np.cos(w), 1 - al / a])
    return lfilter(b / d[0], d / d[0], x)


def shelf(x, f, db):
    """f 以上整体提 db"""
    return x + (10 ** (db / 20) - 1) * band(x, f, None, 1)


def smoothstep(a, b, x):
    k = np.clip((x - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


def fade(x, a=0.003, r=0.02):
    n, m = max(1, int(a * SR)), max(1, int(r * SR))
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m)
    return x


def curve(keys, t):
    """折线包络：[(秒, 值), …]"""
    k = np.array(keys, float)
    return np.interp(t, k[:, 0], k[:, 1])


def slow(n, rate):
    """慢慢游走的随机曲线，均值 0，幅度约 1；每 rate 秒一个点"""
    m = int(n / SR / rate) + 4
    p = rng.standard_normal(m)
    x = np.linspace(0, m - 1.001, n)
    i = x.astype(int)
    f = x - i
    f = f * f * (3 - 2 * f)
    return p[i] * (1 - f) + p[i + 1] * f


# ---------------------------------------------------------------- 分轨
class Stem:
    def __init__(self, hall=0.3):
        self.x, self.hall = np.zeros((2, N), np.float32), hall

    def put(self, sig, at, gain=1.0, pan=0.0):
        """at 秒；pan −1 左 … 1 右；sig 单声道或双声道"""
        i = int(round(at * SR))
        if sig.ndim == 1:
            a = (pan + 1) * np.pi / 4
            sig = np.stack([sig * np.cos(a), sig * np.sin(a)]) * np.sqrt(2)
        j = max(0, -i)
        n = min(sig.shape[1], N - i)
        if n > j:
            self.x[:, i + j:i + n] += sig[:, j:n] * gain


# ---------------------------------------------------------------- 乐器
def string(f, dur, beta, p, cut, s0, s1, stiff, cents=None):
    """拨弦：逐个泛音相加。
    f 基频 Hz；beta 拨弦点占弦长之比，第 k 次泛音强度 ∝ |sin(πkβ)|/k^p；cut 指甲的软硬（Hz）；
    衰减率 s0 + s1·(频率/kHz)²，单位 1/秒，高音先散；stiff 弦的刚度，使泛音略微偏高"""
    n = int(dur * SR)
    t = np.arange(n) / SR
    ph = TAU * f * t if cents is None else TAU * f * np.cumsum(2 ** (cents / 1200)) / SR
    x = np.zeros(n)
    for k in range(1, 80):
        r = k * np.sqrt(1 + stiff * k * k)
        if f * r > 14000:
            break
        a = np.sin(np.pi * k * beta) / k ** p / (1 + (f * r / cut) ** 2)
        if abs(a) < 2e-4:
            continue
        d = s0 + s1 * (f * r / 1000) ** 2
        m = min(n, int(16 / d * SR))
        x[:m] += a * np.cos(r * ph[:m] + rng.uniform(-0.7, 0.7)) * (0.70 * np.exp(-d * t[:m]) + 0.30 * np.exp(-0.38 * d * t[:m]))
    return x


def knock(x, lo, hi, tau, level):
    """指甲触弦的一声"""
    q = t_(8 * tau)
    k = band(noise(len(q)), lo, hi) * np.exp(-q / tau)
    x[:len(k)] += level * np.abs(x[:4800]).max() * k / np.abs(k).max()


def guqin(note, dur=4.5, slide=0, vib=0, level=1.0):
    """琴：弦长、余韵久；slide 从低几音分滑上来（绰），vib 吟的深浅"""
    f, t = hz(note), t_(dur)
    c = None
    if slide or vib:
        c = -slide * (1 - smoothstep(0.02, 0.20, t)) + vib * np.sin(TAU * 4.6 * t) * smoothstep(0.25, 0.7, t) * np.exp(-t / 1.6)
    t60 = np.interp(f, [70, 150, 300, 600], [9.0, 7.0, 4.8, 3.2])
    x = string(f, dur, 0.17, 1.15, 2600, 6.9 / t60, 1.1, 6e-5, c)
    x += 0.35 * string(f * 1.0007, dur, 0.31, 1.3, 1800, 6.9 / t60 * 1.8, 1.4, 6e-5, c)
    x = peak(peak(peak(x, 130, 3, 1.2), 340, 2.5, 1.4), 900, 2, 1.0)
    knock(x, 110, 420, 0.016, 0.22)
    knock(x, 1500, 4800, 0.0035, 0.10)
    return fade(x, 0.0012, 0.25) * level


def pipa(note, dur=1.5, level=1.0):
    """琵琶：亮、短、颗粒分明"""
    f = hz(note)
    x = string(f, dur, 0.11, 0.80, 5200, 6.9 / np.interp(f, [150, 400, 900], [2.4, 1.6, 0.9]), 0.75, 1.2e-4)
    x = peak(peak(band(x, 140), 780, 3, 1.1), 2300, 3, 1.2)
    knock(x, 2200, 7000, 0.0025, 0.16)
    return fade(x, 0.0008, 0.12) * level


def harmonic(note, dur=4.0, level=1.0):
    """泛音：清、远"""
    f, t = hz(note), t_(dur)
    x = sum(a * np.sin(TAU * f * k * t + p) * np.exp(-t / d) for k, a, d, p in [(1, 1, 1.5, 0), (2, 0.22, 0.9, 1), (3, 0.10, 0.5, 2), (4.01, 0.03, 0.3, 0)])
    return fade(x, 0.004, 0.4) * level


def xiao(line, end=0.5):
    """箫：line 为 [(起拍, 拍数, 音名, 力度[, 倚音])…]，一口气连奏。返回 (起始秒, 声音)"""
    t0 = line[0][0] * B
    n = int(((line[-1][0] + line[-1][1]) * B - t0 + end) * SR)
    t = np.arange(n) / SR
    pitch, amp, vib = np.zeros(n), np.zeros(n), np.zeros(n)
    for i, q in enumerate(line):
        a, d, note, lv = q[0] * B - t0, q[1] * B, q[2], q[3]
        s, e = int(a * SR), n if i == len(line) - 1 else int((line[i + 1][0] * B - t0) * SR)
        pitch[s:e] = np.log2(hz(note))
        if len(q) > 4 and q[4]:                                                   # 倚音
            pitch[s:s + int(0.075 * SR)] = np.log2(hz(q[4]))
        u = t[s:e] - a
        body = (0.82 + 0.18 * np.sin(np.pi * np.clip(u / d, 0, 1))) * lv
        gap = i == len(line) - 1 or line[i + 1][0] * B - t0 - a > d + 0.02
        rel = 1 - smoothstep(d - (0.10 if gap else 0.03), d + (0.32 if gap else 0.03), u) * (1 if gap else 0.30)
        att = smoothstep(0, 0.13, u) if i == 0 or line[i - 1][0] + line[i - 1][1] < q[0] - 0.02 else 0.70 + 0.30 * smoothstep(0, 0.09, u)
        amp[s:e] = body * rel * att
        vib[s:e] = smoothstep(0.30, 0.95, u) * min(1, d / 0.9)
    k = int(0.030 * SR)
    w = np.hanning(2 * k + 1)
    w /= w.sum()
    pitch = np.convolve(np.pad(pitch, k, 'edge'), w, 'valid')
    k2 = int(0.012 * SR)
    w2 = np.hanning(2 * k2 + 1)
    w2 /= w2.sum()
    amp = np.convolve(np.pad(amp, k2, 'edge'), w2, 'valid')
    rate = 4.9 + 0.35 * slow(n, 0.7)
    v = np.sin(TAU * np.cumsum(rate) / SR) * vib
    f = 2 ** (pitch + (13 * v + 3 * slow(n, 0.25)) / 1200)
    ph = TAU * np.cumsum(f) / SR
    a2 = amp * (1 + 0.10 * v)
    air = [band(noise(n), None, c, 2) for c in (55, 80, 140)]
    air = [q / q.std() for q in air]
    x = np.sin(ph) + 0.30 * a2 * np.sin(2 * ph + 0.4) + 0.17 * a2 ** 1.5 * np.sin(3 * ph + 1.1) + 0.05 * a2 ** 2 * np.sin(4 * ph) + 0.02 * a2 ** 2 * np.sin(5 * ph)
    x += 0.085 * air[0] * np.sin(ph + 0.7) + 0.055 * air[1] * np.sin(2 * ph) + 0.030 * air[2] * np.sin(3 * ph)
    x = x * a2 + 0.016 * band(noise(n), 1200, 5200) * a2 ** 0.7
    return t0, fade(x, 0.01, 0.08)


def saw(ph, dt):
    """带限锯齿（polyBLEP）"""
    p = ph % 1.0
    y = 2 * p - 1
    a = p < dt
    u = p[a] / dt[a]
    y[a] -= u + u - u * u - 1
    b = p > 1 - dt
    u = (p[b] - 1) / dt[b]
    y[b] -= u * u + u + u + 1
    return y


BODY_F = np.array([20, 60, 110, 200, 290, 450, 620, 1000, 1500, 2300, 3200, 4500, 7000, 12000, 24000.0])
BODY_G = np.array([-26, -6, 0, 0, 3, 1.5, -2, -1, -5, -4, -3, -10, -22, -40, -60.0])


def bowed(note, dur, att=0.5, rel=0.8, bright=0.0, voices=5, spread=0.8, swell=None):
    """一组弓弦齐奏同一个音；bright 为高频增减 dB；swell(t) 可另给力度曲线"""
    n = int((dur + rel) * SR)
    t = np.arange(n) / SR
    f, out = hz(note), np.zeros((2, n))
    for i in range(voices):
        det = (i - (voices - 1) / 2) * 3.4 + rng.normal(0, 1.2)
        c = det + 5.5 * np.sin(TAU * (5.0 + rng.uniform(-0.5, 0.6)) * t + rng.uniform(0, TAU)) * smoothstep(0.2, 0.9, t) + 2.5 * slow(n, 0.35)
        fr = f * 2 ** (c / 1200)
        y = saw(np.cumsum(fr) / SR + rng.uniform(), fr / SR) * (1 + 0.10 * slow(n, 0.3))
        a = ((i / max(1, voices - 1) * 2 - 1) * spread + 1) * np.pi / 4
        out[0] += y * np.cos(a)
        out[1] += y * np.sin(a)
    m = int(2 ** np.ceil(np.log2(n + 2048)))
    fq = np.fft.rfftfreq(m, 1 / SR)
    g = np.interp(np.log(np.maximum(fq, 20)), np.log(BODY_F), BODY_G) + bright * smoothstep(np.log(500), np.log(3500), np.log(np.maximum(fq, 20)))
    out = np.fft.irfft(np.fft.rfft(out, m) * 10 ** (g / 20), m)[:, :n]
    env = smoothstep(0, att, t) * (1 - smoothstep(dur, dur + rel, t))
    if swell is not None:
        env = env * swell(t)
    return out * env / np.sqrt(voices) * 0.35


def spiccato(note, dur=0.16, level=1.0):
    """短弓，做律动的底"""
    x = bowed(note, dur, 0.012, 0.10, 2, 3, 0.5)
    t = np.arange(x.shape[1]) / SR
    return x * np.exp(-t / 0.13) * level * 1.6


def drum(f0, dur=2.2, hard=0.5, level=1.0):
    """大鼓：膜的几个振型一齐落下，音高先高后低"""
    t = t_(dur)
    drop = 1 + 0.42 * np.exp(-t / 0.022) + 0.05 * np.exp(-t / 0.18)
    x = np.zeros(len(t))
    for r, a, d in [(1, 0.80, 0.55), (1.59, 0.68, 0.34), (2.14, 0.42, 0.22), (2.30, 0.30, 0.20), (2.65, 0.18, 0.15), (3.16, 0.12, 0.10), (3.60, 0.08, 0.08)]:
        x += a * np.sin(TAU * np.cumsum(f0 * r * drop) / SR + rng.uniform(0, 0.4)) * np.exp(-t / (d * (60 / f0) ** 0.5))
    skin = band(noise(len(t)), 180, 1400 + 2600 * hard) * np.exp(-t / 0.018)
    stick = band(noise(len(t)), 1500, 6000) * np.exp(-t / 0.004)
    return fade(x + (0.5 + 0.8 * hard) * skin + 0.35 * hard * stick, 0.0006, 0.2) * level * 0.5


def rim(level=1.0):
    """鼓边"""
    t = t_(0.25)
    x = sum(a * np.sin(TAU * f * t + p) * np.exp(-t / d) for f, a, d, p in [(510, 0.8, 0.030, 0), (870, 1, 0.024, 1), (1420, 0.6, 0.016, 2), (2230, 0.35, 0.010, 0)])
    return fade(x + 0.4 * band(noise(len(t)), 1200, 7000) * np.exp(-t / 0.004), 0.0005, 0.05) * level * 0.4


def chime(f, dur=5.0, level=1.0):
    """磬：石声清越，余音长"""
    t = t_(dur)
    x = np.zeros(len(t))
    for r, a, d in [(1, 1, 1.5), (1.0017, 0.50, 1.3), (2.005, 0.24, 0.8), (2.76, 0.42, 0.5), (5.40, 0.24, 0.18), (8.93, 0.10, 0.07)]:
        if f * r < 16000:
            x += a * np.sin(TAU * f * r * t + rng.uniform(0, TAU)) * np.exp(-t / (d * (900 / f) ** 0.35))
    return fade(x, 0.002, 0.5) * level * 0.4


def temple(f, dur=11.0, level=1.0, third=1.19):
    """寺钟：低而厚，几对失谐的分音拍出嗡嗡的余韵；third 为第三分音，小三度 1.19 沉，大三度 1.26 亮"""
    t = t_(dur)
    x = np.zeros(len(t))
    for r, a, d in [(0.5, 0.70, 5.0), (0.5024, 0.35, 4.6), (1, 1, 3.8), (1.0062, 0.7, 3.6), (third, 0.30, 2.4), (1.5, 0.30, 2.0), (2.0, 0.44, 1.8), (2.013, 0.30, 1.7), (2.52, 0.18, 1.1), (2.74, 0.20, 0.9), (3.76, 0.11, 0.6), (5.1, 0.07, 0.35), (6.8, 0.04, 0.2)]:
        x += a * np.sin(TAU * f * r * t + rng.uniform(0, TAU)) * np.exp(-t / d)
    hit = band(noise(len(t)), 200, 1600) * np.exp(-t / 0.03)
    return fade(x + 0.5 * hit, 0.006, 1.5) * level * 0.3


# ---------------------------------------------------------------- 音效
def gust(dur, f0, f1, level=1.0, at=0.5, q=0.9, shape=1.0):
    """一阵风：带通噪声从 f0 走到 f1，在 at 处最响。用三段滤波交替淡入，代替连续扫频"""
    n = int(dur * SR)
    u = np.arange(n) / n
    out = np.zeros((2, n))
    K = 5
    for ch in range(2):
        x = noise(n)
        for k in range(K):
            c = f0 * (f1 / f0) ** (k / (K - 1))
            w = np.clip(1 - np.abs(u * (K - 1) - k), 0, 1)
            y = band(x, max(30, c * (1 - 0.42 / q)), min(20000, c * (1 + 0.62 / q)), 1)
            out[ch] += y / (y.std() + 1e-9) * np.sqrt(w)
    env = np.where(u < at, (u / at) ** (2 * shape), ((1 - u) / (1 - at)) ** (1.6 * shape))
    return out * env * level * 0.25


def wing(dist, amp, level=1.0):
    """拍翅：一下低闷的鼓风，远则更暗"""
    d = 0.34
    n = int(d * SR)
    u = np.arange(n) / n
    near = np.clip(16 / dist, 0.15, 1.3)
    x = noise(n)
    body = band(x, 90, 420, 1)
    air = band(x, 500, 900 + 2600 * min(1, near), 1)
    env = np.exp(-((u - 0.36) / 0.17) ** 2)
    env2 = np.exp(-((u - 0.44) / 0.12) ** 2)
    return fade(body / body.std() * env + 0.40 * near * air / air.std() * env2, 0.01, 0.04) * amp * near * level * 0.22


def ink_drop():
    """一滴墨落在纸上：气泡一响，底下一沉"""
    t = t_(1.6)
    f = 380 + 900 * (1 - np.exp(-t / 0.028))
    plop = np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.045) * smoothstep(0, 0.004, t)
    f2 = 620 + 1500 * (1 - np.exp(-(t - 0.085).clip(0) / 0.02))
    plop2 = 0.30 * np.sin(TAU * np.cumsum(f2) / SR) * np.exp(-(t - 0.085).clip(0) / 0.028) * (t > 0.085)
    low = np.sin(TAU * np.cumsum(46 + 60 * np.exp(-t / 0.05)) / SR) * np.exp(-t / 0.34)
    return fade(0.75 * plop + plop2 + 1.1 * low, 0.001, 0.2)


def brush(dur, speed, level=1.0):
    """笔锋擦过纸面：毫毛一顿一涩"""
    n = int((dur + 0.10) * SR)
    t = np.arange(n) / SR
    v = speed(np.clip(t / dur, 0, 1))
    x = noise(n)
    grain = 0.55 + 0.45 * np.clip(slow(n, 0.011), -1, 1.6)
    y = band(x, 700, 2600, 1) * v ** 0.8 * grain + 0.30 * band(x, 2600, 5200, 1) * v ** 1.6 * grain + 0.45 * band(x, 160, 700, 1) * v ** 0.6
    return fade(band(y, None, 6500, 2), 0.03, 0.09) * level * 0.5


def stamp():
    """落印：木石压在纸上"""
    t = t_(0.9)
    x = 1.2 * np.sin(TAU * np.cumsum(62 + 70 * np.exp(-t / 0.018)) / SR) * np.exp(-t / 0.13)
    x += 0.5 * np.sin(TAU * 205 * t) * np.exp(-t / 0.035) + 0.25 * np.sin(TAU * 430 * t) * np.exp(-t / 0.018)
    x += 0.7 * band(noise(len(t)), 300, 2600) * np.exp(-t / 0.010)
    return fade(x, 0.0006, 0.2)


# ================================================================ 谱
cues = {q['id']: q for q in json.load(open(sys.argv[1]))}
S = {k: Stem(h) for k, h in dict(pad=0.34, qin=0.34, pipa=0.22, flute=0.44, lead=0.40, beat=0.26, rim=0.30, chime=0.60, bell=0.55, drop=0.50, wind=0.12, wing=0.14, water=0.16, brush=0.16, stamp=0.30, swell=0.22, night=0.35).items()}


def chord(notes, a, b, gain=1.0, att=0.8, rel=1.2, bright=-2.0, swell=None, stem='pad'):
    for i, q in enumerate(notes):
        S[stem].put(bowed(q, (b - a) * B, att, rel, bright, swell=swell), a * B, gain * (1.15 if i == 0 else 1) / np.sqrt(len(notes)))


def qin(beat, note, lv=1.0, pan=-0.12, dur=4.5, **k):
    S['qin'].put(guqin(note, dur, level=lv, **k), beat * B, pan=pan)


def pip(beat, note, lv=1.0, pan=0.22):
    S['pipa'].put(pipa(note, level=lv), beat * B + rng.normal(0, 0.0035), pan=pan)


def hit(beat, f0, lv, hard=0.5, pan=0.0):
    S['beat'].put(drum(f0, hard=hard, level=lv), beat * B, pan=pan)


def roll(a, b, f0, v0, v1):
    """滚鼓：由轻渐强，重音前空一口气"""
    k = int(round((b - a) * 8)) - 2
    for i in range(k):
        hit(a + i / 8, f0, v0 + (v1 - v0) * i / max(1, k - 1), 0.35, 0.28 * (-1) ** i)


def sing(line, stem='flute', gain=1.0, pan=0.10):
    at, x = xiao(line)
    S[stem].put(x, at, gain, pan)


def violins(line, gain=1.0, bright=1.0):
    """弦乐奏旋律：每个音略微叠一点，连成一线"""
    for i, q in enumerate(line):
        S['lead'].put(bowed(q[2], q[1] * B, 0.10 if i or q[0] in (48, 58, BAI) else 0.30, 0.22 if i < len(line) - 1 else 1.0, bright, voices=6, spread=0.7), q[0] * B, gain * q[3])


# ---------- 墨（0–24 拍）：一滴墨，几声琴 ----------
S['drop'].put(ink_drop(), 1 * B)
S['swell'].put(gust(4.6, 170, 620, 0.55, at=0.62, q=0.7), 1.1 * B)                      # 墨洇开
qin(1.12, 'D2', 0.75, 0, 7.5)
chord(['D2', 'A2'], 2, 13, 0.62, 3.2, 2.0, -9)
for b, n_, v in [(3.5, 'A4', 0.55), (4.25, 'D5', 0.60), (5, 'A5', 0.38)]:
    S['chime'].put(harmonic(n_, 4, v), b * B, 0.34, 0.25)
for b, n_, v, k in [(6.5, 'A3', 0.95, dict(slide=200)), (7.25, 'B3', 0.70, {}), (7.75, 'D4', 0.85, dict(vib=22)), (9, 'E4', 0.90, dict(slide=200, vib=26)), (10.25, 'D4', 0.62, {}), (10.75, 'B3', 0.62, {}), (11.25, 'A3', 0.80, dict(vib=18))]:
    qin(b, n_, v, **k)
qin(9, 'D3', 0.55)

TH1 = [(0, 1.5, 'A4', 0.80), (1.5, 0.5, 'B4', 0.72), (2, 2, 'D5', 0.95, 'B4'), (4, 1, 'E5', 1.0), (5, 0.5, 'D5', 0.85), (5.5, 0.5, 'B4', 0.78), (6, 2, 'A4', 0.85, 'B4')]
shift = lambda line, b, k=1.0: [(q[0] + b, q[1], q[2], q[3] * k, *q[4:]) for q in line]
sing(shift(TH1, 12, 0.92))
chord(['D2', 'A2', 'D3'], 12, 16, 0.62, 1.2, 1.0, -8)
chord(['B1', 'F#2', 'D3'], 16, 20, 0.62, 0.8, 1.0, -8)
for b, n_, v in [(12, 'D3', 0.8), (12.5, 'A3', 0.5), (13, 'D4', 0.55), (14, 'E4', 0.45), (14.5, 'A3', 0.45), (15, 'D4', 0.45), (16, 'B2', 0.8), (16.5, 'F#3', 0.5), (17, 'B3', 0.55), (18, 'D4', 0.5), (18.5, 'F#3', 0.42), (19, 'B3', 0.48)]:
    qin(b, n_, v)
# 贴水（20–24）：轮指由疏到密
sing([(20, 1, 'F#4', 0.72), (21, 1, 'A4', 0.80), (22, 1.5, 'B4', 0.92), (23.5, 0.5, 'A4', 0.80)])
chord(['G2', 'D3', 'A3'], 20, 24, 0.70, 0.5, 0.8, -5, lambda t: 0.6 + 0.4 * smoothstep(0, 2.4, t))
qin(20, 'G2', 0.9)
for i in range(16):
    pip(20 + i / 4, ['G3', 'D4', 'A3', 'B3', 'G3', 'D4', 'A3', 'E4', 'A3', 'D4', 'B3', 'E4', 'A3', 'E4', 'B3', 'F#4'][i], 0.30 + 0.030 * i, 0.3 - 0.04 * i)
hit(20, 62, 0.45, 0.2)
hit(22, 62, 0.50, 0.2)
hit(23, 78, 0.42, 0.3)
hit(23.5, 78, 0.50, 0.3)

# ---------- 「飞」（24–32）：四拍蓄势，落笔 ----------
chord(['A2', 'E3', 'B3'], 24, 27.55, 0.80, 0.6, 0.25, -4, lambda t: 0.45 + 0.55 * smoothstep(0, 2.2, t))
sing([(24, 1, 'E4', 0.72), (25, 1, 'F#4', 0.78), (26, 1, 'A4', 0.86), (27, 0.55, 'B4', 0.95)])
sing([(28, 3.4, 'D5', 1.0, 'B4')])
qin(24, 'A2', 0.9)
qin(26, 'E3', 0.7)
hit(24, 60, 0.55, 0.25)
hit(26, 60, 0.60, 0.3)
roll(27, FEI, 92, 0.10, 0.26)
S['swell'].put(gust(1.5, 500, 3200, 0.42, at=0.90, q=0.8), FEI * B - 1.50)


def strike(beat, gold=False):
    hit(beat, 50, 1.25, 0.75)
    hit(beat + 0.02, 74, 0.55, 0.6)
    for i, q in enumerate(['D2', 'A2', 'D3', 'A3', 'D4', 'E4', 'A4']):
        qin(beat + i * 0.028, q, 0.95 - 0.05 * i, -0.3 + 0.1 * i, 6)
    S['brush'].put(brush(0.55, lambda u: np.sin(np.pi * u) ** 0.6, 1.0), beat * B - 0.10)


strike(FEI)
chord(['D3', 'A3', 'D4', 'F#4', 'A4'], 28, 31.2, 1.0, 0.08, 1.4, 0, lambda t: 1 - 0.45 * smoothstep(0.2, 2.2, t))
S['chime'].put(chime(hz('D6'), 5, 0.5), FEI * B, 1, -0.3)
for i, (b, n_) in enumerate([(28.75, 'A5'), (29.25, 'E6'), (29.75, 'B5'), (30.25, 'F#6'), (30.5, 'D6'), (31, 'A6'), (31.5, 'E6')]):
    S['chime'].put(chime(hz(n_), 3.4, 0.24), b * B, 1, [-0.5, 0.4, -0.2, 0.6, 0, -0.6, 0.3][i])

# ---------- 色（32–60） ----------
PAT = {'D': ['D4', 'A3', 'E4', 'A3', 'F#4', 'A3', 'E4', 'A3'], 'b': ['B3', 'F#3', 'D4', 'F#3', 'E4', 'F#3', 'D4', 'F#3'], 'G': ['B3', 'G3', 'D4', 'G3', 'E4', 'G3', 'D4', 'G3'], 'A': ['A3', 'E3', 'B3', 'E3', 'E4', 'E3', 'B3', 'E4']}
BASS = {'D': 'D2', 'b': 'B1', 'G': 'G1', 'A': 'A1'}
PADS = {'D': ['D2', 'A2', 'F#3', 'D4'], 'b': ['B1', 'F#2', 'D3', 'B3'], 'G': ['G1', 'D3', 'G3', 'B3'], 'A': ['A1', 'E3', 'A3', 'B3']}


def groove(a, b, ch, lv, fast=False, drums=1.0):
    step = 0.25 if fast else 0.5
    k = 0
    x = a
    while x < b - 1e-6:
        q = PAT[ch][k % 8]
        acc = 1.0 if k % (4 if fast else 2) == 0 else 0.62
        pip(x, q if not fast or k % 4 else q[:-1] + str(int(q[-1]) + 1), lv * acc * (0.8 if fast else 1), 0.28)
        S['pad'].put(spiccato(BASS[ch][:-1] + str(int(BASS[ch][-1]) + 1), 0.10, lv * (0.95 if k % 2 == 0 else 0.55)), x * B, 0.9, -0.15)
        x += step
        k += 1


groove(32, 36, 'D', 0.62)
groove(36, 40, 'b', 0.66)
groove(40, 44, 'G', 0.70)
groove(44, 47.75, 'A', 0.74, True)
chord(PADS['D'], 32, 36, 0.80, 0.3, 0.6, -3)
chord(PADS['b'], 36, 40, 0.84, 0.3, 0.6, -3)
chord(PADS['G'], 40, 44, 0.90, 0.3, 0.6, -2)
chord(PADS['A'], 44, 47.5, 0.95, 0.3, 0.3, -1, lambda t: 0.7 + 0.5 * smoothstep(0, 2.3, t))
TH2 = [(32, 1.5, 'A4', 0.85), (33.5, 0.5, 'B4', 0.8), (34, 1, 'D5', 0.95), (35, 1, 'E5', 0.95), (36, 1.5, 'F#5', 1.0, 'E5'), (37.5, 0.5, 'E5', 0.85), (38, 1, 'D5', 0.9), (39, 1, 'B4', 0.85), (40, 1, 'A4', 0.85), (41, 0.5, 'B4', 0.85), (41.5, 0.5, 'D5', 0.9), (42, 1, 'E5', 1.0), (43, 1, 'D5', 0.95), (44, 2.4, 'E5', 1.0), (46.5, 0.5, 'F#5', 0.95), (47, 0.6, 'A5', 1.0)]
sing(TH2)
violins([(40, 2, 'G4', 0.7), (42, 2, 'B4', 0.8), (44, 2, 'A4', 0.85), (46, 2, 'E5', 1.0)], 0.55, 0)
for a in (32, 36, 40, 44):
    f = 1.0 if a > 32 else 0.9
    hit(a, 54, 0.95 * f, 0.55)
    hit(a + 1.5, 76, 0.55 * f, 0.45, -0.2)
    hit(a + 2, 54, 0.72 * f, 0.45)
    hit(a + 3, 76, 0.55 * f, 0.45, 0.2)
    hit(a + 3.5, 76, 0.62 * f, 0.5, 0.2)
    for x in (0.5, 1, 2.5, 3.25, 3.75):
        S['rim'].put(rim(0.5 * f), (a + x) * B, 1, 0.45)
# 入画（41 拍）：长卷转成山谷
S['swell'].put(gust(1.0, 380, 2600, 0.75, at=0.94, q=0.8), 41 * B - 0.94)
S['swell'].put(gust(2.2, 1500, 170, 1.0, at=0.10, q=0.8), 41 * B - 0.05)
hit(41, 46, 1.15, 0.6)
roll(46, 48, 88, 0.12, 0.42)
S['swell'].put(gust(1.7, 600, 4200, 0.45, at=0.90, q=0.8), 48 * B - 1.70)
# 峡中（48–58）：全奏；镜头每换一次，鼓落一次
for a, b, ch in [(48, 52, 'b'), (52, 54, 'G'), (54, 56, 'A'), (56, 58, 'D')]:
    groove(a, b, ch, 0.80, True)
    chord(PADS[ch], a, b - 0.2, 0.74, 0.06, 0.3, 1)
for a in (48, 52, 54, 56):
    hit(a, 48, 1.25, 0.75)
    hit(a, 72, 0.6, 0.7)
    S['chime'].put(chime(hz('B5' if a == 48 else 'D6'), 2.5, 0.20), a * B, 1, 0.3)
for a in np.arange(48, 57.9, 0.25):
    k = int(round((a - 48) * 4)) % 16
    v = {0: 0, 3: 0.55, 6: 0.62, 8: 0.85, 10: 0.5, 11: 0.4, 12: 0.62, 14: 0.55, 15: 0.62}.get(k, 0.16)
    if v and round(a + 0.25, 2) not in (52, 54, 56, 58):
        hit(a, 78 if v < 0.8 else 54, v, 0.55, 0.3 * np.sin(k * 1.7))
    if k % 2 == 0:
        S['rim'].put(rim(0.55), a * B, 1, 0.45)
HIGH = [(48, 0.5, 'B4', 0.9), (48.5, 0.5, 'D5', 0.9), (49, 0.5, 'E5', 0.95), (49.5, 0.5, 'F#5', 0.95), (50, 2, 'A5', 1.0), (52, 1, 'B5', 1.0), (53, 0.5, 'A5', 0.92), (53.5, 0.5, 'F#5', 0.9), (54, 1, 'E5', 0.92), (55, 1, 'F#5', 0.95), (56, 2, 'A5', 1.0)]
violins(HIGH, 0.86, 1)
sing(HIGH[:4] + [(50, 2, 'A5', 0.9, 'F#5')])
# 出峡（58–60）：鼓止，天地忽然开阔
hit(58, 46, 1.2, 0.6)
S['swell'].put(gust(2.6, 2600, 380, 0.8, at=0.06, q=0.7), 58 * B - 0.05)
chord(['D2', 'A2', 'D3', 'A3', 'E4', 'F#4'], 58, 61.5, 1.1, 0.05, 1.8, -1, lambda t: 1 - 0.40 * smoothstep(0.4, 2.2, t))
violins([(58, 3.2, 'D5', 0.9), (58, 3.2, 'A5', 0.6)], 0.70, 0)
sing([(58, 1.5, 'A5', 0.95, 'B5'), (59.5, 0.5, 'F#5', 0.8), (60, 1, 'E5', 0.8), (61, 2.4, 'D5', 0.8, 'E5')])

# ---------- 夜（60–94） ----------
for b, n_, v in [(60, 'G2', 0.8), (60.5, 'D3', 0.5), (61, 'B3', 0.6), (61.5, 'D4', 0.55), (62, 'A2', 0.75), (62.5, 'E3', 0.5), (63, 'B3', 0.55), (63.33, 'E4', 0.45)]:
    qin(b, n_, v)
chord(['G2', 'D3', 'B3'], 60.5, 62, 0.5, 0.6, 0.6, -7)
chord(['A2', 'E3', 'B3'], 62, 63.8, 0.55, 0.5, 0.4, -6)
hit(60, 54, 0.5, 0.25)
hit(62, 54, 0.45, 0.25)
# 夜色洇开（64 拍）：一声寺钟
S['swell'].put(gust(1.3, 900, 260, 0.6, at=0.95, q=0.8), 64 * B - 1.22)
S['swell'].put(gust(2.8, 700, 110, 0.8, at=0.12, q=0.7), 64 * B - 0.06)
S['bell'].put(temple(hz('B2'), 11, 1.0), 64 * B, 1, 0.05)
hit(64, 40, 0.8, 0.15)
qin(66, 'F#4', 0.5, 0.2, vib=16)
qin(67, 'B3', 0.5, 0.2)
chord(['B1', 'F#2'], 64.5, 68.5, 0.55, 1.5, 1.0, -9)
# 点灯（68–76）：一拍一盏，一声磬，步步高
for i, n_ in enumerate(['B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'F#6']):
    at = 68 * B + 0.02 + i * B
    S['chime'].put(chime(hz(n_), 3.6, 1.25), at, 1, -0.35 + 0.05 * i)
    S['chime'].put(chime(hz(n_) * 2, 2.0, 0.34), at + 0.004, 1, 0.3)
chord(['B1', 'F#2', 'D3', 'F#3'], 68, 72, 0.50, 1.0, 1.0, -6)
chord(['G1', 'D3', 'G3', 'B3'], 72, 75.8, 0.62, 0.8, 0.6, -5, lambda t: 0.75 + 0.45 * smoothstep(0.4, 2.3, t))
for i, n_ in enumerate(['B2', 'F#3', 'B3', 'D4', 'E4', 'D4', 'B3', 'F#3', 'G2', 'D3', 'G3', 'B3', 'D4', 'E4', 'F#4', 'A4']):
    qin(68 + i / 2, n_, 0.26 + 0.016 * i, -0.2, 3.5)
S['swell'].put(gust(1.5, 420, 2400, 0.42, at=0.96, q=0.8), 76 * B - 1.44)
# 满江灯火（76–88）：主题回来，弦乐与箫同唱
hit(76, 48, 0.9, 0.35)
strum = ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4']
for i, q in enumerate(strum):
    qin(76 + i * 0.03, q, 0.7, -0.2 + 0.08 * i, 6)
chord(['D2', 'A2', 'D3', 'F#3', 'A3'], 76, 80, 1.0, 0.25, 0.9, -2)
chord(['B1', 'F#2', 'D3', 'F#3', 'B3'], 80, 84, 1.0, 0.35, 0.9, -2)
chord(['G1', 'D3', 'G3', 'B3', 'D4'], 84, 86, 1.0, 0.3, 0.6, -2)
chord(['A1', 'E3', 'A3', 'B3', 'E4'], 86, 88, 1.0, 0.3, 0.6, -1)
RIVER = shift(TH1, 76, 1.0) + [(84, 1, 'F#5', 1.0), (85, 1, 'E5', 0.95), (86, 1, 'D5', 0.95), (87, 1, 'E5', 1.0)]
violins(RIVER, 0.80, 0)
sing(RIVER, gain=0.8)
glitter = ['A5', 'D6', 'E6', 'F#6', 'A6', 'B5', 'B6', 'D7', 'E5', 'F#5']
for i in range(34):
    b = 76.1 + 11.5 * (i / 34) ** 1.35
    S['chime'].put(chime(hz(glitter[rng.integers(len(glitter))]), 2.6, 0.22 * (1 - 0.55 * i / 34) * rng.uniform(0.6, 1.1)), b * B + rng.uniform(-0.03, 0.03), 1, rng.uniform(-0.8, 0.8))
for b, v in [(78, 0.45), (80, 0.62), (82, 0.60), (83, 0.36), (84, 0.62), (86, 0.62), (87, 0.42)]:
    hit(b, 52, v, 0.25)
for i in range(24):
    pip(76 + i / 2, PAT['D' if i < 8 else 'b' if i < 16 else 'G' if i < 20 else 'A'][i % 8], 0.26 * (1 if i % 2 == 0 else 0.65))
# 「白」（88–94）
chord(['G2', 'D3', 'B3', 'D4'], 88, 90, 1.0, 0.2, 0.4, -1)
chord(['A2', 'E3', 'B3', 'E4'], 90, 91.5, 1.05, 0.2, 0.25, 0, lambda t: 0.75 + 0.45 * smoothstep(0, 1.1, t))
RISE = [(88, 1, 'E5', 0.9), (89, 1, 'F#5', 0.95), (90, 1, 'A5', 1.0), (91, 0.55, 'B5', 1.05)]
violins(RISE, 0.78, 1)
violins([(92, 3.0, 'D6', 1.0)], 0.78, 1)
violins([(92, 3.4, 'F#5', 0.9)], 0.6, 0)
sing(RISE, gain=0.8)
sing([(92, 3.0, 'D6', 0.85, 'B5')], gain=0.8)
hit(88, 52, 0.8, 0.4)
hit(89.5, 76, 0.5, 0.4)
hit(90, 52, 0.85, 0.45)
hit(91, 76, 0.6, 0.45)
roll(91, BAI, 90, 0.10, 0.28)
for i in range(14):
    pip(88 + i / 4, ['G3', 'D4', 'B4', 'D4'][i % 4] if i < 8 else ['A3', 'E4', 'B4', 'E4'][i % 4], 0.42 + 0.02 * i)
S['swell'].put(gust(1.5, 500, 3600, 0.42, at=0.90, q=0.8), BAI * B - 1.50)
strike(BAI, True)
S['bell'].put(temple(hz('D3'), 10, 0.75, 1.26), BAI * B)
chord(['D2', 'A2', 'D3', 'A3', 'D4', 'F#4', 'A4'], 92, 95.5, 1.15, 0.05, 2.4, 0, lambda t: 1 - 0.55 * smoothstep(0.3, 2.4, t))
for i, (b, n_) in enumerate([(92, 'D6'), (92.5, 'A6'), (93, 'F#6'), (93.5, 'D7'), (94, 'B6'), (94.75, 'A6'), (95.5, 'E6'), (96.5, 'F#6')]):
    S['chime'].put(chime(hz(n_), 4, 0.42 - 0.035 * i), b * B, 1, [-0.4, 0.4, -0.1, 0.6, -0.6, 0.2, -0.3, 0.5][i])

# ---------- 纸（94–124） ----------
chord(['D2', 'A2', 'D3', 'E4'], 95, 101, 0.62, 1.6, 2.2, -7, lambda t: 1 - 0.5 * smoothstep(2.0, 4.0, t))
sing([(95.5, 1.5, 'A5', 0.72), (97, 0.5, 'F#5', 0.62), (97.5, 1, 'E5', 0.66), (98.5, 1.5, 'D5', 0.66, 'E5'), (100, 2.6, 'A4', 0.60, 'B4')], gain=0.95)
for b, n_, v in [(96, 'D3', 0.5), (97, 'A3', 0.35), (98, 'D4', 0.38), (99, 'E4', 0.36)]:
    qin(b, n_, v)
S['swell'].put(gust(2.75, 320, 2600, 0.95, at=0.80, q=0.6, shape=0.9), 99.4 * B)          # 月光化成白纸
# 落笔：一笔一声琴。时刻与 shots.js 里 BEATS、SEAL 相同
W0 = 104
STROKES = [(2, 3.55), (4, 4.6), (5, 5.45), (6.4, 7), (7.5, 8.3), (8.75, 10), (10.5, 11), (11.5, 12.2)]
TONES = [('D3', dict(vib=20)), ('A3', dict(slide=200)), ('B3', {}), ('D4', dict(slide=200)), ('E4', dict(vib=18)), ('F#4', {}), ('E4', {}), ('D4', dict(vib=22))]
for (a, b), (n_, k) in zip(STROKES, TONES):
    d = (b - a) * B
    qin(W0 + a, n_, 0.95, -0.05, 5, **k)
    S['brush'].put(brush(d, lambda u: 0.35 + 0.65 * np.sin(np.pi * np.clip(u, 0, 1)) ** 0.7, 0.8), (W0 + a) * B, 1, -0.05)
qin(W0 + 2.02, 'D2', 0.55, 0, 7)
qin(W0 + 2.95, 'A3', 0.55)
qin(W0 + 9.5, 'A4', 0.60, 0.05, vib=16)
qin(W0 + 11.52, 'A2', 0.5)
# 落印
SEAL = W0 + 14
S['stamp'].put(stamp(), SEAL * B, 1, 0.12)
hit(SEAL, 44, 0.55, 0.1, 0.1)
qin(SEAL + 0.02, 'D2', 0.9, 0, 8)
qin(SEAL + 0.05, 'A2', 0.6, 0, 7)
chord(['D2', 'A2', 'D3', 'A3', 'E4'], SEAL, SEAL + 4.0, 0.62, 0.7, 2.0, -7)
for b, n_, v in [(0.5, 'D5', 0.6), (1, 'A5', 0.5), (1.5, 'E5', 0.42), (2.25, 'F#5', 0.42), (3, 'D6', 0.28)]:
    S['chime'].put(harmonic(n_, 3.6, v), (SEAL + b) * B, 0.5, 0.2)

# ---------------------------------------------------------------- 随画面走的声音
for id_, q in cues.items():
    lv = {'moon': 0.25, 'title': 0.30, 'drop': 0.35, 'colour': 0.40, 'dusk': 0.35}.get(id_, 0.9)
    for t, amp, d, x in q['flaps']:
        if -0.3 < x < 1.3:
            S['wing'].put(wing(min(d, 60), max(0.15, amp), lv), q['at'] + t + 0.02, 1, np.clip((x - 0.5) * 1.2, -0.8, 0.8))
n = N
t = np.arange(n) / SR
b = t / B
level = curve([(0, .10), (1, .10), (8, .22), (12, .30), (20, .45), (24, .42), (28, .30), (32, .22), (40, .30), (41, .85), (44, .62), (48, .95), (57, .95), (58, .80), (62, .34), (64, .30), (68, .16), (76, .14), (82, .22), (88, .26), (92, .30), (96, .26), (100, .22), (103.5, .02), (104.5, .05), (118, .05), (123, .0)], b)
for ch in range(2):
    x = noise(n)
    lo, mid, hi = band(x, 120, 380, 1), band(x, 380, 950, 1), band(x, 950, 2600, 1)
    m = 0.5 + 0.5 * np.tanh(slow(n, 1.1))
    m2 = 0.5 + 0.5 * np.tanh(slow(n, 0.6))
    S['wind'].x[ch] += (lo / lo.std() * (0.6 + 0.4 * m2) + 0.62 * mid / mid.std() * m + 0.20 * hi / hi.std() * m * m2 * np.clip(level * 1.4, 0, 1)) * level * 0.10
# 贴水：水声与溅起的水珠
a, e = 12.0, 14.55
seg = int((e - a) * SR)
u = t_(e - a)[:seg]
for ch in range(2):
    x = noise(seg)
    y = band(x, 500, 2200, 1) * (0.7 + 0.3 * slow(seg, 0.05)) + 0.6 * band(x, 2200, 7000, 1) * np.clip(slow(seg, 0.02), 0, 2)
    S['water'].x[ch, int(a * SR):int(a * SR) + seg] += y * smoothstep(0, 0.35, u) * (1 - smoothstep(2.05, 2.5, u)) * 0.5
for _ in range(46):
    at, f = rng.uniform(12.2, 14.2), rng.uniform(700, 2600)
    q = t_(0.07)
    S['water'].put(np.sin(TAU * np.cumsum(f * (1 + 0.5 * q / 0.07)) / SR) * np.exp(-q / 0.012), at, rng.uniform(0.05, 0.22), rng.uniform(-0.7, 0.7))
# 夜里的虫声，极轻
for _ in range(26):
    at, f, p = rng.uniform(39.6, 52.0), rng.uniform(3900, 4500), rng.uniform(-0.8, 0.8)
    for i in range(5):
        q = t_(0.06)
        S['night'].put(np.sin(TAU * f * q) * np.sin(np.pi * q / 0.06) ** 2, at + i * 0.072, 0.03, p)


# ================================================================ 混音
def kweight(x):
    """ITU-R BS.1770 的听感加权（48 kHz）"""
    y = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x)
    return lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y)


def blocks(x, size=0.4, hop=0.1):
    k = np.stack([kweight(c) for c in x])
    p = np.cumsum(np.pad((k ** 2).sum(0), (1, 0)))
    s, h = int(size * SR), int(hop * SR)
    i = np.arange(0, x.shape[1] - s, h)
    return -0.691 + 10 * np.log10((p[i + s] - p[i]) / s + 1e-12)


# 每轨最响的几处定在多少 LUFS；乐器之间的主次全由这张表决定
TARGET = dict(pad=-21.0, qin=-20.5, pipa=-25.0, flute=-21.5, lead=-22.0, beat=-17.5, rim=-32.0, chime=-19.5, bell=-19.5, drop=-19.5, wind=-29.0, wing=-28.0, water=-27.0, brush=-31.0, stamp=-20.5, swell=-25.0, night=-42.0)
# 全曲强弱，[(拍, dB), …]：墨极轻，落笔一震，峡中最满，夜里收住，写字时几乎无声
RIDE = [(0, -3), (12, -3), (12.01, -6), (20, -5), (24, -4), (27.9, -3), (27.95, 2.5), (30, 0), (31.8, -3), (32, -1), (40, -0.5), (47.9, 0), (47.95, 2.5), (57.9, 2.5), (58, 2), (60, -3), (63.9, -6), (63.95, -1), (68, -6), (75.8, -2), (75.95, 1), (82, 0), (88, 0), (91.9, 0), (91.95, 3), (94, 0), (96, -3), (99, -5), (103, -14), (105.9, -14), (105.95, 0), (117.9, 0), (117.95, 1), (124, 1)]
MUSIC = ('pad', 'qin', 'pipa', 'flute', 'lead', 'beat', 'rim', 'chime', 'bell')
if __name__ == '__main__':
    ride = (10 ** (curve(RIDE, np.arange(N) / SR / B) / 20)).astype(np.float32)
    out = np.zeros((2, N))
    send = np.zeros((2, N))
    for k, s in S.items():
        l = blocks(s.x[:, :int(T * SR)])
        top = np.percentile(l[l > l.max() - 25], 95)
        g = 10 ** ((TARGET[k] - top) / 20)
        s.x *= g
        if k in MUSIC:
            s.x *= ride
        out += s.x
        send += s.x * s.hall
        print(f'{k:6s} 增益 {20 * np.log10(g):6.1f} dB  峰值 {np.abs(s.x).max():.2f}')
    # 厅堂：低频拖得久，高频收得快
    L = int(4.6 * SR)
    tt = np.arange(L) / SR
    ir = np.zeros((2, L))
    for ch in range(2):
        x = noise(L)
        for lo, hi, rt, a_ in [(None, 180, 3.4, 0.7), (180, 700, 3.2, 1.0), (700, 2500, 2.4, 0.9), (2500, 6500, 1.4, 0.6), (6500, None, 0.7, 0.3)]:
            y = band(x, lo, hi, 2) if lo and hi else band(x, lo, None) if lo else band(x, None, hi)
            ir[ch] += a_ * y / y.std() * 10 ** (-3 * tt / rt)
    ir *= smoothstep(0, 0.02, tt)
    ir = np.concatenate([np.zeros((2, int(0.022 * SR))), ir], 1)
    for d, g_, c in [(0.013, 0.5, 0), (0.019, 0.45, 1), (0.029, 0.35, 0), (0.037, 0.32, 1), (0.053, 0.22, 0), (0.061, 0.2, 1)]:
        ir[c, int(d * SR)] += g_ * np.sqrt((ir ** 2).sum(1).mean()) * 0.8
    ir /= np.sqrt((ir ** 2).sum(1).mean())
    send = np.stack([band(c, 110, None, 1) for c in send])
    wet = np.stack([0.85 * fftconvolve(send[c], ir[c])[:N] + 0.15 * fftconvolve(send[1 - c], ir[c])[:N] for c in range(2)])
    mix = out + wet
    mix = np.stack([shelf(band(c, 27, None, 2), 1500, 3) for c in mix])
    side = band((mix[0] - mix[1]) / 2, 140, None, 2)                                 # 低频收到正中，单声道外放也不亏
    mid = (mix[0] + mix[1]) / 2
    mix = np.stack([mid + side, mid - side])
    # 总线：轻压一层，再限幅
    det = np.maximum(np.abs(mix[0]), np.abs(mix[1]))
    k = int(0.02 * SR)
    rms = np.sqrt(np.convolve((mix ** 2).mean(0), np.ones(k) / k, 'same') + 1e-12)
    rel = np.exp(-1 / (0.20 * SR / 32))
    lev = 20 * np.log10(rms[::32] + 1e-9)
    over = np.maximum(0, lev + 15)
    red, r = np.zeros(len(over)), 0.0
    for i, o in enumerate(over * 0.30):
        r = o if o > r else o + (r - o) * rel
        red[i] = r
    gain = 10 ** (-np.interp(np.arange(N), np.arange(len(red)) * 32, np.convolve(red, np.ones(9) / 9, 'same')) / 20)
    mix *= gain
    mix = mix[:, :int(round(T * SR))]
    mix *= curve([(0, 1), (T - 1.0, 1), (T - 0.02, 0), (T, 0)], np.arange(mix.shape[1]) / SR)
    l = blocks(mix)
    gate = l[l > -70]
    gate = gate[gate > 10 * np.log10(np.mean(10 ** (gate / 10))) - 10]
    I = 10 * np.log10(np.mean(10 ** (gate / 10)))
    mix *= 10 ** ((-14.5 - I) / 20)
    # 限幅：提前 4 毫秒看峰值（四倍过采样估真峰值）
    tp = np.max(np.abs(resample_poly(mix, 4, 1, axis=1)).reshape(2, -1, 4).max(2), 0)
    ceil = 10 ** (-1.3 / 20)
    need = np.minimum(1, ceil / np.maximum(tp, 1e-9))
    w = int(0.004 * SR)
    need = -maximum_filter1d(-need, 2 * w + 1)
    hold = need.copy()
    g_, c_ = 1.0, np.exp(-1 / (0.09 * SR / 16))
    q = need[::16]
    s_ = np.empty(len(q))
    for i, v in enumerate(q):
        g_ = v if v < g_ else v + (g_ - v) * c_
        s_[i] = g_
    lim = np.minimum(np.interp(np.arange(len(need)), np.arange(len(q)) * 16, s_), need)
    lim = uniform_filter1d(lim, w)
    mix *= lim
    print(f'限幅最多压 {-20 * np.log10(lim.min()):.1f} dB；峰值 {20 * np.log10(np.abs(mix).max()):.2f} dBFS')
    pcm = np.clip(mix * 8388607 + rng.uniform(-0.5, 0.5, mix.shape) + rng.uniform(-0.5, 0.5, mix.shape), -8388608, 8388607).astype(np.int32)
    raw = np.empty((pcm.shape[1], 2, 3), np.uint8)
    for i in range(3):
        raw[:, :, i] = ((pcm.T >> (8 * i)) & 255).astype(np.uint8)
    import wave
    with wave.open(sys.argv[2], 'wb') as f:
        f.setnchannels(2), f.setsampwidth(3), f.setframerate(SR), f.writeframes(raw.tobytes())
    if len(sys.argv) > 3:                                                            # 另存分轨响度，查平衡用
        np.savez(sys.argv[3], mix=blocks(mix), **{k: blocks(s.x[:, :int(T * SR)]) for k, s in S.items()})

// 声音全部现场合成：拨弦（Karplus-Strong）、箫、鼓、磬、风与水。首次操作后才启动，M 键静音。
// 音乐随笔势长：楷书只有疏疏几声琴，行书添分解和弦，草书加鼓与低音，狂草加轮指。昼夜、分段各换一调。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp } = FB.math;

  // 宫商角徵羽，D 调。n 为音级序号，每五级一个八度
  const PENTA = [0, 2, 4, 7, 9];
  FB.pentaFreq = (n) => 146.83 * 2 ** ((PENTA[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);
  // 每段的主音（宫、徵、羽、商），入夜一律转到羽调，听来幽一些
  const TONIC = [0, 3, 4, 1], NIGHT = [-1, 2, -1, 1];

  // 两小节的动机：八分音符十六格，空处为 null。先造一句，再以它为本重复、变奏，听起来才像曲子
  FB.makeMotif = (R, dense) => {
    const m = new Array(16).fill(null); let n = 6 + Math.floor(R() * 3);
    for (let i = 0; i < 16; i++) {
      const strong = i % 4 === 0, p = strong ? 0.82 : i % 2 === 0 ? 0.30 + dense * 0.4 : dense * 0.36;
      if (i !== 0 && R() > p) continue;
      m[i] = n; n = clamp(n + (R() < 0.5 ? 1 : -1) * (R() < 0.72 ? 1 : 2), 4, 12);
    }
    m[14] = m[15] = null; m[12] = 5;                               // 句尾落在主音，留一口气
    return m;
  };
  const vary = (m, R) => m.map((n, i) => (n === null || i === 12 || R() > 0.22 ? n : clamp(n + (R() < 0.5 ? 1 : -1), 4, 12)));

  FB.createAudio = function () {
    const A = { muted: false }, C = g.AudioContext || g.webkitAudioContext, R = Math.random;
    let ac = null, out, music, wind, windGain, windTone, hum, humGain, air, nextLife = 3, level = 0, flying = 0;
    const strings = new Map();
    const seq = { t: 0, step: 0, motif: null, base: null, bar: 0 };

    A.wake = () => {
      if (!C) return;
      if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
      ac = new C();
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -15; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.18;
      const trim = ac.createGain(); trim.gain.value = 0.82; comp.connect(trim); trim.connect(ac.destination); A.ctx = ac; A.master = trim;
      out = ac.createGain(); out.gain.value = A.muted ? 0 : 0.9; out.connect(comp);
      music = ac.createGain(); music.gain.value = 0; music.connect(out);
      // 山谷回声：一段渐隐的噪声作脉冲响应；进了峡谷送得更多
      const len = Math.floor(ac.sampleRate * 2.6), ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += (R() * 2 - 1 - lp) * lerp(0.7, 0.12, t); d[i] = lp * (1 - t) ** 2.6 * (i < 900 ? i / 900 : 1); } }
      const hall = ac.createConvolver(), wet = ac.createGain(); hall.buffer = ir; wet.gain.value = 0.55; hall.connect(wet); wet.connect(out);
      A.send = ac.createGain(); A.send.gain.value = 0.34; A.send.connect(hall);

      const n = ac.sampleRate * 3, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
      let b = 0; for (let i = 0; i < n; i++) { b = 0.985 * b + 0.015 * (R() * 2 - 1); d[i] = b * 6; }
      const fadeN = 4000; for (let i = 0; i < fadeN; i++) { const t = i / fadeN; d[i] = d[i] * t + d[n - fadeN + i] * (1 - t); }
      wind = ac.createBufferSource(); wind.buffer = buf; wind.loop = true; wind.loopEnd = (n - fadeN) / ac.sampleRate; air = buf;
      windTone = ac.createBiquadFilter(); windTone.type = 'bandpass'; windTone.frequency.value = 420; windTone.Q.value = 0.6;
      windGain = ac.createGain(); windGain.gain.value = 0;
      wind.connect(windTone); windTone.connect(windGain); windGain.connect(out); wind.start();
      // 循丝时的丝弦微鸣
      humGain = ac.createGain(); humGain.gain.value = 0; humGain.connect(out); humGain.connect(A.send);
      hum = [1, 1.5, 2.005].map((m, i) => { const o = ac.createOscillator(), v = ac.createGain(); o.type = 'triangle'; o.frequency.value = 293.66 * m; v.gain.value = [0.5, 0.3, 0.16][i]; o.connect(v); v.connect(humGain); o.start(); return { o, m }; });
    };
    A.mute = (v) => { A.muted = v; if (ac) out.gain.setTargetAtTime(v ? 0 : 0.9, ac.currentTime, 0.04); };

    // ---------- 乐器 ----------
    function string(f, bright) {
      const key = `${Math.round(f)}:${bright}`;
      if (strings.has(key)) return strings.get(key);
      const sr = ac.sampleRate, len = Math.floor(sr * 2.4), buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0);
      const N = Math.max(2, Math.round(sr / f)), ring = new Float32Array(N);
      let lp = 0; for (let i = 0; i < N; i++) { lp += (R() * 2 - 1 - lp) * bright; ring[i] = lp; }
      const loss = 0.9965 ** (220 / f + 0.4);
      for (let i = 0, k = 0; i < len; i++) { const a = ring[k], b = ring[(k + 1) % N]; d[i] = a; ring[k] = (a * 0.52 + b * 0.48) * loss; k = (k + 1) % N; }
      let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
      for (let i = 0; i < len; i++) d[i] *= (0.8 / peak) * Math.min(1, (len - i) / 6000);
      strings.set(key, buf); return buf;
    }
    function pluck(n, { gain = 0.5, delay = 0, bright = 0.5, bend = 0, bus = out, pan = 0 } = {}) {
      const t = ac.currentTime + Math.max(0, delay), s = ac.createBufferSource(), v = ac.createGain();
      s.buffer = string(FB.pentaFreq(n), bright); v.gain.value = gain;
      if (bend) { s.playbackRate.setValueAtTime(2 ** (-bend / 12), t); s.playbackRate.exponentialRampToValueAtTime(1, t + 0.16); }
      s.connect(v); let end = v; if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; v.connect(p); end = p; }
      end.connect(bus); end.connect(A.send); s.start(t);
    }
    // 箫：正弦带一点气声与颤音
    function flute(n, len, gain, delay = 0) {
      const t = ac.currentTime + Math.max(0, delay), f = FB.pentaFreq(n), v = ac.createGain(), o = ac.createOscillator(), o2 = ac.createOscillator(), g2 = ac.createGain(), vib = ac.createOscillator(), depth = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f * 0.985, t); o.frequency.linearRampToValueAtTime(f, t + 0.12); o2.type = 'triangle'; o2.frequency.value = f * 2; g2.gain.value = 0.10;
      vib.frequency.value = 5.1; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(f * 0.007, t + len * 0.6); vib.connect(depth); depth.connect(o.frequency);
      v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(gain, t + 0.16); v.gain.setValueAtTime(gain, t + len * 0.55); v.gain.linearRampToValueAtTime(0.0001, t + len);
      const s = ac.createBufferSource(), q = ac.createBiquadFilter(), b = ac.createGain(); s.buffer = air; s.loop = true; q.type = 'bandpass'; q.frequency.value = f * 2; q.Q.value = 5; b.gain.value = 0.7; s.connect(q); q.connect(b); b.connect(v);
      o.connect(v); o2.connect(g2); g2.connect(v); v.connect(music); v.connect(A.send);
      for (const k of [o, o2, vib]) { k.start(t); k.stop(t + len + 0.05); } s.start(t, R()); s.stop(t + len + 0.05);
    }
    function thud(f0, f1, len, gain, delay = 0, bus = out) {
      const t = ac.currentTime + Math.max(0, delay), o = ac.createOscillator(), v = ac.createGain();
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.6);
      v.gain.setValueAtTime(gain, t); v.gain.exponentialRampToValueAtTime(0.0008, t + len);
      o.connect(v); v.connect(bus); o.start(t); o.stop(t + len);
    }
    function hush(f, len, gain, delay = 0, rise = 0.02, to = 0.45, bus = out) {
      const t = ac.currentTime + Math.max(0, delay), s = ac.createBufferSource(), q = ac.createBiquadFilter(), v = ac.createGain();
      s.buffer = air; q.type = 'bandpass'; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(f * to, t + len); q.Q.value = 0.8;
      v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(gain, t + rise); v.gain.exponentialRampToValueAtTime(0.0008, t + len);
      s.connect(q); q.connect(v); v.connect(bus); s.start(t, R()); s.stop(t + len + 0.05);
    }
    function bell(f, gain, len, delay = 0) {
      [[1, 1], [2.76, 0.5], [5.4, 0.22], [8.9, 0.08]].forEach(([m, a]) => {
        const t = ac.currentTime + delay, o = ac.createOscillator(), v = ac.createGain();
        o.frequency.value = f * m; v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(gain * a, t + 0.004); v.gain.exponentialRampToValueAtTime(0.0005, t + len / Math.sqrt(m));
        o.connect(v); v.connect(out); v.connect(A.send); o.start(t); o.stop(t + len);
      });
    }
    // 寺钟：低而厚，几对略微失谐的分音拍出嗡嗡的余韵；离得越远越轻、越闷
    function temple(gain, far) {
      const t = ac.currentTime, f = 116, v = ac.createGain(), q = ac.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = lerp(2600, 900, far); v.gain.value = gain * lerp(1, 0.5, far); v.connect(q); q.connect(out); q.connect(A.send);
      for (const [m, a, len] of [[0.5, 0.55, 6], [1, 1, 5], [1.006, 0.7, 5], [1.49, 0.3, 3.6], [2.02, 0.42, 3], [2.033, 0.3, 3], [2.74, 0.24, 2], [3.76, 0.12, 1.3], [5.1, 0.07, 0.8]]) {
        const o = ac.createOscillator(), e = ac.createGain(); o.frequency.value = f * m; e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(a * 0.32, t + 0.012); e.gain.exponentialRampToValueAtTime(0.0004, t + len); o.connect(e); e.connect(v); o.start(t); o.stop(t + len);
      }
      hush(620, 0.09, 0.4 * gain);
    }
    // 昼有鸟声，夜有虫声
    function bird() {
      const f = 2300 + R() * 1500, n = 2 + Math.floor(R() * 3);
      for (let i = 0; i < n; i++) {
        const t = ac.currentTime + i * 0.13, o = ac.createOscillator(), v = ac.createGain();
        o.frequency.setValueAtTime(f * (1 + R() * 0.2), t); o.frequency.exponentialRampToValueAtTime(f * (0.72 + R() * 0.7), t + 0.09);
        v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(0.02, t + 0.02); v.gain.exponentialRampToValueAtTime(0.0004, t + 0.11);
        o.connect(v); v.connect(A.send); o.start(t); o.stop(t + 0.13);
      }
    }
    function cricket() {
      const f = 3900 + R() * 500, pan = R() * 1.2 - 0.6;
      for (let i = 0; i < 5; i++) {
        const t = ac.currentTime + i * 0.075, o = ac.createOscillator(), v = ac.createGain(), s = ac.createStereoPanner(); o.frequency.value = f; s.pan.value = pan;
        v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(0.008, t + 0.015); v.gain.exponentialRampToValueAtTime(0.0003, t + 0.06);
        o.connect(v); v.connect(s); s.connect(out); o.start(t); o.stop(t + 0.07);
      }
    }

    // ---------- 音乐 ----------
    const tonic = (G) => { const i = G.section % 4; return G.night ? NIGHT[i] : TONIC[i]; };
    const tempo = () => 72 + 13.5 * level;
    function bar16(G, delay) {                                     // 走一格十六分音符
      const k = seq.step % 16, e = level, T = tonic(G), eighth = seq.step % 32, live = flying > 0.5;
      if (eighth === 0) {                                          // 每两小节一句：甲、甲′、乙、甲′
        const phrase = Math.floor(seq.step / 32) % 4;
        if (phrase === 0 && (!seq.base || seq.bar % 16 === 0)) seq.base = FB.makeMotif(R, clamp(0.18 + e * 0.26, 0, 1));
        seq.motif = phrase === 0 ? seq.base : phrase === 2 ? FB.makeMotif(R, clamp(0.2 + e * 0.26, 0, 1)) : vary(seq.base, R);
        if (live && (G.mode === 'free' || e > 1.6)) flute(T + 5 + (phrase % 2 ? 2 : 4), (60 / tempo()) * 6.4, 0.055, delay);
      }
      if (k === 0) seq.bar++;
      const n = seq.motif && eighth % 2 === 0 ? seq.motif[eighth / 2] : null;
      if (n !== null) pluck(T + n, { gain: 0.17, delay, bright: 0.5, bend: R() < 0.24 ? 2 : 0, bus: music, pan: 0.18 });
      if (k === 0) pluck(T - 5, { gain: 0.24, delay, bright: 0.2, bus: music, pan: -0.1 });
      if (k === 8 && e > 0.6) pluck(T - 2, { gain: 0.17, delay, bright: 0.2, bus: music, pan: -0.1 });
      if (!live) return;
      if (e > 0.8 && k % 2 === 0 && R() < 0.86) pluck(T + [0, 2, 4, 5, 7, 5, 4, 2][k / 2], { gain: 0.062 + 0.022 * Math.min(1, e - 0.8), delay, bright: 0.38, bus: music, pan: -0.32 });
      if (e > 1.7) {
        if (k === 0 || k === 6 || k === 10) thud(k ? 92 : 104, 46, 0.24, k ? 0.17 : 0.26, delay, music);
        if (k === 4 || k === 12) hush(2400, 0.07, 0.24, delay, 0.004, 0.6, music);
      }
      if (e > 2.6) {
        if (k === 3 || k === 14) thud(150, 92, 0.11, 0.12, delay, music);
        if (k >= 12 || k % 4 === 2) pluck(T + 10 - (seq.bar % 3), { gain: 0.05, delay, bright: 0.7, bus: music, pan: 0.36 });
      }
    }

    // 各字对应一条起伏的旋律；连笔越长，音区越高
    const TUNE = [5, 6, 7, 9, 8, 7, 5, 7, 8, 10, 9, 8, 6, 5, 10, 9, 8, 6, 7, 6, 5, 7, 9, 10, 12, 11, 9, 10];
    const gliss = (a, n, gain, gap = 0.045, bright = 0.6) => { for (let i = 0; i < n; i++) pluck(a + i, { gain: gain * lerp(0.6, 1, i / n), delay: i * gap, bright }); };
    A.play = (e, G) => {
      if (!ac || ac.state !== 'running') return;
      const T = G.world ? tonic(G) : 0;
      if (e.type === 'glyph') {
        const n = TUNE[e.i % TUNE.length] + (e.chain > 7 ? 2 : 0);
        pluck(n, { gain: 0.58, bright: 0.62, bend: 1 }); pluck(n - 5, { gain: 0.26, delay: 0.05, bright: 0.3 }); hush(2600, 0.28, 0.45);
        if (e.perfect) { pluck(n + 5, { gain: 0.24, delay: 0.07, bright: 0.9 }); bell(FB.pentaFreq(n + 5), 0.045, 1.4, 0.07); }
      } else if (e.type === 'line') { [0, 2, 5, 7, 10].forEach((n, i) => pluck(n + T, { gain: 0.40, delay: 0.16 + i * 0.075, bright: 0.5 })); thud(120, 44, 0.5, 0.6, 0.62); hush(900, 0.12, 0.8, 0.62); }
      else if (e.type === 'tier') {
        if (e.up) { gliss(T + 3 + e.tier, 6 + e.tier, 0.24); if (e.tier === 3) { for (let i = 0; i < 6; i++) thud(118, 58, 0.16, 0.14 + i * 0.05, i * 0.07); hush(5200, 1.1, 0.5, 0.42, 0.02, 0.7); } }
        else { pluck(T + 4, { gain: 0.22, bright: 0.2 }); pluck(T + 1, { gain: 0.24, delay: 0.12, bright: 0.18 }); }
      } else if (e.type === 'ride') pluck(T + 5 + Math.min(e.n, 9), { gain: 0.13, bright: 0.8 });
      else if (e.type === 'skim') { hush(e.kind === 'water' ? 3600 : 1900, 0.4, 0.42, 0, 0.09); pluck(T + 8 + Math.min(e.n, 7), { gain: 0.10, bright: 0.75 }); }
      else if (e.type === 'gust') { hush(520, 1.5, 0.9, 0, 0.32, 3.2); [0, 2, 4, 7].forEach((n, i) => pluck(T + 5 + n, { gain: 0.15, delay: i * 0.05, bright: 0.8 })); }
      else if (e.type === 'wind') { pluck(T + 7 + Math.min(e.n, 8), { gain: 0.12, bright: 0.86 }); hush(1500, 0.35, 0.22, 0, 0.12, 1.8); }
      else if (e.type === 'lamp') { hush(3400, 0.26, 0.4, 0, 0.03, 0.5); const n = T + 5 + ((e.n - 1) % 8); pluck(n, { gain: 0.34, bright: 0.7 }); bell(FB.pentaFreq(n + 5), 0.06, 1.8, 0.03); }
      else if (e.type === 'lamps') { gliss(T + 2, 13, 0.3, 0.055, 0.7); [10, 12, 14].forEach((n, i) => bell(FB.pentaFreq(T + n), 0.09, 3, 0.5 + i * 0.16)); thud(110, 42, 0.5, 0.5, 0.5); }
      else if (e.type === 'unlit') pluck(3, { gain: 0.2, bright: 0.12 });
      else if (e.type === 'toll') temple(0.62, clamp(Math.hypot(e.x - G.crane.x, e.y - G.crane.y, e.z - G.crane.z) / 900, 0, 1));
      else if (e.type === 'echo') { hush(900, 0.8, 0.8, 0, 0.05, 2.6); [0, 5, 7, 9, 12].forEach((n, i) => pluck(T + n + 3, { gain: 0.34, delay: i * 0.04, bright: 0.62 })); bell(FB.pentaFreq(T + 10), 0.10, 2.6, 0.04); thud(120, 46, 0.34, 0.5); }
      else if (e.type === 'miss') { if (e.chain > 1) { pluck(1, { gain: 0.3, bright: 0.12 }); pluck(-1, { gain: 0.26, delay: 0.13, bright: 0.12 }); } }
      else if (e.type === 'circle') hush(700, 0.62, 0.62, 0, 0.3, 2.6);
      else if (e.type === 'ring') pluck(T + 7, { gain: 0.16, bright: 0.6 });
      else if (e.type === 'sight') { thud(130, 46, 0.36, 0.55); hush(900, 0.1, 0.7); [0, 4, 7, 9].forEach((n, i) => pluck(T + n + 3, { gain: 0.32, delay: 0.05 + i * 0.06, bright: 0.66 })); }
      else if (e.type === 'race') [0, 0.2, 0.4, 0.7].forEach((d, i) => thud(i === 3 ? 96 : 128, i === 3 ? 42 : 70, 0.3, i === 3 ? 0.6 : 0.36, d));
      else if (e.type === 'pass') { gliss(T, 11, 0.34, 0.04, 0.6); thud(110, 42, 0.5, 0.6, 0.44); hush(4600, 1.0, 0.5, 0.44, 0.02, 0.7); }
      else if (e.type === 'bump') { thud(150, 38, 0.42, 0.9); hush(700, 0.3, 1.1); }
      else if (e.type === 'veil') { pluck(3, { gain: 0.24, bright: 0.12 }); }
      else if (e.type === 'mode') { hush(e.mode === 'free' ? 1500 : 700, 0.8, 0.9, 0, 0.18); pluck(e.mode === 'free' ? 7 : 5, { gain: 0.32, bend: 2 }); }
      else if (e.type === 'night') { if (e.on) bell(392, 0.15, 3.2); else [5, 7, 9].forEach((n, i) => pluck(n, { gain: 0.3, delay: i * 0.07, bright: 0.7 })); }
      else if (e.type === 'start' || e.type === 'restart' || e.type === 'resume') { hush(900, 0.7, 0.9, 0, 0.1); [0, 5, 7].forEach((n, i) => pluck(n, { gain: 0.36, delay: 0.12 + i * 0.1 })); seq.base = null; seq.step = 0; }
      else if (e.type === 'low') { pluck(-2, { gain: 0.4, bright: 0.15 }); }
      else if (e.type === 'dry') { [4, 2, 0, -5].forEach((n, i) => pluck(n, { gain: 0.36, delay: i * 0.2, bright: 0.2 })); }
      else if (e.type === 'done') { [0, 5, 7, 9, 10, 12, 15].forEach((n, i) => pluck(n, { gain: 0.4, delay: i * 0.13, bright: 0.45 })); bell(294, 0.14, 4.5); }
    };
    A.stamp = () => { if (ac && ac.state === 'running') { thud(110, 40, 0.4, 0.8); hush(800, 0.1, 0.9); } };

    A.tick = (dt, G) => {
      if (!ac || ac.state !== 'running') return;
      const live = G.phase === 'fly' && !G.paused, c = G.crane, t = ac.currentTime, tall = live && G.world.sections[G.section].tall;
      windGain.gain.setTargetAtTime(live ? clamp(0.04 + (c.speed - 26) / 170, 0.04, 0.36) : 0.03, t, 0.25);
      windTone.frequency.setTargetAtTime(300 + c.speed * 9 + Math.max(0, c.vy) * 6, t, 0.2);
      A.send.gain.setTargetAtTime(tall ? 0.62 : 0.34, t, 0.8);
      const on = live && G.ride.on; humGain.gain.setTargetAtTime(on ? 0.020 + 0.006 * G.tier : 0, t, on ? 0.35 : 0.12);
      if (on) for (const h of hum) h.o.frequency.setTargetAtTime(FB.pentaFreq(tonic(G) + 5) * h.m, t, 0.3);
      // 停笔、墨尽时音乐退远，收卷后静下来
      level += ((G.phase === 'fly' ? G.flow : 0) - level) * Math.min(1, dt * 0.9); flying = live ? 1 : 0; A.level = level;
      music.gain.setTargetAtTime(live ? 1 : G.phase === 'done' || G.phase === 'dry' ? 0.35 : G.paused ? 0.25 : 0.7, t, 0.4);
      if (seq.t < t) seq.t = t + 0.06;
      for (let guard = 0; seq.t < t + 0.22 && guard < 8; guard++) { bar16(G, seq.t - t); seq.t += 60 / tempo() / 4; seq.step++; }
      nextLife -= dt; if (nextLife < 0 && !G.paused) { nextLife = 1.6 + R() * 4.5; if (G.night) cricket(); else if (!G.world.scroll.look.snow) bird(); }
    };
    return A;
  };
})(globalThis);

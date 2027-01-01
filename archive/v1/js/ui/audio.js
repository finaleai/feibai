// 声音全部现场合成：拨弦（Karplus-Strong）、风、鼓、磬。首次操作后才启动，M 键静音。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp } = FB.math;

  FB.createAudio = function () {
    const A = { muted: false }, C = g.AudioContext || g.webkitAudioContext;
    let ac = null, out, wind, windGain, windTone, nextIdle = 6;
    const strings = new Map();

    // 宫商角徵羽，D 调
    const PENTA = [0, 2, 4, 7, 9], freq = (n) => 146.83 * 2 ** ((PENTA[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);

    A.wake = () => {
      if (!C) return;
      if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
      ac = new C();
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(ac.destination); A.ctx = ac; A.master = comp;
      out = ac.createGain(); out.gain.value = A.muted ? 0 : 0.9; out.connect(comp);
      const echo = ac.createDelay(1), fb = ac.createGain(), eq = ac.createBiquadFilter(), send = ac.createGain();
      echo.delayTime.value = 0.31; fb.gain.value = 0.34; eq.type = 'lowpass'; eq.frequency.value = 1700; send.gain.value = 0.30;
      send.connect(echo); echo.connect(eq); eq.connect(fb); fb.connect(echo); eq.connect(out); A.send = send;

      const n = ac.sampleRate * 3, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
      let b = 0; for (let i = 0; i < n; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 6; }
      const fadeN = 4000; for (let i = 0; i < fadeN; i++) { const t = i / fadeN; d[i] = d[i] * t + d[n - fadeN + i] * (1 - t); }
      wind = ac.createBufferSource(); wind.buffer = buf; wind.loop = true; wind.loopEnd = (n - fadeN) / ac.sampleRate;
      windTone = ac.createBiquadFilter(); windTone.type = 'bandpass'; windTone.frequency.value = 420; windTone.Q.value = 0.6;
      windGain = ac.createGain(); windGain.gain.value = 0;
      wind.connect(windTone); windTone.connect(windGain); windGain.connect(out); wind.start();
    };
    A.mute = (v) => { A.muted = v; if (ac) out.gain.setTargetAtTime(v ? 0 : 0.9, ac.currentTime, 0.04); };

    function string(f, bright) {
      const key = `${Math.round(f)}:${bright}`;
      if (strings.has(key)) return strings.get(key);
      const sr = ac.sampleRate, len = Math.floor(sr * 2.4), buf = ac.createBuffer(1, len, sr), d = buf.getChannelData(0);
      const N = Math.max(2, Math.round(sr / f)), ring = new Float32Array(N);
      let lp = 0; for (let i = 0; i < N; i++) { lp += (Math.random() * 2 - 1 - lp) * bright; ring[i] = lp; }
      const loss = 0.9965 ** (220 / f + 0.4);
      for (let i = 0, k = 0; i < len; i++) { const a = ring[k], b = ring[(k + 1) % N]; d[i] = a; ring[k] = (a * 0.52 + b * 0.48) * loss; k = (k + 1) % N; }
      let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
      for (let i = 0; i < len; i++) d[i] *= (0.8 / peak) * Math.min(1, (len - i) / 6000);
      strings.set(key, buf); return buf;
    }
    function pluck(n, { gain = 0.5, delay = 0, bright = 0.5, bend = 0 } = {}) {
      const t = ac.currentTime + delay, s = ac.createBufferSource(), v = ac.createGain();
      s.buffer = string(freq(n), bright); v.gain.value = gain;
      if (bend) { s.playbackRate.setValueAtTime(2 ** (-bend / 12), t); s.playbackRate.exponentialRampToValueAtTime(1, t + 0.16); }
      s.connect(v); v.connect(out); v.connect(A.send); s.start(t);
    }
    function thud(f0, f1, len, gain, delay = 0) {
      const t = ac.currentTime + delay, o = ac.createOscillator(), v = ac.createGain();
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.6);
      v.gain.setValueAtTime(gain, t); v.gain.exponentialRampToValueAtTime(0.0008, t + len);
      o.connect(v); v.connect(out); o.start(t); o.stop(t + len);
    }
    function hush(f, len, gain, delay = 0, rise = 0.02) {
      const t = ac.currentTime + delay, s = ac.createBufferSource(), q = ac.createBiquadFilter(), v = ac.createGain();
      s.buffer = wind.buffer; q.type = 'bandpass'; q.frequency.setValueAtTime(f, t); q.frequency.exponentialRampToValueAtTime(f * 0.45, t + len); q.Q.value = 0.8;
      v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(gain, t + rise); v.gain.exponentialRampToValueAtTime(0.0008, t + len);
      s.connect(q); q.connect(v); v.connect(out); s.start(t, Math.random()); s.stop(t + len + 0.05);
    }
    function bell(f, gain, len) {
      [[1, 1], [2.76, 0.5], [5.4, 0.22], [8.9, 0.08]].forEach(([m, a]) => {
        const t = ac.currentTime, o = ac.createOscillator(), v = ac.createGain();
        o.frequency.value = f * m; v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(gain * a, t + 0.004); v.gain.exponentialRampToValueAtTime(0.0005, t + len / Math.sqrt(m));
        o.connect(v); v.connect(out); v.connect(A.send); o.start(t); o.stop(t + len);
      });
    }

    // 二十八字对应一条起伏的旋律，写完一句落在宫音
    const TUNE = [5, 6, 7, 9, 8, 7, 5, 7, 8, 10, 9, 8, 6, 5, 10, 9, 8, 6, 7, 6, 5, 7, 9, 10, 12, 11, 9, 10];
    A.play = (e, G) => {
      if (!ac || ac.state !== 'running') return;
      if (e.type === 'glyph') { pluck(TUNE[e.i], { gain: 0.62, bright: 0.62, bend: 1 }); pluck(TUNE[e.i] - 5, { gain: 0.26, delay: 0.05, bright: 0.3 }); hush(2600, 0.28, 0.5); }
      else if (e.type === 'line') { [0, 2, 5, 7, 10].forEach((n, i) => pluck(n, { gain: 0.42, delay: 0.16 + i * 0.075, bright: 0.5 })); thud(120, 44, 0.5, 0.6, 0.62); hush(900, 0.12, 0.8, 0.62); }
      else if (e.type === 'bump') { thud(150, 38, 0.42, 0.9); hush(700, 0.3, 1.1); }
      else if (e.type === 'skim') { hush(3400, 0.5, 0.8, 0, 0.12); pluck(12, { gain: 0.18, bright: 0.7 }); }
      else if (e.type === 'veil') { pluck(3, { gain: 0.24, bright: 0.12 }); }
      else if (e.type === 'mode') { hush(e.mode === 'free' ? 1500 : 700, 0.8, 0.9, 0, 0.18); pluck(e.mode === 'free' ? 7 : 5, { gain: 0.34, bend: 2 }); }
      else if (e.type === 'night') { if (e.on) bell(392, 0.17, 3.2); else [5, 7, 9].forEach((n, i) => pluck(n, { gain: 0.3, delay: i * 0.07, bright: 0.7 })); }
      else if (e.type === 'start' || e.type === 'restart' || e.type === 'resume') { hush(900, 0.7, 0.9, 0, 0.1); [0, 5, 7].forEach((n, i) => pluck(n, { gain: 0.36, delay: 0.12 + i * 0.1 })); }
      else if (e.type === 'low') { pluck(-2, { gain: 0.4, bright: 0.15 }); }
      else if (e.type === 'dry') { [4, 2, 0, -5].forEach((n, i) => pluck(n, { gain: 0.36, delay: i * 0.2, bright: 0.2 })); }
      else if (e.type === 'done') { [0, 5, 7, 9, 10, 12, 15].forEach((n, i) => pluck(n, { gain: 0.4, delay: i * 0.13, bright: 0.45 })); bell(294, 0.14, 4.5); }
    };
    A.stamp = () => { if (ac && ac.state === 'running') { thud(110, 40, 0.4, 0.8); hush(800, 0.1, 0.9); } };
    A.tick = (dt, G) => {
      if (!ac || ac.state !== 'running') return;
      const live = G.phase === 'fly' && !G.paused, c = G.crane, t = ac.currentTime;
      windGain.gain.setTargetAtTime(live ? clamp(0.05 + (c.speed - 24) / 150, 0.05, 0.36) : 0.035, t, 0.25);
      windTone.frequency.setTargetAtTime(300 + c.speed * 9 + Math.max(0, c.vy) * 6, t, 0.2);
      // 偶有几声散音，给长卷一点呼吸
      nextIdle -= dt;
      if (nextIdle < 0 && !G.paused) { nextIdle = 3.5 + Math.random() * 5; const n = Math.floor(Math.random() * 6); pluck(n, { gain: 0.12, bright: 0.22 }); if (Math.random() < 0.45) pluck(n + 2, { gain: 0.09, delay: 0.42, bright: 0.2 }); }
    };
    return A;
  };
})(globalThis);

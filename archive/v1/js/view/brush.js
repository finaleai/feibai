// 笔。一支由几十根笔毫组成的毛笔：每根毫各自带墨，墨少时断续露纸，这就是飞白。
// 字、朱圈、尾迹纹理、松树、舟楼都由它画出，项目里没有一张位图。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, noise3 } = FB.math;

  // 沿笔画的粗细：[行程, 宽度系数]
  const PROFILE = {
    h: [[0, 0.98], [0.1, 1.02], [0.45, 0.74], [0.85, 0.92], [1, 1.16]],
    s: [[0, 1.1], [0.14, 1], [0.5, 0.86], [1, 1.02]],
    S: [[0, 1.1], [0.14, 1], [0.6, 0.86], [0.85, 0.7], [1, 0.05]],
    p: [[0, 1.18], [0.2, 1.02], [0.6, 0.76], [1, 0.05]],
    n: [[0, 0.24], [0.3, 0.56], [0.72, 1.42], [0.82, 1.5], [1, 0.08]],
    d: [[0, 0.2], [0.4, 0.86], [0.8, 1.34], [1, 1.1]],
    t: [[0, 1.22], [0.35, 0.86], [1, 0.05]],
    hook: [[0, 1.2], [0.35, 0.8], [1, 0.04]],
    turn: [[0, 1.22], [0.2, 0.98], [0.7, 0.88], [1, 1]],
    fall: [[0, 1.16], [0.3, 0.9], [1, 0.05]],
  };
  const curve = (keys, t) => {
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]));
    }
    return keys[keys.length - 1][1];
  };

  // Catmull-Rom 采样，返回等距点
  function spline(pts, step) {
    const out = [];
    const at = (i) => pts[clamp(i, 0, pts.length - 1)];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / step));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        const f = (p, q, r, s) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t2 + (3 * q - p - 3 * r + s) * t3);
        out.push({ x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) });
      }
    }
    return out;
  }

  // 一笔 → 采样点 {x,y,nx,ny,w,u}；转折处笔锋原地转向，外角自然饱满
  function trace(st, weight, step = 1.4) {
    const parts = [[]];
    st.pts.forEach((p, i) => {
      parts[parts.length - 1].push(p);
      if (p.corner && i < st.pts.length - 1) parts.push([p]);
    });
    const out = [];
    let u = 0, last = null;
    parts.forEach((pts, k) => {
      const final = k === parts.length - 1;
      let key = st.type;
      if ('zgP'.includes(st.type)) {
        const flat = Math.abs(pts[pts.length - 1].x - pts[0].x) > Math.abs(pts[pts.length - 1].y - pts[0].y);
        if (final && st.type === 'g') key = 'hook';
        else if (final && st.type === 'P') key = flat ? 'h' : 'fall';
        else key = k === 0 ? (flat ? 'h' : 's') : 'turn';
      }
      let line = pts;
      if (pts.length === 2 && 'hsS'.includes(key)) {          // 直笔带一点弓，避免呆板
        const [a, b] = pts, len = Math.hypot(b.x - a.x, b.y - a.y), bow = (key === 'h' ? 0.022 : -0.012) * len;
        line = [a, { x: (a.x + b.x) / 2 + ((b.y - a.y) / len) * bow, y: (a.y + b.y) / 2 - ((b.x - a.x) / len) * bow }, b];
      }
      const s = spline(line, step);
      const len = s.reduce((m, p, i) => (i ? m + Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y) : 0), 0) || 1;
      let run = 0;
      s.forEach((p, i) => {
        const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)];
        let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
        if (i) { const e = Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y); run += e; u += e; }
        const w = weight * curve(PROFILE[key], run / len) * lerp(0.76, 1, Math.abs(dy) ** 0.8);
        if (i === 0 && last) {                                  // 转锋
          const a0 = Math.atan2(last.dy, last.dx); let da = Math.atan2(dy, dx) - a0;
          if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
          for (let q = 1; q < 7; q++) {
            const an = a0 + (da * q) / 7;
            out.push({ x: p.x, y: p.y, nx: -Math.sin(an), ny: Math.cos(an), dx: Math.cos(an), dy: Math.sin(an), w: lerp(last.w, w, q / 7), u });
          }
        }
        out.push({ x: p.x, y: p.y, nx: -dy, ny: dx, dx, dy, w, u });
        last = { dx, dy, w };
      });
    });
    out.len = u;
    out.type = st.type;
    return out;
  }

  const mix = (a, b, t) => ({
    x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), nx: lerp(a.nx, b.nx, t), ny: lerp(a.ny, b.ny, t), w: lerp(a.w, b.w, t), u: lerp(a.u, b.u, t),
  });

  // 用一束笔毫把采样点画出来。k 为像素/单位。
  function paint(ctx, pts, o) {
    const { x = 0, y = 0, k = 1, seed = 1, dry = 0, upto = Infinity, hairs, alpha = 1, bold = 1 } = o;
    const wMax = pts.reduce((m, p) => Math.max(m, p.w), 0) * k * bold;
    const n = hairs || clamp(Math.round(wMax / 1.5), 7, 72);
    const fan = o.fan || 0.62;                                  // 相邻笔毫的相关性：越小，墨丝越宽
    const total = pts.len || pts[pts.length - 1].u || 1;
    const type = pts.type || '';
    const slantA = type === 'h' || type === 'z' || type === 'g' || type === 'P' ? 0.55 : type === 's' || type === 'S' || type === 'p' ? -0.5 : 0;
    const slantB = type === 'h' ? 0.5 : 0;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = o.color || '#14191b';
    ctx.globalAlpha = alpha;
    for (let j = 0; j < n; j++) {
      const f = n === 1 ? 0 : (j / (n - 1)) * 2 - 1;
      const jit = noise3(j * 1.7, seed * 3.1, 4.2) - 0.5;
      const off = f * 0.97 + (jit * 1.2) / n;
      // 起收笔的切面：圆头加上斜切
      const round = 1 - Math.sqrt(Math.max(0, 1 - off * off));
      const w0 = pts[0].w, w1 = pts[pts.length - 1].w;
      const begin = (round * 0.42 + Math.max(0, slantA > 0 ? (off + 1) / 2 : (1 - off) / 2) * Math.abs(slantA)) * w0;
      const end = total - (round * 0.4 + ((1 - off) / 2) * slantB) * w1;
      let on = false, prev = null;
      const stop = Math.min(end, upto);
      const put = (p) => {
        const t = p.u / total;
        const streak = noise3(j * fan + seed * 7.3, (p.u + jit * 9) * (o.grain || 0.045), seed);
        const thr = dry * (0.18 + 0.62 * t) + (dry > 0 ? 0.16 * dry * off * off : 0) + (Math.abs(off) > 0.9 ? 0.1 : 0);
        const wob = 1 + (noise3(p.u * 0.16, seed, j * 0.3) - 0.5) * 0.12;
        const h = off * wob * p.w * 0.5 * bold;
        const X = x + (p.x + p.nx * h) * k, Y = y + (p.y + p.ny * h) * k;
        if (streak > thr) { if (on) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); on = true; } } else on = false;
      };
      ctx.beginPath();
      for (const p of pts) {
        if (p.u >= begin && prev && prev.u < begin && p.u > prev.u) put(mix(prev, p, (begin - prev.u) / (p.u - prev.u)));
        if (p.u > stop) { if (prev && prev.u >= begin && p.u > prev.u) put(mix(prev, p, (stop - prev.u) / (p.u - prev.u))); break; }
        if (p.u >= begin) put(p);
        prev = p;
      }
      ctx.lineWidth = Math.max(0.6, (wMax / n) * (dry > 0.4 ? 1.35 : 1.9));
      ctx.stroke();
    }
    ctx.restore();
  }

  const cache = {};
  const traced = (ch) => cache[ch] || (cache[ch] = FB.strokes[ch].strokes.map((s) => trace(s, FB.strokes[ch].weight)));

  // 写一个字。progress 0..1 时按笔顺写到相应位置
  function glyph(ctx, ch, x, y, size, o = {}) {
    const list = traced(ch), k = size / 100;
    const total = list.reduce((m, p) => m + p.len + 14, 0);
    let left = (o.progress === undefined ? 1 : o.progress) * total;
    list.forEach((pts, i) => {
      if (left <= 0) return;
      paint(ctx, pts, { ...o, x, y, k, seed: (o.seed || ch.charCodeAt(0) % 97) + i * 3.7, upto: left });
      left -= pts.len + 14;
    });
  }

  // 任意曲线笔触：pts=[[x,y,w?]...]
  function line(ctx, pts, w, o = {}) {
    const s = spline(pts.map(([x, y, pw]) => ({ x, y, pw })), o.step || 3);
    let u = 0;
    const len = s.reduce((m, p, i) => (i ? m + Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y) : 0), 0) || 1;
    const out = s.map((p, i) => {
      const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      if (i) u += Math.hypot(p.x - s[i - 1].x, p.y - s[i - 1].y);
      const t = u / len, prof = o.profile ? curve(o.profile, t) : 1;
      return { x: p.x, y: p.y, nx: -(b.y - a.y) / d, ny: (b.x - a.x) / d, w: w * prof, u };
    });
    out.len = len;
    paint(ctx, out, { ...o, grain: o.grain || 0.02 });
  }

  // 手画的圆：起收笔不相接，略有轻重
  function ring(ctx, cx, cy, r, w, o = {}) {
    const n = 90, a0 = o.start === undefined ? -2.2 : o.start, sweep = o.sweep || 6.12;
    const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = a0 + sweep * t;
      const rr = r * (1 + 0.022 * Math.sin(a * 2 + 1) - 0.03 * t);
      const press = curve([[0, 0.75], [0.07, 1.12], [0.4, 0.8], [0.72, 1.05], [0.93, 0.7], [1, 0.1]], t);
      out.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr, nx: Math.cos(a), ny: Math.sin(a), w: w * press, u: t * sweep * r });
    }
    out.len = sweep * r;
    paint(ctx, out, { grain: 0.012, ...o });
  }

  FB.brush = { glyph, line, ring, paint, trace, spline };
})(globalThis);

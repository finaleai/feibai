// 数学与噪声。纯函数，浏览器与 Node 共用。
(function (g) {
  const FB = g.FB || (g.FB = {});

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  // 与帧率无关的指数趋近
  const damp = (cur, to, rate, dt) => to + (cur - to) * Math.exp(-rate * dt);
  const wrapPi = (a) => {
    a = (a + Math.PI) % (2 * Math.PI);
    return a < 0 ? a + Math.PI : a - Math.PI;
  };

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash3(x, y, z) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // 三维 value noise，值域 0..1
  function noise3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let u = x - xi, v = y - yi, w = z - zi;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const a = lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u);
    const b = lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u);
    const c = lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u);
    const d = lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u);
    return lerp(lerp(a, b, v), lerp(c, d, v), w);
  }

  // 点 p 到线段 ab 的最近距离，防止低帧率时一步跨过目标
  function segDist(ax, ay, az, bx, by, bz, px, py, pz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len2 = dx * dx + dy * dy + dz * dz;
    const t = len2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / len2, 0, 1) : 0;
    return Math.hypot(ax + dx * t - px, ay + dy * t - py, az + dz * t - pz);
  }

  FB.math = { clamp, lerp, smooth, damp, wrapPi, rng, hash3, noise3, segDist };
})(globalThis);

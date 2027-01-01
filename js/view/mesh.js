// 山体网格：每种山形四级精细度，全部并在一份顶点与索引里。
// 每个顶点九个数：位置、法向、(绕山一周的位置, 高度, 凹陷程度)
(function (g) {
  const FB = g.FB || (g.FB = {});
  // 山在画面上宽过这么多像素，才用上一级。网格过密，三角形只有几个像素大，显卡以 2×2 像素为一组着色，同一个像素要重复算好几次
  const WIDE = [700, 200, 90];
  FB.peakLevel = (px) => { const i = WIDE.findIndex((w) => px > w); return i < 0 ? WIDE.length : i; };
  const LOD = [[96, 60], [60, 38], [42, 26], [30, 18]], N = 9;

  FB.peakMeshes = function (templates) {
    const { lookup, rowH, TAU } = FB.peakShape, sum = (f) => LOD.reduce((t, q) => t + f(...q), 0) * templates.length;
    const verts = new Float32Array(sum((a, h) => (a + 1) * (h + 1)) * N), idx = new Uint32Array(sum((a, h) => a * h * 6)); let v = 0, e = 0;
    const parts = templates.map((t) => LOD.map(([na, nh], lv) => {
      const base = v / N, first = e, H = Float64Array.from({ length: nh + 1 }, (_, j) => rowH(j, nh)), r = new Float32Array(na * (nh + 1)), P = new Float64Array(na * (nh + 1) * 3);
      for (let j = 0; j <= nh; j++) {
        const [ox, oz] = t.offset(H[j]);
        for (let i = 0; i < na; i++) {
          const a = (i / na) * TAU, k = j * na + i; r[k] = j === nh ? 0 : lv === 0 ? t.radius(a, H[j]) : lookup(t, a, H[j]);
          P[k * 3] = Math.cos(a) * r[k] + ox; P[k * 3 + 1] = H[j]; P[k * 3 + 2] = Math.sin(a) * r[k] + oz;
        }
      }
      const span = Math.max(1, Math.round(na / 24)), wrap = (i) => ((i % na) + na) % na;
      for (let j = 0; j <= nh; j++) for (let i = 0; i <= na; i++) {
        const c = j * na + (i % na), p = c * 3;
        verts[v] = P[p]; verts[v + 1] = P[p + 1]; verts[v + 2] = P[p + 2];
        if (j === nh) verts[v + 4] = 1;
        else {                                                                    // 法向 = 上下邻点之差 × 左右邻点之差
          const l = (j * na + wrap(i - 1)) * 3, q = (j * na + wrap(i + 1)) * 3, u = ((j + 1) * na + (i % na)) * 3, d = (Math.max(0, j - 1) * na + (i % na)) * 3;
          const ax = P[q] - P[l], ay = P[q + 1] - P[l + 1], az = P[q + 2] - P[l + 2], hx = P[u] - P[d], hy = P[u + 1] - P[d + 1], hz = P[u + 2] - P[d + 2];
          const x = hy * az - hz * ay, y = hz * ax - hx * az, z = hx * ay - hy * ax, s = Math.hypot(x, y, z) || 1; verts[v + 3] = x / s; verts[v + 4] = y / s; verts[v + 5] = z / s;
        }
        let avg = 0; for (let q = -3; q <= 3; q++) avg += r[j * na + wrap(i + q * span)] / 7;                // 凹陷程度：山褶处积墨
        verts[v + 6] = i / na; verts[v + 7] = P[p + 1]; verts[v + 8] = Math.min(1, Math.max(-1, ((avg - r[c]) / Math.max(0.12, avg)) * 5)); v += N;
      }
      for (let j = 0; j < nh; j++) for (let i = 0; i < na; i++) { const a = base + j * (na + 1) + i, b = a + na + 1; idx[e] = a; idx[e + 1] = b; idx[e + 2] = a + 1; idx[e + 3] = a + 1; idx[e + 4] = b; idx[e + 5] = b + 1; e += 6; }
      return { first: first * 4, count: e - first };
    }));
    return { verts, idx, parts };
  };
})(globalThis);

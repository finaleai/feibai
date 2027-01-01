// 换山势。同一首诗换一副山川：峰峦、朱圈、佳景重新安排，每段的性情不变。
// 山势共六十种，以干支为名；今日的山势取今日的干支，同一天里人人相同。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { rng, clamp } = FB.math;

  FB.GANZHI = Array.from({ length: 60 }, (_, i) => '甲乙丙丁戊己庚辛壬癸'[i % 10] + '子丑寅卯辰巳午未申酉戌亥'[i % 12]);
  // 1970 年 1 月 1 日是辛巳日（第 17）。按当地日期算，不受时区影响
  FB.dayOf = (date) => { const d = Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5); return (((d + 17) % 60) + 60) % 60; };

  // 换一种设色：青绿、浅绛、秋山、金碧。与原色相混，不全盖掉
  const PIGMENT = [
    null,
    { top: [0.420, 0.440, 0.500], mid: [0.640, 0.540, 0.420], foot: [0.860, 0.600, 0.430], leaf: [0.560, 0.500, 0.300], sky: [0.960, 0.700, 0.560] },
    { top: [0.260, 0.340, 0.460], mid: [0.700, 0.500, 0.260], foot: [0.860, 0.420, 0.220], leaf: [0.860, 0.340, 0.140], sky: [0.980, 0.640, 0.380] },
    { top: [0.090, 0.280, 0.540], mid: [0.160, 0.520, 0.480], foot: [0.900, 0.700, 0.320], leaf: [0.240, 0.480, 0.280], sky: [0.980, 0.800, 0.480] },
  ];

  // 个别山势头一次排得不好（丝太陡、景被挡住），换用备选的种子。此表由 node tools/check_seeds.js --fix 算出
  const RETRY = { baidi: { 0: 2, 10: 1, 15: 1, 17: 1, 18: 1, 20: 1, 23: 1, 27: 1, 29: 1, 39: 1, 43: 3, 50: 1, 54: 1, 56: 1 }, jiangxue: { 6: 1, 31: 1, 33: 1, 40: 1, 51: 1 }, fengqiao: { 20: 1 } };

  FB.reshape = function (src, shape, salt = (RETRY[src.id] || {})[shape] || 0) {
    const o = JSON.parse(JSON.stringify(src)), R = rng(src.seed * 7919 + shape * 104729 + 11 + salt * 7907), n = src.lines.length, per = src.lines[0].length, span = src.L / n;
    const rnd = (a, b) => a + (b - a) * R(), shuffle = (l) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    o.shape = shape; o.seed = src.seed * 1000 + shape + 1 + salt * 100;

    // 峰：每段仍是原来那几座，高低次序打乱，疏密重排
    o.plane = [];
    for (let k = 0; k < n; k++) {
      const set = src.plane.filter((p) => p[0] >= k * span && p[0] < (k + 1) * span); if (!set.length) continue;
      const a = set[0][0], b = set[set.length - 1][0], gaps = set.slice(1).map((p, i) => (p[0] - set[i][0]) * rnd(0.84, 1.2)), total = gaps.reduce((x, y) => x + y, 0) || 1;
      let s = a + rnd(-14, 14); const end = b + rnd(-14, 14);
      shuffle(set.map((p) => p.slice(1))).forEach(([h, r, kind], i) => { if (i) s += (gaps[i - 1] / total) * (end - a); o.plane.push([Math.round(s), Math.round(clamp(h * rnd(0.9, 1.12), 26, 87)), Math.round(r), kind]); });
    }
    // 字：每句里远山字、月字、日字的位置打乱。卷首第一字总在眼前，相邻两字不同时在深山
    o.spots = []; let deepBefore = false;
    for (let k = 0; k < n; k++) {
      const own = src.spots.slice(k * per, (k + 1) * per); let kinds;
      do { kinds = shuffle(own.map((q) => q[3])); } while ((k === 0 && kinds[0] !== 'plain') || (deepBefore && kinds[0] === 'deep') || kinds.some((q, i) => i && q === 'deep' && kinds[i - 1] === 'deep') || kinds[per - 1] === 'deep' && k === n - 1);
      deepBefore = kinds[per - 1] === 'deep'; const levels = shuffle([22, 34, 48, 60, 74, 88, 40].slice(0, per));
      kinds.forEach((kind, i) => {
        const even = own[0][0] + ((own[per - 1][0] - own[0][0]) * i) / (per - 1), s = Math.round(even * 0.7 + own[i][0] * 0.3 + rnd(-12, 12));
        if (kind === 'deep') { const z = -Math.round(rnd(96, src.sections[k].tall ? 138 : 190)); o.spots.push([s, Math.round(clamp(66 - z * 0.17 + rnd(-4, 14), 70, 116)), z, kind]); }
        else o.spots.push([s, null, 0, kind, levels[i]]);
      });
    }
    // 指定的山跟着那一段的远山字走
    for (const m of o.marks || []) { const k = Math.floor(m[0] / span), q = o.spots.slice(k * per, (k + 1) * per).find((v) => v[3] === 'deep'); m[0] = q[0] + 7; m[1] = q[2] - 56; m[3] = Math.min(m[3], q[1] - 16); }
    // 风道：在原来那一段里，挑一串连着都在画卷平面上的字
    o.winds = [];
    for (const [i0, j0, lift] of src.winds || []) {
      let best = null; const lo = Math.max(0, i0 - 2), hi = Math.min(o.spots.length, j0 + 2);
      for (let a = lo; a < hi; a++) { let b = a; while (b < hi && b - a < 4 && (b === o.spots.length || o.spots[b][2] === 0)) b++; if (b - 1 - a >= 1 && (!best || b - a > best[1] - best[0] + 1)) best = [a, b - 1]; }
      if (best && !o.winds.some((w) => w[0] < best[1] && best[0] < w[1])) o.winds.push([...best, lift]);
    }
    // 景与船挪动位置
    for (const q of o.sights) if (q.s && q.type !== 'mark') q.s = Math.round(clamp(q.s + rnd(-46, 46), 70, src.L - 60));
    if (o.falls) o.falls = o.falls.map((s) => Math.round(s + rnd(-60, 60)));
    if (o.lamps) o.lamps = o.lamps.map((s) => Math.round(s + rnd(-24, 24)));
    const pig = PIGMENT[shape % 4]; if (pig) for (const t of o.look.tint) for (const k in pig) t[k] = t[k].map((v, i) => (i < 3 ? Math.round((v * 0.35 + pig[k][i] * 0.65) * 1000) / 1000 : v));
    return o;
  };
})(globalThis);

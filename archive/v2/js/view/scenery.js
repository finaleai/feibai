// 点景布置：给每座山种树，安放楼塔舟舍与云带。位置来自山体半径表，树长在坡面上而不是飘着。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { rng } = FB.math;

  FB.createScenery = function (world) {
    const R = rng(4207 + world.seed), C = FB.CELLS, T = world.TAU, D = world.scroll.scene, last = world.sections[world.sections.length - 1];
    const rnd = (a, b) => a + (b - a) * R(), pick = (l) => l[Math.floor(R() * l.length)];
    const items = [], mists = [], movers = [];

    const surface = (p, a, h) => {
      const t = world.templates[p.k], r = world.lookup(t, a, h), [ox, oz] = t.offset(h);
      const lx = (Math.cos(a) * r + ox) * p.R, lz = (Math.sin(a) * r + oz) * p.R;
      return [p.x + lx * p.cos - lz * p.sin, h * p.H, p.z + lx * p.sin + lz * p.cos, Math.cos(a) * p.cos - Math.sin(a) * p.sin];
    };
    const put = (x, y, z, w, h, cell, o = {}) => items.push({ x, y, z, w, h, cell, flip: 1, sway: 0, tx: x, tz: z, glow: 0, foot: 0, leaf: 0, peak: null, ...o });

    // 各卷的树不同：[寻常坡面, 峭壁顶, 远处成丛, 前景]
    const kit = D.trees || {}, pickOf = (l) => l.map((n) => C[n]);
    const trees = { slope: pickOf(kit.slope || ['tree', 'pine', 'grove', 'pine2', 'tree', 'bare']), top: pickOf(kit.top || ['pine', 'pine2', 'pine', 'tree']), far: pickOf(kit.far || ['grove', 'grove2']), fore: pickOf(kit.fore || ['tree', 'pine2', 'bare', 'grove', 'pine', 'grove2']) };
    const evergreen = new Set([C.pine, C.pine2, C.cliffPine]), leafOf = (cell) => (cell === C.plum ? 2 : evergreen.has(cell) ? (kit.pine ?? 0.8) : cell === C.bare ? 0.25 : 1);
    const lowRings = world.glyphs.filter((q) => q.y < 46 && q.z === 0);
    for (const p of world.peaks) {
      const kind = world.templates[p.k].kind, steep = kind === 'needle' || kind === 'slab' || kind === 'horn';
      if (p.row > 4 || p.H < 10) continue;
      const near = p.row <= 1 || p.plane;
      const n = p.side ? 2 : p.fore ? 3 + Math.floor(R() * 4) : near ? 6 + Math.floor(p.R * 0.13) : p.row === 2 ? 6 : 4;
      const deck = trees.fore.slice().sort(() => R() - 0.5), lean = R() < 0.5 ? 1 : -1;   // 前景每坡各树不重样，也不镜像
      for (let i = 0; i < n; i++) {
        const top = R() < 0.45, h = top ? rnd(0.84, 0.985) : 1 - R() ** 1.3 * 0.62;
        // 朝南的一面多种些，那是看画的人看得见的一面
        const south = Math.atan2(p.cos, p.sin), a = R() < 0.7 ? south + rnd(-1.7, 1.7) : R() * T;
        const [x, y, z, nx] = surface(p, a, h);
        if (p.fore && lowRings.some((q) => Math.abs(q.s + x) < 34)) continue;
        if (steep && h < 0.88 && Math.abs(nx) <= 0.35) continue;                     // 崖面正中不长树
        let cell, w, ht;
        if (steep && h < 0.88 && Math.abs(nx) > 0.35) { cell = C.cliffPine; ht = w = rnd(8, 13); }
        else if (steep) { cell = pick(trees.top); ht = w = rnd(8, 13); }
        else if (p.row >= 3) { cell = pick(trees.far); ht = w = rnd(15, 24); }
        else { cell = pick(trees.slope); ht = w = rnd(8, 14); }
        if (p.fore) { cell = deck[i % deck.length]; ht = w = rnd(15, 24); }
        if (cell === C.grove || cell === C.grove2) { w *= 1.35; ht *= 1.35; }
        const flip = cell === C.cliffPine ? (nx >= 0 ? 1 : -1) : p.fore ? lean : R() < 0.5 ? 1 : -1;
        put(x + (cell === C.cliffPine ? flip * w * 0.42 : 0), y - (cell === C.cliffPine ? ht * 0.1 : ht * 0.05), z, w, ht, cell,
          { flip, sway: cell === C.cliffPine ? 0.004 : 0.014, tx: p.x, tz: p.z, peak: p, foot: h, leaf: leafOf(cell) });
      }
    }

    // 佳景：不动的先安放好，会动的每帧再算
    const LAMPS = new Set(['hall', 'pagoda', 'pavilion', 'huts', 'temple', 'wall', 'bell', 'lampboat']);
    for (const q of world.sights) {
      if (!q.base || q.type === 'fall') continue;
      const cell = C[q.cell], [x, y, z] = q.base, onPeak = q.type === 'top' || q.type === 'mark';
      put(x, y - (q.type === 'cliff' ? q.size * 0.55 : 0), z, q.size, q.size, cell, { tx: onPeak && q.peak ? q.peak.x : x, tz: onPeak && q.peak ? q.peak.z + (q.type === 'mark' ? 90 : 0) : z * 0.8, glow: LAMPS.has(q.cell) ? 1 : 0, foot: q.type === 'place' ? 0.12 : 1, leaf: q.def.leaf || 0, sway: q.type === 'cliff' ? 0.05 : 0, own: q });
      if (q.type === 'shore' && !q.def.bare) { put(x + 20, y, z + 2, 19, 19, pick(trees.slope), { sway: 0.012, foot: 1, leaf: 1 }); put(x - 19, y, z - 3, 16, 16, pick(trees.slope), { sway: 0.012, foot: 1, leaf: 1 }); }
    }
    const onTop = (s, z0, z1, cell, size) => {
      const p = world.peaks.filter((p) => !p.south && !p.plane && !p.fore && p.z < z0 && p.z > z1 && Math.abs(p.x + s) < 130).sort((a, b) => b.H - a.H)[0];
      if (p) { const [ax, az] = world.axis(p, 0.96); put(ax, p.H * 0.94, az + 2, size, size, cell, { tx: p.x, tz: p.z, glow: 1, foot: 1 }); }
    };
    for (const [s, z0, z1, cell, size] of D.tops || []) onTop(s, z0, z1, C[cell], size);

    // 江岸人家与芦苇
    for (const [s, z] of D.huts || []) {
      put(-s, -0.6, z, 27, 27, C.huts, { glow: 1, foot: 1 });
      put(-s - 22, -0.6, z + 3, 20, 20, pick(trees.far), { sway: 0.012, foot: 1, leaf: 1 }); put(-s + 21, -0.6, z - 4, 17, 17, pick(trees.slope), { sway: 0.012, foot: 1, leaf: 1 });
    }
    for (const [s0, s1, n] of D.reeds || []) for (let i = 0; i < n; i++) put(-rnd(s0, s1), -0.4, rnd(-62, -34), rnd(7, 12), rnd(7, 12), C.reeds, { sway: 0.03, foot: 1, flip: pick([1, -1]), leaf: 0.7 });
    for (const [s, z, size, cell, leaf = 0] of D.props || []) put(-s, -0.5, z, size, size, C[cell], { foot: 1, leaf, glow: leaf ? 0 : 1 });

    for (const [s, z, size, cell, v, range] of D.boats || []) movers.push({ s, z, size, cell: C[cell], v, range, ph: R() * 9 });
    for (const [s, y, z] of D.geese || []) movers.push({ goose: true, s, y, z, v: 5, range: 420, ph: R() * 9 });
    const live = world.sights.filter((q) => q.moves || q.type === 'race').map((q) => ({ ...q, cell: C[q.type === 'race' ? world.scroll.race.cell : q.cell] }));

    // 云带：在层与层之间横过，把山腰隔开
    const bands = [[-34, 5, 70, 0.62], [-104, 10, 96, 0.9], [-178, 16, 120, 0.92], [-268, 24, 150, 0.9], [-372, 32, 190, 0.85], [-490, 40, 230, 0.8]];
    bands.forEach(([z, y, gap, al], i) => {
      for (let s = -120; s < world.L + 200; s += gap * rnd(0.75, 1.5)) {
        const sec = world.sections.find((q) => s < q.to) || last, gorge = sec.tall ? 0.8 : 1;
        mists.push({ x: -s, y: y * rnd(0.6, 1.7) * gorge, z: z + rnd(-9, 9), w: gap * rnd(1.9, 3.2), h: (17 + i * 7) * rnd(0.8, 1.5), seed: R() * 40, a: al * rnd(0.65, 1), v: rnd(0.4, 1.4) });
      }
    });
    // 南岸的云，只在入画后出现
    for (let s = 0; s < world.L; s += rnd(90, 190)) mists.push({ x: -s, y: rnd(6, 26), z: rnd(60, 230), w: rnd(120, 260), h: rnd(20, 44), seed: R() * 40, a: rnd(0.5, 0.85), v: rnd(0.4, 1.2), south: true });

    return { items, mists, movers, live };
  };
})(globalThis);

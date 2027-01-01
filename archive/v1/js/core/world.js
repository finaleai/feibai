// 山水的骨架：山形模板、布局、碰撞。渲染与规则用同一份半径表，所见即所撞。
// 坐标：画卷自右向左展开，前进方向为 -x；y 向上；观者在 +z（南岸），远山在 -z。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, rng, noise3 } = FB.math;
  const TAU = Math.PI * 2;

  FB.SCROLL_CAM = { y: 62, z: 282 };                                   // 展卷视角的机位
  FB.BAND = { min: 8, max: 104 };                                      // 画卷平面的可飞高度
  FB.BOUNDS = { x0: -(FB.poem.L + 90), x1: 60, z0: -430, z1: 300, y0: 7, y1: 158 };

  // ---------- 山形模板 ----------
  const cap = (h, h0) => (h < h0 ? 1 : Math.sqrt(Math.max(0, 1 - ((h - h0) / (1 - h0)) ** 2)));
  const PROFILE = {
    needle: (h) => (0.42 + 0.58 * (1 - smooth(0, 0.46, h)) ** 1.5) * cap(h, 0.78), // 石柱，峭壁直立
    dome: (h) => Math.max(0, 1 - h ** 1.7) ** 0.72,                                  // 圆峰
    slab: (h) => lerp(1, 0.6, h ** 0.8) * cap(h, 0.82),                              // 巨嶂
    cone: (h) => Math.hypot((1 - h) ** 1.12 * (1 + 0.22 * Math.sin(h * Math.PI)), 0.3 * Math.sqrt(1 - h) * h),   // 披麻缓坡，山头浑圆
    horn: (h) => Math.hypot((1 - h) ** 0.92 * (1 - 0.18 * Math.sin(h * Math.PI)), 0.17 * Math.sqrt(1 - h) * h),  // 尖峰
  };
  const KINDS = Object.keys(PROFILE);
  const PER_KIND = 3;

  function makeTemplate(kind, variant) {
    const seed = KINDS.indexOf(kind) * 31.7 + variant * 11.3 + 2.1;
    const R = rng(977 + KINDS.indexOf(kind) * 101 + variant * 17);
    const steep = kind === 'needle' || kind === 'slab';
    // 侧肩：主峰旁依附的次峰，让轮廓有起落
    const lobes = Array.from({ length: kind === 'needle' ? 2 : 3 }, () => ({
      a: R() * TAU, top: 0.34 + R() * 0.4, ext: (steep ? 0.2 : 0.3) * (0.6 + R() * 0.7), w: 0.42 + R() * 0.4,
    }));
    const leanA = R() * TAU, lean = (kind === 'horn' ? 0.2 : 0.1) * (0.5 + R());
    const foldAmp = { needle: 0.3, dome: 0.17, slab: 0.32, cone: 0.27, horn: 0.34 }[kind];
    const stepAmp = { needle: 0.2, dome: 0.16, slab: 0.22, cone: 0.42, horn: 0.5 }[kind];
    const ell = kind === 'slab' ? 0.28 : 0.1;

    const radius = (a, h) => {
      const c = Math.cos(a), s = Math.sin(a);
      let r = PROFILE[kind](h) * (1 + ell * Math.cos(2 * a));
      for (const q of lobes) {
        const d = Math.abs(Math.atan2(Math.sin(a - q.a), Math.cos(a - q.a))) / q.w;
        if (d < 2.4) r += q.ext * Math.exp(-d * d) * (1 - smooth(q.top - 0.16, q.top, h)) * (1 - 0.35 * h);
      }
      // 山褶：两层起脊噪声，越往下越开张
      const n1 = noise3(c * 2.3 + seed, s * 2.3 - seed, h * 1.6 + seed);
      const n2 = noise3(c * 5.2 - seed, s * 5.2 + seed, h * 2.4 - seed);
      const ridge = (1 - Math.abs(2 * n1 - 1)) * 0.65 + (1 - Math.abs(2 * n2 - 1)) * 0.35;
      const ledge = noise3(c * 1.4 + seed * 3, h * 5.5, s * 1.4) * 0.62 + noise3(c * 2.6 - seed, h * 13, s * 2.6) * 0.38 - 0.5;
      const topFade = 1 - 0.7 * smooth(0.8, 1, h);
      return Math.max(0, r * (1 + ((ridge - 0.62) * 2 * foldAmp + ledge * stepAmp) * topFade));
    };
    const offset = (h) => {
      const k = lean * h ** 1.5;
      return [Math.cos(leanA) * k, Math.sin(leanA) * k];
    };
    return { kind, radius, offset, table: null };
  }

  // 半径表：角向 TA、纵向 TH+1 行；顶部行距更密，圆顶才圆
  const TA = 64, TH = 40;
  const rowH = (j, n) => 1 - (1 - j / n) ** 1.5;
  const rowOf = (h, n) => n * (1 - (1 - h) ** (1 / 1.5));
  function bake(t) {
    const tab = new Float32Array(TA * (TH + 1));
    for (let j = 0; j <= TH; j++) for (let i = 0; i < TA; i++) tab[j * TA + i] = j === TH ? 0 : t.radius((i / TA) * TAU, rowH(j, TH));
    t.table = tab;
    t.rMax = tab.reduce((m, v) => Math.max(m, v), 0) + 0.3;
    return t;
  }
  function lookup(t, a, h) {
    const fj = clamp(rowOf(h, TH), 0, TH - 1e-4), j = Math.floor(fj), v = fj - j;
    let fi = (a / TAU) * TA; fi = ((fi % TA) + TA) % TA;
    const i = Math.floor(fi), u = fi - i, i1 = (i + 1) % TA, i0 = i % TA, T = t.table;
    return lerp(lerp(T[j * TA + i0], T[j * TA + i1], u), lerp(T[(j + 1) * TA + i0], T[(j + 1) * TA + i1], u), v);
  }

  // ---------- 布局 ----------
  // 画卷平面上要飞越的山 [s, 高, 半径, 山形]
  const PLANE = [
    [285, 34, 46, 'cone'], [560, 45, 48, 'dome'], [775, 42, 40, 'horn'],
    [1310, 30, 44, 'cone'], [1545, 48, 44, 'dome'], [1700, 64, 40, 'horn'],
    [1855, 72, 34, 'needle'], [1960, 48, 30, 'slab'], [2060, 80, 36, 'needle'], [2170, 60, 32, 'horn'],
    [2285, 82, 36, 'slab'], [2400, 56, 30, 'needle'], [2522, 84, 38, 'needle'], [2652, 62, 34, 'horn'],
    [2765, 50, 42, 'cone'], [2870, 66, 40, 'horn'], [2985, 54, 38, 'dome'], [3100, 80, 42, 'horn'],
    [3213, 62, 38, 'cone'], [3325, 86, 44, 'horn'], [3440, 70, 40, 'dome'], [3528, 58, 42, 'cone'],
  ];
  // 北岸层峦，由近及远 [z, z 抖动, 间距, 高下限, 高上限, 半径下限, 半径上限, 山形…]
  const ROWS = [
    [ // 白帝晨云：开阔，云多
      [-74, 12, 66, 14, 38, 38, 56, 'cone', 'dome'],
      [-152, 18, 86, 44, 96, 44, 68, 'horn', 'cone'],
      [-252, 24, 104, 84, 142, 58, 88, 'horn', 'cone'],
      [-372, 30, 120, 112, 180, 90, 130, 'cone', 'horn'],
      [-525, 40, 150, 146, 226, 120, 170, 'cone', 'horn'],
    ],
    [ // 千里江陵：江面宽，山势低远
      [-122, 18, 104, 12, 38, 50, 80, 'cone'],
      [-222, 28, 112, 34, 82, 70, 110, 'cone', 'dome'],
      [-342, 30, 130, 62, 124, 90, 130, 'cone', 'horn'],
      [-482, 40, 150, 96, 168, 120, 170, 'cone', 'horn'],
      [-630, 40, 180, 130, 210, 140, 200, 'cone', 'horn'],
    ],
    [ // 两岸峡深：峭壁夹江
      [-60, 6, 52, 66, 138, 26, 42, 'needle', 'slab'],
      [-116, 12, 62, 98, 168, 34, 56, 'needle', 'slab'],
      [-195, 20, 82, 128, 196, 50, 80, 'slab', 'needle', 'horn'],
      [-305, 30, 112, 150, 224, 80, 120, 'slab', 'horn'],
      [-450, 40, 142, 172, 252, 110, 160, 'horn', 'slab'],
    ],
    [ // 万重山外：层层推远
      [-68, 8, 58, 24, 54, 38, 58, 'cone', 'horn'],
      [-130, 14, 66, 54, 96, 48, 72, 'horn', 'cone'],
      [-202, 18, 84, 84, 130, 52, 78, 'horn', 'cone'],
      [-288, 20, 92, 108, 164, 72, 104, 'cone', 'horn'],
      [-390, 25, 112, 134, 200, 90, 130, 'horn', 'cone'],
      [-510, 30, 134, 162, 234, 110, 160, 'cone', 'horn'],
      [-650, 40, 160, 190, 268, 140, 200, 'cone', 'horn'],
    ],
  ];
  const FALLS = [1935, 2140, 2440, 3005]; // 挂瀑布的位置

  FB.createWorld = function ({ seed = 23 } = {}) {
    const templates = [];
    for (const kind of KINDS) for (let v = 0; v < PER_KIND; v++) templates.push(bake(makeTemplate(kind, v)));
    const R = rng(seed);
    const between = (a, b) => a + (b - a) * R();
    const peaks = [];

    function add(s, z, r, h, kind, extra) {
      const k = KINDS.indexOf(kind) * PER_KIND + Math.floor(R() * PER_KIND);
      const p = { x: -s, z, R: r, H: h, k, rot: R() * TAU, seed: R(), plane: false, south: false, row: 0, fall: -1, ...extra };
      p.cos = Math.cos(p.rot); p.sin = Math.sin(p.rot);
      peaks.push(p);
      return p;
    }

    for (const [s, h, r, kind] of PLANE) add(s, 0, r, h, kind, { plane: true });
    // 白帝城所在的山
    add(462, -168, 62, 82, 'slab', { row: 1, keep: true, mark: 'baidi' });

    FB.poem.sections.forEach((sec, si) => {
      ROWS[si].forEach(([z, jz, gap, h0, h1, r0, r1, ...kinds], row) => {
        for (const south of [false, true]) {
          if (south && row > 3) continue;
          const from = si === 0 ? -260 : sec.from, to = si === 3 ? sec.to + 20 : sec.to;
          for (let s = from + R() * gap; s < to; s += gap * between(0.72, 1.28)) {
            // 低频起伏让群山有主有宾，而不是一排等高的齿
            const group = 0.6 + 0.62 * noise3(s / 165, row * 5.3 + (south ? 40 : 0), 3.7);
            // 卷尾山势渐低，留出空白
            const ends = si === 3 ? 1 - 0.75 * smooth(3480, 3640, s) : 1;
            const h = between(h0, h1) * group * lerp(0.35, 1, ends);
            const zz = (z + between(-jz, jz)) * (south ? -0.86 : 1);
            // 峡谷之外的远山不顶到画边，上方留天；峡谷则任其出画
            const cap = si === 2 || south ? 1e9 : FB.SCROLL_CAM.y + (FB.SCROLL_CAM.z - zz) * between(0.092, 0.134);
            const r = between(r0, r1), top = Math.min(h, cap);
            add(s, zz, r, top, kinds[Math.floor(R() * kinds.length)], { row: row + 1, south });
            // 主峰带侧峰，连成起伏的山脊
            if (si !== 2 && !south && row > 0) for (const side of [-1, 1]) {
              if (R() < 0.78) add(s + side * r * between(0.7, 1.25), zz + between(-0.25, 0.25) * r, r * between(0.5, 0.82), top * between(0.42, 0.84), R() < 0.55 ? 'horn' : 'cone', { row: row + 1, south, side: true });
            }
          }
        }
      });
      // 前景浓墨矮坡，压住画脚
      for (let s = sec.from + R() * 80; s < sec.to; s += between(70, 170)) {
        const z = between(66, 124);
        add(s, z, between(30, 52), between(9, 15) + (z - 66) * 0.2, R() < 0.6 ? 'cone' : 'dome', { row: 0, fore: true });
      }
    });

    // 非平面上的山让出画卷平面
    for (const p of peaks) {
      if (p.plane) continue;
      const need = p.R * templates[p.k].rMax + 8;
      if (Math.abs(p.z) < need) p.z = Math.sign(p.z || -1) * need;
    }

    const world = { L: FB.poem.L, glyphs: FB.poem.glyphs, sections: FB.poem.sections, templates, peaks: null, lookup, rowH, TAU };

    // ---------- 碰撞 ----------
    function hitPeak(p, x, y, z, margin, rise) {
      const H = p.south ? p.H * rise : p.H;
      if (H < 3 || y > H + margin) return null;
      const t = templates[p.k];
      const dx = x - p.x, dz = z - p.z, reach = p.R * t.rMax + margin;
      if (dx * dx + dz * dz > reach * reach) return null;
      const h = clamp(y / H, 0, 1);
      const [ox, oz] = t.offset(h);
      const lx = (dx * p.cos + dz * p.sin) / p.R - ox, lz = (-dx * p.sin + dz * p.cos) / p.R - oz;
      const d = Math.hypot(lx, lz);
      const depth = lookup(t, Math.atan2(lz, lx), h) * p.R + margin - d * p.R;
      if (depth <= 0) return null;
      const ux = d > 1e-5 ? lx / d : 1, uz = d > 1e-5 ? lz / d : 0;
      return { p, h, H, depth, nx: ux * p.cos - uz * p.sin, nz: ux * p.sin + uz * p.cos };
    }

    // 沿画卷分格，查询只看邻近的山
    const CELL = 100;
    let grid = new Map();
    function index() {
      grid = new Map();
      for (const p of world.peaks) {
        const r = p.R * templates[p.k].rMax + 12;
        for (let c = Math.floor((p.x - r) / CELL); c <= Math.floor((p.x + r) / CELL); c++) {
          if (!grid.has(c)) grid.set(c, []);
          grid.get(c).push(p);
        }
      }
    }
    const near = (x) => grid.get(Math.floor(x / CELL)) || [];

    function hit(x, y, z, margin, rise) {
      let best = null;
      for (const p of near(x)) {
        const q = hitPeak(p, x, y, z, margin, rise);
        if (q && (!best || q.depth > best.depth)) best = q;
      }
      return best;
    }

    // 某点的山体高度（取最高的一层）
    function heightAt(x, z, rise) {
      let top = 0;
      for (const p of near(x)) {
        const H = p.south ? p.H * rise : p.H;
        if (H <= top) continue;
        for (let j = TH; j >= 0; j--) {
          const y = rowH(j, TH) * H;
          if (y <= top) break;
          if (hitPeak(p, x, y, z, 0, rise)) { top = y; break; }
        }
      }
      return top;
    }

    function axis(p, h) {
      const [ox, oz] = templates[p.k].offset(h);
      return [p.x + (ox * p.cos - oz * p.sin) * p.R, p.z + (ox * p.sin + oz * p.cos) * p.R];
    }

    Object.assign(world, { hit, hitPeak, heightAt, axis });

    // ---------- 为每个字清出空间与视线 ----------
    const cam = FB.SCROLL_CAM;
    const low = (p, h) => { p.H = Math.min(p.H, h); if (p.H < 9) p.dead = true; };
    for (const q of world.glyphs) {
      for (const p of peaks) {
        if (p.plane || p.dead || Math.abs(p.x + q.s) > 260) continue;
        for (let i = 0; i < 40; i++) {                       // 字圈四周
          const y = 1 - (2 * (i + 0.5)) / 40, r = Math.sqrt(1 - y * y), a = i * 2.399963;
          if (hitPeak(p, -q.s + Math.cos(a) * r * 12, q.y + y * 12, q.z + Math.sin(a) * r * 12, 3, 1)) { low(p, q.y - 18); break; }
        }
        if (p.south) continue;
        for (let i = 0; i <= 60 && !p.dead; i++) {           // 从画卷机位望过去的视线
          const t = i / 60, y = lerp(q.y, cam.y, t), z = lerp(q.z, cam.z, t);
          if (hitPeak(p, -q.s, y, z, 9, 0)) low(p, y - 11);
        }
      }
    }
    world.peaks = peaks.filter((p) => !p.dead);
    index();

    // 瀑布挂在迎向观者的峭壁上
    for (const s of FALLS) {
      let best = null, bd = 1e9;
      for (const p of world.peaks) {
        if (p.plane || p.south || p.fore || p.z < -170 || p.H < 70) continue;
        const d = Math.abs(p.x + s) - p.H * 0.2;
        if (d < bd) { bd = d; best = p; }
      }
      if (best) best.fall = ((Math.atan2(best.cos, best.sin) + TAU) % TAU) / TAU; // 世界 +z 在山体局部坐标里的方位
    }
    return world;
  };
})(globalThis);

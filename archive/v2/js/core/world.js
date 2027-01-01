// 山水的骨架：山形模板、布局、碰撞。渲染与规则用同一份半径表，所见即所撞。
// 坐标：画卷自右向左展开，前进方向为 -x；y 向上；观者在 +z（南岸），远山在 -z。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, rng, noise3 } = FB.math;
  const TAU = Math.PI * 2;

  FB.SCROLL_CAM = { y: 62, z: 282 };                                   // 展卷视角的机位
  FB.BAND = { min: 8, max: 104 };                                      // 画卷平面的可飞高度
  FB.BOUNDS = { x1: 60, z0: -430, z1: 300, y0: 7, y1: 158 };          // 卷尾一侧由诗卷长度决定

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

  FB.peakShape = { lookup, rowH, TAU };
  // 山形模板各卷共用，只生成一次
  let shared = null;
  FB.peakTemplates = () => {
    if (!shared) { shared = []; for (const kind of KINDS) for (let v = 0; v < PER_KIND; v++) shared.push(bake(makeTemplate(kind, v))); }
    return shared;
  };

  // ---------- 布局 ----------
  FB.createWorld = function ({ scroll = FB.scrolls[0], seed = scroll.seed } = {}) {
    const templates = FB.peakTemplates(), L = scroll.L, nsec = scroll.lines.length, span = L / nsec;
    const sections = scroll.sections.map((q, i) => ({ ...q, from: i * span, to: (i + 1) * span })), last = nsec - 1;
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

    for (const [s, h, r, kind] of scroll.plane) add(s, 0, r, h, kind, { plane: true });
    for (const [s, z, r, h, kind, mark] of scroll.marks || []) add(s, z, r, h, kind, { row: 1, keep: true, mark });

    sections.forEach((sec, si) => {
      scroll.rows[si].forEach(([z, jz, gap, h0, h1, r0, r1, ...kinds], row) => {
        for (const south of [false, true]) {
          if (south && row > 3) continue;
          const from = si === 0 ? -260 : sec.from, to = si === last ? sec.to + 20 : sec.to;
          for (let s = from + R() * gap; s < to; s += gap * between(0.72, 1.28)) {
            // 低频起伏让群山有主有宾，而不是一排等高的齿
            const group = 0.6 + 0.62 * noise3(s / 165, row * 5.3 + (south ? 40 : 0), 3.7);
            // 卷尾山势渐低，留出空白
            const ends = si === last ? 1 - 0.75 * smooth(L - 120, L + 40, s) : 1;
            const h = between(h0, h1) * group * lerp(0.35, 1, ends);
            const zz = (z + between(-jz, jz)) * (south ? -0.86 : 1);
            // 峡谷之外的远山不顶到画边，上方留天；峡谷则任其出画
            const cap = sec.tall || south ? 1e9 : FB.SCROLL_CAM.y + (FB.SCROLL_CAM.z - zz) * between(0.092, 0.134);
            const r = between(r0, r1), top = Math.min(h, cap);
            add(s, zz, r, top, kinds[Math.floor(R() * kinds.length)], { row: row + 1, south });
            // 主峰带侧峰，连成起伏的山脊
            if (!sec.tall && !south && row > 0) for (const side of [-1, 1]) {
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

    // 轻舟走近山背后：先沿近山山脚定出水道，北岸的山再退到水道之外
    let channel = null; const race = scroll.race;
    if (race) {
      const near = peaks.filter((p) => p.plane), a = race.from - 40, b = L + 60;
      channel = FB.layChannel((x, y, z, m) => near.some((p) => hitPeak(p, x, y, z, m, 0)), a, b);
      for (const p of peaks) {
        if (p.plane || p.south || p.fore) continue;
        const r = p.R * templates[p.k].rMax; let bank = 0;
        for (let s = Math.max(a, -p.x - r); s <= Math.min(b, -p.x + r); s += 8) bank = Math.min(bank, channel(s));
        if (bank && p.z + r > bank - 9) p.z = bank - 9 - r;
      }
    }

    // 画卷平面上某处的山高。字的高度没有写明时（换出来的山势），在这里按山形落定：不低于山头，尽量贴近想要的高度
    const wall = peaks.filter((p) => p.plane);
    const wallTop = (s) => { let y = 0; for (const p of wall) if (Math.abs(p.x + s) < p.R * templates[p.k].rMax + 14) while (y < p.H + 2 && (hitPeak(p, -s, y, 0, 0, 0) || hitPeak(p, -s, y, -9, 0, 0) || hitPeak(p, -s, y, 9, 0, 0))) y += 1.5; return y; };
    const settle = (s0, want, min) => {
      let best = null; s0 = Math.max(s0, min);
      for (let d = 0; d <= 24; d += 4) for (const s of d ? [s0 + d, s0 - d] : [s0]) {
        if (s < min) continue;
        let need = 17; for (let k = -98; k <= 98; k += 3.5) { const t = wallTop(s + k); if (t > 0) need = Math.max(need, t + 14 - Math.max(0, Math.abs(k) - 14) * 0.9); }      // 紧挨着高山的字不能太低，否则来不及爬升
        const y = Math.min(94, Math.max(want, need)), cost = Math.abs(y - want) + d * 0.6 + (need > 94 ? 999 : 0); if (!best || cost < best[2]) best = [s, y, cost];
      }
      return best;
    };
    const per = scroll.lines[0].length; let prev = -99;
    const glyphs = scroll.lines.join('').split('').map((ch, i) => {
      let [s, y, z, kind, want] = scroll.spots[i]; if (y === null) [s, y] = settle(s, want, prev + 80); prev = s;
      return { i, ch, line: Math.floor(i / per), col: i % per, s, y, z, kind };
    });
    // 立在岸边、浮在水上的景：挪到前面没有山挡着的地方
    const placed = {};
    for (const d of scroll.sights) if (['place', 'leap', 'boat'].includes(d.type)) {
      let best = null; for (let k = 0; k <= 84; k += 6) for (const s of k ? [d.s + k, d.s - k] : [d.s]) { let m = 0; const half = d.size * 0.5 + (d.range || 0) * 0.25; for (let e = -half; e <= half; e += 4) m = Math.max(m, wallTop(s + e)); const cost = m * 1.4 + k * 0.35; if (!best || cost < best[1]) best = [s, cost]; }
      placed[d.name] = [-best[0], d.z];
    }
    const world = { scroll, seed, L, per, lines: scroll.lines, glyphs, sections, bounds: { ...FB.BOUNDS, x0: -(L + 90) }, templates, peaks: null, channel, placed, lookup, rowH, TAU };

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

    // 从展卷机位的四个角度看过去，有几个角度不被前面的山挡住
    function open(x, y, z, own) {
      let ok = 0; const E = FB.SCROLL_CAM;
      for (const off of [-50, -15, 20, 55]) {
        let clear = true;
        for (let i = 1; i < 26 && clear; i++) { const t = i / 26, q = hit(lerp(x, x - off, t), lerp(y, E.y, t), lerp(z, E.z, t), 1, 0); if (q && q.p !== own) clear = false; }
        if (clear) ok++;
      }
      return ok;
    }

    Object.assign(world, { hit, hitPeak, heightAt, axis, open });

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
    for (const d of scroll.sights) if (d.type === 'place') {   // 立着的景同样要露得出来
      const [x, z] = placed[d.name], h = d.size * 0.4;
      for (const p of peaks) {
        if (p.plane || p.south || p.dead || Math.abs(p.x - x) > 260) continue;
        for (const [a, b] of [[0, 0], [d.size * 0.45, 0], [-d.size * 0.45, 0], [0, -7], [0, 7]]) if (hitPeak(p, x + a, 3, z + b, 3, 0)) { p.dead = true; break; }
        for (const e of [-0.3, 0.3]) for (let i = 1; i <= 50 && !p.dead; i++) { const t = i / 50, y = lerp(h, cam.y, t); if (hitPeak(p, x + d.size * e * (1 - t), y, lerp(z, cam.z, t), 2, 0)) low(p, Math.max(0, y - 4)); }
      }
    }
    world.peaks = peaks.filter((p) => !p.dead);
    index();

    // 瀑布挂在迎向观者的峭壁上
    for (const s of scroll.falls || []) {
      let best = null, bd = 1e9;
      for (const p of world.peaks) {
        if (p.plane || p.south || p.fore || p.fall >= 0 || p.z < -170 || p.H < 70 || Math.abs(p.x + s) > 160) continue;
        const d = Math.abs(p.x + s) - p.H * 0.2 - open(p.x, p.H * 0.46, p.z + p.R * 0.8, p) * 26;      // 挡住了的瀑布没有意思
        if (d < bd) { bd = d; best = p; }
      }
      if (best) best.fall = ((Math.atan2(best.cos, best.sin) + TAU) % TAU) / TAU; // 世界 +z 在山体局部坐标里的方位
    }
    world.sights = FB.placeSights(world);
    world.threads = FB.layThreads(world);
    world.winds = FB.layWinds(world);
    world.lamps = FB.moorLamps(world);
    // 钟声从寺里荡出来：到了 from 以后，每隔 every 秒敲一下，声波以 speed 向外走
    const b = scroll.bell; world.bell = null;
    if (b) { const q = world.sights.find((v) => v.name === b.sight); world.bell = { ...b, i: q.i, x: -q.s, y: q.y, z: q.z }; }
    world.threadNear = (k, x, y, z) => FB.threadNear(world.threads[k], x, y, z);
    return world;
  };
})(globalThis);

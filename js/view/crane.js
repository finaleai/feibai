// 白鹤。身、颈、喙、足是放样的管；每根飞羽、覆羽各是一片薄片，随扑翅张开、收拢，边缘才利落。
// 设色依曾我萧白《鹤图》：颈黑、枕白，近身的次级与三级飞羽墨黑，翅尖初级飞羽留白，朱顶。
// 顶点只带“在哪片羽的哪个位置”，颜色与墨线由着色器按屏幕像素去勾，鹤画得多大都一样清楚。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, damp } = FB.math;

  // 顶点第三组：(横向, 纵向, 种类, 散)。种类：0 身 1 足 2 白羽 3 墨羽 4 覆羽 5 翼膊
  const FLOATS = 10, BODY = 0, LEG = 1, WHITE = 2, INK = 3, COVERT = 4, ARM = 5;
  // 脊线 [前后, 上下, 竖半径, 横半径]，由尾到喙
  const SPINE = [
    [-1.62, 0.075, 0.012, 0.05], [-1.42, 0.065, 0.062, 0.10], [-1.08, 0.045, 0.135, 0.165], [-0.68, 0.015, 0.215, 0.225], [-0.22, -0.02, 0.285, 0.272], [0.24, -0.035, 0.305, 0.282],
    [0.62, -0.012, 0.252, 0.236], [0.94, 0.045, 0.175, 0.166], [1.24, 0.115, 0.118, 0.112], [1.62, 0.182, 0.088, 0.083], [2.02, 0.230, 0.075, 0.070], [2.38, 0.262, 0.074, 0.069],
    [2.62, 0.292, 0.094, 0.082], [2.79, 0.300, 0.104, 0.088], [2.94, 0.284, 0.084, 0.070], [3.06, 0.264, 0.050, 0.043], [3.34, 0.238, 0.030, 0.026], [3.74, 0.206, 0.004, 0.004],
  ];
  const SEG = 14, SUB = 3, ROWS = (SPINE.length - 1) * SUB + 1, LS = 8, LC = 6;
  const rings = [];
  for (let i = 0; i < ROWS; i++) {
    const k = Math.min(SPINE.length - 2, Math.floor(i / SUB)), t = i / SUB - k, at = (j) => SPINE[clamp(j, 0, SPINE.length - 1)], [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    rings.push([0, 1, 2, 3].map((q) => Math.max(q > 1 ? 0.004 : -9, 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3))));
  }

  // ---------- 羽 ----------
  // 翼面平铺时的坐标：z 向外，x 向前。羽 = 根、走向（自正后方向外张开的角）、长、半宽、层次（越大越靠上）
  const FS = [0, 0.14, 0.32, 0.52, 0.70, 0.83, 0.92, 0.975, 1], CS = [0, 0.3, 0.62, 0.82, 0.94, 1];
  const SHAPE = { [WHITE]: [0.62, 0.86, 1, 0.94, 0.78, 0.70, 0.58, 0.36, 0.06], [INK]: [0.72, 0.92, 1, 1, 0.99, 0.95, 0.80, 0.50, 0.08], [COVERT]: [0.8, 1, 1, 0.9, 0.62, 0.10] };
  const WRIST = [2.02, 0.60], HAND = [2.66, 0.44], TAU = Math.PI * 2;
  function plumage(detail) {
    const list = [], R = FB.math.rng(31), jig = (a) => (R() - 0.5) * a;
    for (let i = 9; i >= 0; i--) {                                    // 初级飞羽：白，翅尖张开如指
      const t = i / 9; list.push({ hand: t, z: 0, x: 0, ang: lerp(0.27, 1.40, t ** 0.92), len: [1.34, 1.42, 1.52, 1.62, 1.72, 1.82, 1.89, 1.92, 1.86, 1.66][i], w: lerp(0.158, 0.132, t), kind: WHITE, layer: 0.10 - t * 0.075, bow: 0.10 + 0.05 * t, seed: R() });
    }
    for (let i = 0; i < 14; i++) {                                    // 次级、三级飞羽：墨，越近身越长越尖
      const t = 1 - i / 13, near = smooth(0.34, 0, t); list.push({ z: lerp(0.22, 1.96, t), x: lerp(0.10, 0.42, t ** 1.2), ang: lerp(-0.03, 0.25, t) + jig(0.02), len: lerp(1.13, 1.05, t) + 0.42 * near + jig(0.03), w: 0.162 - 0.02 * near, kind: INK, layer: 0.19 - t * 0.085, bow: 0.03 + 0.10 * near, droop: 0.16 * near, seed: R() });
    }
    if (detail) for (const [n, back, len, w, lay] of [[17, 0.13, 0.52, 0.112, 0.225], [15, 0.30, 0.38, 0.120, 0.250], [12, 0.44, 0.26, 0.138, 0.275]]) for (let i = 0; i < n; i++) {     // 覆羽三排，前排压后排
      const t = 1 - (i + 0.5) / n, z = lerp(0.12, 2.78, t), hand = smooth(1.9, 2.8, z); list.push({ z, x: lerp(0.10, 0.44, smooth(0.1, 1.9, z)) + back * lerp(1, 0.62, hand) - 0.30 * hand + 0.10 * smooth(0.6, 0, z), ang: lerp(0.02, 0.30, smooth(0.2, 2, z)) + 0.72 * hand, len: len * lerp(1, 1.12, hand), w, kind: COVERT, layer: lay - t * 0.02, bow: 0.02, seed: R(), over: 1 });
    }
    return list;
  }
  const FULL = plumage(true), PLAIN = plumage(false);
  // 翼膊：前缘到覆羽之间的一片，[展向, 前缘, 后缘]
  const LIMB = [[0, 0.50, 0.12], [0.5, 0.57, 0.22], [1.05, 0.66, 0.36], [1.6, 0.80, 0.50], [2.02, 0.86, 0.56], [2.35, 0.79, 0.50], [2.62, 0.67, 0.44], [2.98, 0.50, 0.47]], TAILS = 5;

  // detail 为假时略去覆羽，给伴飞与旧迹用
  FB.createCrane = function (detail = true) {
    const FEATHERS = detail ? FULL : PLAIN, idx = []; let N = 0;
    const strip = (rows, cols) => { const b = N; for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = b + i * cols + j, c = a + cols; idx.push(a, c, a + 1, a + 1, c, c + 1); } N += rows * cols; };
    strip(ROWS, SEG + 1); strip(LS, LC + 1); strip(LS, LC + 1);
    const bodyCount = idx.length;
    for (let i = 0; i < TAILS; i++) strip(CS.length, 2);
    for (let w = 0; w < 2; w++) { for (const f of FEATHERS) strip(SHAPE[f.kind].length, 2); strip(LIMB.length, 4); }

    const data = new Float32Array(N * FLOATS), K = { data, idx: new Uint16Array(idx), count: N, bodyCount, tail: [0, 0, 0], head: [0, 0, 0], phase: 0, amp: 0.5, scale: 1 };
    let glide = 0, sweep = 0, flare = 0;
    const F = [0, 0, 0], U = [0, 0, 0], R = [0, 0, 0], BN = 22, DZ = 4.7 / BN, by = new Float32Array(BN + 1), bz = new Float32Array(BN + 1), bc = new Float32Array(BN + 1), bs = new Float32Array(BN + 1);

    // eye 镜头所在；覆羽总铺在看得见的那一面
    K.update = (dt, c, scale, time, eye) => {
      K.scale = scale;
      flare = damp(flare, c.boost ? 0 : clamp((Math.abs(c.turn) - 1.45) / 0.9, 0, 1), 7, dt);          // 急弯：昂身、张翅、垂足，像落地前那样兜住风
      const lift = c.pitch + 0.32 * flare, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(lift), sp = Math.sin(lift), cr = Math.cos(c.roll), sr = Math.sin(c.roll);
      F[0] = -cy * cp; F[1] = sp; F[2] = -sy * cp;
      const r0 = [sy, 0, -cy], u0 = [r0[1] * F[2] - r0[2] * F[1], r0[2] * F[0] - r0[0] * F[2], r0[0] * F[1] - r0[1] * F[0]];
      for (let i = 0; i < 3; i++) { R[i] = r0[i] * cr - u0[i] * sr; U[i] = u0[i] * cr + r0[i] * sr; }

      // 扑翅与滑翔交替；爬升、疾飞时用力
      const climb = clamp(c.vy / 30, -1, 1);
      glide = damp(glide, c.boost || climb > 0.25 || flare > 0.25 ? 0 : climb < -0.2 ? 1 : smooth(0.1, 0.55, Math.sin(time * 0.62) + 0.15), 2.2, dt);
      K.amp = damp(K.amp, lerp(0.62 + 0.16 * Math.max(0, climb) + 0.14 * flare, 0.07, glide), 5, dt);
      K.phase += dt * Math.PI * 2 * (c.boost ? 1.9 : lerp(1.18, 0.7, glide) + 0.3 * Math.max(0, climb) + 0.55 * flare);
      sweep = damp(sweep, c.boost ? 0.5 : 0, 4, dt);

      let o = 0;
      const put = (x, y, z, nx, ny, nz, a, b, k, seed) => {
        data[o] = c.x + (F[0] * x + U[0] * y + R[0] * z) * scale; data[o + 1] = c.y + (F[1] * x + U[1] * y + R[1] * z) * scale; data[o + 2] = c.z + (F[2] * x + U[2] * y + R[2] * z) * scale;
        const X = F[0] * nx + U[0] * ny + R[0] * nz, Y = F[1] * nx + U[1] * ny + R[1] * nz, Z = F[2] * nx + U[2] * ny + R[2] * nz, l = Math.sqrt(X * X + Y * Y + Z * Z) || 1;
        data[o + 3] = X / l; data[o + 4] = Y / l; data[o + 5] = Z / l; data[o + 6] = a; data[o + 7] = b; data[o + 8] = k; data[o + 9] = seed; o += FLOATS;
      };
      // ---------- 身与足 ----------
      const beat = Math.sin(K.phase), rise = Math.cos(K.phase), bob = -beat * K.amp * 0.10;             // 扑翅时身体反向起伏
      for (let i = 0; i < ROWS; i++) {
        const [x, y, rv, rh] = rings[i], n = rings[Math.min(ROWS - 1, i + 1)], p = rings[Math.max(0, i - 1)], lean = -(n[2] - p[2]) / Math.max(0.02, n[0] - p[0]), yy = y + bob * (x > 0.8 ? 1 - smooth(0.8, 2.6, x) : 1);
        for (let j = 0; j <= SEG; j++) { const a = (j / SEG) * TAU, top = Math.cos(a), side = Math.sin(a); put(x, yy + top * rv, side * rh, lean, top, side, x, top, BODY, 0); }
      }
      for (const s of [-1, 1]) for (let i = 0; i < LS; i++) {
        const t = i / (LS - 1), x = lerp(-0.78, -2.86, t), y = -0.15 - 0.03 * Math.sin(t * 3) + bob * 0.5 - flare * 0.95 * t ** 1.3, r = [0.070, 0.040, 0.025, 0.021, 0.029, 0.019, 0.026, 0.005][i];
        for (let j = 0; j <= LC; j++) { const a = (j / LC) * TAU; put(x, y + Math.cos(a) * r, s * (0.095 - 0.05 * t) + Math.sin(a) * r, 0, Math.cos(a), Math.sin(a), t, Math.cos(a), LEG, 0); }
      }
      // ---------- 尾 ----------
      for (let i = 0; i < TAILS; i++) {
        const k = i - (TAILS - 1) / 2, a = k * (0.125 + 0.10 * flare), len = 0.94 - Math.abs(k) * 0.05, h = 0.052 - Math.abs(k) * 0.012;
        for (let q = 0; q < CS.length; q++) { const l = CS[q] * len, w = 0.165 * SHAPE[COVERT][q]; for (const u of [-1, 1]) put(-1.02 - Math.cos(a) * l + Math.sin(a) * w * u, 0.075 + h + bob * 0.6 - 0.10 * CS[q] ** 2 - flare * 0.22 * CS[q], Math.sin(a) * l + Math.cos(a) * w * u, 0, 1, 0.25 * u, u, CS[q], WHITE, i / TAILS); }
      }
      // ---------- 翅 ----------
      const a1 = 0.10 + K.amp * beat, a2 = a1 - K.amp * 0.85 * rise + 0.10 * glide, twist = -K.amp * 0.20 * rise + 0.34 * flare;
      const up = Math.max(0, rise) * smooth(0.1, 0.6, K.amp), fold = clamp(0.42 * up + 1.5 * sweep - 0.25 * flare, -0.25, 1), open = 1 + 0.06 * (1 - up) + 0.10 * flare - 0.20 * Math.max(0, fold);      // 上扬时收腕，下压时张开
      const y0 = 0.15 + bob, z0 = 0.10; by[0] = 0; bz[0] = 0;
      for (let i = 0; i <= BN; i++) {
        const z = i * DZ, th = lerp(a1, a2, smooth(1.2, 2.5, z)) + (0.10 * glide + 0.05) * (z / 4.4) ** 2 * 1.6; bc[i] = Math.cos(th); bs[i] = Math.sin(th);
        if (i < BN) { by[i + 1] = by[i] + bs[i] * DZ; bz[i + 1] = bz[i] + bc[i] * DZ; }
      }
      const arm = 1 - 0.09 * Math.max(0, fold), wz = WRIST[0] * arm, wx = WRIST[1] + 0.08 * fold, ca = Math.cos(-0.62 * fold), sa = Math.sin(-0.62 * fold), hz = HAND[0] - WRIST[0], hx = HAND[1] - WRIST[1];
      const tipZ = wz + hz * ca - hx * sa, tipX = wx + hz * sa + hx * ca;
      for (const s of [-1, 1]) {
        // 看见的是翅的背面还是腹面
        let face = 1; if (eye) { const ex = eye[0] - c.x, ey = eye[1] - c.y, ez = eye[2] - c.z; face = (U[0] * ex + U[1] * ey + U[2] * ez) * bc[8] - s * (R[0] * ex + R[1] * ey + R[2] * ez) * bs[8] >= 0 ? 1 : -1; }
        const far = eye && s * (R[0] * (eye[0] - c.x) + R[1] * (eye[1] - c.y) + R[2] * (eye[2] - c.z)) < 0 ? 10 : 0;
        const place = (z, x, h, tilt, a, b, k, seed) => {
          const q = clamp(z / DZ, 0, BN - 0.001), i = q | 0, f = q - i, C = bc[i] + (bc[i + 1] - bc[i]) * f, S = bs[i] + (bs[i + 1] - bs[i]) * f, y = by[i] + (by[i + 1] - by[i]) * f, zz = bz[i] + (bz[i + 1] - bz[i]) * f + Math.max(0, z - 4.7) * C;
          put(x, y0 + y + h * C - twist * (z / 4) * (0.7 - x), s * (z0 + zz - h * S), 0.10, C - tilt * S, -s * S, a, b, k, seed + far);
        };
        for (const f of FEATHERS) {
          const prof = SHAPE[f.kind], st = f.kind === COVERT ? CS : FS, hand = f.hand !== undefined, m = hand ? 0 : smooth(wz * 0.93, 2.75, f.z);
          const rz = hand ? lerp(wz, tipZ, f.hand) : f.z * arm, rx = hand ? lerp(wx - 0.10, tipX, f.hand) : f.x + 0.08 * fold * smooth(0, 2, f.z) - 0.42 * Math.max(0, fold) * m;
          const a0 = hand ? f.ang * open - 0.56 * fold * lerp(0.35, 1, f.hand) : f.ang - 0.40 * fold * m, h0 = f.over ? f.layer * face * lerp(0.62, 0.34, smooth(1.9, 2.8, f.z)) : f.layer * 0.62;
          for (let q = 0; q < st.length; q++) {
            const v = st[q], l = f.len * v, a = a0 - f.bow * v * v, dz = Math.sin(a), dx = -Math.cos(a), w = f.w * prof[q], h = h0 + 0.05 * v * (1 - v) * 2 - (f.droop || 0) * v * v + (hand ? 0.16 * K.amp * Math.max(0, -rise) * v * v * f.hand : 0);
            for (const u of [-1, 1]) place(rz + dz * l - dx * w * u, rx + dx * l + dz * w * u, h, u, u, v, f.kind, f.seed);
          }
        }
        for (let i = 0; i < LIMB.length; i++) {
          const [z, lead, back] = LIMB[i], t = i / (LIMB.length - 1), m = smooth(1.9, 2.9, z);
          for (let j = 0; j < 4; j++) { const v = j / 3, x = lerp(lead, back, v); place(z * arm - m * 0.10 * Math.max(0, fold), x + 0.08 * fold * smooth(0, 2, z) - 0.62 * fold * Math.max(0, z - 2.02), (0.165 + 0.05 * Math.sin(v * Math.PI)) * (face > 0 ? 1 : -0.6) * lerp(1, 0.42, m), 0, v, t, ARM, 0.5); }
        }
      }
      const at = (x, y) => [c.x + (F[0] * x + U[0] * y) * scale, c.y + (F[1] * x + U[1] * y) * scale, c.z + (F[2] * x + U[2] * y) * scale];
      K.tail = at(-1.9, -0.06); K.head = at(2.8, 0.3);
    };
    return K;
  };

  // ---------- 尾迹：一笔。墨足则实，墨尽则枯，末端化为飞白 ----------
  const MAX = 240, FINE = (FB.TRAIL_MAX = MAX * 4);
  FB.createTrail = function () {
    const pts = [];
    const data = new Float32Array(FINE * 2 * 8), mid = new Float64Array(FINE * 7), dir = new Float64Array(MAX * 3), bend = new Float64Array(MAX), len = new Float64Array(MAX);
    let odo = 0, last = null, fat = 1, fast = 0;
    const T = { data, count: 0 };
    T.clear = () => { pts.length = 0; last = null; T.count = 0; };
    // tier 书体：越高笔越阔、留得越久；px 离镜头一个单位处，一个像素有多宽
    T.update = (dt, G, tail, gap, cam, tier = 0, live = G.phase === 'fly' && !G.paused, px = 0) => {
      const c = G.crane, LIFE = 5 + tier * 0.8;
      if (live) {
        if (last && Math.hypot(tail[0] - last[0], tail[1] - last[1], tail[2] - last[2]) > 60) { pts.length = 0; last = null; }
        const d = last ? Math.hypot(tail[0] - last[0], tail[1] - last[1], tail[2] - last[2]) : gap;
        if (d >= gap) {
          odo += last ? d : 0; last = tail.slice();
          const press = clamp(Math.abs(c.vy) / 34 + Math.abs(c.turn) * 0.5, 0, 1);
          const w = lerp(0.58, 1.38, press) * (c.boost ? 0.78 : 1) * lerp(0.55, 1, G.ink) * (1 + 0.17 * tier), ease = pts.length ? 1 - Math.exp(-d / (gap * 7)) : 1;       // 提按渐渐变，不出台阶
          fat *= (w / fat) ** ease; fast = lerp(fast, c.boost ? 1 : 0, ease); pts.push({ p: tail.slice(), u: odo, w: fat, ink: G.ink, boost: fast, age: 0 });
          if (pts.length > MAX - 1) pts.shift();
        }
      }
      for (const p of pts) p.age += dt;
      while (pts.length && pts[0].age > LIFE) pts.shift();
      if (pts.length < 2) { T.count = 0; return; }
      const list = last ? [...pts, { ...pts[pts.length - 1], p: tail, u: odo + Math.hypot(tail[0] - last[0], tail[1] - last[1], tail[2] - last[2]), age: 0 }] : pts;
      const n = list.length, M = FB.mat;
      // 每点的走向，与前后两段的夹角
      for (let i = 0; i < n - 1; i++) { const a = list[i].p, b = list[i + 1].p; len[i] = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1e-6; }
      for (let i = 0; i < n; i++) {
        const q = list[i].p, a = list[Math.max(0, i - 1)].p, b = list[Math.min(n - 1, i + 1)].p, d0 = i ? len[i - 1] : 0, d1 = i < n - 1 ? len[i] : 0; let dot = 0;
        for (let k = 0; k < 3; k++) { const u = d0 ? (q[k] - a[k]) / d0 : 0, v = d1 ? (b[k] - q[k]) / d1 : 0; dot += u * v; dir[i * 3 + k] = d0 && d1 ? (u * d1 + v * d0) / (d0 + d1) : u + v; }
        bend[i] = d0 && d1 ? Math.acos(clamp(dot, -1, 1)) : 0;
      }
      // 折得越急，两点之间添的点越密，弯处才是圆的
      let m = 0, from = null;
      for (let i = 0; i < n; i++) {
        const q = list[i], fromHead = (n - 1 - i) / n, age = Math.min(1, q.age / LIFE);
        const to = [q.u * (1.7 / gap), q.w * gap * 1.02 * (i > n - 7 ? lerp(0.12, 1, (n - 1 - i) / 6) : 1) * lerp(1, 0.78, age), lerp(0.35, 0.70, Math.max(age, fromHead * 0.8)) + (1 - q.ink) * 0.17 + q.boost * 0.07, 1 - smooth(0.55, 1, age)];
        if (i) {
          const a = list[i - 1].p, b = q.p, d = len[i - 1], parts = clamp(Math.ceil(Math.max(bend[i - 1], bend[i]) / 0.1), 1, 4);
          for (let j = 0; j < parts; j++) {
            const t = j / parts, t2 = t * t, t3 = t2 * t, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2, o = m++ * 7;
            for (let k = 0; k < 3; k++) mid[o + k] = a[k] + (b[k] - a[k]) * h2 + d * (dir[i * 3 - 3 + k] * h1 + dir[i * 3 + k] * h3);
            for (let k = 0; k < 4; k++) mid[o + 3 + k] = lerp(from[k], to[k], t);
          }
        }
        from = to;
      }
      { const o = m++ * 7, q = list[n - 1].p; for (let k = 0; k < 3; k++) mid[o + k] = q[k]; for (let k = 0; k < 4; k++) mid[o + 3 + k] = from[k]; }
      for (let i = 0, o = 0; i < m; i++) {
        const q = i * 7, a = Math.max(0, i - 1) * 7, b = Math.min(m - 1, i + 1) * 7, eye = [mid[q] - cam[0], mid[q + 1] - cam[1], mid[q + 2] - cam[2]];
        const side = M.norm(M.cross([mid[b] - mid[a], mid[b + 1] - mid[a + 1], mid[b + 2] - mid[a + 2]], eye));
        const w = mid[q + 4], wide = w * 1.15 + Math.hypot(...eye) * px;                                  // 两侧各放宽一像素，毛边才有地方化开
        for (const s of [-1, 1]) {
          data[o++] = mid[q] + side[0] * wide * s; data[o++] = mid[q + 1] + side[1] * wide * s; data[o++] = mid[q + 2] + side[2] * wide * s;
          data[o++] = mid[q + 3]; data[o++] = wide * s; data[o++] = mid[q + 5]; data[o++] = mid[q + 6]; data[o++] = w;       // 离中线的距离与半宽分开存，到像素里再相除：收尖处一段是梯形，存比值的话，细丝会在两个三角形之间打折
        }
      }
      T.count = m * 2;
    };
    return T;
  };
})(globalThis);

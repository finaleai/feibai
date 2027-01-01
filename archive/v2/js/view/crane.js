// 白鹤。身、颈、足是放样的管，翅是两张会弯的薄片，羽毛画在贴图上。
// 设色依曾我萧白《鹤图》：颈黑、枕白，近身的次级飞羽墨黑，翅尖初级飞羽留白。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, damp } = FB.math;

  FB.wingTexture = function () {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    const x = cv.getContext('2d');
    x.lineJoin = x.lineCap = 'round';
    const feather = (x0, y0, x1, y1, w, fill, edge) => {
      const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), nx = (-dy / l) * w * 0.5, ny = (dx / l) * w * 0.5;
      x.beginPath(); x.moveTo(x0 + nx * 0.7, y0 + ny * 0.7);
      x.bezierCurveTo(x0 + dx * 0.4 + nx * 1.1, y0 + dy * 0.4 + ny * 1.1, x0 + dx * 0.85 + nx, y0 + dy * 0.85 + ny, x1, y1);
      x.bezierCurveTo(x0 + dx * 0.88 - nx * 0.9, y0 + dy * 0.88 - ny * 0.9, x0 + dx * 0.4 - nx * 1.1, y0 + dy * 0.4 - ny * 1.1, x0 - nx * 0.7, y0 - ny * 0.7);
      x.closePath(); x.fillStyle = fill; x.fill(); x.strokeStyle = edge; x.lineWidth = 3; x.stroke();
      x.beginPath(); x.moveTo(x0, y0); x.lineTo(x0 + dx * 0.9, y0 + dy * 0.9); x.lineWidth = 1.6; x.stroke();
    };
    // 初级飞羽：白，指状散开
    for (let i = 0; i < 10; i++) {
      const t = i / 9, a = lerp(1.42, -0.02, t ** 0.9);
      const bx = lerp(262, 372, t), by = lerp(110, 66, t), len = lerp(130, 136, Math.sin(t * Math.PI));
      feather(bx, by, bx + Math.cos(a) * len, by + Math.sin(a) * len, 27, '#fbfbfb', '#3a3a3a');
    }
    // 次级与三级飞羽：墨黑
    for (let i = 0; i < 12; i++) {
      const t = i / 11, bx = lerp(14, 272, t);
      feather(bx, 92, bx + lerp(-10, 20, t), lerp(236, 222, t), 31, '#0d0d0d', '#5a5a5a');
    }
    // 覆羽：白，鳞状勾线
    x.beginPath(); x.moveTo(0, 34); x.bezierCurveTo(120, 8, 250, 10, 372, 46); x.bezierCurveTo(404, 58, 384, 88, 330, 104);
    x.bezierCurveTo(240, 140, 120, 142, 0, 138); x.closePath(); x.fillStyle = '#ffffff'; x.fill(); x.strokeStyle = '#2c2c2c'; x.lineWidth = 4; x.stroke();
    x.save(); x.clip(); x.strokeStyle = 'rgba(40,40,40,.55)'; x.lineWidth = 2;
    for (let r = 0; r < 4; r++) for (let i = 0; i < 15; i++) { x.beginPath(); x.arc(12 + i * 27 + (r % 2) * 13, 40 + r * 25, 14, 0.25, 2.9); x.stroke(); }
    x.restore();
    return cv;
  };

  // 脊线 [前后, 上下, 半径, 墨, 顶部留白]
  const SPINE = [
    [-1.62, 0.05, 0.012, 0, 0], [-1.35, 0.04, 0.11, 0, 0], [-0.95, 0.02, 0.215, 0, 0], [-0.45, -0.01, 0.305, 0, 0], [0.05, -0.02, 0.325, 0, 0],
    [0.5, 0.02, 0.27, 0, 0], [0.86, 0.09, 0.175, 0.25, 1], [1.12, 0.155, 0.118, 0.95, 1], [1.5, 0.23, 0.086, 1, 1], [1.95, 0.285, 0.072, 1, 1],
    [2.25, 0.31, 0.078, 1, 1], [2.42, 0.335, 0.112, 0.35, 1], [2.58, 0.34, 0.105, 0.1, 1], [2.72, 0.32, 0.058, 0.75, 0], [2.95, 0.295, 0.034, 0.7, 0], [3.3, 0.265, 0.006, 0.7, 0],
  ];
  const SEG = 9, WS = 16, WC = 6;
  const LEAD = [[0, 0.52], [0.3, 0.74], [0.55, 0.86], [0.8, 0.62], [1, 0.2]], CHORD = [[0, 1.3], [0.3, 1.46], [0.55, 1.52], [0.8, 1.45], [1, 1.25]];
  const table = (k, t) => { for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return lerp(k[i - 1][1], k[i][1], smooth(k[i - 1][0], k[i][0], t)); return k[k.length - 1][1]; };

  FB.createCrane = function () {
    const nb = SPINE.length * (SEG + 1), nl = 2 * 5 * 5, nw = 2 * (WS + 1) * (WC + 1), N = nb + nl + nw;
    const data = new Float32Array(N * 9), idx = [];
    const tube = (base, rows, seg) => { for (let i = 0; i < rows - 1; i++) for (let j = 0; j < seg; j++) { const a = base + i * (seg + 1) + j, b = a + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } };
    tube(0, SPINE.length, SEG);
    tube(nb, 5, 4); tube(nb + 25, 5, 4);
    const bodyCount = idx.length;
    for (let w = 0; w < 2; w++) { const b = nb + nl + w * (WS + 1) * (WC + 1); for (let i = 0; i < WS; i++) for (let j = 0; j < WC; j++) { const a = b + i * (WC + 1) + j, c = a + WC + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); } }

    const K = { data, idx: new Uint16Array(idx), bodyCount, tail: [0, 0, 0], head: [0, 0, 0], phase: 0, amp: 0.5, scale: 1 };
    let glide = 0, sweep = 0, flare = 0;
    const F = [0, 0, 0], U = [0, 0, 0], R = [0, 0, 0];

    K.update = (dt, c, scale, time) => {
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
      const put = (x, y, z, nx, ny, nz, a, b, k) => {
        data[o++] = c.x + (F[0] * x + U[0] * y + R[0] * z) * scale; data[o++] = c.y + (F[1] * x + U[1] * y + R[1] * z) * scale; data[o++] = c.z + (F[2] * x + U[2] * y + R[2] * z) * scale;
        const X = F[0] * nx + U[0] * ny + R[0] * nz, Y = F[1] * nx + U[1] * ny + R[1] * nz, Z = F[2] * nx + U[2] * ny + R[2] * nz, l = Math.hypot(X, Y, Z) || 1;
        data[o++] = X / l; data[o++] = Y / l; data[o++] = Z / l; data[o++] = a; data[o++] = b; data[o++] = k;
      };
      const bob = -Math.sin(K.phase) * K.amp * 0.10;                     // 扑翅时身体反向起伏
      SPINE.forEach(([x, y, r, ink, white], i) => {
        for (let j = 0; j <= SEG; j++) {
          const a = (j / SEG) * Math.PI * 2, top = Math.cos(a), side = Math.sin(a);
          const yy = y + bob * (x > 0.8 ? 1 - smooth(0.8, 2.4, x) : 1);
          const red = i >= 11 && i <= 12 && top > 0.55 ? 1 : 0;
          put(x, yy + top * r, side * r, i < 3 ? -0.35 : i > 13 ? 0.3 : 0, top, side, ink * (1 - white * smooth(0.35, 0.8, top)), red, 0);
        }
      });
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
        const t = i / 4, x = lerp(-0.95, -2.75, t), y = -0.13 - 0.04 * Math.sin(t * 3) + bob * 0.5 - flare * 0.95 * t ** 1.3, r = [0.05, 0.03, 0.026, 0.03, 0.01][i];
        for (let j = 0; j <= 4; j++) { const a = (j / 4) * Math.PI * 2; put(x, y + Math.cos(a) * r, s * 0.075 + Math.sin(a) * r, 0, Math.cos(a), Math.sin(a), 0.92, 0, 0); }
      }
      const a1 = 0.11 + K.amp * Math.sin(K.phase), a2 = a1 - K.amp * 0.85 * Math.cos(K.phase) + 0.10 * glide;
      const twist = -K.amp * 0.32 * Math.cos(K.phase) + 0.5 * flare;
      for (const s of [-1, 1]) {
        let y = 0.13 + bob, z = 0.17; const ds = 3.35 / WS;
        for (let i = 0; i <= WS; i++) {
          const t = i / WS, th = lerp(a1, a2, smooth(0.32, 0.66, t)) + (0.12 * glide + 0.05) * t * t;
          if (i) { y += Math.sin(th) * ds; z += Math.cos(th) * ds * (1 - 0.18 * sweep); }
          const lead = table(LEAD, t) + (0.55 * flare - 1.5 * sweep) * t ** 1.4, ch = table(CHORD, t), tw = twist * t;
          for (let j = 0; j <= WC; j++) {
            const v = j / WC, cam = 0.11 * Math.sin(v * Math.PI) * (1 - t * 0.6);
            put(lead - v * ch, y + cam * Math.cos(th) - Math.sin(tw) * v * ch, s * (z - cam * Math.sin(th)), 0.2 * (0.5 - v), Math.cos(th), -s * Math.sin(th), t, v, 1);
          }
        }
      }
      const at = (x, y) => [c.x + (F[0] * x + U[0] * y) * scale, c.y + (F[1] * x + U[1] * y) * scale, c.z + (F[2] * x + U[2] * y) * scale];
      K.tail = at(-1.9, -0.06); K.head = at(2.6, 0.3);
    };
    return K;
  };

  // ---------- 尾迹：一笔。墨足则实，墨尽则枯，末端化为飞白 ----------
  const MAX = (FB.TRAIL_MAX = 240);
  FB.createTrail = function () {
    const pts = [];
    const data = new Float32Array(MAX * 2 * 7);
    let odo = 0, last = null;
    const T = { data, count: 0 };
    T.clear = () => { pts.length = 0; last = null; T.count = 0; };
    // tier 书体：越高笔越阔、留得越久
    T.update = (dt, G, tail, gap, cam, tier = 0, live = G.phase === 'fly' && !G.paused) => {
      const c = G.crane, LIFE = 5 + tier * 0.8;
      if (live) {
        if (last && Math.hypot(tail[0] - last[0], tail[1] - last[1], tail[2] - last[2]) > 60) { pts.length = 0; last = null; }
        const d = last ? Math.hypot(tail[0] - last[0], tail[1] - last[1], tail[2] - last[2]) : gap;
        if (d >= gap) {
          odo += last ? d : 0; last = tail.slice();
          const press = clamp(Math.abs(c.vy) / 34 + Math.abs(c.turn) * 0.5, 0, 1);
          pts.push({ p: tail.slice(), u: odo, w: lerp(0.58, 1.38, press) * (c.boost ? 0.78 : 1) * lerp(0.55, 1, G.ink) * (1 + 0.17 * tier), ink: G.ink, boost: c.boost ? 1 : 0, age: 0 });
          if (pts.length > MAX - 1) pts.shift();
        }
      }
      for (const p of pts) p.age += dt;
      while (pts.length && pts[0].age > LIFE) pts.shift();
      if (pts.length < 2) { T.count = 0; return; }
      const list = last ? [...pts, { ...pts[pts.length - 1], p: tail, u: odo + Math.hypot(tail[0] - last[0], tail[1] - last[1], tail[2] - last[2]), age: 0 }] : pts;
      let o = 0; const n = list.length, M = FB.mat;
      for (let i = 0; i < n; i++) {
        const q = list[i], a = list[Math.max(0, i - 1)].p, b = list[Math.min(n - 1, i + 1)].p;
        const side = M.norm(M.cross(M.sub(b, a), M.sub(q.p, cam)));
        const fromHead = (n - 1 - i) / n, age = Math.min(1, q.age / LIFE);
        const w = q.w * gap * 1.02 * (i > n - 7 ? lerp(0.12, 1, (n - 1 - i) / 6) : 1) * lerp(1, 0.78, age);
        const dry = lerp(0.35, 0.70, Math.max(age, fromHead * 0.8)) + (1 - q.ink) * 0.17 + q.boost * 0.07;
        const al = 1 - smooth(0.55, 1, age);
        for (const s of [-1, 1]) {
          data[o++] = q.p[0] + side[0] * w * s; data[o++] = q.p[1] + side[1] * w * s; data[o++] = q.p[2] + side[2] * w * s;
          data[o++] = q.u * (1.7 / gap); data[o++] = s; data[o++] = dry; data[o++] = al;
        }
      }
      T.count = n * 2;
    };
    return T;
  };
})(globalThis);

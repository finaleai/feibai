// 分镜。每个镜头写明：哪一卷、昼夜、多长、鹤怎么飞、镜头怎么走。
// 全片以 0.6 秒为一拍，镜头长短都是整拍，剪接点与配乐的重音对得上。
(function (g) {
  const F = g.FILM, FB = g.FB, M = FB.mat, { clamp, lerp, smooth, damp, wrapPi } = FB.math, S = F.shots;
  const TAU = Math.PI * 2, B = 0.6, ease = (t) => smooth(0, 1, clamp(t, 0, 1));
  // 展卷的机位：x 横移，fov 收放
  const scroll = (x, o = {}) => ({ pos: [x, o.y ?? 62, o.z ?? 282], look: [x + (o.dx || 0), o.ty ?? 46, 0], fov: o.fov || 24, mix: 0, near: 24, roll: o.roll || 0 });
  // 跟着鹤走的机位：以鹤的朝向为准，[前, 上, 右]
  const chase = (G, off, o = {}) => {
    const c = G.crane, y = o.yaw ?? c.yaw, f = [-Math.cos(y), 0, -Math.sin(y)], r = [Math.sin(y), 0, -Math.cos(y)], put = (v) => [c.x + f[0] * v[0] + r[0] * v[2], c.y + v[1], c.z + f[2] * v[0] + r[2] * v[2]];
    return { pos: put(off), look: put(o.look || [0, 0, 0]), fov: o.fov || 50, roll: o.roll || 0, mix: o.mix ?? 1, near: o.near };
  };
  // 镜头比鹤慢半拍转过去
  const lag = (k, G, rate) => (k.yaw = k.yaw === undefined ? G.crane.yaw : k.yaw + wrapPi(G.crane.yaw - k.yaw) * (1 - Math.exp(-rate / 60)));
  // 时刻 → 路程，照着给定的几个点走，中间匀匀过渡（单调三次）
  const timing = (keys) => {
    const n = keys.length, d = keys.slice(1).map((k, i) => (k[1] - keys[i][1]) / (k[0] - keys[i][0])), m = keys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
    return (t) => { if (t <= keys[0][0]) return keys[0][1] + (t - keys[0][0]) * m[0]; if (t >= keys[n - 1][0]) return keys[n - 1][1] + (t - keys[n - 1][0]) * m[n - 1]; let i = 0; while (t > keys[i + 1][0]) i++; const h = keys[i + 1][0] - keys[i][0], u = (t - keys[i][0]) / h, u2 = u * u, u3 = u2 * u; return keys[i][1] * (2 * u3 - 3 * u2 + 1) + h * m[i] * (u3 - 2 * u2 + u) + keys[i + 1][1] * (3 * u2 - 2 * u3) + h * m[i + 1] * (u3 - u2); };
  };
  // 路线：[s, y, z] 一串；dist 给 [起点 s, 速度] 或 (t) => s，沿 s 走到哪里
  const onRail = (pts, go, o) => ({
    setup: (G, f) => {
      const line = f.rail(pts.map(([s, y, z]) => [-s, y, z])), tab = []; for (let d = 0; d <= line.len; d += 1) tab.push(-line.at(d)[0]);
      const at = (s) => { if (s <= tab[0]) return s - tab[0]; let lo = 0, hi = tab.length - 1; if (s >= tab[hi]) return hi + s - tab[hi]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] <= s) lo = m; else hi = m; } return lo + (s - tab[lo]) / (tab[hi] - tab[lo] || 1); };
      const run = typeof go === 'function' ? go : (t) => go[0] + t * go[1]; f.keep.line = line; f.keep.at = at; f.keep.ride = f.ride(line, (t) => at(run(t)), o);
    },
    fly: (t, G, dt, f) => f.keep.ride(t, G, dt),
  });
  const once = (f, key, on) => { if (on && !f.keep[key]) { f.keep[key] = 1; return true; } return false; };
  const act = (f, G, e) => f.stage.handle(e, G);
  // 设色：鹤飞到哪里，染到哪里
  const paint = (soft, lead) => (v, t, f) => { const s = -f.G.crane.x - lead; f.tint((q) => smooth(s + soft, s - soft, q)); };

  // ==================== 墨 ====================
  // 一、一滴墨洇出群山；鹤自右入画，尾羽拖出一笔
  const hit = B;
  S.push({
    id: 'drop', scroll: 'baidi', dur: 12 * B, pre: 1, seed: 3, size: 0.8, fat: 0.85, tier: 1,
    ...onRail([[60, 74, 0], [140, 80, 0], [215, 76, 0], [280, 64, 0], [340, 70, 0], [400, 88, 0], [470, 94, 0], [600, 96, 0], [760, 90, 0]], (t) => 196 + (t - 3.6) * 50),
    camera: (t) => scroll(-300 - t * 4.2),
    edit: (v, t, f) => {
      const u = t - hit, k = clamp(u / 3.7, 0, 1), r = u < 0 ? -9 : 0.020 + 0.075 * (1 - Math.exp(-u * 3)) + 1.9 * k ** 2.3;
      if (once(f, 'dots', u >= 0)) {
        const c = f.sheet.getContext('2d'), H = f.H, cx = f.W * 0.5, cy = H * (1 - 0.47); c.clearRect(0, 0, f.W, H); c.fillStyle = '#000';
        for (const [a, d, q] of [[0.4, 0.062, 0.0058], [1.25, 0.094, 0.0032], [2.3, 0.055, 0.0040], [2.75, 0.118, 0.0024], [3.7, 0.078, 0.0062], [4.5, 0.052, 0.0030], [5.2, 0.104, 0.0040], [5.75, 0.071, 0.0022]]) { c.beginPath(); c.ellipse(cx + Math.cos(a) * d * H, cy + Math.sin(a) * d * H, q * H * 1.25, q * H, a, 0, TAU); c.fill(); }
        f.sheetDirty();
      }
      v.film = u > 4 ? null : [1, r, f.W * 0.5, f.H * 0.47]; v.film2 = [0.60, 0.012, 0.50, 0.26 * (1 - smooth(0.3, 0.95, k))];
      v.film3 = [u < 0 ? 0 : 0.98 * (1 - smooth(0.35, 1.7, u)), 0.022 + 0.085 * (1 - Math.exp(-Math.max(0, u) * 1.6)), 0.46 * smooth(0, 0.15, u) * (1 - smooth(0.4, 3.4, u)), 0];
    },
  });

  // 二、引颈：侧前方跟拍，看清羽与朱顶
  S.push({
    id: 'portrait', scroll: 'baidi', dur: 8 * B, pre: 3.4, seed: 5, rise: 0,
    ...onRail([[560, 92, -30], [700, 98, -36], [860, 96, -30], [1040, 100, -36], [1200, 100, -30]], [660, 40]),
    camera: (t, G) => { const a = lerp(0.42, 1.25, ease(t / 5)); return chase(G, [Math.cos(a) * 12.5, 1.5, -Math.sin(a) * 12.5], { fov: 32, look: [0.5, 0.25, 0] }); },
  });

  // 三、贴水：镜头在江面上退着走，鹤迎面压过来，从头顶掠过
  S.push({
    id: 'skim', scroll: 'baidi', dur: 4 * B, pre: 2, seed: 21, rise: 0,
    ...onRail([[960, 12, -6], [1060, 8, -10], [1160, 6.6, -12], [1240, 6.6, -10], [1330, 9, -4], [1450, 30, 0]], [1096, 60], { boost: () => true }),
    tick: (t, G) => { G.skim.on = true; G.skim.kind = 'water'; },
    // 溅起的水：墨点收小，离镜头太近的隐去
    edit: (v, t, f) => { const e = f.cam.pos; v.blots = v.blots.filter((p) => { const d = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]); p[5] *= smooth(4, 9, d); return p[5] > 0.02; }); },
    camera: (t, G) => { const k = ease(t / 2.6); return chase(G, [12.5 - 3.5 * k, 4.6 - 1.2 * k, 5.5 - 9 * k], { fov: 44, look: [-4, -0.6, 0], yaw: 0 }); },
  });

  // 四、「飞」：穿圈，落墨
  const feiAt = 4 * B;
  S.push({
    id: 'fei', scroll: 'jiangxue', dur: 8 * B, pre: 2, seed: 11, rise: 0, glyphs: [3], splash: true,
    ...onRail([[380, 116, 18], [470, 106, 11], [530, 96, 4], [580, 92, 0], [650, 97, -7], [740, 108, -8], [840, 112, 0]], (t) => 580.8 + (t - feiAt) * 44),
    tick: (t, G, dt, f) => { if (once(f, 'hit', t >= feiAt)) { G.got[3] = true; act(f, G, { type: 'glyph', i: 3, perfect: true }); } },
    // 字写成，颜色从落笔处向两头漫开
    edit: (v, t, f) => { if (t < feiAt) return; const k = clamp((t - feiAt) / 2.2, 0, 1), r = 860 * k ** 1.5, w = 50 + 170 * k, on = smooth(0, 0.1, k); f.tint((q) => on * smooth(r + w, r - w, Math.abs(q - 580))); },
    camera: (t, G) => { const k = ease(t / 4.8); return chase(G, [-15 + 2.5 * k, 4.2, 4.5 - 3 * k], { fov: 56, look: [26, 0.8, 0], yaw: 0 }); },
  });

  // ==================== 色 ====================
  // 五、鹤飞到哪里，青绿染到哪里
  S.push({
    id: 'colour', scroll: 'baidi', dur: 8 * B, pre: 2.4, seed: 31, size: 0.95, fat: 1.05, tier: 2,
    ...onRail([[520, 84, 0], [700, 90, 0], [830, 66, 0], [960, 60, 0], [1100, 58, 0], [1240, 62, 0], [1400, 74, 0]], [622, 78], { boost: () => true }),
    edit: paint(46, 4), camera: (t, G) => scroll(G.crane.x - 16 + t * 4, { fov: 25, ty: 47 }),
  });

  // 六、入画：长卷转为山谷（游戏里按 F 的那一下，机位就是游戏里的机位）
  S.push({
    id: 'dive', scroll: 'baidi', dur: 8 * B, pre: 2.4, seed: 14, tint: 1, tier: 1, rise: (t) => smooth(0.6, 1.6, t),
    ...onRail([[1560, 84, 0], [1700, 86, 0], [1770, 84, -2], [1822, 76, -16], [1868, 70, -27], [1925, 66, -12], [1985, 63, -4], [2030, 61, -20], [2068, 60, -31], [2120, 62, -18], [2200, 64, -22]], (t) => 1728 + t * 53),
    tick: (t, G, dt, f) => { if (once(f, 'in', t >= B)) { G.mode = 'free'; act(f, G, { type: 'mode', mode: 'free' }); } },
  });

  // 七、峡中：绕柱、飞瀑、穿隙、出峡
  const GORGE = [[1880, 68, -26], [1935, 65, -10], [1990, 63, -4], [2030, 61, -20], [2068, 60, -31], [2120, 60, -14], [2176, 62, -20], [2232, 62, -27], [2286, 62, -36], [2338, 64, -20], [2400, 70, 2]];
  S.push({
    id: 'gorge1', scroll: 'baidi', dur: 4 * B, pre: 2, seed: 8, tint: 1, rise: 1,
    ...onRail(GORGE, [1984, 64], { boost: () => true, bank: 1.05 }),
    camera: (t, G, f) => chase(G, [-13, 3.4, 0], { yaw: lag(f.keep, G, 4.2), look: [18, 0.6, 0], fov: 70, roll: -G.crane.roll * 0.35 }),
  });
  S.push({
    id: 'gorge2', scroll: 'baidi', dur: 2 * B, pre: 2, seed: 9, tint: 1, rise: 1,
    ...onRail(GORGE, [2134, 64], { bank: 1.05 }),
    camera: (t, G) => chase(G, [4.5 - t * 3, 1.6, -10.5], { yaw: 0, look: [0.8 - t * 1.2, 0.5, 0], fov: 50 }),
  });
  // 出缝：镜头在前面退着走，身后是刚穿过的山隙
  S.push({
    id: 'gorge3', scroll: 'baidi', dur: 2 * B, pre: 2, seed: 10, tint: 1, rise: 1,
    ...onRail([...GORGE.slice(0, -2), [2336, 65, -23], [2390, 70, -12], [2450, 78, -6], [2520, 92, -6]], [2316, 62], { boost: () => true, bank: 1.05, roll: (t) => -0.9 * smooth(0.95, 0.15, t) }),
    camera: (t, G) => chase(G, [13.5 - 2 * t, 2.6 - 1.2 * t, 3.5 - 5 * t], { yaw: 0, look: [-3, 0.4, 0], fov: 54, roll: 0.10 - 0.08 * t }),
  });
  S.push({
    id: 'gorge4', scroll: 'baidi', dur: 4 * B, pre: 2, seed: 12, tint: 1, rise: 1,
    ...onRail([[2300, 62, -30], [2345, 66, -18], [2410, 86, -6], [2470, 122, -8], [2540, 156, -20], [2640, 172, -30], [2780, 176, -34], [2960, 178, -34]], [2380, 60], { boost: (t) => t < 1.4 }),
    camera: (t, G, f) => { const k = ease(t / 3); return chase(G, [-15 - 5 * k, 0.5 + 6 * k, 2], { yaw: 0, look: [22, 8 - 9 * k, 0], fov: 64 }); },
  });

  // 八、红枫一路染过去，夜色自鹤身洇开（游戏里按 N 的那一下）
  const duskAt = 4 * B;
  S.push({
    id: 'dusk', scroll: 'fengqiao', dur: 8 * B, pre: 2.4, seed: 33, size: 0.9, fat: 1, tier: 2,
    ...onRail([[2300, 88, 0], [2420, 84, 0], [2540, 90, 0], [2640, 92, 0], [2760, 80, 0], [2880, 84, 0], [3000, 92, 0], [3200, 90, 0]], timing([[-2.4, 2300], [0, 2478], [2.2, 2640], [3.4, 2700], [6.6, 2828]]), { boost: (t) => t < duskAt }),
    tick: (t, G, dt, f) => { if (once(f, 'n', t >= duskAt)) { G.night = true; act(f, G, { type: 'night', on: true }); } },
    edit: paint(46, 4), camera: (t, G) => { const lead = -14 - 17 * smooth(1.2, 4.6, t); return scroll(G.crane.x + lead, { fov: 25 - 1.5 * ease((t - 3) / 3), ty: 47 }); },
  });

  // ==================== 夜 ====================
  // 江上的渔船重新泊过：排成一线，一拍一盏
  const LAMPS = Array.from({ length: 14 }, (_, i) => 1046 + i * 44);
  const river = (f) => f.dress('river', 'fengqiao', (q) => ({ lamps: LAMPS, plane: q.plane.filter(([s]) => s < 980 || s > 1800) }));
  // 九、点灯：贴着江面，一盏一盏亮过去
  S.push({
    id: 'lamps', world: river, night: true, dur: 8 * B, pre: 2, seed: 37, rise: 0, tier: 1,
    ...onRail([[860, 22, 9], [960, 15, 7], [1060, 12.5, 6], [1200, 12.5, 7], [1340, 12.5, 6], [1480, 13, 7], [1640, 16, 6]], [1046, 44 / B]),
    tick: (t, G, dt, f) => { for (const q of f.world.lamps) if (!G.lamps[q.i] && -G.crane.x >= q.s + 1) { G.lamps[q.i] = true; act(f, G, { type: 'lamp', i: q.i, x: q.x, y: q.y, z: q.z }); if (t > 0) f.log.push([+t.toFixed(2), 'lamp', q.i]); } },
    camera: (t, G) => { const k = ease(t / 5.4); return chase(G, [15 - 2 * k, 4.6 + 2 * k, 11 - 5 * k], { yaw: 0, look: [-22, -5.4, -5 + 2 * k], fov: 52 }); },
  });
  // 十、满江河灯浮起，镜头升高
  S.push({
    id: 'lanterns', world: river, night: true, dur: 6 * B, pre: 1.6, seed: 39, rise: 0, tier: 2,
    ...onRail([[1260, 13, 6], [1360, 13, 5], [1440, 18, 2], [1520, 34, -2], [1620, 52, -4], [1760, 62, 0]], [1380, 46]),
    tick: (t, G, dt, f) => { if (once(f, 'on', t > -1.5)) for (const q of f.world.lamps) G.lamps[q.i] = true; if (once(f, 'hit', t >= 0)) for (let i = 0; i < 3; i++) act(f, G, { type: 'lamps' }); },
    camera: (t, G) => { const k = ease(t / 3.4); return chase(G, [-18 - 16 * k, 7 + 22 * k, 5 - 5 * k], { yaw: 0, look: [46, -6 - 6 * k, 0], fov: 56 }); },
  });
  // 十一、群鹤来伴：在灯河上迎面飞来
  S.push({
    id: 'flock', world: river, night: true, dur: 6 * B, pre: 6, seed: 41, rise: 0, tier: 2,
    ...onRail([[1000, 30, 0], [1300, 30, -4], [1500, 32, -8], [1700, 36, -8], [1900, 48, 0]], [1430, 40]),
    tick: (t, G, dt, f) => { if (once(f, 'on', t > -5.9)) { for (const q of f.world.lamps) G.lamps[q.i] = true; for (let i = 0; i < 4; i++) act(f, G, { type: 'line', line: 1 }); f.stage.fillTint(0); } if (once(f, 'hit', t >= -4)) for (let i = 0; i < 3; i++) act(f, G, { type: 'lamps' }); },
    camera: (t, G) => chase(G, [15 - t * 1.6, 5.5 - t * 0.9, -5 + t * 1.8], { yaw: 0, look: [-14, -2.4, 0], fov: 50 }),
  });
  // 十二、「白」：月下穿圈，泥金落笔
  const baiAt = 4 * B;
  S.push({
    id: 'bai', scroll: 'baidi', night: true, dur: 6 * B, pre: 2, seed: 41, rise: 0, glyphs: [2], splash: true,
    ...onRail([[160, 40, 12], [265, 46, 5], [345, 50, 0], [420, 58, -6], [500, 70, -8], [600, 84, 0]], (t) => 345.6 + (t - baiAt) * 44),
    tick: (t, G, dt, f) => { if (once(f, 'hit', t >= baiAt)) { G.got[2] = true; act(f, G, { type: 'glyph', i: 2, perfect: true }); } },
    camera: (t, G) => { const k = ease(t / 4.2); return chase(G, [-15 + 2.5 * k, 3.2, -5 + 3 * k], { fov: 56, look: [26, 2.2, 1.5], yaw: 0 }); },
  });

  // ==================== 纸 ====================
  // 十三、群鹤过月；月轮化作白纸，漫过整幅画
  const PAPER = (f) => FB.lookAt(f.worldOf('baidi'), 300), MOON = M.norm([-1, 0.235, -0.10]);
  S.push({
    id: 'moon', scroll: 'fengqiao', night: true, dur: 10 * B, pre: 5, seed: 43, rise: 0, tier: 0,
    setup: (G, f) => {
      const eye = [-1700, 70, -10], d = 118, c = [0, 1, 2].map((i) => eye[i] + MOON[i] * d); f.keep.eye = eye;
      f.keep.ride = f.ride(f.rail([[-150, -13], [-90, -12], [-45, -7], [0, -1], [40, 4], [90, 11], [160, 20]].map(([u, y]) => [c[0] + 0.06 * u, c[1] + y, c[2] + u])), (t) => 112 + t * 21);
      f.uni = (a) => { a[79] = 0.128; };
    },
    fly: (t, G, dt, f) => f.keep.ride(t, G, dt),
    tick: (t, G, dt, f) => { if (once(f, 'on', t > -4.9)) { for (let i = 0; i < 4; i++) act(f, G, { type: 'line', line: 1 }); f.stage.fillTint(0); } },
    camera: (t, G, f) => ({ pos: f.keep.eye, fwd: M.norm([MOON[0], MOON[1] - 0.03, MOON[2]]), fov: 27 - 1.5 * ease(t / 6), mix: 1 }),
    edit: (v, t, f) => {
      v.moon = MOON; v.trail = null; v.pal = PAPER(f); for (const q of v.cranes) { q.hurt = -0.95; q.pale = 0; }
      const e = f.keep.eye, p = f.cam.project(e[0] + MOON[0] * 900, e[1] + MOON[1] * 900, e[2] + MOON[2] * 900), r0 = Math.tan(0.1265) / (2 * Math.tan(f.cam.fov / 2)), k = clamp((t - 3.3) / 2.3, 0, 1);
      if (t > 1.8) { v.film = [3, r0 + 1.75 * k ** 2.4, p.x, f.H - p.y]; v.film2 = [0.004 + 0.13 * smooth(0, 0.35, k), 0.30 * smooth(0, 0.45, k), smooth(1.8, 3.3, t), 0.16 * smooth(0, 0.3, k)]; }
      if (t > 2.6) v.motes *= 1 - smooth(2.6, 3.8, t);
    },
  });

  // 十四、题名：白纸上，鹤飞出「飞白」二字，末了落成一方朱印
  const INKED = { dry: 0.66, bold: 1.6, hairs: 150, fan: 0.26, grain: 0.02, color: '#14191b' };
  // 每一笔的起止，单位是拍
  const BEATS = [[2, 3.55], [4, 4.6], [5, 5.45], [6.4, 7], [7.5, 8.3], [8.75, 10], [10.5, 11], [11.5, 12.2]], SEAL = 14;
  S.push({
    id: 'title', scroll: 'baidi', dur: 20 * B, pre: 0.5, seed: 47, rise: 0, size: 1, tier: 0,
    setup: (G, f) => {
      const K = f.H / 1080, s = 420 * K, w = s / 0.96, x0 = f.W / 2 - w * 0.53, y0 = 102 * K, k = f.keep, list = [];
      for (const [ch, x, y, z] of [['飞', x0 + w * 0.02, y0 + w * 0.01, s], ['白', x0 + w * 0.05, y0 + w * 1.02, s * 0.93]]) FB.strokes[ch].strokes.forEach((q, i) => list.push({ pts: FB.brush.trace(q, FB.strokes[ch].weight), bold: ch === '飞' ? 1.36 : 1.5, x, y, k: z / 100, seed: (ch.charCodeAt(0) % 97) + i * 3.7 }));
      list.forEach((q, i) => { [q.t0, q.t1] = BEATS[i].map((b) => b * B); });
      // 笔尖此刻在哪里：落笔时沿着笔画走，提笔时凌空转到下一笔的起处
      const on = (q, u) => { const P = q.pts, L = P.len; let i = 1; while (i < P.length - 1 && P[i].u < u * L) i++; const a = P[i - 1], b = P[i], m = b.u > a.u ? clamp((u * L - a.u) / (b.u - a.u), 0, 1) : 0; return [q.x + lerp(a.x, b.x, m) * q.k, q.y + lerp(a.y, b.y, m) * q.k]; };
      const run = (v) => lerp(v, v * v * (3 - 2 * v), 0.6), dir = (q, a, b) => { const p = on(q, a), r = on(q, b), l = Math.hypot(r[0] - p[0], r[1] - p[1]) || 1; return [(r[0] - p[0]) / l, (r[1] - p[1]) / l]; };
      const seal = (k.seal = [x0 + w * 0.5 + 392 * K, y0 + w * 1.02 + 268 * K]), fast = 620 * K;
      const stops = [{ t: 0, p: [-260 * K, 420 * K], d: [1, -0.25] }]; for (const q of list) stops.push({ t: q.t0, p: on(q, 0), d: dir(q, 0, 0.12), q }, { t: q.t1, p: on(q, 1), d: dir(q, 0.9, 1) }); stops.push({ t: SEAL * B, p: seal, d: [0.56, -0.83], end: 1 });
      const pen = (k.pen = (t) => {
        if (t <= 0) return [stops[0].p[0] + t * fast, stops[0].p[1] - t * fast * 0.25]; const last = stops[stops.length - 1]; if (t >= last.t) return last.p;
        let i = 0; while (t >= stops[i + 1].t) i++; const a = stops[i], b = stops[i + 1], u = (t - a.t) / (b.t - a.t); if (a.q) return on(a.q, run(u));
        const g = (b.t - a.t) * fast, u2 = u * u, u3 = u2 * u, va = 0.9 * g, vb = b.end ? 0.35 * g : 0.9 * g; return [0, 1].map((n) => (2 * u3 - 3 * u2 + 1) * a.p[n] + (u3 - 2 * u2 + u) * a.d[n] * va + (3 * u2 - 2 * u3) * b.p[n] + (u3 - u2) * b.d[n] * vb);
      });
      const soft = (t, sg) => { let x = 0, y = 0, m = 0; for (let i = -8; i <= 8; i++) { const e = i / 4, g = Math.exp(-e * e / 2), p = pen(t + e * sg); x += p[0] * g; y += p[1] * g; m += g; } return [x / m, y / m]; };
      k.path = (t) => soft(t + 0.10, 0.12); k.way = (t) => { const a = soft(t + 0.06, 0.17), b = soft(t + 0.16, 0.17); return [b[0] - a[0], b[1] - a[1]]; };
      k.list = list; k.done = document.createElement('canvas'); k.done.width = f.W; k.done.height = f.H; k.n = 0; k.hh = 20.6;
    },
    // 纸面是一张平放的桌子：镜头在正上方往下看
    camera: () => ({ pos: [0, 430, 0], fwd: [0, -1, 0], up: [0, 0, -1], fov: 2 * Math.atan(20.6 / 130) * 180 / Math.PI, mix: 1 }),
    fly: (t, G, dt, f) => {
      const k = f.keep, u = (2 * k.hh) / f.H, at = (q) => [(q[0] - f.W / 2) * u, (q[1] - f.H / 2) * u], p = at(k.path(t)), w = k.way(t), c = G.crane, want = Math.atan2(-w[1], -w[0]);
      if (k.yaw === undefined || t < -0.3) k.yaw = want; const near = smooth(SEAL * B - 0.55, SEAL * B - 0.05, t), go = Math.hypot(...w) > 0.6 * f.H / 1080, gap = wrapPi(want - k.yaw), keep = Math.abs(gap) > 2 && k.side && Math.sign(gap) !== k.side; if (!keep) k.side = Math.sign(gap);      // 掉头时认准一个方向转到底
      const aim = go ? 7.5 * Math.tanh((keep ? gap + k.side * TAU : gap) * 1.5) : 0; k.rate = damp(k.rate || 0, aim, 16, dt); const rate = k.rate; k.yaw = wrapPi(k.yaw + rate * dt); k.turn = damp(k.turn || 0, rate, 8, dt);
      Object.assign(c, { x: p[0], y: 300, z: p[1], yaw: k.yaw, pitch: 0, roll: clamp(k.turn * 0.13, -0.8, 0.8) * (1 - near), turn: 0, vx: 0, vz: 0, vy: t > SEAL * B - 1.3 ? -12 : 0, speed: 30, boost: false }); Object.assign(G.focus, { x: p[0], y: 300, z: p[1] });
    },
    size: (t, f) => lerp(1, 0.52, smooth(SEAL * B - 1.25, SEAL * B - 0.02, t)),
    edit: (v, t, f) => {
      const k = f.keep, x = f.sheet.getContext('2d'), K = f.H / 1080, down = t >= SEAL * B; v.pal = PAPER(f); v.film = [2, 1, 0, 0]; v.trail = null; v.motes = 0; v.halo = []; v.lights = [];
      const stroke = (c, q, upto) => FB.brush.paint(c, q.pts, { ...INKED, bold: q.bold, x: q.x, y: q.y, k: q.k, seed: q.seed, upto });
      while (k.n < k.list.length && t >= k.list[k.n].t1 + 0.02) stroke(k.done.getContext('2d'), k.list[k.n++], Infinity);
      x.clearRect(0, 0, f.W, f.H); x.drawImage(k.done, 0, 0);
      const q = k.list[k.n]; if (q && t > q.t0) { const u = clamp((t - q.t0) / (q.t1 - q.t0), 0, 1); stroke(x, q, lerp(u, u * u * (3 - 2 * u), 0.6) * q.pts.len); }
      if (!down) {                                                      // 鹤的影子落在纸上；越低，影子越贴身
        const h = 1 - smooth(SEAL * B - 1.25, SEAL * B - 0.02, t); x.save(); x.filter = `blur(${(3 + 9 * h) * K}px)`; x.globalAlpha = 0.20 - 0.05 * h; x.fillStyle = '#1b1c22'; f.shade(x, f.stage.crane, (a, b) => [a + 26 * h * K, b + 44 * h * K]); x.restore();
      } else {
        if (!k.mark) {
          const z = 132 * K, R = 4, m = (k.mark = document.createElement('canvas')); m.width = m.height = Math.round(z * R * 1.2); const y = m.getContext('2d'), o = m.width / 2, rnd = FB.math.rng(5);
          y.fillStyle = '#b3352a'; y.beginPath(); const e = 40; for (let i = 0; i < e * 4; i++) { const s = Math.floor(i / e), w = (i % e) / e, h = z * R / 2 * (1 + (rnd() - 0.5) * 0.022), cut = 0.94 + 0.06 * Math.min(1, Math.min(w, 1 - w) * 9), a = [-1 + 2 * w, -1], p = s === 0 ? a : s === 1 ? [1, a[0]] : s === 2 ? [-a[0], 1] : [-1, -a[0]]; y.lineTo(o + p[0] * h * cut, o + p[1] * h * cut); } y.closePath(); y.fill();
          // 印文：展翅的一只鹤，近身的墨羽留朱
          const c = k.seal, u = (2 * k.hh) / f.H, bird = f.pose([(c[0] - f.W / 2) * u, 300, (c[1] - f.H / 2) * u], k.yaw, 0.56), map = (a, b) => [o + (a - c[0]) * R, o + (b - c[1]) * R], cut = (op, col, kinds) => { y.globalCompositeOperation = op; y.fillStyle = col; f.shade(y, bird, map, kinds); };
          cut('destination-out', '#000', null); cut('source-over', '#b3352a', [3]); cut('destination-out', '#000', [0, 1, 4, 5]);
          for (let i = 0; i < 260; i++) { const a = rnd(), r = (0.3 + rnd() ** 3 * 2.4) * R * K; y.globalAlpha = 0.25 + 0.75 * a; y.beginPath(); y.arc(o + (rnd() - 0.5) * z * R * 1.02, o + (rnd() - 0.5) * z * R * 1.02, r, 0, TAU); y.fill(); }
        }
        const u = t - SEAL * B, z = 132 * K * 1.2 * (1 + 0.16 * (1 - smooth(0, 0.09, u))); x.globalAlpha = lerp(0.6, 0.96, smooth(0, 0.06, u)); x.drawImage(k.mark, k.seal[0] - z / 2, k.seal[1] - z / 2, z, z); x.globalAlpha = 1; v.cranes = [];
      }
      f.sheetDirty();
    },
  });
})(globalThis);

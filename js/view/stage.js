// 舞台：把世界、机位、鹤群、笔迹、设色与各种墨迹反馈合成一帧。只读规则层的状态，听它发出的事件。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, damp, wrapPi } = FB.math, M = FB.mat;
  const INK = 0, ACCENT = 1, MIST = 2, WASH = 3, LIGHT = 4;
  const N = 512, SAMPLE = 0.1;                                    // 设色表格数；飞行记录间隔(秒)
  const rnd = (a, b) => a + (b - a) * Math.random();
  // 伴飞的位置：[落后秒数, 高, 深, 横（入画时）]
  const WING = [[0.42, 7, -7, 6.5], [0.72, 3.5, 9, -6.5], [1.02, 12.5, -15, 11], [1.34, 8.5, 15, -11]];

  FB.createStage = function (canvas, { calm = false } = {}) {
    const R = FB.createRenderer(canvas);
    if (!R) return null;
    const cam = FB.createCamera(), crane = FB.createCrane(), trail = FB.createTrail();
    const flock = WING.map((slot) => ({ c: FB.createCrane(false), slot, born: -1 }));
    const old = { c: FB.createCrane(false), trail: FB.createTrail(), path: null, on: false };
    const base = new Float32Array(N), cur = new Float32Array(N);
    let world = null, rings = [], found = [], parts = [], waves = [], blooms = [], past = [], path = [], tintDirty = false;
    let pen = null, ghostShown = true;                                     // 换过的墨色；旧迹是否显示
    let glow = [], lanterns = [], drift = 0, knell = 0;                   // 渔火亮度；放满江的河灯；风吹走的距离；钟声过身的余光
    let time = 0, hurt = 0, rush = 0, fade = 0, splash = 0, drip = 0, ripple = 0, streak = 0, heat = 0, ride = 0, wake = 0, hold = 0, slow = 1;
    let W = 1280, H = 800, dpr = 1;
    const wipe = { x: 0, y: 0, t: 1, from: 0, to: 0, back: false, max: 1 };
    const S = { cam, crane, renderer: R, world: null, tint: cur, tintRev: 0 };

    // ---------- 换卷 ----------
    S.load = (w) => {
      S.world = world = w; cam.load(w); R.load(w, FB.createScenery(w));
      rings = w.glyphs.map((q) => ({ q, lit: q.kind === 'moon' ? 0 : 1, out: -1, shake: 0, hot: 0 }));
      glow = w.lamps.map(() => ({ v: 0, hot: 0 }));
      old.path = null; old.on = false; wipe.t = 1; wipe.from = wipe.to = w.scroll.night ? 1 : 0;
      S.clear();
    };
    S.clear = (G) => {
      parts = []; waves = []; path = []; past = []; found = []; blooms = []; hurt = rush = fade = heat = ride = hold = 0; trail.clear(); old.trail.clear(); cam.snap(); if (G) cam.reset(G);
      for (const r of rings) { r.out = -1; r.shake = r.hot = 0; }
      for (const f of flock) f.born = -1;
      for (const q of glow) q.v = q.hot = 0; lanterns = []; knell = 0;
      base.fill(0); cur.fill(0); tintDirty = true;
    };

    // ---------- 墨点 ----------
    const drop = (o) => { if (parts.length < 420) parts.push({ vx: 0, vy: 0, vz: 0, size: 1, grow: 0, life: 1, age: 0, kind: INK, rot: rnd(0, 6.3), spin: 0, stretch: 0, drag: 2.4, grav: 0, alpha: 1, ...o }); };
    const wave = (x, y, z, r0, r1, life, alpha = 1, delay = 0) => waves.push({ x, y, z, r0, r1, life, age: -delay, alpha, rot: rnd(0, 6.3) });
    function burst(x, y, z, n, o) {
      const { right: r, up: u } = cam;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + rnd(-0.25, 0.25), v = o.speed * rnd(0.35, 1), c = Math.cos(a) * v, s = Math.sin(a) * v;
        drop({ x: x + r[0] * c * o.start, y: y + r[1] * c * o.start + u[1] * s * o.start, z: z + r[2] * c * o.start,
          vx: r[0] * c + u[0] * s, vy: r[1] * c + u[1] * s, vz: r[2] * c + u[2] * s,
          size: o.size * rnd(0.3, 1) ** 1.6, life: o.life * rnd(0.6, 1), kind: o.kind ?? (Math.random() < o.accent ? ACCENT : INK), grav: o.grav || 0, drag: o.drag || 3.2, grow: o.grow || 0, alpha: o.alpha || 0.9 });
      }
    }
    // 顿笔：落在要紧处，时间慢下来一瞬
    const pause = (sec, k) => { if (!calm && sec > hold) { hold = sec; slow = k; } };
    S.warp = (dt) => { if (hold <= 0) return dt; hold -= dt; return dt * slow; };

    const scrollView = () => cam.mix < 0.5;

    // ---------- 设色 ----------
    const sOf = (i) => R.span[0] + ((i + 0.5) / N) * R.span[1];
    const bloom = (s, w, a, T, lo = -1e9, hi = 1e9) => blooms.push({ s, w, a, T, t: 0, lo, hi });
    function paintTint(dt) {
      if (!blooms.length && !tintDirty) return;
      cur.set(base);
      for (const b of blooms) {
        b.t += dt; const k = clamp(b.t / b.T, 0, 1), r = b.w * (1 - (1 - k) ** 2.2), a = b.a * smooth(0, 0.3, k);
        for (let i = 0; i < N; i++) {
          const s = sOf(i), v = a * smooth(r + 26, r - 26, Math.abs(s - b.s)) * smooth(b.lo - 46, b.lo + 8, s) * smooth(b.hi + 46, b.hi - 8, s);
          if (v > cur[i]) cur[i] = v;
        }
      }
      if (blooms.some((b) => b.t >= b.T)) { blooms = blooms.filter((b) => { if (b.t < b.T) return true; for (let i = 0; i < N; i++) { const s = sOf(i); base[i] = Math.max(base[i], b.a * smooth(b.w + 26, b.w - 26, Math.abs(s - b.s)) * smooth(b.lo - 46, b.lo + 8, s) * smooth(b.hi + 46, b.hi - 8, s)); } return false; }); }
      R.tint(cur); S.tintRev++; tintDirty = false;
    }
    S.fillTint = (v) => { base.fill(v); cur.fill(v); R.tint(cur); S.tintRev++; };

    // ---------- 事件 → 画面 ----------
    S.handle = (e, G) => {
      const c = G.crane, big = lerp(1.25, 0.5, cam.mix), k = calm ? 0.4 : 1;
      if (e.type === 'glyph') {
        const q = world.glyphs[e.i], ring = rings[e.i], x = -q.s;
        ring.out = 0; ring.hot = 1;
        burst(x, q.y, q.z, (e.perfect ? 46 : 28) * k, { speed: (e.perfect ? 46 : 32) * big, start: 0.2, size: 1.7 * big, life: 0.95, accent: e.perfect ? 0.75 : 0.4, grav: -16 });
        for (let i = 0; i < 4; i++) drop({ x: x + rnd(-4, 4), y: q.y + rnd(-4, 4), z: q.z - 1, size: rnd(5, 9) * lerp(1, 0.5, cam.mix), grow: rnd(7, 12) * lerp(1, 0.4, cam.mix), life: rnd(0.9, 1.5), kind: WASH, alpha: 0.32 });
        wave(x, q.y, q.z, 7.5, 21, 0.75); if (e.perfect) { wave(x, q.y, q.z, 7.5, 30, 0.85, 0.5, 0.07); cam.kick = 1; }
        pause(e.perfect ? 0.10 : 0.06, e.perfect ? 0.12 : 0.25);
        bloom(q.s, 84, 0.9, 1.7);
      } else if (e.type === 'line') {
        const sec = world.sections[e.line], first = e.line === 0, end = e.line === world.sections.length - 1;
        bloom(clamp(G.s(), sec.from, sec.to), sec.to - sec.from + 220, 1, 2.8, first ? -400 : sec.from, end ? world.L + 400 : sec.to);
        for (let i = 0; i < 3; i++) wave(c.x, c.y, c.z, 3 + i * 3, 34 + i * 16, 1 + i * 0.22, 0.8, 0.1);
        burst(c.x, c.y, c.z, 52 * k, { speed: 56 * big, start: 0.05, size: 1.6 * big, life: 1.3, accent: 0.9, grav: -10 });
        cam.kick = 1; pause(0.36, 0.3);
        const f = flock.find((v) => v.born < 0); if (f) f.born = time;            // 每写成一句，便有一只鹤飞来相伴
      } else if (e.type === 'tier') {
        if (e.up) { wave(c.x, c.y, c.z, 2.5, 17 + e.tier * 6, 0.7, 0.9); burst(c.x, c.y, c.z, 26 * k, { speed: 40 * big, start: 0.05, size: 1.2 * big, life: 0.8, accent: 0.3 + e.tier * 0.2, grav: 0, drag: 2.4 }); cam.kick = 0.8; }
        else for (let i = 0; i < 6; i++) drop({ x: c.x, y: c.y, z: c.z, vx: rnd(-10, 10), vy: rnd(-8, 4), vz: rnd(-6, 6), size: rnd(1.4, 2.6) * big, grow: 5, life: rnd(0.6, 1), kind: MIST, alpha: 0.8 });
      } else if (e.type === 'bump') {
        cam.shake = 1; hurt = 1; splash = Math.random() * 10; pause(0.10, 0.1);
        burst(c.x, c.y, c.z, 26 * k, { speed: 28 * big, start: 0.04, size: 2 * big, life: 0.9, accent: 0, grav: -26 });
        for (let i = 0; i < 7; i++) drop({ x: c.x, y: c.y, z: c.z, vx: rnd(-14, 14), vy: rnd(2, 16), vz: rnd(-8, 8), size: rnd(0.5, 0.9) * big, stretch: 1.8, spin: rnd(-3, 3), life: rnd(1.2, 2), kind: MIST, alpha: 1.6, grav: -5, drag: 1.8 });
      } else if (e.type === 'skim' && e.kind === 'rock') {
        const px = c.x - e.nx * 6, pz = c.z - e.nz * 6;
        for (let i = 0; i < 9 * k; i++) drop({ x: px + rnd(-2, 2), y: c.y + rnd(-3, 2), z: pz + rnd(-2, 2), vx: e.nx * rnd(6, 20) + c.vx * 0.5, vy: rnd(-4, 12), vz: e.nz * rnd(6, 20) + c.vz * 0.5, size: rnd(0.4, 1.2) * big, life: rnd(0.35, 0.7), kind: Math.random() < 0.6 ? ACCENT : INK });
      } else if (e.type === 'veil') rings[e.i].shake = 1;
      else if (e.type === 'circle') { wave(c.x, c.y, c.z, 1.5, 7, 0.35, 0.6); }
      else if (e.type === 'ring') wave(e.x, e.y, e.z, e.r, e.r * 1.35, 0.6, 0.8);
      else if (e.type === 'sight') {
        const q = world.sights[e.i]; found.push({ q, age: 0, p: e.at || null }); pause(0.14, 0.18); cam.kick = 1;
        wave(e.x, e.y, e.z, e.r, e.r * 1.75, 0.75, 0.75); wave(e.x, e.y, e.z, e.r, e.r * 2.5, 0.95, 0.45, 0.08);
        burst(e.x, e.y, e.z, 40 * k, { speed: 34 * big, start: e.r / (34 * big), size: 1.3 * big, life: 1, accent: 0.95, grav: -8 });
        if (e.at) bloom(-e.at[0], 60, 0.9, 1.5);
      } else if (e.type === 'gust') {                              // 进了风道：四周的丝线一齐被扯长
        cam.kick = 0.7; const v = Math.hypot(c.vx, c.vy, c.vz) || 1, a = Math.atan2(c.vy, c.vx);
        if (scrollView()) for (let i = 0; i < 26 * k; i++) { const d = rnd(-13, 13), f = rnd(-46, 26); drop({ x: c.x + (c.vx / v) * f - (c.vy / v) * d, y: c.y + (c.vy / v) * f + (c.vx / v) * d, z: rnd(-5, 5), size: rnd(0.18, 0.42), stretch: rnd(20, 46), rot: a, life: rnd(0.3, 0.6), drag: 0.6, vx: c.vx * 0.9, vy: c.vy * 0.9, kind: Math.random() < 0.65 ? MIST : INK, alpha: 0.7 }); }
      } else if (e.type === 'lamp') {
        const q = glow[e.i]; q.hot = 1; wave(e.x, e.y, e.z, 1.5, 15, 0.7, 0.8); drop({ x: e.x, y: 0.2, z: e.z + 2, size: 1.6, grow: 5, stretch: 4, rot: 0, life: 0.9, kind: MIST, alpha: 0.5 });
        for (let i = 0; i < 18 * k; i++) drop({ x: e.x + rnd(-1, 1), y: e.y + rnd(-1, 1), z: e.z, vx: rnd(-9, 9) + c.vx * 0.16, vy: rnd(5, 22), vz: rnd(-5, 5), size: rnd(0.25, 0.7) * big, life: rnd(0.6, 1.4), kind: ACCENT, grav: -7, drag: 1.4 });
      } else if (e.type === 'lamps') {                             // 灯都点着了：满江浮起河灯，从鹤脚下向两头漫开
        cam.kick = 1; pause(0.3, 0.35); for (const q of glow) q.hot = 1; for (let i = 0; i < 3; i++) wave(c.x, c.y, c.z, 3 + i * 3, 40 + i * 20, 1.2 + i * 0.25, 0.8, i * 0.1);
        for (let i = 0; i < (calm ? 60 : 190); i++) { const x = c.x + rnd(-1, 1) * (120 + 700 * Math.random()), z = rnd(-118, 34); if (world.heightAt(x, z, 0) < 1) lanterns.push({ x, z, at: time + Math.abs(x - c.x) / 190 + rnd(0, 0.5), ph: rnd(0, 6.3), size: rnd(0.7, 1.15) }); }
      } else if (e.type === 'toll') { wave(e.x, e.y, e.z, 3, 26, 0.9, 0.7); }
      else if (e.type === 'echo') {
        cam.kick = 1; knell = 1; pause(0.13, 0.2); wave(c.x, c.y, c.z, 3, 30, 0.6, 1); wave(c.x, c.y, c.z, 3, 52, 0.9, 0.55, 0.06);
        burst(c.x, c.y, c.z, 34 * k, { speed: 52 * big, start: 0.05, size: 1.3 * big, life: 0.9, accent: 0.85, grav: 0, drag: 2.2 });
      } else if (e.type === 'race' || e.type === 'pass') {
        const r = G.race, x = -r.s, z = world.channel(r.s); wave(x, 6, z, 3, e.type === 'pass' ? 40 : 24, 1.1, 0.9);
        if (e.type === 'pass') { burst(c.x, c.y, c.z, 40 * k, { speed: 50 * big, start: 0.05, size: 1.4 * big, life: 1.1, accent: 0.8, grav: -6 }); cam.kick = 1; pause(0.2, 0.3); }
      } else if (e.type === 'mode') {
        wave(c.x, c.y, c.z, 3, e.mode === 'free' ? 26 : 34, 0.8);
        for (let i = 0; i < 9; i++) drop({ x: c.x + rnd(-6, 6), y: c.y + rnd(-5, 5), z: c.z + rnd(-6, 6), vx: rnd(-9, 9), vy: rnd(-5, 5), vz: rnd(-9, 9), size: rnd(3, 6), grow: 9, life: rnd(0.8, 1.3), kind: MIST, alpha: 0.8 });
      } else if (e.type === 'night') S.wipe(G.night);
      else if (e.type === 'start') { S.clear(G); wave(c.x, c.y, c.z, 3, 24, 0.9, 0.5); }
      else if (e.type === 'restart') { S.clear(G); wipe.t = 1; wipe.from = wipe.to = G.night ? 1 : 0; }
      else if (e.type === 'resume') { trail.clear(); past = []; path.push(null); fade = 0; cam.snap(); }
    };

    // 昼夜：以鹤为中心洇开。洇到一半又改主意，就原路收回
    S.wipe = (night) => {
      const to = night ? 1 : 0;
      if (wipe.t < 1) { wipe.back = !wipe.back; return; }
      const p = cam.vp ? cam.project(crane.head[0], crane.head[1], crane.head[2]) : { x: W / 2, y: H / 2, behind: true };
      wipe.x = p.behind ? W / 2 : clamp(p.x, 0, W); wipe.y = p.behind ? H / 2 : clamp(p.y, 0, H);
      wipe.from = wipe.to; wipe.to = to; wipe.t = calm ? 0.999 : 0; wipe.back = false;
    };
    S.wipeTo = (night) => { wipe.t = 1; wipe.from = wipe.to = night ? 1 : 0; };
    const reach = () => {
      const far = Math.max(Math.hypot(wipe.x, wipe.y), Math.hypot(W - wipe.x, wipe.y), Math.hypot(wipe.x, H - wipe.y), Math.hypot(W - wipe.x, H - wipe.y));
      const edge = Math.max(70, Math.min(W, H) * 0.14), k = wipe.t;
      return { edge, r: lerp(-edge * 2.8, far + edge * 2.8, k * k * (3 - 2 * k)) };
    };
    // 洇染前沿：界面据此决定哪张签该翻面
    S.front = () => (wipe.t >= 1 ? null : { x: wipe.x, y: wipe.y, r: reach().r, from: wipe.from === 1, to: wipe.to === 1 });

    S.resize = (w, h, d, box) => { W = w; H = h; dpr = d; R.resize(w, h, d, box); };

    // 展卷是平视，翅膀放平就只剩一条线：让鹤略略侧身，翅背朝着看画的人
    const pose = (c) => { const k = (1 - smooth(0, 0.8, cam.mix)) * Math.cos(c.yaw); return k ? { ...c, roll: c.roll - 0.30 * k, yaw: c.yaw - 0.12 * k } : c; };

    const dot = () => (2 * Math.tan(cam.fov / 2)) / (H * R.finePx);                  // 离镜头一个单位处，一个像素有多宽

    // ---------- 伴飞与旧迹 ----------
    // 伴飞的鹤循着主鹤刚飞过的路，画圈时也跟着画一圈
    function follow(dt, c, scale) {
      past.push({ t: time, x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, roll: c.roll, vy: c.vy, turn: c.turn, boost: c.boost });
      while (past.length > 2 && past[1].t < time - 1.6) past.shift();
      const e = cam.mix;
      flock.forEach((f, n) => {
        if (f.born < 0) return;
        const [lag, up, deep, side] = f.slot, t = time - lag; let i = past.length - 1; while (i > 0 && past[i].t > t) i--;
        const a = past[i], b = past[Math.min(past.length - 1, i + 1)], u = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0, mix = (k) => lerp(a[k], b[k], u);
        const yaw = a.yaw + wrapPi(b.yaw - a.yaw) * u, come = 1 - smooth(0, 2.6, time - f.born), sway = Math.sin(time * 0.9 + n * 2.1);
        const X = lerp(0, Math.sin(yaw) * side, e), Z = lerp(deep, -Math.cos(yaw) * side, e);
        const s = { x: mix('x') + X + come * (70 + n * 12), y: mix('y') + lerp(up, 1.6 + n * 0.9, e) + sway * 0.8 + come * (56 - n * 9), z: mix('z') + Z - come * 26, yaw, pitch: mix('pitch') - come * 0.35, roll: mix('roll'), vy: mix('vy'), turn: mix('turn'), boost: a.boost };
        const h = world.hit(s.x, s.y, s.z, 2, 0); if (h) s.y = h.H + 3;
        f.y = damp(f.y ?? s.y, s.y, 9, dt); s.y = f.y;
        f.c.update(dt, pose(s), scale * 0.86, time + n * 0.7, cam.pos);
      });
    }
    // 旧迹：上回最好的一卷，照原来的时刻再飞一遍
    S.setGhost = (track) => { old.path = track && track.length > 20 ? track : null; old.trail.clear(); };
    S.showGhost = (v) => { ghostShown = v; if (!v) old.trail.clear(); };
    S.track = () => path;
    S.ghostS = () => (old.on ? old.s : null);                       // 旧迹此刻飞到哪里
    S.ghostTime = (s) => (ghostShown ? FB.trackTime(old.path, s) : null);
    S.setInk = (ink) => { pen = ink && ink.need !== null ? ink : null; };
    function replay(dt, G, scale) {
      old.on = false; if (!old.path || !ghostShown || G.phase !== 'fly') return;
      const f = G.time / SAMPLE, i = Math.floor(f), a = old.path[i], b = old.path[i + 1]; if (!a || !b) { if (!a) old.trail.clear(); return; }
      const u = f - i, mix = (k) => lerp(a[k], b[k], u), s = { x: mix(0), y: mix(1), z: mix(2), yaw: a[3] + wrapPi(b[3] - a[3]) * u, pitch: mix(4), roll: a[5] + wrapPi(b[5] - a[5]) * u, vy: (b[1] - a[1]) / SAMPLE, turn: 0, boost: a[6] > 0 };
      old.on = true; old.s = -s.x; old.c.update(dt, pose(s), scale, time, cam.pos); old.trail.update(dt, { phase: 'fly', paused: false, ink: 0.8, crane: s }, old.c.tail, lerp(2, 0.46, smooth(0, 0.8, cam.mix)), cam.pos, 0, dt > 0, dot());
    }

    // ---------- 每帧 ----------
    S.update = (dt, G, insets) => {
      const c = G.crane, live = G.phase === 'fly' && !G.paused, vis = G.paused ? 0 : dt, scroll = cam.mix < 0.5;
      time += vis;
      cam.update(vis, G, W, H, calm, insets);
      G.eye = cam.mix < 0.02 ? { x: cam.x, y: cam.y, z: FB.SCROLL_CAM.z } : null;
      const scale = lerp(3, 1, smooth(0, 0.8, cam.mix)), gap = lerp(1.7, 0.46, smooth(0, 0.8, cam.mix));
      crane.update(vis, pose(c), scale, time, cam.pos);
      if (vis) { follow(vis, c, scale); replay(vis, G, scale); }
      trail.update(vis, G, crane.tail, gap, cam.pos, G.phase === 'fly' ? G.tier : 0, undefined, dot());

      heat = damp(heat, G.phase === 'fly' ? G.tier / 3 : 0, 2.2, vis); ride = damp(ride, live && G.ride.on ? 1 : 0, 7, vis);
      hurt = damp(hurt, 0, 2.6, vis); rush = damp(rush, live ? Math.max(c.boost ? 1 : 0, smooth(56, 86, c.speed) * 0.75) : 0, 5, vis);
      fade = damp(fade, G.phase === 'dry' ? 1 : G.phase === 'fly' ? smooth(0.24, 0, G.ink) * 0.72 : 0, G.phase === 'dry' ? 1.6 : 2.4, vis);

      if (live) {
        while (path.length <= G.time / SAMPLE && path.length < 6000) path.push([c.x, c.y, c.z, c.yaw, c.pitch, c.roll, c.boost ? 1 : 0, G.tier].map((v, i) => Math.round(v * (i < 3 ? 10 : 100)) / (i < 3 ? 10 : 100)));
        const big = lerp(1.3, 0.55, cam.mix), v = Math.hypot(c.vx, c.vy, c.vz) || 1;
        if (c.boost && !calm) for (drip += dt * 34; drip > 1; drip--) drop({ x: crane.tail[0] + rnd(-0.8, 0.8) * big, y: crane.tail[1] + rnd(-1.4, 1.4) * big, z: crane.tail[2] + rnd(-0.8, 0.8) * big, vx: c.vx * 0.55, vy: c.vy * 0.3 + rnd(-4, 4), vz: c.vz * 0.55, size: rnd(0.2, 0.75) * lerp(1.2, 0.24, cam.mix), life: rnd(0.3, 0.7), alpha: 0.85, grav: -12 });
        // 快起来，风也有了形
        if (scroll && !calm && (c.speed > 46 || G.wind.on) && !G.loop) for (streak += dt * (Math.max(0, c.speed - 46) * 0.7 + 26 * G.wind.k); streak > 1; streak--) {
          const a = Math.atan2(c.vy, c.vx), d = rnd(-14, 14), f = rnd(4, 38);
          drop({ x: c.x + (c.vx / v) * f - (c.vy / v) * d, y: c.y + (c.vy / v) * f + (c.vx / v) * d, z: rnd(-5, 5), size: rnd(0.16, 0.34), stretch: rnd(16, 34), rot: a, life: rnd(0.16, 0.32), drag: 0, vx: c.vx * 0.2, vy: c.vy * 0.2, kind: Math.random() < 0.5 ? MIST : INK, alpha: 0.36 });
        }
        // 贴着江面飞，水上起浪花和一串涟漪
        ripple -= dt;
        const wet = world.heightAt(c.x, c.z, G.rise) < 1;
        if (c.y < 17 && ripple <= 0 && wet && !G.loop) { ripple = 0.10; drop({ x: c.x + 3, y: 0.6, z: c.z, size: rnd(2.5, 4) * big, grow: 8, stretch: 3.4, rot: 0, life: 0.95, kind: MIST, alpha: 1 }); }
        if (G.skim.on && G.skim.kind === 'water' && !calm) for (let i = 0; i < 3; i++) drop({ x: c.x + rnd(-2, 5), y: 1.2, z: c.z + rnd(-3, 3), vx: c.vx * rnd(0.1, 0.45), vy: rnd(8, 24), vz: rnd(-9, 9), size: rnd(0.3, 1) * big, life: rnd(0.35, 0.7), grav: -52, drag: 0.8, kind: Math.random() < 0.72 ? MIST : INK, alpha: 1.5 });
        // 轻舟划开的水痕
        const r = G.race; if (r && r.state === 'run' && (wake -= dt) <= 0) { wake = 0.16; drop({ x: -r.s + 6, y: 0.5, z: world.channel(r.s) + 1, size: 2.4, grow: 4, stretch: 3, rot: 0, life: 1.3, kind: MIST, alpha: 1.1, drag: 0 }); }
      }
      for (const p of parts) {
        p.age += vis; const k = Math.exp(-p.drag * vis);
        p.vx *= k; p.vy = p.vy * k + p.grav * vis; p.vz *= k;
        p.x += p.vx * vis; p.y += p.vy * vis; p.z += p.vz * vis; p.size += p.grow * vis; p.rot += p.spin * vis;
      }
      parts = parts.filter((p) => p.age < p.life);
      for (const w of waves) w.age += vis;
      waves = waves.filter((w) => w.age < w.life);
      if (wipe.t < 1) {
        wipe.t += ((wipe.back ? -1 : 1) * dt) / 1.5;
        if (wipe.t >= 1) wipe.t = 1;
        else if (wipe.t <= 0) { wipe.t = 1; wipe.to = wipe.from; }
      }
      for (const r of rings) {
        const q = r.q, want = !G.lit(q) ? 0 : q.kind === 'deep' && G.mode === 'scroll' ? 0.5 : 1;
        r.lit = damp(r.lit, want, 3.2, dt); r.shake = damp(r.shake, 0, 3, dt); r.hot = damp(r.hot, 0, 1.1, vis);
        if (r.out >= 0) r.out = Math.min(1, r.out + vis / 0.5);
      }
      aside = damp(aside, G.phase === 'title' ? 1 : 0, 0.9, dt); drift += vis * 78 * G.wind.k; knell = damp(knell, 0, 2.2, vis);
      glow.forEach((q, i) => { q.v = damp(q.v, G.lamps[i] ? 1 : 0, 5, vis); q.hot = damp(q.hot, 0, 2.4, vis); });
      for (const f of found) f.age += vis;
      paintTint(vis);
    };

    // 佳景在世界里的圈：位置、半径。月亮在天上，跟着镜头走
    // 题签页上略偏右，免得被签条遮住；起飞后滑回原位
    let aside = 1;
    const moonDir = (e) => M.norm([lerp(-0.168 + 0.063 * aside, -1, e), lerp(0.098, 0.31, e), lerp(-1, -0.46, e)]);
    function sightRing(q, G, last) {
      const e = cam.mix;
      if (q.type === 'moon') { const d = moonDir(e), D = 640; return { p: [cam.pos[0] + d[0] * D, cam.pos[1] + d[1] * D, cam.pos[2] + d[2] * D], r: lerp(0.0205, 0.052, e) * D * 1.7, far: D / 282 }; }
      const p = FB.sightAt(world, q, G.time, G.race) || last; if (!p) return null;
      const k = 282 / (282 - p[2]); return { p, r: clamp(q.r * 1.2, 8 / k, 18 / k), far: lerp(1 / k, clamp(Math.hypot(p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]) / 150, 0.35, 1.1), e) };
    }
    S.aimAt = (G) => {
      const q = G.aim >= 0 && !G.loop ? world.sights[G.aim] : null, v = q && G.framed(q); if (!v) return null;
      if (cam.mix < 0.5) return { q, p: [v.x, v.y, 0], r: v.r };
      return v.p ? { q, p: v.p, r: q.r * 1.3 } : null;
    };

    // 灯火：没点着的只有一星暗红，点着了照亮舟头，也落进水里
    function lights(G) {
      const out = [], n = G.night || wipe.t < 1; if (!n) return out;
      const add = (x, y, z, size, a, rot = 0, stretch = 0) => out.push([x, y, z, size, LIGHT, a, rot, stretch]);
      world.lamps.forEach((q, i) => {
        if (Math.abs(q.x - cam.pos[0]) > 520) return; const { v, hot } = glow[i], f = 1 + 0.07 * Math.sin(time * 9 + i * 2) + 0.05 * Math.sin(time * 23 + i), y = 6.9 + Math.sin(time * 0.9 + i * 1.9) * 0.2, x = q.x - 0.4;
        if (v < 0.5) add(x, y, -3.4, 1.5, (0.34 + 0.18 * Math.sin(time * 2.6 + i)) * (1 - v));
        if (v < 0.02) return;
        add(x, y, -3.4, (26 + 30 * hot) * f, 0.34 * v); add(x, y, -3.3, (6.5 + 9 * hot) * f, 0.95 * v);
        add(x, -5.4, -3.2, 3.4 * f, 0.42 * v, Math.PI / 2, 1.7 + 0.3 * Math.sin(time * 2.2 + i));
      });
      for (const q of lanterns) {
        const t = time - q.at; if (t < 0 || Math.abs(q.x - cam.pos[0]) > 520) continue; const a = smooth(0, 0.7, t), x = q.x - ((t * 1.6) % 60), y = 0.7 + 0.25 * Math.sin(time * 1.1 + q.ph), f = 1 + 0.12 * Math.sin(time * 7 + q.ph);
        add(x, y, q.z, 4.6 * q.size * f, 0.62 * a); add(x, y - 2.6, q.z, 1.7 * q.size, 0.3 * a, Math.PI / 2, 1.2);
      }
      return out;
    }

    S.draw = (G) => {
      const list = [], labels = [], target = G.phase === 'fly' ? G.target() : null, e = cam.mix;
      const far = (x, y, z) => Math.hypot(x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]);
      for (const r of rings) {
        const q = r.q, x = -q.s, got = r.out >= 0;
        const d = far(x, q.y, q.z);
        const a = lerp(Math.abs(x - cam.pos[0]) < 420 ? 1 : 0, smooth(980, 620, d), e);
        if (a < 0.01) continue;
        const next = target === q ? 0.045 * Math.sin(time * 4.2) + 0.03 : 0, size = (q.kind === 'deep' ? lerp(8.8, 7.2, e) : 7.2) * lerp(1, 1 + smooth(140, 620, d) * 1.3, e);
        const sx = Math.sin(time * 46) * r.shake * 1.1, bob = got ? 0 : Math.sin(time * 1.1 + q.i) * 0.35, X = x + cam.right[0] * sx, Z = q.z + cam.right[2] * sx;
        if (got) {                                                 // 写成的字留在山水里，圈化开，朱色渐渐沉成墨
          if (r.out < 1) list.push([d + 0.1, [X, q.y, Z, size * (1 + r.out * 0.5), -1, 1, q.i * 1.7 + time * 0.1, a * (1 - r.out) ** 1.5, 0, 1, 0, 0]]);
          list.push([d, [X, q.y, Z, size * (1.22 + 0.5 * Math.sin(Math.min(1, r.out) * Math.PI) * 0.4), q.i, 1, 0, a * 0.94, 0, 0, 1, r.hot]]);
        } else list.push([d, [X, q.y + bob, Z, size * (1 + next), q.i, r.lit, q.i * 1.7 + time * 0.1, a, q.kind === 'moon' ? 1 : q.kind === 'sun' ? 2 : 0, 1, r.lit, 0]]);
      }
      for (const f of found) {
        const v = sightRing(f.q, G, f.p); if (!v) continue; f.p = v.p;
        const [x, y, z] = v.p, d = far(x, y, z); if (f.q.type !== 'moon' && Math.abs(x - cam.pos[0]) > 420) continue;
        if (f.q.when !== 'any' && (f.q.when === 'night') !== G.night) continue;
        const pop = 1 + 0.35 * (1 - smooth(0, 0.35, f.age)), a = smooth(0, 0.2, f.age) * lerp(1, smooth(700, 420, d) * smooth(26, 60, d), f.q.type === 'moon' ? 0 : e), w = 8 * v.far, off = v.r + w * 0.46;
        list.push([d, [x, y, z, v.r * pop, -3, 1, f.q.i, a * 0.95, 0, 1, 0, 0]]);
        labels.push([d, [x + cam.right[0] * off, y + v.r * 0.42, z + cam.right[2] * off, w, f.q.i, a, 0, 0]]);
      }
      const aim = S.aimAt(G);
      if (aim) list.push([far(...aim.p), [...aim.p, aim.r * (1 + 0.05 * Math.sin(time * 5)), -2, 1, time * 0.7, 0.95, 0, 1, 0, 0]]);
      for (const w of waves) { if (w.age < 0) continue; const t = w.age / w.life, k = 1 - (1 - t) ** 3; list.push([0, [w.x, w.y, w.z, lerp(w.r0, w.r1, k), -1, 1, w.rot + t * 0.8, (1 - t) ** 1.4 * w.alpha, 0, 1, 0, 0]]); }
      // 钟声：一圈圈从寺里荡出来；将到身边时，鹤四周有一圈收拢，合上的一刻便是时机
      let near = null;
      for (const w of G.toll.waves) {
        list.push([9000 - w.r, [w.x, w.y, w.z, w.r, -4, 1, w.i * 0.37, (w.hit ? 1 : w.passed ? 0.42 : 0.86) * smooth(1080, 560, w.r) * smooth(2, 40, w.r), 0, 1, 0, w.r]]);
        if (!w.passed && w.left < 1 && (!near || w.left < near.left)) near = w;
      }
      const body = lerp(9.5, 3.2, smooth(0, 0.8, e));
      if (near && G.phase === 'fly' && !G.loop) list.push([0, [G.crane.x, G.crane.y, G.crane.z, body * (1 + near.left * 3.4), -4, 1, 0.5, smooth(1, 0.3, near.left), 0, 1, 0, body * (1 + near.left * 3.4) * lerp(1, 3.4, e)]]);
      list.sort((a, b) => b[0] - a[0]); labels.sort((a, b) => b[0] - a[0]);
      const blots = parts.map((p) => { const t = p.age / p.life; return [p.x, p.y, p.z, p.size * (p.grow ? 1 : 1 - 0.45 * t), p.kind, p.alpha * (1 - smooth(0.45, 1, t)), p.rot, p.stretch]; });
      const c = G.crane, { edge, r: front } = reach(), done = wipe.t >= 1, halo = 1 - smooth(0, 0.6, e), fly = G.phase === 'fly';
      const cranes = [{ c: crane, ink: G.ink, hurt }], body0 = far(c.x, c.y, c.z) + 4.6 * crane.scale;             // 离镜头不比鹤远的字圈，要压在鹤上再画一遍
      for (const f of flock) if (f.born >= 0) cranes.push({ c: f.c, ink: 1, pale: 0.22 });
      if (old.on) cranes.push({ c: old.c, ink: 1, pale: 0.9 });
      // 入画时鹤在镜头正前，张开的翅膀难免挡住下一个字：告诉鹤该在哪里让开
      let goal = null;
      if (target && e > 0.5) { const x = -target.s, d = far(x, target.y, target.z), p = cam.project(x, target.y, target.z), k = smooth(8, 26, d - far(c.x, c.y, c.z)); if (k > 0 && !p.behind) goal = { x: p.x, y: p.y, r: (7.2 * 1.1 * (1 + smooth(140, 620, d) * 1.3) / (d * Math.tan(cam.fov / 2))) * H * 0.5, k: 0.62 * k * e }; }
      R.frame({
        vp: cam.vp, inv: cam.inv, pos: cam.pos, right: cam.right, up: cam.up, fov: cam.fov, mix: cam.mix, time, clock: G.time, race: G.race, heat, moon: moonDir(e),
        pal: FB.lookAt(world, -lerp(cam.x, c.x, e)), night0: done ? wipe.to : wipe.from, night1: wipe.to,
        wipe: { x: wipe.x, y: wipe.y, r: front, edge },
        rise: G.rise, cranes, goal, trail, oldTrail: old.on ? old.trail : null, rings: list.map((q) => q[1]), near: list.filter((q) => q[0] > 0 && q[0] < body0).map((q) => q[1]), labels: labels.map((q) => q[1]), blots,
        ride: fly ? { k: G.thread(), len: G.ride.k === undefined ? -1e4 : G.ride.len || 0, on: ride, show: 1 - fade * 0.4, wide: lerp(1.5, 2.1, e) } : null,
        pen, lamps: glow.map((q) => q.v), lights: lights(G), wind: { i: G.wind.i, len: G.wind.len || 0, on: G.wind.k, show: (1 - fade * 0.6) * (G.phase === 'title' ? 0.6 : 1) }, drift,
        halo: halo > 0.02 ? [[c.x - 4, c.y + 1, c.z - 9, 19, MIST, 0.95 * halo, 0.4, 0.55]] : [],
        motes: calm ? 0.3 : 1, focus: [lerp(cam.x, c.x, e), lerp(56, c.y, e), lerp(0, c.z, e)],
        hurt, rush: calm ? 0 : rush, dry: fade, splash, ink: G.ink,
      });
    };

    // ---------- 横卷缩图与飞行轨迹 ----------
    const view = () => cam.panoView();
    // 四张：昼夜各一张素墨、一张设色，缩图按写到哪里逐段揭开
    S.panorama = (w, h, night, coloured) => { const keep = cur.slice(); R.tint(coloured ? new Float32Array(N).fill(1) : null); const p = R.pano(view(), w, h, night, 1.6); R.tint(keep); return p; };
    S.record = (w, h, G) => {
      const night = G.night, v = view(), p = R.pano(v, w, h, night, 0.4), x = p.canvas.getContext('2d'), m = v.vp;
      const X = (wx) => ((wx - p.x1) / (p.x0 - p.x1)) * w, unit = w / (p.x0 - p.x1);
      const Y = (y, z) => { const cw = m[7] * y + m[11] * z + m[15]; return (0.5 - ((m[5] * y + m[9] * z + m[13]) / cw) * 0.5) * h; };
      const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`, FIVE = night ? ['#6b97cc', '#6eb599', '#edc26b', '#e6734f', '#d47a91'] : ['#174d8f', '#1a7059', '#c78c21', '#bf361f', '#9e2654'];
      const color = pen && !pen.hue ? css(night ? pen.night : pen.day) : night ? '#e6b659' : '#15181b', seal = night ? '#e0a94a' : '#b5372a';
      for (const q of world.sights) {                              // 圈过的景，朱圈与题签都留在卷上
        if (!G.found[q.i] || q.type === 'moon') continue;
        const at = FB.sightAt(world, q, G.time, null) || [-q.s, 24, q.z], k = 282 / (282 - at[2]), r = clamp(q.r * 1.2, 8 / k, 18 / k) * unit * 0.92, cx = X(at[0]), cy = clamp(Y(at[1], at[2]), r, h - r * 0.8);
        FB.brush.ring(x, cx, cy, r, h * 0.012, { color: '#b5372a', dry: 0.35, hairs: 9, seed: q.i + 31 });
        const f = h * 0.052, n = q.name.length, bx = cx + r + f * 0.35, by = clamp(cy - r, 2, h - n * f * 1.1 - 6);
        x.fillStyle = '#b5372a'; x.fillRect(bx, by, f * 1.3, n * f * 1.08 + f * 0.3); x.fillStyle = '#fff6ea'; x.font = `700 ${f}px FeibaiSong, "Noto Serif SC", serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
        [...q.name].forEach((ch, i) => x.fillText(ch, bx + f * 0.65, by + f * (0.72 + i * 1.08)));
      }
      for (const q of world.lamps) {                               // 点着的渔火
        const lit = G.lamps[q.i], px = X(q.x), py = Y(7, 0), r = h * (lit ? 0.12 : 0.02), gr = x.createRadialGradient(px, py, 0, px, py, r); if (!lit) continue;
        gr.addColorStop(0, night ? 'rgba(255,236,196,.95)' : 'rgba(196,72,40,.85)'); gr.addColorStop(0.3, night ? 'rgba(255,190,100,.55)' : 'rgba(196,72,40,.28)'); gr.addColorStop(1, 'rgba(255,170,90,0)'); x.fillStyle = gr; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
      }
      let run = [], tier = 0, part = 0;
      const flush = () => {
        if (run.length > 2) FB.brush.line(x, run, h * (0.024 + 0.009 * tier), { color: pen && pen.hue ? FIVE[part++ % 5] : color, dry: 0.5 + 0.08 * tier, hairs: 9 + tier * 3, seed: 3 + tier, alpha: 0.86, step: 5, profile: [[0, 0.3], [0.03, 1], [0.5, 0.78], [0.97, 0.9], [1, 0.2]] });
        run = [];
      };
      for (const q of path) {
        if (!q) { flush(); continue; }
        const at = [X(q[0]), Y(q[1], q[2])]; if (q[7] !== tier && run.length > 6) { run.push(at); flush(); } if (!run.length) tier = q[7]; run.push(at);
      }
      flush();
      for (const q of world.glyphs) {
        const px = X(-q.s), py = Y(q.y, q.z), r = h * 0.082, got = G.got[q.i];
        if (got) { const s = x.createRadialGradient(px, py, r * 0.4, px, py, r * 1.35), o = night ? '14,20,38' : '250,247,238'; s.addColorStop(0, `rgba(${o},.82)`); s.addColorStop(1, `rgba(${o},0)`); x.fillStyle = s; x.beginPath(); x.arc(px, py, r * 1.35, 0, 7); x.fill(); FB.brush.glyph(x, q.ch, px - r * 0.86, py - r * 0.86, r * 1.72, { color, bold: 1.35 }); }
        else FB.brush.ring(x, px, py, r * 0.9, h * 0.011, { color: night ? 'rgba(170,182,205,.55)' : 'rgba(70,74,80,.42)', dry: 0.8, hairs: 8, seed: q.i + 1 });
      }
      p.x = X; p.y = Y; p.seal = seal;
      return p;
    };
    return S;
  };
})(globalThis);

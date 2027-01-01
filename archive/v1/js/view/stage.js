// 舞台：把世界、机位、白鹤、笔迹与各种墨迹反馈合成一帧。只读规则层的状态，听它发出的事件。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, damp } = FB.math;
  const INK = 0, ACCENT = 1, MIST = 2, WASH = 3;
  const rnd = (a, b) => a + (b - a) * Math.random();

  FB.createStage = function (canvas, world, { calm = false } = {}) {
    const scenery = FB.createScenery(world), R = FB.createRenderer(canvas, world, scenery);
    if (!R) return null;
    const cam = FB.createCamera(world), crane = FB.createCrane(), trail = FB.createTrail();
    const rings = world.glyphs.map((q) => ({ q, lit: q.kind === 'moon' ? 0 : 1, out: -1, shake: 0 }));
    let parts = [], waves = [], path = [], pathWait = 0;
    let time = 0, hurt = 0, rush = 0, fade = 0, splash = 0, drip = 0, ripple = 0;
    let W = 1280, H = 800, dpr = 1;
    const wipe = { x: 0, y: 0, t: 1, from: 0, to: 0, back: false, max: 1 };
    const S = { cam, crane, renderer: R, world };

    // ---------- 墨点 ----------
    const drop = (o) => { if (parts.length < 280) parts.push({ vx: 0, vy: 0, vz: 0, size: 1, grow: 0, life: 1, age: 0, kind: INK, rot: rnd(0, 6.3), spin: 0, stretch: 0, drag: 2.4, grav: 0, alpha: 1, ...o }); };
    const wave = (x, y, z, r0, r1, life, alpha = 1) => waves.push({ x, y, z, r0, r1, life, age: 0, alpha, rot: rnd(0, 6.3) });
    function burst(x, y, z, n, o) {
      const { right: r, up: u } = cam;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + rnd(-0.25, 0.25), v = o.speed * rnd(0.35, 1), c = Math.cos(a) * v, s = Math.sin(a) * v;
        drop({ x: x + r[0] * c * o.start, y: y + r[1] * c * o.start + u[1] * s * o.start, z: z + r[2] * c * o.start,
          vx: r[0] * c + u[0] * s, vy: r[1] * c + u[1] * s, vz: r[2] * c + u[2] * s,
          size: o.size * rnd(0.3, 1) ** 1.6, life: o.life * rnd(0.6, 1), kind: o.kind ?? (Math.random() < o.accent ? ACCENT : INK), grav: o.grav || 0, drag: o.drag || 3.2, grow: o.grow || 0, alpha: o.alpha || 0.9 });
      }
    }

    // ---------- 事件 → 画面 ----------
    S.handle = (e, G) => {
      const c = G.crane, big = lerp(1.25, 0.5, cam.mix);
      if (e.type === 'glyph') {
        const q = world.glyphs[e.i], ring = rings[e.i];
        ring.out = 0;
        burst(-q.s, q.y, q.z, calm ? 12 : 30, { speed: 34 * big, start: 0.2, size: 1.7 * big, life: 0.95, accent: 0.45, grav: -16 });
        for (let i = 0; i < 4; i++) drop({ x: -q.s + rnd(-4, 4), y: q.y + rnd(-4, 4), z: q.z - 1, size: rnd(5, 9) * lerp(1, 0.5, cam.mix), grow: rnd(7, 12) * lerp(1, 0.4, cam.mix), life: rnd(0.9, 1.5), kind: WASH, alpha: 0.32 });
        wave(-q.s, q.y, q.z, 7.5, 21, 0.75);
      } else if (e.type === 'line') {
        for (let i = 0; i < 3; i++) wave(c.x, c.y, c.z, 3 + i * 3, 30 + i * 13, 1 + i * 0.22, 0.8);
        burst(c.x, c.y, c.z, calm ? 14 : 44, { speed: 52 * big, start: 0.05, size: 1.6 * big, life: 1.3, accent: 0.9, grav: -10 });
      } else if (e.type === 'bump') {
        cam.shake = 1; hurt = 1; splash = Math.random() * 10;
        burst(c.x, c.y, c.z, calm ? 10 : 24, { speed: 26 * big, start: 0.04, size: 2 * big, life: 0.9, accent: 0, grav: -26 });
        for (let i = 0; i < 7; i++) drop({ x: c.x, y: c.y, z: c.z, vx: rnd(-14, 14), vy: rnd(2, 16), vz: rnd(-8, 8), size: rnd(0.5, 0.9) * big, stretch: 1.8, spin: rnd(-3, 3), life: rnd(1.2, 2), kind: MIST, alpha: 1.6, grav: -5, drag: 1.8 });
      } else if (e.type === 'skim') {
        const px = c.x - e.nx * 6, pz = c.z - e.nz * 6;
        for (let i = 0; i < 14; i++) drop({ x: px + rnd(-2, 2), y: c.y + rnd(-3, 3), z: pz + rnd(-2, 2), vx: e.nx * rnd(6, 20) + c.vx * 0.5, vy: rnd(-4, 12), vz: e.nz * rnd(6, 20) + c.vz * 0.5, size: rnd(0.4, 1.3) * big, life: rnd(0.4, 0.8), kind: ACCENT });
      } else if (e.type === 'veil') rings[e.i].shake = 1;
      else if (e.type === 'mode') {
        wave(c.x, c.y, c.z, 3, e.mode === 'free' ? 26 : 34, 0.8);
        for (let i = 0; i < 9; i++) drop({ x: c.x + rnd(-6, 6), y: c.y + rnd(-5, 5), z: c.z + rnd(-6, 6), vx: rnd(-9, 9), vy: rnd(-5, 5), vz: rnd(-9, 9), size: rnd(3, 6), grow: 9, life: rnd(0.8, 1.3), kind: MIST, alpha: 0.8 });
      } else if (e.type === 'night') S.wipe(G.night);
      else if (e.type === 'start') { S.clear(G); wave(c.x, c.y, c.z, 3, 24, 0.9, 0.5); }
      else if (e.type === 'restart') { S.clear(G); wipe.t = 1; wipe.from = wipe.to = 0; }
      else if (e.type === 'resume') { trail.clear(); path.push(null); fade = 0; cam.snap(); }
    };

    S.clear = (G) => {
      parts = []; waves = []; path = []; hurt = rush = fade = 0; trail.clear(); cam.snap(); cam.reset(G);
      for (const r of rings) { r.out = -1; r.shake = 0; }
    };

    // 昼夜：以鹤为中心洇开。洇到一半又改主意，就原路收回
    S.wipe = (night) => {
      const to = night ? 1 : 0;
      if (wipe.t < 1) { wipe.back = !wipe.back; return; }
      const p = cam.vp ? cam.project(crane.head[0], crane.head[1], crane.head[2]) : { x: W / 2, y: H / 2, behind: true };
      wipe.x = p.behind ? W / 2 : clamp(p.x, 0, W); wipe.y = p.behind ? H / 2 : clamp(p.y, 0, H);
      wipe.from = wipe.to; wipe.to = to; wipe.t = calm ? 0.999 : 0; wipe.back = false;
    };

    const reach = () => {
      const far = Math.max(Math.hypot(wipe.x, wipe.y), Math.hypot(W - wipe.x, wipe.y), Math.hypot(wipe.x, H - wipe.y), Math.hypot(W - wipe.x, H - wipe.y));
      const edge = Math.max(70, Math.min(W, H) * 0.14), k = wipe.t;
      return { edge, r: lerp(-edge * 2.8, far + edge * 2.8, k * k * (3 - 2 * k)) };
    };
    // 洇染前沿：界面据此决定哪张签该翻面
    S.front = () => (wipe.t >= 1 ? null : { x: wipe.x, y: wipe.y, r: reach().r, from: wipe.from === 1, to: wipe.to === 1 });

    S.resize = (w, h, d) => { W = w; H = h; dpr = d; R.resize(w, h, d); };

    // ---------- 每帧 ----------
    S.update = (dt, G, insets) => {
      const c = G.crane, live = G.phase === 'fly' && !G.paused, vis = G.paused ? 0 : dt;
      time += vis;
      cam.update(vis, G, W, H, calm, insets);
      const scale = lerp(3, 1, smooth(0, 0.8, cam.mix));
      crane.update(vis, c, scale, time);
      trail.update(vis, G, crane.tail, lerp(2, 0.46, smooth(0, 0.8, cam.mix)), cam.pos);

      hurt = damp(hurt, 0, 2.6, vis); rush = damp(rush, c.boost && live ? 1 : 0, 5, vis);
      fade = damp(fade, G.phase === 'dry' ? 1 : G.phase === 'fly' ? smooth(0.24, 0, G.ink) * 0.72 : 0, G.phase === 'dry' ? 1.6 : 2.4, vis);

      if (live) {
        pathWait -= dt; if (pathWait <= 0) { pathWait = 0.1; path.push([c.x, c.y, c.z, G.mode === 'free' ? 1 : 0, c.boost ? 1 : 0]); }
        const big = lerp(1.3, 0.55, cam.mix);
        if (c.boost && !calm) for (drip += dt * 34; drip > 1; drip--) drop({ x: crane.tail[0] + rnd(-1, 1), y: crane.tail[1] + rnd(-1.6, 1.6) * big, z: crane.tail[2] + rnd(-1, 1), vx: c.vx * 0.55, vy: c.vy * 0.3 + rnd(-4, 4), vz: c.vz * 0.55, size: rnd(0.2, 0.75) * big, life: rnd(0.3, 0.7), alpha: 0.85, grav: -12 });
        // 贴着江面飞，水上起一串涟漪
        ripple -= dt;
        if (c.y < 17 && ripple <= 0 && world.heightAt(c.x, c.z, G.rise) < 1) { ripple = 0.16; drop({ x: c.x + 3, y: 0.6, z: c.z, size: rnd(2.5, 4) * big, grow: 7, stretch: 3.4, rot: 0, life: 0.9, kind: MIST, alpha: 1 }); }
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
        r.lit = damp(r.lit, want, 3.2, dt); r.shake = damp(r.shake, 0, 3, dt);
        if (r.out >= 0) r.out += dt / 0.5;
      }
    };

    S.draw = (G) => {
      const list = [], target = G.phase === 'fly' ? G.target() : null, e = cam.mix;
      for (const r of rings) {
        const q = r.q, x = -q.s;
        if (r.out >= 1 || (G.got[q.i] && r.out < 0)) continue;
        const d = Math.hypot(x - cam.pos[0], q.y - cam.pos[1], q.z - cam.pos[2]);
        const a = lerp(Math.abs(x - cam.pos[0]) < 420 ? 1 : 0, smooth(980, 620, d), e);
        if (a < 0.01) continue;
        const next = target === q ? 0.045 * Math.sin(time * 4.2) + 0.03 : 0;
        const base = (q.kind === 'deep' ? lerp(8.8, 7.2, e) : 7.2) * (1 + next) * lerp(1, 1 + smooth(140, 620, d) * 1.3, e);
        const out = r.out >= 0 ? r.out : 0, sx = Math.sin(time * 46) * r.shake * 1.1;
        list.push([d, [x + cam.right[0] * sx, q.y + Math.sin(time * 1.1 + q.i) * 0.35, q.z + cam.right[2] * sx, base * (1 + out * 0.5), r.out >= 0 ? -1 : q.i, r.lit, q.i * 1.7 + time * 0.10, a * (1 - out) ** 1.5, r.out >= 0 ? 0 : q.kind === 'moon' ? 1 : q.kind === 'sun' ? 2 : 0, 0, 0, 0]]);
      }
      for (const w of waves) { const t = w.age / w.life, k = 1 - (1 - t) ** 3; list.push([0, [w.x, w.y, w.z, lerp(w.r0, w.r1, k), -1, 1, w.rot + t * 0.8, (1 - t) ** 1.4 * w.alpha, 0, 0, 0, 0]]); }
      list.sort((a, b) => b[0] - a[0]);
      const blots = parts.map((p) => { const t = p.age / p.life; return [p.x, p.y, p.z, p.size * (p.grow ? 1 : 1 - 0.45 * t), p.kind, p.alpha * (1 - smooth(0.45, 1, t)), p.rot, p.stretch, 0, 0, 0, 0]; });
      const c = G.crane, { edge, r: front } = reach(), done = wipe.t >= 1;
      const halo = 1 - smooth(0, 0.6, e);
      R.frame({
        vp: cam.vp, inv: cam.inv, pos: cam.pos, right: cam.right, up: cam.up, fov: cam.fov, mix: cam.mix, time,
        pal: FB.dayPalette(-lerp(cam.x, c.x, e)), night0: done ? wipe.to : wipe.from, night1: wipe.to,
        wipe: { x: wipe.x, y: wipe.y, r: front, edge },
        rise: G.rise, crane, trail, rings: list.map((q) => q[1]), blots,
        halo: halo > 0.02 ? [[c.x - 4, c.y + 1, c.z - 9, 19, MIST, 0.95 * halo, 0.4, 0.55, 0, 0, 0, 0]] : [],
        hurt, rush: calm ? 0 : rush, dry: fade, splash, ink: G.ink,
      });
    };

    // ---------- 横卷缩图与飞行轨迹 ----------
    const view = () => cam.panoView();
    S.panorama = (w, h, night) => R.pano(view(), w, h, night, 1.6);
    S.record = (w, h, night, got) => {
      const v = view(), p = R.pano(v, w, h, night, 0.4), x = p.canvas.getContext('2d'), m = v.vp;
      const X = (wx) => ((wx - p.x1) / (p.x0 - p.x1)) * w;
      const Y = (y, z) => { const cw = m[7] * y + m[11] * z + m[15]; return (0.5 - ((m[5] * y + m[9] * z + m[13]) / cw) * 0.5) * h; };
      p.x = X; p.y = Y;
      const color = night ? '#e6b659' : '#15181b';
      for (const q of world.glyphs) {
        const px = X(-q.s), py = Y(q.y, q.z), r = h * 0.078;
        if (got[q.i]) { x.fillStyle = night ? 'rgba(14,20,38,.62)' : 'rgba(250,247,238,.72)'; x.beginPath(); x.arc(px, py, r * 1.05, 0, 7); x.fill(); }
        FB.brush.ring(x, px, py, r, h * 0.013, { color: got[q.i] ? (night ? '#e0a94a' : '#b5372a') : night ? 'rgba(170,182,205,.55)' : 'rgba(70,74,80,.42)', dry: got[q.i] ? 0.2 : 0.8, hairs: 8, seed: q.i + 1 });
        if (got[q.i]) FB.brush.glyph(x, q.ch, px - r * 0.68, py - r * 0.68, r * 1.36, { color, bold: 1.35 });
      }
      let run = [];
      const flush = () => {
        if (run.length > 2) FB.brush.line(x, run, h * 0.034, { color, dry: 0.62, hairs: 11, seed: 3, alpha: 0.9, step: 5, profile: [[0, 0.2], [0.02, 1], [0.5, 0.72], [0.96, 0.9], [1, 0.1]] });
        run = [];
      };
      for (const q of path) { if (!q) flush(); else run.push([X(q[0]), Y(q[1], q[2])]); }
      flush();
      return p;
    };
    return S;
  };
})(globalThis);

// 规则与飞行。不碰画面和声音：每帧 step()，发生的事放进事件队列，由界面取走。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, damp, wrapPi, segDist } = FB.math;

  const START = { x: 34, y: 58 };
  const SPEED = { cruise: 28, fast: 41, back: 24, boost: 60, climb: 40, free: 35, freeBoost: 62 };
  const TURN = 1.35, PITCH = 0.6;
  const INK = { drain: 1 / 82, boost: 1 / 40, glyph: 0.15, bump: 0.13, skim: 0.035 };
  const PICK = 9.5;            // 取字半径，比画出来的圈略宽
  const BODY = 1.7;            // 鹤身碰撞半径
  const STEP = 1 / 60;

  FB.gradeOf = (count, bumps) =>
    count === 28 ? (bumps === 0 ? '逸品' : '神品') : count >= 21 ? '妙品' : count >= 12 ? '能品' : '习作';

  FB.createGame = function (world, opts = {}) {
    const glyphs = world.glyphs, L = world.L, B = FB.BOUNDS, BAND = FB.BAND;
    let events = [], stun = 0, skimFor = 0, skimWait = 0, outside = false, veiled = -1, lowInk = false;
    const G = {
      phase: 'title', paused: false, mode: 'scroll', night: false, aligning: false,
      rise: 0,                 // 南岸高山的隆起程度，规则与画面共用
      ink: 1, time: 0, bumps: 0, grace: 0, section: 0,
      got: new Array(28).fill(false), glyphs, result: null, best: opts.best || null,
      crane: { x: START.x, y: START.y, z: 0, vx: -SPEED.cruise, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, speed: SPEED.cruise, boost: false },
    };
    const c = G.crane;
    const emit = (type, data) => events.push({ type, ...data });
    G.takeEvents = () => { const e = events; events = []; return e; };
    G.count = () => G.got.reduce((n, v) => n + (v ? 1 : 0), 0);
    G.s = () => -c.x;

    const place = (x, y) => {
      Object.assign(c, { x, y, z: 0, vx: -SPEED.cruise, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, speed: SPEED.cruise, boost: false });
      G.mode = 'scroll'; G.aligning = false; G.rise = 0;
      stun = skimFor = skimWait = 0; outside = false; veiled = -1; lowInk = false;
    };

    G.reset = () => {
      place(START.x, START.y);
      Object.assign(G, { ink: 1, time: 0, bumps: 0, grace: 0, section: 0, night: false, paused: false, result: null });
      G.got.fill(false);
    };
    G.start = () => { const night = G.night; G.reset(); G.night = night; G.phase = 'fly'; emit('start'); };
    G.restart = () => { G.reset(); G.phase = 'fly'; emit('restart'); };
    G.resume = () => {
      if (G.phase !== 'dry') return;
      place(G.section === 0 ? START.x : -(world.sections[G.section].from + 12), 66);
      G.ink = 1; G.grace = 1.5; G.phase = 'fly';
      emit('resume', { section: G.section });
    };
    G.pause = (v) => { if (G.phase === 'fly' && G.paused !== v) { G.paused = v; emit('pause', { on: v }); } };

    G.toggleMode = (auto) => {
      if (G.phase !== 'fly' || G.paused) return;
      if (G.mode === 'scroll') {
        G.mode = 'free'; G.aligning = false;
        c.yaw = c.vx > 4 ? Math.PI : 0;
        c.speed = Math.max(SPEED.cruise, Math.hypot(c.vx, c.vy));
        c.turn = 0;
      } else {
        G.mode = 'scroll'; G.aligning = Math.abs(c.z) > 0.5;
        c.vx = -Math.cos(c.yaw) * c.speed; c.vy = Math.sin(c.pitch) * c.speed; c.vz = 0;
      }
      emit('mode', { mode: G.mode, auto: !!auto });
    };
    G.toggleNight = () => {
      if ((G.phase !== 'fly' && G.phase !== 'title') || G.paused) return;
      G.night = !G.night;
      emit('night', { on: G.night });
    };

    // 这个字此刻的光线对不对
    const lit = (q) => (q.kind === 'moon' ? G.night : q.kind === 'sun' ? !G.night : true);
    G.lit = lit;
    G.target = () => {
      let back = null;
      for (const q of glyphs) {
        if (G.got[q.i]) continue;
        if (q.s >= G.s() - 14) return q;
        back = q;
      }
      return back;
    };
    G.hint = () => {
      if (G.phase !== 'fly') return null;
      const q = G.target(), d = q ? q.s - G.s() : 1e9;
      if (q && d < 185 && d > -60) {
        if (!lit(q)) return { id: q.kind === 'moon' ? 'night' : 'day', glyph: q };
        if (q.kind === 'deep' && G.mode === 'scroll') return { id: 'enter', glyph: q };
      }
      if (G.ink < 0.24) return { id: 'ink' };
      if (G.count() === 0 && G.s() < 250) return { id: 'steer' };
      if (G.mode === 'free' && q && q.kind !== 'deep' && Math.abs(c.z) > 60) return { id: 'leave' };
      return null;
    };

    // ---------- 飞行 ----------
    function flyScroll(dt, inp) {
      const ix = stun > 0 ? 0 : inp.x, iy = stun > 0 ? 0 : inp.y, boost = inp.boost && stun <= 0;
      let vx = -SPEED.cruise;
      if (ix < 0) vx = lerp(vx, -SPEED.fast, -ix);
      else if (ix > 0) vx = lerp(vx, SPEED.back, Math.min(1, ix * 1.25));
      if (boost) vx = ix > 0.2 ? SPEED.back * 1.6 : -SPEED.boost;
      if (stun <= 0) c.vx = damp(c.vx, vx, 3.4, dt);
      let vy = iy * SPEED.climb;
      if (vy > 0) vy *= clamp((BAND.max - c.y) / 9, 0, 1);
      if (vy < 0) vy *= clamp((c.y - BAND.min) / 9, 0, 1);
      if (stun <= 0) c.vy = damp(c.vy, vy, 6, dt);

      if (G.aligning) {
        c.vz = clamp(-c.z * 1.9, -110, 110);
        // 回到画卷途中若有山，先拔高越过
        if (world.hit(c.x + c.vx * 0.25, c.y, c.z + c.vz * 0.25, 4, G.rise)) c.vy = Math.max(c.vy, 60);
        c.z += c.vz * dt;
        if (Math.abs(c.z) < 0.5) { c.z = 0; c.vz = 0; G.aligning = false; G.grace = Math.max(G.grace, 0.8); }
      } else { c.z = 0; c.vz = 0; }

      c.x += c.vx * dt; c.y = clamp(c.y + c.vy * dt, BAND.min, G.aligning ? B.y1 : Math.max(BAND.max, c.y - 40 * dt));
      if (c.x > 40) { c.x = 40; c.vx = Math.min(c.vx, 0); }
      c.yaw = damp(c.yaw, c.vx > 3 ? Math.PI : 0, 6, dt);
      c.pitch = damp(c.pitch, Math.atan2(c.vy, Math.max(10, Math.abs(c.vx))), 10, dt);
      c.turn = damp(c.turn, 0, 5, dt);
      c.roll = damp(c.roll, clamp(-c.vz / 90, -0.6, 0.6), 4, dt);
      c.speed = Math.hypot(c.vx, c.vy);
      c.boost = boost;
    }

    function flyFree(dt, inp) {
      const ix = stun > 0 ? 0 : inp.x, iy = stun > 0 ? 0 : inp.y;
      let turn = ix * TURN;
      // 画边：越出越多，牵引越强
      const over = Math.max(B.z0 - c.z, c.z - B.z1, B.x0 - c.x, c.x - B.x1, 0);
      if (over > 0) {
        const want = Math.atan2(c.z, c.x - clamp(c.x - 40, B.x0 + 120, B.x1 - 120));
        const err = wrapPi(want - c.yaw);
        turn = lerp(turn, clamp(err * 2, -1.7, 1.7), clamp(over / 14, 0.35, 1));
        if (!outside) { outside = true; emit('edge'); }
      } else outside = false;
      c.turn = damp(c.turn, turn, 5, dt);
      c.yaw = wrapPi(c.yaw + c.turn * dt);

      let pitch = iy * PITCH;
      if (pitch > 0) pitch *= clamp((B.y1 - c.y) / 14, 0, 1);
      if (pitch < 0) pitch *= clamp((c.y - B.y0) / 12, 0, 1);
      if (c.y > B.y1) pitch = -0.2;
      c.pitch = damp(c.pitch, pitch, 3.8, dt);
      c.speed = damp(c.speed, inp.boost && stun <= 0 ? SPEED.freeBoost : SPEED.free, 2.4, dt);
      const h = Math.cos(c.pitch) * c.speed;
      c.vx = -Math.cos(c.yaw) * h; c.vz = -Math.sin(c.yaw) * h; c.vy = Math.sin(c.pitch) * c.speed;
      c.x += c.vx * dt; c.y = Math.max(B.y0 - 1, c.y + c.vy * dt); c.z += c.vz * dt;
      c.roll = damp(c.roll, c.turn * 0.62, 5, dt);
      c.boost = inp.boost && stun <= 0;
    }

    // 接近字圈时轻轻带一把，手感更顺
    function magnet(dt) {
      for (const q of glyphs) {
        if (G.got[q.i] || !lit(q)) continue;
        const dx = -q.s - c.x, dy = q.y - c.y, dz = q.z - c.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > 44 || d < 1) continue;
        if (G.mode === 'scroll' && Math.abs(dz) > 1) continue;
        const v = Math.hypot(c.vx, c.vy, c.vz) || 1;
        const along = (dx * c.vx + dy * c.vy + dz * c.vz) / v;
        if (along < d * 0.8) continue;
        const k = 1.5 * dt * (1 - d / 44);
        c.y += (dy - (c.vy / v) * along) * k;
        if (G.mode === 'free') { c.x += (dx - (c.vx / v) * along) * k; c.z += (dz - (c.vz / v) * along) * k; }
      }
    }

    function collide(dt) {
      if (G.aligning) return;
      const q = world.hit(c.x, c.y, c.z, BODY, G.rise);
      if (!q) { skim(dt); return; }
      const top = q.h > 0.86;
      if (G.grace <= 0) {
        G.bumps++; G.ink = Math.max(0, G.ink - INK.bump); G.grace = 1.3; stun = 0.3; skimFor = 0;
        emit('bump', { x: c.x, y: c.y, z: c.z, nx: q.nx, nz: q.nz });
        if (G.mode === 'scroll') { c.vx = (q.nx >= 0 ? 1 : -1) * 20; c.vy = 46; }
        else {
          const dx = -Math.cos(c.yaw), dz = -Math.sin(c.yaw), dn = dx * q.nx + dz * q.nz;
          if (dn < 0) c.yaw = Math.atan2(-(dz - 1.7 * dn * q.nz), -(dx - 1.7 * dn * q.nx));
          c.pitch = 0.5; c.speed = 27; c.turn = 0;
        }
      }
      // 推出山体
      if (top) { c.y = q.H + BODY + 0.05; c.vy = Math.max(c.vy, 24); }
      else if (G.mode === 'scroll') { if (Math.abs(q.nx) > 0.35) c.x += (q.nx * q.depth); else c.y += 60 * dt; c.vy = Math.max(c.vy, 30); }
      else { c.x += q.nx * q.depth; c.z += q.nz * q.depth; }
    }

    // 贴壁掠过：离山够近又没撞上，持续片刻即得少量墨
    function skim(dt) {
      skimWait = Math.max(0, skimWait - dt);
      const q = skimWait > 0 || G.grace > 0 ? null : world.hit(c.x, c.y, c.z, 7.5, G.rise);
      skimFor = q ? skimFor + dt : Math.max(0, skimFor - dt * 2);
      if (skimFor > 0.22) {
        skimFor = 0; skimWait = 2.2;
        G.ink = Math.min(1, G.ink + INK.skim);
        emit('skim', { x: c.x, y: c.y, z: c.z, nx: q.nx, nz: q.nz });
      }
    }

    function collect(px, py, pz) {
      let inVeil = -1;
      for (const q of glyphs) {
        if (G.got[q.i] || segDist(px, py, pz, c.x, c.y, c.z, -q.s, q.y, q.z) > PICK) continue;
        if (!lit(q)) { inVeil = q.i; if (veiled !== q.i) emit('veil', { i: q.i, kind: q.kind }); continue; }
        G.got[q.i] = true;
        G.ink = Math.min(1, G.ink + INK.glyph);
        emit('glyph', { i: q.i, ch: q.ch, n: G.count() });
        const a = q.line * 7;
        if (G.got.slice(a, a + 7).every(Boolean)) { G.ink = 1; emit('line', { line: q.line }); }
        if (G.count() === 28) emit('all');
      }
      veiled = inVeil;
    }

    function finish() {
      const count = G.count(), better = !G.best || count > G.best.count || (count === G.best.count && G.time < G.best.time);
      G.phase = 'done';
      if (better) G.best = { count, time: G.time, grade: FB.gradeOf(count, G.bumps) };
      G.result = {
        count, time: G.time, bumps: G.bumps, grade: FB.gradeOf(count, G.bumps), isBest: better,
        missing: glyphs.filter((q) => !G.got[q.i]).map((q) => q.i),
      };
      emit('done', G.result);
    }

    function sub(dt, inp) {
      const px = c.x, py = c.y, pz = c.z;
      stun = Math.max(0, stun - dt); G.grace = Math.max(0, G.grace - dt);
      if (G.mode === 'scroll') flyScroll(dt, inp); else flyFree(dt, inp);
      magnet(dt);
      collide(dt);
      G.rise = G.mode === 'free' ? Math.min(1, G.rise + dt / 1.5) : Math.max(0, G.rise - dt / 0.9);
      collect(px, py, pz);
      G.time += dt;
      G.ink = Math.max(0, G.ink - (c.boost ? INK.boost : INK.drain) * dt);
      if (G.ink < 0.24 && !lowInk) { lowInk = true; emit('low'); } else if (G.ink > 0.34) lowInk = false;
      const sec = clamp(Math.floor(G.s() / 900), 0, 3);
      if (sec !== G.section) { const fwd = sec > G.section; G.section = sec; emit('section', { section: sec, fwd }); }
      if (G.s() > L - 6 && G.mode === 'free') G.toggleMode(true);     // 到了尾纸，自动展卷收束
      if (G.s() > L + 34) finish();
      else if (G.ink <= 0) { G.phase = 'dry'; emit('dry'); }
    }

    G.step = (dt, inp) => {
      if (G.phase !== 'fly' || G.paused) return;
      const n = Math.max(1, Math.ceil(Math.min(dt, 0.25) / STEP - 1e-6));
      for (let i = 0; i < n && G.phase === 'fly'; i++) sub(Math.min(dt, 0.25) / n, inp);
    };
    return G;
  };
})(globalThis);

// 规则与飞行。不碰画面和声音：每帧 step()，发生的事放进事件队列，由界面取走。
// 一笔书：笔不能停。俯冲、循丝、贴壁、取字都长笔势；笔势由楷而行、而草、而狂，越写越快。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, damp, smooth, wrapPi, segDist } = FB.math;

  const START = { x: 34, y: 58 };
  const CRUISE = [30, 35, 41, 48], FREE = [35, 40, 46, 53];       // 各书体的平飞速度
  const DIVE = 27, CLIMB = 18, FLAP = 10;                         // 俯冲给得多，爬升收得少，另有扑翅补力
  const VMIN = 20, VMAX = 88, PUSH = 34;                          // PUSH: 疾飞在平飞之上再加多少
  const TURN = 1.5, TIGHT = 2.6, REACH = 75, PICK = 9.5, TRUE = 3.4, BODY = 1.7, NEAR = 7.5, STEP = 1 / 60;
  const INK = { drain: 1 / 95, boost: 1 / 9.5, glyph: 0.16, bump: 0.14, skim: 0.045, ride: 0.024, loop: 0.02, sight: 0.12, lamp: 0.05, echo: 0.06 };
  const GAIN = [0.9, 0.66, 0.5, 0.42];                              // 书体越高，越难再进
  const WIND = 15, LAMP = 12.5, EARLY = 0.3, LATE = 0.28, SURGE = 1.3;   // 顺风加速；点灯的距离；应钟的早晚余地与所得的疾飞(秒)
  const MOON = [-0.168, 0.098, -1];                               // 展卷时月亮的方向，与画面一致

  FB.TIERS = ['楷', '行', '草', '狂'];
  FB.LAMP_GOAL = 12;                                                 // 点亮这么多盏，满江便浮起河灯
  FB.gradeOf = (count, bumps, total = 28) =>
    count === total ? (bumps === 0 ? '逸品' : '神品') : count >= total * 0.75 ? '妙品' : count >= total * 0.42 ? '能品' : '习作';

  FB.createGame = function (world, opts = {}) {
    const glyphs = world.glyphs, total = glyphs.length, L = world.L, B = world.bounds, BAND = FB.BAND, race0 = world.scroll.race, span = L / world.sections.length;
    let events = [], stun = 0, outside = false, veiled = -1, lowInk = false, idle = 0, loopWait = 0;
    let windLen = 0, windN = 0, calmFor = 9, held = false, pressAt = -9, surge = 0, unlit = -1;
    let skimT = 0, skimTick = 0, skimN = 0, rideLen = 0, rideN = 0, near = [], missed = [], stats = {};
    const G = {
      world, phase: 'title', paused: false, mode: 'scroll', night: false, aligning: false,
      rise: 0,                 // 南岸高山的隆起程度，规则与画面共用
      ink: 1, time: 0, bumps: 0, grace: 0, section: 0,
      flow: 0, tier: 0, topTier: 0, chain: 0, chainMax: 0, score: 0, perfect: 0,
      got: new Array(total).fill(false), found: new Array(world.sights.length).fill(false), lamps: new Array(world.lamps.length).fill(false), glyphs, result: null, best: opts.best || null,
      ride: { on: false, d: 99 }, skim: { on: false, kind: '' }, wind: { on: false, i: -1, k: 0 }, toll: { n: 0, hits: 0, next: 0, waves: [] }, loop: null, aim: -1, race: null, learned: opts.learned || {},
      crane: { x: START.x, y: START.y, z: 0, vx: -CRUISE[0], vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, climb: 0, dir: 1, speed: CRUISE[0], boost: false },
      focus: { x: START.x, y: START.y, z: 0 },                    // 镜头跟随的点：画圈时是圈外那条平直的路
      eye: null,                                                  // 由舞台写入；没有舞台时按机位估算
    };
    const c = G.crane;
    const emit = (type, data) => events.push({ type, ...data });
    G.takeEvents = () => { const e = events; events = []; return e; };
    G.count = () => G.got.reduce((n, v) => n + (v ? 1 : 0), 0);
    G.s = () => -c.x;

    const place = (x, y) => {
      Object.assign(c, { x, y, z: 0, vx: -CRUISE[0], vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, turn: 0, climb: 0, dir: 1, speed: CRUISE[0], boost: false });
      Object.assign(G.focus, { x, y, z: 0 });
      G.mode = 'scroll'; G.aligning = false; G.rise = 0; G.loop = null; G.aim = -1; G.eye = null;
      G.flow = G.tier = G.chain = 0; G.ride = { on: false, d: 99 }; G.skim = { on: false, kind: '' }; G.wind = { on: false, i: -1, k: 0 }; G.toll.waves = []; G.toll.next = 0;
      windLen = windN = surge = 0; calmFor = 9; held = false; pressAt = -9; unlit = -1;
      stun = skimT = skimTick = skimN = rideLen = rideN = idle = loopWait = 0; outside = false; veiled = -1; lowInk = false;
      near = new Array(total).fill(99);
      const s = -x; if (race0 && (!G.race || (G.race.state !== 'won' && s <= race0.from + 20))) G.race = { state: 'wait', s: race0.from + race0.lead };
    };

    G.reset = () => {
      G.race = null; place(START.x, START.y);
      Object.assign(G, { ink: 1, time: 0, bumps: 0, grace: 0, section: 0, night: !!world.scroll.night, paused: false, result: null, topTier: 0, chainMax: 0, score: 0, perfect: 0 });
      G.got.fill(false); G.found.fill(false); G.lamps.fill(false); G.toll = { n: 0, hits: 0, next: 0, waves: [] }; missed = new Array(total).fill(false); stats = { ride: 0, wind: 0, tolls: 0, water: 0, skim: 0, skimN: 0, loops: 0, nightTime: 0, freeTime: 0, topSpeed: 0, tierTime: [0, 0, 0, 0] };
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
      if (G.phase !== 'fly' || G.paused || G.loop) return;
      if (G.mode === 'scroll') {
        G.mode = 'free'; G.aligning = false; G.learned.mode = 1;
        c.yaw = c.dir < -0.2 ? Math.PI : 0; c.pitch = clamp(c.climb * 0.6, -0.5, 0.5); c.turn = 0;
      } else {
        G.mode = 'scroll'; G.aligning = Math.abs(c.z) > 0.5;
        c.dir = Math.cos(c.yaw) > -0.3 ? 1 : -1; c.climb = clamp(c.pitch, -0.8, 0.8); c.vz = 0;
      }
      G.eye = null;
      emit('mode', { mode: G.mode, auto: !!auto });
    };
    G.toggleNight = () => {
      if ((G.phase !== 'fly' && G.phase !== 'title') || G.paused) return;
      G.night = !G.night; if (G.phase === 'fly') G.learned.night = 1;
      emit('night', { on: G.night });
    };

    // ---------- 笔势与得分 ----------
    G.addFlow = (v) => {
      const was = G.tier;
      if (v > 0) { v *= GAIN[G.tier]; idle = 0; }
      G.flow = clamp(G.flow + v, 0, 3.999); G.tier = Math.floor(G.flow); G.topTier = Math.max(G.topTier, G.tier);
      if (G.tier !== was) emit('tier', { tier: G.tier, up: G.tier > was });
    };
    const award = (n) => { const p = Math.round(n * (G.tier + 1)); G.score += p; return p; };
    const lampsLit = () => G.lamps.reduce((n, v) => n + (v ? 1 : 0), 0);
    const drink = (n) => { G.ink = Math.min(1, G.ink + n); };

    // 这个字此刻的光线对不对
    const lit = (q) => (q.kind === 'moon' ? G.night : q.kind === 'sun' ? !G.night : true);
    G.lit = lit;
    // 展卷时过了就换下一字。入画后鹤横着往山里飞，里程过了未必真过了，近处的深字多认一会儿
    const ahead = (q) => q.s >= G.s() - (G.mode === 'free' && q.kind === 'deep' ? 90 : 14);
    G.target = () => {
      let back = null;
      for (const q of glyphs) {
        if (G.got[q.i]) continue;
        if (ahead(q)) return q;
        back = q;
      }
      return back;
    };
    // 眼下该循的那缕丝：通向下一字；字已写完则通向卷尾
    G.thread = () => { const q = G.target(); return q && ahead(q) ? q.i : total; };
    G.hint = () => {
      if (G.phase !== 'fly' || G.loop) return null;
      const q = G.target(), d = q ? q.s - G.s() : 1e9, L0 = G.learned;
      if (q && d < 185 && d > -60) {
        if (!lit(q)) return { id: q.kind === 'moon' ? 'night' : 'day', glyph: q };
        if (q.kind === 'deep' && G.mode === 'scroll') return { id: 'enter', glyph: q };
      }
      if (G.ink < 0.24) return { id: 'ink' };
      if (G.count() === 0 && G.s() < 190) return { id: 'steer' };
      if (!L0.bell && G.toll.waves.length) return { id: 'bell' };
      const lamp = !L0.lamp && G.mode === 'scroll' && world.lamps.find((v) => !G.lamps[v.i] && v.s - G.s() > 0 && v.s - G.s() < 130);
      if (lamp) return { id: G.night ? 'lamp' : 'dusk' };
      if (!L0.wind && G.mode === 'scroll' && !G.wind.on && world.winds.some((t) => { const d = -t.pts[0] - G.s(), e = -t.pts[(t.n - 1) * 3] - G.s(); return d < 110 && e > 90; })) return { id: 'wind' };
      if (G.aim >= 0 && !L0.circle) return { id: 'circle', sight: world.sights[G.aim] };
      if (G.mode === 'scroll' && !L0.dive && c.y > 62 && G.s() > 200) return { id: 'dive' };
      if (!L0.boost && G.ink > 0.8 && G.s() > 600) return { id: 'boost' };
      if (G.mode === 'free' && q && q.kind !== 'deep' && Math.abs(c.z) > 60) return { id: 'leave' };
      return null;
    };

    // ---------- 飞行 ----------
    // 速度的来去：俯冲给、爬升收；高于平飞时慢慢滑回去，低于平飞时很快补上来
    function pace(dt, slope, cruise, boost, flap) {
      const s = Math.sin(slope);
      let a = s < 0 ? -DIVE * s : -CLIMB * s + FLAP * flap;
      a -= (c.speed > cruise ? 0.42 : 1.1) * (c.speed - cruise);
      if (boost) a += Math.max(0, cruise + PUSH - c.speed) * 2.2;
      c.speed = clamp(c.speed + a * dt, VMIN, VMAX);
      stats.topSpeed = Math.max(stats.topSpeed, c.speed); if (slope < -0.5 && c.speed > cruise + 9) G.learned.dive = 1;
    }

    function flyScroll(dt, inp) {
      if (stun > 0) { c.vy -= 60 * dt; c.x += c.vx * dt; c.y = clamp(c.y + c.vy * dt, BAND.min, BAND.max); c.pitch = damp(c.pitch, 0.5, 6, dt); c.boost = false; if (stun - dt <= 0) { c.speed = 26; c.climb = 0.3; c.dir = 1; } return; }
      const ix = inp.x, iy = inp.y, boost = !!inp.boost;
      c.dir = damp(c.dir, ix > 0.2 ? -1 : 1, 3.4, dt);
      let want = iy > 0 ? iy * 1.02 : iy * 1.08;
      if (want > 0) want *= clamp((BAND.max - c.y) / 13, 0, 1); else want *= clamp((c.y - BAND.min) / 10, 0, 1);
      c.climb = damp(c.climb, want, 7.5, dt);
      pace(dt, c.climb, CRUISE[G.tier] + (ix < 0 ? 5 : 0) + WIND * G.wind.k, boost, Math.max(0, iy));
      c.vx = -c.dir * c.speed * (0.42 + 0.58 * Math.cos(c.climb));
      c.vy = 1.4 * c.speed * Math.sin(c.climb);

      if (G.aligning) {
        c.vz = clamp(-c.z * 1.9, -110, 110);
        // 回到画卷途中若有山，先拔高越过
        if (world.hit(c.x + c.vx * 0.25, c.y, c.z + c.vz * 0.25, 4, G.rise)) c.vy = Math.max(c.vy, 60);
        c.z += c.vz * dt;
        if (Math.abs(c.z) < 0.5) { c.z = 0; c.vz = 0; G.aligning = false; G.grace = Math.max(G.grace, 0.8); }
      } else { c.z = 0; c.vz = 0; }

      c.x += c.vx * dt; c.y = clamp(c.y + c.vy * dt, BAND.min, G.aligning ? B.y1 : Math.max(BAND.max, c.y - 40 * dt));
      if (c.x > 40) { c.x = 40; c.vx = Math.min(c.vx, 0); }
      c.yaw = damp(c.yaw, c.vx > 3 ? Math.PI : 0, 7, dt);
      c.pitch = damp(c.pitch, Math.atan2(c.vy, Math.max(10, Math.abs(c.vx))), 14, dt);
      c.turn = damp(c.turn, 0, 5, dt);
      c.roll = damp(c.roll, clamp(-c.vz / 90, -0.6, 0.6), 4, dt);
      c.boost = boost;
    }

    function flyFree(dt, inp) {
      const ix = stun > 0 ? 0 : inp.x, iy = stun > 0 ? 0 : inp.y, boost = !!inp.boost && stun <= 0;
      let turn = ix * TURN * clamp(Math.sqrt(38 / c.speed), 0.72, 1.12);        // 越快弯越大
      // 正朝着下一字压弯时，弯自己收到刚好够得着它；急得收不动，就像真鸟那样张翅减速。否则字落在转弯半径里，会绕着它一圈圈打转
      const goal = Math.abs(ix) > 0.12 ? G.target() : null;
      if (goal && lit(goal)) {
        const dx = -goal.s - c.x, dz = goal.z - c.z, d = Math.hypot(dx, dz), off = wrapPi(Math.atan2(-dz, -dx) - c.yaw), a = Math.abs(off);
        if (d < REACH && off * ix > 0) {
          const need = (2 * c.speed * Math.sin(Math.min(a, Math.PI / 2))) / Math.max(d, 6), k = smooth(REACH, REACH * 0.7, d) * Math.min(1, Math.abs(ix) * 1.4), base = Math.abs(turn);
          turn = Math.sign(ix) * lerp(base, clamp(need * 1.1, base * 0.35, TIGHT), k);
          if (!boost && need > TIGHT) c.speed = Math.max(27, c.speed - 34 * k * Math.min(1, need / TIGHT - 1) * dt);
        }
      }
      // 画边：越出越多，牵引越强
      const over = Math.max(B.z0 - c.z, c.z - B.z1, B.x0 - c.x, c.x - B.x1, 0);
      if (over > 0) {
        const want = Math.atan2(c.z, c.x - clamp(c.x - 40, B.x0 + 120, B.x1 - 120));
        const err = wrapPi(want - c.yaw);
        turn = lerp(turn, clamp(err * 2, -1.7, 1.7), clamp(over / 14, 0.35, 1));
        if (!outside) { outside = true; emit('edge'); }
      } else outside = false;
      c.turn = damp(c.turn, turn, 5.5, dt);
      c.yaw = wrapPi(c.yaw + c.turn * dt);

      let pitch = iy > 0 ? iy * 0.66 : iy * 0.78;
      if (pitch > 0) pitch *= clamp((B.y1 - c.y) / 14, 0, 1);
      if (pitch < 0) pitch *= clamp((c.y - B.y0) / 13, 0, 1);
      if (c.y > B.y1) pitch = -0.2;
      c.pitch = damp(c.pitch, pitch, 4.6, dt); c.climb = c.pitch;
      pace(dt, c.pitch, FREE[G.tier] + WIND * G.wind.k, boost, Math.max(0, iy));
      const h = Math.cos(c.pitch) * c.speed;
      c.vx = -Math.cos(c.yaw) * h; c.vz = -Math.sin(c.yaw) * h; c.vy = Math.sin(c.pitch) * c.speed;
      c.x += c.vx * dt; c.y = Math.max(B.y0 - 1, c.y + c.vy * dt); c.z += c.vz * dt;
      c.roll = damp(c.roll, c.turn * 0.72, 6, dt);
      c.boost = boost;
    }

    // 接近字圈时轻轻带一把
    function magnet(dt) {
      for (const q of glyphs) {
        if (G.got[q.i] || !lit(q)) continue;
        const dx = -q.s - c.x, dy = q.y - c.y, dz = q.z - c.z;
        const d = Math.hypot(dx, dy, dz);
        if (d > 40 || d < 1) continue;
        if (G.mode === 'scroll' && Math.abs(dz) > 1) continue;
        const v = Math.hypot(c.vx, c.vy, c.vz) || 1;
        const along = (dx * c.vx + dy * c.vy + dz * c.vz) / v;
        if (along < d * 0.8) continue;
        const k = 1.25 * dt * (1 - d / 40);
        c.y += (dy - (c.vy / v) * along) * k;
        if (G.mode === 'free') { c.x += (dx - (c.vx / v) * along) * k; c.z += (dz - (c.vz / v) * along) * k; }
      }
    }

    // 循丝：离得近、方向对就算。松着手时丝会轻轻牵着鹤
    function rideOn(dt, inp) {
      let on = false;
      if (!G.aligning && stun <= 0) {
        const t = world.threads[G.thread()], n = FB.threadNear(t, c.x, c.y, c.z), v = Math.hypot(c.vx, c.vy, c.vz) || 1;
        const along = (c.vx * n.dir[0] + c.vy * n.dir[1] + c.vz * n.dir[2]) / v;
        G.ride.d = n.d; G.ride.len = n.len; G.ride.k = t.to;
        on = n.d < (G.mode === 'free' ? 9.5 : 7) && along > 0.5;
        if (on) {
          const slack = 1 - clamp((Math.abs(inp.x) * (G.mode === 'free' ? 1 : 0) + Math.abs(inp.y)) * 2.2, 0, 1);
          if (slack > 0) {
            const k = 1.7 * dt * slack; c.y += (n.at[1] - c.y) * k;
            if (G.mode === 'free') {
              c.x += (n.at[0] - c.x) * k * 0.6; c.z += (n.at[2] - c.z) * k * 0.6;
              c.yaw = wrapPi(c.yaw + wrapPi(Math.atan2(-n.dir[2], -n.dir[0]) - c.yaw) * 1.8 * dt * slack);
              c.pitch += (Math.asin(clamp(n.dir[1], -0.7, 0.7)) - c.pitch) * 1.6 * dt * slack;
            }
          }
          G.addFlow(0.085 * dt); drink(INK.ride * dt);
          rideLen += v * dt; stats.ride += v * dt;
          if (rideLen >= 40) { rideLen -= 40; rideN++; emit('ride', { n: rideN, points: award(10) }); }
        }
      }
      if (!on) { rideN = 0; rideLen = 0; }
      G.ride.on = on;
    }

    // 乘风：进了风道，风托着鹤顺它的起伏走，自己的升降叠在上面。爬升因此不费速度
    function windOn(dt, inp) {
      let on = null, best = 1e9;
      if (!G.aligning && stun <= 0 && Math.abs(c.z) < 14 && c.vx < -8) for (const t of world.winds) {
        if (c.x > t.pts[0] + 4 || c.x < t.pts[(t.n - 1) * 3] - 2) continue;
        const n = FB.threadNear(t, c.x, c.y, c.z); if (n.d < t.w && n.d < best) { best = n.d; on = { t, n }; }
      }
      const w = G.wind, was = w.on; w.on = !!on; w.k = damp(w.k, on ? 1 : 0, on ? 5 : 2.4, dt);
      if (!on) { calmFor += dt; if (calmFor > 0.8) { windN = 0; windLen = 0; w.i = -1; } return; }
      const { t, n } = on, v = -c.vx * dt, slack = 1 - clamp(Math.abs(inp.y) * 2, 0, 1);
      if (!was && calmFor > 0.8) emit('gust', { i: t.i, x: c.x, y: c.y, z: c.z }); calmFor = 0; w.i = t.i; w.len = n.len; w.dy = n.dir[1] / Math.max(0.3, -n.dir[0]);
      const lift = w.dy * v; c.y += lift + (n.at[1] - c.y) * 1.5 * dt * slack; if (G.mode === 'scroll') c.vy += lift / dt;
      G.addFlow(0.11 * dt); windLen += v; stats.wind += v; if (stats.wind > 220) G.learned.wind = 1;
      if (windLen >= 40) { windLen -= 40; windN++; emit('wind', { n: windN, points: award(12) }); }
    }

    function collide(dt) {
      if (G.aligning) return;
      const q = world.hit(c.x, c.y, c.z, BODY, G.rise);
      if (!q) { skim(dt); return; }
      const top = q.h > 0.86;
      if (G.grace <= 0) {
        G.bumps++; G.ink = Math.max(0, G.ink - INK.bump); G.grace = 1.3; stun = 0.3; skimT = 0; G.chain = 0;
        emit('bump', { x: c.x, y: c.y, z: c.z, nx: q.nx, nz: q.nz });
        G.addFlow(Math.max(0, G.tier - 1) + 0.25 - G.flow);
        if (G.mode === 'scroll') { c.vx = (q.nx >= 0 ? 1 : -1) * 20; c.vy = 46; }
        else {
          const dx = -Math.cos(c.yaw), dz = -Math.sin(c.yaw), dn = dx * q.nx + dz * q.nz;
          if (dn < 0) c.yaw = Math.atan2(-(dz - 1.7 * dn * q.nz), -(dx - 1.7 * dn * q.nx));
          c.pitch = 0.5; c.speed = 27; c.turn = 0;
        }
      }
      // 推出山体
      if (top) { c.y = q.H + BODY + 0.05; c.vy = Math.max(c.vy, 24); c.climb = Math.max(c.climb, 0.45); }
      else if (G.mode === 'scroll') { if (Math.abs(q.nx) > 0.35) c.x += (q.nx * q.depth); else c.y += 60 * dt; c.vy = Math.max(c.vy, 30); c.climb = Math.max(c.climb, 0.7); }
      else { c.x += q.nx * q.depth; c.z += q.nz * q.depth; }
    }

    // 贴壁、贴水：离得够近又没撞上，持续得势、回墨
    function skim(dt) {
      let kind = '', q = null;
      if (G.grace <= 0 && c.speed > 21) {
        q = world.hit(c.x, c.y, c.z, NEAR, G.rise);
        if (q) kind = 'rock'; else if (c.y < BAND.min + 6.5 && world.heightAt(c.x, c.z, G.rise) < 1) kind = 'water';
      }
      if (kind) {
        skimT += dt; skimTick += dt; stats.skim += dt; if (kind === 'water') stats.water += c.speed * dt;
        if (skimT > 0.12) {
          G.addFlow(0.21 * dt); drink(INK.skim * dt); G.skim.on = true; G.skim.kind = kind;
          if (skimTick > 0.3) { skimTick = 0; skimN++; stats.skimN++; emit('skim', { kind, n: skimN, points: award(12), x: c.x, y: c.y, z: c.z, nx: q ? q.nx : 0, nz: q ? q.nz : 0 }); }
        }
      } else { skimT = Math.max(0, skimT - dt * 3); if (skimT === 0) { G.skim.on = false; skimN = 0; skimTick = 0.3; } }
    }

    function take(q) {
      const perfect = near[q.i] < TRUE, a = q.line * world.per;
      G.got[q.i] = true; G.chain++; G.chainMax = Math.max(G.chainMax, G.chain); if (perfect) G.perfect++;
      drink(INK.glyph + (perfect ? 0.04 : 0));
      const points = award(100 + (perfect ? 60 : 0) + Math.min(20, G.chain) * 5);
      emit('glyph', { i: q.i, ch: q.ch, n: G.count(), perfect, points, chain: G.chain });
      G.addFlow(perfect ? 0.42 : 0.3);
      if (G.got.slice(a, a + world.per).every(Boolean)) { G.ink = 1; emit('line', { line: q.line, points: award(500) }); }
      if (G.count() === total) emit('all');
    }
    // 过圈心的那一刻才落笔，离圈心多近决定成色
    function collect(px, py, pz) {
      let inVeil = -1;
      for (const q of glyphs) {
        if (G.got[q.i]) continue;
        const d = segDist(px, py, pz, c.x, c.y, c.z, -q.s, q.y, q.z), i = q.i;
        if (d > PICK) { if (near[i] < PICK) take(q); near[i] = 99; continue; }
        if (!lit(q)) { inVeil = i; if (veiled !== i) emit('veil', { i, kind: q.kind }); continue; }
        if (d < near[i]) { near[i] = d; if (d < TRUE * 0.75) take(q); } else if (d > near[i] + 0.02) take(q);
      }
      veiled = inVeil;
      for (const q of glyphs) if (!missed[q.i] && !G.got[q.i] && q.s < G.s() - 24) {
        missed[q.i] = true; const had = G.chain; G.chain = 0; G.addFlow(-0.45); emit('miss', { i: q.i, ch: q.ch, chain: had });
      }
    }

    // ---------- 渔火 ----------
    function light(px, py, pz) {
      if (!world.lamps.length) return; let dim = -1;
      for (const q of world.lamps) {
        if (G.lamps[q.i] || Math.abs(q.x - c.x) > 60 || segDist(px, py, pz, c.x, c.y, c.z, q.x, q.y, q.z) > LAMP) continue;
        if (!G.night) { dim = q.i; if (unlit !== q.i) emit('unlit', { i: q.i }); continue; }
        G.lamps[q.i] = true; drink(INK.lamp); const n = lampsLit(); if (n > 2) G.learned.lamp = 1;
        emit('lamp', { i: q.i, n, total: world.lamps.length, points: award(60), x: q.x, y: q.y, z: q.z }); G.addFlow(0.2);
        if (n === Math.min(FB.LAMP_GOAL, world.lamps.length)) { G.ink = 1; emit('lamps', { n, points: award(400), x: q.x, y: q.y, z: q.z }); }
      }
      if (dim >= 0) unlit = dim;
    }

    // ---------- 应钟声 ----------
    // 声波的圆心：展卷时按看画人的眼睛投到画卷平面上，与画面里看到的圆一致
    const source = () => { const b = world.bell; if (G.mode === 'free') return [b.x, b.y, b.z]; const e = eyeAt(), k = e.z / (e.z - b.z); return [e.x + (b.x - e.x) * k, e.y + (b.y - e.y) * k, 0]; };
    function ring(dt, inp) {
      const press = !!inp.boost && !held; held = !!inp.boost; if (press) pressAt = G.time; surge = Math.max(0, surge - dt);
      const b = world.bell, T = G.toll; if (!b) return;
      if (G.s() > b.from && G.s() < L - 30) { T.next -= dt; if (T.next <= 0) { T.next = b.every; T.n++; T.waves.push({ r: 0, d: 1e9, left: 9, passed: false, hit: false, at: 0, x: 0, y: 0, z: 0, i: T.n }); const p = source(); emit('toll', { n: T.n, x: p[0], y: p[1], z: p[2] }); } }
      if (!T.waves.length) return;
      const p = source(), d = Math.hypot(p[0] - c.x, p[1] - c.y, G.mode === 'free' ? p[2] - c.z : 0);
      for (const w of T.waves) {
        w.r += b.speed * dt; w.d = d; w.left = (d - w.r) / b.speed; [w.x, w.y, w.z] = p; w.age = (w.age || 0) + dt;
        if (!w.passed && w.r >= d) { w.passed = true; w.at = G.time; stats.tolls++; emit('chime', { i: w.i }); }
        if (w.passed && !w.hit && !G.loop && pressAt >= w.at - EARLY && pressAt <= w.at + LATE) {
          w.hit = true; pressAt = -9; surge = SURGE; T.hits++; drink(INK.echo); if (T.hits > 1) G.learned.bell = 1; c.speed = Math.min(VMAX, c.speed + 18);
          emit('echo', { n: T.hits, points: award(120), x: c.x, y: c.y, z: c.z }); G.addFlow(0.34);
        }
      }
      T.waves = T.waves.filter((w) => w.r < 1100);
    }

    // ---------- 画圈 ----------
    const forward = () => { const p = Math.cos(c.pitch); return [-Math.cos(c.yaw) * p, Math.sin(c.pitch), -Math.sin(c.yaw) * p]; };
    const eyeAt = () => {
      if (G.eye) return G.eye;
      if (G.mode === 'scroll') return { x: G.focus.x - 27, y: FB.SCROLL_CAM.y, z: FB.SCROLL_CAM.z };
      const f = forward(); return { x: G.focus.x - f[0] * 17.5, y: G.focus.y - f[1] * 17.5 + 5.4, z: G.focus.z - f[2] * 17.5 };
    };
    // 景物落在画面平面上的位置与大小：在看画的人眼里，圈正好套住它
    // 月亮露出多少：四个方向各看一眼，至少两处没有山挡着才算看得见
    let moonKey = null, moonOut = false;
    function moonClear(e) {
      const key = Math.round(e.x / 3) + ':' + Math.round(e.y / 3); if (key === moonKey) return moonOut; moonKey = key; let n = 0;
      for (const [dx, dy] of [[0, 0], [0, 0.017], [-0.017, 0], [0.017, 0]]) { let clear = true; for (let t = 180; t < 880 && clear; t += 7) if (world.hit(e.x + (MOON[0] + dx) * t, e.y + (MOON[1] + dy) * t, e.z - t, 0.5, 0)) clear = false; if (clear) n++; }
      return (moonOut = n >= 2);
    }
    G.framed = (q) => {
      const e = eyeAt(), free = G.mode === 'free';
      if (q.when !== 'any' && (q.when === 'night') !== G.night) return null;
      if (q.type === 'moon') return free || !moonClear(e) ? null : { x: e.x + (MOON[0] / -MOON[2]) * e.z, y: e.y + (MOON[1] / -MOON[2]) * e.z, z: 0, r: q.r, dx: 96, dy: 44 };
      const p = FB.sightAt(world, q, G.time, G.race); if (!p) return null;
      if (!free) { const k = e.z / (e.z - p[2]); const r = clamp(q.r * k * 1.2, 8, 18); return { x: e.x + (p[0] - e.x) * k, y: Math.max(r - 2, e.y + (p[1] - e.y) * k), z: 0, r, dx: 34, dy: 32, p }; }
      const f = forward(), d = [p[0] - e.x, p[1] - e.y, p[2] - e.z], dist = Math.hypot(...d), ahead = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
      if (dist < 24 || dist > 190 || ahead < dist * 0.9) return null;
      const k = 17.5 / ahead; return { x: e.x + d[0] * k, y: e.y + d[1] * k, z: e.z + d[2] * k, r: clamp(q.r * k * 1.25, 3.2, 7), off: Math.acos(ahead / dist) * 60 + dist * 0.1, p };
    };
    const blocked = (p, own) => {
      const e = eyeAt();
      for (let i = 2; i < 22; i++) { const t = i / 23, q = world.hit(lerp(p[0], e.x, t), lerp(p[1], e.y, t), lerp(p[2], e.z, t), 0, G.rise); if (q && q.p !== own) return true; }
      return false;
    };
    G.look = () => {
      let best = -1, bd = 1e9;
      if (!G.loop) { G.focus.x = c.x; G.focus.y = c.y; G.focus.z = c.z; }
      if (G.phase === 'fly' && !G.aligning) for (const q of world.sights) {
        if (G.found[q.i]) continue;
        const v = G.framed(q); if (!v) continue;
        let d = v.off;
        if (d === undefined) { const dx = Math.abs(v.x - c.x), dy = Math.abs(v.y - c.y); if (dx > v.dx || dy > v.dy) continue; d = Math.hypot(dx, dy); }
        if (d < bd && !(v.p && blocked(v.p, q.peak))) { bd = d; best = q.i; }
      }
      G.aim = best; return best;
    };

    G.circle = () => {
      if (G.phase !== 'fly' || G.paused || G.loop || stun > 0 || G.aligning || loopWait > 0 || G.ink < INK.loop) return false;
      G.look();
      const q = G.aim >= 0 ? world.sights[G.aim] : null, free = G.mode === 'free', v = q ? G.framed(q) : null;
      const r = v ? v.r : free ? 5.4 : 8.8, far = v ? Math.hypot(v.x - c.x, v.y - c.y, v.z - (free ? c.z : 0)) : 0;
      const run = v ? 0.16 + far * 0.0045 : 0, turn = (free ? 0.72 : 0.6) + r * 0.014;
      G.loop = {
        q: q ? q.i : -1, r, t: 0, run, turn, T: run * 2 + turn, side: c.turn < -0.05 ? -1 : 1, hit: false,
        up: v && !free ? (v.y >= c.y ? 1 : -1) : free || c.y + r * 2 < BAND.max + 4 ? 1 : -1, a: [c.x, c.y, c.z], c: null, dir: c.dir < 0 ? -1 : 1,
      };
      G.ink -= INK.loop; stats.loops++; c.boost = false;
      emit('circle', { i: G.loop.q, r });
      return true;
    };

    function flyLoop(dt, inp) {
      const l = G.loop, free = G.mode === 'free', px = c.x, py = c.y, pz = c.z;
      // 圈外那条路照旧往前：展卷时放慢，入画时不减速、还能转向
      [c.x, c.y, c.z] = l.a;
      if (free) flyFree(dt, { x: inp.x, y: inp.y, boost: false });
      else { c.climb = damp(c.climb, 0, 7, dt); c.x -= l.dir * c.speed * (l.q >= 0 ? 0.42 : 0.34) * dt; c.boost = false; }
      l.a = [c.x, c.y, c.z]; l.t += dt;

      const yaw = c.yaw, R = free ? [Math.sin(yaw), 0, -Math.cos(yaw)] : [-l.dir, 0, 0], U = [0, l.up, 0];   // 展卷时向前即向左
      const v = l.q >= 0 ? G.framed(world.sights[l.q]) : null;
      if (v) l.c = [v.x, v.y, v.z]; else if (l.q < 0 || !l.c) l.c = l.a.map((k, i) => k + U[i] * l.r);
      const side = free ? l.side : 1;
      const spot = (f) => l.c.map((k, i) => k + R[i] * side * l.r * Math.sin(f) - U[i] * l.r * Math.cos(f));
      const u = (l.t - l.run) / l.turn;
      let p;
      if (u < 0) { const k = l.t / l.run, b = spot(0), e = k * k * (3 - 2 * k); p = l.a.map((a, i) => lerp(a, b[i], e)); }
      else if (u <= 1) p = spot(u * Math.PI * 2);
      else { const k = clamp((l.t - l.run - l.turn) / Math.max(l.run, 0.02), 0, 1), b = spot(0), e = k * k * (3 - 2 * k); p = b.map((a, i) => lerp(a, l.a[i], e)); }
      [c.x, c.y, c.z] = p;
      if (!free) {
        c.vx = (c.x - px) / dt; c.vy = (c.y - py) / dt;
        if (Math.hypot(c.vx, c.vy) > 6) c.pitch = Math.atan2(c.vy, -c.vx * l.dir); c.yaw = l.dir < 0 ? Math.PI : 0;
      } else c.roll = c.turn * 0.72 + side * clamp(u, 0, 1) * Math.PI * 2;

      if (!l.hit && u >= 0.94) {
        l.hit = true;
        if (l.q >= 0 && !G.found[l.q]) {
          const s = world.sights[l.q]; G.found[l.q] = true; drink(INK.sight); G.learned.circle = 1;
          emit('sight', { i: l.q, name: s.name, n: G.found.filter(Boolean).length, points: award(300), x: l.c[0], y: l.c[1], z: l.c[2], r: l.r, at: v && v.p });
          G.addFlow(0.5);
        } else { emit('ring', { points: award(10), x: l.c[0], y: l.c[1], z: l.c[2], r: l.r }); G.addFlow(0.04); }
      }
      if (l.t >= l.T) {
        [c.x, c.y, c.z] = l.a; G.loop = null; loopWait = 0.2; G.grace = Math.max(G.grace, 0.4); c.climb = 0;
        if (!free) { c.pitch = 0; c.vy = 0; c.vx = -l.dir * c.speed; } else c.roll = c.turn * 0.72;
      }
    }

    // ---------- 追轻舟 ----------
    function sail(dt) {
      const r = G.race; if (!r) return;
      if (r.state === 'wait') { if (G.s() > race0.from) { r.state = 'run'; r.v = CRUISE[G.tier]; emit('race'); } else return; }
      r.v = damp(r.v, CRUISE[G.tier] + (r.state === 'won' ? -6 : 0.5), 1.2, dt);    // 你快它也快，被超过后才松劲
      r.s = Math.min(L + 30, r.s + r.v * dt);
      if (r.state === 'run') {
        if (G.s() > r.s + 8) { r.state = 'won'; emit('pass', { points: award(500) }); G.addFlow(0.5); }
        else if (r.s >= L - 10) r.state = 'lost';
      }
    }

    function finish() {
      const count = G.count(), grade = FB.gradeOf(count, G.bumps, total), better = !G.best || G.score > (G.best.score || 0);
      G.phase = 'done';
      if (better) G.best = { count, time: G.time, grade, score: G.score, tier: G.topTier, sights: G.found.filter(Boolean).length };
      G.result = {
        lamps: lampsLit(), lampTotal: world.lamps.length, echoes: G.toll.hits, tolls: stats.tolls, wind: Math.round(stats.wind), windMax: Math.round(world.winds.reduce((t, w) => t + w.len[w.n - 1], 0)), water: Math.round(stats.water),
        count, total, time: G.time, bumps: G.bumps, grade, isBest: better, score: G.score, topTier: G.topTier, chainMax: G.chainMax, perfect: G.perfect,
        sights: G.found.filter(Boolean).length, sightTotal: world.sights.length, passed: !!G.race && G.race.state === 'won', stats,
        missing: glyphs.filter((q) => !G.got[q.i]).map((q) => q.i), unseen: world.sights.filter((q) => !G.found[q.i]).map((q) => q.i),
      };
      emit('done', G.result);
    }

    function sub(dt, inp) {
      const px = c.x, py = c.y, pz = c.z;
      stun = Math.max(0, stun - dt); G.grace = Math.max(0, G.grace - dt); loopWait = Math.max(0, loopWait - dt);
      if (inp.boost && G.ink > 0.05) G.learned.boost = 1;
      ring(dt, inp); const free = surge > 0; if (free) inp = { ...inp, boost: true };
      if (G.loop) { flyLoop(dt, inp); G.ride.on = G.skim.on = G.wind.on = false; }
      else {
        if (G.mode === 'scroll') flyScroll(dt, inp); else flyFree(dt, inp);
        windOn(dt, inp); magnet(dt); rideOn(dt, inp); collide(dt);
      }
      const a = G.loop ? G.loop.a : [c.x, c.y, c.z]; G.focus.x = a[0]; G.focus.y = a[1]; G.focus.z = a[2];
      G.rise = G.mode === 'free' ? Math.min(1, G.rise + dt / 1.5) : Math.max(0, G.rise - dt / 0.9);
      collect(px, py, pz); light(px, py, pz); sail(dt);
      G.time += dt; stats.tierTime[G.tier] += dt; if (G.night) stats.nightTime += dt; if (G.mode === 'free') stats.freeTime += dt;
      G.ink = Math.max(0, G.ink - (free ? 0 : c.boost ? INK.boost * (G.tier === 3 || G.wind.on ? 0.6 : 1) : INK.drain * (G.wind.on ? 0.35 : 1)) * dt);       // 狂草时疾飞省墨
      idle += dt; if (idle > 3) { const keep = idle; G.addFlow(-0.09 * dt); idle = keep; }
      if (G.ink < 0.24 && !lowInk) { lowInk = true; emit('low'); } else if (G.ink > 0.34) lowInk = false;
      const sec = clamp(Math.floor(-G.focus.x / span), 0, world.sections.length - 1);
      if (sec !== G.section) { const fwd = sec > G.section; G.section = sec; emit('section', { section: sec, fwd }); }
      if (G.s() > L - 6 && G.mode === 'free') G.toggleMode(true);     // 到了尾纸，自动展卷收束
      if (-G.focus.x > L + 34 && !G.loop) finish();
      else if (G.ink <= 0 && !G.loop) { G.phase = 'dry'; G.chain = 0; emit('dry'); }
    }

    G.step = (dt, inp) => {
      if (G.phase !== 'fly' || G.paused) return;
      const n = Math.max(1, Math.ceil(Math.min(dt, 0.25) / STEP - 1e-6));
      for (let i = 0; i < n && G.phase === 'fly'; i++) sub(Math.min(dt, 0.25) / n, inp);
      G.look();
    };
    G.reset(); G.phase = 'title';
    return G;
  };
})(globalThis);

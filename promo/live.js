// 实机录制用：在游戏页面自己的脚本之前注入。游戏原样运行，这里只做三件事：
// 一、把时钟换成手摇的，一步 1/60 秒，画得再慢也不掉帧；二、用键盘事件替玩家按键；三、记下事件，并把游戏自己的音效另录一份。
(function (g) {
  const real = { raf: g.requestAnimationFrame.bind(g), wait: g.setTimeout.bind(g) }, STEP = 1000 / 60;
  let now = 0, serial = 1; const rafs = new Map(), timers = new Map();

  // ---------- 时钟 ----------
  performance.now = () => now;
  g.requestAnimationFrame = (f) => { rafs.set(++serial, f); return serial; };
  g.cancelAnimationFrame = (id) => rafs.delete(id);
  g.setTimeout = (f, ms = 0, ...a) => { timers.set(++serial, { at: now + (+ms || 0), f, a }); return serial; };
  g.clearTimeout = (id) => timers.delete(id);
  const dice = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Math.random = dice(g.__SEED || 7);
  g.__DICE = dice(11);                                               // 声音另用一副骰子，录不录音都不影响画面
  const chan = new MessageChannel(); let wake = null; chan.port1.onmessage = () => { const f = wake; wake = null; f(); };
  const breathe = () => new Promise((ok) => { wake = ok; chan.port2.postMessage(0); });

  // 界面上的过渡与动画也归这只钟管
  const seen = new WeakMap();
  function anims() {
    for (const a of document.getAnimations()) {
      let q = seen.get(a); if (!q) { a.pause(); q = { at: now, done: false }; seen.set(a, q); }
      if (q.done) continue;
      const t = now - q.at, end = a.effect.getComputedTiming().endTime;
      if (t >= end) { q.done = true; a.finish(); } else a.currentTime = t;
    }
  }

  // ---------- 声音 ----------
  // 换成离线的声音画布：录之前当它没开，开录后按手摇的钟排音，最后一次算出来
  const L = (g.LIVE = { log: [], n: 0, keys: [], audio: null, secs: 20 });
  g.AudioContext = function () {
    const oc = new OfflineAudioContext(2, 48000 * L.secs, 48000); let at = null;
    L.audio = { on: () => { at = now; }, render: () => oc.startRendering() };
    return new Proxy(oc, { get(t, k) { if (k === 'currentTime') return at === null ? 0 : (now - at) / 1000; if (k === 'state') return at === null ? 'suspended' : 'running'; if (k === 'resume') return () => Promise.resolve(); const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
  };

  // ---------- 按键 ----------
  const held = new Set(), NAME = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', boost: 'Space' };
  const key = (type, code) => g.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  const hold = (k, on) => { if (on === held.has(k)) return; if (on) held.add(k); else held.delete(k); key(on ? 'keydown' : 'keyup', NAME[k]); L.keys.push([L.n, k, on]); };
  const tap = (code) => { key('keydown', code); L.keys.push([L.n, code]); g.setTimeout(() => key('keyup', code), 90); };
  L.tap = tap; L.hold = hold; L.free = () => { for (const k of [...held]) hold(k, false); };

  // ---------- 玩家 ----------
  // 只看玩家看得见的东西：红丝、字圈、渔船、山。每个方向键按下就按到位、松开才松，像人的手
  const { max, min, abs, hypot, PI } = Math, wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const axis = (neg, pos, err, press, let_go) => { const p = held.has(pos), n = held.has(neg); hold(pos, err > (p ? let_go : press)); hold(neg, -err > (n ? let_go : press)); };
  // 沿着丝再往前 d 远的一点；这缕走完就接下一缕
  const ahead = (w, k, c, d) => {
    let t = w.threads[k], at = FB.threadNear(t, c.x, c.y, c.z).len + d;
    while (at > t.total && k + 1 < w.threads.length) { at -= t.total; t = w.threads[++k]; }
    let i = 0; while (i < t.n - 2 && t.len[i + 1] < at) i++;
    const u = max(0, min(1, (at - t.len[i]) / (t.len[i + 1] - t.len[i] || 1))), o = i * 3; return [0, 1, 2].map((j) => t.pts[o + j] + (t.pts[o + 3 + j] - t.pts[o + j]) * u);
  };
  // 开关：lamps 点灯，circle 画圈，boost 疾飞，deep 进山取字，bell 应钟，skip 不取的字；lead 离深字多远入画；y 指定高度
  const PLAN = { lamps: true, circle: true, boost: true, deep: true, bell: true, skip: [], lead: 125, low: 0.42 };
  L.fly = (o = {}) => {
    let wish = false, aimed = 0, aimAt = -1, back = 0, turned = -1, entered = -1, calm = 0, home = null;
    return (G) => {
      const c = G.crane, w = G.world, s = G.s(), want = { ...PLAN, ...(typeof o === 'function' ? o(G, L) : o) }, free = G.mode === 'free';
      if (home === null) home = !!w.scroll.night;
      if (G.loop) { L.free(); calm = 20; return; }
      calm = max(0, calm - 1);
      let q = G.target(), k = G.thread(); const past = q && q.s < s - (free && q.kind === 'deep' ? 90 : 14); if (past) q = null;
      const deep = !!q && q.kind === 'deep' && want.deep && !want.skip.includes(q.i), gap = q ? q.s - s : 1e9, d3 = q ? hypot(-q.s - c.x, q.y - c.y, q.z - c.z) : 1e9;
      // 昼夜：前面的字要日间或月下才显，就换；换过之后附近没有字要等，便换回本来的时辰
      const need = want.night !== undefined ? want.night : q && gap < 150 && (q.kind === 'moon' || q.kind === 'sun') ? q.kind === 'moon' : home;
      if (G.night !== need && L.n - turned > 50 && !(gap < 40 && G.lit(q))) { turned = L.n; tap('KeyN'); }
      // 出入画
      if (want.mode) { if ((want.mode === 'free') !== free && !G.aligning && L.n - entered > 70) { entered = L.n; tap('KeyF'); } }
      else if (!free && deep && !G.aligning && gap < want.lead && gap > 20 && L.n - entered > 70) { entered = L.n; tap('KeyF'); }
      else if (free && !deep && !(q && gap < abs(c.z) * 1.15 + 20 && gap > -14)) { if (++back > 3)      // 离画卷还远、下一字又近，就在山里直接飞过去取
         { back = 0; entered = L.n; tap('KeyF'); } } else back = 0;
      // 墨足就疾飞，墨少就收；进山前后不疾飞
      wish = want.boost && (wish ? G.ink > want.low : G.ink > 0.74) && !(deep && gap < 230) && !G.aligning && !(gap < 60 && q && abs(q.y - c.y) > 16); let boost = want.dash || wish;
      if (want.bell && G.toll.waves.length) { const v = G.toll.waves.find((v) => !v.passed); if (v && v.left < 0.5) boost = v.left < 0.06; }
      hold('boost', !!boost);
      const pen = !calm && want.circle && G.aim >= 0 && G.ink > 0.35 && L.n - entered > 110; if (G.aim !== aimAt) { aimAt = G.aim; aimed = 0; }
      if (!free) {
        hold('left', false); hold('right', false);
        let y = ahead(w, k, c, c.speed * 0.3 + 6)[1]; const clear = (d) => w.heightAt(-(s + d), 0, 0) < 2;
        if (q && gap < 26 + c.speed * 0.35 && q.kind !== 'deep') y = q.y; else if (q && q.kind === 'deep') y = max(want.skip.includes(q.i) ? 30 : 66, w.heightAt(-(s + c.speed * 0.3), 0, 0) + 14, w.heightAt(-(s + c.speed * 0.6), 0, 0) + 14);
        const v = want.lamps && G.night ? w.lamps.find((v) => !G.lamps[v.i] && v.s > s - 3) : null;
        if (v && v.s - s < 75 && (!q || gap > v.s - s + 34 || abs(q.y - 14) < 14 || want.skip.includes(q.i)) && clear(4) && clear(c.speed * 0.25) && clear(c.speed * 0.45)) y = 13.5;
        if (want.river && G.night && clear(4) && clear(c.speed * 0.25) && clear(c.speed * 0.45)) { const u = w.lamps.find((v) => !G.lamps[v.i] && v.s > s - 3); if (u && u.s - s < want.river) y = 13.5; }      // 专为点灯：见灯就低飞
        if (want.y !== undefined) y = want.y;
        for (let d = 0; d < c.speed * 0.42 + 8; d += 4) y = max(y, w.heightAt(-(s + d), 0, G.rise) + (d < 6 ? 5 : 8));      // 前面有山，先不急着往下
        const press = q && gap < 45 ? 1.9 : 3.2; axis('down', 'up', y - (c.y + c.vy * 0.2), press, 0.7);
        if (pen && gap > 62 && ++aimed > 5) { const a = G.framed(w.sights[G.aim]); if (a && abs(a.x - c.x) < 16) { aimed = 0; tap('KeyE'); } }
      } else {
        const p = q && d3 < 34 ? [-q.s, q.y, q.z] : want.to ? want.to(G, L) : ahead(w, k, c, max(15, c.speed * 0.42)), dx = p[0] - c.x, dy = p[1] - c.y, dz = p[2] - c.z, d = hypot(dx, dz) || 1;
        let off = wrap(Math.atan2(-dz, -dx) - (c.yaw + c.turn * 0.17)), rise = Math.atan2(dy, d) - c.pitch;
        // 眼看要撞上：哪边空就往哪边让，两边都堵就拔高
        const free_ = (yaw, pitch) => { for (let t = 5; t < min(c.speed * 0.95, d3 + 4); t += 4) if (w.hit(c.x - Math.cos(yaw) * Math.cos(pitch) * t, c.y + Math.sin(pitch) * t, c.z - Math.sin(yaw) * Math.cos(pitch) * t, 3.6, max(G.rise, 0.9))) return t; return 99; };
        const yawN = c.yaw + c.turn * 0.12, now_ = free_(yawN, c.pitch); if (now_ < 99) { const l = free_(yawN - 0.4, c.pitch), r = free_(yawN + 0.4, c.pitch), u = free_(yawN, c.pitch + 0.35); if (u >= max(l, r)) rise = 0.5; else off = r > l || (r === l && off > 0) ? 0.5 : -0.5; }
        axis('left', 'right', off, 0.09, 0.02);
        axis('down', 'up', rise, 0.10, 0.03);
        if (pen && want.circle === 'free' && ++aimed > 10) { aimed = 0; tap('KeyE'); }
      }
    };
  };

  // ---------- 走一步 ----------
  let player = null; L.play = (f) => { player = f; if (!f) L.free(); };
  L.scan = false;
  L.step = async () => {
    now += STEP; L.n++; const G = g.FB && FB.app && FB.app.game; if (player && G && G.phase === 'fly' && !G.paused) player(G);
    for (const [id, q] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (q.at <= now && timers.delete(id)) q.f(...q.a);
    const list = [...rafs.values()]; rafs.clear(); for (const f of list) f(now);
    anims(); await breathe();
    if (L.after) L.after();
  };
  L.run = async (n, stop) => { for (let i = 0; i < n; i++) { await L.step(); if (stop && stop(FB.app.game)) return i + 1; } return n; };
  // 真的让浏览器把这一帧合成出来，截图才不会截到上一帧
  L.show = () => new Promise((ok) => real.raf(() => real.raf(ok)));
  L.boot = async () => {
    for (let i = 0; i < 4; i++) { now += STEP; const l = [...rafs.values()]; rafs.clear(); for (const f of l) f(now); for (const [id, q] of [...timers]) if (q.at <= now + 40 && timers.delete(id)) q.f(...q.a); await breathe(); }
    while (!(g.FB && FB.app && FB.app.game)) await new Promise((ok) => real.wait(ok, 20));
    const app = FB.app, handle = app.hud.handle; app.lockScale = true; app.scale = 1; L.n = 0;
    app.hud.handle = (e, G) => { const c = G.crane; L.log.push({ ...Object.fromEntries(Object.entries(e).filter(([, v]) => typeof v !== 'object' && typeof v !== 'function')), f: L.n, type: e.type, s: Math.round(G.s()), cy: Math.round(c.y), mode: G.mode, night: G.night, tier: G.tier }); handle(e, G); };
    const stamp = app.hud.onStamp; app.hud.onStamp = (n) => { L.log.push({ f: L.n, type: 'stamp', i: n === undefined ? -1 : n }); stamp(n); };
    if (L.scan) app.stage.draw = () => {};
  };
})(globalThis);

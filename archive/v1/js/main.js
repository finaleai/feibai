// 装配与主循环。
(function (g) {
  const FB = g.FB, $ = (s) => document.querySelector(s);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get: (k) => { try { return JSON.parse(localStorage.getItem('feibai.' + k)); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem('feibai.' + k, JSON.stringify(v)); } catch { /* 隐私模式下不保存 */ } },
  };
  const fail = (msg) => { $('#fail').hidden = false; $('#fail p').textContent = msg; $('#curtain').classList.add('idle'); };

  function boot() {
    const canvas = $('#scene'), world = FB.createWorld();
    let stage;
    try { stage = FB.createStage(canvas, world, { calm }); } catch (e) { console.error(e); return fail('着色器没有编译成功：' + e.message); }
    if (!stage) return fail('这个浏览器没有开启 WebGL2。请换用较新的 Chrome、Edge、Firefox 或 Safari，并打开硬件加速。');

    const game = FB.createGame(world, { best: store.get('best') });
    const hud = FB.createHud({ world, stage, calm }), audio = FB.createAudio();
    const app = (FB.app = { game, stage, hud, audio, world, pilot: null, scale: 1, lockScale: false, frames: 0 });
    audio.mute(!!store.get('mute')); hud.mute(audio.muted);
    let busy = false, frozen = true;

    async function restart() {
      if (busy) return;
      if (game.phase === 'title') { act('start'); return; }
      busy = true; hud.flash('restart');
      await hud.roll();
      game.restart(); input.clear(); $('#end').hidden = true;
      frozen = false; busy = false;
      hud.unroll(900);
    }
    function act(name, arg) {
      audio.wake();
      if (name === 'press') { hud.press(arg); if (arg === 'boost' && game.phase === 'title' && !busy) game.start(); return; }
      if (name === 'release') return hud.release(arg);
      if (busy) return;
      if (name === 'enter') name = game.phase === 'title' ? 'start' : game.phase === 'dry' ? 'resume' : game.phase === 'done' ? 'restart' : game.paused ? 'pause' : '';
      if (name === 'start') { if (game.phase === 'title') game.start(); }
      else if (name === 'resume') game.resume();
      else if (name === 'restart') restart();
      else if (name === 'mode') { hud.flash('mode'); game.toggleMode(); }
      else if (name === 'night') { hud.flash('night'); game.toggleNight(); }
      else if (name === 'pause') { hud.flash('pause'); game.pause(!game.paused); }
      else if (name === 'mute') { audio.mute(!audio.muted); hud.mute(audio.muted); hud.flash('mute'); store.set('mute', audio.muted); }
    }
    app.act = act;
    const input = (app.input = FB.createInput(canvas, { act, onKind: (k) => hud.kind(k, game) }));
    hud.kind(input.kind, game);
    hud.onStamp = () => audio.stamp();

    for (const b of document.querySelectorAll('[data-act]')) {
      const name = b.dataset.act;
      if (name === 'boost') {
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); audio.wake(); input.tagBoost = true; hud.press('boost'); try { b.setPointerCapture(e.pointerId); } catch { /* 合成事件 */ } });
        for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { input.tagBoost = false; hud.release('boost'); });
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        continue;
      }
      // 点完即放开焦点，免得空格键再次触发按钮；键盘操作（detail 为 0）保留焦点
      b.addEventListener('click', (e) => { act(name); if (e.detail) b.blur(); });
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) { input.clear(); game.pause(true); } });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); game.pause(true); fail('显卡收回了画布，刷新页面即可重新展卷。'); });

    // ---------- 尺寸与自适应分辨率 ----------
    let W = 0, H = 0, D = 0, slow = 0, count = 0, settle = 0;
    function resize() {
      const d = Math.min(devicePixelRatio || 1, 2);
      if (W === innerWidth && H === innerHeight && D === d && stage.renderer.scale === app.scale) return;
      if (W !== innerWidth || H !== innerHeight || D !== d) {
        W = innerWidth; H = innerHeight; D = d;
        if (!app.lockScale) app.scale = Math.min(1, Math.sqrt(3.4e6 / (W * H * d * d)));      // 高分屏先压到约 340 万像素
        hud.resize();
      }
      stage.renderer.scale = app.scale; stage.resize(W, H, D);
    }
    function adapt(ms) {
      if (app.lockScale || document.hidden || ms > 400) return;
      slow += ms; if (++count < 40) return;
      const avg = slow / count; slow = count = 0;
      if (settle > 0) { settle--; return; }
      if (avg > 23 && app.scale > 0.45) { app.scale = Math.max(0.45, app.scale * (avg > 40 ? 0.72 : 0.86)); settle = 1; }
    }

    // ---------- 主循环 ----------
    let last = performance.now(), idle = 0;
    const HOME = 58;
    function frame(now) {
      requestAnimationFrame(frame);
      const ms = now - last, dt = Math.min(0.1, Math.max(0, ms / 1000)); last = now;
      resize(); adapt(ms); app.frames++;
      const c = game.crane, at = stage.cam.vp ? stage.cam.project(c.x, c.y, c.z) : null;
      if (!frozen && !busy) game.step(dt, app.pilot ? app.pilot(game) : input.read(game.mode, at, W, H));
      // 题签页上悬停，收卷后飞入尾纸：只动姿态，不动规则
      idle += dt;
      if (game.phase === 'title') c.y = HOME + Math.sin(idle * 0.8) * 1.8;
      else if (game.phase === 'done' && c.x > -(world.L + 150)) { c.x -= 24 * dt; c.y += 5 * dt; c.pitch = 0.12; }
      for (const e of game.takeEvents()) {
        stage.handle(e, game); audio.play(e, game); hud.handle(e, game);
        if (e.type === 'done') store.set('best', game.best);
      }
      const k = 1 - stage.cam.mix;
      stage.update(dt, game, { top: hud.insets.top * k, bottom: hud.insets.bottom * k });
      stage.draw(game); hud.frame(dt, game); audio.tick(dt, game);
    }
    resize(); hud.sync(game); hud.buildMap(); hud.title(game.best);
    requestAnimationFrame((t) => { last = t; frame(t); });
    setTimeout(() => { frozen = false; hud.unroll().then(() => { app.ready = true; }); }, 120);
  }
  // 先让“研墨”二字画出来，再做重活
  requestAnimationFrame(() => setTimeout(boot, 30));
})(globalThis);

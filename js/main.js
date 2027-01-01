// 装配与主循环。
(function (g) {
  const FB = g.FB, $ = (s) => document.querySelector(s);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get: (k) => { try { return JSON.parse(localStorage.getItem('feibai.' + k)); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem('feibai.' + k, JSON.stringify(v)); } catch { /* 隐私模式下不保存 */ } },
    del: (k) => { try { localStorage.removeItem('feibai.' + k); } catch { /* 同上 */ } },
  };
  const fail = (msg) => { $('#fail').hidden = false; $('#fail p').textContent = msg; $('#curtain').classList.add('idle'); };

  function boot() {
    const canvas = $('#scene');
    let stage;
    try { stage = FB.createStage(canvas, { calm }); } catch (e) { console.error(e); return fail('着色器没有编译成功：' + e.message); }
    if (!stage) return fail('这个浏览器没有开启 WebGL2。请换用较新的 Chrome、Edge、Firefox 或 Safari，并打开硬件加速。');

    const hud = FB.createHud({ stage, calm }), audio = FB.createAudio(), learned = store.get('learned') || {};
    const app = (FB.app = { game: null, world: null, stage, hud, audio, pilot: null, scale: 1, lockScale: false, frames: 0 });
    // 旧版只有一卷，成绩直接存在 best 里
    let bests = store.get('best') || {}; if ('count' in bests) bests = { baidi: bests };
    let busy = false, frozen = true, goal = null; const pace = FB.createPace();
    audio.mute(!!store.get('mute')); hud.mute(audio.muted);

    // ---------- 选卷与换山势 ----------
    // shape 为 null 是原本，否则是 0–59 的干支。成绩与旧迹按“卷 + 山势”分开存
    let shape = null, log = store.get('log') || {}, ink = store.get('ink') || FB.INKS[0].id, ghostOn = store.get('ghost') !== false;
    const slot = () => app.world.scroll.id, keyOf = (id, k) => id + (k === null ? '' : '#' + k), today = () => FB.dayOf(new Date());
    function shelf() {
      const id = slot(), day = today(), mark = (k) => (bests[keyOf(id, k)] || {}).grade || '', other = shape !== null && shape !== day;
      hud.shelf(FB.scrolls.map((q) => ({ id: q.id, title: q.title, sub: q.author, mark: (bests[q.id] || {}).grade || '', now: q.id === id })),
        [{ id: null, title: '原本', mark: mark(null), now: shape === null }, { id: day, title: '今日', sub: FB.GANZHI[day], mark: mark(day), now: shape === day, tip: '每天一种山势，同一天里人人相同' }, { id: -1, title: '另换', sub: other ? FB.GANZHI[shape] : '', mark: other ? mark(shape) : '', now: other }],
        (v) => pick(v), (k) => pick(slot(), k === -1 ? another() : k));
    }
    const another = (now = shape) => { const d = today(); let k; do k = Math.floor(Math.random() * 60); while (k === now || k === d); return k; };
    const keepInk = (id) => { const k = FB.INKS.find((q) => q.id === id && FB.inkOpen(q, log)) || FB.INKS[0]; ink = k.id; store.set('ink', ink); stage.setInk(k); hud.keep(log, ink, keepInk); };

    // ---------- 旧迹：每卷每种山势各留最好的一回，最多十二份 ----------
    function loadGhost() { const t = FB.unpackTrack(store.get('track.' + keyOf(slot(), shape))); stage.setGhost(t); stage.showGhost(ghostOn); hud.ghost(!!t, ghostOn); }
    function saveGhost() {
      const k = keyOf(slot(), shape), list = [k, ...(store.get('tracks') || []).filter((v) => v !== k)]; for (const v of list.splice(12)) store.del('track.' + v);
      store.set('track.' + k, FB.packTrack(stage.track())); store.set('tracks', list);
    }
    function open(id, again, k = null) {
      const scroll = FB.scrolls.find((q) => q.id === id) || FB.scrolls[0], same = app.world && slot() === scroll.id && shape === k, world = same ? app.world : FB.createWorld({ scroll: k === null ? scroll : FB.reshape(scroll, k) }); shape = k;
      if (world !== app.world) { app.world = world; stage.load(world); } else stage.clear();
      app.game = FB.createGame(world, { best: bests[keyOf(scroll.id, k)], learned });
      stage.wipeTo(app.game.night); pace.rest();
      hud.load(world, app.game); hud.title(app.game.best, again); shelf(); loadGhost(); store.set('last', scroll.id);
    }
    // go 为真则换好就起笔，不回题签页。卷轴合着的时候又选了别的，就改去那一卷
    async function pick(id, k = null, go = false) {
      if (goal) { goal = { id, k, go }; return; }
      if (busy || (app.game.phase === 'title' && id === slot() && k === shape)) return;
      goal = { id, k, go }; busy = true; audio.wake(); await hud.roll(520); $('#end').hidden = true; input.clear(); idle = 0; hud.album(false);
      for (let t = null; t !== goal;) { t = goal; open(t.id, true, t.k); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
      go = goal.go; goal = null; busy = false; if (go) app.game.start(); hud.unroll(1100);
    }

    async function restart() {
      if (busy) return;
      if (app.game.phase === 'title') { act('start'); return; }
      busy = true; hud.flash('restart');
      await hud.roll();
      app.game.restart(); input.clear(); $('#end').hidden = true;
      frozen = false; busy = false;
      hud.unroll(900);
    }
    function act(name, arg) {
      const game = app.game; audio.wake();
      if (!$('#album').hidden && name !== 'release' && name !== 'album') {        // 印谱开着时，回车、空格、Esc 都是合上
        if (name === 'pause' || name === 'enter' || (name === 'press' && arg === 'boost')) hud.album(false); return;
      }
      if (name === 'press') {
        hud.press(arg);
        if (game.phase === 'title' && (!busy || goal)) { if (arg === 'boost') { if (!busy) game.start(); } else if (arg === 'left' || arg === 'right') { const i = FB.scrolls.findIndex((q) => q.id === (goal ? goal.id : slot())), n = FB.scrolls.length; if (n > 1) pick(FB.scrolls[(i + (arg === 'right' ? 1 : n - 1)) % n].id); } }
        return;
      }
      if (name === 'release') return hud.release(arg);
      if (name === 'shape' && (goal || (!busy && (game.phase === 'title' || game.phase === 'done')))) { const at = goal || { id: slot(), k: shape, go: game.phase === 'done' }; return pick(at.id, at.k === null ? today() : another(at.k), at.go); }
      if (busy) return;
      if (name === 'album') { if (game.phase === 'title' || game.phase === 'done') { if ($('#album').hidden) hud.keep(log, ink, keepInk); hud.album(); } return; }      // 每次打开都重画：墨样随昼夜换色
      if (name === 'enter') name = game.phase === 'title' ? 'start' : game.phase === 'dry' ? 'resume' : game.phase === 'done' ? 'restart' : game.paused ? 'pause' : '';
      if (name === 'start') { if (game.phase === 'title') game.start(); }
      else if (name === 'resume') game.resume();
      else if (name === 'restart') restart();
      else if (name === 'circle') { hud.flash('circle'); game.circle(); }
      else if (name === 'mode') { if (arg && game.mode === arg) return; hud.flash('mode'); game.toggleMode(); }
      else if (name === 'night') { hud.flash('night'); game.toggleNight(); }
      else if (name === 'pause') { hud.flash('pause'); game.pause(!game.paused); }
      else if (name === 'shelf') { if (game.phase !== 'title' && (game.phase === 'done' || game.paused || arg)) pick(slot(), shape); }
      else if (name === 'ghost') { if (tagShown()) { ghostOn = !ghostOn; store.set('ghost', ghostOn); stage.showGhost(ghostOn); hud.ghost(true, ghostOn); hud.flash('ghost'); } }
      else if (name === 'save') { if (game.phase === 'done' && !$('#end').hidden) savePicture(); }
      else if (name === 'mute') { audio.mute(!audio.muted); hud.mute(audio.muted); hud.flash('mute'); store.set('mute', audio.muted); }
    }
    const tagShown = () => !$('[data-act=ghost]').hidden;
    function savePicture() {
      const s = app.world.scroll, name = `飞白-${s.title}${shape === null ? '' : '-' + FB.GANZHI[shape]}-${app.game.result.grade}.png`;
      hud.picture(app.game).toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); app.saved = { name, size: b.size }; setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png');
    }
    app.act = act; app.open = open; app.pick = pick;
    const input = (app.input = FB.createInput(canvas, { act, onKind: (k) => hud.kind(k, app.game) }));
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
    document.addEventListener('visibilitychange', () => { if (document.hidden) { input.clear(); app.game.pause(true); } });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); app.game.pause(true); fail('显卡收回了画布，刷新页面即可重新展卷。'); });

    // ---------- 尺寸与自适应分辨率 ----------
    let W = 0, H = 0, D = 0, full = 1, level = 0, box = null, fresh = false;
    // 系统缩放是 125%、150% 时，画布实占多少屏幕像素不是乘出来的整数，要问浏览器；差一格，整幅画就会轻轻糊一层
    try { new ResizeObserver(([e]) => { const b = e.devicePixelContentBoxSize; if (b) { box = [b[0].inlineSize, b[0].blockSize]; fresh = true; } }).observe(canvas, { box: 'device-pixel-content-box' }); } catch { /* 浏览器不支持时按倍数折算 */ }
    function resize() {
      const d = Math.min(devicePixelRatio || 1, 2);
      if (W === innerWidth && H === innerHeight && D === d && level === app.scale && !fresh) return;
      if (W !== innerWidth || H !== innerHeight || D !== d) {
        W = innerWidth; H = innerHeight; D = d;
        full = Math.min(1, Math.sqrt(5e6 / (W * H * d * d))); if (!app.lockScale) app.scale = full;      // 山水最多画约 500 万像素（2560×1440 不必缩放）；前景不受此限
        hud.resize();
      }
      level = app.scale; fresh = false; Object.assign(stage.renderer, FB.layers(level));
      const exact = box && devicePixelRatio === d && Math.abs(box[0] - W * d) < 3 && Math.abs(box[1] - H * d) < 3;                             // 窗口刚变、浏览器还没报新数时，先按倍数算
      stage.resize(W, H, D, exact ? box : null);
    }

    // ---------- 主循环 ----------
    const RUMBLE = { glyph: [0.12, 0.4, 70], bump: [0.9, 0.6, 240], sight: [0.4, 0.5, 150], line: [0.5, 0.7, 320], pass: [0.5, 0.7, 260], lamp: [0.2, 0.45, 110], echo: [0.6, 0.6, 180], gust: [0.1, 0.4, 260], tier: [0.1, 0.35, 90] };
    let last = performance.now(), idle = 0;
    const HOME = 58;
    function frame(now) {
      requestAnimationFrame(frame);
      const ms = now - last, dt = Math.min(0.1, Math.max(0, ms / 1000)); last = now;
      const game = app.game, world = app.world;
      resize(); if (!app.lockScale && !document.hidden) app.scale = pace.next(ms, app.scale, full, game.phase !== 'fly' || game.paused); app.frames++;
      const c = game.crane, at = stage.cam.vp ? { ...stage.cam.project(c.x, c.y, c.z), v: c.speed } : null, beat = stage.warp(dt);      // 顿笔时，规则与画面一起慢
      input.poll(game.phase === 'fly' && !game.paused);
      if (!frozen && !busy) game.step(beat, app.pilot ? app.pilot(game) : input.read(game.mode, at, W, H));
      // 题签页上悬停，收卷后飞入尾纸：只动姿态，不动规则
      idle += dt;
      if (game.phase === 'title') c.y = HOME + Math.sin(idle * 0.8) * 1.8;
      else if (game.phase === 'done' && c.x > -(world.L + 150)) { c.x -= 24 * dt; c.y += 5 * dt; c.pitch = 0.12; }
      for (const e of game.takeEvents()) {
        stage.handle(e, game); audio.play(e, game); hud.handle(e, game); const r = RUMBLE[e.type]; if (r) input.rumble(...r);
        if (e.type === 'done') {
          bests[keyOf(slot(), shape)] = game.best; store.set('best', bests); store.set('learned', learned);
          const where = { id: slot(), shape, today: today(), race: !!world.scroll.race }, k = FB.recordRun(log, game.result, where); log = k.log; store.set('log', log); hud.won(k.won, log, FB.nextSeal(log, game.result, where)); keepInk(ink);
          if (game.result.isBest) { saveGhost(); loadGhost(); } shelf();
        }
      }
      const k = 1 - stage.cam.mix;
      stage.update(beat, game, { top: hud.insets.top * k, bottom: hud.insets.bottom * k });
      stage.draw(game); hud.frame(dt, game); hud.stick(input.kind === 'mouse' && game.mode === 'free' && game.phase === 'fly' && !game.paused ? input.mouse : null, W, H); audio.tick(dt, game);
    }
    hud.resize(); open(store.get('last')); keepInk(ink); hud.kind(input.kind, app.game); resize();
    requestAnimationFrame((t) => { last = t; frame(t); });
    setTimeout(() => { frozen = false; hud.unroll().then(() => { app.ready = true; }); }, 120);
  }
  // 先让“研墨”二字画出来、字体就位，再做重活
  const fonts = document.fonts ? Promise.all([document.fonts.load('700 40px FeibaiSong', '飞白'), document.fonts.load('400 40px FeibaiSong', '飞白')]).catch(() => null) : Promise.resolve();
  requestAnimationFrame(() => setTimeout(() => fonts.then(boot), 30));
})(globalThis);

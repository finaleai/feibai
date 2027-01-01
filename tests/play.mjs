// 整局试玩：在无头 Chromium 里打开 index.html，用真实按键与指针操作，逐条核对。
// 用法：node tests/play.mjs [组名…]；不带参数则各组依次执行。各组互不相干，可以开几个终端同时跑。截图写到 $SHOTS（可选）。
// 组：controls 键盘 · mouse 鼠标 · pad 手柄 · shelf 选卷与印谱 · run 收卷与旧迹 · crane 鹤的清晰度 · stroke 笔迹的细丝 · layers 每一层都画出来了、山体没有白画、疾飞的拖影平顺 · labels 牌子不压住鹤与提示条 · sizes 各种桌面尺寸 · legible 每段文字的对比度 · states 异常情形 · sound 声音 · touch 触屏
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';

const URL_ = new URL('../index.html', import.meta.url).href, SHOTS = process.env.SHOTS;
const results = [];
const check = async (name, fn) => { try { await fn(); results.push([true, name]); console.log('  ✔', name); } catch (e) { results.push([false, name]); console.log('  ✖', name, '\n     ', e.message.split('\n').slice(0, 6).join('\n      ')); } };

async function open(opt, scale = 0.5) {
  const p = await launch(opt);
  const before = (source) => p.send('Page.addScriptToEvaluateOnNewDocument', { source });
  if (opt.store) await before(`for (const [k, v] of Object.entries(${JSON.stringify(opt.store)})) localStorage.setItem('feibai.' + k, JSON.stringify(v));`);
  if (opt.inject) await before(opt.inject);
  if (opt.media) await p.send('Emulation.setEmulatedMedia', { features: opt.media });
  p.snap = (n) => (SHOTS ? p.shot(`${SHOTS}/${n}.png`) : null);
  await p.goto(URL_); if (opt.raw) return p;
  await p.until('window.FB && FB.app');
  await p.eval(`FB.app.lockScale = true; FB.app.scale = ${scale}; window.__born = Math.random(); null`);   // __born 用来证明从未重新加载
  await p.until('FB.app.ready');
  p.state = () => p.eval('(({phase,paused,mode,night,ink,time,bumps,crane:c}, n) => ({phase,paused,mode,night,ink,time,bumps,n,x:c.x,y:c.y,z:c.z,yaw:c.yaw,boost:c.boost}))(FB.app.game, FB.app.game.count())');
  p.at = (sel, dx = 0.5, dy = 0.5) => p.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width * ${dx}, r.top + r.height * ${dy}]; })()`);
  p.settle = () => p.until("(() => { const r = document.querySelector('#curtain').getBoundingClientRect(); return r.right <= 1 || r.left >= innerWidth - 1; })()", 12000);      // 等卷轴完全展开，别的才点得到
  p.tap = async (sel) => { await p.settle(); await p.click(...(await p.at(sel))); };
  p.shown = (sel) => p.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !e.hidden && e.getBoundingClientRect().width > 0; })()`);
  p.has = (cls) => p.eval(`document.body.classList.contains('${cls}')`);
  p.clean = () => p.logs.filter((l) => /^\[(error|exception|warning)\]/.test(l) && !/GPU stall|swiftshader|GroupMarkerNotSet/i.test(l));
  return p;
}
const SEEN = `[...document.querySelectorAll('#tags .tag, #tools .tag')].filter((b) => b.offsetWidth).map((b) => {
  const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), s = getComputedStyle(b);
  const lum = (c) => { const v = c.match(/[\\d.]+/g).map(Number); const f = (q) => ((q /= 255) <= .03928 ? q / 12.92 : ((q + .055) / 1.055) ** 2.4); return { l: .2126 * f(v[0]) + .7152 * f(v[1]) + .0722 * f(v[2]), a: v[3] ?? 1 }; };
  const bg = lum(s.backgroundColor), fg = lum(s.color), hi = Math.max(bg.l, fg.l), lo = Math.min(bg.l, fg.l);
  return { name: b.dataset.act || 'steer', call: b.classList.contains('call'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    top: b.tagName !== 'BUTTON' || (hit && b.contains(hit)), solid: bg.a, contrast: (hi + .05) / (lo + .05), size: parseFloat(getComputedStyle(b.querySelector('b')).fontSize) };
})`;

// 屏幕上每一段看得见的文字：字色对比它身后第一层不透明的底色；没有底色的（浮在画上的字）对比它的描边光晕，也就是纸色
const TEXTS = `(() => {
  const num = (c) => c.match(/[\\d.]+/g).map(Number), f = (q) => ((q /= 255) <= .03928 ? q / 12.92 : ((q + .055) / 1.055) ** 2.4), lum = (v) => .2126 * f(v[0]) + .7152 * f(v[1]) + .0722 * f(v[2]), probe = document.createElement('i'), out = [];
  for (const e of document.querySelectorAll('#hud *, #shelf *, .panel *')) {
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data.trim()).join(''); if (!own || !e.getClientRects().length || e.closest('.sr, [hidden]')) continue;
    let seen = 1, bg = null, off = false; for (let a = e; a && a !== document.body; a = a.parentElement) { const c = getComputedStyle(a); seen *= +c.opacity; if (c.visibility === 'hidden') off = true; const b = num(c.backgroundColor); if (!bg && (b[3] ?? 1) >= .9) bg = b; }
    if (off || seen < .35 || e.closest(':disabled')) continue;
    if (!bg) { probe.style.color = 'var(--paper)'; e.appendChild(probe); bg = num(getComputedStyle(probe).color); probe.remove(); }
    const a = lum(num(getComputedStyle(e).color)), b = lum(bg); out.push({ text: own.slice(0, 14), at: (e.closest('[id]') || e).id + ' ' + e.tagName.toLowerCase() + (e.className ? '.' + e.className : ''), c: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), size: parseFloat(getComputedStyle(e).fontSize) });
  }
  return out;
})()`;

const groups = {
  async controls() {
    const p = await open({ width: 1180, height: 720 }, 0.4);
    await check('打开后停在题签页，等待起笔', async () => { assert.equal((await p.state()).phase, 'title'); });
    await check('回车起笔，出现段名大字', async () => {
      await p.press('Enter'); await p.until("FB.app.game.phase === 'fly'", 4000);
      await p.until("/白帝晨云/.test(document.querySelector('#callout').textContent)", 3000);
    });
    await check('展卷：不按键，镜头也自右向左平移', async () => {
      const a = await p.eval('FB.app.stage.cam.pos[0]');
      await p.until(`FB.app.stage.cam.pos[0] < ${a} - 12`, 9000);       // 软件渲染时一帧可能超过一秒，等条件而不是等时间
    });
    await check('按上键：鹤升高，操作签同时点亮，松开即灭', async () => {
      const a = await p.state(); await p.down('ArrowUp'); await p.sleep(60);
      assert.equal(await p.eval("document.querySelector('.tag.steer').classList.contains('on')"), true);
      await p.until(`FB.app.game.crane.y > ${a.y + 5}`, 6000); await p.up('ArrowUp'); await p.sleep(80);
      assert.equal(await p.eval("document.querySelector('.tag.steer').classList.contains('on')"), false);
    });
    await check('按住空格：疾飞，笔迹与画面有反应', async () => {
      await p.down(' '); await p.until('FB.app.game.crane.boost', 4000); await p.up(' '); await p.until('!FB.app.game.crane.boost', 4000);
    });
    await check('穿过朱圈：计数、诗签、缩图、余墨同时更新', async () => {
      await p.eval('(() => { const q = FB.app.world.glyphs[0], c = FB.app.game.crane; FB.app.game.ink = .5; c.x = -q.s + 12; c.y = q.y; c.vy = 0; })()');
      await p.until('FB.app.game.got[0]', 6000);
      const r = await p.eval("({ n: document.querySelector('#count').textContent, dot: document.querySelector('#map .dots i').className, gain: document.querySelector('#ink').className, hit: document.querySelector('#slip').className, ink: FB.app.game.ink })");
      assert.equal(r.n, '1'); assert.equal(r.dot, 'got'); assert.match(r.gain, /gain/); assert.match(r.hit, /hit/); assert.ok(r.ink > 0.6);
      await p.snap('pick');
    });
    let before;
    await check('F 键入画：镜头转到鹤身后，进入群峰', async () => {
      before = await p.eval(SEEN);
      await p.press('f'); await p.until("FB.app.game.mode === 'free' && FB.app.stage.cam.mix > .98", 15000);
      const d = await p.eval('(() => { const c = FB.app.game.crane, q = FB.app.stage.cam.pos; return Math.hypot(q[0]-c.x, q[1]-c.y, q[2]-c.z); })()');
      assert.ok(d < 45, '镜头距离 ' + d); assert.ok(await p.has('in-free'));
    });
    await check('镜头连续转动时，操作签位置不动、在最上层、底色不透明、对比足够', async () => {
      await p.down('ArrowRight');
      const yaw = (await p.state()).yaw;
      for (let i = 0; i < 6; i++) {
        await p.sleep(180); const now = await p.eval(SEEN);
        now.forEach((t, k) => {
          if (k && t.name !== 'steer') assert.deepEqual([t.x, t.w], [before[k].x, before[k].w], t.name + ' 位置变了');
          assert.ok(Math.abs(t.y - before[k].y) <= (t.call || before[k].call ? 5 : 2), t.name + ' 纵向移动');      // 正被提示的签会上下浮 4 像素，引人去按
          assert.ok(t.inside, t.name + ' 出界'); assert.ok(t.top, t.name + ' 被遮住');
          assert.equal(t.solid, 1, t.name + ' 底色透明'); assert.ok(t.contrast >= 7, t.name + ' 对比度 ' + t.contrast.toFixed(1)); assert.ok(t.size >= 15, t.name + ' 字号 ' + t.size);
        });
      }
      await p.until(`Math.abs(FB.app.game.crane.yaw - ${yaw}) > .3`, 8000); await p.up('ArrowRight');
      await p.snap('free');
    });
    await check('N 键入夜：从鹤身洇开，界面一同换色，操作签仍清楚', async () => {
      await p.press('n'); await p.until("FB.app.game.night", 3000);
      for (let i = 0; i < 9; i++) { for (const t of await p.eval(SEEN)) { assert.equal(t.solid, 1, t.name + ' 洇染途中底色透明'); assert.ok(t.contrast >= 7, t.name + ' 洇染途中对比度 ' + t.contrast.toFixed(1)); } await p.sleep(250); }
      await p.until("[...document.querySelectorAll('#hud .tag, #map, #slip, #ink')].every((e) => e.classList.contains('night'))", 9000);
      for (const t of await p.eval(SEEN)) { assert.equal(t.solid, 1); assert.ok(t.contrast >= 7, t.name + ' ' + t.contrast); }
      await p.snap('night');
    });
    await check('入画时，下一字的方向标在昼夜里都读得出，不压提示条，也不叠在字圈上', async () => {
      // 按给定的屏幕位置摆放目标：把下一字当作出现在 (x, y)，直接问界面怎么摆方向标
      const at = (x, y, hold) => p.eval(`(() => { const a = FB.app, c = a.stage.cam, real = c.project, G = a.game, q = G.target(); const el = document.querySelector('#arrow'), h = document.querySelector('#hint'); c.project = (X, Y, Z) => (X === -q.s && Y === q.y && Z === q.z ? { x: ${x}, y: ${y}, behind: false } : real(X, Y, Z)); const paused = G.paused;
        el.style.transition = 'none'; a.hud.frame(0, G); c.project = real; const n = el.lastElementChild, r = n.getBoundingClientRect(), b = h.getBoundingClientRect(), s = getComputedStyle(n), o = el.querySelector('canvas').getBoundingClientRect(); return { on: el.classList.contains('on'), shown: el.classList.contains('show'), text: n.textContent, fg: s.color, bg: s.backgroundColor, l: r.left, r: r.right, t: r.top, b: r.bottom, ox: o.left + o.width / 2, oy: o.top + o.height / 2, hint: h.classList.contains('show') ? { l: b.left, r: b.right, t: b.top, b: b.bottom } : null }; })()`);
      const lum = (c) => { const v = c.match(/[\d.]+/g).map(Number), f = (q) => ((q /= 255) <= 0.03928 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4); return 0.2126 * f(v[0]) + 0.7152 * f(v[1]) + 0.0722 * f(v[2]); };
      const legible = (r, tag) => { const a = lum(r.fg), b = lum(r.bg), c = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); assert.ok(c >= 7, `${tag} 距离的对比度 ${c.toFixed(1)}`); assert.match(r.text, /^\d+ 丈$/); };
      // 下一字是普通字，要偏离画卷六十丈，提示条才请人按 F 回去。直接推进游戏时间，不等软件渲染慢慢飞过去
      await p.eval('(() => { const G = FB.app.game; for (let i = 0; i < 1200 && Math.abs(G.crane.z) <= 62; i++) G.step(1 / 60, { x: 0, y: .3, boost: false }); })()');
      await p.until("document.querySelector('#hint').classList.contains('show')", 9000); const r = await at(480, 470); assert.ok(r.shown); legible(r, '夜');
      for (const y of [420, 470, 520, 560]) { const q = await at(480, y); assert.ok(q.hint, '提示条应当在'); assert.ok(q.r <= q.hint.l || q.l >= q.hint.r || q.b <= q.hint.t || q.t >= q.hint.b, `字圈在 y=${y} 时，距离标签压住提示条`); }
      for (const [x, y] of [[1025, 200], [1040, 330], [60, 300], [500, 700]]) { const q = await at(x, y); assert.equal(q.on, false); assert.ok(Math.hypot(q.ox - x, q.oy - y) > 44, `目标在 (${x}, ${y}) 时，方向标叠在字圈上`); }
      await p.press('n'); await p.until("!FB.app.game.night && [...document.querySelectorAll('#hud .tag, #arrow, #hint')].every((e) => !e.classList.contains('night'))", 12000); legible(await at(480, 470), '昼'); await p.press('n'); await p.until("FB.app.game.night && [...document.querySelectorAll('#hud .tag, #arrow, #hint')].every((e) => e.classList.contains('night'))", 12000);
    });
    await check('P 键停笔与继续', async () => {
      await p.press('p'); await p.until("FB.app.game.paused && !document.querySelector('#pause').hidden", 3000); const a = await p.state(); await p.sleep(500); const b = await p.state();
      assert.equal(a.time, b.time);
      await p.press('p'); await p.until("!FB.app.game.paused && document.querySelector('#pause').hidden", 3000);
    });
    await check('F 键展卷：回到长卷平面', async () => { await p.press('f'); await p.until("FB.app.game.mode === 'scroll' && !FB.app.game.aligning && FB.app.stage.cam.mix < .02", 20000); assert.equal((await p.state()).z, 0); });
    await check('墨尽后回车续飞，已得的字保留', async () => {
      const n = (await p.state()).n; await p.until("(() => { const G = FB.app.game; if (G.phase === 'fly') { G.grace = 0; G.ink = Math.min(G.ink, 1e-5); } return G.phase === 'dry' && !document.querySelector('#dry').hidden; })()", 15000);      // 贴着山水会回墨，所以一直压着
      await p.snap('dry');
      await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && document.querySelector('#dry').hidden", 4000); const s = await p.state();
      assert.ok(s.n >= n && n > 0); assert.ok(s.ink > 0.9);
    });
    await check('R 键从头展卷，页面没有重新加载', async () => {
      const born = await p.eval('__born'); await p.press('r'); await p.until('FB.app.game.count() === 0 && FB.app.game.time < 4', 6000);
      const s = await p.state(); assert.equal(s.phase, 'fly'); assert.equal(s.night, false); assert.equal(await p.eval('__born'), born);
      await p.until("document.querySelector('#count').textContent === '0'", 3000); assert.equal(await p.eval("document.querySelectorAll('#map .dots .got').length"), 0);
    });
    await check('鼠标点按钮与按键等效，点完空格仍是疾飞', async () => {
      const [x, y] = await p.eval("(() => { const r = document.querySelector('[data-act=mode]').getBoundingClientRect(); return [r.left + 40, r.top + 30]; })()");
      await p.until('document.getAnimations().every((a) => a.playState !== "running" || a.effect.target?.id !== "curtain")', 8000);
      await p.click(x, y); await p.until("FB.app.game.mode === 'free'", 3000);
      await p.down(' '); await p.until('FB.app.game.crane.boost', 3000); await p.up(' '); assert.equal((await p.state()).mode, 'free');
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async sound() {
    const p = await open({ width: 800, height: 600 }, 0.15); await p.press('Enter'); await p.until("FB.app.game.phase === 'fly'", 4000);
    await p.eval("FB.app.pilot = () => ({ x: 0, y: 0, boost: false }); setInterval(() => { const G = FB.app.game; G.ink = 1; G.grace = 2; G.crane.x = -1000; G.crane.y = 60; }, 40); null");
    await check('声音已启动且不削波', async () => {
      const r = await p.eval(`(async () => {
        const a = FB.app.audio, G = FB.app.game, ac = a.ctx, an = ac.createAnalyser(); an.fftSize = 32768; a.master.connect(an);
        const buf = new Float32Array(an.fftSize), out = { state: ac.state }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const peak = async (e) => { await wait(1500); if (e) a.play(e, G); await wait(650); an.getFloatTimeDomainData(buf); return buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0); };
        out.quiet = await peak(); out.glyph = await peak({ type: 'glyph', i: 2 }); out.line = await peak({ type: 'line' }); out.bump = await peak({ type: 'bump' }); out.night = await peak({ type: 'night', on: true });
        const c = G.crane; out.lamps = await peak({ type: 'lamps' }); out.toll = await peak({ type: 'toll', x: c.x - 90, y: 60, z: -40 }); out.echo = await peak({ type: 'echo', n: 2 }); out.gust = await peak({ type: 'gust' });
        a.mute(true); out.muted = await peak({ type: 'line' }); a.mute(false); return out;
      })()`);
      console.log('      峰值', Object.entries(r).map(([k, v]) => k + ' ' + (v.toFixed ? v.toFixed(3) : v)).join('，'));
      assert.equal(r.state, 'running'); for (const k of ['glyph', 'line', 'bump', 'night', 'lamps', 'toll', 'echo', 'gust']) assert.ok(r[k] > r.quiet * 1.3 && r[k] > 0.03 && r[k] < 0.99, k + ' ' + r[k]); assert.ok(r.muted < 0.002, '静音后仍有声 ' + r.muted);
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async mouse() {
    const p = await open({ width: 1280, height: 720 }, 0.3), W = 1280, H = 720;
    const move = (x, y, buttons = 0, timestamp) => p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons, timestamp });
    const press = (button, x, y) => p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons: { left: 1, right: 2, middle: 4 }[button], clickCount: 1 });
    const lift = (button, x, y) => p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: 1 });
    const wheel = (d) => p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 500, y: 300, deltaX: 0, deltaY: d });
    await check('点起笔按钮开始', async () => { await p.tap('#title .go'); await p.until("FB.app.game.phase === 'fly'", 5000); });
    await check('挪动鼠标即接管操纵，题签换成鼠标说法', async () => {
      const t = Date.now() / 1000;                                 // 写明每次挪动的时刻：软件渲染一帧可能超过半秒，靠真实间隔会被当成碰了一下
      await move(420, 420, 0, t); await move(420, 330, 0, t + .06); await move(420, 240, 0, t + .12); await p.until("FB.app.input.kind === 'mouse'", 3000);
      assert.match(await p.eval("document.querySelector('.tag.steer small').textContent"), /移动鼠标/); assert.equal(await p.eval("document.querySelector('.tag.ring kbd').textContent"), '右键');
    });
    await check('展卷时鹤朝光标的高度飞，到了便稳住', async () => {
      const off = '(() => { const a = FB.app, c = a.game.crane, q = a.stage.cam.project(c.x, c.y, c.z); return q.y; })()';
      await p.until(`Math.abs(${off} - 240) < 50`, 15000); await move(420, 480); await p.until(`Math.abs(${off} - 480) < 60`, 20000);
    });
    await check('按住左键疾飞，松开即止', async () => { await press('left', 420, 480); await p.until('FB.app.game.crane.boost', 4000); await lift('left', 420, 480); await p.until('!FB.app.game.crane.boost', 4000); });
    await check('光标停在按钮上时先平飞，好从容点选', async () => {
      const [x, y] = await p.at('[data-act=mode]'); await move(x, y); await p.until('FB.app.input.mouse === null', 3000);
      assert.deepEqual(await p.eval("(({ x, y }) => [x, y])(FB.app.input.read('scroll', { x: 800, y: 300, v: 40 }, innerWidth, innerHeight))"), [0, 0]); await move(420, 300);
    });
    await check('右键画圈，不弹出系统菜单', async () => {
      await p.eval(`(() => { const a = FB.app, G = a.game; window.__menu = null; addEventListener('contextmenu', (e) => { window.__menu = e.defaultPrevented; });
        G.grace = 6; for (const q of a.world.sights) { if (q.type === 'moon') continue; G.crane.x = -q.s + 27 - 22 * (282 - q.z) / 282; G.look(); const v = G.framed(q); if (!v) continue; G.crane.y = Math.max(16, Math.min(98, v.y)); G.crane.vy = 0; if (G.look() >= 0) break; } })()`);
      await p.until('FB.app.game.aim >= 0', 8000); await p.until("document.querySelector('#aim').classList.contains('show')", 4000); await p.snap('aim');
      await press('right', 420, 300); await lift('right', 420, 300); await p.until('FB.app.game.loop || FB.app.game.found.some(Boolean)', 4000); await p.until('FB.app.game.found.some(Boolean)', 9000);
      assert.notEqual(await p.eval('window.__menu'), false);
    });
    await check('按住左键疾飞的同时点右键，照样画圈，疾飞不断', async () => {
      await p.until('!FB.app.game.loop', 6000); await p.sleep(700); await press('left', 420, 300); await p.until('FB.app.game.crane.boost', 4000);
      await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 420, y: 300, button: 'right', buttons: 3, clickCount: 1 }); await p.until('FB.app.game.loop', 4000); await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 420, y: 300, button: 'right', buttons: 1, clickCount: 1 });
      await p.until('!FB.app.game.loop && FB.app.game.crane.boost', 9000); await lift('left', 420, 300); await p.until('!FB.app.game.crane.boost', 4000);
    });
    await check('滚轮向前入画，向后展卷，各翻一次', async () => {
      await p.until('!FB.app.game.loop', 6000); await wheel(-120); await p.until("FB.app.game.mode === 'free' && FB.app.stage.cam.mix > .95", 15000);
      const c = await p.eval('FB.app.game.crane.yaw'); await move(W * 0.86, H * 0.46); await p.until(`Math.abs(FB.app.game.crane.yaw - ${c}) > .25`, 9000); assert.equal(await p.eval("document.querySelector('#stick').classList.contains('show')"), true); await p.snap('mouse-free');
      await move(W / 2, H * 0.46); await p.sleep(900); await wheel(120); await p.until("FB.app.game.mode === 'scroll' && !FB.app.game.aligning", 20000);
    });
    await check('中键换昼夜', async () => { const n = (await p.state()).night; await press('middle', 420, 300); await lift('middle', 420, 300); await p.until(`FB.app.game.night === ${!n}`, 4000); });
    await check('再按方向键，操纵权交还键盘', async () => { await p.press('ArrowUp'); await p.until("FB.app.input.kind === 'key'", 3000); assert.match(await p.eval("document.querySelector('.tag.steer small').textContent"), /上下键/); });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async pad() {
    const p = await open({ width: 1280, height: 720, inject: "window.__pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: (n, o) => { window.__buzz = o; return Promise.resolve(); } } }; navigator.getGamepads = () => [window.__pad, null, null, null];" }, 0.25);
    const hold = (i, v) => p.eval(`__pad.buttons[${i}].pressed = ${v}; null`), axis = (x, y) => p.eval(`__pad.axes[0] = ${x}; __pad.axes[1] = ${y}; null`), kbd = (sel) => p.eval(`document.querySelector(${JSON.stringify(sel)} + ' kbd').textContent`);
    const hit = async (i, cond, ms = 9000) => { await hold(i, true); await p.until(cond, ms); await hold(i, false); await p.sleep(250); };
    await check('题签页：左右选卷，A 起笔，按键标注换成手柄的', async () => {
      await hit(15, "FB.app.world.scroll.id === 'jiangxue'", 30000); await p.settle(); assert.equal(await kbd('#title .go'), 'A'); assert.equal(await kbd('#title .alt'), 'X');
      await hit(14, "FB.app.world.scroll.id === 'baidi'", 30000); await p.settle(); await hit(0, "FB.app.game.phase === 'fly'");
    });
    await check('左摇杆升降，A 疾飞', async () => {
      const y = (await p.state()).y; await axis(0, -1); await p.until(`FB.app.game.crane.y > ${y + 5}`, 8000); await axis(0, 0); assert.match(await p.eval("document.querySelector('.tag.steer small').textContent"), /左摇杆/);
      await hold(0, true); await p.until('FB.app.game.crane.boost', 4000); await hold(0, false); await p.until('!FB.app.game.crane.boost', 4000);
    });
    await check('取字时手柄轻震', async () => { await p.eval('(() => { const q = FB.app.world.glyphs[1], c = FB.app.game.crane; c.x = -q.s + 12; c.y = q.y; c.vy = 0; FB.app.game.grace = 2; })()'); await p.until('FB.app.game.got[1] && window.__buzz', 8000); });
    await check('Y 入画与展卷，LB 昼夜，X 画圈', async () => {
      await hit(3, "FB.app.game.mode === 'free' && FB.app.stage.cam.mix > .9", 15000); await axis(1, 0); const c = await p.eval('FB.app.game.crane.yaw'); await p.until(`Math.abs(FB.app.game.crane.yaw - ${c}) > .25`, 8000); await axis(0, 0);
      await hit(3, "FB.app.game.mode === 'scroll' && !FB.app.game.aligning", 20000); await hit(4, 'FB.app.game.night'); await p.eval('FB.app.game.ink = 1; null'); await hit(2, 'FB.app.game.loop || FB.app.game.ink < .985');
    });
    await check('Start 停笔，A 继续，Back 重来', async () => {
      await hit(9, 'FB.app.game.paused'); assert.equal(await kbd('#pause .alt'), 'Back'); await hit(0, '!FB.app.game.paused'); await hit(8, 'FB.app.game.count() === 0 && FB.app.game.time < 6', 9000);
    });
    await check('收卷页：X 看印谱，Y 换山势接着飞', async () => {
      await p.settle(); await p.eval('(() => { const G = FB.app.game; if (G.mode === "free") G.toggleMode(); G.grace = 9; G.crane.x = -(FB.app.world.L - 3); G.crane.y = 60; })()'); await p.until("!document.querySelector('#end').hidden", 15000); await p.sleep(1200);
      assert.equal(await kbd('#end .go'), 'A'); assert.equal(await kbd('#end [data-act=shape]'), 'Y'); assert.equal(await kbd('#end [data-act=shelf]'), 'B');
      await hit(2, "!document.querySelector('#album').hidden"); await hit(2, "document.querySelector('#album').hidden"); await hit(3, "FB.app.world.scroll.shape !== undefined && FB.app.game.phase === 'fly'", 20000);
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async shelf() {
    const p = await open({ width: 1280, height: 720, store: { log: { runs: 2, chars: 40, full: ['baidi'], shapes: [], seals: { chucheng: 1, quanbi: 2 } }, best: { baidi: { count: 28, time: 99, grade: '神品', score: 15000, tier: 3, sights: 4 } } } }, 0.2);
    const now = () => p.eval("[...document.querySelectorAll('#shelf .strip.now b')].map((e) => e.textContent)"), born = await p.eval('__born'), today = await p.eval('FB.dayOf(new Date())');
    await check('三卷三种山势并排挂着，写过的盖着品第', async () => {
      assert.deepEqual(await p.eval("[...document.querySelectorAll('#shelf .strip b')].map((e) => e.textContent)"), ['早发白帝城', '江雪', '枫桥夜泊', '原本', '今日', '另换']); assert.deepEqual(await now(), ['早发白帝城', '原本']);
      assert.equal(await p.eval("document.querySelector('#shelf .strip i').textContent"), '神品'); assert.match(await p.eval("document.querySelector('#title .best').textContent"), /15,000/);
    });
    await check('点签条换到《江雪》：题签、诗签、缩图、雪一起换', async () => {
      await p.tap('#shelf .scrolls .strip:nth-child(2)'); await p.until("FB.app.world.scroll.id === 'jiangxue'", 20000); await p.settle();
      assert.deepEqual(await now(), ['江雪', '原本']); assert.match(await p.eval("document.querySelector('#title .intro').textContent"), /二十个朱圈.*柳宗元《江雪》/s); assert.equal(await p.eval("document.querySelectorAll('#map .dots i').length"), 20); assert.match(await p.eval("document.querySelector('#slip').textContent"), /20/);
    });
    await check('方向键换卷，连按两下就走两格；《枫桥夜泊》一打开便是夜', async () => { await p.press('ArrowLeft'); await p.press('ArrowLeft'); await p.until("FB.app.world.scroll.id === 'fengqiao'", 25000); await p.settle(); assert.equal((await p.state()).night, true); });
    await check('V 换成今日山势，再按另换一种，点“原本”换回', async () => {
      const spots = 'FB.app.world.glyphs.map((q) => q.s | 0).join()', a = await p.eval(spots);
      await p.press('v'); await p.until(`FB.app.world.scroll.shape === ${today}`, 20000); await p.settle(); assert.deepEqual(await now(), ['枫桥夜泊', '今日']); assert.notEqual(await p.eval(spots), a);
      await p.press('v'); await p.until(`FB.app.world.scroll.shape !== ${today}`, 20000); await p.settle(); assert.deepEqual(await now(), ['枫桥夜泊', '另换']); assert.ok(await p.eval("document.querySelector('#shelf .strip.now small') !== null"));
      await p.tap('#shelf .shapes .strip'); await p.until('FB.app.world.scroll.shape === undefined', 20000); await p.settle(); assert.equal(await p.eval(spots), a);
    });
    await check('Y 开合印谱；开着时空格与 Esc 只合上，不起飞', async () => {
      for (const k of ['y', ' ', 'Escape']) { await p.press('y'); await p.until("!document.querySelector('#album').hidden", 3000); await p.eval('document.activeElement.blur(); null'); await p.press(k); await p.until("document.querySelector('#album').hidden", 3000); assert.equal((await p.state()).phase, 'title'); }
      await p.press('y'); assert.equal(await p.eval("document.querySelectorAll('#album li.got').length"), 2); assert.equal(await p.eval("document.querySelectorAll('#album .inks button:not(:disabled)').length"), 2);
    });
    await check('印谱里的墨样随昼夜换色', async () => {
      const ink = "(() => { const c = document.querySelector('#album .inks canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let v = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { v += d[i] + d[i + 1] + d[i + 2]; n++; } return v / n / 3; })()";
      // 合上、换昼夜、再打开，三下落在同一帧里：打开时界面还没换色，墨样也得随后跟上
      const turn = (to) => p.eval("(() => { for (const code of ['KeyY', 'KeyN', 'KeyY']) for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code, key: code[3].toLowerCase(), bubbles: true, cancelable: true })); })()").then(() => p.until(`FB.app.game.night === ${to} && !document.querySelector('#album').hidden && document.querySelector('#album').classList.contains('${to ? 'night' : 'day'}')`, 12000));
      const n = await p.eval('FB.app.game.night'), a = await p.eval(ink); await turn(!n); const b = await p.eval(ink); console.log('      松烟', a.toFixed(0), '→', b.toFixed(0));
      assert.ok((n ? a - b : b - a) > 90, `${a} → ${b}`); await turn(n); assert.ok(Math.abs(await p.eval(ink) - a) < 2, '换回来颜色不对');
    });
    await check('换用得来的墨色，并记住', async () => {
      await p.sleep(500); await p.tap('#album .inks button:nth-child(2)'); await p.until("JSON.parse(localStorage.getItem('feibai.ink')) === 'zhusha'", 3000);
      assert.equal(await p.eval("document.querySelector('#album .inks button[aria-checked=true] span').textContent"), '朱砂'); await p.press('y'); await p.until("document.querySelector('#album').hidden", 3000);
    });
    await check('印谱刚合上的那一刻按回车，是起笔，不是再打开印谱', async () => {
      const r = await p.eval("(() => { const a = FB.app; a.hud.album(true); document.querySelector('#album .go').focus(); a.hud.album(false); const e = new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return [e.defaultPrevented, a.game.phase]; })()");
      assert.deepEqual(r, [true, 'fly']); await p.press('p'); await p.until('FB.app.game.paused', 3000); await p.press('t'); await p.until("FB.app.game.phase === 'title'", 20000); await p.settle();
    });
    await check('飞到一半停笔，T 回到题签页，仍是这一卷；页面从未重新加载', async () => {
      await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && FB.app.game.time > .5", 9000); await p.press('t'); await p.sleep(300); assert.equal((await p.state()).phase, 'fly', '飞着时 T 不起作用');
      await p.press('p'); await p.until('FB.app.game.paused', 3000); await p.press('t'); await p.until("FB.app.game.phase === 'title'", 20000); assert.equal(await p.eval('FB.app.world.scroll.id'), 'fengqiao'); assert.equal(await p.eval('__born'), born);
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async sizes() {
    const p = await open({ width: 1280, height: 720, store: { track: null } }, 0.12);
    const box = (list) => p.eval(`${JSON.stringify(list)}.flatMap((s) => [...document.querySelectorAll(s)].map((e, i) => { const r = e.getBoundingClientRect(); return { n: s + (i ? '#' + i : ''), l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }; }).filter((q) => q.w))`);
    const apart = (list, tag) => { for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; assert.ok(a.r <= b.l + 1 || b.r <= a.l + 1 || a.b <= b.t + 1 || b.b <= a.t + 1, `${tag}：${a.n} 压住 ${b.n}`); } };
    const inside = (list, o, tag) => { for (const q of list) assert.ok(q.l >= o.l - 1 && q.t >= o.t - 1 && q.r <= o.r + 1 && q.b <= o.b + 1, `${tag}：${q.n} 出界 ${[q.l, q.t, q.r, q.b].map(Math.round)} / ${[o.l, o.t, o.r, o.b].map(Math.round)}`); };
    const SIZES = [[1280, 720], [1366, 768], [1536, 864], [1920, 1080], [2560, 1440], [3440, 1440]], view = ([w, h]) => ({ l: 0, t: 0, r: w, b: h }), each = async (fn) => { for (const z of SIZES) { await p.size(...z); await p.until(`innerWidth === ${z[0]} && innerHeight === ${z[1]}`, 5000); await p.sleep(350); await fn(z, z.join('×')); } await p.size(1280, 720); await p.until('innerWidth === 1280', 5000); await p.sleep(600); };
    await p.eval("(() => { const b = document.querySelector('#title .best'); b.hidden = false; b.textContent = '旧卷最好：逸品，29,095分。'; })()");
    await check('题签页：签条不压面板，面板里的字与按钮都在面板内', async () => each(async (z, n) => {
      const [panel] = await box(['#title']); apart([...(await box(['#shelf .strip', '#shelf .head'])), panel], n); const all = await box(['#title h1 canvas', '#title .intro', '#title .start']); inside(all, { ...panel, l: panel.l + 34 }, n); apart(all, n); inside(await box(['#tags .tag', '#tools .tag', '#map']), view(z), n);
    }));
    await check('印谱完整可见', async () => { await p.eval('FB.app.hud.album(true); null'); await each(async (z, n) => inside(await box(['#album', '#album li', '#album .inks button', '#album .go']), view(z), n)); await p.eval('FB.app.hud.album(false); null'); });
    await check('飞行中：操作签、缩图、诗签、墨条互不重叠，旧迹签出现时也一样', async () => {
      await p.press('Enter'); await p.until("FB.app.game.phase === 'fly'", 15000); await p.eval('FB.app.game.pause(true); null');
      for (const has of [false, true]) { await p.eval(`FB.app.hud.ghost(${has}, true); null`); await each(async (z, n) => { const l = await box(['#tags .tag', '#tools .tag', '#map', '#slip', '#ink']); inside(l, view(z), n); apart(l, n); }); }
      await each(async (z, n) => { inside(await box(['#pause', '#pause button']), view(z), n); const b = await box(['#pause button']); assert.ok(b.every((q) => Math.abs(q.t - b[0].t) < 2), n + '：停笔卡片的按钮折成了两行'); }); await p.eval('FB.app.game.pause(false); null');
    });
    await check('收卷页：不用滚动就能看到全部成绩与按钮', async () => {
      await p.eval('(() => { const G = FB.app.game; G.grace = 9; G.crane.x = -(FB.app.world.L - 3); G.crane.y = 60; })()'); await p.until("!document.querySelector('#end').hidden", 20000); await p.sleep(1500);
      await each(async (z, n) => { const l = await box(['.record', '.verse', '.verdict .top', '.verdict dl', '.verdict .note', '.won', '.verdict .row']); inside(l, view(z), n); apart(l, n); });
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async legible() {
    const p = await open({ width: 1366, height: 768, store: { log: { runs: 1, chars: 28, full: ['baidi'], shapes: [], seals: { quanbi: 1 } } } }, 0.1); let total = 0;
    const read = async (tag) => { const t = await p.eval(TEXTS); total += t.length; const bad = t.filter((q) => q.c < 4.5).map((q) => `${tag}「${q.text}」(${q.at}) ${q.c.toFixed(1)}`); assert.ok(t.length > 5, tag + ' 没有读到文字'); assert.deepEqual(bad, []); };
    const turn = async (night) => { if ((await p.state()).night !== night) await p.eval('FB.app.game.toggleNight(); null'); await p.until(`[...document.querySelectorAll('#hud .tag, #map, #slip, #ink')].every((e) => e.classList.contains('night') === ${night}) && !FB.app.stage.front()`, 40000); await p.sleep(350); };
    const both = async (tag, show, hide) => { for (const night of [false, true]) { await turn(night); if (show) await show(); await read(tag + (night ? '·夜' : '·昼')); if (hide) await hide(); } };
    await check('题签页与印谱', async () => { await both('题签'); await p.press('y'); await p.sleep(400); await read('印谱·夜'); await p.press('y'); await p.press('n'); await p.until("!FB.app.stage.front() && !document.querySelector('#title').classList.contains('night')", 40000); await p.press('y'); await p.sleep(400); await read('印谱·昼'); await p.press('y'); });
    await check('展卷飞行：字样、提示、得分、佳景名、停笔、墨尽', async () => {
      await p.press('Enter'); await p.until("FB.app.game.phase === 'fly'", 9000);
      const busy = `(() => { const a = FB.app, G = a.game, w = a.world, e = (o) => a.hud.handle(o, G); G.ink = 1; G.grace = 9; G.crane.x = -600; G.crane.y = 60; G.crane.vy = 0; a.hud.callout('白帝晨云', '第一句　朝辞白帝彩云间', 9); document.querySelector('#aim').classList.add('show'); document.querySelector('#lead').classList.add('show'); document.querySelector('#streak').classList.add('show'); e({ type: 'skim', kind: 'wall', points: 24, n: 1 }); e({ type: 'bump', lost: 1, x: G.crane.x, y: 60, z: 0 }); })()`;
      await p.eval(busy); await both('展卷'); await p.eval(busy); await read('展卷·夜，字样都在');
      const pause = async () => { await p.press('p'); await p.sleep(450); }; await both('停笔', pause, pause);
      await both('墨尽', async () => { await p.until("(() => { const G = FB.app.game; if (G.phase === 'fly') { G.grace = 0; G.ink = Math.min(G.ink, 1e-5); } return !document.querySelector('#dry').hidden; })()", 15000); await p.sleep(500); }, async () => { await p.press('Enter'); await p.until("FB.app.game.phase === 'fly'", 9000); });
    });
    await check('入画飞行', async () => { await p.until("FB.app.game.phase === 'fly'", 9000); await p.press('f'); await p.until("FB.app.game.mode === 'free' && FB.app.stage.cam.mix > .9", 20000); await p.eval('FB.app.game.grace = 9; null'); await both('入画'); });
    await check('收卷页', async () => { await p.eval("if (FB.app.game.mode === 'free') FB.app.game.toggleMode(); null"); await p.until("FB.app.game.mode === 'scroll' && !FB.app.game.aligning", 20000);
      await both('收卷', async () => { await p.eval("(() => { const G = FB.app.game; G.grace = 9; G.ink = 1; G.crane.x = -(FB.app.world.L - 3); G.crane.y = 60; })()"); await p.until("!document.querySelector('#end').hidden", 20000); await p.sleep(1800); }, async () => { await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && document.querySelector('#end').hidden", 15000); await p.settle(); }); });
    await check('控制台没有错误', async () => { console.log('      共量了', total, '段文字'); assert.deepEqual(p.clean(), []); });
    await p.close();
  },

  async states() {
    await check('没有 WebGL2 时说明原因，不留空白', async () => {
      const p = await open({ width: 1000, height: 640, raw: true, inject: "const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); };" }); let t = '';
      for (let i = 0; i < 60 && !t; i++) { await p.sleep(200); t = await p.eval("document.querySelector('#fail') && !document.querySelector('#fail').hidden ? document.querySelector('#fail p').textContent : ''").catch(() => ''); }
      assert.match(t, /WebGL2/); await p.snap('no-webgl'); await p.close();
    });
    await check('禁用本机存储、系统要求减弱动态时，照样能开始、能重来', async () => {
      const p = await open({ width: 1000, height: 640, media: [{ name: 'prefers-reduced-motion', value: 'reduce' }], inject: "Storage.prototype.getItem = Storage.prototype.setItem = Storage.prototype.removeItem = () => { throw new Error('禁用'); };" }, 0.2);
      await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && FB.app.game.time > .3", 8000); await p.press('n'); await p.until('FB.app.game.night', 4000); await p.press('r'); await p.until('FB.app.game.time < 3 && !FB.app.game.night', 8000); assert.deepEqual(p.clean(), []); await p.close();
    });
    const p = await open({ width: 1280, height: 720 }, 0.3); await p.press('Enter'); await p.until("FB.app.game.phase === 'fly'", 5000);
    await check('切走标签页自动停笔，窗口失焦时松开所有键', async () => {
      await p.down(' '); await p.until('FB.app.game.crane.boost', 4000); await p.eval("dispatchEvent(new Event('blur')); null"); await p.until('!FB.app.game.crane.boost', 4000); await p.up(' ');
      await p.eval("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; null"); await p.until('FB.app.game.paused', 3000); await p.press('p'); await p.until('!FB.app.game.paused', 3000);
    });
    await check('显卡吃力时只把山水画粗些，画布仍与屏幕像素一一对应，界面文字不受影响', async () => {
      await p.eval('FB.app.scale = 1; FB.app.lockScale = false; null'); await p.until('FB.app.scale < .8', 60000); const r = await p.eval("[FB.app.scale, document.querySelector('#scene').width, innerWidth, getComputedStyle(document.querySelector('.tag b')).fontSize]");
      console.log('      降到', r[0].toFixed(2)); assert.ok(r[0] >= 0.45, '一步就降过了头'); assert.equal(r[1], r[2]); assert.equal(r[3], '20px');
    });
    await check('昼夜交界洇染到一半时再按 N，能原路收回', async () => {
      await p.eval('FB.app.lockScale = true; FB.app.scale = .3; null'); await p.press('n'); await p.until('FB.app.game.night', 3000); await p.sleep(500); await p.press('n'); await p.until('!FB.app.game.night', 3000); await p.until("[...document.querySelectorAll('#hud .tag, #map, #slip, #ink')].every((e) => !e.classList.contains('night'))", 12000);
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  // 鹤是主角：山水为了流畅可以降分辨率，鹤、笔迹与字圈始终按屏幕像素画
  async crane() {
    // 同一帧有鹤、无鹤各画一遍，相差的地方就是鹤；只在那里数黑白分明的边
    const shot = `(scale) => {
      const a = FB.app, st = a.stage, R = st.renderer, G = a.game, d = Math.min(devicePixelRatio, 2), W = Math.round(innerWidth * d), H = Math.round(innerHeight * d); a.scale = R.scale = scale; if (FB.layers) Object.assign(R, FB.layers(scale)); st.resize(innerWidth, innerHeight, d);
      const src = document.querySelector('#scene'), q = st.cam.project(G.crane.x, G.crane.y, G.crane.z), r = G.mode === 'free' ? [200, 110] : [90, 70], l = Math.round((q.x - r[0]) * d), t = Math.round((q.y - r[1]) * d), w = r[0] * 2 * d, h = r[1] * 2 * d, real = R.frame;
      const take = (bare) => {
        R.frame = (v) => real(bare ? { ...v, cranes: [] } : v); st.draw(G); R.frame = real;
        const out = document.createElement('canvas'); out.width = W; out.height = H; const x = out.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, W, H);                                    // 与浏览器把画布铺满窗口是一回事
        const px = x.getImageData(l, t, w, h).data, lum = new Float32Array(w * h); for (let i = 0; i < lum.length; i++) lum[i] = (px[i * 4] * .3 + px[i * 4 + 1] * .59 + px[i * 4 + 2] * .11) / 255; return lum;
      };
      const lum = take(false), bare = take(true); let e = 0, n = 0;
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const k = j * w + i; if (Math.abs(lum[k] - bare[k]) < .08) continue; n++; const gx = lum[k + 1] - lum[k], gy = lum[k + w] - lum[k]; e += gx * gx + gy * gy; }
      return { e, n, w: src.width, h: src.height, W, H };
    }`;
    await Promise.all([['普通屏', { width: 1100, height: 620 }], ['高分屏', { width: 760, height: 480, dpr: 2 }]].map(async ([name, opt]) => {
      const p = await open(opt, 0.12); await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && FB.app.game.time > .3", 20000);
      await p.eval(`window.__shot = ${shot}; window.__fly = (free) => { const a = FB.app, G = a.game; G.grace = 99; if ((G.mode === 'free') !== free) G.toggleMode(); for (let i = 0; i < 150; i++) { G.step(1 / 60, { x: 0, y: G.crane.y < 60 ? .5 : 0, boost: false }); a.stage.update(1 / 60, G, { top: 0, bottom: 0 }); } G.takeEvents(); a.hold = true; }; null`);
      for (const free of [false, true]) await check(`${name}${free ? '入画' : '展卷'}：山水降到 45% 分辨率，鹤一样清楚`, async () => {
        const r = await p.eval(`(() => { __fly(${free}); const a = __shot(1), b = __shot(.45); FB.app.scale = .12; return [a, b]; })()`), [a, b] = r, keep = b.e / a.e;
        console.log(`      画布 ${b.w}×${b.h}，屏幕 ${b.W}×${b.H}，清晰度保留 ${(keep * 100).toFixed(0)}%`);
        assert.ok(a.n > 500, '没有拍到鹤，只有 ' + a.n + ' 个像素'); assert.deepEqual([b.w, b.h], [b.W, b.H], '画布应与屏幕像素一一对应'); assert.ok(keep > 0.85 && keep < 1.2, '清晰度只剩 ' + keep.toFixed(2));
      });
      // 鹤画在一张反复使用的小画幅里：不论上一只画得多大多小，这一只都该一模一样；飞行中也不该重新申请显存，那会卡一下
      await check(name + '：鹤的四周不留上一帧的残线', async () => {
        const n = await p.eval(`(() => {
          __fly(false); const a = FB.app, st = a.stage, R = st.renderer, gl = R.gl, cv = gl.canvas, real = R.frame; let V = null; R.frame = (v) => { V = v; real(v); }; st.draw(a.game); R.frame = real;
          const own = V.cranes[0], base = own.c, big = Float32Array.from(base.data), step = big.length / base.count, mid = [0, 1, 2].map((k) => { let t = 0; for (let i = k; i < big.length; i += step) t += big[i]; return t / base.count; });
          const sized = (f) => { const o = Float32Array.from(big); for (let i = 0; i < o.length; i += step) for (let k = 0; k < 3; k++) o[i + k] = mid[k] + (o[i + k] - mid[k]) * f; return o; };
          const draw = (c) => { real({ ...V, cranes: [{ ...own, c }] }); const b = new Uint8Array(cv.width * cv.height * 4); gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
          let fresh = 0; for (const k of ['texImage2D', 'renderbufferStorageMultisample']) { const f = gl[k].bind(gl); gl[k] = (...q) => { fresh++; return f(...q); }; }
          const c = { ...base }, at = (f) => { c.data = sized(f); return draw(c); }; at(.4); const A = at(1); at(1.7); const B = at(1); delete gl.texImage2D; delete gl.renderbufferStorageMultisample; let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 6) n++;
          a.scale = .12; return [n, fresh];
        })()`);
        assert.equal(n[0], 0, n[0] + ' 个像素不同'); assert.equal(n[1], 0, '重新申请了 ' + n[1] + ' 次显存');
      });
      await check(name + '：控制台没有错误', async () => assert.deepEqual(p.clean(), []));
      await p.close();
    }));
  },

  // 笔迹：与四倍精度画出来再缩小的标准比，细丝不该断成一串点，墨也不该变淡或变浓
  async stroke() {
    const p = await open({ width: 720, height: 405 }, 0.12); await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && FB.app.game.time > .3", 20000); await p.eval('window.requestAnimationFrame = () => 0; null');
    for (const [free, night] of [[false, false], [true, false], [false, true]]) await check((free ? '入画' : '展卷') + (night ? '夜里' : '白天') + '：笔迹的细丝不断成点', async () => {
      const r = await p.eval(`(() => {
        const a = FB.app, G = a.game, st = a.stage, R = st.renderer, gl = R.gl, cv = gl.canvas, c = G.crane, real = R.frame, W = 720, H = 405; G.restart(); if (${free}) G.toggleMode(); if (G.night !== ${night}) G.toggleNight();
        for (let i = 1; i <= 400; i++) { G.grace = 9; G.ink = .9; G.step(1 / 60, { x: Math.sin(i * .02) * .5, y: c.y < 56 ? .5 : c.y > 66 ? -.5 : Math.sin(i * .031) * .4, boost: false }); for (const e of G.takeEvents()) st.handle(e, G); st.update(1 / 60, G, { top: 0, bottom: 0 }); }
        Object.assign(R, { scale: .2, fine: 1 });
        const take = (k, ink) => {
          st.resize(W, H, k); st.update(0, G, { top: 0, bottom: 0 }); R.frame = (v) => real(ink ? v : { ...v, trail: { data: v.trail.data, count: 0 } }); st.draw(G); R.frame = real;
          const w = cv.width, h = cv.height, b = new Uint8Array(w * h * 4), o = new Float32Array(W * H * 3); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); if (w !== W * k) throw new Error('画布宽 ' + w);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y / k | 0) * W + (x / k | 0)) * 3, j = (y * w + x) * 4; for (let q = 0; q < 3; q++) o[i + q] += b[j + q] / (k * k); } return o;
        };
        const only = (k) => { const A = take(k, true), B = take(k, false); return A.map((v, i) => v - B[i]); }, F = only(4), N = only(1); let n = 0, far = 0, s = 0, inkN = 0, inkF = 0;
        for (let i = 0; i < F.length; i += 3) { const f = Math.abs(F[i]) + Math.abs(F[i + 1]) + Math.abs(F[i + 2]), g = Math.abs(N[i]) + Math.abs(N[i + 1]) + Math.abs(N[i + 2]); if (f < 18 && g < 18) continue; const e = Math.abs(N[i] - F[i]) + Math.abs(N[i + 1] - F[i + 1]) + Math.abs(N[i + 2] - F[i + 2]); n++; s += e * e / 9; if (e > 90) far++; inkN += g; inkF += f; }
        Object.assign(R, FB.layers(.12)); return { n, far: far / n, rms: Math.sqrt(s / n), ink: inkN / inkF };
      })()`);
      console.log(`      笔迹 ${r.n} 个像素：差得多的 ${(r.far * 100).toFixed(1)}%，均方根 ${r.rms.toFixed(1)}，墨量比 ${r.ink.toFixed(2)}`); assert.ok(r.n > 400, '没有拍到笔迹'); assert.ok(r.far < .02, '细丝断开'); assert.ok(r.rms < 10); assert.ok(Math.abs(r.ink - 1) < .08, '墨量不对');
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async layers() {
    // 山体换成只记数的着色器，逐层累加：读出来的就是每个像素算了几遍。被挡住的山、山的背面都不该算
    const p = await open({ width: 960, height: 540 }, 0.12); await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && FB.app.game.time > .3", 20000);
    const r = await p.eval(`(() => {
      const a = FB.app, G = a.game, st = a.stage, R = st.renderer, gl = R.gl, out = {}, own = ['drawArrays', 'drawArraysInstanced', 'drawElementsInstanced', 'blitFramebuffer'];
      const make = (type, src) => { const q = gl.createShader(type); gl.shaderSource(q, src); gl.compileShader(q); return q; }, pr = gl.createProgram();
      gl.attachShader(pr, make(gl.VERTEX_SHADER, FB.shaders.peak[0])); gl.attachShader(pr, make(gl.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float; out vec4 o; void main() { o = vec4(8. / 255.); }')); gl.linkProgram(pr); gl.uniformBlockBinding(pr, gl.getUniformBlockIndex(pr, 'Frame'), 0);
      const count = () => {
        const real = gl.drawElementsInstanced.bind(gl), blit = gl.blitFramebuffer.bind(gl); let fresh = true, got = null;
        gl.drawArrays = gl.drawArraysInstanced = () => {};
        gl.drawElementsInstanced = (...q) => { if (fresh) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); fresh = false; } const was = gl.getParameter(gl.CURRENT_PROGRAM); gl.useProgram(pr); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); real(...q); gl.disable(gl.BLEND); gl.useProgram(was); };
        gl.blitFramebuffer = (...q) => { blit(...q); if (got) return; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)); const b = new Uint8Array(q[2] * q[3] * 4); gl.readPixels(0, 0, q[2], q[3], gl.RGBA, gl.UNSIGNED_BYTE, b); let sum = 0, land = 0; for (let i = 0; i < b.length; i += 4) { sum += b[i] / 8; if (b[i] > 3) land++; } got = { times: sum / land, land: land / (q[2] * q[3]) }; };
        st.draw(G); for (const k of own) delete gl[k]; return got;
      };
      a.scale = R.scale = .5; if (FB.layers) Object.assign(R, FB.layers(.5)); st.resize(innerWidth, innerHeight, 1); G.grace = 1e3;
      for (const free of [false, true]) { if ((G.mode === 'free') !== free) G.toggleMode(); for (const s of [300, 700, 1200]) { G.crane.x = -s; for (let i = 0; i < 90; i++) { G.step(1 / 60, { x: 0, y: G.crane.y < 60 ? .5 : 0, boost: false }); st.update(1 / 60, G, { top: 0, bottom: 0 }); } out[(free ? '入画 ' : '展卷 ') + s] = count(); } }
      G.takeEvents(); a.scale = .12; return out;
    })()`);
    await check('看得见的山，每个像素平均只算一遍多一点', async () => {
      for (const [k, v] of Object.entries(r)) { console.log(`      ${k}：山占画面 ${(v.land * 100).toFixed(0)}%，每个像素算 ${v.times.toFixed(2)} 遍`); }
      for (const [k, v] of Object.entries(r)) { assert.ok(v.land > .2, k + ' 没有拍到山'); assert.ok(v.times < 1.5, k + ' 每个像素算了 ' + v.times.toFixed(2) + ' 遍'); }
    });
    // 同一帧里，每次跳过一种着色器再画：少了它画面若没有变化，说明这一层其实没画出来
    const NAMES = { back: '天与江', peak: '山', sprite: '树与楼阁', mist: '云雾', wind: '长风', trail: '笔迹', thread: '牵丝', ring: '字圈', mote: '花瓣', crane: '鹤', tile: '鹤落纸', post: '落纸' };
    for (const free of [false, true]) await check((free ? '入画' : '展卷') + '：每一层都画出来了', async () => {
      const n = await p.eval(`(() => {
        const a = FB.app, G = a.game, st = a.stage, R = st.renderer, gl = R.gl, c = gl.canvas, name = new Map(), own = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'useProgram', 'clear'];
        const label = (q) => { if (!name.has(q)) { const src = gl.getAttachedShaders(q).map((h) => gl.getShaderSource(h)); name.set(q, Object.keys(FB.shaders).find((k) => src.includes(FB.shaders[k][1]))); } return name.get(q); };
        const at = ${free} ? 330 : -a.world.winds[0].pts[0] - 60; R.tint(new Float32Array(st.tint.length).fill(1));                                       // 展卷时停在长风边上；全卷设色，花瓣才飘出来
        if ((G.mode === 'free') !== ${free}) G.toggleMode(); G.crane.x = -at; G.crane.z = 0; for (let i = 0; i < 200; i++) { G.step(1 / 60, { x: 0, y: G.crane.y < 60 ? .5 : 0, boost: false }); st.update(1 / 60, G, { top: 0, bottom: 0 }); } G.takeEvents(); G.crane.boost = false;
        a.scale = R.scale = .5; Object.assign(R, FB.layers(.5)); st.resize(innerWidth, innerHeight, 1);
        const real = Object.fromEntries(own.map((k) => [k, gl[k].bind(gl)])), take = (skip) => {
          let now = '', first = true; gl.clear = (m) => { if (first) { gl.clearColor(1, 0, 1, 1); m |= gl.COLOR_BUFFER_BIT; first = false; } real.clear(m); };                  // 先涂成洋红，免得留着上一帧的画面
          gl.useProgram = (q) => { now = label(q); real.useProgram(q); }; for (const k of own.slice(0, 4)) gl[k] = (...q) => { if (now !== skip) real[k](...q); };
          st.draw(G); for (const k of own) delete gl[k]; const b = new Uint8Array(c.width * c.height * 4); gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, b); return b;
        };
        const cover = (x, y) => { let n = 0; for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 24) n++; return n; };
        take(''); const full = take(''), out = {}; for (const k of ${JSON.stringify(Object.keys(NAMES))}) out[k] = cover(full, take(k)); a.scale = .12; return out;
      })()`);
      console.log('      去掉后变化的像素：' + Object.entries(NAMES).map(([k, v]) => v + ' ' + n[k]).join('，'));
      const gone = Object.keys(NAMES).filter((k) => !(n[k] > (k === 'mote' ? 8 : 60))); assert.deepEqual(gone.map((k) => NAMES[k]), [], '没有画出来的');
    });
    // 同一帧里，把最后一步“落纸”换成另一种写法再画一遍，取回像素当标准来比
    await p.eval(`window.__post = (...edits) => {
      const st = FB.app.stage, gl = st.renderer.gl, use = gl.useProgram.bind(gl), src = FB.shaders.post[1]; let s = src; for (const [a, b] of edits) { const t = s.replace(a, b); if (t === s) throw new Error('着色器里找不到 ' + a); s = t; }
      const make = (type, text) => { const q = gl.createShader(type); gl.shaderSource(q, text); gl.compileShader(q); return q; }, pr = gl.createProgram(); gl.attachShader(pr, make(gl.VERTEX_SHADER, FB.shaders.post[0])); gl.attachShader(pr, make(gl.FRAGMENT_SHADER, s)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.uniformBlockBinding(pr, gl.getUniformBlockIndex(pr, 'Frame'), 0); use(pr); for (const [n, i] of [['uNoise', 0], ['uPaper', 4], ['uScene', 5], ['uTint', 6]]) { const l = gl.getUniformLocation(pr, n); if (l) gl.uniform1i(l, i); }
      const own = new Map(), post = (q) => { if (!own.has(q)) own.set(q, gl.getAttachedShaders(q).some((h) => gl.getShaderSource(h) === src)); return own.get(q); };
      return (v) => { use(pr); gl.uniform4f(gl.getUniformLocation(pr, 'uFx'), v.hurt, v.rush, v.dry, v.splash || 0); gl.useProgram = (q) => use(post(q) ? pr : q); st.draw(FB.app.game); delete gl.useProgram; return __pixels(); };
    };
    window.__pixels = () => { const gl = FB.app.stage.renderer.gl, b = new Uint8Array(gl.canvas.width * gl.canvas.height * 4); gl.readPixels(0, 0, gl.canvas.width, gl.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    // 换好昼夜与镜头，飞上一段再停住；act 回传这一刻的操纵
    window.__pose = (free, night, frames, act) => { const G = FB.app.game, st = FB.app.stage, c = G.crane; G.restart(); if ((G.mode === 'free') !== free) G.toggleMode(); if (G.night !== night) G.toggleNight(); for (let i = 0; i < frames; i++) { G.grace = 9; G.ink = .9; G.step(1 / 60, act(i, c)); for (const e of G.takeEvents()) st.handle(e, G); st.update(1 / 60, G, { top: 0, bottom: 0 }); } };
    null`);
    // 疾飞的拖影：以 64 次取样为标准。取样太少会拖出一串重影，逐像素错位又会留下网纹
    await check('疾飞的拖影平顺，没有重影，也没有网纹', async () => {
      const r = await p.eval(`(() => {
        const st = FB.app.stage, R = st.renderer, real = R.frame, best = __post([/const int RUSH = \\d+;/, 'const int RUSH = 64;']), out = {}; let v = null; Object.assign(R, FB.layers(1)); st.resize(960, 540, 1); R.frame = (q) => { v = q; real({ ...q, cranes: [], motes: 0 }); };
        for (const [name, free, night] of [['展卷 昼', false, false], ['入画 昼', true, false], ['入画 夜', true, true]]) {
          __pose(free, night, 360, (i, c) => ({ x: 0, y: c.y < 56 ? .5 : c.y > 64 ? -.5 : 0, boost: i > 260 })); st.draw(FB.app.game); const A = __pixels(), B = best(v), w = R.gl.canvas.width, h = R.gl.canvas.height; let s = 0, n = 0;
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x / w * 2 - 1, Y = y / h * 2 - 1; if (X * X + Y * Y < .6) continue; const i = (y * w + x) * 4; for (let k = 0; k < 3; k++) s += (A[i + k] - B[i + k]) ** 2; n += 3; }
          out[name] = { rush: v.rush, rms: Math.sqrt(s / n) };
        }
        R.frame = real; Object.assign(R, FB.layers(.12)); st.resize(960, 540, 1); return out;
      })()`);
      for (const [k, v] of Object.entries(r)) console.log(`      ${k}：与标准相差 ${v.rms.toFixed(2)}`);
      for (const [k, v] of Object.entries(r)) { assert.ok(v.rush > .9, k + ' 没有在疾飞'); assert.ok(v.rms < .8, `${k} 的拖影与标准相差 ${v.rms.toFixed(2)}`); }
    });
    // 描边只该把墨加深（夜里把金线提亮），不该把旁边的纸也提亮（夜色压黑）。以不描边、平放大的画面为准，看有没有越出近旁 5×5 的明暗
    await check('树与山脊外没有一圈白边，夜里的金线外没有黑边', async () => {
      const r = await p.eval(`(() => {
        const st = FB.app.stage, R = st.renderer, real = R.frame, flat = __post(['vec3 c = scene(uv);', 'vec3 c = texture(uScene, uv).rgb;'], [/const float EDGE = [\\d.]+;/, 'const float EDGE = 0.;']), out = {}; let v = null; R.frame = (q) => { v = q; real({ ...q, cranes: [], blots: [], motes: 0 }); };
        const lum = (A) => Float32Array.from({ length: A.length / 4 }, (_, i) => A[i * 4] * .3 + A[i * 4 + 1] * .59 + A[i * 4 + 2] * .11);
        for (const [name, night, scale] of [['昼 满分辨率', false, 1], ['昼 45%', false, .45], ['夜 满分辨率', true, 1], ['夜 45%', true, .45]]) {
          Object.assign(R, { scale, fine: 1 }); st.resize(960, 540, 1); __pose(false, night, 300, (i, c) => ({ x: -1, y: c.y < 56 ? .5 : c.y > 66 ? -.5 : 0, boost: false })); st.draw(FB.app.game); const A = lum(__pixels()), B = lum(flat(v)), W = R.gl.canvas.width, H = R.gl.canvas.height; let up = 0, down = 0, a = 0, b = 0;
          for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; let hi = 0, lo = 255; for (let q = -2; q < 3; q++) for (let k = -2; k < 3; k++) { const t = B[i + q * W + k]; if (t > hi) hi = t; if (t < lo) lo = t; } if (A[i] - hi > 10) up++; if (lo - A[i] > 10) down++; if (hi - lo > 60) { a += Math.hypot(A[i + 1] - A[i - 1], A[i + W] - A[i - W]); b += Math.hypot(B[i + 1] - B[i - 1], B[i + W] - B[i - W]); } }
          out[name] = { halo: (night ? down : up) / W / H * 1000, sharp: a / b };
        }
        R.frame = real; Object.assign(R, FB.layers(.12)); st.resize(960, 540, 1); return out;
      })()`);
      for (const [k, v] of Object.entries(r)) console.log(`      ${k}：多出的边占 ${v.halo.toFixed(2)}‰，墨边比不描边锐 ${v.sharp.toFixed(2)} 倍`);
      for (const [k, v] of Object.entries(r)) { assert.ok(v.halo < 2, `${k} 物象外多出一圈边，占 ${v.halo.toFixed(1)}‰`); assert.ok(v.sharp > 1.05, k + ' 描边不见了'); }
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  // 浮在画上的牌子（佳景名签、下一个字的距离）跟着镜头走，不论飞到哪里都不该盖住鹤
  async labels() {
    const p = await open({ width: 1280, height: 720 }, 0.12); await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && FB.app.game.time > .3", 20000); await p.eval("window.requestAnimationFrame = () => 0; const h = document.querySelector('#hint'); h.style.transition = 'none'; const over = (e, l, t, w, hh) => { const r = e.getBoundingClientRect(); return Math.max(0, Math.min(l + w, r.right) - Math.max(l, r.left)) * Math.max(0, Math.min(t + hh, r.bottom) - Math.max(t, r.top)); }; window.__onHint = (...v) => (h.classList.contains('show') ? over(h, ...v) : -1); window.__onHud = (...v) => [...document.querySelectorAll('#slip, #ink, #map, #hud .tag')].reduce((m, e) => m + over(e, ...v), 0); null");
    // 沿全卷走一遍，凡是佳景名签出现的时候，都不该盖住鹤，也不该压着提示条，或钻到界面底下
    for (const free of [false, true]) await check((free ? '入画' : '展卷') + '：佳景的名签不压在鹤身上，也不压提示条与界面', async () => {
      const r = await p.eval(`(() => {
        const a = FB.app, G = a.game, st = a.stage, tag = document.querySelector('#aim'); let seen = 0, hints = 0, bad = [], y = 60; if ((G.mode === 'free') !== ${free}) G.toggleMode();
        for (const q of a.world.sights) for (const gap of [150, 110, 80, 55, 35, 15]) {
          const c0 = G.crane, at = q.base || FB.sightAt(a.world, q, G.time, G.race) || [-(q.s ?? 0), 60, 0]; G.grace = 9; G.ink = 1;
          if (${free}) { const d = gap + 30, k = gap % 20 ? .8 : .95, m = Math.sqrt(1 - k * k); c0.x = at[0] + d * k; c0.z = at[2] + d * m; c0.y = Math.max(24, at[1] + (gap > 100 ? 14 : -6)); c0.yaw = Math.atan2(m, k); c0.pitch = c0.roll = 0; for (let i = 0; i < 30; i++) { if (i % 10 === 9) G.step(1 / 120, { x: 0, y: 0, boost: false }); st.update(1 / 12, G, { top: 0, bottom: 0 }); } }
          else { c0.x = at[0] + gap; for (let i = 0; i < 40; i++) { G.step(1 / 60, { x: 0, y: c0.y < y ? .5 : -.2, boost: false }); st.update(1 / 20, G, { top: 0, bottom: 0 }); } }
          G.takeEvents(); a.hud.frame(1 / 60, G);
          if (G.phase !== 'fly' || !tag.classList.contains('show')) continue; seen++;
          const c = st.cam.project(G.crane.x, G.crane.y, G.crane.z), m = tag.style.transform.match(/translate\\(([-\\d.]+)px, ?([-\\d.]+)px/), w = tag.offsetWidth, h = tag.offsetHeight, l = +m[1] - w / 2, t = +m[2];
          const dx = Math.max(l - c.x, c.x - l - w, 0), dy = Math.max(t - c.y, c.y - t - h, 0); if (dx < 14 && dy < 14) bad.push([q.name, gap, Math.round(dx), Math.round(dy)]);
          const on = __onHint(l, t, w, h); if (on >= 0) hints++; if (on > 0) bad.push([q.name, gap, '压提示条', Math.round(on)]); const e = __onHud(l, t, w, h); if (e > 0) bad.push([q.name, gap, '压界面', Math.round(e)]);
        }
        return { seen, hints, bad };
      })()`);
      console.log(`      名签出现 ${r.seen} 次（有提示条时 ${r.hints} 次），位置不对 ${r.bad.length} 次`); assert.ok(r.hints >= 3, '提示条几乎没出现'); assert.ok(r.seen >= 5, '名签只出现 ' + r.seen + ' 次'); assert.deepEqual(r.bad, []);
    });
    // 只在入画里飞，一路追着下一个字；每隔几帧看距离牌底下有没有鹤
    await check('入画：下一个字的距离牌不压在鹤身上，不压提示条与界面，也不来回跳', async () => {
      const r = await p.eval(`(() => {
        const a = FB.app, G = a.game, st = a.stage, R = st.renderer, c = G.crane, box = document.querySelector('#arrow'), tag = box.lastElementChild, real = R.frame, lim = (v) => Math.max(-1, Math.min(1, v)), wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
        let seen = 0, near = 0, on = 0, wing = 0, tips = 0, tip = 0, hud = 0, jumps = 0, was = null, V = null; G.restart(); if (G.mode !== 'free') G.toggleMode();
        for (let i = 0; i < 3600 && G.phase === 'fly'; i++) {
          const q = G.target(), dx = q ? -q.s - c.x : -1, dz = q ? q.z - c.z : 0, d = Math.hypot(dx, dz); G.grace = 9; G.ink = 1;
          G.step(1 / 60, { x: lim(wrap(Math.atan2(-dz, -dx) - c.yaw) * 2.2), y: q ? lim((q.y - c.y) / Math.max(d, 12) * 2) : 0, boost: false }); G.takeEvents(); st.update(1 / 60, G, { top: 0, bottom: 0 }); if (i % 4) continue;
          a.hud.frame(1 / 15, G); const t = G.target(); if (!t || !box.classList.contains('show') || !box.classList.contains('on')) { was = null; continue; }
          R.frame = (v) => { V = v; }; st.draw(G); R.frame = real;
          const m = box.style.transform.match(/translate\\(([-\\d.]+)px, ?([-\\d.]+)px/), w = tag.offsetWidth / 2, h = tag.offsetHeight, x = +m[1], y = +m[2], g = st.cam.project(-t.s, t.y, t.z), f = V.cranes[0].c, n = f.data.length / f.count, u = st.cam.right; let body = 0, all = 0; seen++; const o = __onHint(x - w, y, w * 2, h); if (o >= 0) tips++; if (o > 0) tip++; if (__onHud(x - w, y, w * 2, h) > 0) hud++; if (d < 60) near++;
          for (let k = 0; k < f.data.length; k += n) { const s = st.cam.project(f.data[k], f.data[k + 1], f.data[k + 2]); if (Math.abs(s.x - x) < w && s.y > y && s.y < y + h) { all++; if (Math.abs((f.data[k] - c.x) * u[0] + (f.data[k + 1] - c.y) * u[1] + (f.data[k + 2] - c.z) * u[2]) < .9) body++; } }
          if (body) on++; if (all) wing++; const side = Math.abs(x - g.x) > 12 ? 'x' : y > g.y ? 'v' : '^'; if (was && was[0] === t.i && was[1] !== side) jumps++; was = [t.i, side];
        }
        return { seen, near, on, wing, tips, tip, hud, jumps, got: G.count() };
      })()`);
      console.log(`      写到 ${r.got} 个字，距离牌看了 ${r.seen} 次（近处 ${r.near} 次），压住鹤身 ${r.on} 次，碰到翅膀 ${r.wing} 次；提示条在时 ${r.tips} 次，压住 ${r.tip} 次；钻到界面底下 ${r.hud} 次；换位 ${r.jumps} 次`); assert.ok(r.got >= 8 && r.seen > 200, '没有飞起来'); assert.equal(r.on, 0); assert.ok(r.tips > 0, '提示条没出现过'); assert.equal(r.tip, 0); assert.equal(r.hud, 0); assert.ok(r.wing <= r.seen * .03); assert.ok(r.jumps <= r.got * 1.5);
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async run() {
    const p = await open({ width: 960, height: 640 }, 0.3);
    const src = fileURLToPath(new URL('./bot.js', import.meta.url));
    const { readFileSync } = await import('node:fs');
    await p.eval(readFileSync(src, 'utf8') + ';null');
    await p.press('Enter'); await p.until("FB.app.game.phase === 'fly'", 4000);
    await check('只用玩家的操作能写完全诗（自动驾驶，规则同页内）', async () => {
      const r = await p.eval(`(() => { const a = FB.app, G = a.game, bot = FB.createBot(a.world); a.pilot = () => ({ x: 0, y: 0, boost: false }); let n = 0;
        while (G.phase === 'fly' && n < 12000) { G.step(1 / 60, bot(G)); if (n++ % 6 === 0) a.stage.update(1 / 10, G, { top: 0, bottom: 0 }); } a.pilot = null; return { phase: G.phase, n: G.count(), t: G.time }; })()`);
      assert.equal(r.phase, 'done'); assert.equal(r.n, 28); console.log('      用时', r.t.toFixed(1), '秒');
    });
    await check('收卷页给出品第、成绩、新得的印与飞行轨迹', async () => {
      await p.until("!document.querySelector('#end').hidden", 15000); await p.sleep(1600);
      const r = await p.eval("({ g: document.querySelector('.grade').textContent, n: document.querySelector('#end dd').textContent, reel: !!document.querySelector('.reel canvas'), seals: document.querySelectorAll('#end .stamp').length, next: document.querySelector('.won p').textContent })");
      assert.match(r.g, /逸品|神品/); assert.match(r.n, /^28/); assert.ok(r.reel); assert.ok(r.seals >= 3, '印 ' + r.seals); assert.match(r.next, /下一方「..」/); await p.snap('end');
    });
    await check('成绩、旧迹、印谱存入本机', async () => {
      const r = await p.eval("(() => { const g = (k) => JSON.parse(localStorage.getItem('feibai.' + k)); return { best: g('best').baidi.count, track: FB.unpackTrack(g('track.baidi')).length, seals: Object.keys(g('log').seals).length }; })()"); assert.equal(r.best, 28); assert.ok(r.track > 600, '旧迹 ' + r.track); assert.ok(r.seals >= 3);
    });
    await check('S 键把这一卷存成长图', async () => { await p.press('s'); await p.until('FB.app.saved', 20000); const f = await p.eval('FB.app.saved'); assert.match(f.name, /^飞白-早发白帝城-.品\.png$/); assert.ok(f.size > 2e5, f.size + ' 字节'); });
    await check('收卷后回车即可再飞，旧迹同飞，G 键显隐；页面没有重新加载', async () => {
      const born = await p.eval('__born'); await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && FB.app.game.count() === 0", 9000);
      assert.equal(await p.eval('__born'), born); assert.equal(await p.eval("document.querySelector('#end').hidden"), true);
      await p.until('FB.app.stage.ghostS() !== null', 9000); assert.equal(await p.shown('[data-act=ghost]'), true); assert.equal(await p.shown('#map .old'), true); await p.snap('ghost');
      await p.press('g'); await p.until("FB.app.stage.ghostS() === null && document.querySelector('#map .old').hidden", 5000); await p.press('g'); await p.until('FB.app.stage.ghostS() !== null', 5000);
    });
    await check('飞过一段时，报出比旧迹快还是慢', async () => {
      await p.eval("(() => { const G = FB.app.game; G.grace = 9; G.ink = 1; G.crane.x = -(FB.app.world.L / 4 - 6); G.crane.y = 70; G.crane.vy = 0; })()"); await p.until("/比旧迹(快|慢) [\\d.]+ 秒/.test(document.querySelector('#callout').textContent)", 15000); console.log('     ', await p.eval("document.querySelector('#callout small, #callout span')?.textContent || document.querySelector('#callout').textContent"));
    });
    await check('换山势后不带原本的旧迹与成绩', async () => {
      await p.press('p'); await p.until('FB.app.game.paused', 3000); await p.press('t'); await p.until("FB.app.game.phase === 'title'", 20000); await p.press('v'); await p.until('FB.app.world.scroll.shape !== undefined', 20000);
      assert.equal(await p.eval('FB.app.game.best'), null); assert.equal(await p.shown('[data-act=ghost]'), false);
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async touch() {
    const p = await open({ width: 390, height: 844, mobile: true });
    await check('竖屏题签页：起笔按钮完整可见，点按即可开始', async () => {
      const r = await p.eval("(() => { const r = document.querySelector('#title .go').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, ok: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, h: r.height }; })()");
      assert.ok(r.ok && r.h >= 44, JSON.stringify(r)); await p.snap('m-title');
      await p.touch('touchStart', [{ x: r.x, y: r.y }]); await p.touch('touchEnd', []); await p.until("FB.app.game.phase === 'fly'", 4000);
    });
    await check('按住画面上方，鹤随手指升高；文案换成触屏说法', async () => {
      const y = (await p.state()).y; await p.touch('touchStart', [{ x: 200, y: 330 }]); await p.until(`FB.app.game.crane.y > ${y + 6}`, 8000);
      await p.touch('touchEnd', []); assert.match(await p.eval("document.querySelector('.tag.steer small').textContent"), /按住/); assert.equal(await p.eval('FB.app.input.drag'), null);
    });
    await check('按住疾飞签加速，松开停止', async () => {
      const [x, y] = await p.eval("(() => { const r = document.querySelector('[data-act=boost]').getBoundingClientRect(); return [r.left + 30, r.top + 25]; })()");
      await p.touch('touchStart', [{ x, y }]); await p.until('FB.app.game.crane.boost', 4000); await p.touch('touchEnd', []); await p.until('!FB.app.game.crane.boost', 4000);
    });
    await check('操作签都在屏幕内且互不重叠', async () => {
      const t = await p.eval(SEEN); for (const b of t) assert.ok(b.inside && b.top, b.name);
      const box = await p.eval("[...document.querySelectorAll('#tags .tag, #tools .tag, #slip, #ink, #map')].map((b) => { const r = b.getBoundingClientRect(); return [b.id || b.dataset.act || 'steer', r.left, r.top, r.right, r.bottom]; })");
      for (let i = 0; i < box.length; i++) for (let j = i + 1; j < box.length; j++) { const a = box[i], b = box[j]; assert.ok(a[3] <= b[1] + 1 || b[3] <= a[1] + 1 || a[4] <= b[2] + 1 || b[4] <= a[2] + 1, `${a[0]} 压住 ${b[0]}`); }
      await p.snap('m-scroll');
    });
    await check('点入画签进入自由飞行', async () => {
      const [x, y] = await p.eval("(() => { const r = document.querySelector('[data-act=mode]').getBoundingClientRect(); return [r.left + 30, r.top + 25]; })()");
      await p.touch('touchStart', [{ x, y }]); await p.touch('touchEnd', []); await p.until("FB.app.game.mode === 'free'", 4000); await p.sleep(2500); await p.snap('m-free');
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },
};

const pick = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(groups);
for (const g of pick) { console.log(g); await groups[g](); }
const bad = results.filter((r) => !r[0]).length;
console.log(`${results.length - bad} 项通过，${bad} 项失败`);
process.exit(bad ? 1 : 0);

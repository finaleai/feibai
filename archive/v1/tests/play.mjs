// 整局试玩：在无头 Chromium 里打开 index.html，用真实按键与指针操作，逐条核对。
// 用法：node tests/play.mjs [controls|run|touch]；不带参数则三组依次执行。截图写到 $SHOTS（可选）。
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';

const URL_ = new URL('../index.html', import.meta.url).href, SHOTS = process.env.SHOTS;
const results = [];
const check = async (name, fn) => { try { await fn(); results.push([true, name]); console.log('  ✔', name); } catch (e) { results.push([false, name]); console.log('  ✖', name, '\n     ', e.message.split('\n').slice(0, 6).join('\n      ')); } };

async function open(opt, scale = 0.5) {
  const p = await launch(opt);
  await p.goto(URL_);
  await p.until('window.FB && FB.app');
  await p.eval(`FB.app.lockScale = true; FB.app.scale = ${scale}; window.__born = Math.random(); null`);   // __born 用来证明从未重新加载
  await p.until('FB.app.ready');
  p.snap = (n) => (SHOTS ? p.shot(`${SHOTS}/${n}.png`) : null);
  p.state = () => p.eval('(({phase,paused,mode,night,ink,time,bumps,crane:c}, n) => ({phase,paused,mode,night,ink,time,bumps,n,x:c.x,y:c.y,z:c.z,yaw:c.yaw,boost:c.boost}))(FB.app.game, FB.app.game.count())');
  p.has = (cls) => p.eval(`document.body.classList.contains('${cls}')`);
  p.clean = () => p.logs.filter((l) => /^\[(error|exception|warning)\]/.test(l) && !/GPU stall|swiftshader|GroupMarkerNotSet/i.test(l));
  return p;
}
const SEEN = `[...document.querySelectorAll('#tags .tag, #tools .tag')].map((b) => {
  const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), s = getComputedStyle(b);
  const lum = (c) => { const v = c.match(/[\\d.]+/g).map(Number); const f = (q) => ((q /= 255) <= .03928 ? q / 12.92 : ((q + .055) / 1.055) ** 2.4); return { l: .2126 * f(v[0]) + .7152 * f(v[1]) + .0722 * f(v[2]), a: v[3] ?? 1 }; };
  const bg = lum(s.backgroundColor), fg = lum(s.color), hi = Math.max(bg.l, fg.l), lo = Math.min(bg.l, fg.l);
  return { name: b.dataset.act || 'steer', x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    top: b.tagName !== 'BUTTON' || (hit && b.contains(hit)), solid: bg.a, contrast: (hi + .05) / (lo + .05), size: parseFloat(getComputedStyle(b.querySelector('b')).fontSize) };
})`;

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
          assert.ok(Math.abs(t.y - before[k].y) <= 2, t.name + ' 纵向移动'); assert.ok(t.inside, t.name + ' 出界'); assert.ok(t.top, t.name + ' 被遮住');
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
    await check('P 键停笔与继续', async () => {
      await p.press('p'); await p.until("FB.app.game.paused && !document.querySelector('#pause').hidden", 3000); const a = await p.state(); await p.sleep(500); const b = await p.state();
      assert.equal(a.time, b.time);
      await p.press('p'); await p.until("!FB.app.game.paused && document.querySelector('#pause').hidden", 3000);
    });
    await check('F 键展卷：回到长卷平面', async () => { await p.press('f'); await p.until("FB.app.game.mode === 'scroll' && !FB.app.game.aligning && FB.app.stage.cam.mix < .02", 20000); assert.equal((await p.state()).z, 0); });
    await check('墨尽后回车续飞，已得的字保留', async () => {
      const n = (await p.state()).n; await p.eval('FB.app.game.ink = 1e-5; null'); await p.until("FB.app.game.phase === 'dry' && !document.querySelector('#dry').hidden", 5000); await p.snap('dry');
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
    await check('声音已启动且不削波', async () => {
      const r = await p.eval(`(async () => {
        const a = FB.app.audio, G = FB.app.game, ac = a.ctx, an = ac.createAnalyser(); an.fftSize = 32768; a.master.connect(an);
        const buf = new Float32Array(an.fftSize), out = { state: ac.state }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const peak = async (e) => { await wait(1500); if (e) a.play(e, G); await wait(650); an.getFloatTimeDomainData(buf); return buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0); };
        out.quiet = await peak(); out.glyph = await peak({ type: 'glyph', i: 2 }); out.line = await peak({ type: 'line' }); out.bump = await peak({ type: 'bump' }); out.night = await peak({ type: 'night', on: true });
        a.mute(true); out.muted = await peak({ type: 'line' }); a.mute(false); return out;
      })()`);
      console.log('      峰值', Object.entries(r).map(([k, v]) => k + ' ' + (v.toFixed ? v.toFixed(3) : v)).join('，'));
      assert.equal(r.state, 'running'); for (const k of ['glyph', 'line', 'bump', 'night']) assert.ok(r[k] > r.quiet * 1.3 && r[k] > 0.03 && r[k] < 0.99, k + ' ' + r[k]); assert.ok(r.muted < 0.002, '静音后仍有声 ' + r.muted);
    });
    await check('控制台没有错误', async () => assert.deepEqual(p.clean(), []));
    await p.close();
  },

  async run() {
    const p = await open({ width: 960, height: 600 });
    const src = fileURLToPath(new URL('./bot.js', import.meta.url));
    const { readFileSync } = await import('node:fs');
    await p.eval(readFileSync(src, 'utf8') + ';null');
    await p.press('Enter'); await p.until("FB.app.game.phase === 'fly'", 4000);
    await check('只用玩家的操作能写完全诗（自动驾驶，规则同页内）', async () => {
      const r = await p.eval(`(() => { const a = FB.app, G = a.game, bot = FB.createBot(a.world); a.pilot = () => ({ x: 0, y: 0, boost: false }); let n = 0;
        while (G.phase === 'fly' && n < 12000) { G.step(1 / 60, bot(G)); if (n++ % 6 === 0) a.stage.update(1 / 10, G, { top: 0, bottom: 0 }); } return { phase: G.phase, n: G.count(), t: G.time }; })()`);
      assert.equal(r.phase, 'done'); assert.equal(r.n, 28); console.log('      用时', r.t.toFixed(1), '秒');
    });
    await check('收卷页给出品第、成绩与飞行轨迹', async () => {
      await p.until("!document.querySelector('#end').hidden", 8000); await p.sleep(1600);
      const r = await p.eval("({ g: document.querySelector('.grade').textContent, n: document.querySelector('#end .n').textContent, reel: !!document.querySelector('.reel canvas'), seals: 4 })");
      assert.match(r.g, /逸品|神品/); assert.match(r.n, /^28/); assert.ok(r.reel); await p.snap('end');
    });
    await check('成绩存入本机', async () => assert.equal(await p.eval("JSON.parse(localStorage.getItem('feibai.best')).count"), 28));
    await check('收卷后回车即可再飞，页面没有重新加载', async () => {
      const born = await p.eval('__born'); await p.press('Enter'); await p.until("FB.app.game.phase === 'fly' && FB.app.game.count() === 0", 6000);
      assert.equal(await p.eval('__born'), born); assert.equal(await p.eval("document.querySelector('#end').hidden"), true);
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

const pick = process.argv[2] ? [process.argv[2]] : Object.keys(groups);
for (const g of pick) { console.log(g); await groups[g](); }
const bad = results.filter((r) => !r[0]).length;
console.log(`${results.length - bad} 项通过，${bad} 项失败`);
process.exit(bad ? 1 : 0);

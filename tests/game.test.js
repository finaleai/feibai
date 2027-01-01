const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./load.js');
const createBot = require('./bot.js');

const world = FB.createWorld();
const NONE = { x: 0, y: 0, boost: false };
const fresh = () => { const g = FB.createGame(world); g.start(); g.takeEvents(); return g; };
const run = (g, sec, input = NONE, dt = 1 / 60) => { for (let t = 0; t < sec - 1e-9; t += dt) g.step(dt, input); };
const names = (g) => g.takeEvents().map((e) => e.type);
// 把鹤放到某个字跟前，正对着它往画卷前方飞
const placeAt = (g, glyph, ahead = 14) => Object.assign(g.crane, { x: -glyph.s + ahead, y: glyph.y, z: glyph.z, vx: -30, vy: 0, vz: 0, yaw: 0, pitch: 0 });
const byKind = (k) => world.glyphs.find((g) => g.kind === k);

test('标题页上不推进、不耗墨', () => {
  const g = FB.createGame(world);
  const x = g.crane.x;
  run(g, 1);
  assert.equal(g.phase, 'title');
  assert.equal(g.crane.x, x);
  assert.equal(g.ink, 1);
});

test('展卷后不按键也会自右向左前行', () => {
  const g = fresh(), x = g.crane.x;
  run(g, 2);
  assert.equal(g.phase, 'fly');
  assert.ok(g.crane.x < x - 30);
  assert.ok(Math.abs(g.crane.z) < 0.01);
});

test('上下键改变高度，但不会飞出画幅', () => {
  const g = fresh();
  g.crane.x = 30;
  const y = g.crane.y;
  run(g, 0.5, { x: 0, y: 1 });
  assert.ok(g.crane.y > y + 5);
  run(g, 6, { x: 0.8, y: 1 });
  assert.ok(g.crane.y <= FB.BAND.max);
  run(g, 1.2, { x: 0.8, y: -1 });
  assert.ok(g.crane.y < FB.BAND.max - 15);
});

test('按右可以回头取漏掉的字', () => {
  const g = fresh();
  g.crane.x = -60;
  run(g, 2, { x: 1, y: 0.4 });
  assert.ok(g.crane.x > -60 + 10);
});

test('疾飞更快，也更费墨', () => {
  const a = fresh(), b = fresh();
  const x0 = a.crane.x;
  run(a, 1.2); run(b, 1.2, { x: 0, y: 0, boost: true });
  assert.ok(x0 - b.crane.x > (x0 - a.crane.x) * 1.35);
  assert.ok(1 - b.ink > (1 - a.ink) * 1.5);
});

test('入画后可以转向群峰深处', () => {
  const g = fresh();
  g.toggleMode();
  assert.equal(g.mode, 'free');
  assert.ok(names(g).includes('mode'));
  run(g, 1.1, { x: 1, y: 0.5 });
  assert.ok(g.crane.z < -8, `z=${g.crane.z}`);
});

test('自由飞行时松手会自动改平', () => {
  const g = fresh();
  g.toggleMode();
  run(g, 0.8, { x: 0, y: 1 });
  assert.ok(g.crane.pitch > 0.25);
  run(g, 1.6);
  assert.ok(Math.abs(g.crane.pitch) < 0.06);
});

test('展卷时鹤平滑回到画卷平面，途中不算碰撞', () => {
  const g = fresh();
  g.toggleMode();
  Object.assign(g.crane, { x: -430, y: 70, z: -190 });
  g.takeEvents();
  g.toggleMode();
  assert.equal(g.mode, 'scroll');
  run(g, 4);
  assert.ok(Math.abs(g.crane.z) < 1, `z=${g.crane.z}`);
  assert.ok(!names(g).includes('bump'));
});

test('穿过朱圈即得一字，并补墨', () => {
  const g = fresh(), t = world.glyphs[0];
  g.ink = 0.5;
  placeAt(g, t);
  run(g, 1);
  const ev = g.takeEvents().find((e) => e.type === 'glyph');
  assert.equal(ev.i, 0);
  assert.equal(g.got[0], true);
  assert.equal(g.count(), 1);
  assert.ok(g.ink > 0.5);
});

test('低帧率疾飞也不会穿过字圈却漏判', () => {
  const g = fresh(), t = world.glyphs[0];
  placeAt(g, t, 21);
  g.crane.vx = -60;
  run(g, 0.8, { x: -1, y: 0, boost: true }, 0.1);
  assert.equal(g.got[0], true);
});

test('月字白天取不到，入夜才取得到', () => {
  const t = byKind('moon'), i = world.glyphs.indexOf(t);
  const g = fresh();
  placeAt(g, t); run(g, 0.9);
  assert.equal(g.got[i], false);
  g.toggleNight();
  assert.equal(g.night, true);
  placeAt(g, t); run(g, 0.9);
  assert.equal(g.got[i], true);
});

test('日字只在白天取得到', () => {
  const t = byKind('sun'), i = world.glyphs.indexOf(t);
  const g = fresh();
  g.toggleNight();
  placeAt(g, t); run(g, 0.9);
  assert.equal(g.got[i], false);
  g.toggleNight();
  placeAt(g, t); run(g, 0.9);
  assert.equal(g.got[i], true);
});

test('远山里的字，在画卷平面上取不到', () => {
  const t = byKind('deep'), i = world.glyphs.indexOf(t);
  const g = fresh();
  Object.assign(g.crane, { x: -t.s + 20, y: 100, z: 0 });
  run(g, 1.5);
  assert.equal(g.got[i], false);
});

test('集齐一句，盖章并补满墨', () => {
  const g = fresh();
  for (let i = 0; i < 6; i++) g.got[i] = true;
  const last = world.glyphs[6];
  if (last.kind === 'moon') g.toggleNight();
  g.ink = 0.3; g.takeEvents();
  placeAt(g, last); run(g, 0.5);
  const ev = g.takeEvents().find((e) => e.type === 'line');
  assert.equal(ev.line, 0);
  assert.ok(g.ink > 0.97);
});

test('撞山：溅墨、弹开、短暂无敌', () => {
  const g = fresh();
  const p = world.peaks.find((p) => p.plane && p.H > 40);
  const y = p.H * 0.45, [ax] = world.axis(p, 0.45);
  let x = ax + 80;
  while (!world.hit(x, y, 0, 1.6, 0)) x -= 0.5;
  Object.assign(g.crane, { x: x + 3, y, z: 0, vx: -30, vy: 0 });
  const ink = g.ink;
  run(g, 0.35);
  assert.equal(names(g).filter((n) => n === 'bump').length, 1);
  assert.equal(g.bumps, 1);
  assert.ok(g.ink < ink - 0.1);
  assert.ok(g.grace > 0);
});

test('贴着山壁掠过而不撞，得少量墨', () => {
  const g = fresh();
  const p = world.peaks.find((p) => p.plane && p.H > 40);
  const top = world.heightAt(p.x, 0, 0);
  Object.assign(g.crane, { x: p.x + 16, y: top + 6, z: 0, vx: -30, vy: 0 });
  g.ink = 0.5;
  run(g, 0.9);
  const ev = names(g);
  assert.ok(ev.includes('skim'), ev.join());
  assert.ok(!ev.includes('bump'));
  assert.ok(g.ink > 0.5);
});

test('墨尽即停，可从本句句首重新蘸墨，已得之字不丢', () => {
  const g = fresh();
  Object.assign(g.crane, { x: -1100, y: 95 });
  run(g, 0.1);
  g.got[0] = g.got[1] = true;
  g.ink = 0.002; g.takeEvents();
  run(g, 0.5);
  assert.equal(g.phase, 'dry');
  assert.ok(names(g).includes('dry'));
  const x = g.crane.x;
  run(g, 0.5);
  assert.equal(g.crane.x, x);
  g.resume();
  assert.equal(g.phase, 'fly');
  assert.equal(g.ink, 1);
  assert.equal(g.count(), 2);
  assert.ok(Math.abs(-g.crane.x - world.sections[1].from) < 40);
});

test('任何时候都能重来，状态完全复位', () => {
  const g = fresh(), x0 = g.crane.x;
  run(g, 3, { x: -1, y: 0.6, boost: true });
  g.toggleNight(); g.toggleMode(); run(g, 1);
  g.got[5] = true; g.bumps = 3;
  g.restart();
  assert.equal(g.phase, 'fly');
  assert.equal(g.mode, 'scroll');
  assert.equal(g.night, false);
  assert.equal(g.count(), 0);
  assert.equal(g.bumps, 0);
  assert.equal(g.time, 0);
  assert.equal(g.ink, 1);
  assert.equal(g.crane.x, x0);
});

test('飞过卷尾即完成，并给出品第', () => {
  const g = fresh();
  g.got.fill(true, 0, 22);
  Object.assign(g.crane, { x: -world.L - 10, y: 60 });
  run(g, 3);
  assert.equal(g.phase, 'done');
  assert.equal(g.result.count, 22);
  assert.equal(g.result.grade, '妙品');
  assert.ok(names(g).includes('done'));
});

test('品第：逸神妙能，余为习作', () => {
  assert.equal(FB.gradeOf(28, 0), '逸品');
  assert.equal(FB.gradeOf(28, 2), '神品');
  assert.equal(FB.gradeOf(21, 0), '妙品');
  assert.equal(FB.gradeOf(12, 9), '能品');
  assert.equal(FB.gradeOf(3, 0), '习作');
});

test('只有更好的成绩才刷新最佳', () => {
  const g = FB.createGame(world, { best: { count: 20, time: 100, score: 5000 } });
  g.start();
  g.score = 4000;
  g.crane.x = -world.L - 60; run(g, 1);
  assert.equal(g.result.isBest, false);
  assert.equal(g.best.score, 5000);
  g.restart();
  g.score = 6000;
  g.crane.x = -world.L - 60; run(g, 1);
  assert.equal(g.result.isBest, true);
  assert.equal(g.best.score, g.result.score);
});

test('暂停时一切停住', () => {
  const g = fresh();
  g.pause(true);
  const { x } = g.crane, { time } = g;
  run(g, 1);
  assert.equal(g.crane.x, x);
  assert.equal(g.time, time);
  g.pause(false); run(g, 0.5);
  assert.ok(g.crane.x < x);
});

test('提示会在需要时教玩家入画与换昼夜', () => {
  const g = fresh();
  assert.equal(g.hint().id, 'steer');
  const deep = byKind('deep'), moon = byKind('moon'), sun = byKind('sun');
  const upTo = (t) => world.glyphs.forEach((q, i) => { g.got[i] = q.s < t.s; });
  upTo(deep); g.crane.x = -deep.s + 90;
  assert.equal(g.hint().id, 'enter');
  upTo(moon); g.crane.x = -moon.s + 90;
  assert.equal(g.hint().id, 'night');
  upTo(sun); g.crane.x = -sun.s + 90; g.toggleNight();
  assert.equal(g.hint().id, 'day');
});

test('自由飞行越出画边会被引回', () => {
  const g = fresh();
  g.toggleMode();
  Object.assign(g.crane, { x: -500, y: 150, z: -400, yaw: Math.PI / 2 });
  run(g, 9);
  assert.ok(g.crane.z > FB.BOUNDS.z0 - 60, `z=${g.crane.z}`);
});

test('机器鹤能集齐二十八字并飞到卷尾', () => {
  const g = fresh(), bot = createBot(world);
  let t = 0;
  while (g.phase === 'fly' && t < 600) { g.step(1 / 60, bot(g)); t += 1 / 60; }
  const miss = world.glyphs.filter((_, i) => !g.got[i]).map((q) => q.ch).join('');
  assert.equal(g.phase, 'done', `停在 s=${(-g.crane.x).toFixed(0)}，缺「${miss}」，墨 ${g.ink.toFixed(2)}`);
  assert.equal(g.count(), 28, `缺「${miss}」`);
  assert.ok(g.time < 330, `用时 ${g.time.toFixed(0)}s`);
});

test('题签页可以先换昼夜，起笔后沿用，重来则回到白昼', () => {
  const G = FB.createGame(world);
  G.toggleNight();
  assert.equal(G.night, true);
  assert.equal(G.takeEvents().filter((e) => e.type === 'night').length, 1);
  G.start();
  assert.equal(G.night, true);
  G.restart();
  assert.equal(G.night, false);
});

test('入画去取深字：里程稍稍过了也还认它，真飞远了才换下一字；展卷时过了就换', () => {
  for (const scroll of FB.scrolls) {
    const w = FB.createWorld({ scroll });
    for (const q of w.glyphs.filter((v) => v.kind === 'deep')) {
      const g = FB.createGame(w), c = g.crane, tag = `${scroll.title}「${q.ch}」`; g.start(); for (const v of w.glyphs) if (v.i < q.i) g.got[v.i] = true;
      const next = q.i + 1 < w.glyphs.length ? q.i + 1 : q.i;
      c.x = -(q.s + 30); assert.equal(g.target().i, next, tag + ' 展卷时过了没有换');
      g.toggleMode(); assert.equal(g.mode, 'free'); c.z = q.z + 70;
      c.x = -(q.s + 70); assert.equal(g.target().i, q.i, tag + ' 正朝它飞，目标却跳走了'); assert.equal(g.thread(), q.i, tag + ' 丝没有跟着');
      c.x = -(q.s + 100); assert.equal(g.target().i, next, tag + ' 飞远了还不换');
      c.x = -(q.s + 70); g.got[q.i] = true; assert.notEqual(g.target().i, q.i);
    }
  }
});

// 反应慢 0.27 秒的人，只会朝着字压方向键
function chase(g, q, sec) {
  const wait = []; let turned = 0;
  for (let t = 0; t < sec; t += 1 / 60) {
    if (g.got[q.i]) return { t, turned };
    const c = g.crane, off = FB.math.wrapPi(Math.atan2(-(q.z - c.z), -(-q.s - c.x)) - c.yaw), dy = q.y - c.y, d = Math.hypot(-q.s - c.x, q.z - c.z);
    wait.push({ x: Math.abs(off) < 0.12 ? 0 : Math.sign(off), y: Math.max(-1, Math.min(1, Math.atan2(dy, Math.max(d, 8)) / 0.66)), boost: false });
    g.ink = 1; g.step(1 / 60, wait.length > 16 ? wait.shift() : NONE); turned += Math.abs(c.turn) / 60;
  }
  return { t: Infinity, turned };
}
test('入画时朝着深字压弯，弯会收紧到够得着它，不绕着它打转', () => {
  const slow = [];
  for (const q of world.glyphs.filter((v) => v.kind === 'deep')) for (const far of [32, 60]) for (let k = 0; k < 8; k++) for (const side of [-1.2, 1.2]) {
    const g = fresh(), a = (k * Math.PI) / 4; for (const v of world.glyphs) if (v.i < q.i) g.got[v.i] = true;
    g.toggleMode(); g.grace = 99; const x = -q.s + Math.cos(a) * far, z = q.z + Math.sin(a) * far, yaw = FB.math.wrapPi(Math.atan2(-(q.z - z), -(-q.s - x)) + side);
    Object.assign(g.crane, { x, z, y: q.y, yaw, speed: 46, pitch: 0, turn: 0 }); g.flow = 2.5;
    const r = chase(g, q, 12); if (r.t > 5) slow.push(`${q.ch} 距${far} 方位${k * 45} 偏${side > 0 ? '右' : '左'} ${r.t === Infinity ? '没取到' : r.t.toFixed(1) + '秒'}`);
  }
  assert.deepEqual(slow, []);
});

test('不朝着字转时，弯还是原来的弯', () => {
  const q = byKind('deep'), g = fresh(); g.toggleMode(); g.grace = 99; Object.assign(g.crane, { x: -q.s + 40, z: q.z, y: q.y, yaw: 1.2, speed: 46, turn: 0 });
  let top = 0; run(g, 1.2, (() => { const c = g.crane; return { x: 1, y: 0, boost: false }; })()); top = Math.abs(g.crane.turn); assert.ok(top < 1.6, String(top));
});

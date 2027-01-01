// 第二版的规则：有重量的飞行、牵丝、笔势、画圈、计分。
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./load.js');

const world = FB.createWorld({ scroll: { ...FB.scrolls[0], winds: [] } });      // 只查基本手感，先不吹风
const NONE = { x: 0, y: 0, boost: false };
const UP = { x: 0, y: 1, boost: false }, DOWN = { x: 0, y: -1, boost: false }, BOOST = { x: 0, y: 0, boost: true };
const fresh = (w = world) => { const g = FB.createGame(w); g.start(); g.takeEvents(); return g; };
const run = (g, sec, input = NONE, dt = 1 / 60) => { const out = []; for (let t = 0; t < sec - 1e-9; t += dt) { g.step(dt, typeof input === 'function' ? input(g) : input); out.push(...g.takeEvents()); } return out; };
const open = (g, y) => { Object.assign(g.crane, { x: -1000, y, z: 0 }); g.section = 1; g.got.fill(true); };   // 江面开阔处，四下无山
const byKind = (k) => world.glyphs.find((q) => q.kind === k);
const placeAt = (g, q, dy = 0, ahead = 14) => Object.assign(g.crane, { x: -q.s + ahead, y: q.y + dy, z: q.z, climb: 0, pitch: 0, yaw: 0 });

// ---------- 手感 ----------
test('俯冲得速，爬升失速', () => {
  const a = fresh(); open(a, 98); const v0 = a.crane.speed;
  run(a, 1.2, DOWN); const dive = a.crane.speed;
  const b = fresh(); open(b, 20); run(b, 1.2, UP);
  assert.ok(dive > v0 + 12, `俯冲后 ${dive}`);
  assert.ok(b.crane.speed < v0 - 2, `爬升后 ${b.crane.speed}`);
});

test('俯冲得来的速度能换回更多高度', () => {
  const a = fresh(); open(a, 98); run(a, 1.4, DOWN); const y0 = a.crane.y; run(a, 0.9, UP); const withDive = a.crane.y - y0;
  const b = fresh(); open(b, y0); run(b, 0.9, UP); const flat = b.crane.y - y0;
  assert.ok(withDive > flat * 1.25, `${withDive} 对 ${flat}`);
});

test('松开按键很快改平，不会一直飘', () => {
  const g = fresh(); open(g, 40); run(g, 0.6, UP); run(g, 0.45, NONE);
  assert.ok(Math.abs(g.crane.vy) < 3, `剩余升速 ${g.crane.vy}`);
});

test('疾飞有代价：一直按住，十来秒就墨尽', () => {
  const g = fresh(); open(g, 60);
  let t = 0; while (g.phase === 'fly' && t < 40) { g.step(1 / 60, BOOST); t += 1 / 60; Object.assign(g.crane, { x: -1000 }); }
  assert.ok(t > 6 && t < 16, `坚持了 ${t} 秒`);
});

// ---------- 牵丝 ----------
test('沿牵丝飞，笔势渐长且回墨；离开就不再长', () => {
  const g = fresh(), t = world.threads[0];
  Object.assign(g.crane, { x: t.pts[0], y: t.pts[1], z: 0 }); g.ink = 0.5;
  const ev = run(g, 1.6, (G) => { const n = world.threadNear(0, G.crane.x - 6, G.crane.y, 0); return { x: 0, y: Math.max(-1, Math.min(1, (n.at[1] - G.crane.y) / 7)), boost: false }; });
  assert.ok(g.ride.on, '没有算作沿丝'); assert.ok(g.flow > 0.08, `笔势 ${g.flow}`); assert.ok(g.ink >= 0.5, `余墨 ${g.ink}`);
  assert.ok(ev.some((e) => e.type === 'ride'));
  const h = fresh(); open(h, 60); h.got.fill(false); h.crane.y = 100; h.crane.x = -905; run(h, 0.5, NONE);
  assert.equal(h.ride.on, false);
});

// ---------- 取字 ----------
test('正中圈心与擦边而过，成色不同', () => {
  const q = byKind('plain'), a = fresh(), b = fresh();
  placeAt(a, q, 0); placeAt(b, q, 7.5, 6);
  const ea = run(a, 1.2).find((e) => e.type === 'glyph'), eb = run(b, 1.2).find((e) => e.type === 'glyph');
  assert.ok(ea && ea.perfect, '正中没有判正中'); assert.ok(eb && !eb.perfect, '擦边误判正中');
  assert.ok(ea.points > eb.points);
});

test('漏过一个字，连笔中断、笔势回落', () => {
  const g = fresh(), q = world.glyphs[1]; g.got[0] = true; g.chain = 5; g.flow = 1.6;
  Object.assign(g.crane, { x: -q.s + 6, y: q.y + 34 });
  const ev = run(g, 1.6);
  assert.ok(ev.some((e) => e.type === 'miss' && e.i === 1)); assert.equal(g.chain, 0); assert.ok(g.flow < 1.3);
});

// ---------- 笔势 ----------
test('笔势升到新书体时发出事件，并且飞得更快', () => {
  const g = fresh(); open(g, 60); run(g, 1); const slow = g.crane.speed;
  g.flow = 0.98; g.addFlow(0.1); const ev = g.takeEvents().find((e) => e.type === 'tier');
  assert.ok(ev && ev.tier === 1 && ev.up);
  g.flow = 3.5; g.addFlow(0); run(g, 2.4);
  assert.equal(g.tier, 3); assert.ok(g.crane.speed > slow * 1.4, `${slow} → ${g.crane.speed}`);
});

test('碰壁掉一级书体，连笔归零', () => {
  const g = fresh(), p = world.peaks.find((p) => p.plane && p.H > 60);
  Object.assign(g.crane, { x: p.x, y: p.H * 0.5, z: 0 }); g.got.fill(true); g.flow = 2.7; g.addFlow(0); g.takeEvents(); g.chain = 9;
  const ev = run(g, 0.1);
  assert.ok(ev.some((e) => e.type === 'bump')); assert.equal(g.tier, 1); assert.equal(g.chain, 0);
});

test('得分随书体加倍', () => {
  const q = byKind('plain'), pts = [0, 3].map((tier) => { const g = fresh(); g.flow = tier + 0.1; g.addFlow(0); placeAt(g, q); return run(g, 1).find((e) => e.type === 'glyph').points; });
  assert.ok(pts[1] >= pts[0] * 3.5, `${pts}`);
});

test('贴着江面或山壁飞，持续得势回墨', () => {
  const g = fresh(); open(g, 11); g.ink = 0.5; const f = g.flow;
  const ev = run(g, 1.2, NONE);
  assert.ok(ev.some((e) => e.type === 'skim' && e.kind === 'water')); assert.ok(g.flow > f + 0.1); assert.ok(g.ink > 0.49);
});

// ---------- 画圈 ----------
test('画圈是完整的一圈，画完回到原来的高度继续前行', () => {
  const g = fresh(); open(g, 40); g.found.fill(true); const x0 = g.crane.x; let hi = -1e9, lo = 1e9;
  g.circle(); assert.ok(g.loop);
  run(g, 1.6, (G) => { hi = Math.max(hi, G.crane.y); lo = Math.min(lo, G.crane.y); return NONE; });
  assert.equal(g.loop, null); assert.ok(hi - lo > 14, `圈高 ${hi - lo}`); assert.ok(Math.abs(g.crane.y - 40) < 3, `回到 ${g.crane.y}`); assert.ok(g.crane.x < x0);
});

test('画圈途中不会碰壁', () => {
  const g = fresh(), p = world.peaks.find((p) => p.plane && p.H > 40 && p.H < 60);
  Object.assign(g.crane, { x: p.x + p.R * 0.5, y: p.H + 5, z: 0 }); g.found.fill(true); g.got.fill(true);
  g.circle(); const ev = run(g, 0.7);
  assert.ok(!ev.some((e) => e.type === 'bump'));
});

test('夜里才有的景，白天圈不到', () => {
  const q = world.sights.find((v) => v.when === 'night'); assert.ok(q);
  const g = fresh(); Object.assign(g.crane, { x: -q.s, y: 80, z: 0 });
  for (let s = q.s - 150; s < q.s + 150; s += 5) { g.crane.x = -s; g.look(); assert.notEqual(g.aim, q.i); }
});

test('入画后画圈是绕着前进方向滚一圈，速度不减', () => {
  const g = fresh(); Object.assign(g.crane, { x: -1200, y: 90, z: -20 }); g.toggleMode(); run(g, 0.5); g.found.fill(true); g.got.fill(true); g.takeEvents();
  const v = g.crane.speed, x0 = g.crane.x; g.circle(); run(g, 1.1);
  assert.equal(g.loop, null); assert.ok(g.crane.speed > v * 0.85); assert.ok(x0 - g.crane.x > 20);
});

// ---------- 收卷 ----------
test('收卷结果含得分、最高书体、最长连笔与圈点数', () => {
  const g = fresh(); g.got.fill(true); Object.assign(g.crane, { x: -(world.L + 20), y: 60 }); g.score = 1234; g.found[0] = true;
  run(g, 2); assert.equal(g.phase, 'done');
  for (const k of ['score', 'topTier', 'chainMax', 'sights', 'perfect']) assert.ok(k in g.result, k);
  assert.ok(g.result.score >= 1234); assert.equal(g.result.sights, 1);
});

// ---------- 追轻舟 ----------
test('轻舟的快慢随书体：平飞追不上，疾飞追得上', () => {
  const chase = (tier, boost) => {
    const g = fresh(); g.got.fill(true); g.found.fill(true); Object.assign(g.crane, { x: -(world.scroll.race.from - 2), y: 100 });
    for (let t = 0; t < 40 && g.phase === 'fly'; t += 1 / 60) {
      g.flow = tier + 0.5; g.addFlow(0); g.ink = 1; g.grace = 1; g.crane.y = 100;
      g.step(1 / 60, { x: 0, y: 0, boost: typeof boost === 'function' ? boost(t) : boost });
      if (g.takeEvents().some((e) => e.type === 'pass')) return t;
    }
    return Infinity;
  };
  for (const tier of [0, 1, 2, 3]) {
    assert.equal(chase(tier, false), Infinity, `书体 ${tier} 平飞就超过了`);
    const t = chase(tier, true); assert.ok(t > 1.5 && t < 6, `书体 ${tier} 一直疾飞用了 ${t} 秒`);
  }
});

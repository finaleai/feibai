// 各卷自己的玩法：乘风、点渔火、应钟声。
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./load.js');

const worlds = FB.scrolls.map((scroll) => FB.createWorld({ scroll }));
const having = (k) => worlds.find((w) => (Array.isArray(w[k]) ? w[k].length : w[k]));
const NONE = { x: 0, y: 0, boost: false }, BOOST = { x: 0, y: 0, boost: true };
const fresh = (w) => { const g = FB.createGame(w); g.start(); g.got.fill(true); g.found.fill(true); g.takeEvents(); return g; };
const run = (g, sec, input = NONE) => { const out = []; for (let t = 0; t < sec - 1e-9; t += 1 / 60) { g.step(1 / 60, typeof input === 'function' ? input(g) : input); out.push(...g.takeEvents()); } return out; };
const at = (t, k) => { const i = Math.floor(t.n * k) * 3; return [t.pts[i], t.pts[i + 1]]; };

test('每卷至少有一样自己的玩法', () => {
  for (const w of worlds) assert.ok(w.winds.length || w.lamps.length || w.bell || w.scroll.race, w.scroll.title);
  assert.ok(having('winds') && having('lamps') && having('bell'));
});

// ---------- 乘风 ----------
test('风道里飞得更快，爬升不减速，也省墨', () => {
  const w = having('winds'), t = w.winds[0], [x, y] = at(t, 0.25), a = fresh(w), b = fresh(w);
  Object.assign(a.crane, { x, y }); Object.assign(b.crane, { x, y: y > 60 ? y - 30 : y + 30 }); a.grace = b.grace = 9;
  const ev = run(a, 1.4), eb = run(b, 1.4);
  assert.ok(a.wind.on, '没有算作乘风'); assert.equal(b.wind.on, false);
  assert.ok(a.crane.speed > b.crane.speed + 9, `${a.crane.speed} 对 ${b.crane.speed}`); assert.ok(a.ink > b.ink, '没有省墨');
  assert.ok(a.flow > b.flow + 0.05); assert.ok(ev.some((e) => e.type === 'gust')); assert.ok(ev.some((e) => e.type === 'wind')); assert.ok(!eb.some((e) => e.type === 'wind'));
});

test('松着手也会顺着风道的起伏走', () => {
  const w = having('winds'), t = w.winds[0], g = fresh(w); const [x, y] = at(t, 0.1); Object.assign(g.crane, { x, y }); g.grace = 9;
  let far = 0; run(g, Math.min(4, t.total / 60), (G) => { if (G.crane.x > t.pts[(t.n - 1) * 3] + 30) far = Math.max(far, FB.threadNear(t, G.crane.x, G.crane.y, 0).d); return NONE; });
  assert.ok(far < t.w, `偏出风道 ${far.toFixed(1)}`);
});

test('逆着风道飞不得风', () => {
  const w = having('winds'), g = fresh(w), [x, y] = at(w.winds[0], 0.6); Object.assign(g.crane, { x, y, dir: -1 }); g.grace = 9;
  run(g, 0.8, { x: 1, y: 0, boost: false }); assert.equal(g.wind.on, false);
});

// ---------- 点渔火 ----------
test('夜里低飞掠过渔船，灯便亮了，一盏只算一次', () => {
  const w = having('lamps'), q = w.lamps[1], g = fresh(w); if (!g.night) g.toggleNight(); g.takeEvents();
  Object.assign(g.crane, { x: q.x + 22, y: 14 }); g.ink = 0.5; g.grace = 9; const f = g.flow, ev = run(g, 1.2);
  const e = ev.filter((v) => v.type === 'lamp' && v.i === q.i); assert.equal(e.length, 1); assert.equal(e[0].n, g.lamps.filter(Boolean).length); assert.ok(e[0].points > 0);
  assert.ok(g.ink > 0.5); assert.ok(g.flow > f);
  Object.assign(g.crane, { x: q.x + 22, y: 14 }); assert.ok(!run(g, 1.2).some((v) => v.type === 'lamp' && v.i === q.i));
});

test('飞得高点不着，白天也点不着', () => {
  const w = having('lamps'), q = w.lamps[1], a = fresh(w), b = fresh(w); if (!a.night) a.toggleNight(); if (b.night) b.toggleNight();
  Object.assign(a.crane, { x: q.x + 22, y: 46 }); Object.assign(b.crane, { x: q.x + 22, y: 14 }); a.grace = b.grace = 9; run(a, 1.2); const ev = run(b, 1.2);
  assert.equal(a.lamps[q.i], false); assert.equal(b.lamps[q.i], false); assert.ok(ev.some((e) => e.type === 'unlit'), '白天掠过要有回应');
});

test('点亮十二盏便满江灯火，只此一次；其余各盏照旧可点', () => {
  const w = having('lamps'), n = FB.LAMP_GOAL; assert.equal(n, 12); assert.ok(w.lamps.length > n);
  const at = (g, q) => { Object.assign(g.crane, { x: q.x + 22, y: 14, z: 0 }); g.grace = 9; return run(g, 1.2); };
  const g = fresh(w); if (!g.night) g.toggleNight(); for (let i = 0; i < n - 1; i++) g.lamps[i] = true;
  let ev = at(g, w.lamps[n - 1]); assert.ok(ev.some((e) => e.type === 'lamps' && e.points > 0 && e.n === n));
  ev = at(g, w.lamps[n]); assert.ok(ev.some((e) => e.type === 'lamp')); assert.ok(!ev.some((e) => e.type === 'lamps'));
});

// ---------- 应钟声 ----------
const ringing = () => { const w = having('bell'), g = fresh(w); Object.assign(g.crane, { x: -(w.bell.from + 30), y: 96 }); g.ink = 1; return g; };
const keep = (g) => { g.grace = 1; g.crane.y = 96; };
// 等到钟声的前沿离鹤只剩 left 秒
const until = (g, left, input = NONE) => { for (let i = 0; i < 1200; i++) { keep(g); g.step(1 / 60, input); g.takeEvents(); const v = g.toll.waves.find((q) => !q.passed); if (v && (v.d - v.r) / g.world.bell.speed < left) return v; } return null; };

test('到了钟声段，钟一下一下敲，声波一圈圈荡开', () => {
  const g = ringing(); const ev = run(g, g.world.bell.every * 2.4, (G) => { keep(G); return NONE; });
  assert.ok(ev.filter((e) => e.type === 'toll').length >= 2); assert.ok(g.toll.n >= 2);
});

test('声波荡到身上的一刻起手疾飞，得一段不耗墨的疾飞', () => {
  for (const early of [0.18, 0.02]) {
    const g = ringing(); assert.ok(until(g, early), '没有等到钟声'); const ink = g.ink, v0 = g.crane.speed, ev = [];
    for (let i = 0; i < 60; i++) { keep(g); g.step(1 / 60, i < 40 ? BOOST : NONE); ev.push(...g.takeEvents()); }
    assert.equal(ev.filter((e) => e.type === 'echo').length, 1, `提前 ${early} 秒起手没有应上`); assert.ok(g.crane.speed > v0 + 12); assert.ok(g.ink > ink - 0.02, `耗墨 ${ink - g.ink}`); assert.equal(g.toll.hits, 1);
  }
});

test('晚一点点起手也算，太晚就不算', () => {
  for (const [late, ok] of [[0.16, true], [0.6, false]]) {
    const g = ringing(); until(g, 0.02); let hit = false; for (let i = 0; i < 60; i++) { keep(g); g.step(1 / 60, i / 60 > late && i / 60 < late + 0.3 ? BOOST : NONE); hit = hit || g.takeEvents().some((e) => e.type === 'echo'); }
    assert.equal(hit, ok, `迟 ${late} 秒`);
  }
});

test('一直按着疾飞不算应钟，错过也不罚', () => {
  const g = ringing(); g.crane.x += 70; run(g, 0.8, (G) => { keep(G); return BOOST; }); until(g, 0.05, BOOST); g.ink = 1; const f = g.flow; let hit = false;     // 钟响之前就已按住
  for (let i = 0; i < 40; i++) { keep(g); g.step(1 / 60, BOOST); hit = hit || g.takeEvents().some((e) => e.type === 'echo'); }
  assert.equal(hit, false); assert.ok(g.flow >= f - 0.05); assert.equal(g.toll.hits, 0);
});

// ---------- 收卷 ----------
test('收卷时交代点了几盏灯、应了几声钟、乘风多远', () => {
  for (const w of worlds) {
    const g = fresh(w); Object.assign(g.crane, { x: -(w.L + 20), y: 60 }); run(g, 2); assert.equal(g.phase, 'done');
    assert.equal(g.result.lampTotal, w.lamps.length); for (const k of ['lamps', 'echoes', 'tolls', 'wind', 'windMax', 'water']) assert.equal(typeof g.result[k], 'number', k);
    assert.ok(w.winds.length ? g.result.windMax > 150 : g.result.windMax === 0);
  }
});

test('重来时灯灭、钟停', () => {
  const w = having('lamps'), g = fresh(w); g.lamps.fill(true); g.toll.n = g.toll.hits = 3; g.restart(); assert.ok(g.lamps.every((v) => !v)); assert.equal(g.toll.n, 0); assert.equal(g.toll.hits, 0);
});

test('月亮被山挡住时不能圈，露出来才能圈', () => {
  const w = FB.createWorld({ scroll: FB.scrolls[1] }), g = FB.createGame(w), q = w.sights.find((v) => v.type === 'moon'); g.start(); if (!g.night) g.toggleNight();
  const blocked = (e, dx, dy) => { for (let t = 180; t < 880; t += 3) if (w.hit(e.x + (-0.168 + dx) * t, e.y + (0.098 + dy) * t, e.z - t, 0.5, 0)) return true; return false; };
  let shown = 0, hidden = 0;
  for (let s = 100; s < w.L - 40; s += 20) {
    g.crane.x = -s; g.eye = { x: -s - 27, y: 62, z: 282 }; const all = [[0, 0], [0, 0.017], [-0.017, 0], [0.017, 0]].map(([a, b]) => blocked(g.eye, a, b)), v = g.framed(q);
    if (all.every(Boolean)) { hidden++; assert.equal(v, null, `s=${s} 月亮在山后，却能圈`); }
    if (!all.some(Boolean)) { shown++; assert.ok(v, `s=${s} 月亮露着，却圈不到`); }
  }
  assert.ok(hidden > 5 && shown > 20, `挡住 ${hidden} 处，露出 ${shown} 处`);
});

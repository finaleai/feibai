// 诗卷数据：字数、印文、笔画、图样都对得上；换山势不改原卷，同名的山势处处相同。
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./load.js');
const createBot = require('./bot.js');
const checks = require('./check.js');
require('../js/view/strokes.js'); require('../js/view/sprites.js');

const POEMS = {
  baidi: '朝辞白帝彩云间千里江陵一日还两岸猿声啼不住轻舟已过万重山',
  jiangxue: '千山鸟飞绝万径人踪灭孤舟蓑笠翁独钓寒江雪',
  fengqiao: '月落乌啼霜满天江枫渔火对愁眠姑苏城外寒山寺夜半钟声到客船',
};

test('三卷诗，一字不差', () => {
  assert.deepEqual(FB.scrolls.map((q) => q.id), Object.keys(POEMS));
  for (const q of FB.scrolls) assert.equal(q.lines.join(''), POEMS[q.id]);
});

for (const q of FB.scrolls) test(`《${q.title}》数据齐整`, () => {
  const n = q.lines.join('').length, per = q.lines[0].length;
  assert.ok(q.lines.every((l) => l.length === per)); assert.equal(q.spots.length, n); assert.equal(q.sections.length, q.lines.length); assert.equal(q.rows.length, q.lines.length);
  assert.equal(q.look.base.length, q.lines.length); assert.equal(q.look.tint.length, q.lines.length);
  for (const s of q.sections) { assert.equal(s.seal.length, 2); for (const ch of s.seal) assert.ok(q.lines.join('').includes(ch), `印文「${ch}」不在诗里`); assert.ok(s.name && s.bloom); }
  for (const ch of q.lines.join('')) assert.ok(FB.strokes[ch] && FB.strokes[ch].strokes.length > 0, `「${ch}」没有笔画`);
  const kinds = q.spots.map((s) => s[3]); for (const k of ['deep', 'moon', 'sun', 'plain']) assert.ok(kinds.includes(k), k); assert.equal(kinds[0], 'plain');
  for (const s of q.sights) if (s.cell) assert.ok(s.cell in FB.CELLS, s.cell);
  for (const s of [...(q.scene.props || []), ...(q.scene.boats || [])]) assert.ok(s[3] in FB.CELLS, s[3]); for (const s of q.scene.tops || []) assert.ok(s[3] in FB.CELLS, s[3]);
  assert.ok(new Set(q.sights.map((s) => s.name)).size === q.sights.length); assert.ok(q.sights.length >= 10);
});

const fly = (world, limit = 400) => { const g = FB.createGame(world), bot = createBot(world); g.start(); let t = 0; while (g.phase === 'fly' && t < limit) { g.step(1 / 60, bot(g)); t += 1 / 60; } return g; };
for (const scroll of FB.scrolls) test(`机器鹤能写成《${scroll.title}》`, () => {
  const w = FB.createWorld({ scroll }), g = fly(w), miss = w.glyphs.filter((_, i) => !g.got[i]).map((q) => q.ch).join('');
  assert.equal(g.phase, 'done', `停在 s=${(-g.crane.x).toFixed(0)}，缺「${miss}」，墨 ${g.ink.toFixed(2)}`); assert.equal(miss, ''); assert.ok(g.time > 50 && g.time < 200, `用时 ${g.time.toFixed(0)}`);
});

// ---------- 换山势 ----------
test('山势以干支为名，从日子推得出来', () => {
  assert.equal(FB.GANZHI.length, 60); assert.equal(FB.GANZHI[0], '甲子'); assert.equal(FB.GANZHI[59], '癸亥'); assert.equal(new Set(FB.GANZHI).size, 60);
  assert.equal(FB.dayOf(new Date(2000, 0, 7, 9)), 0); assert.equal(FB.dayOf(new Date(2000, 0, 7, 23, 59)), 0); assert.equal(FB.dayOf(new Date(2000, 0, 8, 0, 1)), 1); assert.equal(FB.dayOf(new Date(2000, 0, 6, 12)), 59);
});

test('换山势：同名处处相同，异名各不相同，原卷不动', () => {
  const src = FB.scrolls[0], before = JSON.stringify(src), a = FB.reshape(src, 3), b = FB.reshape(src, 3), c = FB.reshape(src, 4);
  assert.equal(JSON.stringify(src), before); assert.equal(JSON.stringify(a), JSON.stringify(b)); assert.notEqual(JSON.stringify(a.plane), JSON.stringify(c.plane)); assert.notEqual(JSON.stringify(a.spots), JSON.stringify(src.spots));
  assert.deepEqual(a.lines, src.lines); assert.equal(a.shape, 3); assert.equal(a.id, src.id);
  const kinds = (q) => q.spots.map((s) => s[3]).sort().join(); assert.equal(kinds(a), kinds(src), '各类字的数目不变');
});

// 六十种山势 × 三卷由 tools/check_seeds.js 全查，这里各抽一种
FB.scrolls.forEach((src, i) => test(`《${src.title}》换作${FB.GANZHI[7 + i * 19]}山势，仍处处合格`, () => {
  const w = FB.createWorld({ scroll: FB.reshape(src, 7 + i * 19) }); for (const [name, run] of checks) assert.deepEqual(run(w), [], name);
  const g = fly(w); assert.equal(g.phase, 'done'); assert.equal(g.count(), w.glyphs.length);
}));

// 印谱、墨色与旧迹：重玩时留得住的东西。
const { test } = require('node:test'), assert = require('node:assert/strict'), FB = require('./load.js');
const plain = { count: 28, total: 28, bumps: 2, grade: '妙品', topTier: 2, chainMax: 10, perfect: 5, sights: 3, sightTotal: 12, passed: false, lamps: 0, lampTotal: 0, echoes: 0, tolls: 0, wind: 0, water: 0, time: 120, score: 9000 };
const run = (r = {}, at = {}, log = {}) => FB.recordRun(log, { ...plain, ...r }, { id: 'baidi', shape: null, today: 5, ...at });

test('印谱十六方：印名两字，各不相同，都写明怎样得来', () => {
  assert.equal(FB.SEALS.length, 16); assert.equal(new Set(FB.SEALS.map((q) => q.name)).size, 16); assert.equal(new Set(FB.SEALS.map((q) => q.id)).size, 16);
  for (const q of FB.SEALS) { assert.equal([...q.name].length, 2, q.name); assert.ok(q.text.length >= 5 && q.text.length <= 20, `${q.name}：${q.text}`); }
});

test('每方印满足条件就得，差一点便不得', () => {
  // [印, 刚好满足, 差一点]，各为 [成绩, 场合, 旧账]
  const cases = {
    chucheng: [[{ count: 3 }], null], quanbi: [[{}], [{ count: 27 }]], wuxia: [[{ bumps: 0 }], [{ bumps: 0, count: 27 }]], jifeng: [[{ time: 90 }], [{ time: 90.5 }]],
    zuimo: [[{ topTier: 3 }], [{ topTier: 2 }]], lianzhu: [[{ chainMax: 20 }], [{ chainMax: 19 }]], zhongfeng: [[{ perfect: 15 }], [{ perfect: 14 }]], woyou: [[{ sights: 12 }], [{ sights: 11 }]],
    lingbo: [[{ water: 400 }], [{ water: 399 }]], yufeng: [[{ wind: 500 }], [{ wind: 499 }]], qingzhou: [[{ passed: true }], [{ passed: false }]],
    yuhuo: [[{ lamps: 12, lampTotal: 19 }], [{ lamps: 11, lampTotal: 19 }]], yingzhong: [[{ echoes: 5 }], [{ echoes: 4 }]], rike: [[{}, { shape: 5 }], [{}, { shape: 6 }]],
    sanjue: [[{}, {}, { full: ['jiangxue', 'fengqiao'] }], [{}, {}, { full: ['jiangxue'] }]],
    xingjiao: [[{}, { shape: 9 }, { shapes: Array.from({ length: 9 }, (_, i) => 'jiangxue#' + i) }], [{}, { shape: 9 }, { shapes: Array.from({ length: 8 }, (_, i) => 'jiangxue#' + i) }]],
  };
  assert.deepEqual(Object.keys(cases).sort(), FB.SEALS.map((q) => q.id).sort());
  for (const [id, [yes, no]] of Object.entries(cases)) { assert.ok(run(...yes).won.includes(id), `${id} 该得却没得`); if (no) assert.ok(!run(...no).won.includes(id), `${id} 不该得却得了`); }
  assert.ok(!run({ lamps: 0, lampTotal: 0 }).won.includes('yuhuo'), '没有渔火的卷不给渔火印'); assert.ok(!run({ time: 60, count: 27 }).won.includes('jifeng'), '没写全的快不算');
});

test('得过的印不再给，旧账一直累加，且不改动传入的记录', () => {
  const log = {}, a = run({ bumps: 0 }, {}, log), b = run({ bumps: 0 }, { shape: 3 }, a.log); assert.deepEqual(log, {});
  assert.ok(a.won.includes('wuxia') && !b.won.includes('wuxia')); assert.equal(b.log.runs, 2); assert.equal(b.log.chars, 56); assert.deepEqual(b.log.full, ['baidi']); assert.deepEqual(b.log.shapes, ['baidi#3']);
  assert.equal(b.log.seals.wuxia, 1, '记下是第几卷得的');
});

test('收卷后指出离得最近的下一方印，并写明差多少', () => {
  const at = { id: 'baidi', shape: null, today: 5 }, all = (but) => ({ seals: Object.fromEntries(FB.SEALS.filter((q) => !but.includes(q.id)).map((q) => [q.id, 1])), full: [], shapes: [] });
  let n = FB.nextSeal(all(['zhongfeng', 'lianzhu']), { ...plain, perfect: 13, chainMax: 6 }, at); assert.deepEqual([n.id, n.now, n.need], ['zhongfeng', 13, 15]);
  n = FB.nextSeal(all(['zhongfeng', 'lianzhu']), { ...plain, perfect: 2, chainMax: 18 }, at); assert.deepEqual([n.id, n.now, n.need], ['lianzhu', 18, 20]);
  n = FB.nextSeal(all(['yuhuo', 'lingbo']), { ...plain, water: 40 }, at); assert.equal(n.id, 'lingbo', '此卷没有渔火，不拿它当目标');
  n = FB.nextSeal(all(['yufeng', 'lingbo']), { ...plain, wind: 300, windMax: 480, water: 40 }, at); assert.equal(n.id, 'lingbo', '风道总长不够五百丈，不拿它当目标');
  n = FB.nextSeal(all(['yufeng', 'lingbo']), { ...plain, wind: 300, windMax: 840, water: 40 }, at); assert.equal(n.id, 'yufeng');
  n = FB.nextSeal(all(['yuhuo']), plain, at); assert.equal(n.id, 'yuhuo', '只剩这一方时仍然指出'); assert.equal(FB.nextSeal(all([]), plain, at), null);
  for (const q of FB.SEALS) { const [now, need] = q.at({ ...plain, ...{} }, at, { full: [], shapes: [] }); assert.ok(Number.isFinite(now) && need > 0, q.id); }
});

test('墨色：第一种本来就有，其余各由一方印换来', () => {
  assert.ok(FB.INKS.length >= 6); assert.equal(FB.INKS[0].need, null); const ids = new Set(FB.SEALS.map((q) => q.id));
  for (const k of FB.INKS.slice(1)) { assert.ok(ids.has(k.need), k.name); assert.equal(FB.inkOpen(k, {}), false); assert.equal(FB.inkOpen(k, { seals: { [k.need]: 1 } }), true); }
  for (const k of FB.INKS) { assert.equal(k.day.length, 3); assert.equal(k.night.length, 3); assert.equal([...k.name].length, 2); }
});

test('旧迹压成一小段文字，展开后与原路一致', () => {
  const w = FB.createWorld(), g = FB.createGame(w), bot = require('./bot.js')(w), path = []; g.start();
  while (g.phase === 'fly' && g.time < 200) { g.step(1 / 60, bot(g)); const c = g.crane; while (path.length <= g.time / 0.1) path.push([c.x, c.y, c.z, c.yaw, c.pitch, c.roll, c.boost ? 1 : 0, g.tier]); }
  path.splice(300, 0, null); const text = FB.packTrack(path), back = FB.unpackTrack(text);
  assert.equal(typeof text, 'string'); assert.ok(text.length < path.length * 20, `${path.length} 点占 ${text.length} 字节`); assert.equal(back.length, path.length); assert.equal(back[300], null);
  path.forEach((p, i) => { if (!p) return; const q = back[i]; for (let k = 0; k < 3; k++) assert.ok(Math.abs(p[k] - q[k]) < 0.1, `第 ${i} 点位置`); for (let k = 3; k < 6; k++) assert.ok(Math.abs(p[k] - q[k]) < 0.002, `第 ${i} 点姿态`); assert.equal(q[6], p[6]); assert.equal(q[7], p[7]); });
  assert.equal(FB.unpackTrack('坏掉的记录'), null); assert.equal(FB.unpackTrack(null), null);
});

test('与旧迹比快慢：同一处，谁先到', () => {
  const path = Array.from({ length: 101 }, (_, i) => [-i * 4, 50, 0, 0, 0, 0, 0, 0]);      // 每秒 40
  assert.ok(Math.abs(FB.trackTime(path, 200) - 5) < 0.06); assert.equal(FB.trackTime(path, 900), null); assert.equal(FB.trackTime(null, 10), null);
});

test('贴水飞过的路程记在成绩里', () => {
  const w = FB.createWorld({ scroll: { ...FB.scrolls[2], plane: [] } }), g = FB.createGame(w); g.start(); g.crane.x = -1000; let y0 = 14; for (let t = 0; t < 4; t += 1 / 60) g.step(1 / 60, { x: 0, y: Math.max(-1, Math.min(1, (y0 - g.crane.y) * 0.3)), boost: false });
  g.crane.x = -(w.L + 50); for (let t = 0; t < 5 && g.phase !== 'done'; t += 1 / 60) g.step(1 / 60, { x: 0, y: 0, boost: false });
  assert.equal(g.phase, 'done'); assert.ok(g.result.water > 60, `贴水 ${g.result.water}`);
});

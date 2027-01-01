// 分辨率随帧时增减：慢了就降；稳住一阵、又停下来的时候，再试着升回去。
const test = require('node:test'), assert = require('node:assert/strict');
const FB = require('./load.js');

// 连放若干帧。ms 可以是函数，按当前比例给出帧时
function play(p, s, frames, ms, idle = false) { for (let i = 0; i < frames; i++) s = p.next(typeof ms === 'function' ? ms(s, i) : ms, s, 1, idle); return s; }

test('每帧都够快时，分辨率一直是满的', () => { assert.equal(play(FB.createPace(), 1, 4000, 16.7), 1); assert.equal(play(FB.createPace(), 1, 4000, 6.9), 1); });

test('帧时偏长就逐级降低，不低于 0.3', () => {
  const p = FB.createPace(), cost = (s) => 24 + 30 * s * s, a = play(p, 1, 125, (s) => cost(s) / 1.6); assert.ok(a < 1 && a > 0.8, String(a));
  assert.equal(play(p, a, 4000, cost), 0.3);
});

test('先只降山水，鹤与字圈仍按屏幕像素画；山水降到 45% 还慢，才一起降', () => {
  assert.deepEqual(FB.layers(1), { scale: 1, fine: 1 }); assert.deepEqual(FB.layers(0.72), { scale: 0.72, fine: 1 }); assert.deepEqual(FB.layers(0.45), { scale: 0.45, fine: 1 });
  const low = FB.layers(0.3); assert.equal(low.scale, 0.3); assert.ok(low.fine > 0.6 && low.fine < 0.7, String(low.fine));
});

test('偶尔一次长停顿不算慢', () => { assert.equal(play(FB.createPace(), 1, 2000, (s, i) => (i % 300 === 150 ? 3000 : 16.7)), 1); });

test('接连每帧都超过 400 毫秒，也会在十几帧内降下来', () => { const s = play(FB.createPace(), 1, 14, 700); assert.ok(s < 0.8, String(s)); });

test('开头卡过一阵、之后一直顺畅：飞行中不动，停下来时升回去', () => {
  const p = FB.createPace(); let s = play(p, 1, 120, 45); assert.ok(s < 0.8);
  const low = s; s = play(p, s, 3000, 16.7); assert.equal(s, low, '飞行中不该变');
  s = play(p, s, 1200, 16.7, true); assert.ok(s > low, '停下来该升'); assert.equal(play(p, s, 9000, 16.7, true), 1);
});

test('升上去又变慢就退回来，试两次便不再试', () => {
  const p = FB.createPace(), cost = (s) => (s > 0.8 ? 34 : 16.7); let s = 1, ups = 0;
  for (let i = 0; i < 40000; i++) { const t = p.next(cost(s), s, 1, true); if (t > s) ups++; s = t; }
  assert.ok(s <= 0.8, String(s)); assert.ok(ups <= 4, '升了 ' + ups + ' 次');
});

test('帧率被屏幕或省电模式锁在 30：降了也不会更快，于是升回原样，不再乱降', () => {
  const p = FB.createPace(); let low = 1, s = 1;
  for (let i = 0; i < 700; i++) { s = p.next(33.4, s, 1, false); low = Math.min(low, s); }
  assert.equal(s, 1, '该回到满分辨率'); assert.ok(low >= 0.45, '试的时候鹤与字圈也不该变糊：' + low);
  assert.equal(play(p, s, 6000, 33.4), 1, '之后不再乱降');
  assert.ok(play(p, s, 400, (k) => 40 + 30 * k * k) < 1, '真的又变慢了，还是要降');
});

test('垂直同步下，连降两级帧时都没变，第三级才掉到 16.7：不能半路放弃', () => {
  const gpu = (s) => 32 * s * s, p = FB.createPace(), s = play(p, 1, 3000, (k) => Math.ceil(gpu(k) / 16.7) * 16.7);
  assert.ok(gpu(s) <= 16.7, `停在 ${s}，显卡还要 ${gpu(s).toFixed(1)} 毫秒`);
});

test('开场造山、刷小地图的那几秒不作数；换一卷也一样', () => {
  const p = FB.createPace(); let s = play(p, 1, 30, 120); assert.equal(s, 1, '开场'); s = play(p, s, 600, 16.7); assert.equal(s, 1);
  p.rest(); s = play(p, s, 30, 120); assert.equal(s, 1, '换卷'); assert.equal(play(p, s, 600, 16.7), 1);
  assert.ok(play(p, s, 300, (k) => 15 + 30 * k * k) < 1, '过后真的慢，仍要降');
});

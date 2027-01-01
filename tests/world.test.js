// 山水的骨架：每卷都过同一份检查，再查几条只看一次的。
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./load.js');
const checks = require('./check.js');

for (const scroll of FB.scrolls) {
  const world = FB.createWorld({ scroll });
  for (const [name, run] of checks) test(`《${scroll.title}》${name}`, () => assert.deepEqual(run(world), []));
}

const world = FB.createWorld();

test('世界每次生成都相同', () => {
  const pick = (w) => w.peaks.map((p) => [p.x, p.z, p.R, p.H, p.k]);
  assert.deepEqual(pick(FB.createWorld()), pick(world));
});

test('山体内部判为碰撞，山顶之上不判', () => {
  const p = world.peaks.find((p) => p.plane && p.H > 50);
  const [ax, az] = world.axis(p, 0.4);
  assert.ok(world.hit(ax, p.H * 0.4, az, 0, 1));
  const [tx, tz] = world.axis(p, 1);
  assert.equal(world.hitPeak(p, tx, p.H + 3, tz, 1, 1), null);
});

test('碰撞法线指向山外', () => {
  const p = world.peaks.find((p) => p.plane && p.H > 50);
  const y = p.H * 0.4, [ax, az] = world.axis(p, 0.4);
  const h = world.hitPeak(p, ax + 4, y, az, 1, 1);
  assert.ok(h.nx > 0.7, `nx=${h.nx}`);
  assert.equal(world.hitPeak(p, ax + 4 + h.nx * (h.depth + 0.6), y, az + h.nz * (h.depth + 0.6), 0, 1), null);
});

test('南岸高山只在入画后隆起', () => {
  const p = world.peaks.find((p) => p.south);
  const [ax, az] = world.axis(p, 0.3);
  assert.equal(world.hitPeak(p, ax, p.H * 0.3, az, 0, 0), null);
  assert.ok(world.hitPeak(p, ax, p.H * 0.3, az, 0, 1));
});

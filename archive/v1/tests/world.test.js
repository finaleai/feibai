const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./load.js');

const world = FB.createWorld();
const POEM = '朝辞白帝彩云间千里江陵一日还两岸猿声啼不住轻舟已过万重山';

// 球面上均匀取点，用来检查一处空间是否开阔
function sphere(n) {
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y), a = i * 2.399963;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
}

test('二十八字按诗句顺序沿画卷排开', () => {
  assert.equal(world.glyphs.map((g) => g.ch).join(''), POEM);
  for (let i = 1; i < 28; i++) assert.ok(world.glyphs[i].s > world.glyphs[i - 1].s, `第 ${i} 字顺序`);
  assert.ok(world.glyphs[0].s > 60);
  assert.ok(world.glyphs[27].s < world.L);
});

test('世界每次生成都相同', () => {
  const pick = (w) => w.peaks.map((p) => [p.x, p.z, p.R, p.H, p.k]);
  assert.deepEqual(pick(FB.createWorld()), pick(world));
});

test('每个字周围都有飞行空间', () => {
  for (const g of world.glyphs) {
    for (const [dx, dy, dz] of sphere(60)) {
      const p = [-g.s + dx * 11, g.y + dy * 11, g.z + dz * 11];
      assert.equal(world.hit(...p, 0, 1), null, `「${g.ch}」附近有山体`);
    }
  }
});

test('非远山字都落在画卷平面、可飞高度之内', () => {
  for (const g of world.glyphs.filter((g) => g.kind !== 'deep')) {
    assert.equal(g.z, 0, g.ch);
    assert.ok(g.y >= 16 && g.y <= 96, `${g.ch} y=${g.y}`);
  }
});

test('远山里的字从画卷视角看得见', () => {
  const deep = world.glyphs.filter((g) => g.kind === 'deep');
  assert.ok(deep.length >= 5);
  const cam = FB.SCROLL_CAM;
  for (const g of deep) {
    assert.ok(g.z < -50, `${g.ch} 应在远处`);
    for (let i = 1; i < 80; i++) {
      const t = i / 80;
      const y = cam.y + (g.y - cam.y) * t, z = cam.z + (g.z - cam.z) * t;
      assert.equal(world.hit(-g.s, y, z, 1, 0), null, `「${g.ch}」被挡在 z=${z.toFixed(0)}`);
    }
  }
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

test('画卷平面上的每座山都能从上方飞越', () => {
  for (let s = -40; s < world.L + 60; s += 3) {
    assert.ok(world.heightAt(-s, 0, 0) < FB.BAND.max - 12, `s=${s} 太高`);
  }
});

test('南岸高山只在入画后隆起', () => {
  const p = world.peaks.find((p) => p.south);
  const [ax, az] = world.axis(p, 0.3);
  assert.equal(world.hitPeak(p, ax, p.H * 0.3, az, 0, 0), null);
  assert.ok(world.hitPeak(p, ax, p.H * 0.3, az, 0, 1));
});

test('峡谷以外，展卷时远山之上留有天空', () => {
  const cam = FB.SCROLL_CAM;
  const over = world.peaks.filter((p) => {
    const s = -p.x;
    if (p.south || p.plane || p.fore || (s > 1700 && s < 2800)) return false;
    return (p.H - cam.y) / (cam.z - p.z) > 0.135;
  });
  assert.deepEqual(over.map((p) => [Math.round(-p.x), Math.round(p.z), Math.round(p.H)]), []);
});

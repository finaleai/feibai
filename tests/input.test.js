// 鼠标与手柄的换算：都化成 {x, y, boost}，与键盘走同一条路。
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./load.js');
require('../js/ui/input.js');

const W = 1440, H = 810, at = { x: 920, y: 400 };
const scroll = (mx, my) => FB.steerByMouse('scroll', { x: mx, y: my }, at, W, H), free = (mx, my) => FB.steerByMouse('free', { x: mx, y: my }, at, W, H);

test('展卷时鹤朝光标的高度飞，到了就平', () => {
  assert.ok(scroll(600, 200).y > 0.9); assert.ok(scroll(600, 700).y < -0.9);
  assert.ok(Math.abs(scroll(600, 401).y) < 0.05);
  assert.ok(scroll(600, 380).y > 0 && scroll(600, 380).y < 0.5, '小偏差只作小调整');
});

test('展卷时光标在前方则前行，远远落在身后才回头', () => {
  assert.ok(scroll(500, 400).x < 0); assert.ok(scroll(1000, 400).x <= 0, '稍稍偏后不算回头');
  assert.ok(scroll(1390, 400).x > 0.3);
});

test('入画时光标离画面中心越远转得越急，中间有一小块不动', () => {
  const c = free(W / 2 + 6, H * 0.46 - 4); assert.equal(c.x, 0); assert.equal(c.y, 0);
  const a = free(W / 2 + 90, H * 0.46).x, b = free(W / 2 + 260, H * 0.46).x, d = free(W - 10, H * 0.46).x;
  assert.ok(a > 0 && a < 0.35, `近处 ${a}`); assert.ok(b > a * 2); assert.equal(d, 1);
  assert.ok(free(W / 2, 60).y > 0.8); assert.ok(free(W / 2, H - 60).y < -0.8);
});

test('手柄：摇杆有死区，向上推为升，A 疾飞', () => {
  const pad = (ax, ay, pressed = []) => ({ axes: [ax, ay, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })) });
  assert.deepEqual(FB.steerByPad(pad(0.1, -0.12)), { x: 0, y: 0, boost: false });
  const s = FB.steerByPad(pad(-0.9, -0.9)); assert.ok(s.x < -0.7 && s.y > 0.7);
  assert.equal(FB.steerByPad(pad(0, 0, [0])).boost, true); assert.equal(FB.steerByPad(pad(0, 0, [7])).boost, true);
  assert.equal(FB.steerByPad(pad(0, 0, [12])).y, 1); assert.equal(FB.steerByPad(pad(0, 0, [14])).x, -1);
});

// 音乐的骨架：动机要有句读，音都落在五声里。
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('./load.js');
require('../js/ui/audio.js');

test('动机两小节一句，起于第一拍，落在主音，句尾留白', () => {
  for (let seed = 1; seed < 60; seed++) for (const dense of [0.2, 0.5, 1]) {
    const m = FB.makeMotif(FB.math.rng(seed), dense);
    assert.equal(m.length, 16); assert.notEqual(m[0], null); assert.equal(m[12] % 5, 0); assert.equal(m[14], null); assert.equal(m[15], null);
    for (const n of m) if (n !== null) assert.ok(n >= 4 && n <= 12);
  }
});

test('密度越大，音越多', () => {
  const count = (d) => { let n = 0; for (let s = 1; s < 80; s++) n += FB.makeMotif(FB.math.rng(s), d).filter((v) => v !== null).length; return n; };
  assert.ok(count(1) > count(0.2) * 1.4);
});

test('五声：每五级高一个八度', () => {
  for (let n = -5; n < 12; n++) assert.ok(Math.abs(FB.pentaFreq(n + 5) / FB.pentaFreq(n) - 2) < 1e-9);
});

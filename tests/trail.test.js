// 笔迹的几何：转弯处要圆，笔尖要跟住尾羽，缓冲区不能写爆
const test = require('node:test'), assert = require('node:assert/strict');
for (const f of ['core/math', 'view/mat', 'view/crane']) require(`../js/${f}.js`);
const FB = globalThis.FB, SIZE = 8, across = (v) => v[4] / v[7];             // across：着色器里怎样得到横向位置（正负一为笔画两边）

// 沿一条路飞，返回笔迹中心线上的点（同一截面左右两点的中点）
function fly(path, gap, frames, px = 0.0011) {
  const T = FB.createTrail(), G = { phase: 'fly', paused: false, ink: 1, crane: { vy: 0, turn: 0, boost: false } }, cam = [0, 60, 280];
  let tail; for (let i = 0; i < frames; i++) { tail = path(i / 60); T.update(1 / 60, G, tail, gap, cam, 3, true, px); }
  const mid = []; for (let i = 0; i < T.count; i += 2) { const o = i * SIZE; mid.push([0, 1, 2].map((k) => (T.data[o + k] + T.data[o + SIZE + k]) / 2)); }
  return { T, mid, tail };
}
const bend = (p) => { let most = 0; for (let i = 1; i < p.length - 1; i++) { const a = p[i].map((v, k) => v - p[i - 1][k]), b = p[i + 1].map((v, k) => v - p[i][k]), la = Math.hypot(...a), lb = Math.hypot(...b); if (la < 1e-3 || lb < 1e-3) continue; most = Math.max(most, Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / la / lb))); } return (most * 180) / Math.PI; };

test('急转弯处的笔迹是圆的，相邻两段的夹角不超过八度', () => {
  const R = 6, v = 36, turn = (t) => { const s = v * t, a = Math.min(Math.PI, Math.max(0, (s - 60) / R)); return s < 60 ? [-s, 60, 0] : a < Math.PI ? [-60 - R * Math.sin(a), 60 + R - R * Math.cos(a), 0] : [-60 + (s - 60 - R * Math.PI), 60 + 2 * R, 0]; };
  for (const gap of [1.7, 0.46]) { const { mid } = fly(turn, gap, 180); assert.ok(mid.length > 40); const b = bend(mid); assert.ok(b < 8, `间距 ${gap} 时夹角 ${b.toFixed(1)}°`); }
});
test('直飞时不多添点，笔尖停在尾羽上', () => {
  const { T, mid, tail } = fly((t) => [-30 * t, 60, 0], 1.7, 240); assert.ok(T.count / 2 <= 30 * 4 / 1.7 + 3, '添了多余的点：' + T.count / 2);
  assert.ok(Math.hypot(...mid[mid.length - 1].map((v, k) => v - tail[k])) < 1e-3);
});
test('一路急转也写不爆缓冲区，数值都有限', () => {
  const { T } = fly((t) => [-40 * t + 5 * Math.sin(t * 9), 60 + 6 * Math.sin(t * 11), 5 * Math.cos(t * 9)], 0.46, 900);
  assert.ok(T.count > 200 && T.count * SIZE <= T.data.length); for (let i = 0; i < T.count * SIZE; i++) assert.ok(Number.isFinite(T.data[i]));
});
test('疾飞一开一收，笔画的粗细渐渐变，不出台阶', () => {
  const T = FB.createTrail(), c = { vy: 0, turn: 0, boost: false }, G = { phase: 'fly', paused: false, ink: 1, crane: c };
  for (let i = 0; i < 200; i++) { c.boost = i % 80 > 50; c.vy = i % 90 > 60 ? 34 : 0; T.update(1 / 60, G, [-0.6 * i, 60, 0], 1.7, [-60, 60, 280], 0, true, 0); }
  const wide = []; for (let i = 0; i < T.count - 16; i += 2) { const o = i * SIZE; wide.push(Math.hypot(...[0, 1, 2].map((k) => T.data[o + k] - T.data[o + SIZE + k]))); }
  assert.ok(Math.max(...wide) / Math.min(...wide) > 1.4, '提按没有粗细之分'); let step = 1; for (let i = 1; i < wide.length; i++) step = Math.max(step, wide[i] / wide[i - 1], wide[i - 1] / wide[i]); assert.ok(step < 1.2, '一步变了 ' + step.toFixed(2) + ' 倍');
});
test('收尖处的细丝是直的：一段拆成两个三角形，横向位置在对角线上接得上', () => {
  const { T } = fly((t) => [-36 * t, 60, 0], 1.7, 240, 0), at = (i) => Array.from(T.data.subarray(i * SIZE, (i + 1) * SIZE)), mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t), half = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2;
  let worst = 0, taper = 0;
  for (let i = 0; i + 3 < T.count; i += 2) {
    const [L0, R0, L1, R1] = [at(i), at(i + 1), at(i + 2), at(i + 3)], h0 = half(L0, R0), h1 = half(L1, R1), side = [0, 1, 2].map((k) => (R0[k] - L0[k]) / h0 / 2); taper = Math.max(taper, h0 / h1);
    for (const t of [0.25, 0.5, 0.75]) {                          // 对角线 R0—L1 上的点：插值所得，应当等于它离中线的真实远近
      const p = mix(R0, L1, t), c = mix(mix(L0, R0, 0.5), mix(L1, R1, 0.5), t), off = [0, 1, 2].reduce((m, k) => m + (p[k] - c[k]) * side[k], 0);
      worst = Math.max(worst, Math.abs(across(p) - (across(R0) * off) / (h0 + (h1 - h0) * t)));
    }
  }
  assert.ok(taper > 1.5, '笔尖没有收'); assert.ok(worst < 0.02, `最多差 ${worst.toFixed(2)} 个半笔宽`);
});

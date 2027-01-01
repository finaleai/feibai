// 山体网格：渲染时不画背面，所以每个三角形都得朝外，否则山上会出洞。
const test = require('node:test'), assert = require('node:assert/strict');
const FB = require('./load.js'); require('../js/view/mat.js'); require('../js/view/mesh.js');
const templates = FB.peakTemplates(), mesh = FB.peakMeshes(templates);

test('十五种山各有四级精细度，画面上越小的越省', () => {
  assert.equal(mesh.parts.length, templates.length);
  for (const p of mesh.parts) { assert.equal(p.length, 4); for (let i = 1; i < 4; i++) assert.ok(p[i].count < p[i - 1].count); }
  assert.equal(mesh.parts.flat().reduce((t, q) => t + q.count, 0), mesh.idx.length); assert.ok(mesh.verts.every(Number.isFinite));
  assert.deepEqual([2000, 701, 300, 120, 40].map(FB.peakLevel), [0, 0, 1, 2, 3]);
});

test('每个三角形都朝外', () => {
  const V = mesh.verts, N = 9; let bad = 0, all = 0;
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const [a, b, c] = [mesh.idx[t] * N, mesh.idx[t + 1] * N, mesh.idx[t + 2] * N], u = [0, 1, 2].map((k) => V[b + k] - V[a + k]), w = [0, 1, 2].map((k) => V[c + k] - V[a + k]);
    const n = FB.mat.cross(u, w), l = Math.hypot(...n); if (l < 1e-9) continue; all++;                                    // 山尖收成一点，那一圈有一半是没有面积的
    const m = [3, 4, 5].map((k) => V[a + k] + V[b + k] + V[c + k]); if (FB.mat.dot(n, m) / l < -0.05) bad++;
  }
  assert.ok(all > 1e5, '三角形 ' + all); assert.equal(bad, 0, `${all} 个里有 ${bad} 个朝里`);
});

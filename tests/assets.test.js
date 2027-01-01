// 交付物本身：字体够不够用、脚本有没有漏挂、是否真的不依赖网络。
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]));
const scripts = walk('js').filter((f) => f.endsWith('.js')), html = read('index.html'), css = read('css/fonts.css');

test('内嵌字体收齐了界面上的每一个字', () => {
  const m = css.match(/收字：(.+?) \*\//); assert.ok(m, 'fonts.css 里没有收字清单，请运行 python3 tools/build_fonts.py'); const have = new Set(m[1]);
  const lack = new Set(); for (const f of ['index.html', ...scripts]) for (const c of read(f).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, '')) if (c.charCodeAt(0) > 0x2000 && !have.has(c)) lack.add(c);
  assert.equal([...lack].join(''), '', '缺字，请运行 python3 tools/build_fonts.py');
});

test('每个脚本都挂在页面上，且只挂一次', () => {
  const tags = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]); assert.deepEqual([...tags].sort(), scripts.sort());
});

test('不向网络要任何东西：双击 index.html 就能玩', () => {
  for (const f of ['index.html', 'css/style.css', ...scripts]) { const t = read(f).replace(/http:\/\/www\.w3\.org\/\S+/g, ''); assert.ok(!/https?:\/\/|\bfetch\(|XMLHttpRequest|\bimport\(|type="module"|@import/.test(t), f); }
  assert.ok(!/url\((?!data:)/.test(css));
});

test('字体许可随附', () => { const t = read('fonts/OFL.txt'); assert.match(t, /SIL OPEN FONT LICENSE Version 1\.1/); assert.match(t, /Copyright/); });

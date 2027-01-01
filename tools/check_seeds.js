// 六十种山势逐一检查：每种都要过 tests/check.js 的全部条件，机器鹤也要能写完全诗。
// 用法：node tools/check_seeds.js            检查三卷六十种，分进程并行
//       node tools/check_seeds.js --fix      改过地势或诗卷后，重新算出 js/core/shape.js 里的备选表
//       node tools/check_seeds.js jiangxue 0 10     只查某一卷的几种
const { fork } = require('node:child_process'), os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const FB = require('../tests/load.js'), checks = require('../tests/check.js'), createBot = require('../tests/bot.js');
const args = process.argv.slice(2), fix = args.includes('--fix'), [id, a, b] = args.filter((v) => v !== '--fix');

function verify(scroll, quick) {
  const out = [], w = FB.createWorld({ scroll });
  for (const [name, run] of checks) { let r; try { r = run(w); } catch (e) { r = ['出错：' + e.message]; } if (r.length) { out.push(`${name}：${r.slice(0, 3).join('；')}`); if (quick) return [out, 0]; } }
  const g = FB.createGame(w), bot = createBot(w); g.start(); let t = 0; while (g.phase === 'fly' && t < 300) { g.step(1 / 60, bot(g)); t += 1 / 60; }
  if (g.phase !== 'done' || g.count() < w.glyphs.length) out.push(`机器鹤停在 s=${(-g.crane.x).toFixed(0)}，写成 ${g.count()} 字，墨 ${g.ink.toFixed(2)}`);
  return [out, g.time];
}

if (id) {
  const src = FB.scrolls.find((q) => q.id === id), rows = [];
  for (let k = +a; k < +b; k++) {
    let salt = fix ? 0 : undefined, [bad, time] = verify(FB.reshape(src, k, salt), fix);
    if (fix) while (bad.length && salt < 24) { salt++; [bad, time] = verify(FB.reshape(src, k, salt), true); }
    rows.push({ title: src.title, id, name: FB.GANZHI[k], k, bad, time, salt });
  }
  if (process.send) process.send(rows); else for (const r of rows) console.log(r.title, r.k, r.name, r.bad.length ? r.bad.join('\n    ') : '合格', r.time.toFixed(0) + 's');
} else {
  const jobs = []; for (const q of FB.scrolls) for (let k = 0; k < 60; k += 6) jobs.push([q.id, k, k + 6]);
  const all = []; let on = 0; const max = Math.max(2, Math.min(10, os.cpus().length - 4)), t0 = Date.now();
  const done = () => {
    const bad = all.filter((r) => r.bad.length).sort((x, y) => x.id.localeCompare(y.id) || x.k - y.k); for (const r of bad) console.log(`✖ ${r.title} ${r.k} ${r.name}\n    ${r.bad.join('\n    ')}`);
    if (fix) {
      const table = FB.scrolls.map((q) => `${q.id}: { ${all.filter((r) => r.id === q.id && r.salt).sort((x, y) => x.k - y.k).map((r) => `${r.k}: ${r.salt}`).join(', ')} }`).join(', ');
      const file = path.join(__dirname, '../js/core/shape.js'), src = fs.readFileSync(file, 'utf8'); fs.writeFileSync(file, src.replace(/const RETRY = \{.*\};/, `const RETRY = { ${table} };`)); console.log('备选表已写入 js/core/shape.js：', table);
    }
    console.log(`共 ${all.length} 种，合格 ${all.length - bad.length}，机器鹤用时 ${Math.min(...all.map((r) => r.time)).toFixed(0)}–${Math.max(...all.map((r) => r.time)).toFixed(0)} 秒，检查耗时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`); process.exitCode = bad.length ? 1 : 0;
  };
  const next = () => {
    if (!jobs.length) { if (!on) done(); return; }
    on++; const c = fork(__filename, [...jobs.shift().map(String), ...(fix ? ['--fix'] : [])]); c.on('message', (m) => all.push(...m)); c.on('exit', () => { on--; next(); });
  };
  for (let i = 0; i < max; i++) next();
}

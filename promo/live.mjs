// 实机段的驱动：在无头浏览器里打开真正的 index.html，用键盘从头飞，逐帧截下连同界面在内的整幅画面。
// 用法：
//   node promo/live.mjs scan  <段名|卷名…>                         不画图飞完全程，列出事件的时刻，用来挑段落
//   node promo/live.mjs still <段名> --at 1.2,3.4 [--out 目录]      单帧
//   node promo/live.mjs sheet <段名> [--every 30] [--cols 5]         小样拼图
//   node promo/live.mjs final <段名…> [--out 目录]                   成片用的分镜，60 帧，另存音效 <段名>.wav 与事件 <段名>.json
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, normalize, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../tests/browser.mjs';
import { SHOTS, VIEW } from './live-shots.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const [cmd, ...rest] = process.argv.slice(2), opt = {}, names = [];
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) opt[rest[i].slice(2)] = rest[++i]; else names.push(rest[i]);
const OUT = resolve(opt.out || join(ROOT, 'promo/work')); await mkdir(OUT, { recursive: true });
const [W, H, D] = opt.view ? opt.view.split('x').map(Number) : VIEW, INJECT = await readFile(new URL('live.js', import.meta.url), 'utf8');

let wav = null;
const server = createServer(async (q, r) => {
  if (q.method === 'POST') { const parts = []; for await (const c of q) parts.push(c); await wav(Buffer.concat(parts)); r.writeHead(200); return r.end(); }
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    let d = await readFile(join(ROOT, path));
    // 只动声音：片子有自己的配乐，游戏的伴奏不录，音效照录；声音里的随机数换成单独一副
    if (path.endsWith('js/ui/audio.js')) { const s = d.toString(), a = 'bar16(G, seq.t - t); ', b = 'R = Math.random;'; if (!s.includes(a) || !s.includes(b)) throw new Error('audio.js 改过，录制脚本要跟着改'); d = s.replace(a, '').replace(b, 'R = globalThis.__DICE || Math.random;'); }
    r.writeHead(200, { 'content-type': TYPE[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(d);
  } catch (e) { if (e.code !== 'ENOENT') console.error(e.message); r.writeHead(404); r.end(); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
if (!process.env.CHROME) process.env.CHROME = fileURLToPath(new URL('chrome-mesa.sh', import.meta.url));

const encoder = (args) => {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok, no) => p.on('close', (c) => (c ? no(new Error('ffmpeg 退出 ' + c)) : ok())));
  p.stdin.on('error', () => {});
  return { put: (b) => new Promise((ok, no) => { p.stdin.write(b, (e) => (e ? no(e) : ok())); }), end: () => { p.stdin.end(); return done; } };
};
const BT709 = ['-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv444p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
const PNGS = (fps) => ['-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', '-'];

// 打开一段：存档照给，载入页面，等游戏就绪，再照剧本飞到开录的地方
async function open(shot, scan) {
  const p = await launch(scan ? { width: 960, height: 540 } : { width: W, height: H, dpr: D }), before = (source) => p.send('Page.addScriptToEvaluateOnNewDocument', { source });
  const store = { last: shot.scroll, learned: {}, ...(shot.store || {}) };
  await before(`globalThis.__SEED = ${shot.seed || 7}; for (const [k, v] of Object.entries(${JSON.stringify(store)})) localStorage.setItem('feibai.' + k, JSON.stringify(v));`); await before(INJECT);
  await p.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  await p.until('!!(window.LIVE && document.readyState === "complete")'); if (scan) await p.eval('LIVE.scan = true; null');
  await p.eval('LIVE.boot().then(() => null)');
  const drawOff = `(() => { const s = FB.app.stage; if (!s.__draw) s.__draw = s.draw; s.draw = () => {}; })()`;
  if (!scan && !shot.live) await p.eval(drawOff + '; null');                     // 飞到开录处之前不必画
  await p.eval(`(${shot.script.toString()})(LIVE).then(() => null)`);
  p.drawOn = () => p.eval('(() => { const s = FB.app.stage; if (s.__draw) s.draw = s.__draw; })(); null');
  p.bad = () => p.logs.filter((l) => /^\[(error|exception|warning)\]/.test(l) && !/GPU stall|swiftshader|GroupMarkerNotSet/i.test(l));
  return p;
}
const grab = async (p) => { await p.eval('LIVE.show()'); return Buffer.from((await p.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64'); };

const line = (e) => { const { f, type, s, cy, mode, night, tier, ...more } = e; return `${String(f).padStart(6)} ${(f / 60).toFixed(2).padStart(7)}s s=${String(s).padStart(4)} y=${String(cy).padStart(3)} ${mode === 'free' ? '入画' : '展卷'}${night ? '夜' : '昼'}${tier ?? ''} ${type} ${Object.entries(more).filter(([k]) => !['x', 'y', 'z', 'nx', 'nz'].includes(k)).map(([k, v]) => `${k}=${typeof v === 'number' ? Math.round(v * 100) / 100 : v}`).join(' ')}`; };
try {
  for (const id of names) {
    const shot = SHOTS[id]; if (!shot) throw new Error('没有这一段：' + id);
    const t0 = Date.now(), p = await open(shot, cmd === 'scan');
    try {
      if (cmd === 'scan') {
        if (shot.whole) await p.eval(`LIVE.run(${shot.whole}).then(() => null)`);
        const log = await p.eval('LIVE.log'), skip = opt.all ? [] : ['ride', 'skim', 'wind', 'toll', 'chime'];
        console.log(`== ${id}（${((Date.now() - t0) / 1000).toFixed(0)}s）`); for (const e of log) if (!skip.includes(e.type)) console.log(line(e));
        console.log(await p.eval('(() => { const G = FB.app.game, r = G.result; return JSON.stringify({ n: LIVE.n, phase: G.phase, s: G.s(), count: G.count(), bumps: G.bumps, score: G.score, r: r && { grade: r.grade, time: r.time, perfect: r.perfect, sights: r.sights, lamps: r.lamps, echoes: r.echoes, tier: r.topTier } }); })()'));
        if (opt.store) await writeFile(join(OUT, id + '.store.json'), await p.eval('JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("feibai.")).map((k) => [k.slice(7), JSON.parse(localStorage[k])])))'));
      } else {
        await p.drawOn(); const N = Math.min(shot.frames, +(opt.n || 1e9)), n0 = await p.eval('LIVE.n'); await p.eval('LIVE.log = []; LIVE.keys = []; null');
        if (cmd === 'still') {
          let f = 0; for (const at of String(opt.at || '0').split(',').map(Number)) { const n = Math.round(at * 60) + 1 - f; if (n > 1) { await p.eval('(() => { const s = FB.app.stage; s.__draw = s.__draw || s.draw; s.draw = () => {}; })(); null'); await p.eval(`LIVE.run(${n - 1}).then(() => null)`); await p.drawOn(); } await p.eval('LIVE.run(1).then(() => null)'); f += n; await writeFile(join(OUT, `${id}-${at}.png`), await grab(p)); }
        } else if (cmd === 'sheet') {
          const every = +(opt.every || 30), cols = +(opt.cols || 5), n = Math.ceil(N / every), e = encoder([...PNGS(1), '-vf', `scale=${opt.tile || 640}:-2,tile=${cols}x${Math.ceil(n / cols)}:padding=4:color=0x808080`, '-frames:v', '1', join(OUT, id + '.png')]);
          for (let i = 0; i < N; i++) { const on = i % every === 0; if (on) await p.drawOn(); else if (i % every === 1) await p.eval('(() => { const s = FB.app.stage; s.__draw = s.__draw || s.draw; s.draw = () => {}; })(); null'); if (on) { await p.eval('LIVE.run(1).then(() => null)'); await e.put(await grab(p)); } else { const m = Math.min(every - 1, N - i); await p.eval(`LIVE.run(${m}).then(() => null)`); i += m - 1; } }
          await e.end();
        } else {
          const e = encoder([...PNGS(60), ...BT709, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '7', '-threads', '3', join(OUT, id + '.mkv')]); let put = null; const t1 = Date.now();
          for (let i = 0; i < N; i++) { await p.eval('LIVE.step().then(() => null)'); const b = await grab(p); if (put) await put; put = e.put(b); if (i % 60 === 59) console.log(`${id} ${i + 1}/${N}  每帧 ${Math.round((Date.now() - t1) / (i + 1))}ms`); }
          await put; await e.end();
        }
        await writeFile(join(OUT, id + '.json'), JSON.stringify({ id, frames: N, log: (await p.eval('LIVE.log')).map((e) => ({ ...e, t: +((e.f - n0 - 1) / 60).toFixed(3) })), keys: (await p.eval('LIVE.keys')).map(([n, k, on]) => [+((n - n0 - 1) / 60).toFixed(3), k, on]) }));
      }
      if (opt.sound || cmd === 'final') {
        wav = async (b) => { const e = encoder(['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', '-', '-c:a', 'pcm_f32le', join(OUT, id + '.wav')]); await e.put(b); await e.end(); };
        const ok = await p.eval('(async () => { if (!LIVE.audio || !LIVE.heard) return "没有录音"; const b = await LIVE.audio.render(), n = b.length, o = new Float32Array(n * 2), l = b.getChannelData(0), r = b.getChannelData(1); for (let i = 0; i < n; i++) { o[i * 2] = l[i]; o[i * 2 + 1] = r[i]; } await fetch("/wav", { method: "POST", body: o }); return "音效 " + (n / 48000) + "s，开录前 " + LIVE.heard.toFixed(2) + "s"; })()'); console.log(id, ok);
      }
      console.log(`${id} 用时 ${((Date.now() - t0) / 1000).toFixed(0)}s`); if (p.bad().length) console.log(p.bad().slice(0, 8).join('\n'));
    } finally { await p.close(); }
  }
} finally { server.close(); }

// 放映台的驱动：起一个只在本机的小服务器，让无头浏览器逐帧算画，帧直接送进 ffmpeg，不落盘。
// 用法：
//   node promo/render.mjs sheet <镜头…> [--w 480] [--every 30] [--cols 6] [--out 目录]     小样拼图
//   node promo/render.mjs still <镜头> --at 1.2,3.4 [--w 1920] [--out 目录]                   单帧
//   node promo/render.mjs clip  <镜头> [--w 640] [--fps 30] [--out 目录]                      小样片
//   node promo/render.mjs check <镜头…|all>                                                    不画图，只查运动有没有突跳
//   node promo/render.mjs cues all                                                             导出扑翅、远近与事件的时刻，给配乐对点
//   node promo/render.mjs final <镜头…> [--w 1920] [--n 前几帧] [--out 目录]                  成片用的分镜，60 帧
// 默认用 Mesa llvmpipe 渲染；要用 Chromium 自带的，加 --gl swift
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, normalize, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../tests/browser.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const [cmd, ...rest] = process.argv.slice(2), opt = {}, names = [];
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) opt[rest[i].slice(2)] = rest[++i]; else names.push(rest[i]);
const W = +(opt.w || { sheet: 480, still: 1920, clip: 640, check: 1920, cues: 1920, final: 1920 }[cmd]), H = Math.round(W * 9 / 16 / 2) * 2, OUT = resolve(opt.out || join(ROOT, 'promo/work'));
await mkdir(OUT, { recursive: true });

let sink = null;
const server = createServer(async (q, r) => {
  if (q.method === 'POST') {
    const parts = []; for await (const c of q) parts.push(c);
    try { await sink(Buffer.concat(parts)); r.writeHead(200); } catch (e) { console.error(e.message); r.writeHead(500); } return r.end();
  }
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const d = await readFile(join(ROOT, path)); r.writeHead(200, { 'content-type': TYPE[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(d); } catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));

const encoder = (args) => {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] }), done = new Promise((ok, no) => p.on('close', (c) => (c ? no(new Error('ffmpeg 退出 ' + c)) : ok())));
  p.stdin.on('error', () => {});
  return { put: (b) => new Promise((ok, no) => { p.stdin.write(b, (e) => (e ? no(e) : ok())); }), end: () => { p.stdin.end(); return done; } };
};
// 画布是 sRGB 全范围；成片按 BT.709 有限范围编码并写明，各家播放器颜色才一致
const BT709 = (fmt) => ['-vf', `vflip,scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=${fmt}`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
const raw = (fps) => ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-'];

if (!process.env.CHROME && opt.gl !== 'swift') process.env.CHROME = fileURLToPath(new URL('chrome-mesa.sh', import.meta.url));
const p = await launch({ width: 1280, height: 720 });
const errors = () => p.logs.filter((l) => /^\[(error|exception|warning)\]/.test(l) && !/GPU stall|swiftshader|GroupMarkerNotSet/i.test(l));
try {
  await p.goto(`http://127.0.0.1:${server.address().port}/promo/film.html`);
  const t0 = Date.now(); while (!(await p.eval('!!(window.FILM && FILM.shots.length)').catch(() => false))) { if (Date.now() - t0 > 60000 || errors().length) throw new Error('放映台没起来：\n' + errors().join('\n')); await p.sleep(150); }
  await p.eval(`FILM.resize(${W}, ${H}); null`);
  if (names[0] === 'all') names.splice(0, 1, ...(await p.eval('FILM.shots.map((q) => q.id)')));
  if (cmd === 'cues') {
    const out = []; let at = 0;
    for (const id of names) {
      const r = await p.eval(`(() => { const F = FILM; F.log = []; const { frames } = F.open(${JSON.stringify(id)}), K = F.stage.crane, flaps = [], far = []; let was = K.phase; for (let i = 0; i < frames; i++) { if (i) F.step(); const c = F.G.crane, e = F.cam.pos, d = Math.hypot(c.x - e[0], c.y - e[1], c.z - e[2]), q = F.cam.project(c.x, c.y, c.z), T = Math.PI * 2; if (Math.floor((K.phase - Math.PI / 2) / T) > Math.floor((was - Math.PI / 2) / T)) flaps.push([+(i / 60).toFixed(3), +K.amp.toFixed(2), +d.toFixed(1), +(q.x / F.W).toFixed(2)]); was = K.phase; if (i % 6 === 0) far.push([+(i / 60).toFixed(2), +d.toFixed(1), +(q.x / F.W).toFixed(2), +c.speed.toFixed(0)]); } return { frames, flaps, far, events: F.log }; })()`);
      out.push({ id, at: +at.toFixed(3), ...r }); at += r.frames / 60;
    }
    await writeFile(join(OUT, 'cues.json'), JSON.stringify(out)); console.log(out.map((q) => `${q.at.toFixed(1)}s ${q.id} 扑翅 ${q.flaps.length} 次`).join('\n') + `\n全长 ${at.toFixed(2)}s`);
  } else if (cmd === 'check') {
    // 逐帧记下鹤在画面里的位置与大小、镜头朝向，找相邻两帧之间突然变化的地方
    for (const id of names) {
      const r = await p.eval(`(() => { const F = FILM; F.log = []; const { frames } = F.open(${JSON.stringify(id)}), a = []; for (let i = 0; i < frames; i++) { if (i) F.step(); const c = F.G.crane, q = F.cam.project(c.x, c.y, c.z), f = F.cam.fwd, u = F.cam.up; a.push([q.x, q.y, Math.atan2(f[2], f[0]) * 57.3, Math.asin(Math.max(-1, Math.min(1, f[1]))) * 57.3, Math.atan2(F.cam.right[1], u[1]) * 57.3, F.cam.fov * 57.3, c.yaw * 57.3, c.roll * 57.3, ...F.cam.pos]); } return a; })()`);
      const name = ['鹤x', '鹤y', '镜头偏航', '镜头俯仰', '镜头侧倾', '视角', '鹤航向', '鹤侧倾', '机位x', '机位y', '机位z'], lim = [6, 6, 0.25, 0.25, 0.25, 0.12, 1.2, 1.6, 0.12, 0.12, 0.12], ang = (i, v) => (i === 2 || i === 4 || i === 6 ? ((v + 540) % 360) - 180 : v), out = [];
      name.forEach((k, i) => { let m = 0, at = 0, sp = 0; for (let n = 1; n < r.length - 1; n++) { const a = ang(i, r[n][i] - r[n - 1][i]), b = ang(i, r[n + 1][i] - r[n][i]), d = Math.abs(b - a); if (d > m) { m = d; at = n; } sp = Math.max(sp, Math.abs(a)); } if (m > lim[i]) out.push(`${k} 在 ${(at / 60).toFixed(2)}s 突变 ${m.toFixed(2)}（最快每帧 ${sp.toFixed(1)}）`); });
      console.log(`${id.padEnd(9)} ${r.length} 帧  ${out.length ? out.join('；') : '平顺'}`);
    }
  } else for (const id of names) {
    const t1 = Date.now(), { frames } = await p.eval(`FILM.log = []; FILM.open(${JSON.stringify(id)})`), t2 = Date.now(); let r, file;
    if (cmd === 'sheet') {
      const every = +(opt.every || 30), cols = +(opt.cols || 6), n = Math.ceil(frames / every); file = join(OUT, id + '.png');
      const e = encoder([...raw(1), '-vf', `vflip,tile=${cols}x${Math.ceil(n / cols)}:padding=4:color=0x808080`, '-frames:v', '1', file]); sink = e.put; r = await p.eval(`FILM.run(${frames}, ${every})`); await e.end();
    } else if (cmd === 'still') {
      r = { count: 0, ms: 0 }; let f = 0; file = OUT;
      for (const at of String(opt.at || '0').split(',').map(Number)) { const n = Math.round(at * 60) + 1 - f; const e = encoder([...raw(1), '-vf', 'vflip', '-frames:v', '1', join(OUT, `${id}-${at}.png`)]); sink = e.put; const q = await p.eval(`FILM.run(${n}, 1, ${n - 1})`); await e.end(); f += n; r.count++; r.ms += q.ms; }
    } else if (cmd === 'clip') {
      const fps = +(opt.fps || 30); file = join(OUT, id + '.mp4');
      const e = encoder([...raw(fps), ...BT709('yuv420p'), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', file]); sink = e.put; r = await p.eval(`FILM.run(${frames}, ${Math.round(60 / fps)})`); await e.end();
    } else {
      file = join(OUT, id + '.mkv');
      const e = encoder([...raw(60), ...BT709('yuv444p'), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '7', '-threads', '3', file]); sink = e.put; r = await p.eval(`FILM.run(${Math.min(frames, +(opt.n || frames))}, 1)`); await e.end();
    }
    const log = await p.eval('JSON.stringify(FILM.log || [])'), gle = await p.eval('FILM.err()'), bad = await p.eval('FILM.bad');
    console.log(`${id}: ${r.count} 帧，备景 ${((t2 - t1) / 1000).toFixed(1)}s，每帧 ${(r.ms / r.count).toFixed(0)}ms${gle ? '，GL 错误 ' + gle : ''}；离山：鹤 ${bad.crane}、镜头 ${bad.cam}，被挡 ${bad.hidden} 帧，出画 ${bad.out} 帧 → ${file}`); if (opt.log) console.log(log);
  }
  if (errors().length) console.log(errors().slice(0, 8).join('\n'));
} finally { await p.close(); server.close(); }

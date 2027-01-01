// 极简 CDP 驱动：启动无头 Chromium，开页面、按键、取值、截图。无第三方依赖。
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function launch({ width = 1280, height = 800, dpr = 1, mobile = false } = {}) {
  const dir = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'feibai-'));
  const proc = spawn(process.env.CHROME || 'chromium', [
    '--headless=new', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--hide-scrollbars', '--mute-audio', '--no-first-run',
    `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, TMPDIR: dir } });      // 浏览器自己的临时文件也放进来，一并清掉
  // 脚本中途出错或被中断，也不留下浏览器和临时目录
  process.on('exit', () => { proc.kill('SIGKILL'); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 浏览器还占着，留给系统清理 */ } });
  for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143]]) if (!process.listenerCount(sig)) process.once(sig, () => process.exit(code));
  const wsUrl = await new Promise((ok, no) => {
    let buf = '';
    const timer = setTimeout(() => no(new Error('浏览器启动超时')), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\S+)/);
      if (m) { clearTimeout(timer); ok(m[1]); }
    });
    proc.on('exit', () => no(new Error('浏览器提前退出')));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0, session;
  const wait = new Map(), logs = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) {
      const w = wait.get(d.id); wait.delete(d.id);
      d.error ? w.no(new Error(d.error.message)) : w.ok(d.result);
    } else if (d.method === 'Runtime.consoleAPICalled') {
      logs.push(`[${d.params.type}] ` + d.params.args.map((a) => a.value ?? a.description).join(' '));
    } else if (d.method === 'Runtime.exceptionThrown') {
      const e = d.params.exceptionDetails;
      logs.push('[exception] ' + (e.exception?.description || e.text));
    }
  };
  const send = (method, params = {}, s = session) => new Promise((ok, no) => {
    const n = ++id;
    wait.set(n, { ok, no });
    ws.send(JSON.stringify({ id: n, method, params, sessionId: s }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, undefined);
  session = (await send('Target.attachToTarget', { targetId, flatten: true }, undefined)).sessionId;
  await send('Page.enable'); await send('Runtime.enable');
  const size = (w, h, s = dpr, m = mobile) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: m });
  await size(width, height);
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });

  const KEY = { ' ': ['Space', 32], Enter: ['Enter', 13], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39], Escape: ['Escape', 27], Shift: ['ShiftLeft', 16], Tab: ['Tab', 9] };
  const key = (type, k) => {
    const [code, vk] = KEY[k] || ['Key' + k.toUpperCase(), k.toUpperCase().charCodeAt(0)];
    return send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, text: type !== 'keyDown' ? undefined : k === 'Enter' ? '\r' : k.length === 1 ? k : undefined });
  };
  const page = {
    logs, send, size,
    goto: async (url) => { await send('Page.navigate', { url }); },
    eval: async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    until: async (expression, ms = 60000) => {
      const t = Date.now();
      while (Date.now() - t < ms) {
        try { if (await page.eval(expression)) return true; } catch { /* 页面尚未就绪 */ }
        const broken = await page.eval("document.querySelector('#fail') && !document.querySelector('#fail').hidden && document.querySelector('#fail p').textContent").catch(() => null);
        if (broken) throw new Error('页面报错：' + broken + '\n' + logs.slice(-6).join('\n'));
        await page.sleep(120);
      }
      throw new Error('等待超时：' + expression + '\n' + logs.slice(-8).join('\n'));
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    down: (k) => key('keyDown', k),
    up: (k) => key('keyUp', k),
    press: async (k, ms = 40) => { await key('keyDown', k); await page.sleep(ms); await key('keyUp', k); },
    mouse: (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra }),
    touch: (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points }),
    click: async (x, y) => { await page.mouse('mousePressed', x, y); await page.mouse('mouseReleased', x, y); },
    shot: async (file) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(file, Buffer.from(r.data, 'base64')); return file; },
    close: async () => {
      try { await send('Browser.close', {}, undefined); } catch { /* 已关闭 */ }
      ws.close(); proc.kill();
      await page.sleep(200);
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
  return page;
}

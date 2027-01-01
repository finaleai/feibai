// 界面：余墨、笔势、诗签、全卷缩图、题签按钮、提示、卷架、卷轴与各页。只展示，不改规则。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp } = FB.math;
  const $ = (s) => document.querySelector(s);
  const make = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.append(e); return e; };
  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  const THEME = {
    day: { ink: '#17191c', faint: 'rgba(23,25,28,.34)', seal: '#b5372a', rule: 'rgba(181,55,42,.34)', paper: '#fff6ea' },
    night: { ink: '#f0c469', faint: 'rgba(190,202,228,.46)', seal: '#bf3f2b', rule: 'rgba(214,165,70,.34)', paper: '#fff6e6' },
  };
  const NUM = '零一二三四五六七八九十'.split('');
  const cn = (n) => (n <= 10 ? NUM[n] : n < 20 ? '十' + (n % 10 ? NUM[n % 10] : '') : NUM[Math.floor(n / 10)] + '十' + (n % 10 ? NUM[n % 10] : ''));
  const clock = (t) => `${Math.floor(t / 60)}<small> 分 </small>${String(Math.floor(t % 60)).padStart(2, '0')}<small> 秒</small>`;
  const comma = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');
  // 四级书体各有写法：越往上，字越斜、越枯、越放
  const STYLE = [{ dry: 0.12, bold: 1.05, lean: 0 }, { dry: 0.34, bold: 1.0, lean: -0.10 }, { dry: 0.55, bold: 1.1, lean: -0.20 }, { dry: 0.72, bold: 1.32, lean: -0.26 }];
  const STYLE_NAME = ['楷书', '行书', '草书', '狂草'];

  FB.createHud = function ({ stage, calm }) {
    const el = { body: document.body, ink: $('#ink'), wet: $('#ink .wet'), dry: $('#ink .dry'), meter: $('#ink .stroke'), style: $('#ink .style'), styleC: $('#ink .style canvas'), reeds: [...document.querySelectorAll('#ink .reeds i')], flow: $('#ink .reeds'), score: $('#score'), chain: $('#chain'),
      slip: $('#slip'), poem: $('#slip canvas'), count: $('#count'), total: $('#total'), map: $('#map'), veil: $('#map .veil'), me: $('#map .me'), boat: $('#map .boat'), old: $('#map .old'), dots: $('#map .dots'), place: $('#map .place'),
      hint: $('#hint'), callout: $('#callout'), pops: $('#pops'), arrow: $('#arrow'), aim: $('#aim'), lead: $('#lead'), stick: $('#stick'), streak: $('#streak'), curtain: $('#curtain'), shelf: $('#shelf'), title: $('#title'), album: $('#album') };
    const tag = {}; for (const b of document.querySelectorAll('#hud .tag')) tag[b.dataset.act || 'steer'] = b;
    const H = { insets: { top: 18, bottom: 104 } };
    let world = null, glyphs = [], sections = [], lines = [], per = 7, total = 28;
    let night = false, kind = 'key', mode = 'scroll', hintKey = '', theme = THEME.day;

    // ---------- 字模：从字圈图集取字，按需染色 ----------
    let tints = {};
    const tinted = (color) => {
      if (tints[color]) return tints[color];
      const atlas = stage.renderer.atlas, c = sheet(atlas.width, atlas.height), x = c.getContext('2d');
      x.drawImage(atlas, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
      return (tints[color] = c);
    };
    const stampChar = (x, i, px, py, size, color) => { const p = size * (24 / 208), full = size + p * 2; x.drawImage(tinted(color), (i % 8) * 256, Math.floor(i / 8) * 256, 256, 256, px - p, py - p, full, full); };

    // ---------- 余墨：一笔，墨退处露出枯笔 ----------
    for (const [node, dry] of [[el.wet, 0.05], [el.dry, 0.5]]) {
      const c = sheet(560, 90), x = c.getContext('2d', { willReadFrequently: true });
      FB.brush.line(x, [[20, 48], [150, 38], [330, 50], [542, 40]], 58, { dry, hairs: 40, color: '#000', seed: 5, grain: 0.011, profile: [[0, 0.62], [0.05, 1.04], [0.45, 0.8], [0.88, 0.96], [1, 0.5]] });
      const url = `url(${c.toDataURL()})`; node.style.webkitMaskImage = url; node.style.maskImage = url;
    }

    // ---------- 笔势：眼下是哪一体，就用哪一体写 ----------
    let tier = 0, tierT = 1, tierDirty = true;
    function drawTier() {
      tierDirty = false; const c = el.styleC, x = c.getContext('2d'), s = c.width, q = STYLE[tier], hot = tier === 3;
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, s, s);
      if (hot) { x.fillStyle = themeOf(el.ink).seal; x.beginPath(); x.roundRect(2, 2, s - 4, s - 4, 8); x.fill(); }
      x.setTransform(1, 0, q.lean, 1, -q.lean * s * 0.5, 0);
      FB.brush.glyph(x, FB.TIERS[tier], s * 0.11, s * 0.11, s * 0.78, { ...q, seed: 5 + tier, color: hot ? theme.paper : themeOf(el.ink).ink, progress: tierT });
    }

    // ---------- 诗签：每行一句，自右向左 ----------
    let slots = [], seals = [], sealIdx = [], slipDirty = true;
    const pc = el.poem, px = pc.getContext('2d');
    function drawSlip() {
      slipDirty = false;
      const cols = lines.length, w = pc.width, h = pc.height, cw = w / cols, ch = h / (per + 1), s = Math.min(cw, ch) * 0.92;
      px.clearRect(0, 0, w, h);
      px.strokeStyle = theme.rule; px.lineWidth = Math.max(1, w / 130);
      for (let i = 0; i <= cols; i++) { const x = clamp(i * cw, 1, w - 1); px.beginPath(); px.moveTo(x, 0); px.lineTo(x, ch * per); px.stroke(); }
      px.strokeRect(1, 1, w - 2, ch * per - 2);
      glyphs.forEach((q, i) => {
        const cx = w - (q.line + 0.5) * cw, cy = (q.col + 0.5) * ch, t = slots[i].t;
        if (t >= 1) stampChar(px, i, cx - s / 2, cy - s / 2, s, theme.ink);
        else if (t > 0) FB.brush.glyph(px, q.ch, cx - s / 2, cy - s / 2, s, { progress: t, dry: 0.3, bold: 1.15, color: theme.seal });
        else {
          px.fillStyle = px.strokeStyle = theme.faint; const r = s * 0.13; px.beginPath();
          if (q.kind === 'deep') { px.moveTo(cx - r * 1.7, cy + r * 1.1); px.lineTo(cx, cy - r * 1.6); px.lineTo(cx + r * 1.7, cy + r * 1.1); px.closePath(); }
          else if (q.kind === 'moon') { px.arc(cx, cy, r * 1.35, 0.75, 5.0); px.arc(cx + r * 0.75, cy - r * 0.35, r * 1.12, 4.45, 1.25, true); }
          else if (q.kind === 'sun') { px.lineWidth = s * 0.055; px.arc(cx, cy, r * 1.05, 0, 7); px.stroke(); px.beginPath(); }
          else px.arc(cx, cy, r * 0.62, 0, 7);
          px.fill();
        }
      });
      seals.forEach((t, n) => {
        const cx = w - (n + 0.5) * cw, cy = ch * (per + 0.54), a = Math.min(cw, ch) * 0.84;
        if (t < 0) { px.strokeStyle = theme.faint; px.lineWidth = 1; px.setLineDash([3, 3]); px.strokeRect(cx - a / 2, cy - a / 2, a, a); px.setLineDash([]); return; }
        const k = lerp(2.4, 1, 1 - (1 - Math.min(1, t)) ** 3);
        px.save(); px.globalAlpha = Math.min(1, t * 2.4); px.translate(cx, cy); px.scale(k, k);
        px.fillStyle = theme.seal; px.beginPath(); px.roundRect(-a / 2, -a / 2, a, a, a * 0.1); px.fill();
        sealIdx[n].forEach((gi, j) => stampChar(px, gi, -a * 0.02 - (j ? a * 0.42 : 0), -a * 0.24, a * 0.44, theme.paper));
        px.restore();
      });
    }
    const slotAt = (i) => { const r = pc.getBoundingClientRect(), q = glyphs[i]; return [r.right - ((q.line + 0.5) * r.width) / lines.length, r.top + ((q.col + 0.5) * r.height) / (per + 1)]; };

    // ---------- 全卷缩图：昼夜各有素墨与设色两张，写到哪里揭到哪里 ----------
    const MW = 1400, MH = 96, maps = {}; let dots = [], mapSpan = null, mapRev = -1, mapWait = 0, mapJobs = [], mapGo = false;
    const mapJob = () => { const [n, k] = mapJobs.shift(), p = stage.panorama(MW, MH, !!n, k === 'full'); mapSpan = p; maps[n][k] = p.canvas; mapRev = -1; };
    H.buildMap = () => {                                           // 眼下要看的那张先画，其余三张等卷轴展开后逐帧补齐
      for (const n of [0, 1]) { const c = $(n ? '#map canvas.n' : '#map canvas.d'); c.width = MW; c.height = MH; maps[n] = { x: c.getContext('2d'), plain: null, full: null }; }
      const a = night ? 1 : 0; mapGo = false; mapJobs = [[a, 'plain'], [a, 'full'], [1 - a, 'plain'], [1 - a, 'full']]; mapJob();
      H.mapAt = (s) => ((-s - mapSpan.x1) / (mapSpan.x0 - mapSpan.x1)) * 100;
      glyphs.forEach((q, i) => { dots[i].style.left = H.mapAt(q.s) + '%'; dots[i].style.top = clamp(88 - q.y * 0.62 - (q.kind === 'deep' ? 4 : 0), 14, 86) + '%'; });
      mapRev = -1;
    };
    function paintMap() {
      mapRev = stage.tintRev; mapWait = 0.12; const v = stage.tint, [s0, span] = stage.renderer.span, n = v.length;
      for (const m of Object.values(maps)) {
        if (!m.plain) continue;
        m.x.globalAlpha = 1; m.x.drawImage(m.plain, 0, 0); if (!m.full) continue;
        for (let i = 0; i < n; i += 2) {
          if (v[i] < 0.02) continue;
          const a = (H.mapAt(s0 + (i / n) * span) / 100) * MW, b = (H.mapAt(s0 + ((i + 2) / n) * span) / 100) * MW, l = Math.max(0, Math.floor(b)), r = Math.min(MW, Math.floor(a));
          if (r <= l) continue; m.x.globalAlpha = Math.min(1, v[i]); m.x.drawImage(m.full, l, 0, r - l, MH, l, 0, r - l, MH);
        }
      }
    }

    // ---------- 文案 ----------
    const text = (b, main, sub) => { b.querySelector('b').textContent = main; const s = b.querySelector('small'); if (s && sub) s.textContent = sub; };
    // 各种操作方式的叫法：[升降, 转向, 疾飞, 画圈键, 入画键, 昼夜键]
    const HOW = { key: ['上下键 / W S', '方向键/WASD', '按住 空格', 'E', 'F', 'N'], mouse: ['移动鼠标', '移动鼠标', '按住 左键', '右键', '滚轮', '中键'], pad: ['左摇杆', '左摇杆', '按住 A', 'X', 'Y', 'LB'], touch: ['按住画面', '按住画面', '按住此签', 'E', 'F', 'N'] };
    H.labels = (G) => {
      const free = mode === 'free', how = HOW[kind];
      text(tag.mode, free ? '展卷' : '入画', free ? '横移全景' : '自由飞行');
      text(tag.night, night ? '天明' : '入夜', night ? '换回白昼' : '换作夜景');
      text(tag.steer, free ? '转向' : '升降', how[free ? 1 : 0]);
      text(tag.boost, '疾飞', how[2]);
      text(tag.pause, G && G.paused ? '继续' : '停笔');
      for (const [n, i] of [['circle', 3], ['mode', 4], ['night', 5]]) tag[n].querySelector('kbd').textContent = how[i];
      el.aim.querySelector('kbd').textContent = how[3];
      el.body.classList.toggle('touch', kind === 'touch');
      hintKey = '';
    };
    // 面板与小签上的按键标注：用手柄时换成手柄的键
    const PADKEY = { Enter: 'A', V: 'Y', T: 'B', Y: 'X', P: 'Start', R: 'Back' };
    const keycaps = () => { for (const k of document.querySelectorAll('.panel kbd, #tools kbd, #shelf kbd')) { const own = (k.dataset.own = k.dataset.own || k.textContent); k.textContent = (kind === 'pad' && PADKEY[own]) || own; } };
    H.kind = (k, G) => { kind = k; el.body.dataset.by = k; H.labels(G); keycaps(); };
    H.ghost = (has, on) => { tag.ghost.hidden = !has; tag.ghost.setAttribute('aria-pressed', on); el.body.classList.toggle('has-old', has); };
    H.mute = (v) => { text(tag.mute, v ? '开声' : '静音'); tag.mute.setAttribute('aria-pressed', v); };

    const by = (i) => (kind === 'touch' ? `点 <em>${{ 4: mode === 'free' ? '展卷' : '入画', 5: night ? '天明' : '入夜' }[i]}</em>` : `按 <em>${HOW[kind][i]}</em>`);
    const roll = (i) => (kind === 'mouse' ? `<em>滚轮${mode === 'free' ? '向后' : '向前'}</em>` : by(i));
    const tap = () => ({ key: '空格', mouse: '左键', pad: 'A', touch: '疾飞' })[kind];
    const HINT = {
      steer: () => [`${kind === 'key' ? `按 <em>${mode === 'free' ? '方向键' : '上下键'}</em>` : `<em>${HOW[kind][0]}</em>`} ${mode === 'free' ? '转向' : '升降'}，循着红丝，穿过朱圈取字`, 'steer'],
      enter: (h) => [`「${h.glyph.ch}」远在群峰深处，${roll(4)} 飞进山里去取`, 'mode'],
      night: (h) => [`「${h.glyph.ch}」月下才显形，${by(5)}`, 'night'],
      day: (h) => [`「${h.glyph.ch}」日间才显形，${by(5)}`, 'night'],
      ink: () => ['墨将尽，取字、循丝、贴着山水飞都能回墨', null],
      leave: () => [`下一字在画卷上，${roll(4)} 回到长卷`, 'mode'],
      circle: (h) => [`${kind === 'touch' ? '' : `按 <em>${HOW[kind][3]}</em> `}画一个圈，圈住「${h.sight.name}」`, 'circle'],
      wind: () => ['山头上有一道长风，飞进去，风会托着你走', 'steer'],
      lamp: () => ['贴着江面掠过渔船，把灯点亮', 'steer'],
      dusk: () => [`船上有灯，入夜后贴水掠过便能点亮，${by(5)}`, 'night'],
      bell: () => [`钟声荡到身边的一刻，${kind === 'touch' ? '点' : '按下'} <em>${tap()}</em>，乘着余音疾飞`, 'boost'],
      dive: () => ['向下俯冲，越飞越快；再借这股劲拉起来', 'steer'],
      boost: () => [`墨还足，<em>${HOW[kind][2]}</em> 疾飞，快则笔势不断`, 'boost'],
    };
    let hintBox = null;                                                          // 提示条占的地方（中心、半宽、半高），牌子要避开；没有提示条时为空
    function hint(G) {
      const h = G.paused ? null : G.hint(), key = h ? h.id + (h.glyph && h.id !== 'leave' ? h.glyph.i : '') + (h.sight ? h.sight.i : '') + kind + mode : 'none';
      if (key === hintKey) return;
      hintKey = key;
      for (const b of Object.values(tag)) b.classList.remove('call');
      const skip = !h || (kind === 'touch' && h.id === 'circle');
      el.hint.classList.toggle('show', !skip); hintBox = null;
      if (skip) return;
      const [html, act] = HINT[h.id](h), e = el.hint; e.innerHTML = html;
      { const w = e.offsetWidth / 2, k = e.offsetHeight / 2; hintBox = { x: e.offsetLeft - (mode === 'free' && kind !== 'touch' ? w : 0), y: e.offsetTop + k, w: w + 6, h: k + 6 }; }      // 入画时提示条靠左，右端对着定位点
      if (act) tag[act].classList.add('call');
    }
    H.callout = (main, sub, hold = 1.7, cls = '') => { el.callout.replaceChildren(); const d = make('div', (main.length > 4 ? 'long ' : '') + cls, el.callout); d.style.setProperty('--hold', hold + 's'); make('strong', '', d).textContent = main; if (sub) make('span', '', d).textContent = sub; };
    const pop = (t, at, cls) => {
      const s = make('span', cls || '', el.pops); s.textContent = t;
      s.style.transform = `translate(${clamp(at.x, 90, innerWidth - 90)}px, ${clamp(at.y - 34, 60, innerHeight - 170)}px) translateX(-50%)`;
      setTimeout(() => s.remove(), 1100);
    };
    // 连续动作（循丝、贴水、掠壁）合成一条跟着鹤走的记录，免得满屏跳字
    const run = { kind: '', n: 0, sum: 0, t: 0 };
    function tally(k, name, points) { if (run.kind !== k || run.t <= 0) { run.kind = k; run.n = run.sum = 0; el.streak.classList.remove('beat'); } run.n++; run.sum += points; run.t = 1.1; el.streak.firstElementChild.textContent = run.n > 1 ? `${name}　${cn(Math.min(99, run.n))}` : name; el.streak.lastElementChild.textContent = '+' + run.sum; el.streak.classList.remove('beat'); void el.streak.offsetWidth; el.streak.classList.add('beat'); }

    // ---------- 按下即亮 ----------
    const DIR = { up: 'steer', down: 'steer', left: 'steer', right: 'steer' };
    const pressed = new Set();
    H.press = (k) => { const n = DIR[k] || k; if (!tag[n]) return; pressed.add(k); tag[n].classList.add('on'); };
    H.release = (k) => { const n = DIR[k] || k; if (!tag[n]) return; pressed.delete(k); if (![...pressed].some((p) => (DIR[p] || p) === n)) tag[n].classList.remove('on'); };
    H.flash = (n) => { const b = tag[n]; if (!b) return; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 190); };

    // ---------- 昼夜：逐件翻面。front 为空时全部归到当前昼夜 ----------
    const phaseClass = (G) => { for (const p of ['title', 'fly', 'dry', 'done']) el.body.classList.toggle('is-' + p, G.phase === p); el.body.classList.toggle('is-paused', G.paused); };
    const setMode = (m) => { mode = m; el.body.classList.toggle('in-free', m === 'free'); el.body.classList.toggle('in-scroll', m !== 'free'); };
    const themed = [...document.querySelectorAll('.mount, #ink, #slip, #hud .tag, #map, #hint, #callout, #pops, #arrow, #aim, #lead, #stick, #streak, #shelf, #title, .card, #end')].map((e) => ({ e, v: null }));
    const themeOf = (e) => (e.classList.contains('night') ? THEME.night : THEME.day);
    let turning = false;
    function paintTheme(front) {
      for (const t of themed) {
        let v = night;
        if (front) { const r = t.e.getBoundingClientRect(); v = Math.hypot(r.left + r.width / 2 - front.x, r.top + r.height / 2 - front.y) < front.r ? front.to : front.from; }
        if (v === t.v) continue;
        t.v = v; t.e.classList.toggle('night', v); t.e.classList.toggle('day', !v);
        if (t.e === el.slip) { theme = themeOf(t.e); slipDirty = true; }
        if (t.e === el.ink) tierDirty = true;
        if (t.e === el.album) swatches();
      }
    }
    const setNight = (v) => { night = v; turning = true; };

    // ---------- 换卷 ----------
    H.load = (w, G) => {
      world = w; ({ glyphs, sections, lines, per } = w); total = glyphs.length; tints = {};
      slots = glyphs.map(() => ({ t: -1, wait: 0 })); seals = sections.map(() => -1);
      sealIdx = sections.map((s) => [...s.seal].map((ch) => glyphs.findIndex((q) => q.ch === ch)));
      el.slip.style.setProperty('--rows', per + 1); el.total.textContent = `/${total} 字`;
      el.dots.replaceChildren(); dots = glyphs.map(() => make('i', '', el.dots));
      $('#title .n').textContent = cn(total); $('#title .w').textContent = `${w.scroll.author}《${w.scroll.title}》`;
      $('#title .tip').textContent = w.scroll.tip + '。';
      place = -1; shownS = -1e9; clearRun(); H.buildMap(); H.sync(G); H.resize();
    };
    const clearRun = () => {
      slots.forEach((s) => { s.t = -1; s.wait = 0; }); seals.fill(-1); el.count.textContent = '0'; dots.forEach((d) => (d.className = '')); slipDirty = true; for (const f of document.querySelectorAll('.flyer')) f.remove();
      tier = 0; tierT = 1; tierDirty = true; shownScore = 0; el.score.textContent = '0'; el.chain.textContent = ''; run.t = 0; seen = 0; el.boat.hidden = true;
    };

    // ---------- 事件 ----------
    let seen = 0;                                                  // 本卷到过的最高书体，首次到达才用大字
    H.sync = (G) => { phaseClass(G); setMode(G.mode); setNight(G.night); H.labels(G); $('#pause').hidden = !G.paused; $('#dry').hidden = G.phase !== 'dry'; if (G.phase !== 'done') $('#end').hidden = true; };
    H.handle = (e, G) => {
      const c = G.crane, at = () => stage.cam.project(c.x, c.y, c.z);
      if (e.type === 'glyph') {
        const q = glyphs[e.i], from = stage.cam.project(-q.s, q.y, q.z), to = slotAt(e.i);
        el.count.textContent = e.n; el.slip.classList.remove('hit'); void el.slip.offsetWidth; el.slip.classList.add('hit');
        dots[e.i].className = 'got'; gain(); if (e.perfect) run.t = 0;
        pop(e.perfect ? `正中　+${e.points}` : `+${e.points}`, { x: from.x, y: from.y - 30 }, e.perfect ? 'true' : '');
        el.chain.innerHTML = e.chain > 1 ? `连笔<em>${e.chain}</em>` : ''; el.chain.classList.remove('beat'); void el.chain.offsetWidth; el.chain.classList.add('beat');
        slots[e.i].wait = calm ? 0.01 : 0.42;
        if (!calm && !from.behind) {
          const f = make('canvas', 'flyer', el.body); f.width = f.height = 192; stampChar(f.getContext('2d'), e.i, 14, 14, 164, theme.seal);
          const mx = (from.x + to[0]) / 2, my = Math.min(from.y, to[1]) - 60, end = pc.clientWidth / lines.length / 82;
          f.animate([{ transform: `translate(${from.x}px,${from.y}px) scale(1)` }, { transform: `translate(${mx}px,${my}px) scale(1.15)`, offset: 0.35 }, { transform: `translate(${to[0]}px,${to[1]}px) scale(${end})` }], { duration: 460, easing: 'cubic-bezier(.45,0,.35,1)', fill: 'forwards' }).finished.then(() => f.remove(), () => f.remove());
        }
      } else if (e.type === 'line') {
        H.callout(lines[e.line], `${sections[e.line].bloom}　墨重新蘸满　+${e.points}`, 2.3); setTimeout(() => { seals[e.line] = 0; slipDirty = true; }, calm ? 0 : 620);
      } else if (e.type === 'tier') {
        if (e.up) { tier = e.tier; tierT = calm ? 1 : 0; el.style.classList.remove('up'); void el.style.offsetWidth; el.style.classList.add('up'); if (e.tier > seen) { seen = e.tier; H.callout(STYLE_NAME[e.tier], `笔势已成，得分 ${e.tier + 1} 倍`, 1.3, 'style' + e.tier); } else pop(`${STYLE_NAME[e.tier]}　×${e.tier + 1}`, at(), 'true'); }
        else { tier = e.tier; tierT = 1; tierDirty = true; if (G.phase === 'fly') pop(`笔势落回${STYLE_NAME[e.tier]}`, at(), 'bad'); }
      } else if (e.type === 'ride') tally('ride', '循丝', e.points);
      else if (e.type === 'skim') { tally(e.kind, e.kind === 'water' ? '贴水' : '掠壁', e.points); gain(); }
      else if (e.type === 'wind') { tally('wind', '乘风', e.points); gain(); }
      else if (e.type === 'lamp') { gain(); if (e.n !== FB.LAMP_GOAL) pop(`渔火　${cn(e.n)}盏　+${e.points}`, at(), 'true'); }
      else if (e.type === 'lamps') H.callout('渔火连江', `点亮${cn(e.n)}盏，满江灯火　+${e.points}`, 2.4);
      else if (e.type === 'unlit') pop('灯要入夜才点得着', at(), 'bad');
      else if (e.type === 'echo') { gain(); pop(`应钟${cn(e.n)}　+${e.points}`, at(), 'true'); }
      else if (e.type === 'miss') { el.chain.textContent = ''; if (e.chain > 2) pop(`漏了「${e.ch}」，连笔断了`, at(), 'bad'); }
      else if (e.type === 'sight') { gain(); pop(`圈点${cn(e.n)}　+${e.points}`, at(), 'true'); }
      else if (e.type === 'ring') pop(`空圈　+${e.points}`, at());
      else if (e.type === 'race') H.callout('轻舟在前', '赶在卷尾之前，飞到它前面去', 1.8);
      else if (e.type === 'pass') H.callout(world.scroll.race.pass, `+${e.points}`, 2);
      else if (e.type === 'mode') { setMode(e.mode); H.labels(G); H.callout(e.mode === 'free' ? '入画' : '展卷', e.mode === 'free' ? '在群峰间自由飞行' : e.auto ? '画尽，回到长卷' : '沿画卷横移', 1.2); }
      else if (e.type === 'night') { setNight(e.on); H.labels(G); if (G.phase === 'fly') H.callout(e.on ? '入夜' : '天明', e.on ? '月下另有朱圈显形' : '日光照回山水', 1.2); }
      else if (e.type === 'section') { if (e.fwd) { const t = stage.ghostTime(G.s()), d = t === null ? 0 : t - G.time; H.callout(sections[e.section].name, `第${NUM[e.section + 1]}句　${lines[e.section]}${Math.abs(d) >= 0.1 ? `　比旧迹${d > 0 ? '快' : '慢'} ${Math.abs(d).toFixed(1)} 秒` : ''}`, 2.2); } }
      else if (e.type === 'bump') { el.chain.textContent = ''; pop('碰壁，折墨', at(), 'bad'); }
      else if (e.type === 'veil') pop(e.kind === 'moon' ? '此字月下才显' : '此字日间才显', at(), 'bad');
      else if (e.type === 'edge') pop('已到画边', at(), 'bad');
      else if (e.type === 'start') { clearRun(); H.sync(G); H.callout(sections[0].name, `第一句　${lines[0]}`, 2.2); }
      else if (e.type === 'restart') { clearRun(); H.sync(G); H.callout(sections[0].name, '重新展卷', 1.8); }
      else if (e.type === 'resume') { H.sync(G); H.callout('续墨', `自「${sections[e.section].name}」再飞`, 1.8); }
      else if (e.type === 'pause') { H.sync(G); if (e.on) $('#pause .go').focus({ preventScroll: true }); }
      else if (e.type === 'dry') {
        H.sync(G); const n = G.count(), left = total - n;
        $('#dry .msg').textContent = `已写成${n ? cn(n) : '零'}字，还差${cn(left)}字。蘸墨可从「${sections[G.section].name}」段首续飞，已得的字都在。`;
      } else if (e.type === 'done') { phaseClass(G); H.callout('收卷', '飞入尾纸', 1.7); setTimeout(() => showEnd(G), calm ? 200 : 1500); }
      hintKey = '';
    };
    let gainT = 0;
    const gain = () => { el.ink.classList.add('gain'); clearTimeout(gainT); gainT = setTimeout(() => el.ink.classList.remove('gain'), 360); };

    // 入画用鼠标时，从画面中心牵一条细线到光标，看得出转了多少
    let stickOn = false;
    H.stick = (m, w, h) => {
      if (!m) { if (stickOn) { stickOn = false; el.stick.classList.remove('show'); } return; }
      const dx = m.x - w / 2, dy = m.y - h * 0.46, d = Math.hypot(dx, dy); if (!stickOn) { stickOn = true; el.stick.classList.add('show'); }
      el.stick.firstElementChild.style.transform = `rotate(${Math.atan2(dy, dx)}rad) scaleX(${Math.max(0, d - 16) / 100})`;
    };

    // ---------- 拖尾 ----------
    let reel = { x: 0, v: 0, w: 0, hold: 0 };
    function showEnd(G) {
      if (G.phase !== 'done') return;
      theme = night ? THEME.night : THEME.day;
      const r = G.result, box = $('#end'), rec = stage.record(4096, 170, G), cols = lines.length;
      $('.reel').replaceChildren(rec.canvas);
      const c = sheet(cols * 100, per * 100), x = c.getContext('2d');
      x.strokeStyle = theme.rule; x.lineWidth = 2;
      for (let i = 0; i <= cols; i++) { x.beginPath(); x.moveTo(clamp(i * 100, 1, cols * 100 - 1), 0); x.lineTo(clamp(i * 100, 1, cols * 100 - 1), per * 100); x.stroke(); }
      x.strokeRect(1, 1, cols * 100 - 2, per * 100 - 2);
      glyphs.forEach((q, i) => { x.globalAlpha = G.got[i] ? 1 : 0.2; stampChar(x, i, cols * 100 - (q.line + 1) * 100 + 7, q.col * 100 + 7, 86, theme.ink); });
      $('.verse').replaceChildren(c); $('.verse').style.setProperty('--ratio', `${cols} / ${per}`);
      $('.grade').textContent = r.grade; $('.mark output').textContent = comma(r.score); $('.mark span').textContent = (world.scroll.shape === undefined ? '' : `${FB.GANZHI[world.scroll.shape]}山势　`) + (r.isBest ? '此卷最好' : `此卷最好 ${comma(G.best.score || 0)}`);
      const row = [['得字', `${r.count}<small> / ${total}</small>`], ['正中', `${r.perfect}<small> 字</small>`], ['圈点', `${r.sights}<small> / ${r.sightTotal}</small>`], ['书体', STYLE_NAME[r.topTier]], ['连笔', `${r.chainMax}<small> 字</small>`], ...(r.lampTotal ? [['渔火', `${r.lamps}<small> / ${r.lampTotal}</small>`]] : []), ...(world.bell ? [['应钟', `${r.echoes}<small> / ${r.tolls}</small>`]] : []), ...(world.winds.length ? [['乘风', `${r.wind}<small> 丈</small>`]] : []), ['碰壁', `${r.bumps}<small> 次</small>`], ['用时', clock(r.time)]];
      const dl = $('#end dl'); dl.replaceChildren(); for (const [k, v] of row) { const d = make('div', '', dl); make('dt', '', d).textContent = k; make('dd', '', d).innerHTML = v; }
      $('.note').innerHTML = note(r);
      const stamps = $('#end .stamps'), say = $('#end .won p'); stamps.replaceChildren();
      won.slice(0, 8).forEach((q, i) => { const s = make('b', 'stamp', stamps); s.textContent = q.name; s.title = q.text; s.style.setProperty('--n', i); if (!calm && H.onStamp) setTimeout(H.onStamp, 1380 + i * 160); });
      const lead = won.length === 1 ? `得印「${won[0].name}」，${won[0].text}。` : won.length ? `新得${cn(won.length)}方印。` : '', far = next && next.unit && next.now < next.need ? `，${next.all ? '已有' : '这卷'} ${next.now} ${next.unit}` : '';
      say.innerHTML = lead + (next ? `下一方<b>「${next.name}」</b>，${next.text}${far}。` : '十六方印都齐了。'); $('#end .won button span').textContent = `印谱 ${owned} / ${FB.SEALS.length}`;
      box.hidden = false; box.scrollTop = 0;
      reel = { x: 0, v: 1, w: 0, hold: 1.2 };
      $('#end .go').focus({ preventScroll: true });
    }
    function note(r) {
      const miss = (k) => r.missing.filter((i) => (k === 'plain' ? !['deep', 'moon', 'sun'].includes(glyphs[i].kind) : glyphs[i].kind === k)).map((i) => glyphs[i].ch).join('');
      const parts = []; const a = miss('plain'), b = miss('deep'), d = miss('moon'), f = miss('sun');
      if (a) parts.push(`沿途漏了「${a}」`); if (b) parts.push(`「${b}」在群峰深处，要入画去取`); if (d) parts.push(`「${d}」要入夜才显形`); if (f) parts.push(`「${f}」要天明才显形`);
      if (!parts.length) parts.push(r.bumps ? '全诗写成。若一次不碰壁，便是逸品' : '全诗写成，一次未碰，笔笔飞白');
      if (r.lampTotal && r.lamps < FB.LAMP_GOAL) parts.push(r.lamps ? `渔火点到${cn(FB.LAMP_GOAL)}盏便满江灯火` : '江上的渔火，入夜后贴水掠过才点得亮');
      const left = r.unseen.slice(0, 4).map((i) => `<span class="w">${world.sights[i].name}</span>`); if (left.length) parts.push(`还没圈到：${left.join('、')}${r.unseen.length > 4 ? '……' : ''}`);
      return parts.join('；') + '。';
    }
    // 存下这一卷：引首题签、画心与轨迹、拖尾的诗与印，裱成一幅长图
    H.picture = (G) => {
      const r = G.result, t = night ? THEME.night : THEME.day, h = 300, w = 6000, rec = stage.record(w, h, G), pad = 62, head = 300, cols = lines.length, cell = 60, tail = cols * cell + 420, W = head + w + tail + pad * 2, Hh = h + pad * 2;
      const c = sheet(W, Hh), x = c.getContext('2d'), silk = night ? '#1a2039' : '#cbc0b8', paper = night ? '#131a30' : '#f2ecdf', gold = night ? '#d6a546' : '#c4943c', font = (s, b = 700) => `${b} ${s}px FeibaiSong, "Noto Serif SC", serif`;
      x.fillStyle = silk; x.fillRect(0, 0, W, Hh); x.fillStyle = paper; x.fillRect(pad, pad, W - pad * 2, h); x.drawImage(rec.canvas, pad + tail, pad); x.fillStyle = gold;
      for (const y of [pad - 5, pad + h]) x.fillRect(0, y, W, 5); for (const v of [pad + tail - 4, pad + tail + w]) x.fillRect(v, pad, 4, h);
      const down = (text, cx, y, s, color, b) => { x.fillStyle = color; x.font = font(s, b); x.textAlign = 'center'; x.textBaseline = 'middle'; [...text].forEach((ch, i) => x.fillText(ch, cx, y + s * 1.18 * (i + 0.5))); };
      const X0 = pad + tail + w, title = world.scroll.title, ts = Math.min(46, 250 / (title.length * 1.18)); down(title, X0 + 196, pad + 24, ts, t.ink); down(world.scroll.author + '诗', X0 + 138, pad + 30, 24, t.ink, 400);
      if (world.scroll.shape !== undefined) down(FB.GANZHI[world.scroll.shape] + '山势', X0 + 96, pad + 30, 20, t.ink, 400);
      const x1 = pad + tail - 60, y0 = pad + (h - per * cell * 0.62) / 2, k = cell * 0.62;
      glyphs.forEach((q, i) => { x.globalAlpha = G.got[i] ? 1 : 0.18; stampChar(x, i, x1 - (q.line + 1) * cell + (cell - k) / 2, y0 + q.col * k, k * 0.94, t.ink); }); x.globalAlpha = 1;
      const xs = x1 - cols * cell - 70; x.fillStyle = t.seal; x.beginPath(); x.roundRect(xs - 34, pad + 40, 68, 122, 6); x.fill(); down(r.grade, xs, pad + 44, 48, t.paper);
      const d = new Date(); down(`${String(d.getFullYear()).replace(/\d/g, (v) => '〇一二三四五六七八九'[v])}年${cn(d.getMonth() + 1)}月${cn(d.getDate())}日`, xs - 74, pad + 34, 18, t.ink, 400); down(`得${cn(r.count)}字`, xs - 112, pad + 34, 18, t.ink, 400); down('飞白', xs - 158, pad + 34, 26, t.seal);
      return c;
    };

    { // 轨迹图可拖动，松手后继续自行展卷
      const rec = $('.record'); let id = null, lx = 0;
      rec.addEventListener('pointerdown', (e) => { id = e.pointerId; lx = e.clientX; rec.setPointerCapture(id); });
      rec.addEventListener('pointermove', (e) => { if (e.pointerId === id) { reel.x += e.clientX - lx; lx = e.clientX; reel.hold = 2.5; } });
      for (const n of ['pointerup', 'pointercancel']) rec.addEventListener(n, () => (id = null));
    }

    // ---------- 卷轴 ----------
    const OUT = 'translateX(calc(-100% - 100px))';
    H.unroll = (ms = 1700) => { el.curtain.classList.add('idle'); return el.curtain.animate([{ transform: 'none' }, { transform: OUT }], { duration: calm ? 1 : ms, easing: 'cubic-bezier(.62,.02,.22,1)', fill: 'forwards' }).finished.then(() => { mapGo = true; }); };
    H.roll = (ms = 420) => { el.curtain.classList.add('idle'); return el.curtain.animate([{ transform: OUT }, { transform: 'none' }], { duration: calm ? 1 : ms, easing: 'cubic-bezier(.5,0,.5,1)', fill: 'forwards' }).finished; };

    // ---------- 题名：两个字当场写出来 ----------
    const tc = $('#title h1 canvas'), tx = tc.getContext('2d'); let titleT = -1, titleInk = '';
    function drawTitle() {
      const w = tc.width, s = w * 0.96, o = { dry: 0.66, bold: 1.6, hairs: 150, fan: 0.26, grain: 0.02, color: themeOf(el.title).ink };
      tx.clearRect(0, 0, w, tc.height); titleInk = o.color;
      FB.brush.glyph(tx, '飞', w * 0.02, w * 0.01, s, { ...o, progress: clamp(titleT / 0.52, 0, 1) });
      if (titleT > 0.5) FB.brush.glyph(tx, '白', w * 0.05, w * 1.02, s * 0.93, { ...o, progress: clamp((titleT - 0.5) / 0.5, 0, 1) });
    }
    H.title = (best, again) => {
      if (!again) { titleT = calm ? 1 : 0; if (calm) drawTitle(); }
      const b = $('#title .best'); b.hidden = !best; if (best) b.textContent = `旧卷最好：${best.grade}，${best.score ? comma(best.score) + '分' : `得${best.count ? cn(best.count) : '零'}字`}。`;
    };
    // 卷架：每卷一张签条，从天头垂下来；选中的那张垂得更低。右边一小排是山势
    H.shelf = (scrolls, shapes, onPick, onShape) => {
      const strip = (q, box, go) => {
        const b = make('button', 'strip' + (q.now ? ' now' : ''), box); b.type = 'button'; b.setAttribute('aria-pressed', !!q.now); if (q.tip) b.title = q.tip;
        make('b', '', b).textContent = q.title; if (q.sub) make('small', '', b).textContent = q.sub; if (q.mark) make('i', '', b).textContent = q.mark;
        b.addEventListener('click', (e) => { go(q.id); if (e.detail) b.blur(); });
      };
      const [a, b] = ['#shelf .scrolls', '#shelf .shapes'].map($); a.replaceChildren(); b.replaceChildren();
      for (const q of scrolls) strip(q, a, onPick);
      const h = make('span', 'head', b); h.textContent = '山势'; make('kbd', '', h).textContent = 'V'; for (const q of shapes) strip(q, b, onShape); keycaps();
    };

    // ---------- 印谱与墨色 ----------
    H.album = (open) => { const v = $('#album'); if (open === undefined) open = v.hidden; v.hidden = !open; if (open) v.querySelector('.go').focus({ preventScroll: true }); return open; };
    H.keep = (log, ink, onInk) => {
      const have = log.seals || {}, n = Object.keys(have).length, ul = $('#album ul'), row = $('#album .inks'); ul.replaceChildren(); row.replaceChildren();
      $('#album .msg').textContent = log.runs ? `收卷 ${comma(log.runs)} 次，写成 ${comma(log.chars)} 字，得印 ${n} / ${FB.SEALS.length}` : '每收一卷，按写得怎样落印。有些印能换来新的墨色。';
      for (const q of FB.SEALS) { const li = make('li', have[q.id] ? 'got' : '', ul); make('span', 'stamp', li).textContent = q.name; make('span', '', li).textContent = q.text; }
      for (const k of FB.INKS) {
        const ok = FB.inkOpen(k, log), b = make('button', '', row), from = FB.SEALS.find((q) => q.id === k.need); make('canvas', '', b); b.type = 'button'; b.disabled = !ok; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k.id === ink);
        make('span', '', b).textContent = k.name; make('small', '', b).textContent = ok ? (k.id === ink ? '正在用' : '可换用') : `得「${from.name}」`;
        b.addEventListener('click', () => onInk(k.id));
      }
      swatches();
    };
    // 印谱里的墨样：颜色按卡片此刻的昼夜，卡片换色时重画
    function swatches() {
      document.querySelectorAll('#album .inks canvas').forEach((c, i) => {
        const k = FB.INKS[i], x = c.getContext('2d'); c.width = 184; c.height = 60;
        const rgb = (v) => `rgb(${v.map((q) => Math.round(q * 255)).join(',')})`, line = (color, x0, x1) => FB.brush.line(x, [[x0, 34], [(x0 + x1) / 2, 26], [x1, 32]], 30, { color, dry: 0.42, hairs: 26, seed: 7, grain: 0.012 });
        if (k.hue) ['#174d8f', '#1a7059', '#c78c21', '#bf361f', '#9e2654'].forEach((v, j) => line(v, 10 + j * 31, 52 + j * 31)); else line(rgb(el.album.classList.contains('night') ? k.night : k.day), 10, 174);
      });
    }
    // 这一卷新得的印
    let won = [], owned = 0, next = null;
    H.won = (ids, log, goal) => { next = goal; won = ids.map((id) => FB.SEALS.find((q) => q.id === id)); owned = Object.keys(log.seals || {}).length; };

    H.resize = () => {
      const d = Math.min(devicePixelRatio || 1, 2.5), fit = (c) => { const w = Math.max(2, Math.round(c.clientWidth * d)), h = Math.max(2, Math.round(c.clientHeight * d)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; return true; } return false; };
      if (fit(pc)) slipDirty = true;
      if (el.styleC.clientWidth && fit(el.styleC)) tierDirty = true;
      if (tc.clientWidth && fit(tc) && titleT >= 0) drawTitle();
      H.insets = { top: $('.mount-top').offsetHeight, bottom: $('.mount-bottom').offsetHeight }; hintKey = '';
    };

    // ---------- 每帧 ----------
    let leadText = '', shownInk = -1, shownS = -1e9, shownFlow = -1, shownScore = 0, arrowCh = '', place = -1, aimName = '', aimSpot = 0, aimW = 50, farOf = -1, farSpot = 0;
    // 鹤在屏幕上占多大一块（翅膀展开时）：中心与半宽、半高
    const birdBox = (c) => { const cam = stage.cam, p = cam.project(c.x, c.y, c.z), u = cam.right, q = cam.project(c.x + u[0], c.y + u[1], c.z + u[2]), k = Math.hypot(q.x - p.x, q.y - p.y); return { x: p.x, y: p.y, w: k * lerp(9, 3.8, cam.mix), h: k * lerp(6, 1.8, cam.mix) }; };
    // 牌子（佳景的名签、下一个字的距离）放哪一处：依次试几处，取第一处不压鹤与提示条、不出画框的；放下后只要还空着就不挪，免得来回跳
    const settle = (spots, now, w, h, boxes) => {
      const hit = spots.map(([x, y]) => (x < w || x > innerWidth - w || y < 48 ? 1e6 : 0) + boxes.reduce((t, b) => t + Math.max(0, Math.min(x + w, b.x + b.w) - Math.max(x - w, b.x - b.w)) * Math.max(0, Math.min(y + h, b.y + b.h) - Math.max(y, b.y - b.h)), 0));
      return hit[now] > 0 ? hit.indexOf(Math.min(...hit)) : now;
    };
    H.frame = (dt, G) => {
      const front = stage.front(), W = innerWidth, Hh = innerHeight; if (front || turning) { paintTheme(front); turning = !!front; }
      if (Math.abs(G.ink - shownInk) > 0.002) { shownInk = G.ink; el.meter.style.setProperty('--v', (0.03 + 0.97 * G.ink).toFixed(3)); el.meter.setAttribute('aria-valuenow', Math.round(G.ink * 100)); el.ink.classList.toggle('low', G.ink < 0.24 && G.phase === 'fly'); }
      if (Math.abs(G.flow - shownFlow) > 0.004) { shownFlow = G.flow; el.reeds.forEach((r, i) => r.style.setProperty('--v', clamp(G.flow - i, 0, 1).toFixed(3))); el.flow.setAttribute('aria-valuenow', G.flow.toFixed(1)); }
      if (shownScore !== G.score) { const d = G.score - shownScore; shownScore = Math.abs(d) < 2 ? G.score : shownScore + d * Math.min(1, dt * 9); el.score.textContent = comma(shownScore); }
      if (tierT < 1) { tierT = Math.min(1, tierT + dt / 0.42); tierDirty = true; }
      if (tierDirty) drawTier();
      if (mapGo && mapJobs.length && (mapWait -= dt) <= 0) { mapJob(); mapWait = 0.1; }
      mapWait -= dt; if (mapSpan && mapRev !== stage.tintRev && mapWait <= 0) paintMap();
      if (H.mapAt && Math.abs(G.s() - shownS) > 1) {
        shownS = G.s(); const p = clamp(H.mapAt(shownS), 0, 100); el.me.style.left = p + '%'; el.veil.style.width = p + '%';
        const goal = G.target(); glyphs.forEach((q, i) => { if (!G.got[i]) { const cls = goal && i < goal.i && G.phase !== 'title' ? 'miss' : ''; if (dots[i].className !== cls) dots[i].className = cls; } });
        const r = G.race, sail = !!r && r.state === 'run'; if (el.boat.hidden === sail) el.boat.hidden = !sail; if (sail) el.boat.style.left = clamp(H.mapAt(r.s), 0, 100) + '%';
        const o = stage.ghostS(); if (el.old.hidden === (o !== null)) el.old.hidden = o === null; if (o !== null) el.old.style.left = clamp(H.mapAt(o), 0, 100) + '%';
      }
      if (G.section !== place) { place = G.section; el.place.textContent = `${sections[place].name}　第${NUM[place + 1]}段，共${NUM[sections.length]}段`; }
      slots.forEach((s) => {
        if (s.wait > 0) { s.wait -= dt; if (s.wait <= 0) { s.t = 0.001; slipDirty = true; } }
        else if (s.t > 0 && s.t < 1) { s.t = Math.min(1, s.t + dt / 0.5); slipDirty = true; }
      });
      seals.forEach((t, n) => { if (t >= 0 && t < 1) { seals[n] = Math.min(1, t + dt / 0.26); slipDirty = true; if (seals[n] === 1 && H.onStamp) H.onStamp(n); } });
      if (slipDirty) drawSlip();
      if (G.phase === 'title' && titleT >= 0 && (titleT < 1 || titleInk !== themeOf(el.title).ink)) { titleT = Math.min(1, titleT + dt / 2.4); drawTitle(); }
      hint(G);

      const live = G.phase === 'fly' && !G.paused, c = G.crane;
      // 跟着鹤走的连续动作
      run.t -= dt; const beat = live && run.t > 0; el.streak.classList.toggle('show', beat);
      if (beat) { const p = stage.cam.project(c.x, c.y, c.z); const free = mode === 'free'; el.streak.style.transform = `translate(${clamp(p.x + (free ? Hh * 0.23 : 0), 100, W - 100)}px,${clamp(p.y + (free ? 30 : 54), 80, Hh - H.insets.bottom - 40)}px) translateX(-50%)`; }
      // 圈得到的佳景：名字与按键贴在疏点圈旁
      const a = live ? stage.aimAt(G) : null; el.aim.classList.toggle('show', !!a);
      if (a) {
        const p = stage.cam.project(...a.p), u = stage.cam.up, k = stage.cam.project(a.p[0] + u[0] * a.r, a.p[1] + u[1] * a.r, a.p[2] + u[2] * a.r), r = Math.min(120, Math.hypot(k.x - p.x, k.y - p.y));
        if (aimName !== a.q.name) { aimName = a.q.name; aimSpot = 0; el.aim.firstElementChild.textContent = aimName; aimW = el.aim.offsetWidth / 2; }
        // 名签先写在圈下，会压住鹤或提示条就改写圈上，再不行挪到鹤的两侧
        const b = birdBox(c), x = clamp(p.x, aimW + 14, W - aimW - 14), y = clamp(p.y + r + 8, 60, Hh - H.insets.bottom - 46);
        const spots = [[x, y], [x, Math.max(60, p.y - r - 40)], [b.x - b.w - aimW - 12, y], [b.x + b.w + aimW + 12, y]];
        aimSpot = settle(spots, aimSpot, aimW, 38, hintBox ? [b, hintBox] : [b]);
        el.aim.style.transform = `translate(${spots[aimSpot][0].toFixed(1)}px,${spots[aimSpot][1].toFixed(1)}px) translateX(-50%)`;
      }

      // 追轻舟：船没入山后，也知道它在哪里、还差多少
      const r = G.race, chase = live && !!r && r.state === 'run' && mode === 'scroll' && stage.cam.mix < 0.3; el.lead.classList.toggle('show', chase);
      if (chase) {
        const p = stage.cam.project(-r.s, 16, world.channel(r.s)), off = p.x < 80;
        el.lead.style.transform = `translate(${clamp(p.x, 80, W - 80)}px,${clamp(p.y, 90, Hh - H.insets.bottom - 46)}px) translate(-50%,-100%)`; el.lead.classList.toggle('off', off);
        const gap = Math.round(r.s + 8 - G.s()), t = gap > 0 ? `在前 ${gap} 丈` : '并驾'; if (t !== leadText) { leadText = t; el.lead.lastElementChild.textContent = t; }
      }

      // 入画时标出下一个字
      const q = live && G.mode === 'free' && stage.cam.mix > 0.6 ? G.target() : null; let here = false;
      if (q) {
        const p = stage.cam.project(-q.s, q.y, q.z);
        const box = { l: 74, r: W - (W > 760 ? 200 : 74), t: 100, b: Hh - H.insets.bottom - 60 };
        const cx = W / 2, cy = Hh * 0.46; let dx = p.x - cx, dy = p.y - cy; if (p.behind) { dx = -dx; dy = Math.abs(dy) + Hh; }
        const inside = !p.behind && p.x > box.l && p.x < box.r && p.y > box.t - 40 && p.y < box.b;
        const dist = Math.hypot(-q.s - c.x, q.y - c.y, q.z - c.z), ring = clamp((9.5 * Hh * 0.9) / Math.max(dist, 14), 22, 150);      // ring: 字圈在屏幕上有多大
        const hintOn = el.hint.classList.contains('show') && !el.body.classList.contains('touch'), low = Hh - H.insets.bottom - 118;         // 提示条在时，不压到它上面
        if (farOf !== q.i) { farOf = q.i; farSpot = 0; }
        el.arrow.classList.toggle('on', inside); here = inside && dist < 26;                                       // 圈已在眼前，距离没有用处，让出地方给鹤
        if (inside) {                                              // 距离写在圈下；会压住鹤或提示条，就写到圈上或两旁
          const u = stage.cam.right, k = stage.cam.project(-q.s + u[0] * 7.4, q.y + u[1] * 7.4, q.z + u[2] * 7.4), r = Math.min(170, Math.hypot(k.x - p.x, k.y - p.y)) + 6, boxes = hintBox ? [birdBox(c), hintBox] : [birdBox(c)];
          const spots = [[p.x, p.y + r], [p.x, p.y - r - 22], [p.x - r - 26, p.y - 10], [p.x + r + 26, p.y - 10]]; farSpot = settle(spots, farSpot, 28, 22, boxes);
          el.arrow.style.transform = `translate(${spots[farSpot][0].toFixed(1)}px,${spots[farSpot][1].toFixed(1)}px)`;
        }
        else {
          const reach = (d, lo, hi) => (d > 0.5 ? hi / d : d < -0.5 ? lo / d : 1e9);       // 正对着时偏差为零，不参与限制
          const k = Math.min(reach(dx, box.l - cx, box.r - cx), reach(dy, box.t - cy, box.b - cy));
          let ax = cx + dx * k, ay = cy + dy * k; if (hintOn && ax < cx - 15) ay = Math.min(ay, low);
          if (!p.behind && Math.hypot(p.x - ax, p.y - ay) < ring + 46) { const n = Math.hypot(dx, dy) || 1; ax = p.x - (dx / n) * (ring + 46); ay = p.y - (dy / n) * (ring + 46); }      // 字圈已经露出半个时退到圈外，不叠上去
          el.arrow.style.transform = `translate(${ax}px,${ay}px)`; el.arrow.style.setProperty('--a', Math.atan2(dx, -dy) + 'rad');
        }
        el.arrow.lastElementChild.textContent = `${Math.max(0, Math.round(dist))} 丈`;
        const inkNow = themeOf(el.arrow).ink, key = world.scroll.id + q.i + inkNow; if (key !== arrowCh) { arrowCh = key; const ac = el.arrow.querySelector('canvas'), x = ac.getContext('2d'); x.clearRect(0, 0, 96, 96); stampChar(x, q.i, 17, 17, 62, inkNow); }
      }
      el.arrow.classList.toggle('show', !!q && !here);

      // 拖尾上的长卷自行展开：先看卷首（右端），再向左推
      if (!$('#end').hidden) {
        const holder = $('.reel'), w = holder.offsetWidth, W = $('.record').clientWidth, min = Math.min(0, W - w);
        if (reel.w !== w) { reel.w = w; reel.x = min; }
        reel.hold -= dt; if (reel.hold <= 0 && !calm) { reel.x += dt * 95 * reel.v; if (reel.x >= 0) reel.v = -1; if (reel.x <= min) reel.v = 1; }
        reel.x = clamp(reel.x, min, 0); holder.style.transform = `translateX(${reel.x}px)`;
      }
    };
    return H;
  };
})(globalThis);

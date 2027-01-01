// 界面：余墨、诗签、全卷缩图、题签按钮、提示、卷轴与各页。只展示，不改规则。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth } = FB.math;
  const $ = (s) => document.querySelector(s);
  const make = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.append(e); return e; };
  const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  const THEME = {
    day: { ink: '#17191c', faint: 'rgba(23,25,28,.34)', seal: '#b5372a', rule: 'rgba(181,55,42,.34)', paper: '#fff6ea' },
    night: { ink: '#f0c469', faint: 'rgba(190,202,228,.46)', seal: '#c8452f', rule: 'rgba(214,165,70,.34)', paper: '#fff1dc' },
  };
  const NUM = '零一二三四五六七八九十'.split('');
  const cn = (n) => (n <= 10 ? NUM[n] : n < 20 ? '十' + (n % 10 ? NUM[n % 10] : '') : NUM[Math.floor(n / 10)] + '十' + (n % 10 ? NUM[n % 10] : ''));
  const clock = (t) => `${Math.floor(t / 60)}<small> 分 </small>${String(Math.floor(t % 60)).padStart(2, '0')}<small> 秒</small>`;

  FB.createHud = function ({ world, stage, calm }) {
    const { glyphs, sections } = world, lines = FB.poem.lines;
    const el = { body: document.body, ink: $('#ink'), wet: $('#ink .wet'), dry: $('#ink .dry'), meter: $('#ink .stroke'), slip: $('#slip'), poem: $('#slip canvas'), count: $('#count'), map: $('#map'), veil: $('#map .veil'), me: $('#map .me'), dots: $('#map .dots'), place: $('#map .place'), hint: $('#hint'), callout: $('#callout'), pops: $('#pops'), arrow: $('#arrow'), curtain: $('#curtain') };
    const tag = {}; for (const b of document.querySelectorAll('#hud .tag')) tag[b.dataset.act || 'steer'] = b;
    const H = { insets: { top: 18, bottom: 104 } };
    let night = false, kind = 'key', mode = 'scroll', hintKey = '', theme = THEME.day;

    // ---------- 字模：从字圈图集取字，按需染色 ----------
    const atlas = stage.renderer.atlas, tints = {};
    const tinted = (color) => {
      if (tints[color]) return tints[color];
      const c = sheet(atlas.width, atlas.height), x = c.getContext('2d');
      x.drawImage(atlas, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
      return (tints[color] = c);
    };
    const stampChar = (x, i, px, py, size, color) => { const p = size * (24 / 208), full = size + p * 2; x.drawImage(tinted(color), (i % 8) * 256, Math.floor(i / 8) * 256, 256, 256, px - p, py - p, full, full); };

    // ---------- 余墨：一笔，墨退处露出枯笔 ----------
    for (const [node, dry] of [[el.wet, 0.05], [el.dry, 0.5]]) {
      const c = sheet(560, 90), x = c.getContext('2d');
      FB.brush.line(x, [[20, 48], [150, 38], [330, 50], [542, 40]], 58, { dry, hairs: 40, color: '#000', seed: 5, grain: 0.011, profile: [[0, 0.62], [0.05, 1.04], [0.45, 0.8], [0.88, 0.96], [1, 0.5]] });
      const url = `url(${c.toDataURL()})`; node.style.webkitMaskImage = url; node.style.maskImage = url;
    }

    // ---------- 诗签：四行七字，自右向左 ----------
    const slots = glyphs.map(() => ({ t: -1, wait: 0 })), seals = sections.map(() => -1);
    const sealIdx = sections.map((s) => [...s.seal].map((ch) => glyphs.findIndex((q) => q.ch === ch)));
    let slipDirty = true;
    const pc = el.poem, px = pc.getContext('2d');
    function drawSlip() {
      slipDirty = false;
      const w = pc.width, h = pc.height, cw = w / 4, ch = h / 8, s = Math.min(cw, ch) * 0.92;
      px.clearRect(0, 0, w, h);
      px.strokeStyle = theme.rule; px.lineWidth = Math.max(1, w / 130);
      for (let i = 0; i <= 4; i++) { const x = clamp(i * cw, 1, w - 1); px.beginPath(); px.moveTo(x, 0); px.lineTo(x, ch * 7); px.stroke(); }
      px.strokeRect(1, 1, w - 2, ch * 7 - 2);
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
        const cx = w - (n + 0.5) * cw, cy = ch * 7.54, a = Math.min(cw, ch) * 0.84;
        if (t < 0) { px.strokeStyle = theme.faint; px.lineWidth = 1; px.setLineDash([3, 3]); px.strokeRect(cx - a / 2, cy - a / 2, a, a); px.setLineDash([]); return; }
        const k = lerp(2.4, 1, 1 - (1 - Math.min(1, t)) ** 3);
        px.save(); px.globalAlpha = Math.min(1, t * 2.4); px.translate(cx, cy); px.scale(k, k);
        px.fillStyle = theme.seal; px.beginPath(); px.roundRect(-a / 2, -a / 2, a, a, a * 0.1); px.fill();
        sealIdx[n].forEach((gi, j) => stampChar(px, gi, -a * 0.02 - (j ? a * 0.42 : 0), -a * 0.24, a * 0.44, theme.paper));
        px.restore();
      });
    }
    const slotAt = (i) => { const r = pc.getBoundingClientRect(), q = glyphs[i]; return [r.right - ((q.line + 0.5) * r.width) / 4, r.top + ((q.col + 0.5) * r.height) / 8]; };

    // ---------- 全卷缩图 ----------
    const dots = glyphs.map((q) => { const i = make('i', '', el.dots); return i; });
    let mapSpan = null;
    H.buildMap = () => {
      for (const n of [0, 1]) {
        const c = $(n ? '#map canvas.n' : '#map canvas.d'), p = stage.panorama(1400, 96, !!n);
        c.width = 1400; c.height = 96; c.getContext('2d').drawImage(p.canvas, 0, 0); mapSpan = p;
      }
      const at = (s) => ((-s - mapSpan.x1) / (mapSpan.x0 - mapSpan.x1)) * 100;
      glyphs.forEach((q, i) => { dots[i].style.left = at(q.s) + '%'; dots[i].style.top = clamp(88 - q.y * 0.62 - (q.kind === 'deep' ? 4 : 0), 14, 86) + '%'; });
      H.mapAt = at;
    };

    // ---------- 文案 ----------
    const text = (b, main, sub) => { b.querySelector('b').textContent = main; const s = b.querySelector('small'); if (s && sub) s.textContent = sub; };
    H.labels = (G) => {
      const free = mode === 'free', hand = kind !== 'key';
      text(tag.mode, free ? '展卷' : '入画', free ? '横移全景' : '自由飞行');
      text(tag.night, night ? '天明' : '入夜', night ? '换回白昼' : '换作夜景');
      text(tag.steer, free ? '转向' : '升降', hand ? '按住画面' : free ? '方向键/WASD' : '上下键 / W S');
      text(tag.boost, '疾飞', hand ? '按住此签' : '按住 空格');
      text(tag.pause, G && G.paused ? '继续' : '停笔');
      el.body.classList.toggle('touch', kind === 'touch');
      hintKey = '';
    };
    H.kind = (k, G) => { kind = k; H.labels(G); };
    H.mute = (v) => { text(tag.mute, v ? '开声' : '静音'); tag.mute.setAttribute('aria-pressed', v); };

    const HINT = {
      steer: () => { const w = mode === 'free' ? '转向' : '升降'; return [`${kind === 'key' ? `按 <em>${mode === 'free' ? '方向键' : '上下键'}</em>` : '<em>按住画面</em>'} ${w}，穿过朱圈取字`, 'steer']; },
      enter: (q) => [`「${q.ch}」远在群峰深处，${kind === 'key' ? '按 <em>F</em>' : '点 <em>入画</em>'} 飞进山里去取`, 'mode'],
      night: (q) => [`「${q.ch}」月下才显形，${kind === 'key' ? '按 <em>N</em>' : '点 <em>入夜</em>'}`, 'night'],
      day: (q) => [`「${q.ch}」日间才显形，${kind === 'key' ? '按 <em>N</em>' : '点 <em>天明</em>'}`, 'night'],
      ink: () => ['墨将尽，取字或贴着山壁掠过可以补墨', null],
      leave: () => [`下一字在画卷上，${kind === 'key' ? '按 <em>F</em>' : '点 <em>展卷</em>'} 回到长卷`, 'mode'],
    };
    function hint(G) {
      const h = G.paused ? null : G.hint(), key = h ? h.id + (h.glyph && h.id !== 'leave' ? h.glyph.i : '') + kind + mode : 'none';
      if (key === hintKey) return;
      hintKey = key;
      for (const b of Object.values(tag)) b.classList.remove('call');
      el.hint.classList.toggle('show', !!h);
      if (!h) return;
      const [html, act] = HINT[h.id](h.glyph); el.hint.innerHTML = html;
      if (act) tag[act].classList.add('call');
    }
    H.callout = (main, sub, hold = 1.7) => { el.callout.replaceChildren(); const d = make('div', main.length > 4 ? 'long' : '', el.callout); d.style.setProperty('--hold', hold + 's'); make('strong', '', d).textContent = main; if (sub) make('span', '', d).textContent = sub; };
    const pop = (t, at, cls) => {
      const s = make('span', cls || '', el.pops); s.textContent = t;
      s.style.transform = `translate(${clamp(at.x, 90, innerWidth - 90)}px, ${clamp(at.y - 34, 60, innerHeight - 170)}px) translateX(-50%)`;
      setTimeout(() => s.remove(), 1100);
    };

    // ---------- 按下即亮 ----------
    const DIR = { up: 'steer', down: 'steer', left: 'steer', right: 'steer' };
    const pressed = new Set();
    H.press = (k) => { const n = DIR[k] || k; if (!tag[n]) return; pressed.add(k); tag[n].classList.add('on'); };
    H.release = (k) => { const n = DIR[k] || k; if (!tag[n]) return; pressed.delete(k); if (![...pressed].some((p) => (DIR[p] || p) === n)) tag[n].classList.remove('on'); };
    H.flash = (n) => { const b = tag[n]; if (!b) return; b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 190); };

    // ---------- 事件 ----------
    const phaseClass = (G) => { for (const p of ['title', 'fly', 'dry', 'done']) el.body.classList.toggle('is-' + p, G.phase === p); el.body.classList.toggle('is-paused', G.paused); };
    const setMode = (m) => { mode = m; el.body.classList.toggle('in-free', m === 'free'); el.body.classList.toggle('in-scroll', m !== 'free'); };
    // 逐件翻面。front 为空时全部归到当前昼夜
    const themed = [...document.querySelectorAll('.mount, #ink, #slip, #hud .tag, #map, #hint, #callout, #pops, #arrow, #title, .card, #end')].map((e) => ({ e, v: null }));
    const themeOf = (e) => (e.classList.contains('night') ? THEME.night : THEME.day);
    let turning = false;
    function paintTheme(front) {
      for (const t of themed) {
        let v = night;
        if (front) { const r = t.e.getBoundingClientRect(); v = Math.hypot(r.left + r.width / 2 - front.x, r.top + r.height / 2 - front.y) < front.r ? front.to : front.from; }
        if (v === t.v) continue;
        t.v = v; t.e.classList.toggle('night', v); t.e.classList.toggle('day', !v);
        if (t.e === el.slip) { theme = themeOf(t.e); slipDirty = true; }
      }
    }
    const setNight = (v) => { night = v; turning = true; };
    const clearRun = () => { slots.forEach((s) => { s.t = -1; s.wait = 0; }); seals.fill(-1); el.count.textContent = '0'; dots.forEach((d) => (d.className = '')); slipDirty = true; for (const f of document.querySelectorAll('.flyer')) f.remove(); };

    H.sync = (G) => { phaseClass(G); setMode(G.mode); setNight(G.night); H.labels(G); $('#pause').hidden = !G.paused; $('#dry').hidden = G.phase !== 'dry'; if (G.phase !== 'done') $('#end').hidden = true; };
    H.handle = (e, G) => {
      const c = G.crane, at = () => stage.cam.project(c.x, c.y, c.z);
      if (e.type === 'glyph') {
        const q = glyphs[e.i], from = stage.cam.project(-q.s, q.y, q.z), to = slotAt(e.i);
        el.count.textContent = e.n; el.slip.classList.remove('hit'); void el.slip.offsetWidth; el.slip.classList.add('hit');
        dots[e.i].className = 'got'; gain();
        slots[e.i].wait = calm ? 0.01 : 0.42;
        if (!calm && !from.behind) {
          const f = make('canvas', 'flyer', el.body); f.width = f.height = 192; stampChar(f.getContext('2d'), e.i, 14, 14, 164, theme.seal);
          const mx = (from.x + to[0]) / 2, my = Math.min(from.y, to[1]) - 60, end = pc.clientWidth / 4 / 82;
          f.animate([{ transform: `translate(${from.x}px,${from.y}px) scale(1)` }, { transform: `translate(${mx}px,${my}px) scale(1.15)`, offset: 0.35 }, { transform: `translate(${to[0]}px,${to[1]}px) scale(${end})` }], { duration: 460, easing: 'cubic-bezier(.45,0,.35,1)', fill: 'forwards' }).finished.then(() => f.remove(), () => f.remove());
        }
      } else if (e.type === 'line') {
        H.callout(lines[e.line], `第${NUM[e.line + 1]}句写成，墨重新蘸满`, 2.1); setTimeout(() => { seals[e.line] = 0; slipDirty = true; }, calm ? 0 : 620);
      } else if (e.type === 'mode') { setMode(e.mode); H.labels(G); H.callout(e.mode === 'free' ? '入画' : '展卷', e.mode === 'free' ? '在群峰间自由飞行' : e.auto ? '画尽，回到长卷' : '沿画卷横移'); }
      else if (e.type === 'night') { setNight(e.on); H.labels(G); if (G.phase === 'fly') H.callout(e.on ? '入夜' : '天明', e.on ? '月下另有朱圈显形' : '山水复归水墨'); }
      else if (e.type === 'section') { if (e.fwd) H.callout(sections[e.section].name, `第${NUM[e.section + 1]}句　${lines[e.section]}`, 2.2); }
      else if (e.type === 'bump') pop('碰壁，折墨', at(), 'bad');
      else if (e.type === 'skim') { pop('掠壁，添墨', at()); gain(); }
      else if (e.type === 'veil') pop(e.kind === 'moon' ? '此字月下才显' : '此字日间才显', at(), 'bad');
      else if (e.type === 'edge') pop('已到画边', at(), 'bad');
      else if (e.type === 'start') { H.sync(G); clearRun(); H.callout(sections[0].name, `第一句　${lines[0]}`, 2.2); }
      else if (e.type === 'restart') { H.sync(G); clearRun(); H.callout(sections[0].name, '重新展卷', 1.8); }
      else if (e.type === 'resume') { H.sync(G); H.callout('续墨', `自「${sections[e.section].name}」再飞`, 1.8); }
      else if (e.type === 'pause') { H.sync(G); if (e.on) $('#pause .go').focus({ preventScroll: true }); }
      else if (e.type === 'dry') {
        H.sync(G); const n = G.count(), left = 28 - n;
        $('#dry .msg').textContent = `已写成${n ? cn(n) : '零'}字，还差${cn(left)}字。蘸墨可从「${sections[G.section].name}」段首续飞，已得的字都在。`;
      } else if (e.type === 'done') { phaseClass(G); H.callout('收卷', '飞入尾纸', 1.7); setTimeout(() => showEnd(G), calm ? 200 : 1500); }
      hintKey = '';
    };
    let gainT = 0;
    const gain = () => { el.ink.classList.add('gain'); clearTimeout(gainT); gainT = setTimeout(() => el.ink.classList.remove('gain'), 360); };

    // ---------- 拖尾 ----------
    let reel = { x: 0, v: 0, w: 0, hold: 0 };
    function showEnd(G) {
      if (G.phase !== 'done') return;
      theme = night ? THEME.night : THEME.day;
      const r = G.result, box = $('#end'), rec = stage.record(4096, 150, G.night, G.got);
      const holder = $('.reel'); holder.replaceChildren(rec.canvas);
      const c = sheet(400, 700), x = c.getContext('2d');
      x.strokeStyle = theme.rule; x.lineWidth = 2;
      for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(clamp(i * 100, 1, 399), 0); x.lineTo(clamp(i * 100, 1, 399), 700); x.stroke(); }
      x.strokeRect(1, 1, 398, 698);
      glyphs.forEach((q, i) => { x.globalAlpha = G.got[i] ? 1 : 0.2; stampChar(x, i, 400 - (q.line + 1) * 100 + 7, q.col * 100 + 7, 86, theme.ink); });
      $('.verse').replaceChildren(c);
      $('.grade').textContent = r.grade;
      $('#end .n').innerHTML = `${r.count}<small> / 28</small>`; $('#end .t').innerHTML = clock(r.time); $('#end .b').innerHTML = `${r.bumps}<small> 次</small>`;
      $('.note').textContent = note(r);
      box.hidden = false; box.scrollTop = 0;
      reel = { x: 0, v: 1, w: 0, hold: 1.2 };
      $('#end .go').focus({ preventScroll: true });
    }
    function note(r) {
      const by = (k) => r.missing.filter((i) => (k === 'plain' ? !['deep', 'moon'].includes(glyphs[i].kind) : glyphs[i].kind === k)).map((i) => glyphs[i].ch).join('');
      if (!r.missing.length) return r.bumps ? '全诗写成。再飞一次，若一次不碰壁便是逸品。' : '全诗写成，一次未碰，笔笔飞白。';
      const parts = []; const a = by('plain'), b = by('deep'), d = by('moon');
      if (a) parts.push(`沿途漏了「${a}」`); if (b) parts.push(`「${b}」在群峰深处，要入画去取`); if (d) parts.push(`「${d}」要入夜才显形`);
      return parts.join('；') + '。' + (r.isBest ? '这是目前最好的一卷。' : '');
    }
    { // 轨迹图可拖动，松手后继续自行展卷
      const rec = $('.record'); let id = null, lx = 0;
      rec.addEventListener('pointerdown', (e) => { id = e.pointerId; lx = e.clientX; rec.setPointerCapture(id); });
      rec.addEventListener('pointermove', (e) => { if (e.pointerId === id) { reel.x += e.clientX - lx; lx = e.clientX; reel.hold = 2.5; } });
      for (const n of ['pointerup', 'pointercancel']) rec.addEventListener(n, () => (id = null));
    }

    // ---------- 卷轴 ----------
    const OUT = 'translateX(calc(-100% - 100px))';
    H.unroll = (ms = 1700) => { el.curtain.classList.add('idle'); return el.curtain.animate([{ transform: 'none' }, { transform: OUT }], { duration: calm ? 1 : ms, easing: 'cubic-bezier(.62,.02,.22,1)', fill: 'forwards' }).finished; };
    H.roll = (ms = 420) => { el.curtain.classList.add('idle'); return el.curtain.animate([{ transform: OUT }, { transform: 'none' }], { duration: calm ? 1 : ms, easing: 'cubic-bezier(.5,0,.5,1)', fill: 'forwards' }).finished; };

    // ---------- 题名：两个字当场写出来 ----------
    const tc = $('#title h1 canvas'), tx = tc.getContext('2d'); let titleT = -1, titleInk = '';
    function drawTitle() {
      const w = tc.width, s = w * 0.96, o = { dry: 0.66, bold: 1.6, hairs: 150, fan: 0.26, grain: 0.02, color: themeOf($('#title')).ink };
      tx.clearRect(0, 0, w, tc.height); titleInk = o.color;
      FB.brush.glyph(tx, '飞', w * 0.02, w * 0.01, s, { ...o, progress: clamp(titleT / 0.52, 0, 1) });
      if (titleT > 0.5) FB.brush.glyph(tx, '白', w * 0.05, w * 1.02, s * 0.93, { ...o, progress: clamp((titleT - 0.5) / 0.5, 0, 1) });
    }
    H.title = (best) => {
      titleT = calm ? 1 : 0; if (calm) drawTitle();
      const b = $('#title .best'); b.hidden = !best; if (best) b.textContent = `旧卷最好：${best.grade}，得${best.count ? cn(best.count) : '零'}字。`;
    };

    H.resize = () => {
      const d = Math.min(devicePixelRatio || 1, 2.5), fit = (c) => { const w = Math.max(2, Math.round(c.clientWidth * d)), h = Math.max(2, Math.round(c.clientHeight * d)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; return true; } return false; };
      if (fit(pc)) slipDirty = true;
      if (tc.clientWidth && fit(tc) && titleT >= 0) drawTitle();
      H.insets = { top: $('.mount-top').offsetHeight, bottom: $('.mount-bottom').offsetHeight };
    };

    // ---------- 每帧 ----------
    let shownInk = -1, shownS = -1e9, arrowCh = '', place = -1;
    H.frame = (dt, G) => {
      const front = stage.front(); if (front || turning) { paintTheme(front); turning = !!front; }
      if (Math.abs(G.ink - shownInk) > 0.002) { shownInk = G.ink; el.meter.style.setProperty('--v', (0.03 + 0.97 * G.ink).toFixed(3)); el.meter.setAttribute('aria-valuenow', Math.round(G.ink * 100)); el.ink.classList.toggle('low', G.ink < 0.24 && G.phase === 'fly'); }
      if (H.mapAt && Math.abs(G.s() - shownS) > 1) {
        shownS = G.s(); const p = clamp(H.mapAt(shownS), 0, 100); el.me.style.left = p + '%'; el.veil.style.width = p + '%';
        glyphs.forEach((q, i) => { if (!G.got[i]) { const cls = q.s < shownS - 16 && G.phase !== 'title' ? 'miss' : ''; if (dots[i].className !== cls) dots[i].className = cls; } });
      }
      if (G.section !== place) { place = G.section; el.place.textContent = `${sections[place].name}　第${NUM[place + 1]}段，共四段`; }
      slots.forEach((s) => {
        if (s.wait > 0) { s.wait -= dt; if (s.wait <= 0) { s.t = 0.001; slipDirty = true; } }
        else if (s.t > 0 && s.t < 1) { s.t = Math.min(1, s.t + dt / 0.5); slipDirty = true; }
      });
      seals.forEach((t, n) => { if (t >= 0 && t < 1) { seals[n] = Math.min(1, t + dt / 0.26); slipDirty = true; if (seals[n] === 1 && H.onStamp) H.onStamp(n); } });
      if (slipDirty) drawSlip();
      if (G.phase === 'title' && titleT >= 0 && (titleT < 1 || titleInk !== themeOf($('#title')).ink)) { titleT = Math.min(1, titleT + dt / 2.4); drawTitle(); }
      hint(G);

      // 入画时标出下一字
      const q = G.phase === 'fly' && G.mode === 'free' && !G.paused && stage.cam.mix > 0.6 ? G.target() : null;
      el.arrow.classList.toggle('show', !!q);
      if (q) {
        const W = innerWidth, Hh = innerHeight, p = stage.cam.project(-q.s, q.y, q.z), c = G.crane;
        const box = { l: 74, r: W - (W > 760 ? 200 : 74), t: 100, b: Hh - H.insets.bottom - 60 };
        const cx = W / 2, cy = Hh * 0.46; let dx = p.x - cx, dy = p.y - cy; if (p.behind) { dx = -dx; dy = Math.abs(dy) + Hh; }
        const inside = !p.behind && p.x > box.l && p.x < box.r && p.y > box.t - 40 && p.y < box.b;
        const dist = Math.hypot(-q.s - c.x, q.y - c.y, q.z - c.z);
        el.arrow.classList.toggle('on', inside);
        if (inside) { const lift = clamp((9.5 * Hh * 0.9) / Math.max(dist, 14), 22, 150); el.arrow.style.transform = `translate(${p.x}px,${p.y + lift - 24}px)`; }
        else {
          const reach = (d, lo, hi) => (d > 0.5 ? hi / d : d < -0.5 ? lo / d : 1e9);       // 正对着时偏差为零，不参与限制
          const k = Math.min(reach(dx, box.l - cx, box.r - cx), reach(dy, box.t - cy, box.b - cy));
          el.arrow.style.transform = `translate(${cx + dx * k}px,${cy + dy * k}px)`; el.arrow.style.setProperty('--a', Math.atan2(dx, -dy) + 'rad');
        }
        el.arrow.lastElementChild.textContent = `${Math.max(0, Math.round(dist))} 丈`;
        const inkNow = themeOf(el.arrow).ink, key = q.ch + inkNow; if (key !== arrowCh) { arrowCh = key; const ac = el.arrow.querySelector('canvas'), x = ac.getContext('2d'); x.clearRect(0, 0, 96, 96); stampChar(x, q.i, 17, 17, 62, inkNow); }
      }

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

// 输入：键盘、鼠标、手柄、触屏。都读成统一的 {x, y, boost}；一次性动作走 act 回调。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp } = FB.math;

  // 用 code 而不是 key：中文输入法打开时 key 会变成 Process
  const HOLD = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'boost', ShiftLeft: 'boost', ShiftRight: 'boost' };
  const TAP = { KeyF: 'mode', KeyN: 'night', KeyR: 'restart', KeyP: 'pause', Escape: 'pause', KeyM: 'mute', KeyE: 'circle', KeyT: 'shelf', KeyG: 'ghost', KeyV: 'shape', KeyY: 'album', Enter: 'enter', NumpadEnter: 'enter' };

  // 中间留一小块不动，再往外由缓到急：小动作稳，大动作跟手
  const ease = (v, dead, pow) => { const a = Math.abs(v); return a <= dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (1 - dead)) ** pow; };

  // 鼠标不必按住。展卷时鹤朝光标的高度飞；入画时光标离画面中心多远，就转多急
  FB.steerByMouse = (mode, m, at, w, h) => {
    if (mode === 'scroll') {
      if (!at) return { x: 0, y: 0 };
      const dx = m.x - at.x, back = dx - w * 0.2, y = clamp((at.y - m.y) / (h * 0.10 * clamp((at.v || 40) / 40, 1, 1.9)), -1, 1);
      return { x: back > 0 ? clamp(back / (w * 0.08), 0, 1) : -clamp((-dx - w * 0.08) / (w * 0.2), 0, 1), y: Math.sign(y) * Math.abs(y) ** 1.15 };
    }
    return { x: ease(clamp((m.x - w / 2) / (Math.min(w, h * 1.7) * 0.36), -1, 1), 0.05, 1.45), y: ease(clamp((h * 0.46 - m.y) / (h * 0.36), -1, 1), 0.05, 1.35) };
  };
  // 手柄按标准布局：左摇杆或十字键操纵，A 或右扳机疾飞
  FB.steerByPad = (p) => {
    const on = (i) => !!(p.buttons[i] && p.buttons[i].pressed), ax = ease(p.axes[0] || 0, 0.16, 1.3), ay = ease(-(p.axes[1] || 0), 0.16, 1.3);
    return { x: clamp(ax + (on(15) ? 1 : 0) - (on(14) ? 1 : 0), -1, 1), y: clamp(ay + (on(12) ? 1 : 0) - (on(13) ? 1 : 0), -1, 1), boost: on(0) || on(7) };
  };
  const PAD = { 1: 'circle', 2: 'circle', 3: 'mode', 4: 'night', 5: 'night', 9: 'pause', 8: 'restart' }, REST = { ...PAD, 1: 'shelf', 2: 'album', 3: 'shape' };      // 飞行时；题签、停笔、收卷时

  FB.createInput = function (surface, { act, onKind }) {
    const held = new Set(), I = { kind: matchMedia('(pointer: coarse)').matches ? 'touch' : 'key', drag: null, mouse: null, tagBoost: false };
    const kind = (k) => { if (I.kind !== k) { I.kind = k; onKind(k); } };

    // ---------- 键盘 ----------
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // 用 Tab 选中按钮时，空格与回车交还给按钮。面板刚收起的那一刻，焦点可能还留在已经看不见的按钮上，不算
      const b = document.activeElement, onButton = b && b.tagName === 'BUTTON' && b.getClientRects().length > 0;
      if (onButton && (e.code === 'Space' || e.code === 'Enter')) return;
      if (HOLD[e.code]) {
        e.preventDefault(); if (!(HOLD[e.code] === 'boost' && I.kind === 'mouse')) kind('key'); held.add(e.code);       // 鼠标操纵、空格疾飞可以并用
        if (!e.repeat) { act('press', HOLD[e.code]); if (e.code === 'KeyS') act('save'); }
      } else if (TAP[e.code]) { e.preventDefault(); if (!e.repeat) act(TAP[e.code]); }
    });
    addEventListener('keyup', (e) => {
      if (!HOLD[e.code]) return;
      held.delete(e.code); act('release', HOLD[e.code]);
    });

    // ---------- 鼠标：移动即操纵，左键疾飞，右键画圈，滚轮出入画，中键昼夜 ----------
    let left = false, from = null, wheel = 0, wheelAt = 0, wheelLock = 0;
    const release = () => { if (left) { left = false; act('release', 'boost'); } };
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (I.kind !== 'mouse') {                                    // 碰了一下鼠标不算，真的挪动了才换成鼠标操纵
        if (!from || e.timeStamp - from.t > 600) { from = { x: e.clientX, y: e.clientY, t: e.timeStamp }; return; }
        if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 24) return;
        from = null; kind('mouse');
      }
      const over = e.target && e.target.closest && e.target.closest('button, .panel');
      I.mouse = over ? null : { x: e.clientX, y: e.clientY };      // 停在按钮上时先平飞，好从容点选
    });
    document.addEventListener('mouseleave', () => { I.mouse = null; });
    // 用 mousedown 而不用 pointerdown：按着一个键再按另一个键时，后者不会再来一次。触屏的合成鼠标事件已在 pointerdown 里拦下
    surface.addEventListener('mousedown', (e) => {
      e.preventDefault(); kind('mouse'); I.mouse = { x: e.clientX, y: e.clientY };
      if (e.button === 0) { left = true; act('press', 'boost'); } else if (e.button === 2) act('circle'); else if (e.button === 1) act('night');
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) release(); });
    addEventListener('wheel', (e) => {
      if (e.target && e.target.closest && e.target.closest('.panel')) return;
      e.preventDefault(); const t = performance.now(); if (t - wheelAt > 260) wheel = 0; wheelAt = t;
      wheel += e.deltaY * (e.deltaMode === 1 ? 32 : 1); if (Math.abs(wheel) < 60 || t < wheelLock) return;
      wheelLock = t + 650; const to = wheel < 0 ? 'free' : 'scroll'; wheel = 0; act('mode', to);
    }, { passive: false });

    // ---------- 触屏：第一指操纵，第二指疾飞 ----------
    let second = null;
    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;                        // 鼠标走下面的 mousedown
      e.preventDefault(); kind('touch');
      if (I.drag) { second = e.pointerId; return; }
      I.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { surface.setPointerCapture(e.pointerId); } catch { /* 合成事件没有可捕获的指针 */ }
    });
    surface.addEventListener('pointermove', (e) => { if (I.drag && e.pointerId === I.drag.id) { I.drag.x = e.clientX; I.drag.y = e.clientY; } });
    const up = (e) => {
      if (e.pointerId === second) second = null;
      if (I.drag && e.pointerId === I.drag.id) I.drag = null;
    };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) surface.addEventListener(n, up);
    addEventListener('contextmenu', (e) => { if (!(e.target.closest && e.target.closest('.panel'))) e.preventDefault(); });

    // ---------- 手柄 ----------
    let pad = null, was = [];
    const padNow = () => { if (!navigator.getGamepads) return null; for (const p of navigator.getGamepads()) if (p && p.connected && p.mapping === 'standard') return p; return null; };
    // 每帧问一次。flying 为假时（题签、停笔、收卷），A 键相当于回车，左右用来选卷
    I.poll = (flying) => {
      const p = padNow(); if (!p) { pad = null; return; }
      const s = FB.steerByPad(p), now = p.buttons.map((b) => b.pressed), hit = (i) => now[i] && !was[i];
      if (now.some(Boolean) || s.x || s.y) kind('pad');
      const map = flying ? PAD : REST; for (const i in map) if (hit(i)) act(map[i]);
      if (!flying) { if (hit(0)) act('enter'); if (hit(14)) act('press', 'left'); if (hit(15)) act('press', 'right'); if (now[0]) s.boost = false; }
      else { const b = now[0] || now[7], b0 = was[0] || was[7]; if (b && !b0) act('press', 'boost'); if (!b && b0) act('release', 'boost'); }
      was = now; pad = s;
    };
    I.rumble = (strong, weak, ms) => {
      const p = I.kind === 'pad' && padNow(), v = p && p.vibrationActuator;
      if (v && v.playEffect) v.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
    };

    const clear = () => { held.clear(); I.drag = null; second = null; I.tagBoost = false; left = false; act('release', 'boost'); };
    addEventListener('blur', clear);

    // at: 鹤此刻在屏幕上的位置
    I.read = (mode, at, w, h) => {
      const on = (k) => [...held].some((c) => HOLD[c] === k);
      let x = (on('right') ? 1 : 0) - (on('left') ? 1 : 0), y = (on('up') ? 1 : 0) - (on('down') ? 1 : 0), boost = on('boost') || I.tagBoost || second !== null || left;
      if (I.kind === 'mouse' && I.mouse && !x && !y) ({ x, y } = FB.steerByMouse(mode, I.mouse, at, w, h));
      else if (I.kind === 'pad' && pad) { x = clamp(x + pad.x, -1, 1); y = clamp(y + pad.y, -1, 1); boost = boost || pad.boost; }
      else if (I.drag && at) {
        const dx = I.drag.x - at.x, dy = at.y - I.drag.y;
        if (mode === 'scroll') { y = clamp(dy / (h * 0.09), -1, 1); x = Math.abs(dx) > w * 0.16 ? clamp((dx - Math.sign(dx) * w * 0.16) / (w * 0.16), -1, 1) : 0; }
        else { x = clamp(dx / (Math.min(w, h * 1.6) * 0.30), -1, 1); y = clamp(dy / (h * 0.30), -1, 1); if (Math.abs(x) < 0.08) x = 0; if (Math.abs(y) < 0.08) y = 0; }
      }
      return { x, y, boost };
    };
    I.clear = clear;
    return I;
  };
})(globalThis);

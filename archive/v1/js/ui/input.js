// 输入：键盘、按住画面拖动、触屏。读出统一的 {x, y, boost}；一次性动作走 act 回调。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp } = FB.math;

  // 用 code 而不是 key：中文输入法打开时 key 会变成 Process
  const HOLD = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'boost', ShiftLeft: 'boost', ShiftRight: 'boost' };
  const TAP = { KeyF: 'mode', KeyN: 'night', KeyR: 'restart', KeyP: 'pause', Escape: 'pause', KeyM: 'mute', Enter: 'enter', NumpadEnter: 'enter' };

  FB.createInput = function (surface, { act, onKind }) {
    const held = new Set(), I = { kind: matchMedia('(pointer: coarse)').matches ? 'touch' : 'key', drag: null, tagBoost: false };
    const kind = (k) => { if (I.kind !== k) { I.kind = k; onKind(k); } };

    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // 用 Tab 选中按钮时，空格与回车交还给按钮
      const onButton = document.activeElement && document.activeElement.tagName === 'BUTTON';
      if (onButton && (e.code === 'Space' || e.code === 'Enter')) return;
      if (HOLD[e.code]) {
        e.preventDefault(); kind('key'); held.add(e.code);
        if (!e.repeat) act('press', HOLD[e.code]);
      } else if (TAP[e.code]) { e.preventDefault(); kind('key'); if (!e.repeat) act(TAP[e.code]); }
    });
    addEventListener('keyup', (e) => {
      if (!HOLD[e.code]) return;
      held.delete(e.code); act('release', HOLD[e.code]);
    });
    const clear = () => { held.clear(); I.drag = null; I.tagBoost = false; act('release', 'boost'); };
    addEventListener('blur', clear);

    // 第一指操纵，第二指疾飞
    let second = null;
    surface.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      kind(e.pointerType === 'mouse' ? 'mouse' : 'touch');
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
    surface.addEventListener('contextmenu', (e) => e.preventDefault());

    // at: 鹤此刻在屏幕上的位置。展卷时鹤追着手指的高度走，入画时朝手指的方向转
    I.read = (mode, at, w, h) => {
      const on = (k) => [...held].some((c) => HOLD[c] === k);
      let x = (on('right') ? 1 : 0) - (on('left') ? 1 : 0), y = (on('up') ? 1 : 0) - (on('down') ? 1 : 0);
      if (I.drag && at) {
        const dx = I.drag.x - at.x, dy = at.y - I.drag.y;
        if (mode === 'scroll') { y = clamp(dy / (h * 0.09), -1, 1); x = Math.abs(dx) > w * 0.16 ? clamp((dx - Math.sign(dx) * w * 0.16) / (w * 0.16), -1, 1) : 0; }
        else { x = clamp(dx / (Math.min(w, h * 1.6) * 0.30), -1, 1); y = clamp(dy / (h * 0.30), -1, 1); if (Math.abs(x) < 0.08) x = 0; if (Math.abs(y) < 0.08) y = 0; }
      }
      return { x, y, boost: on('boost') || I.tagBoost || second !== null };
    };
    I.clear = clear;
    return I;
  };
})(globalThis);

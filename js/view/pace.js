// 画面分辨率随帧时增减。界面文字不在画布里，不受影响。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const FRAMES = 40, SPAN = 1600, SLOW = 23, CALM = 18.5, LONG = 400, MIN = 0.3, FLOOR = 0.45, STEP = 0.86, WAIT = 12, TRIES = 2, REST = 2, HELP = 0.9, FAR = 0.56;

  // 一个比例管两张画：山水随比例走；前景（鹤、笔迹、字圈）按屏幕像素画，山水降到底还不够快，才跟着一起降
  FB.layers = (level) => ({ scale: level, fine: Math.min(1, level / FLOOR) });

  // next(ms, scale, full, idle)：ms 这一帧用时；scale 现在的比例；full 这个窗口本该用的比例；idle 此刻没在飞。回传新的比例
  FB.createPace = function () {
    let sum = 0, n = 0, long = 0, skip = REST, calm = 0, tries = 0, probing = false, mark = null, hold = 0;
    return {
      rest() { sum = n = long = 0; skip = REST; },                                // 开场、换卷：造山、刷小地图的那一阵不作数
      next(ms, scale, full, idle) {
        if (ms <= LONG) long = 0; else if (++long < 4) return scale;             // 偶尔一次长停顿（切窗口、造山）不算；接连几帧都长，才是真的慢
        sum += Math.min(ms, 1000); if (++n < FRAMES && sum < SPAN) return scale;
        const avg = sum / n; sum = n = 0;
        if (skip > 0) { skip--; return scale; }                                   // 刚换过分辨率，头一段不作数
        if (avg > SLOW) {
          calm = 0; if (probing) { probing = false; tries++; }                    // 升上去又变慢：记一次，两次之后不再试
          if (scale <= MIN || avg < hold * 1.3) return scale;
          hold = 0;                                                                // 比那时又慢了三成，旧结论作废
          // 降分辨率得见效才往下降。像素已经少画七成，帧时仍没短一成，就不是画得多的缘故（屏幕或省电模式把帧率锁在 30），升回原处，不再动它
          if (!mark || avg < mark.avg * HELP) mark = { scale, avg };
          else if (scale <= mark.scale * FAR) { const back = mark.scale; hold = mark.avg; mark = null; skip = 1; return back; }
          skip = 1; return Math.max(MIN, scale * (avg > 40 ? 0.72 : STEP));
        }
        mark = null; hold = 0;
        calm = avg < CALM ? calm + 1 : 0; if (calm >= WAIT) probing = false;      // 稳了这么久，上一次升得没错
        if (scale < full && calm >= WAIT && idle && tries < TRIES) { calm = 0; skip = 1; probing = true; return Math.min(full, scale / STEP); }     // 换分辨率会轻轻一顿，所以只在停下来时升
        return scale;
      },
    };
  };
})(globalThis);

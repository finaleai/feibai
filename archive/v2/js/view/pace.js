// 画面分辨率随帧时增减。界面文字不在画布里，不受影响。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const FRAMES = 40, SPAN = 1600, SLOW = 23, CALM = 18.5, LONG = 400, MIN = 0.45, STEP = 0.86, WAIT = 12, TRIES = 2;

  // next(ms, scale, full, idle)：ms 这一帧用时；scale 现在的比例；full 这个窗口本该用的比例；idle 此刻没在飞。回传新的比例
  FB.createPace = function () {
    let sum = 0, n = 0, long = 0, skip = 0, calm = 0, tries = 0, probing = false;
    return {
      next(ms, scale, full, idle) {
        if (ms <= LONG) long = 0; else if (++long < 4) return scale;             // 偶尔一次长停顿（切窗口、造山）不算；接连几帧都长，才是真的慢
        sum += Math.min(ms, 1000); if (++n < FRAMES && sum < SPAN) return scale;
        const avg = sum / n; sum = n = 0;
        if (skip > 0) { skip--; return scale; }                                   // 刚换过分辨率，头一段不作数
        if (avg > SLOW) {
          calm = 0; if (probing) { probing = false; tries++; }                    // 升上去又变慢：记一次，两次之后不再试
          if (scale <= MIN) return scale;
          skip = 1; return Math.max(MIN, scale * (avg > 40 ? 0.72 : STEP));
        }
        calm = avg < CALM ? calm + 1 : 0; if (calm >= WAIT) probing = false;      // 稳了这么久，上一次升得没错
        if (scale < full && calm >= WAIT && idle && tries < TRIES) { calm = 0; skip = 1; probing = true; return Math.min(full, scale / STEP); }     // 换分辨率会轻轻一顿，所以只在停下来时升
        return scale;
      },
    };
  };
})(globalThis);

// 留得住的东西：印谱（做到了什么）、墨色（印换来的）、旧迹（最好的那一卷怎样飞的）。都是纯函数，存取交给 main.js。
(function (g) {
  const FB = g.FB || (g.FB = {});

  // at(r, w, log) 给出 [已到, 需到]，到了就得。r 这一卷的成绩；w 在哪一卷、什么山势、当日干支；log 连这一卷在内的旧账
  // near 只在“差多少”不能用两数相除来量时另写，供收卷时挑出最近的一方
  const whole = (r) => r.count === r.total, yes = (v) => [v ? 1 : 0, 1];
  FB.SEALS = [
    { id: 'chucheng', name: '初成', text: '写到卷尾，收一次卷', at: () => [1, 1] },
    { id: 'quanbi', name: '全璧', text: '一字不漏，写成全诗', at: (r) => [r.count, r.total], unit: '字' },
    { id: 'wuxia', name: '无瑕', text: '写成全诗，一次不碰壁', at: (r) => yes(whole(r) && r.bumps === 0), near: (r) => (whole(r) ? Math.max(0.3, 0.96 - 0.12 * r.bumps) : 0.3) },
    { id: 'jifeng', name: '疾风', text: '九十秒内写成全诗', at: (r) => yes(whole(r) && r.time <= 90), near: (r) => (whole(r) ? Math.min(0.97, (90 / r.time) ** 2) : 0.2) },
    { id: 'zuimo', name: '醉墨', text: '笔势写到狂草', at: (r) => [r.topTier, 3] },
    { id: 'lianzhu', name: '连珠', text: '一口气连笔二十字', at: (r) => [r.chainMax, 20], unit: '字' },
    { id: 'zhongfeng', name: '中锋', text: '一卷里正中十五字', at: (r) => [r.perfect, 15], unit: '字' },
    { id: 'woyou', name: '卧游', text: '圈遍一卷的佳景', at: (r) => [r.sights, r.sightTotal], unit: '处' },
    { id: 'lingbo', name: '凌波', text: '一卷里贴水飞四百丈', at: (r) => [r.water, 400], unit: '丈' },
    { id: 'yufeng', name: '御风', text: '一卷里乘风五百丈', at: (r) => [r.wind, 500], near: (r) => (r.windMax >= 540 ? r.wind / 500 : 0), unit: '丈' },
    { id: 'qingzhou', name: '轻舟', text: '赶在轻舟前头收卷', at: (r) => yes(r.passed), near: (r, w) => (w.race ? 0.7 : 0) },
    { id: 'yuhuo', name: '渔火', text: '一卷里点亮十二盏渔火', at: (r) => [r.lamps, FB.LAMP_GOAL], unit: '盏' },
    { id: 'yingzhong', name: '应钟', text: '一卷里踩中五声钟', at: (r) => [r.echoes, 5], unit: '声' },
    { id: 'rike', name: '日课', text: '写完今日的山势', at: (r, w) => yes(w.shape !== null && w.shape === w.today), near: () => 0.5 },
    { id: 'sanjue', name: '三绝', text: '三卷都写成全诗', at: (r, w, log) => [log.full.length, 3], unit: '卷', all: true },
    { id: 'xingjiao', name: '行脚', text: '走过十种山势', at: (r, w, log) => [log.shapes.length, 10], unit: '种', all: true },
  ];

  // 墨色：[昼, 夜]。hue 为真时五色沿笔迹流转
  FB.INKS = [
    { id: 'songyan', name: '松烟', need: null, day: [0.070, 0.075, 0.085], night: [0.926, 0.718, 0.328] },
    { id: 'zhusha', name: '朱砂', need: 'quanbi', day: [0.720, 0.170, 0.110], night: [0.910, 0.430, 0.310] },
    { id: 'shiqing', name: '石青', need: 'woyou', day: [0.080, 0.270, 0.560], night: [0.470, 0.650, 0.860] },
    { id: 'shilv', name: '石绿', need: 'yufeng', day: [0.080, 0.410, 0.330], night: [0.480, 0.760, 0.640] },
    { id: 'yanzhi', name: '胭脂', need: 'zuimo', day: [0.660, 0.130, 0.320], night: [0.900, 0.520, 0.620] },
    { id: 'nijin', name: '泥金', need: 'wuxia', day: [0.700, 0.480, 0.110], night: [1.000, 0.880, 0.560] },
    { id: 'wuse', name: '五色', need: 'sanjue', day: [0.070, 0.075, 0.085], night: [0.926, 0.718, 0.328], hue: true },
  ];
  FB.inkOpen = (ink, log) => ink.need === null || !!(log.seals && log.seals[ink.need]);

  const reached = ([now, need]) => now >= need;
  const add = (list, v) => (v === null || (list || []).includes(v) ? (list || []).slice() : [...(list || []), v]);
  // 收卷后记账。返回新账与这一卷新得的印
  FB.recordRun = (log, r, at) => {
    const next = { ...log, runs: (log.runs || 0) + 1, chars: (log.chars || 0) + r.count, full: add(log.full, r.count === r.total ? at.id : null), shapes: add(log.shapes, at.shape === null ? null : `${at.id}#${at.shape}`), seals: { ...log.seals } };
    const won = FB.SEALS.filter((q) => !next.seals[q.id] && reached(q.at(r, at, next))).map((q) => q.id);
    for (const id of won) next.seals[id] = next.runs;
    return { log: next, won };
  };

  // 还没得的印里，这一卷离得最近的一方。全得了则为 null
  FB.nextSeal = (log, r, at) => {
    let best = null, top = -1; const book = { full: [], shapes: [], ...log };
    for (const q of FB.SEALS) {
      if ((log.seals || {})[q.id]) continue; const [now, need] = q.at(r, at, book), k = q.near ? q.near(r, at) : now / need;
      if (k > top) { top = k; best = { id: q.id, name: q.name, text: q.text, now, need, unit: q.unit || '', all: !!q.all }; }
    }
    return best;
  };

  // ---------- 旧迹 ----------
  // 每点七个 16 位整数：位置、姿态、疾飞与书体。空点（续墨处）记作 -1
  const SCALE = [8, 64, 32, 5000, 5000, 5000], WIDE = 7;
  FB.packTrack = (path) => {
    const a = new Int16Array(path.length * WIDE), pi = Math.PI, wrap = (v) => v - 2 * pi * Math.round(v / (2 * pi)), lim = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));
    path.forEach((p, i) => { if (!p) { a[i * WIDE + 6] = -1; return; } for (let k = 0; k < 6; k++) a[i * WIDE + k] = lim((k === 3 || k === 5 ? wrap(p[k]) : p[k]) * SCALE[k]); a[i * WIDE + 6] = p[6] | (p[7] << 1); });
    const b = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096));
    return btoa(s);
  };
  FB.unpackTrack = (text) => {
    try {
      const s = atob(text), b = new Uint8Array(s.length); if (!s.length || s.length % (WIDE * 2)) return null; for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      const a = new Int16Array(b.buffer), out = [];
      for (let i = 0; i < a.length; i += WIDE) { if (a[i + 6] < 0) { out.push(null); continue; } const p = []; for (let k = 0; k < 6; k++) p.push(a[i + k] / SCALE[k]); p.push(a[i + 6] & 1, a[i + 6] >> 1); out.push(p); }
      return out;
    } catch { return null; }
  };
  // 旧迹在第几秒飞过 s 处；没飞到则为 null
  FB.TRACK_STEP = 0.1;
  FB.trackTime = (path, s) => { if (!path) return null; for (let i = 0; i < path.length; i++) if (path[i] && -path[i][0] >= s) return i * FB.TRACK_STEP; return null; };
})(globalThis);

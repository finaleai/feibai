// 一卷山水该满足的条件。每条返回问题清单，空表示合格。
// 三卷原本由 world.test.js 逐条检查；换出来的山势由 tools/check_seeds.js 批量检查。
const FB = require('./load.js');
const cam = FB.SCROLL_CAM;

// 球面上均匀取点，用来检查一处空间是否开阔
const sphere = (n) => Array.from({ length: n }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
const tall = (w, s) => w.sections.some((q) => q.tall && s > q.from - 100 && s < q.to + 100);
// 从展卷机位看，水道上的船此刻有没有被山挡住、有没有落到画脚以下
const boatSeen = (w, s) => {
  const p = [-s, 5, w.channel(s)]; if (cam.y + ((p[1] - cam.y) * cam.z) / (cam.z - p[2]) < 0) return false;
  for (let i = 1; i < 60; i++) { const t = i / 60; if (w.hit(p[0] - 27 * t, p[1] + (cam.y - p[1]) * t, p[2] + (cam.z - p[2]) * t, 0, 0)) return false; }
  return true;
};
const play = (w) => { const g = FB.createGame(w); g.start(); g.takeEvents(); return g; };

module.exports = [
  ['各字按诗句顺序沿画卷排开', (w) => {
    const bad = []; if (w.glyphs.map((q) => q.ch).join('') !== w.scroll.lines.join('')) bad.push('字序不对');
    w.glyphs.forEach((q, i) => { if (i && q.s - w.glyphs[i - 1].s < 70) bad.push(`${q.ch} 离前一字只有 ${(q.s - w.glyphs[i - 1].s).toFixed(0)}`); if (!(q.y > 0)) bad.push(`${q.ch} 没有高度`); });
    if (w.glyphs[0].s < 60 || w.glyphs[w.glyphs.length - 1].s > w.L - 30) bad.push('首尾太贴画边'); return bad;
  }],
  ['每个字周围都有飞行空间', (w) => {
    const bad = []; for (const q of w.glyphs) if (sphere(60).some(([a, b, c]) => w.hit(-q.s + a * 11, q.y + b * 11, q.z + c * 11, 0, 1))) bad.push(`「${q.ch}」附近有山体`); return bad;
  }],
  ['非远山字都落在画卷平面、可飞高度之内', (w) => w.glyphs.filter((q) => q.kind !== 'deep' && (q.z !== 0 || q.y < 16 || q.y > 96)).map((q) => `${q.ch} y=${q.y} z=${q.z}`)],
  ['远山里的字从画卷视角看得见', (w) => {
    const bad = [], deep = w.glyphs.filter((q) => q.kind === 'deep'); if (deep.length < w.glyphs.length * 0.15) bad.push('远山字太少');
    for (const q of deep) {
      if (q.z > -50) bad.push(`${q.ch} 不在远处`);
      for (let i = 1; i < 80; i++) { const t = i / 80; if (w.hit(-q.s, cam.y + (q.y - cam.y) * t, cam.z + (q.z - cam.z) * t, 1, 0)) { bad.push(`「${q.ch}」被挡住`); break; } }
    }
    return bad;
  }],
  ['画卷平面上的每座山都能从上方飞越', (w) => { for (let s = -40; s < w.L + 60; s += 3) if (w.heightAt(-s, 0, 0) >= FB.BAND.max - 12) return [`s=${s} 太高`]; return []; }],
  ['峡谷以外，展卷时远山之上留有天空', (w) => w.peaks.filter((p) => !p.south && !p.plane && !p.fore && !tall(w, -p.x) && (p.H - cam.y) / (cam.z - p.z) > 0.135).map((p) => `s=${Math.round(-p.x)} z=${Math.round(p.z)} 高 ${Math.round(p.H)}`)],
  ['每个字前都有一缕牵丝，首尾相接', (w) => {
    const bad = []; if (w.threads.length !== w.glyphs.length + 1) return ['牵丝数目不对'];
    w.glyphs.forEach((q, i) => {
      const t = w.threads[i], e = (t.n - 1) * 3, n = w.threads[i + 1];
      if (Math.hypot(t.pts[e] + q.s, t.pts[e + 1] - q.y, t.pts[e + 2] - q.z) > 1.5) bad.push(`${q.ch} 的牵丝没有到字`);
      if (Math.hypot(n.pts[0] - t.pts[e], n.pts[1] - t.pts[e + 1], n.pts[2] - t.pts[e + 2]) > 1.5) bad.push(`${q.ch} 之后断开`);
    });
    return bad;
  }],
  ['牵丝不穿山，坡度飞得到', (w) => {
    const bad = [];
    w.threads.forEach((t, k) => {
      for (let i = 0; i < t.n; i++) {
        const [x, y, z] = [t.pts[i * 3], t.pts[i * 3 + 1], t.pts[i * 3 + 2]];
        if (w.hit(x, y, z, 3.5, Math.abs(z) > 3 ? 1 : 0)) { bad.push(`第 ${k} 缕在 s=${(-x).toFixed(0)} 高 ${y.toFixed(0)} 深 ${z.toFixed(0)} 处碰山`); break; }
        if (i) { const d = Math.hypot(x - t.pts[i * 3 - 3], z - t.pts[i * 3 - 1]); if (Math.abs(y - t.pts[i * 3 - 2]) > d * 1.45 + 0.4) { bad.push(`第 ${k} 缕在 s=${(-x).toFixed(0)} 处太陡`); break; } }
      }
    });
    return bad;
  }],
  ['每处佳景都能在长卷上圈到，且只算一次', (w) => {
    const bad = [];
    for (const q of w.sights) {
      const g = play(w); g.got.fill(true); if (q.when !== 'any' && (q.when === 'night') !== g.night) g.toggleNight(); g.takeEvents();
      let hit = false;
      for (let s = q.s - 170; s < q.s + 170 && !hit; s += 4) for (const y of [16, 30, 46, 62, 78, 94]) {
        for (const t of q.moves ? [0, 2, 4, 6, 8, 11] : [0]) { Object.assign(g.crane, { x: -s, y, z: 0 }); g.time = t; g.look(); if (g.aim === q.i) { hit = true; break; } }
        if (hit) break;
      }
      if (!hit) { bad.push(`${q.name} 圈不到`); continue; }
      g.ink = 1; g.circle(); let got = null; for (let t = 0; t < 2.2; t += 1 / 60) { g.step(1 / 60, { x: 0, y: 0, boost: false }); got = got || g.takeEvents().find((e) => e.type === 'sight'); }
      if (!got || got.i !== q.i) bad.push(`${q.name} 画了圈却不算`);
      g.look(); if (g.aim === q.i) bad.push(`${q.name} 可重复圈`);
    }
    return bad;
  }],
  ['轻舟的水道在近山背后，一路不碰山脚，时隐时现', (w) => {
    const r = w.scroll.race, bad = []; if (!r) return bad; let seen = 0, n = 0, run = 0, long = 0;
    for (let s = r.from + r.lead; s < w.L + 30; s += 4) { const z = w.channel(s); if (!(z < -8 && z > -96)) { bad.push(`s=${s} 水道在 z=${z.toFixed(0)}`); break; } if (w.hit(-s, 2, z, 5, 0)) { bad.push(`s=${s} 处撞上山脚`); break; } }
    for (let s = r.from + r.lead; s < w.L; s += 2) { const v = boatSeen(w, s); n++; if (v) { seen++; run += 2; } else { if (run >= 14) long++; run = 0; } }
    const share = seen / n; if (share < 0.22 || share > 0.85) bad.push(`露面占 ${(share * 100).toFixed(0)}%`); if (long < 3) bad.push(`只露面 ${long} 次`); return bad;
  }],
  ['风道在山顶之上，不出画幅，坡度平缓', (w) => {
    const bad = [];
    for (const t of w.winds) for (let i = 0; i < t.n; i++) {
      const [x, y] = [t.pts[i * 3], t.pts[i * 3 + 1]];
      if (w.hit(x, y - t.w * 0.7, 0, 1.5, 0)) { bad.push(`风道 ${t.i} 在 s=${(-x).toFixed(0)} 高 ${y.toFixed(0)} 处碰山`); break; }
      if (y > FB.BAND.max - 3 || y < FB.BAND.min + 4) { bad.push(`风道 ${t.i} 在 s=${(-x).toFixed(0)} 处出画`); break; }
      if (i && Math.abs(y - t.pts[i * 3 - 2]) > Math.abs(x - t.pts[i * 3 - 3]) * 0.75) { bad.push(`风道 ${t.i} 在 s=${(-x).toFixed(0)} 处太陡`); break; }
    }
    return bad;
  }],
  ['渔船泊在开阔水面，贴水飞能点亮', (w) => {
    const bad = [];
    for (const q of w.lamps) {
      if (w.heightAt(q.x, 0, 0) > 4) { bad.push(`第 ${q.i} 盏上方是山`); continue; }
      const g = play(w); if (!g.night) g.toggleNight(); g.got.fill(true); Object.assign(g.crane, { x: q.x + 26, y: 15, z: 0, climb: 0 }); g.grace = 9;
      for (let t = 0; t < 1.6 && !g.lamps[q.i]; t += 1 / 60) g.step(1 / 60, { x: 0, y: 0, boost: false });
      if (!g.lamps[q.i]) bad.push(`第 ${q.i} 盏（s=${q.s.toFixed(0)}）点不着`);
    }
    return bad;
  }],
];

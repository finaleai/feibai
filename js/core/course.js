// 路与景。牵丝：字与字之间一缕可以循着飞的丝；佳景：可以画圈圈住的十二处。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth } = FB.math;
  const TAU = Math.PI * 2, STEP = 4;

  // ---------- 牵丝 ----------
  // 画卷平面上：在两字之间贴着山形起伏，入谷便俯、临峰便起，正好把速度和高度来回换
  function planeLine(world, a, b) {
    const n = Math.max(2, Math.round((b.s - a.s) / STEP)), y = new Float64Array(n + 1), floor = new Float64Array(n + 1);
    const top = (s) => world.heightAt(-s, 0, 0);
    const raw = Array.from({ length: n + 1 }, (_, i) => { const t = top(a.s + ((b.s - a.s) * i) / n); return t > 1 ? t + 10 : 13; });
    for (let i = 0; i <= n; i++) floor[i] = Math.max(raw[i], raw[Math.max(0, i - 1)], raw[Math.min(n, i + 1)], raw[Math.max(0, i - 2)] - 2, raw[Math.min(n, i + 2)] - 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n, base = lerp(a.y, b.y, smooth(0, 1, t)), hug = 0.66 * Math.sin(t * Math.PI) ** 0.8;
      y[i] = Math.max(floor[i], lerp(base, floor[i] + 4, hug));
    }
    y[0] = a.y; y[n] = b.y;
    for (let k = 0; k < 26; k++) {
      for (let i = 1; i < n; i++) y[i] = Math.max(floor[i], y[i - 1] * 0.25 + y[i] * 0.5 + y[i + 1] * 0.25);
      for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] - STEP * 1.05);
      for (let i = n - 1; i > 0; i--) y[i] = Math.max(y[i], y[i + 1] - STEP * 1.05);
    }
    return Array.from(y, (v, i) => [-(a.s + ((b.s - a.s) * i) / n), Math.min(v, FB.BAND.max - 2), 0]);
  }

  // 入山出山：先拉一条顺滑的曲线，再让它从山体之间让开
  function deepLine(world, A, B, Ta, Tb) {
    const d = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), n = Math.max(8, Math.round((d * 1.12) / STEP));
    const p = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = -2 * t3 + 3 * t2, h3 = t3 - t2;
      return [0, 1, 2].map((k) => h0 * A[k] + h1 * Ta[k] * d + h2 * B[k] + h3 * Tb[k] * d);
    });
    const rise = 1, B0 = FB.BOUNDS;
    for (let it = 0; it < 90; it++) {
      let moved = false;
      for (let i = 1; i < n; i++) {
        const v = p[i], q = world.hit(v[0], v[1], v[2], 7.5, rise);
        if (!q) continue;
        moved = true; const k = Math.min(5, 0.8 + q.depth * 0.5);
        // 迎面的山从里侧绕：法线正对来路时，单靠推开只会顶在山前
        if (q.h > 0.62) v[1] += k; else { v[0] += q.nx * k * 0.5; v[2] += (Math.abs(q.nz) < 0.7 && q.p.plane ? -0.9 : q.nz) * k; v[1] += 0.9; }
      }
      for (let i = 1; i < n; i++) for (let k = 0; k < 3; k++) p[i][k] = p[i][k] * 0.5 + (p[i - 1][k] + p[i + 1][k]) * 0.25;
      if (!moved && it > 6) break;
    }
    // 仍被挡住的地方：拔高越过；坡度过陡就把两侧一起抬起来
    for (let k = 0; k < 14; k++) {
      let bad = false;
      for (let i = 1; i < n; i++) { let c = 0; while (world.hit(...p[i], 4.5, rise) && p[i][1] < B0.y1 + 30 && c++ < 60) { p[i][1] += 1.5; bad = true; } }
      const run = (i, j) => Math.hypot(p[i][0] - p[j][0], p[i][2] - p[j][2]) * 1.2;
      for (let i = 1; i < n; i++) p[i][1] = Math.max(p[i][1], p[i - 1][1] - run(i, i - 1));
      for (let i = n - 1; i > 0; i--) p[i][1] = Math.max(p[i][1], p[i + 1][1] - run(i, i + 1));
      if (!bad) break;
    }
    return p;
  }

  function pack(p, to) {
    const n = p.length, pts = new Float32Array(n * 3), len = new Float32Array(n);
    p.forEach((v, i) => { pts.set(v, i * 3); if (i) len[i] = len[i - 1] + Math.hypot(v[0] - p[i - 1][0], v[1] - p[i - 1][1], v[2] - p[i - 1][2]); });
    return { to, pts, len, n, total: len[n - 1], deep: p.some((v) => Math.abs(v[2]) > 3) };
  }

  FB.layThreads = function (world) {
    const stops = [{ s: -34, y: 58, z: 0 }, ...world.glyphs, { s: world.L + 44, y: 62, z: 0 }], out = [];
    const at = (q) => [-q.s, q.y, q.z];
    // 经过一处时的走向：前后两处连线
    const dir = stops.map((q, i) => {
      if (q.z === 0) return [-0.9, 0, 0];
      const a = at(stops[i - 1]), b = at(stops[i + 1]), d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [(b[0] - a[0]) / d * 0.75, 0, (b[2] - a[2]) / d * 0.75];
    });
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1], b = stops[i];
      out.push(pack(a.z === 0 && b.z === 0 ? planeLine(world, a, b) : deepLine(world, at(a), at(b), dir[i - 1], dir[i]), i - 1 < world.glyphs.length ? i - 1 : -1));
    }
    return out;
  };

  // ---------- 风道 ----------
  // 牵丝走谷底，风道走山顶：都从一字通到另一字，在每个字上相会。scroll.winds 每条为 [起字, 止字, 拱起多高]，止字等于总字数则一直吹到卷尾
  FB.layWinds = function (world) {
    const G = world.glyphs, W = 8.5, top = (s) => world.heightAt(-s, 0, 0);
    return (world.scroll.winds || []).map(([i, j, lift = 22], k) => {
      const stops = G.slice(i, j + 1).map((q) => [q.s, q.y]); stops[0] = [stops[0][0] + 6, stops[0][1]]; if (j >= G.length) stops.push([world.L + 24, 64]);
      const line = []; let fixed = new Set([0]);
      for (let a = 1; a < stops.length; a++) {
        const [s0, y0] = stops[a - 1], [s1, y1] = stops[a], n = Math.max(3, Math.round((s1 - s0) / 5));
        for (let m = a === 1 ? 0 : 1; m <= n; m++) { const t = m / n; line.push([s0 + (s1 - s0) * t, lerp(y0, y1, smooth(0, 1, t)) + lift * Math.sin(t * Math.PI) ** 1.4]); }
        fixed.add(line.length - 1);
      }
      const floor = line.map(([s]) => { let m = 0; for (let d = -10; d <= 10; d += 5) m = Math.max(m, top(s + d)); return m > 0 ? m + W * 0.7 + 4 : FB.BAND.min + 8; }), roof = FB.BAND.max - 7, y = line.map(([, v], n) => clamp(Math.max(v, floor[n]), floor[n], roof));
      for (let it = 0; it < 40; it++) {
        for (let n = 1; n < y.length - 1; n++) if (!fixed.has(n)) y[n] = clamp(y[n - 1] * 0.25 + y[n] * 0.5 + y[n + 1] * 0.25, floor[n], roof);
        for (let n = 1; n < y.length; n++) y[n] = Math.max(y[n], y[n - 1] - (line[n][0] - line[n - 1][0]) * 0.66);
        for (let n = y.length - 2; n >= 0; n--) y[n] = Math.max(y[n], y[n + 1] - (line[n + 1][0] - line[n][0]) * 0.66);
      }
      return { ...pack(line.map(([s], n) => [-s, y[n], 0]), -1), i: k, w: W, from: i, to: j };
    });
  };

  // ---------- 渔火 ----------
  // 渔船泊在画卷平面的水上，低飞掠过才点得着。落在山脚里的，挪到最近的空水面
  FB.moorLamps = (world) => {
    const free = (s) => { for (let d = -28; d <= 12; d += 5) if (world.heightAt(-(s + d), 0, 0) > 1) return false; return true; }, out = [];
    for (const want of world.scroll.lamps || []) {
      let s = null; for (let d = 0; d <= 70 && s === null; d += 5) for (const v of [want + d, want - d]) if (free(v) && !out.some((q) => Math.abs(q.s - v) < 34)) { s = v; break; }
      if (s !== null) out.push({ i: out.length, s, x: -s, y: 7, z: 0 });
    }
    return out.sort((a, b) => a.s - b.s).map((q, i) => ({ ...q, i }));
  };

  // 第 k 缕丝上离某点最近的位置
  FB.threadNear = (t, x, y, z) => {
    let best = 1e9, bi = 0, bu = 0; const P = t.pts;
    for (let i = 0; i < t.n - 1; i++) {
      const o = i * 3, dx = P[o + 3] - P[o], dy = P[o + 4] - P[o + 1], dz = P[o + 5] - P[o + 2], l2 = dx * dx + dy * dy + dz * dz || 1e-6;
      const u = clamp(((x - P[o]) * dx + (y - P[o + 1]) * dy + (z - P[o + 2]) * dz) / l2, 0, 1);
      const d = (P[o] + dx * u - x) ** 2 + (P[o + 1] + dy * u - y) ** 2 + (P[o + 2] + dz * u - z) ** 2;
      if (d < best) { best = d; bi = i; bu = u; }
    }
    const o = bi * 3, dx = P[o + 3] - P[o], dy = P[o + 4] - P[o + 1], dz = P[o + 5] - P[o + 2], l = Math.hypot(dx, dy, dz) || 1;
    return { d: Math.sqrt(best), at: [P[o] + dx * bu, P[o + 1] + dy * bu, P[o + 2] + dz * bu], dir: [dx / l, dy / l, dz / l], len: t.len[bi] + l * bu };
  };

  // 轻舟的水道：贴着近山背后的山脚弯弯曲曲地过去，船便一会儿没入山后，一会儿露出来
  FB.layChannel = (blocked, from, to) => {
    const n = Math.ceil((to - from) / STEP) + 1, z = new Float32Array(n), foot = new Float32Array(n);
    for (let i = 0; i < n; i++) { let v = -14; while (v > -90 && blocked(-(from + i * STEP), 2, v, 9)) v -= 3; foot[i] = z[i] = v; }
    for (let k = 0; k < 60; k++) for (let i = 1; i < n - 1; i++) z[i] = Math.min(foot[i], z[i - 1] * 0.25 + z[i] * 0.5 + z[i + 1] * 0.25);
    return (s) => { const f = clamp((s - from) / STEP, 0, n - 1.001), i = Math.floor(f); return lerp(z[i], z[i + 1], f - i); };
  };

  // ---------- 佳景 ----------
  FB.placeSights = function (world) {
    const peaks = world.peaks, view = (p) => !p.south && !p.plane && !p.fore;
    // 坡面朝向观者的一点
    const face = (p, h, turn = 0) => {
      const t = world.templates[p.k], a = Math.atan2(p.cos, p.sin) + turn, r = world.lookup(t, a, h), [ox, oz] = t.offset(h);
      const lx = (Math.cos(a) * r + ox) * p.R, lz = (Math.sin(a) * r + oz) * p.R;
      return [p.x + lx * p.cos - lz * p.sin, h * p.H, p.z + lx * p.sin + lz * p.cos];
    };
    const E = FB.SCROLL_CAM, open = world.open;
    const onScreen = (y, z) => E.y + ((y - E.y) * E.z) / (E.z - z);
    const best = (list, score) => list.map((p) => [score(p), p]).sort((a, b) => b[0] - a[0])[0]?.[1];

    return world.scroll.sights.map((d, i) => {
      const q = { i, name: d.name, type: d.type, when: d.when || 'any', cell: d.cell, size: d.size || 24, s: d.s || 0, y: 0, z: 0, r: 0, moves: false, peak: null, def: d };
      if (d.type === 'boat' || d.type === 'leap') { q.s = -world.placed[d.name][0]; q.def = { ...d, s: q.s }; }
      if (d.type === 'mark') q.peak = peaks.find((p) => p.mark === d.mark);
      if (d.type === 'place') { const [x, z] = world.placed[d.name]; q.base = [x, -0.5, z]; q.s = -x; q.z = z; q.y = q.size * 0.36; q.r = q.size * 0.46; return q; }
      if (d.type === 'top') {
        q.peak = best(peaks.filter((p) => view(p) && p.z < d.z[0] && p.z > d.z[1] && Math.abs(p.x + d.s) < 150), (p) => {
          const y = p.H * 0.94 + q.size * 0.45, sy = onScreen(y, p.z);
          return open(p.x, y, p.z, p) * 30 - Math.abs(p.x + d.s) * 0.25 - Math.max(0, sy - 92) * 6 + p.H * 0.1;
        });
      }
      if (q.peak) {
        const p = q.peak, [ax, az] = d.type === 'mark' ? (() => { const f = face(p, 0.9); return [f[0], f[2] - 6]; })() : (() => { const v = world.axis(p, 0.96); return [v[0], v[1] + 2]; })();
        q.base = [ax, p.H * (d.type === 'mark' ? 0.9 : 0.94), az]; q.s = -ax; q.y = q.base[1] + q.size * 0.42; q.z = az; q.r = q.size * 0.44;
      } else if (d.type === 'shore') {                           // 人家落在缓坡脚下，前面不能有山挡着
        let top = -1e9;
        for (const p of peaks) if (view(p) && p.z > -190 && Math.abs(p.x + d.s) < 150) for (const turn of [-0.9, -0.45, 0, 0.45, 0.9]) {
          const f = face(p, 0.1, turn), v = open(f[0], f[1] + q.size * 0.3, f[2] + 3, p) * 40 - Math.abs(f[0] + d.s) * 0.3 - Math.abs(f[2] - d.z) * 0.4 - p.H * 0.1;
          if (v > top) { top = v; q.peak = p; q.base = [f[0], f[1] - 0.8, f[2] + 3]; }
        }
        q.s = -q.base[0]; q.y = q.base[1] + q.size * 0.3; q.z = q.base[2]; q.r = q.size * 0.44;
      }
      else if (d.type === 'boat') { q.moves = true; q.y = q.size * 0.36; q.z = d.z; q.r = q.size * 0.5; }
      else if (d.type === 'leap') { q.moves = true; q.z = d.z; q.y = d.y; q.r = q.size * 0.7; }
      else if (d.type === 'geese') { q.moves = true; q.y = d.y; q.z = d.z; q.r = 17; }
      else if (d.type === 'race') { const r = world.scroll.race; q.s = r.from + r.lead; q.y = r.size * 0.36; q.z = 0; q.size = r.size; q.r = r.size * 0.52; q.moves = false; }
      else if (d.type === 'moon') { q.y = 0; q.r = 11; }
      else if (d.type === 'fall') {
        const list = peaks.filter((p) => p.fall >= 0);
        const p = (q.peak = best(list, (v) => -Math.abs(v.x + d.s)));
        const [x, y, z] = face(p, 0.46); q.base = [x, y, z]; q.s = -x; q.y = y; q.z = z; q.r = 13;
      } else if (d.type === 'cliff') {
        const p = (q.peak = best(peaks.filter((p) => view(p) && p.z > -140 && p.H > 60 && p.fall < 0 && Math.abs(p.x + d.s) < 130), (v) => { const f = face(v, 0.55, 0.9); return open(f[0], f[1], f[2] + 2, v) * 30 - Math.abs(v.x + d.s) * 0.2 - Math.max(0, onScreen(f[1], f[2]) - 86) * 4; }));
        const [x, y, z] = face(p, Math.min(0.62, 74 / p.H), 0.9); q.base = [x + 1.5, y, z + 3]; q.s = -q.base[0]; q.y = y; q.z = z + 3; q.r = q.size * 0.6;
      }
      return q;
    });
  };

  // 某一刻佳景在哪里；此刻看不见则为 null
  FB.sightAt = (world, q, time, race) => {
    const d = q.def;
    if (d.type === 'boat') { const t = time * d.v; return [-(d.s + (Math.abs(((t / d.range) % 2) - 1) - 0.5) * d.range * 0.5), q.y, q.z]; }
    if (d.type === 'geese') return [-(d.s + (((time * 5 + 150) % 420) - 210) * 0.55), d.y + Math.sin(time * 0.5) * 1.5, d.z];
    if (d.type === 'leap') { const t = (time % d.every) / 1.7; return t < 1 ? [-(d.s + (t - 0.5) * 16), d.y * 4 * t * (1 - t) + 1, d.z] : null; }
    if (d.type === 'race') { const s = race ? race.s : q.s; return [-s, q.y, world.channel(s)]; }
    return [-q.s, q.y, q.z];
  };
})(globalThis);

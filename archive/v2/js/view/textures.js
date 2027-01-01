// 程序生成的纹理：噪声、宣纸、字与朱圈。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, rng } = FB.math;

  // 可平铺的 value noise：晶格按周期取模
  function lattice(seed) {
    const R = rng(seed), t = new Float32Array(256 * 256);
    for (let i = 0; i < t.length; i++) t[i] = R();
    return (x, y, px, py) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      let u = x - xi, v = y - yi;
      u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const x0 = xi % px, x1 = (xi + 1) % px, y0 = (yi % py) * 256, y1 = ((yi + 1) % py) * 256;
      const a = t[y0 + x0], b = t[y0 + x1], c = t[y1 + x0], d = t[y1 + x1];
      return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
    };
  }

  // R 云团 fbm | G 沿 v 方向拉长的笔丝 | B 细颗粒 | A 苔点（到最近点的距离）
  function noise(size = 512) {
    const n = lattice(11), px = new Float32Array(size * size * 4);
    const pts = [], R = rng(5), cells = 20;
    for (let i = 0; i < cells * cells; i++) pts.push([R(), R(), 0.55 + R() * 0.6]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, o = (y * size + x) * 4;
      let a = 0, amp = 0.5;
      for (let q = 0, f = 4; q < 5; q++, f *= 2, amp *= 0.5) a += n(u * f, v * f, f, f) * amp;
      px[o] = a;
      px[o + 1] = n(u * 40, v * 3, 40, 3) * 0.5 + n(u * 88 + 3, v * 7, 88, 7) * 0.32 + n(u * 170 + 9, v * 16, 170, 16) * 0.18;
      px[o + 2] = n(u * 64, v * 64, 64, 64) * 0.5 + n(u * 150, v * 150, 150, 150) * 0.5;
      const cx = u * cells, cy = v * cells, ix = Math.floor(cx), iy = Math.floor(cy);
      let best = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const p = pts[((iy + j + cells) % cells) * cells + ((ix + i + cells) % cells)];
        best = Math.min(best, Math.hypot(ix + i + p[0] - cx, iy + j + p[1] - cy) / p[2]);
      }
      px[o + 3] = 1 - Math.min(1, best);
    }
    // 各通道拉伸到 0..1
    const out = new Uint8Array(px.length);
    for (let c = 0; c < 4; c++) {
      let lo = 9, hi = -9;
      for (let i = c; i < px.length; i += 4) { lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); }
      for (let i = c; i < px.length; i += 4) out[i] = clamp(((px[i] - lo) / (hi - lo)) * 255, 0, 255);
    }
    return { size, data: out };
  }

  // 宣纸：细绒、帘纹、零星长纤维。均值约 0.5
  function paper(size = 512) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const x = cv.getContext('2d', { willReadFrequently: true }), R = rng(77), n = lattice(23);
    const img = x.createImageData(size, size);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size;
      const felt = n(u * 128, v * 128, 128, 128) * 0.35 + n(u * 220, v * 220, 220, 220) * 0.35 + n(u * 20, v * 20, 20, 20) * 0.3;
      const laid = Math.sin(v * Math.PI * 2 * 64) * 0.035;                 // 帘纹
      const t = 128 + (felt - 0.5 + laid) * 130, o = (j * size + i) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = t; img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    x.lineCap = 'round';
    for (let i = 0; i < 1500; i++) {
      const cx = R() * size, cy = R() * size, a = R() * 6.28, len = 6 + R() * 26, bend = (R() - 0.5) * 1.6;
      x.strokeStyle = R() < 0.6 ? `rgba(255,255,255,${0.05 + R() * 0.16})` : `rgba(0,0,0,${0.03 + R() * 0.1})`;
      x.lineWidth = 0.5 + R() * 0.7;
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
        if (cx + ox < -40 || cx + ox > size + 40 || cy + oy < -40 || cy + oy > size + 40) continue;
        x.beginPath(); x.moveTo(cx + ox, cy + oy);
        x.quadraticCurveTo(cx + ox + Math.cos(a) * len * 0.5, cy + oy + Math.sin(a) * len * 0.5, cx + ox + Math.cos(a + bend) * len, cy + oy + Math.sin(a + bend) * len);
        x.stroke();
      }
    }
    return cv;
  }

  // 字圈图集 8×4 格，每格 256：前 28 格为字，后 4 格为圈
  function glyphAtlas(world) {
    const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024;
    const x = cv.getContext('2d');
    world.glyphs.forEach((q, i) => FB.brush.glyph(x, q.ch, (i % 8) * 256 + 24, Math.floor(i / 8) * 256 + 24, 208, { dry: 0.42, color: '#000', bold: 1.12 }));
    const at = (i) => [(i % 8) * 256 + 128, Math.floor(i / 8) * 256 + 128];
    FB.brush.ring(x, ...at(28), 104, 19, { dry: 0.5, color: '#000', seed: 4, hairs: 26 });
    FB.brush.ring(x, ...at(29), 104, 16, { dry: 0.75, color: '#000', seed: 9, hairs: 22 });
    // 待显形：一圈疏点
    const [px, py] = at(30);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2, r = 104 + Math.sin(i * 7.7) * 2;
      x.beginPath(); x.ellipse(px + Math.cos(a) * r, py + Math.sin(a) * r, 8.5, 4.4, a + 1.57, 0, 7); x.fill();
    }
    // 新月小记
    const [mx, my] = at(31);
    x.beginPath(); x.arc(mx, my, 62, 0.6, 5.2); x.arc(mx + 34, my - 14, 54, 4.6, 1.1, true); x.fill();
    return cv;
  }

  // 佳景题签 8×2 格，每格 128×256：一方朱印，字自上而下
  function labels(sights) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
    const x = cv.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    sights.slice(0, 16).forEach((q, i) => {
      const cx = (i % 8) * 128 + 64, cy = Math.floor(i / 8) * 256 + 128, n = q.name.length, fs = n > 3 ? 50 : 60, h = n * fs * 1.04 + 26, w = fs + 28;
      x.fillStyle = '#b5372a'; x.strokeStyle = '#b5372a'; x.lineWidth = 5; x.beginPath(); x.roundRect(cx - w / 2, cy - h / 2, w, h, 7); x.fill(); x.stroke();
      x.strokeStyle = 'rgba(255,246,234,.75)'; x.lineWidth = 2; x.strokeRect(cx - w / 2 + 5, cy - h / 2 + 5, w - 10, h - 10);
      x.fillStyle = '#fff6ea'; x.font = `700 ${fs}px FeibaiSong, "Noto Serif SC", serif`;
      [...q.name].forEach((ch, k) => x.fillText(ch, cx, cy - h / 2 + 13 + fs * 1.04 * (k + 0.5) + 2));
    });
    return cv;
  }

  FB.textures = { noise, paper, glyphAtlas, labels };
})(globalThis);

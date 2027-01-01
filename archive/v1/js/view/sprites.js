// 点景：松、杂树、楼阁、塔、舟、茅舍。画进 4×4 图集，黑为墨、白为留白，底边落在 y=250。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { rng } = FB.math;
  const CELL = 256;

  FB.CELLS = { pine: 0, pine2: 1, tree: 2, bare: 3, grove: 4, grove2: 5, hall: 6, pagoda: 7, boat: 8, sail: 9, huts: 10, reeds: 11, cliffPine: 12, goose: 13 };

  FB.spriteAtlas = function () {
    const cv = document.createElement('canvas'); cv.width = cv.height = CELL * 4;
    const x = cv.getContext('2d'), R = rng(314), B = FB.brush;
    const rnd = (a, b) => a + (b - a) * R();
    const cell = (id, draw) => {
      x.save();
      x.beginPath(); x.rect((id % 4) * CELL, Math.floor(id / 4) * CELL, CELL, CELL); x.clip();
      x.translate((id % 4) * CELL, Math.floor(id / 4) * CELL);
      x.fillStyle = x.strokeStyle = '#000'; x.lineCap = x.lineJoin = 'round';
      draw(); x.restore();
    };
    const taper = [[0, 1], [0.6, 0.72], [1, 0.25]];
    const dab = (cx, cy, rx, ry, a, al) => { x.globalAlpha = al; x.beginPath(); x.ellipse(cx, cy, rx, ry, a, 0, 7); x.fill(); x.globalAlpha = 1; };

    // 松针成片：扁平的一层，上缘参差，下缘平
    const pad = (cx, cy, w, h) => {
      for (let i = 0; i < w * 1.5; i++) {
        const t = rnd(-1, 1), px = cx + t * w, lift = (1 - t * t) * h * rnd(0.2, 1);
        x.lineWidth = rnd(1.6, 3.4); x.globalAlpha = rnd(0.6, 1);
        x.beginPath(); x.moveTo(px, cy + rnd(-2, 3)); x.lineTo(px + t * 9 + rnd(-3, 3), cy - lift - 2); x.stroke();
      }
      x.globalAlpha = 1;
    };
    const pine = (lean) => () => {
      const tx = (y) => 128 + lean * ((250 - y) / 200) ** 1.6 * 46 + Math.sin(y * 0.035) * 6;
      B.line(x, [250, 200, 150, 100, 52].map((y) => [tx(y), y]), 15, { profile: taper, dry: 0.3, color: '#000', seed: 3 + lean });
      const tiers = [[196, 42, 1], [168, 52, -1], [138, 56, 1], [110, 46, -1], [84, 40, 1], [58, 32, 0]];
      for (const [y, w, side] of tiers) {
        const cx = tx(y) + side * w * 0.62;
        x.lineWidth = 4; x.beginPath(); x.moveTo(tx(y + 14), y + 14); x.quadraticCurveTo(tx(y) + side * w * 0.3, y + 4, cx + side * w * 0.3, y); x.stroke();
        pad(cx, y, w, 20);
        if (side) pad(tx(y) - side * w * 0.42, y - 9, w * 0.5, 14);
      }
    };
    cell(0, pine(-0.35)); cell(1, pine(1));

    cell(2, () => {                                              // 点叶树
      B.line(x, [[130, 250], [126, 200], [132, 160], [128, 120]], 13, { profile: taper, dry: 0.3, color: '#000', seed: 8 });
      for (const [a, b] of [[[128, 190], [92, 140]], [[130, 176], [168, 130]], [[130, 160], [110, 96]]]) B.line(x, [a, [(a[0] + b[0]) / 2 + 5, (a[1] + b[1]) / 2], b], 6, { profile: taper, color: '#000' });
      for (let i = 0; i < 210; i++) {
        const a = R() * 6.28, r = Math.sqrt(R());
        const lobe = [[92, 132, 40], [166, 124, 42], [126, 84, 48], [128, 128, 40]][Math.floor(R() * 4)];
        dab(lobe[0] + Math.cos(a) * r * lobe[2], lobe[1] + Math.sin(a) * r * lobe[2] * 0.8, rnd(5, 9), rnd(3, 5.5), rnd(-0.6, 0.6), rnd(0.45, 1));
      }
    });

    cell(3, () => {                                              // 寒林
      const grow = (px, py, a, len, w, d) => {
        const qx = px + Math.cos(a) * len, qy = py + Math.sin(a) * len;
        x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo((px + qx) / 2 + rnd(-6, 6), (py + qy) / 2 + rnd(-4, 4), qx, qy); x.stroke();
        if (d) for (let i = 0; i < (d > 3 ? 2 : 3); i++) grow(qx, qy, a + rnd(-0.75, 0.75), len * rnd(0.58, 0.8), w * 0.62, d - 1);
      };
      grow(128, 250, -1.55, 62, 11, 5);
    });

    const grove = (n, tall) => () => {                           // 远树丛
      for (let i = 0; i < n; i++) {
        const cx = 30 + (196 * (i + 0.5)) / n + rnd(-8, 8), h = tall * rnd(0.6, 1.1);
        x.lineWidth = rnd(3, 5); x.beginPath(); x.moveTo(cx, 250); x.lineTo(cx + rnd(-4, 4), 250 - h); x.stroke();
        for (let k = 0; k < 26; k++) dab(cx + rnd(-17, 17), 250 - h * rnd(0.42, 1.2), rnd(5, 10), rnd(3, 5), rnd(-0.4, 0.4), rnd(0.5, 1));
      }
    };
    cell(4, grove(6, 84)); cell(5, grove(9, 54));

    // 翘角屋顶
    const roof = (cx, y, w, h, ridge = 0.34) => {
      const e = w / 2, r = (w * ridge) / 2;
      const path = () => {
        x.beginPath(); x.moveTo(cx - e - 5, y - 9);
        x.quadraticCurveTo(cx - e * 0.82, y - 1, cx - r - 2, y - h); x.lineTo(cx + r + 2, y - h);
        x.quadraticCurveTo(cx + e * 0.82, y - 1, cx + e + 5, y - 9); x.quadraticCurveTo(cx + e * 0.8, y + 5, cx, y + 4); x.quadraticCurveTo(cx - e * 0.8, y + 5, cx - e - 5, y - 9); x.closePath();
      };
      x.fillStyle = '#1a1a1a'; path(); x.fill();
      x.save(); path(); x.clip(); x.strokeStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 1.2;
      for (let i = -8; i <= 8; i++) { x.beginPath(); x.moveTo(cx + (i * r) / 6, y - h); x.lineTo(cx + (i * e) / 7, y + 6); x.stroke(); }
      x.restore(); x.fillStyle = x.strokeStyle = '#000';
      x.lineWidth = 3.4; x.beginPath(); x.moveTo(cx - r - 5, y - h - 2); x.lineTo(cx + r + 5, y - h - 2); x.stroke();
    };
    const storey = (cx, y, w, h, bays) => {
      x.fillStyle = '#fff'; x.fillRect(cx - w / 2, y - h, w, h); x.fillStyle = '#000';
      x.lineWidth = 2.6; for (let i = 0; i <= bays; i++) { const px = cx - w / 2 + (w * i) / bays; x.beginPath(); x.moveTo(px, y); x.lineTo(px, y - h); x.stroke(); }
      x.lineWidth = 2; x.beginPath(); x.moveTo(cx - w / 2, y - 4); x.lineTo(cx + w / 2, y - 4); x.moveTo(cx - w / 2, y - 11); x.lineTo(cx + w / 2, y - 11); x.stroke();
    };
    cell(6, () => {                                              // 白帝城楼
      x.fillStyle = '#fff'; x.fillRect(26, 228, 204, 24); x.fillStyle = '#000';
      x.lineWidth = 2.6; x.strokeRect(27, 229, 202, 26);
      x.lineWidth = 1.3; for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(30 + i * 24, 236 + (i % 2) * 7); x.lineTo(50 + i * 24, 236 + (i % 2) * 7); x.stroke(); }
      storey(58, 228, 44, 28, 3); roof(58, 200, 70, 24); storey(200, 228, 40, 26, 3); roof(200, 202, 64, 22);
      storey(128, 228, 76, 40, 5); roof(128, 188, 118, 28); storey(128, 160, 54, 30, 4); roof(128, 130, 86, 38, 0.24);
      x.lineWidth = 3; x.beginPath(); x.moveTo(128, 92); x.lineTo(128, 74); x.stroke(); dab(128, 74, 4, 5, 0, 1);
    });
    cell(7, () => {                                              // 塔
      let y = 250;
      for (let i = 0; i < 7; i++) { const w = 58 - i * 5.4, h = 20 - i * 0.7; storey(128, y, w * 0.72, h, 3); roof(128, y - h, w, 9, 0.6); y -= h + 9; }
      x.lineWidth = 3.4; x.beginPath(); x.moveTo(128, y); x.lineTo(128, y - 30); x.stroke(); dab(128, y - 14, 5, 3, 0, 1); dab(128, y - 24, 3.4, 2.6, 0, 1);
    });

    const hull = (cx, y, w, d) => {
      const p = () => { x.beginPath(); x.moveTo(cx - w / 2, y - d * 1.1); x.quadraticCurveTo(cx - w * 0.3, y + d * 0.9, cx, y + d * 0.85); x.quadraticCurveTo(cx + w * 0.32, y + d * 0.9, cx + w / 2, y - d * 1.4); x.quadraticCurveTo(cx + w * 0.2, y, cx, y); x.quadraticCurveTo(cx - w * 0.22, y, cx - w / 2, y - d * 1.1); };
      x.fillStyle = '#111'; p(); x.fill(); x.fillStyle = '#000';
    };
    cell(8, () => {                                              // 乌篷与蓑笠翁
      x.fillStyle = '#fff'; x.beginPath(); x.moveTo(96, 224); x.quadraticCurveTo(100, 186, 136, 184); x.quadraticCurveTo(170, 186, 174, 224); x.closePath(); x.fill();
      x.lineWidth = 3.6; x.strokeStyle = '#000'; x.stroke(); x.fillStyle = '#000';
      x.lineWidth = 1.6; for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(96 + i * 15.6, 224); x.quadraticCurveTo(100 + i * 14, 196, 112 + i * 9.6, 186); x.stroke(); }
      hull(128, 224, 214, 17);
      x.beginPath(); x.moveTo(50, 222); x.quadraticCurveTo(48, 190, 60, 184); x.quadraticCurveTo(74, 190, 74, 222); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(40, 186); x.lineTo(61, 170); x.lineTo(82, 186); x.quadraticCurveTo(61, 192, 40, 186); x.fill();
      B.line(x, [[70, 200], [40, 172], [8, 150]], 4, { profile: taper, color: '#000' });
      x.lineWidth = 1; x.beginPath(); x.moveTo(8, 150); x.lineTo(6, 236); x.stroke();
    });
    cell(9, () => {                                              // 帆
      x.lineWidth = 4; x.beginPath(); x.moveTo(134, 226); x.lineTo(130, 66); x.stroke();
      x.fillStyle = '#fff'; x.beginPath(); x.moveTo(126, 76); x.quadraticCurveTo(78, 92, 74, 198); x.lineTo(130, 206); x.closePath(); x.fill(); x.lineWidth = 3; x.stroke();
      x.lineWidth = 1.8; for (let i = 1; i < 7; i++) { const t = i / 7; x.beginPath(); x.moveTo(126 - 50 * Math.sqrt(t), 78 + 118 * t); x.lineTo(128, 78 + 128 * t); x.stroke(); }
      x.fillStyle = '#000'; hull(128, 226, 168, 15);
    });
    cell(10, () => {                                             // 茅舍
      for (const [cx, w, y] of [[74, 74, 250], [150, 92, 250], [212, 56, 250]]) { storey(cx, y, w * 0.72, 30, 3); roof(cx, y - 30, w, 26, 0.5); }
    });
    cell(11, () => {                                             // 芦苇
      for (let i = 0; i < 34; i++) { const px = rnd(20, 236), h = rnd(60, 150), b = rnd(-16, 34); B.line(x, [[px, 250], [px + b * 0.3, 250 - h * 0.6], [px + b, 250 - h]], rnd(2.5, 5), { profile: taper, color: '#000', seed: i }); if (R() < 0.4) dab(px + b, 250 - h, 3, 9, 0.4, 0.8); }
    });
    cell(12, () => {                                             // 崖壁倒挂松
      B.line(x, [[24, 236], [80, 206], [140, 204], [206, 176], [232, 186]], 14, { profile: taper, dry: 0.3, color: '#000', seed: 4 });
      for (const [cx, cy, w] of [[92, 188, 34], [142, 182, 40], [196, 160, 40], [226, 176, 24], [120, 214, 26]]) pad(cx, cy, w, 18);
    });
    cell(13, () => {                                             // 飞雁
      B.line(x, [[28, 150], [80, 112], [128, 140]], 13, { profile: [[0, 0.1], [0.5, 1], [1, 0.8]], color: '#000' });
      B.line(x, [[128, 140], [176, 108], [230, 142]], 13, { profile: [[0, 0.8], [0.5, 1], [1, 0.1]], color: '#000' });
      dab(130, 144, 17, 6, 0.1, 1);
    });
    return cv;
  };
})(globalThis);

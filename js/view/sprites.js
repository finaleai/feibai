// 点景：松、杂树、楼阁、塔、舟、茅舍、人与鸟兽。画进 8×8 图集，黑为墨、白为留白，底边落在 y=250。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { rng, lerp } = FB.math;
  const CELL = 256, clampIn = (v) => Math.max(14, Math.min(242, v));

  FB.CELLS = { pine: 0, pine2: 1, tree: 2, bare: 3, grove: 4, grove2: 5, hall: 6, pagoda: 7, boat: 8, sail: 9, huts: 10, reeds: 11, cliffPine: 12, goose: 13,
    goddess: 14, pavilion: 15, carp: 16, gibbon: 17, fisher: 18, plum: 19, bridge: 20, rider: 21, crow: 22, temple: 23, lampboat: 24, maple: 25, heron: 26, wall: 27, wheel: 28, bell: 29 };

  FB.spriteAtlas = function () {
    const cv = document.createElement('canvas'); cv.width = cv.height = CELL * 8;
    const x = cv.getContext('2d'), R = rng(314), B = FB.brush;
    const rnd = (a, b) => a + (b - a) * R();
    const cell = (id, draw) => {
      x.save();
      x.beginPath(); x.rect((id % 8) * CELL, Math.floor(id / 8) * CELL, CELL, CELL); x.clip();
      x.translate((id % 8) * CELL, Math.floor(id / 8) * CELL);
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

    // 闭合形：先留白再勾墨
    const shape = (pts, w = 3, fill = '#fff') => { x.beginPath(); x.moveTo(...pts[0]); for (const q of pts.slice(1)) q.length === 2 ? x.lineTo(...q) : x.quadraticCurveTo(...q); x.closePath(); x.fillStyle = fill; x.fill(); x.fillStyle = '#000'; if (w) { x.lineWidth = w; x.stroke(); } };
    const curve = (pts, w) => { x.lineWidth = w; x.beginPath(); x.moveTo(...pts[0]); for (const q of pts.slice(1)) q.length === 2 ? x.lineTo(...q) : x.quadraticCurveTo(...q); x.stroke(); };
    // 蓑笠人，坐姿，面向左
    const strawman = (cx, cy, k) => {
      x.save(); x.translate(cx, cy); x.scale(k, k);
      shape([[-22, 0], [-26, -28, -10, -42], [4, -48, 16, -38], [30, -22, 28, 0]], 2.6, '#333');
      for (let i = 0; i < 26; i++) { const a = rnd(-20, 24), b = rnd(-38, -6); curve([[a, b], [a + rnd(-5, 5), b + rnd(7, 15)]], 1.8); }
      x.strokeStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 11; i++) { const a = rnd(-18, 22), b = rnd(-34, -10); curve([[a, b], [a + rnd(-4, 4), b + rnd(6, 11)]], 1.3); } x.strokeStyle = '#000';
      dab(-3, -47, 7, 8, 0, 1); shape([[-30, -48], [-4, -72], [22, -48], [-4, -41, -30, -48]], 2.6, '#fff'); for (let i = -3; i <= 3; i++) curve([[-4, -70], [-4 + i * 7, -47]], 1.2);
      x.restore();
    };
    cell(14, () => {                                             // 神女峰：石如人立，衣带临风
      shape([[70, 252], [84, 196], [78, 158], [96, 118], [104, 92], [112, 74, 120, 72], [128, 70, 134, 80], [142, 104], [156, 132], [150, 168], [172, 206], [186, 252]], 5);
      B.line(x, [[104, 94], [92, 134], [98, 178], [84, 250]], 7, { profile: taper, dry: 0.45, color: '#000', seed: 5 }); B.line(x, [[134, 84], [148, 128], [142, 176], [166, 250]], 8, { profile: taper, dry: 0.45, color: '#000', seed: 6 });
      for (const [a, b, c2] of [[[118, 96], [110, 150], [118, 250]], [[126, 100], [132, 160], [140, 250]], [[108, 130], [104, 190], [98, 250]]]) B.line(x, [a, b, c2], 4, { profile: taper, dry: 0.6, color: '#000' });
      B.line(x, [[142, 110], [176, 112], [206, 96], [232, 104]], 6, { profile: taper, dry: 0.5, color: '#000', seed: 2 }); B.line(x, [[146, 126], [178, 136], [212, 126]], 5, { profile: taper, dry: 0.5, color: '#000', seed: 3 });
      dab(120, 60, 10, 13, 0.1, 1); dab(127, 44, 8, 7, 0, 1); dab(120, 63, 5, 7, 0.1, 1); x.fillStyle = '#fff'; dab(115, 62, 5.5, 8, 0.1, 1); x.fillStyle = '#000';
    });
    cell(15, () => {                                             // 山亭
      x.fillStyle = '#fff'; x.fillRect(48, 232, 160, 20); x.fillStyle = '#000'; x.lineWidth = 4; x.strokeRect(49, 233, 158, 24);
      for (const px of [68, 104, 152, 188]) { x.lineWidth = 7; x.beginPath(); x.moveTo(px, 232); x.lineTo(px, 150); x.stroke(); }
      curve([[64, 206], [104, 206]], 4); curve([[152, 206], [192, 206]], 4); curve([[64, 160], [192, 160]], 4);
      strawman(130, 232, 0.62);
      shape([[24, 144], [70, 150, 104, 96], [118, 70, 128, 52], [138, 70, 152, 96], [186, 150, 232, 144], [186, 166, 128, 164], [70, 166, 24, 144]], 4, '#1c1c1c');
      x.strokeStyle = 'rgba(255,255,255,.45)'; for (let i = -4; i <= 4; i++) curve([[128 + i * 2, 66], [128 + i * 9, 110, 128 + i * 21, 158]], 1.8); x.strokeStyle = '#000';
      dab(128, 46, 7, 7, 0, 1); dab(128, 34, 4, 8, 0, 1);
    });
    cell(16, () => {                                             // 跃鲤：头朝左，身子弓起
      shape([[30, 150], [58, 96, 118, 98], [170, 102, 206, 146], [176, 152, 150, 166], [84, 190, 30, 150]], 5);
      x.save(); x.beginPath(); x.moveTo(30, 150); x.quadraticCurveTo(58, 96, 118, 98); x.quadraticCurveTo(170, 102, 206, 146); x.quadraticCurveTo(176, 152, 150, 166); x.quadraticCurveTo(84, 190, 30, 150); x.clip();
      for (let r = 0; r < 6; r++) for (let i = 0; i < 9; i++) { x.lineWidth = 2.6; x.beginPath(); x.arc(76 + i * 15 + (r % 2) * 7, 100 + r * 13, 9, -0.9, 1.5); x.stroke(); }
      x.globalAlpha = 0.55; B.line(x, [[40, 132], [100, 104], [160, 112], [206, 146]], 30, { dry: 0.3, color: '#000', seed: 8 }); x.globalAlpha = 1; x.restore();
      shape([[200, 142], [226, 104, 246, 92], [236, 128], [248, 176, 238, 192], [214, 172, 196, 154]], 4, '#2a2a2a'); shape([[108, 98], [128, 66, 160, 74], [152, 88, 158, 104]], 4, '#2a2a2a'); shape([[92, 176], [96, 202, 120, 206], [122, 190, 116, 176]], 4, '#2a2a2a');
      dab(54, 142, 5.5, 5.5, 0, 1); curve([[76, 116], [88, 142, 78, 168]], 4); curve([[32, 154], [20, 162, 14, 176]], 2.6); curve([[36, 158], [32, 172, 24, 182]], 2.4);
    });
    cell(17, () => {                                             // 啼猿：单臂悬在枝上，仿牧谿
      B.line(x, [[6, 40], [80, 30], [150, 44], [250, 26]], 15, { profile: [[0, 1], [1, 0.4]], dry: 0.35, color: '#000', seed: 12 }); B.line(x, [[150, 44], [190, 66], [230, 70]], 7, { profile: taper, color: '#000' });
      B.line(x, [[118, 40], [112, 84], [128, 128]], 14, { color: '#000', dry: 0.15 }); B.line(x, [[146, 142], [184, 118], [206, 80], [204, 62]], 12, { color: '#000', dry: 0.15 });
      dab(134, 168, 31, 42, 0.05, 1);
      for (let i = 0; i < 190; i++) { const a = R() * 6.28, r = Math.sqrt(R()), cx = 134 + Math.cos(a) * r * 34, cy = 168 + Math.sin(a) * r * 44; x.lineWidth = rnd(2.5, 4.5); x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + (cx - 134) * 0.24 + rnd(-3, 3), cy + 6 + rnd(-3, 6)); x.stroke(); }
      dab(126, 118, 25, 23, 0, 1); x.fillStyle = '#fff'; dab(120, 121, 14, 13, 0, 1); x.fillStyle = '#000'; dab(114, 119, 2.8, 3.4, 0, 1); dab(125, 119, 2.8, 3.4, 0, 1); dab(119, 127, 3.4, 2, 0, 1);
      B.line(x, [[118, 200], [100, 228], [112, 248]], 13, { color: '#000', dry: 0.15 }); B.line(x, [[150, 200], [170, 222], [160, 246]], 13, { color: '#000', dry: 0.15 });
    });
    cell(18, () => {                                             // 寒江独钓
      hull(134, 226, 196, 13); shape([[150, 214], [152, 190, 186, 188], [212, 190, 214, 214]], 3); for (let i = 1; i < 5; i++) curve([[150 + i * 12.8, 214], [154 + i * 11, 198, 162 + i * 8, 190]], 1.6);
      strawman(96, 220, 1.05);
      B.line(x, [[84, 192], [46, 160], [8, 138]], 4, { profile: taper, color: '#000' }); curve([[8, 138], [6, 244]], 1.3);
    });
    cell(19, () => {                                             // 寒梅：老干横斜，新枝直上，花疏疏缀在枝头
      B.line(x, [[102, 254], [96, 216], [120, 182], [110, 148], [134, 118]], 22, { profile: [[0, 1], [0.6, 0.72], [1, 0.42]], dry: 0.4, color: '#000', seed: 21 });
      const buds = [], near = (a, b, d) => buds.some(([p, q]) => Math.hypot(a - p, b - q) < d), bud = (a, b) => { if (a > 10 && a < 246 && b > 12 && b < 236 && !near(a, b, 10)) buds.push([a, b]); };
      [[[120, 182], [170, 170], [204, 142], [242, 138]], [[110, 148], [70, 130], [44, 98], [12, 94]], [[134, 118], [152, 86], [190, 68], [224, 40]], [[134, 118], [110, 88], [104, 54], [76, 28]], [[98, 208], [62, 198], [32, 174]]].forEach((p, k) => {
        B.line(x, p, 10 - k, { profile: taper, dry: 0.3, color: '#000', seed: 51 + k });
        for (let i = 1; i < p.length; i++) for (let m = 0; m < 3; m++) {
          const t = R(), a = lerp(p[i - 1][0], p[i][0], t), b = lerp(p[i - 1][1], p[i][1], t), lean = rnd(-0.5, 0.5), len = rnd(18, 46), a1 = a + Math.sin(lean) * len, b1 = b - Math.cos(lean) * len;
          curve([[a, b], [(a + a1) / 2 + rnd(-3, 3), (b + b1) / 2, a1, b1]], 2.4); for (let u = 0.3; u <= 1; u += 0.24) bud(lerp(a, a1, u) + rnd(-4, 4), lerp(b, b1, u) + rnd(-3, 3)); if (m) bud(a + rnd(-4, 4), b + rnd(-5, 5));
        }
      });
      for (const [a, b] of buds) { const r = rnd(2.7, 3.7); for (let q = 0; q < 5; q++) { x.beginPath(); x.arc(a + Math.cos(q * 1.257 + a) * r, b + Math.sin(q * 1.257 + a) * r, r * 0.98, 0, 7); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 0.8; x.stroke(); } x.fillStyle = '#000'; dab(a, b, 1.1, 1.1, 0, 1); }
    });
    cell(20, () => {                                             // 石拱桥
      shape([[4, 250], [30, 236], [92, 172, 128, 170], [164, 172, 226, 236], [252, 250], [196, 252], [188, 196, 128, 194], [68, 196, 60, 252], [4, 252]], 4);
      for (let i = 0; i <= 12; i++) { const t = i / 12, a = Math.PI * (1 - t); curve([[128 + Math.cos(a) * 66, 252 - Math.sin(a) * 57], [128 + Math.cos(a) * 79, 252 - Math.sin(a) * 71]], 2); }
      const deck = (t) => { const px = 26 + 204 * t, k = 1 - (2 * t - 1) ** 2; return [px, 236 - k * 66]; };
      for (let i = 0; i <= 10; i++) { const [a, b] = deck(i / 10); curve([[a, b], [a, b - 15]], 3.4); } curve([[26, 222], [92, 158, 128, 156], [164, 158, 230, 222]], 3.4);
      for (let i = 0; i < 22; i++) { const a = rnd(40, 216), b = rnd(214, 246); if (Math.hypot(a - 128, b - 252) > 74) curve([[a, b], [a + 10, b]], 1.4); }
      strawman(112, 172, 0.42);
    });
    cell(21, () => {                                             // 风雪骑驴
      B.line(x, [[92, 176], [128, 184], [172, 176]], 40, { color: '#000', dry: 0.25, seed: 31 });
      B.line(x, [[94, 174], [70, 150], [48, 148]], 20, { color: '#000', dry: 0.2 }); dab(42, 154, 17, 9, 0.35, 1); B.line(x, [[62, 146], [66, 122]], 7, { color: '#000' }); B.line(x, [[70, 148], [80, 126]], 7, { color: '#000' });
      for (const [a, b, c2] of [[98, 90, 86], [112, 116, 110], [156, 160, 152], [168, 178, 176]]) B.line(x, [[a, 190], [b, 222], [c2, 250]], 9, { color: '#000', dry: 0.2 }); B.line(x, [[176, 176], [190, 196], [186, 216]], 5, { color: '#000' });
      strawman(128, 170, 1.15); curve([[108, 146], [80, 158, 52, 160]], 2);
    });
    cell(22, () => {                                             // 寒鸦
      shape([[34, 148], [70, 134, 96, 142], [104, 96, 168, 70], [166, 108, 156, 138], [196, 146, 232, 166], [196, 168, 164, 166], [120, 184, 84, 166], [60, 160, 34, 148]], 3, '#0a0a0a'); shape([[118, 140], [150, 92, 214, 88], [196, 124, 160, 146]], 3, '#1c1c1c');
    });
    cell(23, () => {                                             // 寒山寺：山门与大殿
      x.fillStyle = '#fff'; x.fillRect(14, 234, 228, 18); x.fillStyle = '#000'; x.lineWidth = 3; x.strokeRect(15, 235, 226, 20);
      storey(128, 234, 132, 46, 7); roof(128, 188, 186, 40, 0.4); storey(128, 148, 82, 24, 5); roof(128, 124, 128, 40, 0.34);
      storey(38, 234, 38, 26, 3); roof(38, 208, 56, 20); storey(218, 234, 38, 26, 3); roof(218, 208, 56, 20);
      dab(100, 80, 4, 7, 0.4, 1); dab(156, 80, 4, 7, -0.4, 1);
    });
    cell(24, () => {                                             // 渔火：舟头挑一盏灯
      hull(130, 226, 200, 15); shape([[116, 214], [120, 176, 158, 174], [196, 176, 200, 214]], 3.4); for (let i = 1; i < 5; i++) curve([[116 + i * 16.8, 214], [120 + i * 15, 188, 130 + i * 11, 176]], 1.7);
      strawman(82, 220, 0.8); curve([[48, 220], [44, 128], [20, 122]], 4);
      shape([[12, 130], [28, 130], [32, 156], [8, 156]], 3, '#fff'); curve([[20, 122], [20, 130]], 2); curve([[14, 143], [27, 143]], 1.4);
    });
    cell(25, () => {                                             // 枫：叶繁而碎，枝向两边披开
      B.line(x, [[122, 252], [128, 204], [118, 156], [126, 112]], 17, { profile: taper, dry: 0.35, color: '#000', seed: 41 });
      for (const [a, b] of [[[122, 200], [70, 150]], [[124, 182], [186, 138]], [[120, 152], [84, 100]], [[124, 140], [166, 88]]]) B.line(x, [a, [(a[0] + b[0]) / 2 + 4, (a[1] + b[1]) / 2 + 4], b], 7, { profile: taper, color: '#000' });
      for (let i = 0; i < 300; i++) { const l = [[74, 138, 44, 28], [184, 126, 44, 28], [92, 88, 42, 28], [160, 76, 44, 28], [126, 50, 36, 24], [128, 112, 52, 26]][Math.floor(R() * 6)], a = R() * 6.28, r = Math.sqrt(R()), cx = l[0] + Math.cos(a) * r * l[2], cy = l[1] + Math.sin(a) * r * l[3], h = rnd(0, 6.28); x.globalAlpha = rnd(0.55, 1); for (let q = 0; q < 3; q++) { x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(h + q * 0.9) * 7.5, cy + Math.sin(h + q * 0.9) * 7.5); x.stroke(); } x.globalAlpha = 1; }
    });
    cell(26, () => {                                             // 立鹤
      shape([[92, 158], [100, 116, 146, 112], [188, 116, 214, 158], [178, 156, 160, 172], [116, 180, 92, 158]], 4); shape([[166, 126], [204, 132, 230, 178], [198, 172, 164, 164]], 3, '#111');
      B.line(x, [[104, 142], [84, 104], [100, 66], [86, 44]], 13, { color: '#000', dry: 0.1, profile: [[0, 1], [1, 0.7]] }); shape([[74, 38], [84, 24, 98, 34], [102, 46, 88, 52]], 3); B.line(x, [[78, 40], [54, 46], [34, 50]], 5, { color: '#000', profile: taper }); dab(86, 38, 2.6, 2.6, 0, 1);
      curve([[132, 176], [128, 212], [134, 250]], 4.4); curve([[148, 174], [156, 214], [150, 250]], 4.4); curve([[124, 250], [146, 250]], 3); curve([[140, 250], [164, 250]], 3);
    });
    cell(27, () => {                                             // 姑苏城：城墙、水门与城楼
      shape([[4, 252], [4, 196], [252, 196], [252, 252]], 4); for (let i = 0; i < 16; i++) { x.fillStyle = '#fff'; x.fillRect(6 + i * 15.6, 185, 9, 12); x.lineWidth = 2.4; x.strokeRect(6 + i * 15.6, 185, 9, 12); x.fillStyle = '#000'; }
      x.lineWidth = 1.2; for (let r = 0; r < 4; r++) for (let i = 0; i < 12; i++) if (R() < 0.72) curve([[8 + i * 20 + (r % 2) * 10, 206 + r * 12], [22 + i * 20 + (r % 2) * 10, 206 + r * 12]], 1.3);
      x.beginPath(); x.moveTo(104, 252); x.lineTo(104, 226); x.quadraticCurveTo(128, 198, 152, 226); x.lineTo(152, 252); x.closePath(); x.fill();
      storey(128, 186, 96, 32, 6); roof(128, 154, 136, 28); storey(128, 126, 62, 22, 4); roof(128, 104, 94, 32, 0.3); storey(38, 186, 24, 18, 2); roof(38, 168, 38, 15); storey(218, 186, 24, 18, 2); roof(218, 168, 38, 15);
    });
    cell(28, () => {                                             // 水车
      const [cx, cy] = [128, 166]; for (const r of [76, 62]) { x.lineWidth = r > 70 ? 5 : 3; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.stroke(); }
      for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; curve([[cx, cy], [cx + Math.cos(a) * 82, cy + Math.sin(a) * 82]], 3); curve([[cx + Math.cos(a - 0.09) * 80, cy + Math.sin(a - 0.09) * 80], [cx + Math.cos(a + 0.09) * 80, cy + Math.sin(a + 0.09) * 80]], 7); }
      dab(cx, cy, 9, 9, 0, 1); curve([[cx, cy], [96, 252]], 7); curve([[cx, cy], [160, 252]], 7);
    });
    cell(29, () => {                                             // 钟亭
      x.fillStyle = '#fff'; x.fillRect(40, 236, 176, 16); x.fillStyle = '#000'; x.lineWidth = 3.4; x.strokeRect(41, 237, 174, 20); for (const px of [58, 198]) curve([[px, 236], [px, 126]], 9); curve([[54, 134], [202, 134]], 6);
      shape([[98, 226], [104, 200, 104, 178], [104, 146, 128, 146], [152, 146, 152, 178], [152, 200, 158, 226], [128, 234, 98, 226]], 4, '#2b2b2b'); x.strokeStyle = 'rgba(255,255,255,.6)'; curve([[103, 206], [128, 212, 153, 206]], 2); curve([[105, 180], [128, 185, 151, 180]], 2); x.strokeStyle = '#000'; curve([[128, 146], [128, 134]], 5);
      roof(128, 124, 196, 46, 0.3); dab(128, 70, 6, 8, 0, 1);
    });
    return cv;
  };
})(globalThis);

// 渲染器。WebGL2，无依赖。
// 一帧分两张画。山水一张：天地远山 → 群峰 → 点景 → 云带，吃力时可以画得粗些；
// 前景直接画在画布上，与屏幕像素一一对应：山水落纸 → 牵丝、笔迹、字圈 → 鹤。鹤再单独用一张更细的小画幅。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, damp } = FB.math, M = FB.mat;

  // 沿卷取色：段与段之间缓缓过渡
  FB.lookAt = (world, s) => {
    const { base, tint } = world.scroll.look, n = base.length, f = clamp((s / world.L) * n - 0.5, 0, n - 1), i = Math.min(n - 2, Math.floor(f)), t = smooth(0.32, 0.68, f - i), o = {};
    for (const list of [base, tint]) for (const k in list[0]) o[k] = list[i][k].map((v, j) => lerp(v, list[i + 1][k][j], t));
    return o;
  };
  const MOTE = { petal: 1, snow: 2, leaf: 3, fly: 4 }, N_TINT = 512;

  FB.createRenderer = function (canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const templates = FB.peakTemplates(); let world = null, scenery = null;

    // ---------- 着色程序 ----------
    // 先把所有着色器一并交出去，备好纹理与网格后再逐个取结果：能并行编译的驱动会同时编几个。软件渲染下两种写法开场一样快
    const programs = {}, NAMES = ['uNoise', 'uTint', 'uTex', 'uScene', 'uPaper', 'uHull', 'uState', 'uGhost', 'uFx', 'uRect', 'uRide', 'uMote', 'uBox', 'uHome', 'uCrop', 'uTile', 'uFront', 'uDepth', 'uDeep', 'uGoal'];
    const jobs = Object.entries(FB.shaders).map(([name, src]) => {
      const p = gl.createProgram(), parts = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, i) => { const q = gl.createShader(type); gl.shaderSource(q, src[i]); gl.compileShader(q); gl.attachShader(p, q); return q; });
      gl.linkProgram(p); return { name, p, parts };
    });
    const collect = () => {
      for (const { name, p, parts } of jobs) {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`着色器 ${name}: ${parts.map((q) => gl.getShaderInfoLog(q)).filter(Boolean).join('\n') || gl.getProgramInfoLog(p)}`);
        gl.uniformBlockBinding(p, gl.getUniformBlockIndex(p, 'Frame'), 0);
        const u = {}; for (const n of NAMES) u[n] = gl.getUniformLocation(p, n);
        gl.useProgram(p); for (const [n, unit] of [['uNoise', 0], ['uTint', 6], ['uPaper', 4], ['uDepth', 8], ['uDeep', 10]]) if (u[n]) gl.uniform1i(u[n], unit);
        programs[name] = { p, u };
      }
    };
    const use = (n) => { gl.useProgram(programs[n].p); return programs[n].u; };

    // ---------- 纹理 ----------
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const texture = (unit, src, { repeat = true, w, h, mip = true } = {}) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
      const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      if (aniso && mip) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return t;
    };
    const nz = FB.textures.noise();
    texture(0, nz.data, { w: nz.size, h: nz.size });
    texture(1, FB.spriteAtlas(), { repeat: false });
    texture(4, FB.textures.paper());
    // 单元 5 与 8 为山水的颜色与深浅，9 与 10 为鹤的，6 为沿卷设色表，2 与 7 随诗卷更换
    const tintTex = texture(6, null, { repeat: false, w: N_TINT, h: 1, mip: false });
    const swap = {};
    const retexture = (unit, src) => { if (swap[unit]) gl.deleteTexture(swap[unit]); swap[unit] = texture(unit, src, { repeat: false }); };

    // ---------- 帧常量 ----------
    const fd = new Float32Array(140), ubo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, fd.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);

    // ---------- 山体网格 ----------
    const mesh = FB.peakMeshes(templates), meshes = mesh.parts, LV = meshes[0].length;
    const attr = (loc, size, stride, off, div = 0) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(loc, div); };
    const inst = gl.createBuffer(), INST = 16, idata = new Float32Array(INST * 6000);

    const vPeak = gl.createVertexArray(); gl.bindVertexArray(vPeak);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, mesh.verts, gl.STATIC_DRAW); attr(0, 3, 36, 0); attr(1, 3, 36, 12); attr(2, 3, 36, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);

    // 同一块方片，两份顶点设置：vQuad 带逐个实例的数据，vMote 不带（花瓣、雪片的位置由着色器按序号算出）
    const vQuad = gl.createVertexArray(), vMote = gl.createVertexArray(), qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, -0.5, 1, 0.5, 1]), gl.STATIC_DRAW);
    for (const va of [vQuad, vMote]) { gl.bindVertexArray(va); attr(0, 2, 8, 0); }

    const ribbon = () => { const q = { va: gl.createVertexArray(), vb: gl.createBuffer() }; gl.bindVertexArray(q.va); gl.bindBuffer(gl.ARRAY_BUFFER, q.vb); gl.bufferData(gl.ARRAY_BUFFER, FB.TRAIL_MAX * 2 * 32, gl.DYNAMIC_DRAW); attr(0, 3, 32, 0); attr(1, 4, 32, 12); attr(2, 1, 32, 28); return q; };
    const thread = { va: gl.createVertexArray(), vb: gl.createBuffer(), at: [] }, gale = { va: gl.createVertexArray(), vb: gl.createBuffer(), at: [] };
    const vNone = gl.createVertexArray();

    for (const va of [vPeak, vQuad]) { gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, inst); for (let k = 0; k < 4; k++) attr(3 + k, 4, INST * 4, k * 16, 1); }
    const instanceAt = (off) => { gl.bindBuffer(gl.ARRAY_BUFFER, inst); for (let k = 0; k < 4; k++) gl.vertexAttribPointer(3 + k, 4, gl.FLOAT, false, INST * 4, off + k * 16); };
    const upload = (n) => { gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, idata.subarray(0, n * INST), gl.DYNAMIC_DRAW); };
    const quads = (n) => { if (!n) return; upload(n); gl.bindVertexArray(vQuad); instanceAt(0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };

    collect();

    // ---------- 画布与离屏 ----------
    const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
    const sheet = (unit, inner, w, h, format, type, more) => {
      const t = gl.createTexture(); bind(unit, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, null);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], ...more]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    const SMOOTH = [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]], SHARP = [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]];
    // deep：'test' 深浅留给前景比对（显卡代为比较并取平均，边缘柔和），'read' 深浅原样读出
    function target(w, h, samples, deep) {
      const t = { w, h, samples, deep };
      t.tex = sheet(deep === 'read' ? 9 : 5, gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE, SMOOTH);
      t.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
      if (deep) {
        t.z = sheet(deep === 'read' ? 10 : 8, gl.DEPTH_COMPONENT24, w, h, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, deep === 'read' ? SHARP : [...SMOOTH, [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.z, 0);
      }
      t.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.ms);
      t.c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, t.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, t.c);
      t.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, t.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.d);
      return t;
    }
    const release = (t) => { if (!t) return; gl.deleteTexture(t.tex); if (t.z) gl.deleteTexture(t.z); gl.deleteFramebuffer(t.fbo); gl.deleteFramebuffer(t.ms); gl.deleteRenderbuffer(t.c); gl.deleteRenderbuffer(t.d); };
    const resolve = (t, w = t.w, h = t.h) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fbo); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | (t.deep ? gl.DEPTH_BUFFER_BIT : 0), gl.NEAREST); };
    let rt = null;
    const maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));

    const X = { gl, atlas: null, scale: 1, fine: 1, samples: maxSamples, stats: { peaks: 0, tris: 0, sprites: 0 } };
    // scale 山水的精细程度，fine 前景的；都以屏幕像素为 1。box 为画布实占的屏幕像素，缩放比例带小数时也不差一格
    X.resize = (cssW, cssH, dpr, box) => {
      const W = Math.max(2, Math.round((box ? box[0] : cssW * dpr) * X.fine)), H = Math.max(2, Math.round((box ? box[1] : cssH * dpr) * X.fine));
      if (canvas.width !== W) canvas.width = W; if (canvas.height !== H) canvas.height = H;
      const k = Math.min(X.scale, X.fine), w = k === X.fine ? W : Math.max(2, Math.round(cssW * dpr * k)), h = k === X.fine ? H : Math.max(2, Math.round(cssH * dpr * k));
      if (!rt || rt.w !== w || rt.h !== h || rt.samples !== X.samples) { release(rt); rt = target(w, h, X.samples, 'test'); }
      makeTile(H); X.px = w / cssW; X.finePx = W / cssW;
    };

    // ---------- 换卷 ----------
    X.load = (w, sc) => {
      world = w; scenery = sc;
      retexture(2, (X.atlas = FB.textures.glyphAtlas(w))); retexture(7, FB.textures.labels(w.sights));
      // 牵丝：细分成顺滑的带子，每缕一段
      const v = [], P = 3; thread.at = [];
      for (const t of w.threads) {
        const p = (i) => { const k = clamp(i, 0, t.n - 1) * 3; return [t.pts[k], t.pts[k + 1], t.pts[k + 2]]; }, first = v.length / 8;
        for (let i = 0; i < t.n; i++) for (let q = 0; q < (i === t.n - 1 ? 1 : P); q++) {
          const u = q / P, [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
          const at = [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3));
          const dir = M.norm(M.sub(p(i + 1), p(i === t.n - 1 ? i - 1 : i))), len = lerp(t.len[i], t.len[Math.min(t.n - 1, i + 1)], u);
          v.push(...at, ...dir, -1, len, ...at, ...dir, 1, len);
        }
        thread.at.push([first, v.length / 8 - first]);
      }
      gl.bindVertexArray(thread.va); gl.bindBuffer(gl.ARRAY_BUFFER, thread.vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
      attr(0, 3, 32, 0); attr(1, 3, 32, 12); attr(2, 2, 32, 24);
      // 风道：同样是带子，只是宽得多
      const g = []; gale.at = [];
      for (const t of w.winds) {
        const first = g.length / 9, p = (i) => { const k = clamp(i, 0, t.n - 1) * 3; return [t.pts[k], t.pts[k + 1], t.pts[k + 2]]; };
        for (let i = 0; i < t.n; i++) { const a = p(i), d = M.norm(M.sub(p(i + 1), p(i - 1))); for (const e of [-1, 1]) g.push(...a, ...d, e, t.len[i], t.total); }
        gale.at.push([first, g.length / 9 - first, t.w]);
      }
      if (g.length) { gl.bindVertexArray(gale.va); gl.bindBuffer(gl.ARRAY_BUFFER, gale.vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g), gl.STATIC_DRAW); attr(0, 3, 36, 0); attr(1, 3, 36, 12); attr(2, 3, 36, 24); }
      // 沿卷的表：设色深浅与江面半宽
      const s0 = -160, span = w.L + 420, river = w.scroll.river; X.span = [s0, span];
      const wide = (s) => { for (let i = 1; i < river.length; i++) if (s <= river[i][0]) return lerp(river[i - 1][1], river[i][1], smooth(river[i - 1][0], river[i][0], s)); return river[river.length - 1][1]; };
      const px = new Uint8Array(N_TINT * 4); X.tintData = px;
      for (let i = 0; i < N_TINT; i++) { px[i * 4 + 1] = clamp(wide(s0 + ((i + 0.5) / N_TINT) * span) / 200, 0, 1) * 255; px[i * 4 + 3] = 255; }
      X.tint(null);
    };
    // 更新设色表。v 为 N_TINT 个 0..1；不给则全卷素墨
    X.tint = (v) => {
      for (let i = 0; i < N_TINT; i++) X.tintData[i * 4] = v ? Math.round(clamp(v[i], 0, 1) * 255) : 0;
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, tintTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N_TINT, 1, gl.RGBA, gl.UNSIGNED_BYTE, X.tintData);
    };

    // ---------- 剔除 ----------
    const planes = [];
    function frustum(m) {
      planes.length = 0;
      for (const [s, r] of [[1, 0], [-1, 0], [1, 1], [-1, 1]]) {
        const p = [m[3] + s * m[r], m[7] + s * m[4 + r], m[11] + s * m[8 + r], m[15] + s * m[12 + r]], l = Math.hypot(p[0], p[1], p[2]);
        planes.push(p.map((v) => v / l));
      }
    }
    const visible = (x, y, z, r) => planes.every((p) => p[0] * x + p[1] * y + p[2] * z + p[3] > -r);

    // ---------- 场景 ----------
    function setFrame(v, w = v.w, h = v.h, px = v.px) {
      const pal = v.pal;
      fd.set(v.vp, 0); fd.set(v.inv, 16);
      fd.set([...v.pos, v.time], 32);
      fd.set([v.wipe.x * px, h - v.wipe.y * px, v.wipe.r * px, v.wipe.edge * px], 36);
      fd.set([v.mix, v.night0, v.night1, px], 40); fd.set([w, h, 1 / w, 1 / h], 136);
      fd.set(v.pano || [0, 0, 1, 0], 44);
      fd.set([390, 340, 26, 1], 48);
      fd.set([...pal.paper, 1], 52); fd.set([...pal.mist, 1], 56); fd.set(pal.warm, 60); fd.set([...pal.ink, 1], 64); fd.set([...pal.far, 1], 68);
      fd.set([...M.norm([-0.55, 0.62, 0.56]), 0], 72);
      fd.set([...v.moon, lerp(0.0205, 0.052, v.mix)], 76);
      fd.set([...v.right, 0], 80); fd.set([...v.up, 0], 84);
      fd.set([...pal.top, 1], 88); fd.set([...pal.mid, 1], 92); fd.set([...pal.foot, 1], 96); fd.set([...pal.leaf, 1], 100); fd.set(pal.sky, 104);
      fd.set([X.span[0], 1 / X.span[1], world.scroll.look.snow || 0, v.heat || 0], 108);
      const q = world.scroll.look.night; ['top', 'mist', 'ink', 'far'].forEach((k, i) => fd.set([...q[k], 1], 112 + i * 4));
      const pen = v.pen; fd.set(pen ? [...pen.day, pen.hue ? 1 : 0] : [...pal.ink.map((c) => c * 0.8), 0], 128); fd.set(pen ? [...pen.night, 1] : [0.926, 0.718, 0.328, 1], 132);
      gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, fd);
    }

    const range = [];
    // 由近及远地画，且不画背面：被挡住的山坡根本不去算，着色量约省一半。远近分成圈，同一圈里同样的山并作一批
    function drawPeaks(v) {
      range.length = 0;
      const focal = v.h / 2 / Math.tan(v.fov / 2);
      let n = 0, tris = 0;
      for (const p of world.peaks) {
        const H = p.south ? p.H * v.rise : p.H;
        if (H < 1.5) continue;
        if (!v.pano) {
          if (!visible(p.x, H * 0.5, p.z, Math.hypot(p.R * 1.3, H * 0.55))) continue;
          const d = Math.hypot(p.x - v.pos[0], p.z - v.pos[2]);
          if (d > 1650) continue;
          const px = (Math.max(p.R, H * 0.5) / Math.max(d - p.R, 8)) * focal;
          range.push([Math.floor(Math.log2(1 + Math.max(0, d - p.R) / 40) * 4), p.k * LV + FB.peakLevel(px), p]);
        } else range.push([Math.round(-p.z / 30), p.k * LV + (v.h > 130 ? 1 : LV - 1), p]);
      }
      range.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let o = 0, last = null; const calls = [];
      for (const [, gi, p] of range) {
        if (!last || last[0] !== gi) calls.push(last = [gi, n * INST * 4, 0]);
        const kind = templates[p.k].kind; last[2]++;
        idata.set([p.x, p.z, p.R, p.south ? p.H * v.rise : p.H, p.cos, p.sin, p.seed, p.fall, kind === 'cone' || kind === 'dome' ? 1 : 0, 0, 0, 0, 0, 0, 0, 0], o); o += INST; n++;
      }
      if (!n) return;
      use('peak'); upload(n); gl.bindVertexArray(vPeak); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      for (const [gi, off, count] of calls) {
        const m = meshes[Math.floor(gi / LV)][gi % LV];
        instanceAt(off); gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, m.first, count); tris += (m.count / 3) * count;
      }
      gl.disable(gl.CULL_FACE); X.stats.peaks = n; X.stats.tris = tris;
    }

    function drawSky() { gl.depthMask(false); use('back'); gl.bindVertexArray(vNone); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }      // 山后面的天不必画，所以排在山之后

    function drawSprites(v) {
      let n = 0, o = 0;
      const add = (x, y, z, w, h, cell, flip, sway, tx, tz, glow, foot, rot = 0, leaf = 0) => {
        if (n >= 5900) return;
        idata.set([x, y, z, w, h, cell, flip, sway, tx, tz, glow, foot, rot, leaf, 0, 0], o); o += INST; n++;
      };
      const far = v.mix > 0.5 ? 620 : 1300, C = FB.CELLS;
      for (const s of scenery.items) {
        const k = s.peak && s.peak.south ? v.rise : 1;
        if (k < 0.08) continue;
        const y = s.y * k;
        if (!v.pano) {
          if (Math.abs(s.x - v.pos[0]) > 700 || !visible(s.x, y + s.h * 0.5, s.z, s.h * 0.75)) continue;
          if (v.mix > 0.02 && Math.hypot(s.x - v.pos[0], s.z - v.pos[2]) > far) continue;
        }
        add(s.x, y, s.z, s.w * k, s.h * k, s.cell, s.flip, s.sway, s.tx, s.tz, s.glow, s.foot, 0, s.leaf);
      }
      const seen = (x, y, z, r) => v.pano || visible(x, y, z, r);
      // 雁阵：九只一行，扑翅参差
      const flight = (x, y, z, ph, size, cell = C.goose) => {
        if (cell !== C.goose) { for (let i = 0; i < 8; i++) { const a = i * 2.4, r = 5 + i * 2.6, up = Math.sin(v.time * 7 + i * 2.3); add(x + Math.cos(a) * r * 1.7, y + Math.sin(a * 1.7) * r * 0.42 + up * 0.5, z + Math.sin(a) * r, size, size * (0.7 + 0.3 * up), cell, i % 3 ? 1 : -1, 0, x, z * 0.5, 0, 1); } return; }
        for (let i = 0; i < 9; i++) { const k = i - 4, gx = x + Math.abs(k) * -size * 0.9, gy = y - Math.abs(k) * size * 0.17 + Math.sin(v.time * 0.7 + i) * 0.7, gz = z + k * size * 0.8; add(gx + 18, gy, gz, size, size * (0.62 + 0.38 * Math.sin(v.time * 6 + ph + i * 1.7)), C.goose, 1, 0, gx, gz * 0.5, 0, 1); }
      };
      for (const m of scenery.movers) {
        const t = v.time * m.v + m.ph * 9;
        if (m.goose) { const s = m.s + ((t + 210) % m.range) - m.range / 2; if (seen(-s, m.y, m.z, 50)) flight(-s, m.y, m.z, m.ph, 9); continue; }
        const s = m.s + (Math.abs(((t / m.range) % 2) - 1) - 0.5) * m.range * 0.5, y = -0.35 + Math.sin(v.time * 0.9 + m.ph) * 0.22, x = -s;
        if (seen(x, y + m.size * 0.5, m.z, m.size)) add(x, y, m.z, m.size, m.size, m.cell, 1, 0, x, m.z * 0.6, 0.9, 1);
      }
      // 会动的佳景
      for (const q of scenery.live) {
        const p = FB.sightAt(world, q, v.clock, v.race); if (!p || !seen(p[0], p[1], p[2], 50)) continue;
        const [x, y, z] = p, d = q.size;
        if (q.type === 'geese') flight(x, y, z, 2, 8.5, q.def.cell ? C[q.def.cell] : C.goose);
        else if (q.type === 'leap') { const t = (v.clock % q.def.every) / 1.7; add(x, y - d * 0.5, z, d, d, q.cell, 1, 0, x, z * 0.5, 0, 1, (t - 0.5) * -2.3); }
        else add(x, -0.35 + Math.sin(v.time * 0.9 + q.i) * 0.22, z, d, d, q.cell, 1, 0, x, z * 0.6, 0.9, 1, Math.sin(v.time * 1.1 + q.i) * 0.03);
      }
      // 渔船：灯在舟头，点着了才亮
      world.lamps.forEach((q, i) => {
        const lit = v.lamps ? v.lamps[i] : 0, x = q.x + 7, d = 17; if (seen(x, 6, -4, 14)) add(x, -0.35 + Math.sin(v.time * 0.9 + i * 1.9) * 0.2, -4, d, d, C.lampboat, 1, 0, x, -4, lit * (0.9 + 0.1 * Math.sin(v.time * 9 + i)), 1, Math.sin(v.time * 1.1 + i) * 0.03);
      });
      const u = use('sprite'); gl.uniform1i(u.uTex, 1);
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); quads(n); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); X.stats.sprites = n;
    }

    function drawMists(v) {
      const list = [];
      for (const m of scenery.mists) {
        const a = m.south ? m.a * smooth(0.4, 1, v.rise) : m.a;
        if (a < 0.02) continue;
        const x = m.x + (((v.time * m.v) % 240) - 120) * 0.35;
        if (!v.pano) { if (Math.abs(x - v.pos[0]) > 900 || !visible(x, m.y, m.z, m.w * 0.5)) continue; }
        list.push([Math.hypot(x - v.pos[0], m.z - v.pos[2]), x, m, a]);
      }
      list.sort((a, b) => b[0] - a[0]);
      let o = 0; for (const [, x, m, a] of list) { idata.set([x, m.y, m.z, m.w, m.h, m.seed, a, 0], o); o += INST; }
      use('mist'); quads(list.length);
    }

    // 鹤：主角、伴飞、旧迹共用一套画法，各有自己的小画幅。格子比屏幕细一倍，画完四格并作一格，羽缘与墨线才匀净
    // 所有鹤轮流用同一张小画幅：画一只，落一只。尺寸按窗口高度一次定好，飞行中不再向显卡要地方，免得卡一下
    const birds = new Map(); let tile = null;
    function makeTile(H) {
      const k = Math.min(1, Math.sqrt(1.75e6 / (H * H))), w = Math.ceil((H * k * 1.16) / 64) * 64, h = Math.ceil((H * k * 0.86) / 64) * 64;
      if (tile && tile.w === w && tile.h === h) return; release(tile); tile = target(w, h, maxSamples, 'read');
    }
    function paint(v, { c, ink, hurt = 0, pale = 0 }) {
      const W = canvas.width, H = canvas.height, m = v.vp, d = c.data, n = d.length / c.count; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, back = 0, deep = 0;
      for (let i = 0; i < d.length; i += n) {
        const x = d[i], y = d[i + 1], z = d[i + 2], w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 0.2) { back++; continue; }
        const X = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, Y = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5) * H;
        if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; deep += (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
      }
      if (back > c.count / 2) return null;                                                     // 在镜头背后
      const edge = 3 * X.finePx + 2; x0 = Math.max(0, Math.floor(x0 - edge)); y0 = Math.max(0, Math.floor(y0 - edge)); x1 = Math.min(W, Math.ceil(x1 + edge)); y1 = Math.min(H, Math.ceil(y1 + edge));
      const w = x1 - x0, h = y1 - y0; if (!(w > 0 && h > 0)) return null;
      const fit = Math.min(2, tile.w / w, tile.h / h), tw = Math.floor(w * fit), th = Math.floor(h * fit);
      let q = birds.get(c);
      if (!q) {
        birds.set(c, (q = { va: gl.createVertexArray(), vb: gl.createBuffer(), ib: gl.createBuffer() }));
        gl.bindVertexArray(q.va); gl.bindBuffer(gl.ARRAY_BUFFER, q.vb); gl.bufferData(gl.ARRAY_BUFFER, d.byteLength, gl.DYNAMIC_DRAW);
        attr(0, 3, n * 4, 0); attr(1, 3, n * 4, 12); attr(2, 4, n * 4, 24);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, q.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, c.idx, gl.STATIC_DRAW);
      }
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, tile.ms); gl.viewport(0, 0, tw, th); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, tw, th); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
      gl.bindVertexArray(q.va); gl.bindBuffer(gl.ARRAY_BUFFER, q.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
      const u = use('crane'); gl.uniform3f(u.uState, ink, hurt, pale); gl.uniform4f(u.uTile, x0, y0, tw / w, 0);
      gl.uniform4f(u.uCrop, W / w, H / h, (W * 0.5 - x0) * 2 / w - 1, (H * 0.5 - y0) * 2 / h - 1);
      gl.uniform1f(u.uHull, 0); gl.drawElements(gl.TRIANGLES, c.idx.length, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.uniform1f(u.uHull, X.finePx); gl.drawElements(gl.TRIANGLES, c.bodyCount, gl.UNSIGNED_SHORT, 0); gl.disable(gl.CULL_FACE);
      resolve(tile, tw, th);
      return { x0, y0, w, h, sx: tw / w / tile.w, sy: th / h / tile.h, pale, deep: deep / (c.count - back) * 0.5 + 0.5 };
    }
    const place = (q, v) => {
      const u = use('tile'), g = v.goal, px = X.finePx; gl.uniform4f(u.uGoal, g ? g.x * px : 0, g ? canvas.height - g.y * px : 0, g ? g.r * px : 0, g ? g.k : 0); bind(9, tile.tex); bind(10, tile.z); gl.uniform1i(u.uTex, 9); gl.uniform3f(u.uState, 0, 0, q.pale);
      gl.uniform4f(u.uRect, q.x0, q.y0, q.w, q.h); gl.uniform4f(u.uTile, q.sx, q.sy, 0.85 * X.finePx, q.deep); gl.bindVertexArray(vNone); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const inks = new Map();
    function drawTrail(t, ghost) {
      if (!t || t.count < 4) return;
      let q = inks.get(t); if (!q) inks.set(t, (q = ribbon()));
      gl.bindVertexArray(q.va); gl.bindBuffer(gl.ARRAY_BUFFER, q.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, t.data, 0, t.count * 8);
      const u = use('trail'); gl.uniform1f(u.uGhost, ghost); gl.drawArrays(gl.TRIANGLE_STRIP, 0, t.count);
    }
    // 牵丝：眼前这缕最清楚，往后两缕渐淡
    function drawThreads(v) {
      const r = v.ride; if (!r || r.show < 0.01) return;
      const u = use('thread'), wide = (r.wide * Math.tan(v.fov / 2) * 2) / (v.h / v.px); gl.bindVertexArray(thread.va);
      for (let k = 0; k < 3; k++) { const q = thread.at[r.k + k]; if (!q) break; gl.uniform4f(u.uRide, k ? -1e4 : r.len, k ? 0 : r.on, r.show * [1, 0.62, 0.34][k], wide); gl.drawArrays(gl.TRIANGLE_STRIP, q[0], q[1]); }
    }
    function drawWinds(v) {
      if (!gale.at.length || !v.wind) return;
      const u = use('wind'); gl.bindVertexArray(gale.va);
      gale.at.forEach(([first, n, w], i) => { gl.uniform4f(u.uRide, v.wind.i === i ? v.wind.len : -1e4, v.wind.i === i ? v.wind.on : 0, v.wind.show, w); gl.drawArrays(gl.TRIANGLE_STRIP, first, n); });
    }
    function drawMotes(v) {
      const kind = MOTE[world.scroll.look.motes[v.night1 > 0.5 ? 1 : 0]]; if (!kind || v.pano) return;
      const u = use('mote'), e = v.mix, f = v.focus, n = Math.round(v.motes * (kind === 2 ? 1100 : 260)); if (n < 1) return;
      gl.uniform4f(u.uMote, kind, n, lerp(kind === 2 ? 0.5 : 0.95, kind === 2 ? 0.2 : 0.3, e) * (kind === 3 ? 1.25 : 1), 0.95);
      gl.uniform4f(u.uBox, lerp(150, 58, e), lerp(64, 40, e), lerp(60, 58, e), 0); gl.uniform4f(u.uHome, f[0], f[1], f[2], v.drift || 0);
      gl.bindVertexArray(vMote); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    const fill = (list) => { let o = 0; for (const r of list) { idata.set(r, o); o += INST; } return list.length; };

    const drawBlots = (list, front) => { if (!list || !list.length) return; const n = fill(list), u = use('blot'); gl.uniform1f(u.uFront, front); quads(n); };
    const drawRings = (list) => { if (!list.length) return; const n = fill(list), u = use('ring'); gl.uniform1i(u.uTex, 2); quads(n); };
    const over = () => { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); };

    X.frame = (v) => {
      if (!rt) return;
      const W = canvas.width, H = canvas.height;
      v.w = rt.w; v.h = rt.h; v.px = X.px;
      // 一、山水
      setFrame(v); frustum(v.vp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.ms); gl.viewport(0, 0, rt.w, rt.h);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      drawPeaks(v); drawSky(); drawSprites(v);
      over(); drawMists(v);
      drawBlots(v.halo, 0);                                                                     // 鹤身四周略留白
      drawBlots(v.lights, 0); drawWinds(v);
      resolve(rt);

      // 二、落纸，再画前景。从这里起都按屏幕像素算
      setFrame(v, W, H, X.finePx);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST);
      bind(5, rt.tex); bind(8, rt.z);
      const u = use('post'); gl.uniform1i(u.uScene, 5); gl.uniform4f(u.uFx, v.hurt, v.rush, v.dry, v.splash || 0);
      gl.bindVertexArray(vNone); gl.drawArrays(gl.TRIANGLES, 0, 3);
      over(); drawThreads(v); drawTrail(v.oldTrail, 1); drawTrail(v.trail, 0); drawRings(v.rings);
      if (v.labels.length) { const n = fill(v.labels), q = use('label'); gl.uniform1i(q.uTex, 7); quads(n); }
      drawMotes(v); drawBlots(v.blots, 1);
      // 三、鹤：逐只画在小画幅里，再落到画布上。主角排在头一个，留到最后画，旧迹与伴飞都不压在它身上
      if (v.cranes.length) {
        // 鹤的深浅写进画布，没有鹤的地方记为最近；随后只补画比鹤更近的字圈，于是圈一半在鹤前，一半在鹤后
        gl.depthMask(true); gl.clearDepth(0); gl.clear(gl.DEPTH_BUFFER_BIT); gl.clearDepth(1);
        for (let i = v.cranes.length - 1; i >= 0; i--) {
          const q = paint(v, v.cranes[i]); if (!q) continue;
          gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.depthFunc(gl.ALWAYS); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); place(q, v);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); over(); gl.depthFunc(gl.LESS); drawRings(v.near); gl.depthFunc(gl.LEQUAL); gl.disable(gl.DEPTH_TEST);
      }
      gl.disable(gl.BLEND); gl.depthMask(true);
    };

    // 整卷缩图：横向正交、纵向保留透视，正是长卷“移步换景”的画法
    X.pano = (view, w, h, night, weight = 0) => {
      const L = world.L, x0 = 70, x1 = -(L + 110), out = document.createElement('canvas'); out.width = w; out.height = h;
      const ctx = out.getContext('2d'), px = h / 118;
      const parts = Math.ceil(w / 2048), t = target(Math.ceil(w / parts), h, X.samples);
      for (let i = 0; i < parts; i++) {
        const a = lerp(x1, x0, i / parts), b = lerp(x1, x0, (i + 1) / parts), mid = (a + b) / 2, n = night ? 1 : 0;
        const v = { ...view, pano: [1, mid, (b - a) / 2, weight], pal: FB.lookAt(world, -mid), time: 0, clock: 0, race: null, moon: M.norm([-0.168, 0.098, -1]), mix: 0, night0: n, night1: n, px, w: t.w, h: t.h, fov: 24 * Math.PI / 180, rise: 0, wipe: { x: 0, y: 0, r: 0, edge: 1 } };
        setFrame(v);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.ms); gl.viewport(0, 0, t.w, t.h);
        gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
        drawPeaks(v); drawSky(); if (h > 90) drawSprites(v);
        gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); drawMists(v); gl.depthMask(true); gl.disable(gl.BLEND);
        resolve(t);
        const buf = new Uint8ClampedArray(t.w * t.h * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        const img = ctx.createImageData(t.w, t.h);
        for (let y = 0; y < t.h; y++) img.data.set(buf.subarray((t.h - 1 - y) * t.w * 4, (t.h - y) * t.w * 4), y * t.w * 4);
        for (let q = 3; q < img.data.length; q += 4) img.data[q] = 255;
        ctx.putImageData(img, i * t.w, 0);
      }
      release(t); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { canvas: out, x0, x1 };
    };
    return X;
  };
})(globalThis);

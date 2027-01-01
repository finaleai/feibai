// 渲染器。WebGL2，无依赖。一帧：天地远山 → 群峰 → 点景 → 鹤 → 云带/字圈/笔迹/墨点 → 落纸。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, damp } = FB.math, M = FB.mat;

  // 每段的昼色：纸、雾、天边一抹、近墨、远墨。纸色取旧绢的灰调，白鹤才显得出来
  const DAY = [
    { paper: [0.828, 0.800, 0.758], mist: [0.898, 0.872, 0.832], warm: [0.872, 0.640, 0.548, 0.62], ink: [0.098, 0.104, 0.116], far: [0.385, 0.398, 0.425] },
    { paper: [0.782, 0.800, 0.776], mist: [0.866, 0.876, 0.852], warm: [0.668, 0.752, 0.738, 0.55], ink: [0.080, 0.104, 0.116], far: [0.325, 0.398, 0.418] },
    { paper: [0.736, 0.744, 0.728], mist: [0.838, 0.840, 0.818], warm: [0.640, 0.664, 0.650, 0.45], ink: [0.058, 0.066, 0.074], far: [0.292, 0.318, 0.330] },
    { paper: [0.818, 0.782, 0.714], mist: [0.896, 0.862, 0.800], warm: [0.872, 0.645, 0.400, 0.62], ink: [0.094, 0.092, 0.094], far: [0.392, 0.382, 0.378] },
  ];
  FB.dayPalette = (s) => {
    const f = clamp(s / 900 - 0.5, 0, 3), i = Math.min(2, Math.floor(f)), t = smooth(0.32, 0.68, f - i), o = {};
    for (const k in DAY[0]) o[k] = DAY[i][k].map((v, j) => lerp(v, DAY[i + 1][k][j], t));
    return o;
  };

  FB.createRenderer = function (canvas, world, scenery) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    // ---------- 着色程序 ----------
    const compile = (type, src, name) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`着色器 ${name}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const programs = {};
    for (const [name, [vs, fs]] of Object.entries(FB.shaders)) {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs, name + '.v')); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs, name + '.f'));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`链接 ${name}: ${gl.getProgramInfoLog(p)}`);
      gl.uniformBlockBinding(p, gl.getUniformBlockIndex(p, 'Frame'), 0);
      const u = {}; for (const n of ['uNoise', 'uTex', 'uScene', 'uPaper', 'uHull', 'uState', 'uGhost', 'uFx', 'uRect']) u[n] = gl.getUniformLocation(p, n);
      gl.useProgram(p); if (u.uNoise) gl.uniform1i(u.uNoise, 0);
      programs[name] = { p, u };
    }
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
    const atlas = FB.textures.glyphAtlas(); texture(2, atlas, { repeat: false });
    texture(3, FB.wingTexture(), { repeat: false });
    texture(4, FB.textures.paper());

    // ---------- 帧常量 ----------
    const fd = new Float32Array(88), ubo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, fd.byteLength, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);

    // ---------- 山体网格：15 个模板 × 3 级精度 ----------
    const LOD = [[96, 60], [60, 38], [30, 18]], meshes = [];
    {
      const verts = [], idx = [];
      world.templates.forEach((t, k) => {
        meshes[k] = LOD.map(([na, nh], lv) => {
          const base = verts.length / 9, first = idx.length, r = new Float32Array((na + 1) * (nh + 1));
          const H = (j) => world.rowH(j, nh);
          for (let j = 0; j <= nh; j++) for (let i = 0; i <= na; i++) {
            const a = ((i % na) / na) * world.TAU;
            r[j * (na + 1) + i] = j === nh ? 0 : lv === 0 ? t.radius(a, H(j)) : world.lookup(t, a, H(j));
          }
          const at = (i, j) => { const ii = ((i % na) + na) % na, a = (ii / na) * world.TAU, q = r[j * (na + 1) + ii], h = H(j), [ox, oz] = t.offset(h); return [Math.cos(a) * q + ox, h, Math.sin(a) * q + oz]; };
          for (let j = 0; j <= nh; j++) for (let i = 0; i <= na; i++) {
            const p = at(i, j), ta = M.sub(at(i + 1, j), at(i - 1, j)), th = M.sub(at(i, Math.min(nh, j + 1)), at(i, Math.max(0, j - 1)));
            let n = j >= nh ? [0, 1, 0] : M.norm(M.cross(th, ta));
            // 凹陷程度：山褶处积墨
            let avg = 0; const span = Math.max(1, Math.round(na / 24));
            for (let q = -3; q <= 3; q++) avg += r[j * (na + 1) + ((((i + q * span) % na) + na) % na)] / 7;
            const c = r[j * (na + 1) + (i % na)], conc = clamp(((avg - c) / Math.max(0.12, avg)) * 5, -1, 1);
            verts.push(...p, ...n, i / na, p[1], conc);
          }
          for (let j = 0; j < nh; j++) for (let i = 0; i < na; i++) { const a = base + j * (na + 1) + i, b = a + na + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
          return { first: first * 4, count: idx.length - first };
        });
      });
      gl.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, gl.vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      gl.ib = gl.createBuffer();
      gl.idxData = new Uint32Array(idx);
    }
    const attr = (loc, size, stride, off, div = 0) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off); gl.vertexAttribDivisor(loc, div); };
    const inst = gl.createBuffer(), INST = 12, idata = new Float32Array(INST * 6000);

    const vPeak = gl.createVertexArray(); gl.bindVertexArray(vPeak);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.vb); attr(0, 3, 36, 0); attr(1, 3, 36, 12); attr(2, 3, 36, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, gl.idxData, gl.STATIC_DRAW); gl.idxData = null;

    const vQuad = gl.createVertexArray(); gl.bindVertexArray(vQuad);
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, -0.5, 1, 0.5, 1]), gl.STATIC_DRAW); attr(0, 2, 8, 0);

    const vCrane = gl.createVertexArray(); gl.bindVertexArray(vCrane);
    const cb = gl.createBuffer(), ci = gl.createBuffer(); let craneReady = false;
    const vTrail = gl.createVertexArray(); gl.bindVertexArray(vTrail);
    const tb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, 130 * 2 * 28, gl.DYNAMIC_DRAW); attr(0, 3, 28, 0); attr(1, 4, 28, 12);
    const vNone = gl.createVertexArray();

    const instanceAt = (off) => { gl.bindBuffer(gl.ARRAY_BUFFER, inst); attr(3, 4, 48, off, 1); attr(4, 4, 48, off + 16, 1); attr(5, 4, 48, off + 32, 1); };
    const upload = (n) => { gl.bindBuffer(gl.ARRAY_BUFFER, inst); gl.bufferData(gl.ARRAY_BUFFER, idata.subarray(0, n * INST), gl.DYNAMIC_DRAW); };
    const quads = (n) => { if (!n) return; upload(n); gl.bindVertexArray(vQuad); instanceAt(0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };

    // ---------- 画布与离屏 ----------
    const RT = { w: 0, h: 0, fbo: null, tex: null, msaa: null };
    function target(w, h, samples) {
      const t = { w, h }, tex = (t.tex = gl.createTexture());
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      t.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      t.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, t.ms);
      t.c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, t.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, t.c);
      t.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, t.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.d);
      return t;
    }
    const release = (t) => { if (!t) return; gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); gl.deleteFramebuffer(t.ms); gl.deleteRenderbuffer(t.c); gl.deleteRenderbuffer(t.d); };
    const resolve = (t) => { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.fbo); gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); };
    let rt = null;
    const maxSamples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));

    const X = { gl, atlas, scale: 1, samples: maxSamples, stats: { peaks: 0, tris: 0, sprites: 0 } };
    X.resize = (cssW, cssH, dpr) => {
      const w = Math.max(2, Math.round(cssW * dpr * X.scale)), h = Math.max(2, Math.round(cssH * dpr * X.scale));
      if (rt && rt.w === w && rt.h === h && rt.samples === X.samples) return;
      canvas.width = w; canvas.height = h;
      release(rt); rt = target(w, h, X.samples); rt.samples = X.samples;
      X.px = w / cssW;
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
    function setFrame(v) {
      const pal = v.pal;
      fd.set(v.vp, 0); fd.set(v.inv, 16);
      fd.set([...v.pos, v.time], 32);
      fd.set([v.wipe.x * v.px, v.h - v.wipe.y * v.px, v.wipe.r * v.px, v.wipe.edge * v.px], 36);
      fd.set([v.mix, v.night0, v.night1, v.px], 40);
      fd.set(v.pano || [0, 0, 1, 0], 44);
      fd.set([390, 340, 26, 1], 48);
      fd.set([...pal.paper, 1], 52); fd.set([...pal.mist, 1], 56); fd.set(pal.warm, 60); fd.set([...pal.ink, 1], 64); fd.set([...pal.far, 1], 68);
      fd.set([...M.norm([-0.55, 0.62, 0.56]), 0], 72);
      const e = v.mix, md = M.norm([lerp(-0.168, -1, e), lerp(0.098, 0.31, e), lerp(-1, -0.46, e)]);
      fd.set([...md, lerp(0.0205, 0.052, e)], 76);
      fd.set([...v.right, 0], 80); fd.set([...v.up, 0], 84);
      gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, fd);
    }

    const groups = Array.from({ length: world.templates.length * 3 }, () => []);
    function drawPeaks(v) {
      for (const q of groups) q.length = 0;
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
          groups[p.k * 3 + (px > 400 ? 0 : px > 90 ? 1 : 2)].push(p);
        } else groups[p.k * 3 + 1].push(p);
      }
      let o = 0; const calls = [];
      groups.forEach((list, gi) => {
        if (!list.length) return;
        calls.push([gi, n * 48, list.length]);
        for (const p of list) {
          const kind = world.templates[p.k].kind;
          idata.set([p.x, p.z, p.R, p.south ? p.H * v.rise : p.H, p.cos, p.sin, p.seed, p.fall, kind === 'cone' || kind === 'dome' ? 1 : 0, 0, 0, 0], o); o += INST; n++;
        }
      });
      if (!n) return;
      use('peak'); upload(n); gl.bindVertexArray(vPeak);
      for (const [gi, off, count] of calls) {
        const m = meshes[Math.floor(gi / 3)][gi % 3];
        instanceAt(off); gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, m.first, count); tris += (m.count / 3) * count;
      }
      X.stats.peaks = n; X.stats.tris = tris;
    }

    function drawSprites(v) {
      let n = 0, o = 0;
      const add = (x, y, z, w, h, cell, flip, sway, tx, tz, glow, foot) => {
        if (n >= 5900) return;
        idata.set([x, y, z, w, h, cell, flip, sway, tx, tz, glow, foot], o); o += INST; n++;
      };
      const far = v.mix > 0.5 ? 620 : 1300;
      for (const s of scenery.items) {
        const k = s.peak && s.peak.south ? v.rise : 1;
        if (k < 0.08) continue;
        const y = s.y * k;
        if (!v.pano) {
          if (Math.abs(s.x - v.pos[0]) > 700 || !visible(s.x, y + s.h * 0.5, s.z, s.h * 0.75)) continue;
          if (v.mix > 0.02 && Math.hypot(s.x - v.pos[0], s.z - v.pos[2]) > far) continue;
        }
        add(s.x, y, s.z, s.w * k, s.h * k, s.cell, s.flip, s.sway, s.tx, s.tz, s.glow, s.foot);
      }
      for (const m of scenery.movers) {
        const t = v.time * m.v + m.ph * 9, s = m.goose ? m.s + ((t + 210) % m.range) - m.range / 2 : m.s + (Math.abs(((t / m.range) % 2) - 1) - 0.5) * m.range * 0.5;
        const y = m.goose ? m.y + Math.sin(v.time * 0.7 + m.ph) * 0.8 : -0.35 + Math.sin(v.time * 0.9 + m.ph) * 0.22, x = -s;
        if (!v.pano && !visible(x, y + m.size * 0.5, m.z, m.size)) continue;
        const flap = m.goose ? 0.62 + 0.38 * Math.sin(v.time * 6 + m.ph * 3) : 1;
        add(x, y, m.z, m.size, m.size * flap, m.cell, 1, 0, x, m.goose ? m.z * 0.5 : m.z * 0.6, m.goose ? 0 : 0.9, 1);
      }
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
      let o = 0; for (const [, x, m, a] of list) { idata.set([x, m.y, m.z, m.w, m.h, m.seed, a, 0, 0, 0, 0, 0], o); o += INST; }
      use('mist'); quads(list.length);
    }

    function drawCrane(v) {
      const c = v.crane; if (!c) return;
      gl.bindVertexArray(vCrane);
      if (!craneReady) {
        craneReady = true;
        gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, c.data.byteLength, gl.DYNAMIC_DRAW);
        attr(0, 3, 36, 0); attr(1, 3, 36, 12); attr(2, 3, 36, 24);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ci); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, c.idx, gl.STATIC_DRAW);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, c.data);
      const u = use('crane'); gl.uniform1i(u.uTex, 3); gl.uniform2f(u.uState, v.ink, v.hurt);
      gl.uniform1f(u.uHull, 0); gl.drawElements(gl.TRIANGLES, c.idx.length, gl.UNSIGNED_SHORT, 0);
      gl.enable(gl.CULL_FACE); gl.cullFace(v.cull || gl.BACK);
      gl.uniform1f(u.uHull, c.scale * lerp(0.036, 0.020, v.mix)); gl.drawElements(gl.TRIANGLES, c.bodyCount, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.CULL_FACE);
    }

    X.frame = (v) => {
      if (!rt) return;
      v.w = rt.w; v.h = rt.h; v.px = X.px;
      setFrame(v); frustum(v.vp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, rt.ms); gl.viewport(0, 0, rt.w, rt.h);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.depthMask(false); use('back'); gl.bindVertexArray(vNone); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
      drawPeaks(v); drawSprites(v); drawCrane(v);

      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      drawMists(v);
      if (v.halo && v.halo.length) { idata.set(v.halo[0], 0); use('blot'); quads(1); }        // 鹤身四周略留白
      if (v.trail && v.trail.count > 3) {
        gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, v.trail.data, 0, v.trail.count * 7);
        use('trail'); gl.bindVertexArray(vTrail); gl.drawArrays(gl.TRIANGLE_STRIP, 0, v.trail.count);
      }
      if (v.rings.length) {
        let o = 0; for (const r of v.rings) { idata.set(r, o); o += INST; }
        const u = use('ring'); gl.uniform1i(u.uTex, 2);
        // 先透过山体淡淡地画一遍，再正常画
        gl.disable(gl.DEPTH_TEST); gl.uniform1f(u.uGhost, 1); quads(v.rings.length);
        gl.enable(gl.DEPTH_TEST); gl.uniform1f(u.uGhost, 0); quads(v.rings.length);
      }
      if (v.blots.length) { let o = 0; for (const b of v.blots) { idata.set(b, o); o += INST; } use('blot'); quads(v.blots.length); }

      resolve(rt);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, rt.w, rt.h);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, rt.tex);
      const u = use('post'); gl.uniform1i(u.uScene, 5); gl.uniform1i(u.uPaper, 4);
      gl.uniform4f(u.uFx, v.hurt, v.rush, v.dry, v.splash || 0); gl.uniform4f(u.uRect, 0, 0, rt.w, rt.h);
      gl.bindVertexArray(vNone); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    // 整卷缩图：横向正交、纵向保留透视，正是长卷“移步换景”的画法
    X.pano = (view, w, h, night, weight = 0) => {
      const L = world.L, x0 = 70, x1 = -(L + 110), out = document.createElement('canvas'); out.width = w; out.height = h;
      const ctx = out.getContext('2d'), px = h / 118;
      const parts = Math.ceil(w / 2048), t = target(Math.ceil(w / parts), h, X.samples);
      for (let i = 0; i < parts; i++) {
        const a = lerp(x1, x0, i / parts), b = lerp(x1, x0, (i + 1) / parts), mid = (a + b) / 2, n = night ? 1 : 0;
        const v = { ...view, pano: [1, mid, (b - a) / 2, weight], pal: FB.dayPalette(-mid), time: 0, mix: 0, night0: n, night1: n, px, w: t.w, h: t.h, fov: 24 * Math.PI / 180, rise: 0, wipe: { x: 0, y: 0, r: 0, edge: 1 } };
        setFrame(v);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.ms); gl.viewport(0, 0, t.w, t.h);
        gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.depthMask(false); use('back'); gl.bindVertexArray(vNone); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
        drawPeaks(v); if (h > 90) drawSprites(v);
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

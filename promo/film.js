// 放映台：不开界面、不走实时时钟，用游戏原来的规则与画面引擎，一帧一帧把镜头算出来。
// 每个镜头自成一段：换卷、摆位、空跑几秒，再开始录。随机数定了种子，重算多少遍都一样。
(function (g) {
  const FB = g.FB, M = FB.mat, { clamp, lerp, smooth, damp, wrapPi, rng } = FB.math;

  let rand = rng(1), clock = 0;
  Math.random = () => rand();
  performance.now = () => clock * 1000;

  // ---------- 片头与片尾用的一层纸 ----------
  // 在“落纸”这一步末尾多加几行：墨滴洇开现出山水（1），整幅换成白纸写字（2），满月化作白纸（3）
  const post = FB.shaders.post;
  post[1] = post[1].replace('in vec2 vN; out vec4 o;', 'uniform vec4 uFilm, uFilm2, uFilm3; uniform sampler2D uSheet;\nin vec2 vN; out vec4 o;')
    .replace('  o = vec4(c, 1.);\n}', `
  if (uFilm.x > .5) {
    float gr = pap.r - .5; vec3 blank = uPaperD.rgb*(1. + gr*mix(.13,.32,1.-dot(uPaperD.rgb,vec3(.333))))*(vec3(1.) - vec3(.050,.058,.075)*smoothstep(.5,2.1,rad));
    if (uFilm.x < 1.5) {                                              // 墨滴：墨心散开，淡墨走在前头，前沿是一圈渐隐的晕；里面先见墨线，再见淡墨
      vec2 q = (fc - uFilm.zw)/res.y; float d = length(q), R = max(uFilm.y, 1e-4), an = atan(q.y, q.x)*.15915494;
      vec2 w = vec2(texture(uNoise, q*1.1 + .11).r, texture(uNoise, q*1.1 + .57).r) - .5;
      float n1 = texture(uNoise, q*.62 + w*.10 + .13).r - .5, n2 = texture(uNoise, q*1.9 + w*.22 + .41).r - .5, n3 = texture(uNoise, q*5.7 + w*.5 + .77).r - .5, n4 = texture(uNoise, q*17. + .2).b - .5;
      float fib = texture(uNoise, vec2(an*9., d*.35 + .2)).r - .5, fine = texture(uNoise, vec2(an*34., d*.6 + .6)).r - .5;      // 纸的纤维：顺着它，墨走得快些
      float ed = n1*.62 + n2*.46 + n3*.26 + n4*.10 + (fib*.34 + fine*.20)*smoothstep(.0, .10, R);
      float soft = uFilm2.y + .13*R, f = R*(1. + ed*uFilm2.x) - d;       // 离前沿多远，里正外负；单位为画面高
      float wet = smoothstep(-.35*soft, soft, f), lum = dot(c, vec3(.333));
      float show = wet*smoothstep(0., 1., clamp(f/uFilm2.z, 0., 1.)*1.85 - .85*smoothstep(.10,.90,lum));
      float core = uFilm3.x*exp(-pow(d*(1. + ed*.7)/uFilm3.y, 2.)*1.2);                             // 墨心
      float veil = uFilm3.z*wet*(.62 + .9*n2 + .7*n1 + .3*n3)*mix(1., .45, smoothstep(0., 1.6*R, f));  // 淡墨
      float rim = uFilm2.w*exp(-pow((f - .45*soft)/(.55*soft), 2.))*(.55 + 1.5*n2 + .8*n3);           // 水线，若有若无
      vec4 dot_ = texture(uSheet, fc/res);                                                             // 溅开的几星墨
      c = mix(mix(blank, uInkD.rgb*.62, dot_.a*.92*(1. - wet)), c, show);
      c = mix(c, uInkD.rgb*.62, clamp(core + max(veil, 0.) + max(rim, 0.), 0., .97));
    } else {
      vec4 s = texture(uSheet, fc/res); vec3 w = mix(blank, (s.rgb/max(s.a,.004))*(1. + gr*.42), s.a);
      if (uFilm.x < 2.5) c = mix(c, w, uFilm.y);
      else { float d = length((fc - uFilm.zw)/res.y), n1 = texture(uNoise, (fc - uFilm.zw)/res.y*.42 + .3).r - .5, n2 = texture(uNoise, (fc - uFilm.zw)/res.y*1.7 + .62).r - .5; c = mix(c, w, smoothstep(uFilm.y + uFilm2.x, uFilm.y - uFilm2.x, d + n1*uFilm2.y + n2*uFilm2.w)*uFilm2.z); }
    }
  }
  o = vec4(c, 1.);
}`);
  if (!/uFilm\.x > \.5/.test(post[1])) throw new Error('落纸着色器改过，放映台要跟着改');
  { const c = FB.shaders.crane;
    c[1] = c[1].replace('o = vec4(mix(line, mistCol(n), uState.z*.6), 1.); return;', 'o = vec4(mix(mix(line, mistCol(n), uState.z*.6), vec3(.050,.058,.105), clamp(-uState.y, 0., 1.)), 1.); return;')
      .replace('uState.y*.55);', 'max(uState.y, 0.)*.55);').replace('  o = vec4(mix(c, mistCol(n), uState.z*.55), 1.);', '  o = vec4(mix(mix(c, mistCol(n), uState.z*.55), vec3(.050,.058,.105), clamp(-uState.y, 0., 1.)), 1.);');
    if ((c[1].match(/-uState\.y/g) || []).length !== 2) throw new Error('画鹤的着色器改过，放映台要跟着改'); }
  { const k = FB.shaders.back, old = 'dir.x/max(abs(dir.y), .4)*mix(300., 170., uMode.x)'; if (!k[1].includes(old)) throw new Error('天空的着色器改过，放映台要跟着改'); k[1] = k[1].replace(old, 'mix(dir.x/max(abs(dir.y), .4)*300., -200., uMode.x)');
    // 水天相接处蓄一层雾，远山的脚收进雾里，不留横线
    const disc = '  col = mix(col, disc, moonA);\n'; if (!k[1].includes(disc)) throw new Error('天空的着色器改过，放映台要跟着改'); k[1] = k[1].replace(disc, disc + '  if (el >= 0.) col = mix(col, mist, smoothstep(.034, 0., el)*uMode.x);\n'); }
  const progs = []; { const P = WebGL2RenderingContext.prototype, link = P.linkProgram; P.linkProgram = function (p) { progs.push(p); return link.call(this, p); }; }

  const trails = []; { const make = FB.createTrail; FB.createTrail = () => { const t = make(); trails.push(t); return t; }; }

  const canvas = document.querySelector('#scene'), stage = FB.createStage(canvas, { calm: false });
  if (!stage) throw new Error('没有 WebGL2');
  const { cam, renderer: R } = stage, gl = R.gl, postP = progs[Object.keys(FB.shaders).indexOf('post')];
  const at = (n) => gl.getUniformLocation(postP, n), U = { film: at('uFilm'), film2: at('uFilm2'), film3: at('uFilm3'), sheet: at('uSheet') };
  const sheet = document.createElement('canvas'), sheetTex = gl.createTexture(); let sheetNew = true;
  gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D, sheetTex);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.useProgram(postP); gl.uniform1i(U.sheet, 12);

  const val = (v, d) => (v === undefined || v === null || v === false ? d : typeof v === 'function' ? v(F.t, F) : v);
  const F = (g.FILM = { stage, cam, R, gl, sheet, shots: [], W: 0, H: 0, t: 0, G: null, world: null, shot: null });

  // ---------- 逐帧参数：月亮大小等引擎不对外的量，在上传前改 ----------
  const sub = gl.bufferSubData.bind(gl);
  gl.bufferSubData = (target, off, data, ...more) => { if (target === gl.UNIFORM_BUFFER && F.uni) F.uni(data); return sub(target, off, data, ...more); };

  // ---------- 鹤的大小、笔迹的粗细 ----------
  { const c = stage.crane, up = c.update; c.update = (dt, k, scale, ...a) => up(dt, k, scale * val(F.shot && F.shot.size, 1), ...a); const t = trails[0], go = t.update; t.update = (dt, G, tail, gap, cam, tier, ...a) => go(dt, F.shot && F.shot.ink ? { ...G, ink: val(F.shot.ink, 1) } : G, tail, gap * val(F.shot && F.shot.fat, 1), cam, F.shot && F.shot.tier !== undefined ? F.shot.tier : tier, ...a); }
  F.trail = trails[0];

  // ---------- 机位 ----------
  F.aim = (o) => {
    if (!o) return;
    const pos = o.pos, fwd = M.norm(o.fwd || M.sub(o.look, pos)), fov = o.fov * Math.PI / 180, roll = o.roll || 0;
    const side = M.norm(M.cross(fwd, o.up || [0, 1, 0])), up = M.cross(side, fwd), upv = up.map((v, i) => v * Math.cos(roll) + side[i] * Math.sin(roll));
    cam.pos = pos; cam.fwd = fwd; cam.fov = fov; cam.mix = o.mix ?? 1; cam.near = o.near || 0.6; cam.x = pos[0];
    const v = M.view(pos, fwd, upv), P = M.perspective(fov, F.W / F.H, cam.near, 4200); cam.right = v.right; cam.up = v.up;
    if (o.shift) { P[8] -= o.shift[0]; P[9] -= o.shift[1]; }
    cam.vp = M.mul(P, v.m); cam.inv = M.invert(cam.vp);
  };
  const move = cam.update;
  cam.update = (...a) => { move(...a); if (F.shot && F.shot.camera) F.aim(F.shot.camera(F.t, F.G, F)); };

  // ---------- 崖松 ----------
  // 崖松是始终面朝镜头的贴片，伸向左还是向右按侧看长卷定死；镜头转进峡谷，松梢就会插进岩壁，被岩面齐齐切断。
  // 入画的镜头里按当时的视线重摆：根钉在岩面上，朝崖外伸；正对镜头的崖面照长卷的规矩不长松
  const load = R.load; R.load = (w, sc) => { F.scenery = sc; return load(w, sc); };
  const pines = () => {
    const rx = cam.right[0], rz = cam.right[2], len = Math.hypot(rx, rz) || 1, m = smooth(0.30, 0.80, cam.mix), free = m > 0.5, turn = Math.abs(2 * m - 1);      // 换视角的途中先收起，再从新的一侧长出来
    for (const q of F.scenery.items) {
      if (q.cell !== FB.CELLS.cliffPine) continue;
      if (!q.root) { const x = q.x - q.flip * q.w * 0.42, [ax, az] = F.world.axis(q.peak, q.foot), d = Math.hypot(x - ax, q.z - az) || 1; q.root = { x, z: q.z, w: q.w, h: q.h, flip: q.flip, nx: (x - ax) / d, nz: (q.z - az) / d }; }
      const o = q.root, k = free ? (o.nx * rx + o.nz * rz) / len : 0, side = free ? (k < 0 ? -1 : 1) : o.flip, grow = turn * (free ? smooth(0.30, 0.50, Math.abs(k)) : 1), reach = side * o.w * grow * 0.42;
      q.flip = side; q.w = o.w * grow; q.h = o.h * grow; q.x = o.x + (free ? (rx / len) * reach : reach); q.z = o.z + (free ? (rz / len) * reach : 0);
    }
  };

  // ---------- 溅墨与圈 ----------
  // 游戏里的溅墨是给远处的长卷视角配的，近景里一点就有翅膀大。收成细点，飞近镜头也不再变大，只顺着飞的方向略拉长
  const seen = new Map();
  const spatter = (blots) => {
    const now = new Map();
    for (const p of blots) {
      if (p[4] > 1) continue;
      const d = M.sub([p[0], p[1], p[2]], cam.pos), z = Math.max(0.5, M.dot(d, cam.fwd)), at = [M.dot(d, cam.right) / z, M.dot(d, cam.up) / z], key = p[6], was = seen.get(key);      // 墨点的转角各不相同又不变，拿来认人
      const v = was ? [at[0] - was[0], at[1] - was[1]] : at, go = Math.hypot(v[0], v[1]), size = Math.min(p[3] * 0.42, z * 0.019);
      now.set(key, at); p[3] = size; p[7] = was ? clamp(((go * z) / size) * 0.30, 0, 0.9) : 0; p[6] = Math.atan2(v[1], v[0]);
    }
    seen.clear(); for (const [k, v] of now) seen.set(k, v);
  };
  // 圈是立在空中的一张平面，镜头擦着它飞过的那一帧会铺满整幅画：贴近时先化开
  const melt = (rings) => { for (const r of rings) r[7] *= smooth(1.5, 9, M.dot(M.sub([r[0], r[1], r[2]], cam.pos), cam.fwd)); };

  // ---------- 一帧画什么 ----------
  // 牵丝、题签、标记都是给玩家看的，片子里一概不画；字圈只留镜头点名要的那几个
  const frame = R.frame;
  R.frame = (v) => {
    const s = F.shot, keep = new Set(s.glyphs || []);
    const ok = (r) => (r[4] >= 0 ? keep.has(r[4]) : true), mine = new Set();
    v.rings = v.rings.filter((r) => { if (r[4] >= 0) { const y = ok(r); if (!y) mine.add(r[0] + ':' + r[2]); return y; } return true; }).filter((r) => !(r[4] === -1 && r[8] === 0 && r[5] === 1 && mine.has(r[0] + ':' + r[2])));
    v.near = v.near.filter(ok); v.labels = [];
    if (!s.thread) v.ride = null; if (!s.wind) v.wind = null;
    v.goal = null;                                                                          // 游戏里鹤挡住下一个字时会变透，好让玩家看见目标；片子里鹤始终是实的
    v.dry = 0; if (s.splash) spatter(v.blots); else for (const p of v.blots) if (p[4] === 0) p[3] *= 0.42;      // 疾飞甩出的墨点，近景里收小
    melt(v.rings);
    if (s.edit) s.edit(v, F.t, F);
    pines();
    gl.useProgram(postP); const f = v.film || [0, 0, 0, 0]; gl.uniform4f(U.film, f[0], f[1], f[2], f[3]); gl.uniform4f(U.film2, ...(v.film2 || [0, 0, 1, 1])); gl.uniform4f(U.film3, ...(v.film3 || [0, 0, 0, 0]));
    if (sheetNew && sheet.width) { gl.activeTexture(gl.TEXTURE12); gl.bindTexture(gl.TEXTURE_2D, sheetTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); sheetNew = false; }
    frame(v);
  };
  F.sheetDirty = () => { sheetNew = true; };

  // ---------- 按路线飞 ----------
  // 路线是一串点，用平滑曲线穿过；速度、朝向、俯仰、侧倾都由路线自己算出来
  F.rail = (pts) => {
    const n = pts.length, P = (i) => pts[clamp(i, 0, n - 1)], at = (u) => {
      const k = clamp(Math.floor(u), 0, n - 2), t = u - k, [a, b, c, d] = [P(k - 1), P(k), P(k + 1), P(k + 2)];
      return [0, 1, 2].map((q) => { const A = k ? a[q] : 2 * b[q] - c[q], D = k < n - 2 ? d[q] : 2 * c[q] - b[q]; return 0.5 * (2 * b[q] + (c[q] - A) * t + (2 * A - 5 * b[q] + 4 * c[q] - D) * t * t + (3 * b[q] - A - 3 * c[q] + D) * t ** 3); });
    };
    const S = 60, tab = [0]; let last = at(0);
    for (let i = 1; i <= (n - 1) * S; i++) { const p = at(i / S); tab.push(tab[i - 1] + Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2])); last = p; }
    const len = tab[tab.length - 1];
    return { len, at: (d) => { if (d <= 0 || d >= len) { const a = at(d <= 0 ? 0 : n - 1 - 1e-6), b = at(d <= 0 ? 0.01 : n - 1.01), k = (d <= 0 ? d : d - len) / Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), s = d <= 0 ? -1 : 1; return a.map((v, i) => v + (v - b[i]) * k * (s > 0 ? 1 : -1)); } let lo = 0, hi = tab.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] <= d) lo = m; else hi = m; } return at((lo + (d - tab[lo]) / (tab[hi] - tab[lo] || 1)) / S); } };
  };
  // 把鹤放到路线上：dist(t) 为走过的路程
  F.ride = (rail, dist, o = {}) => {
    let turn = 0, roll = 0, was = null;
    // 节点处的曲率会跳，取前后一小段的加权平均，弯就圆了
    const W = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => [i * 3, Math.exp(-((i * 3) ** 2) / 60)]), sum = W.reduce((a, q) => a + q[1], 0), on = (d) => { const p = [0, 0, 0]; for (const [k, w] of W) { const q = rail.at(d + k); for (let i = 0; i < 3; i++) p[i] += (q[i] * w) / sum; } return p; };
    return (t, G, dt) => {
      const c = G.crane, h = 1 / 120, d0 = dist(t), a = on(dist(t - h)), b = on(dist(t + h)), p = on(d0), v = a.map((k, i) => (b[i] - k) / (2 * h));
      const flat = Math.hypot(v[0], v[2]), yaw = flat > 0.01 ? Math.atan2(-v[2], -v[0]) : c.yaw, sp = Math.hypot(...v), rate = was === null || dt <= 0 ? 0 : wrapPi(yaw - was) / dt; was = yaw;
      turn = damp(turn, clamp(rate, -2.4, 2.4), 7, dt); roll = damp(roll, clamp(turn * (o.bank ?? 0.85), -1.25, 1.25), 7, dt);
      Object.assign(c, { x: p[0], y: p[1], z: p[2], vx: v[0], vy: v[1], vz: v[2], yaw, pitch: Math.atan2(v[1], Math.max(4, flat)), roll: roll + (o.roll ? o.roll(t) : 0), turn, speed: sp, climb: 0, dir: 1, boost: o.boost ? !!o.boost(t) : false });
      Object.assign(G.focus, { x: p[0], y: p[1], z: p[2] });
    };
  };

  // 设色表直接写：fn(s) 给出沿卷每一处的深浅
  const row = new Float32Array(512); F.tint = (fn) => { for (let i = 0; i < 512; i++) row[i] = clamp(fn(R.span[0] + ((i + 0.5) / 512) * R.span[1]), 0, 1); R.tint(row); };

  // ---------- 开镜 ----------
  const worlds = {};
  F.worldOf = (id) => worlds[id] || (worlds[id] = FB.createWorld({ scroll: FB.scrolls.find((q) => q.id === id) }));
  F.dress = (key, id, change) => worlds[key] || (worlds[key] = FB.createWorld({ scroll: { ...FB.scrolls.find((q) => q.id === id), ...change(FB.scrolls.find((q) => q.id === id)) } }));
  F.resize = (w, h) => { F.W = w; F.H = h; canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; Object.assign(R, { scale: 1, fine: 1 }); stage.resize(w, h, 1, null); sheet.width = w; sheet.height = h; sheetNew = true; };
  F.open = (id) => {
    const s = F.shots.find((q) => q.id === id); if (!s) throw new Error('没有这个镜头：' + id);
    F.shot = null; F.uni = null; rand = rng(s.seed || 7); clock = 100; F.t = 0;
    const world = s.world ? s.world(F) : F.worldOf(s.scroll);
    if (F.world !== world) { stage.load(world); F.world = world; } else stage.clear();
    const G = (F.G = FB.createGame(world, {})); G.start(); G.night = !!s.night; G.takeEvents(); stage.clear(G); stage.wipeTo(G.night); stage.setInk(null); stage.fillTint(s.tint || 0);
    G.learned = { mode: 1, night: 1, boost: 1, circle: 1, lamp: 1, wind: 1, dive: 1, bell: 1 };
    F.shot = s; F.keep = {}; F.bad = { crane: 12, cam: 12, hidden: 0, out: 0 }; F.t = -(s.pre || 0); if (s.setup) s.setup(G, F);
    const n = Math.round((s.pre || 0) * 60); for (let i = 0; i < n; i++) step();
    F.t = 0; F.n = 0; F.bad = { crane: 12, cam: 12, hidden: 0, out: 0 };
    return { frames: Math.round(s.dur * 60) };
  };
  function step() {
    const s = F.shot, G = F.G, dt = 1 / 60; F.t += dt; clock += dt;
    const beat = s.warp === false ? dt : stage.warp(dt);
    if (s.fly) { G.time += beat; G.rise = val(s.rise, G.mode === 'free' ? 1 : 0); s.fly(F.t, G, beat, F); }
    else G.step(beat, s.pilot ? s.pilot(G, F.t, F) : { x: 0, y: 0, boost: false });
    if (s.tick) s.tick(F.t, G, beat, F);
    for (const e of G.takeEvents()) { if (F.t > 0) (F.log = F.log || []).push([+F.t.toFixed(3), e.type, e.i ?? '']); stage.handle(e, G); if (s.on) s.on(e, G, F); }
    stage.update(beat, G, { top: 0, bottom: 0 });
    if (F.t > 0 && F.t <= s.dur) watch(G);
  }
  // 场记：鹤与镜头各离山多近，鹤有没有被山挡住。只记数，不改画面
  const room = (x, y, z, rise) => { let k = 0; for (const m of [0.5, 2, 4, 6, 8, 12]) { if (F.world.hit(x, y, z, m, rise)) break; k = m; } return k; };
  function watch(G) {
    const c = G.crane, b = F.bad, p = cam.pos; b.crane = Math.min(b.crane, room(c.x, c.y, c.z, G.rise)); b.cam = Math.min(b.cam, room(...p, G.rise));
    let hid = false; for (let i = 1; i < 24 && !hid; i++) { const t = i / 24; hid = !!F.world.hit(lerp(p[0], c.x, t), lerp(p[1], c.y, t), lerp(p[2], c.z, t), 0, G.rise); } if (hid) b.hidden++;
    const q = cam.project(c.x, c.y, c.z); if (q.behind || q.x < 0 || q.x > F.W || q.y < 0 || q.y > F.H) b.out++;
  }
  F.step = step;
  F.draw = () => { stage.draw(F.G); };

  // 把一只鹤投到纸面上，填成一片影子。落影与朱印都用它
  F.shade = (ctx, c, map = (x, y) => [x, y], kinds = null) => {
    const d = c.data, n = d.length / c.count, P = new Float32Array(c.count * 2), m = cam.vp;
    for (let i = 0; i < c.count; i++) { const x = d[i * n], y = d[i * n + 1], z = d[i * n + 2], w = m[3] * x + m[7] * y + m[11] * z + m[15], q = map(((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * F.W, (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * F.H); P[i * 2] = q[0]; P[i * 2 + 1] = q[1]; }
    ctx.beginPath(); for (let i = 0; i < c.idx.length; i += 3) { if (kinds && !kinds.includes(d[c.idx[i] * n + 8])) continue; const [a, b, e] = [c.idx[i] * 2, c.idx[i + 1] * 2, c.idx[i + 2] * 2], turn = (P[b] - P[a]) * (P[e + 1] - P[a + 1]) - (P[b + 1] - P[a + 1]) * (P[e] - P[a]); if (Math.abs(turn) < 0.02) continue; const [u, v] = turn > 0 ? [b, e] : [e, b]; ctx.moveTo(P[a], P[a + 1]); ctx.lineTo(P[u], P[u + 1]); ctx.lineTo(P[v], P[v + 1]); ctx.closePath(); }
    ctx.fill('nonzero');
  };

  // 摆好姿势的一只鹤：两翅平展，头朝 yaw
  F.pose = (at, yaw, scale) => { const c = FB.createCrane(true); c.phase = Math.PI; c.amp = 0.10; c.update(0, { x: at[0], y: at[1], z: at[2], yaw, pitch: 0, roll: 0, turn: 0, vx: 0, vy: 0, vz: 0, speed: 0, boost: false }, scale, 0, cam.pos); return c; };

  // ---------- 取画 ----------
  let buf = null;
  F.grab = () => { const n = F.W * F.H * 4; if (!buf || buf.length !== n) buf = new Uint8Array(n); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, F.W, F.H, gl.RGBA, gl.UNSIGNED_BYTE, buf); return buf; };
  // 走 n 帧，每 every 帧画一张送出去
  F.run = async (n, every = 1, first = 0) => {
    let sent = null, count = 0, t0 = Date.now();
    for (let i = 0; i < n; i++) {
      if (i > 0 || F.n > 0) step(); F.n++;
      if (i < first || (i - first) % every) continue;
      F.draw(); const px = F.grab(); if (sent) await sent;
      sent = fetch('/sink', { method: 'POST', body: px.slice() }).then((r) => { if (!r.ok) throw new Error('送画失败'); }); count++;
    }
    if (sent) await sent; return { count, ms: Date.now() - t0 };
  };
  F.err = () => gl.getError();
})(globalThis);

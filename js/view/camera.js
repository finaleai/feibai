// 机位。展卷时用长焦从南岸平视，几乎没有透视，像在看一张画；
// 入画时绕着鹤转到身后并拉近，平面随之变成有纵深的山谷。
(function (g) {
  const FB = g.FB || (g.FB = {});
  const { clamp, lerp, smooth, damp, wrapPi } = FB.math, M = FB.mat;
  const RAD = Math.PI / 180, SC = FB.SCROLL_CAM;

  FB.createCamera = function () {
    let world = null;
    const C = { pos: [0, SC.y, SC.z], fwd: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0], fov: 24 * RAD, t: 0, mix: 0, shake: 0, kick: 0, heat: 0, near: 20, vp: null, inv: null, x: 40, w: 1, h: 1 };
    let lead = 27, yaw = 0, pitch = 0, wide = 0, lift = 0, sway = 0, last = 'title';

    C.load = (w) => { world = w; };
    C.reset = (G) => { yaw = G.crane.yaw; pitch = 0; lift = 0; };
    C.snap = () => { C.t = C.mix = 0; C.shake = C.kick = C.heat = 0; lift = 0; sway = 0; };
    // insets: 画心上下被裱边遮住的像素，画面据此上移，主体始终落在看得见的正中
    C.update = (dt, G, w, h, calm, insets) => {
      const k = G.crane, f = G.phase === 'fly' ? G.focus : k, aspect = w / h;             // 画圈时鹤绕着走，镜头仍跟着圈外那条平直的路
      const c = { x: f.x, y: f.y, z: f.z, vx: G.loop ? -k.speed * G.loop.dir : k.vx, yaw: k.yaw, pitch: G.loop && G.mode === 'scroll' ? 0 : k.pitch, roll: G.loop ? k.turn * 0.72 : k.roll, boost: k.boost };
      // 越快，镜头让得越开、看得越远
      C.heat = damp(C.heat, G.phase === 'fly' && !calm ? clamp((k.speed - 30) / 48, 0, 1) : 0, 1.8, dt); C.kick = damp(C.kick, 0, 7, dt);
      C.w = w; C.h = h;
      if (G.phase !== last) { if (last === 'title') lead = C.x - c.x; last = G.phase; }

      // 展卷机位
      const goal = G.phase === 'title' ? 27 : G.phase === 'done' ? -58 : c.vx > 8 ? 24 : -27 - 11 * C.heat;
      lead = damp(lead, goal, G.phase === 'done' ? 0.9 : 1.3, dt);
      sway = damp(sway, (c.y - 55) * 0.10, 1.6, dt);
      const half = Math.max(Math.tan(12 * RAD), 66 / (SC.z * aspect)) * (1 + 0.13 * C.heat) * (1 - 0.035 * C.kick);      // 窄屏放宽视角，保证横向够看
      const over = half / Math.tan(12 * RAD);
      C.x = c.x + lead; C.y = SC.y + sway;
      const A = [C.x - c.x, SC.y + sway - c.y, SC.z - c.z];
      const At = [C.x - c.x, 46 + sway * 0.8 + (over - 1) * 24 - c.y, -c.z];

      // 入画机位：只让转角滞后，位置不滞后，疾飞时鹤也不会脱框
      yaw += wrapPi(c.yaw - yaw) * (1 - Math.exp(-(3.4 + 2 * Math.max(0, Math.abs(k.turn) - 1.5)) * dt)); yaw = wrapPi(yaw);      // 急弯时镜头跟得更紧，免得要取的字甩出画外
      pitch = damp(pitch, c.pitch, 3, dt);
      wide = damp(wide, c.boost ? 1 : 0, 2.6, dt);
      const p1 = pitch * 0.62, ch = Math.cos(p1), dir = [-Math.cos(yaw) * ch, Math.sin(p1), -Math.sin(yaw) * ch];
      const back = 17.5 - wide * 2, B = [-dir[0] * back, -dir[1] * back + 5.4, -dir[2] * back];
      let need = 0;
      for (let k = 0; k < 7 && world.hit(c.x + B[0], c.y + B[1] + need, c.z + B[2], 3, G.rise); k++) need += 3;
      lift = damp(lift, need, need > lift ? 9 : 2, dt); B[1] += lift;
      if (c.y + B[1] < 3.2) B[1] = 3.2 - c.y;
      const Bt = [dir[0] * 24, dir[1] * 24 + 1.6, dir[2] * 24];

      C.t = clamp(C.t + (G.mode === 'free' ? dt : -dt) / (calm ? 0.5 : 1.7), 0, 1);
      const e = (C.mix = C.t * C.t * C.t * (C.t * (C.t * 6 - 15) + 10));
      const sph = (v) => { const r = Math.hypot(...v); return [r, Math.atan2(v[2], v[0]), Math.asin(clamp(v[1] / r, -1, 1))]; };
      const a = sph(A), b = sph(B);
      const r = Math.exp(lerp(Math.log(a[0]), Math.log(b[0]), e)), az = a[1] + wrapPi(b[1] - a[1]) * smooth(0, 0.92, e), el = lerp(a[2], b[2], e) + Math.sin(e * Math.PI) * 0.16;
      const off = e <= 0 ? A : e >= 1 ? B : [r * Math.cos(el) * Math.cos(az), r * Math.sin(el), r * Math.cos(el) * Math.sin(az)];
      const te = smooth(0, 0.8, e), tgt = [lerp(At[0], Bt[0], te), lerp(At[1], Bt[1], te), lerp(At[2], Bt[2], te)];

      C.shake = damp(C.shake, 0, 5.5, dt);
      const amp = calm ? 0 : C.shake * lerp(3.2, 0.7, e), ts = performance.now() / 1000;
      C.pos = [c.x + off[0], c.y + off[1], c.z + off[2]];
      C.fwd = M.norm(M.sub(tgt, off));
      const tilt = -c.roll * 0.32 * e;
      const side = M.norm(M.cross(C.fwd, [0, 1, 0]));
      const upv = M.norm([side[0] * -Math.sin(tilt), Math.cos(tilt), side[2] * -Math.sin(tilt)]);
      C.pos = C.pos.map((v, i) => v + side[i] * Math.sin(ts * 47) * amp + (i === 1 ? Math.cos(ts * 39) * amp : 0));
      C.fov = 2 * Math.atan(lerp(half, Math.tan(((aspect < 1 ? 74 : 58) + wide * 7 + C.heat * 8 - C.kick * 2.5) * RAD * 0.5), e));
      C.near = lerp(24, 0.6, smooth(0, 0.7, e));
      const v = M.view(C.pos, C.fwd, upv);
      C.right = v.right; C.up = v.up;
      const P = M.perspective(C.fov, aspect, C.near, 4200);
      if (insets) P[9] -= ((insets.bottom - insets.top) / h);
      C.vp = M.mul(P, v.m);
      C.inv = M.invert(C.vp);
    };

    // 世界坐标 → 画布像素；behind 表示在镜头背后
    C.project = (x, y, z) => {
      const m = C.vp, w = m[3] * x + m[7] * y + m[11] * z + m[15];
      const X = (m[0] * x + m[4] * y + m[8] * z + m[12]) / Math.abs(w || 1e-6), Y = (m[1] * x + m[5] * y + m[9] * z + m[13]) / Math.abs(w || 1e-6);
      return { x: (X * 0.5 + 0.5) * C.w, y: (0.5 - Y * 0.5) * C.h, behind: w <= 0 };
    };

    // 横卷展开图用的固定机位
    C.panoView = () => {
      const pos = [0, SC.y, SC.z], fwd = M.norm([0, 46 - SC.y, -SC.z]), v = M.view(pos, fwd, [0, 1, 0]);
      const vp = M.mul(M.perspective(24 * RAD, 1, 24, 4200), v.m);
      return { pos, vp, inv: M.invert(vp), right: v.right, up: v.up };
    };
    return C;
  };
})(globalThis);

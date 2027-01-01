// 着色器。墨色 = 纸与墨按浓度相混；浓度来自三件事：离得多远、离山脚多高、笔意（轮廓与皴）。
// 昼夜不是全屏滤镜：每个像素各有自己的“夜”值，切换时像墨在纸上洇开。
(function (g) {
  const FB = g.FB || (g.FB = {});

  const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
layout(std140) uniform Frame {
  mat4 uVP; mat4 uInv;
  vec4 uCam;      // xyz 机位, w 时间
  vec4 uWipe;     // 洇染中心(px), 半径, 软边
  vec4 uMode;     // x 入画程度, y 昼夜起, z 昼夜止, w 像素比
  vec4 uPano;     // x 是否横卷展开图, y 中心 x, z 半宽, w 墨色加重
  vec4 uFog;      // x 展卷墨阶长度, y 入画墨阶长度, z 近处不淡化的距离, w 显现程度
  vec4 uPaperD; vec4 uMistD; vec4 uWarmD; vec4 uInkD; vec4 uFarD;   // 昼
  vec4 uLight; vec4 uMoon;                                          // 光向; 月向与角半径
  vec4 uRight; vec4 uUp;                                            // 相机右、上
  vec4 uTop; vec4 uMid; vec4 uFoot; vec4 uLeaf; vec4 uSky;          // 设色：峰顶、山腰、山脚、树叶、云（a 为浓度）
  vec4 uSpan;                                                       // x 卷首 s, y 1/全长, z 积雪, w 笔势
  vec4 uTopN; vec4 uMistN; vec4 uInkN; vec4 uFarN;                  // 夜：天、雾、近影、远影，各卷不同
  vec4 uPenD; vec4 uPenN;                                           // 尾迹的墨色：昼、夜；uPenD.a 为 1 时五色流转
};
uniform sampler2D uNoise, uTint;
#define TOPN uTopN.rgb
#define MISTN uMistN.rgb
#define INKN uInkN.rgb
#define FARN uFarN.rgb
// 泥金、泥银、朱砂与灯火，各卷共用
const vec3 GOLD = vec3(.890,.690,.315), SILVER = vec3(.560,.590,.660), CINN = vec3(.745,.205,.140), LAMP = vec3(1.,.740,.390);
// 尾迹的颜色。五色墨：石青、石绿、藤黄、朱砂、胭脂，沿行程 u 依次化开
vec3 penCol(float u, float n){
  if (uPenD.a < .5) return mix(uPenD.rgb, uPenN.rgb, n);
  const vec3 P[5] = vec3[5](vec3(.09,.30,.56), vec3(.10,.44,.35), vec3(.78,.55,.13), vec3(.75,.21,.12), vec3(.62,.15,.33));
  const vec3 Q[5] = vec3[5](vec3(.42,.59,.80), vec3(.43,.71,.60), vec3(.93,.76,.42), vec3(.90,.45,.31), vec3(.83,.48,.57));
  float k = fract(u)*5., t = smoothstep(.15,.85,fract(k)); int i = int(k), j = (i+1)%5;
  return mix(mix(P[i], P[j], t), mix(Q[i], Q[j], t), n);
}
`;
  const NIGHT = `
// 沿卷的一维表：r 设色深浅, g 江面半宽
vec4 along(float x){ return texture(uTint, vec2((-x - uSpan.x)*uSpan.y, .5)); }
float tintAt(float x, float e){ return smoothstep(e*.8, e*.8 + .35, along(x).r*1.15); }   // e 是噪声：颜色像在纸上洇开，边缘参差
float nightAt(vec2 fc){
  if (uPano.x > .5) return uMode.z;
  if (uMode.y == uMode.z) return uMode.z;
  vec2 q = fc / uMode.w;
  float e = texture(uNoise, q/760.).r*.62 + texture(uNoise, q/210.).r*.38;
  float k = smoothstep(uWipe.z + uWipe.w, uWipe.z - uWipe.w, distance(fc, uWipe.xy) + (e-.5)*uWipe.w*3.6);
  return mix(uMode.y, uMode.z, k);
}
vec3 mistCol(float n){ return mix(uMistD.rgb, MISTN, n); }
vec3 inkCol(float farn, float n){ return mix(mix(uInkD.rgb, uFarD.rgb, farn), mix(INKN, FARN, farn), n); }
`;
  // 墨分五色：以整座山为单位取一个墨阶，层与层才分得开
  const TONE = `
vec2 toneAt(vec2 c, vec3 w){
  float ds = max(0., -c.y);
  float ts = mix(1., .80, smoothstep(12., 62., ds)) * exp(-ds / uFog.x);
  float df = max(0., distance(c, uCam.xz)*.72 + distance(w.xz, uCam.xz)*.28 - uFog.z);
  float t = mix(ts, exp(-df / uFog.y), uMode.x);
  return vec2(t, 1. - t);
}
vec4 project(vec3 p){
  if (uPano.x > .5) { vec4 q = uVP * vec4(uCam.x, p.yz, 1.); q.x = (p.x - uPano.y)/uPano.z * q.w; return q; }
  return uVP * vec4(p, 1.);
}
`;

  const S = (FB.shaders = {});

  // ---------- 天、远山、江面（一张全屏三角形） ----------
  S.back = [COMMON + `out vec2 vN; void main(){ vec2 p = vec2(gl_VertexID==1 ? 3. : -1., gl_VertexID==2 ? 3. : -1.); vN = p; gl_Position = vec4(p, .99999, 1.); }`,
  COMMON + NIGHT + `
in vec2 vN; out vec4 o;
const float LD[5] = float[5](3800., 2700., 1900., 1350., 960.);
const float LT[5] = float[5](.055, .075, .10, .13, .165);
vec3 sky(vec2 dir, float el, float n, vec3 mist, float tn, out float cloud){
  float az = atan(dir.y, -dir.x);
  float c1 = texture(uNoise, vec2(az*.42 + uCam.w*.0010, el*1.25)).r;
  float c2 = texture(uNoise, vec2(az*1.30 - uCam.w*.0016, el*4.2 + .3)).r;
  cloud = smoothstep(.40, .74, c1*.62 + c2*.46);
  vec3 top = mix(uPaperD.rgb, TOPN, n);
  vec3 c = mix(mist, top, smoothstep(.015, mix(.20,.46,uMode.x), el + (c1-.5)*.10));
  float band = smoothstep(-.01,.05,el) * smoothstep(mix(.20,.40,uMode.x), .05, el);
  c = mix(c, uWarmD.rgb, band*(.30+.70*cloud)*uWarmD.a*(1.-n));
  c = mix(c, mist, cloud*mix(.55,.30,n)*smoothstep(.03,.16,el));
  // 彩云：写成之处，云也有了颜色
  float hue = texture(uNoise, vec2(az*.8 + 3.1, el*3.1 - uCam.w*.0012)).r;
  c = mix(c, mix(uSky.rgb, mix(uMid.rgb, vec3(1.), .55), smoothstep(.42,.72,hue)), tn*uSky.a*(1.-n)*(.18 + .72*cloud)*smoothstep(-.02,.09,el));
  c += (GOLD*.16 + uTop.rgb*.10)*cloud*tn*n*smoothstep(.02,.12,el);
  return c;
}
float ridge(vec2 p, float L, float s, float up, out float r){
  r = textureLod(uNoise, p/(L*.95) + s*.37, 0.).r;
  float r2 = textureLod(uNoise, p/(L*.26) + s*.71, 0.).r, big = textureLod(uNoise, p/(L*3.1) + s*.19, 0.).r;
  return up*((.012 + .135*pow(r, 1.5)*(.55+.9*big)) + .020*(r2-.5));
}
void main(){
  float n = nightAt(gl_FragCoord.xy);
  vec3 cam = uCam.xyz; vec2 q = vN;
  if (uPano.x > .5) { cam.x = uPano.y + q.x*uPano.z; q.x = 0.; }
  vec4 f = uInv * vec4(q, 1., 1.);
  vec3 rd = normalize(f.xyz/f.w - uCam.xyz);
  float hl = length(rd.xz); vec2 dir = rd.xz/hl; float el = rd.y/hl;
  vec3 mist = mistCol(n); float cloud;
  float tn = tintAt(cam.x + dir.x/max(abs(dir.y), .4)*mix(300., 170., uMode.x), texture(uNoise, vec2(cam.x*.001 + dir.x*.9, el*1.7)).r);
  vec3 col = sky(dir, max(el, 0.), n, mist, tn, cloud);

  // 月与洒金
  float mk = dot(rd, uMoon.xyz), moonA = 0., lid = 0., mel = uMoon.y/length(uMoon.xz); vec3 disc = vec3(0.);
  if (n > .001 && mk > 0.) {
    vec2 md = vec2(dot(rd, normalize(vec3(-uMoon.z,0.,uMoon.x))), dot(rd, vec3(0,1,0)) - uMoon.y*mk) / mk;
    float d = length(md) / uMoon.w;
    float halo = exp(-max(d-1.,0.)*1.15)*.34 + exp(-max(d-1.,0.)*.30)*.16;
    col += vec3(.62,.66,.62)*halo*n*(1.-.45*cloud);
    float face = texture(uNoise, md/uMoon.w*.16 + .37).r;
    disc = mix(vec3(.80,.76,.64), vec3(1.,.97,.86), smoothstep(.25,.62,face));
    moonA = smoothstep(1.02,.965,d)*n*(1.-.55*cloud); lid = exp(-pow(md.x/.10, 2.))*n;
  }
  if (n > .001 && el > 0.) {
    vec2 sp = vec2(atan(dir.y,-dir.x), el) * mix(9., 4.2, uMode.x);
    float cell = texture(uNoise, sp).a, pick = texture(uNoise, sp*.31+.5).b;
    col += GOLD * smoothstep(.90,.985,cell)*smoothstep(.60,.80,pick)*smoothstep(.03,.12,el)*.75*n*(1.-.7*cloud);
  }

  // 远山：越远越淡，山脚化入雾
  float aa = fwidth(el)*1.1 + 1e-5, up = mix(1., 1.55, uMode.x);
  if (el > -.02) for (int i=0;i<5;i++) {
    float L = LD[i], s = float(i);
    vec2 p = cam.xz + dir*L; float r, top = ridge(p, L, s, up, r);
    if (lid > .01) { float r0; top -= lid*max(0., ridge(cam.xz + normalize(uMoon.xz)*L, L, s, up, r0) - mel + uMoon.w*.25); }      // 月亮近旁，远山整体压低，让出上半边
    float ins = smoothstep(-aa, aa, top - el); moonA *= 1. - ins;
    float gr = smoothstep(top - up*(.052+.05*r), top, el);
    float t = LT[i]*(1. + .5*uPano.w);
    vec3 ink = mix(inkCol(1. - s*.10, n), uTop.rgb*mix(vec3(1.), vec3(.34,.44,.56), n), tn*.72); t *= 1. + tn*.75;
    col = mix(col, mist, ins*(1.-gr)*.82);
    col = mix(col, ink, ins*gr*mix(t, t*2.6, n));
  }
  col = mix(col, disc, moonA);

  // 江面：留白，只勾几笔水纹
  if (el < 0.) {
    float dist = cam.y / -el; vec2 p = cam.xz + dir*dist;
    vec4 al = along(p.x); float wide = al.g*200.;
    float river = smoothstep(wide*1.25, wide*.55, abs(p.y - 7.*sin(p.x*.005)));
    float sx = texture(uNoise, vec2(p.y*.026 + .1*sin(p.x*.01), p.x*.0034 + uCam.w*.004)).g;
    float sz = texture(uNoise, vec2(p.x*.013 + .1*sin(p.y*.013), p.y*.0050 + uCam.w*.004)).g;
    float st = mix(sx, sz, smoothstep(.45,.75, abs(dir.x)));
    float br = texture(uNoise, p*.0042 + vec2(uCam.w*.002,0.)).r;
    float fade = exp(-max(0.,dist-60.)/mix(620.,240.,uMode.x));
    float wave = smoothstep(.66,.80, st + (br-.5)*.42) * river * fade;
    float wash = (.35+.65*br)*river*fade;
    col = mist;
    col = mix(col, inkCol(.55,n), wash*mix(.085,.42,n));
    float wt = smoothstep(br*.8, br*.8+.35, al.r*1.15)*river*fade;           // 设色后江水泛青
    col = mix(col, mix(mix(uMid.rgb, uTop.rgb, .35), mist, .42)*mix(1.,.55,n), wt*(.42 + .30*br)*mix(1.,.55,n));
    col = mix(col, inkCol(.25,n), wave*mix(.30,.25,n)*(1.-.75*uSpan.z));
    if (uSpan.z > 0.) {                                             // 结了冰的江：留白更亮，几道冰裂
      float ice = river*fade*uSpan.z, cr = abs(texture(uNoise, p*vec2(.0068,.0125) + .2).r - .5), cr2 = abs(texture(uNoise, p*vec2(.019,.031) + .7).r - .5);
      col = mix(col, mix(vec3(.925,.945,.965), vec3(.36,.43,.56), n), ice*(.42 + .30*br));
      col = mix(col, inkCol(.45,n), ice*(smoothstep(.020,.0,cr)*.34 + smoothstep(.016,.0,cr2)*.16));
    }
    float glint = pow(max(0.,dot(dir, normalize(uMoon.xz))), mix(90.,24.,uMode.x));
    col += vec3(.86,.80,.62)*n*(glint*river*(.10+.75*smoothstep(.52,.72,st))*mix(.7,.55,uMode.x) + wave*.05);
  }
  o = vec4(col, 1.);
}`];

  // ---------- 山 ----------
  S.peak = [COMMON + TONE + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aU;
layout(location=3) in vec4 iA; layout(location=4) in vec4 iB; layout(location=5) in vec4 iC;
out vec2 vU; out float vC; out vec3 vN; out vec3 vW; flat out vec4 vT; flat out vec4 vS;
void main(){
  vec3 s = vec3(iA.z, iA.w, iA.z), p = aP*s, m = normalize(aN/s);
  mat2 r = mat2(iB.x, iB.y, -iB.y, iB.x);
  p.xz = r*p.xz + iA.xy; m.xz = r*m.xz;
  vW = p; vN = m; vU = aU.xy; vC = aU.z;
  vT = vec4(toneAt(iA.xy, vec3(iA.x, 0., iA.y)), iB.z, max(1., floor(iA.z*6.283/52. + .5)));
  vS = vec4(iA.w, iB.w, iC.x, iC.y);
  gl_Position = project(p);
}`,
  COMMON + NIGHT + `
in vec2 vU; in float vC; in vec3 vN; in vec3 vW; flat in vec4 vT; flat in vec4 vS; out vec4 o;
void main(){
  float n = nightAt(gl_FragCoord.xy);
  vec3 N = normalize(vN), V = uPano.x > .5 ? normalize(vec3(0., uCam.y - vW.y, uCam.z - vW.z)) : normalize(uCam.xyz - vW);
  float u = vU.x, h = vU.y, tone = vT.x, seed = vT.z, rep = vT.w, H = vS.x;
  float blot = texture(uNoise, vec2(u*ceil(rep*.5) + seed, h*H/230. + seed*5.)).r;
  float strk = texture(uNoise, vec2(u*rep + seed*3. + (blot-.5)*.20, h*H/170. + seed)).g;
  float fine = texture(uNoise, vec2(u*rep*3. + seed, h*H/64.)).g;
  float cell = texture(uNoise, vec2(u*rep*1.25 + seed, h*H/25. + seed)).a;
  float flt = smoothstep(.74, .94, N.y);                         // 山头平处改用俯视投影，免得笔丝在顶点聚成伞骨
  if (flt > 0.) {
    vec2 g = vW.xz/58. + seed*7.;
    strk = mix(strk, .20 + .34*texture(uNoise, g*.6).r, flt); fine = mix(fine, .42, flt); cell = mix(cell, texture(uNoise, g*1.1).a, flt);
  }

  float mist = smoothstep(.02, .62, h + (blot-.5)*.46);          // 山脚化进雾里
  mist *= 1. - (1.-tone)*exp(-max(vW.y,0.)/mix(24.,34.,uMode.x));
  float form = .5 - .5*dot(N, uLight.xyz), lit = 1. - form;
  float rim = 1. - abs(dot(N, V));
  float near = smoothstep(.22, .80, tone);
  float edge = pow(rim, 1.7);                                    // 墨沿山脊最重，向坡面里渐淡
  float line = smoothstep(.60, .92, rim + (strk-.5)*.38);        // 勾勒，时断时续
  float bone = form*.60 + vC*.80;                                // 山褶、背光处多皴
  float hemp = smoothstep(.50, .80, strk*.60 + fine*.20 + bone*.42 - .05);
  float mi = smoothstep(.30,.62, cell*.80 + (edge*.62 + bone*.34) - .30);   // 米点：横点叠积
  float cun = mix(hemp, mi, vS.z);

  float crest = mix(smoothstep(.18, .98, h), exp(-(1.-h)*H/30.), .62);   // 顶浓脚淡，下一层山便从雾里托出来
  float wash = mix(.10, .62, crest) + .24*form + .36*edge*mix(.5,1.,crest) + .34*max(vC,0.) + .30*(blot-.5);
  float ink = wash + near*(cun*.34 + line*.36) + .16*line;

  if (vS.y >= 0.) {                                              // 留白成瀑
    float du = (fract(u - vS.y + .5) - .5) * rep;
    float w = .050*(1.35 - .5*h) + .012*sin(h*19.);
    float fall = smoothstep(w, w*.72, abs(du)) * smoothstep(.80,.74,h);
    float thread = smoothstep(.55,.75, texture(uNoise, vec2(du*2.3, h*H/240. + uCam.w*.10)).g);
    ink = mix(ink, .05 + .30*thread, fall); line *= 1.-fall; cun *= 1.-fall; edge *= 1.-fall;
  }

  // 昼：浅绛，受光处染一点赭
  float k = clamp(ink*tone*(1. + .35*uPano.w), 0., .94)*mist;
  vec3 day = mix(uMistD.rgb, mix(uInkD.rgb, uFarD.rgb, smoothstep(.15,.85,vT.y)), k);
  day = mix(day, day*vec3(1.035,.945,.825), lit*lit*near*mist*.65);
  // 设色：山脚赭石，山腰石绿，峰顶石青。墨线与皴仍压在颜色上面
  float tn = tintAt(vW.x, clamp(blot*1.1 - .05 + (strk-.5)*.2, 0., 1.)), hh = h + (blot-.5)*.44;
  vec3 pig = mix(uFoot.rgb, mix(uMid.rgb, uTop.rgb, smoothstep(.46,.84,hh)), smoothstep(.14,.44,hh));
  if (tn > .002) {
    vec3 dc = mix(uMistD.rgb, pig*(1.06 - .30*form + .10*(cell-.5)), mist*mix(.30,.96,smoothstep(.06,.78,tone)));
    float bones = near*(cun*.40 + line*.46) + .16*line + .30*max(vC,0.) + .20*form + .22*edge;
    dc = mix(dc, uInkD.rgb, clamp(bones*mix(.35,1.,tone), 0., .82)*mist);
    day = mix(day, dc, tn);
  }
  // 积雪：朝天的坡面留白，只在背阴与崖壁见墨
  float snow = uSpan.z*smoothstep(.16, .50, N.y + (blot-.5)*.46 + (strk-.5)*.34)*smoothstep(.06,.30,h);
  vec3 snowD = mix(vec3(.955,.965,.975), vec3(.70,.745,.79), form*.62 + .22*max(vC,0.));
  snowD = mix(snowD, mix(uMid.rgb, uTop.rgb, smoothstep(.34,.74,lit + (blot-.5)*.2)), tn*mix(.50,.78,lit*lit));   // 霞光：受光处暖，背光处泛蓝
  day = mix(day, mix(uMistD.rgb, snowD, mix(.45,1.,tone)), snow*(1.-line*.55));
  // 夜：山影沉进磁青纸，泥金沿山头最亮，向下渐隐
  vec3 ngt = mix(MISTN, mix(INKN, FARN, smoothstep(.10,.85,vT.y)), clamp(mist*(.42 + .62*tone), 0., 1.));
  ngt = mix(ngt, mix(MISTN, pig*vec3(.30,.40,.50), clamp(mist*(.35+.75*tone),0.,1.)), tn*.80);
  ngt = mix(ngt, mix(MISTN, mix(vec3(.50,.57,.72), vec3(.20,.25,.38), form), mix(.5,1.,tone)), snow*.92*(1.-line*.5));
  float crown = smoothstep(.30, 1., h);
  float gold = (edge*.58 + line*.50*near + cun*.17*near + .13*crown*lit) * mix(.22, 1., crown) * mist;
  ngt += mix(SILVER*.62, GOLD, smoothstep(.12,.55,tone)) * gold * mix(.34, 1., smoothstep(.10,.75,tone))*(1. + .35*tn)*(1. - .6*snow);
  o = vec4(mix(day, ngt, n), 1.);
}`];

  // ---------- 点景 ----------
  S.sprite = [COMMON + TONE + `
layout(location=0) in vec2 aQ; layout(location=3) in vec4 iA; layout(location=4) in vec4 iB; layout(location=5) in vec4 iC; layout(location=6) in vec4 iD;
out vec2 vU; flat out vec4 vT; flat out vec3 vL; out float vY;
void main(){
  vec3 r = uPano.x > .5 ? vec3(1.,0.,0.) : normalize(vec3(uRight.x, 0., uRight.z));
  float sway = aQ.y*aQ.y*iB.w*sin(uCam.w*1.3 + iA.x*.21 + iA.z*.13);
  vec2 q = vec2(aQ.x*iA.w + sway*iB.x, aQ.y*iB.x);
  if (iD.x != 0.) { float s = sin(iD.x), c = cos(iD.x); vec2 m = vec2(0., iB.x*.5); q = m + mat2(c,s,-s,c)*(q - m); }   // 鱼跃、猿荡时转动
  vec3 p = iA.xyz + r*q.x + vec3(0., q.y, 0.);
  float c = floor(iB.y + .5);
  vec2 t = vec2(aQ.x*iB.z*.97 + .5, 1. - aQ.y*.972 - .024);
  vU = (vec2(mod(c,8.), floor(c/8.)) + t)/8.;
  vT = vec4(toneAt(iC.xy, iA.xyz), iC.z, iC.w); vY = aQ.y;
  float h = fract(sin(iA.x*12.98 + iA.z*78.2)*437.5);
  float v = texture(uTint, vec2((-iA.x - uSpan.x)*uSpan.y, .5)).r;
  vL = vec3(iD.y, h, smoothstep(h*.8, h*.8 + .35, v*1.15));          // 叶, 随机, 设色
  gl_Position = project(p);
}`,
  COMMON + NIGHT + `
uniform sampler2D uTex; in vec2 vU; flat in vec4 vT; flat in vec3 vL; in float vY; out vec4 o;
void main(){
  vec4 t = texture(uTex, vU);
  float cov = clamp((t.a - .46)/max(fwidth(t.a), .02) + .5, 0., 1.);
  if (cov < .06) discard;
  float n = nightAt(gl_FragCoord.xy), lum = t.r;
  float foot = smoothstep(0.,.35,vY + vT.w);                       // 根部随山脚的雾淡去
  float k = (1.-lum)*mix(.07,.96,vT.x)*mix(.35,1.,foot);
  vec3 day = mix(mix(uMistD.rgb, vec3(.975,.970,.945), .5), mix(uInkD.rgb, uFarD.rgb, smoothstep(.2,.95,vT.y)), k);
  vec3 ngt = mix(mix(FARN, MISTN, .6), mix(INKN, FARN, .7*vT.y), clamp((1.-lum)*mix(.15,1.05,vT.x)*mix(.5,1.,foot),0.,1.));
  // 叶子设色：树冠上色，枝干仍是墨
  float grain = texture(uNoise, vU*vec2(23.,17.) + vL.y*5.).r;
  vec3 leaf = mix(uLeaf.rgb, mix(uMid.rgb, uFoot.rgb, step(.5, fract(vL.y*7.3))), .55*fract(vL.y*3.7))*mix(.62,1.22,grain);
  float lf = vL.x*vL.z*smoothstep(.20,.40,vY + (grain-.5)*.2)*mix(.30,.90,vT.x);
  if (vL.x > 1.5) { lf = smoothstep(.45,.75,lum)*(.22 + .74*vL.z)*mix(.45,1.,vT.x); leaf = uLeaf.rgb*mix(.92,1.18,grain); }   // 梅：只染花瓣
  day = mix(day, leaf, lf); ngt = mix(ngt, leaf*(vL.x > 1.5 ? vec3(.72,.62,.70) : vec3(.42,.50,.55)), lf*.8);
  // 楼阁设色：檐瓦染朱
  day = mix(day, mix(CINN*.95, vec3(.94,.90,.80), smoothstep(.2,.8,lum)), step(vL.x,.01)*max(vT.z,0.)*vL.z*mix(.2,.62,vT.x));
  // 枝头、檐上的积雪
  float cap = uSpan.z*(1. - smoothstep(.3,.7, texture(uTex, vU - vec2(0., .0068)).a));
  day = mix(day, vec3(.965,.972,.98), cap*.96); ngt = mix(ngt, vec3(.56,.63,.78), cap*.9);
  ngt = mix(ngt, LAMP, lum*max(vT.z,0.)*.92);                      // 窗里的灯
  ngt += GOLD*(1.-lum)*.07*vT.x;
  o = vec4(mix(day, ngt, n), cov);
}`];

  // ---------- 云带 ----------
  S.mist = [COMMON + TONE + `
layout(location=0) in vec2 aQ; layout(location=3) in vec4 iA; layout(location=4) in vec4 iB;
out vec2 vQ; flat out vec3 vP;
void main(){
  vec3 r = uPano.x > .5 ? vec3(1.,0.,0.) : normalize(vec3(uRight.x, 0., uRight.z));
  vec3 p = iA.xyz + r*aQ.x*iA.w + vec3(0., (aQ.y-.5)*iB.x, 0.);
  vQ = vec2(aQ.x*2., aQ.y*2.-1.);
  float d = distance(iA.xyz, uCam.xyz);
  vP = vec3(iB.y, iB.z * mix(1., smoothstep(26., 120., d), uMode.x), iA.x);
  gl_Position = project(p);
}`,
  COMMON + NIGHT + `
in vec2 vQ; flat in vec3 vP; out vec4 o;
void main(){
  vec2 q = vQ*vec2(.34,.20) + vec2(vP.x*7.3 + uCam.w*.0042, vP.x*3.1);
  float a = texture(uNoise, q).r*.62 + texture(uNoise, q*2.7 + .4).r*.38;
  float e = 1. - dot(vQ*vec2(1.,1.), vQ*vec2(1.,1.));
  float d = smoothstep(.40, .74, a*.62 + e*.42) * smoothstep(0.,.35,e);
  float n = nightAt(gl_FragCoord.xy);
  vec3 c = mix(mix(uMistD.rgb, vec3(1.), .20), mix(MISTN, SILVER, .20 + .22*a), n);
  c = mix(c, mix(uSky.rgb, vec3(1.), .52), tintAt(vP.z, a)*uSky.a*.62*(1.-n)*smoothstep(-.4,.7,vQ.y));   // 设色后云头染霞
  o = vec4(c, d*vP.y*mix(.92,.58,n));
}`];

  // ---------- 笔迹 ----------
  S.trail = [COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec4 aU; // 行程, 横向, 枯燥, 不透明
out vec4 vU; out float vD; void main(){ vU = aU; vD = distance(aP, uCam.xyz); gl_Position = uVP*vec4(aP,1.); }`,
  COMMON + NIGHT + `
uniform float uGhost;                                             // 1 为旧卷的笔迹
in vec4 vU; in float vD; out vec4 o;
void main(){
  float n = nightAt(gl_FragCoord.xy), v = vU.y;
  float close = uMode.x*(1. - smoothstep(4., 17., vD));
  float hair = texture(uNoise, vec2(v*.30 + .21, vU.x*.0060)).g*.72 + texture(uNoise, vec2(v*.74 + .5, vU.x*.017)).g*.28;
  float edge = 1. - smoothstep(.80, 1., abs(v) + (hair-.5)*.30);
  float th = vU.z + close*.34;
  float a = edge * smoothstep(th - .10, th + .10, hair) * vU.w * (1. - close*.85);
  if (a < .01) discard;
  vec3 c = penCol(vU.x*.0030, n);
  // 笔势越高，锋里越见朱与金
  float vein = smoothstep(.52,.80, texture(uNoise, vec2(v*.55 + .8, vU.x*.0047)).g)*smoothstep(.0,.8,uSpan.w);
  c = mix(c, mix(CINN, vec3(1.,.93,.70), n), vein*.9*(1.-uGhost));
  c = mix(c, mix(uFarD.rgb, SILVER, n), uGhost);
  o = vec4(c, a*mix(.90,.92,n)*mix(1.,.42,uGhost));
}`];

  // ---------- 牵丝：字与字之间的一缕 ----------
  S.thread = [COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aT; layout(location=2) in vec2 aU;   // 点, 走向, (侧, 行程)
uniform vec4 uRide;                                               // 鹤所在行程, 循丝程度, 不透明, 每单位距离的线宽
out vec3 vU;
void main(){
  float d = distance(aP, uCam.xyz), here = exp(-pow((aU.y - uRide.x)/15., 2.))*uRide.y;
  vec3 side = normalize(cross(aT, aP - uCam.xyz));
  float slack = sin(aU.y*.13 - uCam.w*2.2)*.22 + here*sin(aU.y*.9 - uCam.w*34.)*.34;           // 平时轻轻飘，循着飞时颤成弦
  vU = vec3(aU.x, aU.y, here);
  gl_Position = uVP*vec4(aP + vec3(0., slack, 0.) + side*aU.x*d*uRide.w*(1. + here*1.3), 1.);
}`,
  COMMON + NIGHT + `
uniform vec4 uRide; in vec3 vU; out vec4 o;
void main(){
  float n = nightAt(gl_FragCoord.xy), run = vU.y - uRide.x;
  float glint = pow(fract(vU.y/46. - uCam.w*.85), 7.);              // 一粒光沿丝向前跑，指明去向
  float a = (1. - smoothstep(.35, 1., abs(vU.x)))*smoothstep(-5., 3., run)*uRide.z*(.50 + .50*glint + .5*vU.z);
  if (a < .01) discard;
  vec3 c = mix(CINN, mix(GOLD, vec3(1.,.92,.70), glint), n);
  o = vec4(mix(c, c*1.25, vU.z), min(1., a));
}`];

  // ---------- 风道：被风拉长的一缕缕笔丝，顺着去向跑 ----------
  S.wind = [COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aT; layout(location=2) in vec3 aU;   // 点, 走向, (侧, 行程, 全长)
uniform vec4 uRide;                                               // 鹤所在行程, 乘风程度, 不透明, 半宽
out vec3 vU; out float vD;
void main(){
  vec3 v = aP - uCam.xyz, side = normalize(cross(aT, v)); if (side.y < 0.) side = -side;
  vU = aU; vD = length(v); gl_Position = uVP*vec4(aP + side*aU.x*uRide.w*1.25, 1.);
}`,
  COMMON + NIGHT + `
uniform vec4 uRide; in vec3 vU; in float vD; out vec4 o;
void main(){
  float n = nightAt(gl_FragCoord.xy), t = uCam.w, v = vU.x, u = vU.y;
  float q = v + (texture(uNoise, vec2(u*.0021 - t*.05, .37)).r - .5)*.7;
  float a1 = texture(uNoise, vec2(q*.17 + .13, u*.0019 - t*.165)).g, a2 = texture(uNoise, vec2(q*.41 + .61, u*.0043 - t*.375)).g;
  float hair = smoothstep(.46, .64, a1*.66 + a2*.34), body = 1. - smoothstep(.45, 1., abs(v));
  float ends = smoothstep(0., 50., u)*smoothstep(vU.z, vU.z - 60., u), crest = pow(.5 + .5*sin(u*.05 - t*4.4), 5.);
  float here = uRide.y*exp(-pow((u - uRide.x)/55., 2.));
  float a = hair*body*ends*(.50 + .36*crest + .5*here)*uRide.z*smoothstep(10., 60., vD);
  a *= mix(mix(.70, 1., uSpan.z), .85, n); if (a < .012) discard;
  o = vec4(mix(mix(uInkD.rgb*1.3, vec3(.985,.99,1.), uSpan.z), mix(SILVER*1.3, GOLD*1.1, here), n), a);
}`];

  // ---------- 飘落之物：花、雪、叶、萤 ----------
  S.mote = [COMMON + `
layout(location=0) in vec2 aQ;
uniform vec4 uMote; uniform vec4 uBox; uniform vec4 uHome;         // 种类(1 花 2 雪 3 叶 4 萤), 数量, 大小, 不透明; 盒子半径; 盒心
out vec2 vQ; flat out vec3 vM;
vec3 h3(float i){ return fract(sin(vec3(i*12.9898, i*78.233, i*37.719) + 1.3)*vec3(43758.5453, 22578.1459, 19642.3490)); }
void main(){
  float i = float(gl_InstanceID), t = uCam.w, k = uMote.x; vec3 h = h3(i), g = h3(i + 311.), w = h3(i + 733.);        // 速度与位置各用各的随机数，否则飞一阵便会聚成一条
  vec3 vel = k < 1.5 ? vec3(5. + 5.*w.x, -3.4 - 3.*w.y, 1.5) : k < 2.5 ? vec3(4. + 7.*w.x, -8. - 7.*w.y, 2.) : k < 3.5 ? vec3(7. + 6.*w.x, -5.5 - 4.*w.y, 2.) : vec3(.6, .3*(w.y-.5), .4);
  vec3 p = h*uBox.xyz*2. + vel*t; p.x -= uHome.w*(.7 + .6*w.z);     // 乘风时，雪与叶也被风卷着同去
  p += vec3(sin(t*(.6+g.x) + g.y*6.3), .5*cos(t*(.5+g.y) + g.z*6.3), cos(t*(.4+g.z) + g.x*6.3))*(k > 3.5 ? 5. : k > 1.5 && k < 2.5 ? 1.2 : 3.);
  p = mod(p - uHome.xyz + uBox.xyz, uBox.xyz*2.) - uBox.xyz + uHome.xyz;
  float d = distance(p, uCam.xyz), here = texture(uTint, vec2((-p.x - uSpan.x)*uSpan.y, .5)).r;
  float a = uMote.w*smoothstep(1.5, 9., d)*(k > 1.5 && k < 2.5 ? 1. : here)*step(-1., p.y)*step(i, uMote.y);
  if (k > 3.5) a *= .25 + .75*pow(.5 + .5*sin(t*(1.1+g.x) + g.z*6.3), 3.);
  float an = t*(1.2 + 2.*g.x)*(k > 1.5 && k < 2.5 ? .2 : 1.) + g.y*6.3, flat_ = k > 1.5 && k < 2.5 || k > 3.5 ? 1. : .30 + .70*abs(sin(t*(1.6 + g.z) + g.x*6.3));
  vec2 q = vec2(aQ.x*2., aQ.y*2.-1.); vQ = q; q.y *= flat_;
  float s = sin(an), c = cos(an); q = mat2(c,s,-s,c)*q;
  float size = uMote.z*(.55 + .75*g.y);
  vM = vec3(k, a, g.z);
  gl_Position = a < .01 ? vec4(2.,2.,2.,1.) : uVP*vec4(p + (uRight.xyz*q.x + uUp.xyz*q.y)*size, 1.);
}`,
  COMMON + NIGHT + `
in vec2 vQ; flat in vec3 vM; out vec4 o;
void main(){
  float n = nightAt(gl_FragCoord.xy), r = length(vQ), a; vec3 c;
  if (vM.x > 3.5) { a = exp(-r*r*5.)*(n) ; c = mix(GOLD, vec3(1.,.95,.72), exp(-r*r*18.)); }
  else if (vM.x > 2.5) {                                            // 枫叶：五裂
    float an = atan(vQ.x, vQ.y), e = .52 + .40*pow(abs(cos(an*2.5)), 1.6); a = smoothstep(e, e-.16, r);
    c = mix(mix(vec3(.80,.24,.13), vec3(.88,.52,.16), vM.z), mix(vec3(.62,.24,.15), GOLD*.8, vM.z*.6), n);
  } else if (vM.x > 1.5) { a = smoothstep(1., .25, r); c = mix(vec3(.985,.99,1.), vec3(.74,.80,.94), n); }
  else { float e = .88 - .34*smoothstep(-.2,1.,vQ.y)*abs(vQ.x); a = smoothstep(e, e-.2, r); c = mix(mix(vec3(.93,.60,.58), vec3(.98,.88,.84), vM.z), vec3(.72,.62,.72), n*.7); }
  o = vec4(c, a*vM.y); if (o.a < .01) discard;
}`];

  // ---------- 题名小签 ----------
  S.label = [COMMON + `
layout(location=0) in vec2 aQ; layout(location=3) in vec4 iA; layout(location=4) in vec4 iB;
out vec2 vU; flat out float vA;
void main(){ vU = (vec2(mod(iB.x,8.), floor(iB.x/8.)) + vec2(aQ.x + .5, 1.-aQ.y))/vec2(8.,2.); vA = iB.y; gl_Position = uVP*vec4(iA.xyz + uRight.xyz*aQ.x*iA.w + uUp.xyz*(aQ.y-.5)*iA.w*2., 1.); }`,
  COMMON + `
uniform sampler2D uTex; in vec2 vU; flat in float vA; out vec4 o;
void main(){ vec4 t = texture(uTex, vU); o = vec4(t.rgb/max(t.a,.01), t.a*vA); if (o.a < .01) discard; }`];

  // ---------- 朱圈与字 ----------
  S.ring = [COMMON + `
layout(location=0) in vec2 aQ; layout(location=3) in vec4 iA; layout(location=4) in vec4 iB; layout(location=5) in vec4 iC;
out vec2 vQ; flat out vec4 vG; flat out vec4 vK;
void main(){
  vec2 q = vec2(aQ.x*2., aQ.y*2.-1.); vK = iC;        // 待显记号(1 月牙 2 日轮), 圈, 字, 热
  vec3 p = iA.xyz + (uRight.xyz*q.x + uUp.xyz*q.y)*iA.w*1.25;
  vQ = q*1.25; vG = iB;                    // 格号(-1 只画圈 -2 疏点圈 -3 圈景的粗圈), 显形程度, 转角, 不透明
  vG.w *= smoothstep(8., 25., distance(iA.xyz, uCam.xyz));
  gl_Position = uVP*vec4(p,1.);
}`,
  COMMON + NIGHT + `
uniform sampler2D uTex; uniform float uGhost;
in vec2 vQ; flat in vec4 vG; flat in vec4 vK; out vec4 o;
float cell(float c, vec2 q){ if (max(abs(q.x),abs(q.y)) > .98) return 0.; vec2 t = q*vec2(.5,-.5)+.5; return texture(uTex, (vec2(mod(c,8.), floor(c/8.)) + t)/vec2(8.,4.)).a; }
void main(){
  float n = nightAt(gl_FragCoord.xy), r = length(vQ), lit = vG.y;
  if (vG.x < -3.5) {                                                // 钟声：半径多大，线都一样细，里侧拖一层淡晕；vK.w 为半径
    float w = (.85 + vK.w*.0035)/vK.w, e = texture(uNoise, vQ*.5 + vG.z).r - .5, k = r - 1. + e*.02;
    float a = smoothstep(w, w*.25, abs(k))*(.72 + .5*e) + smoothstep(-16.*w, 0., k)*step(k, 0.)*.16;
    a *= vG.w*mix(1., .55, uGhost); if (a < .012) discard;
    o = vec4(mix(CINN, GOLD*1.14, n), a); return;
  }
  float s = sin(vG.z), c = cos(vG.z); vec2 q = mat2(c,s,-s,c)*vQ;
  float ring = cell(vG.x < -2.5 ? 29. : 28., q*.81)*vK.y;
  float dash = cell(30., q*.81)*vK.y;
  float disc = smoothstep(.90,.72, r + (texture(uNoise, vQ*.21+vG.z*.01).r-.5)*.16);
  float ch = vG.x >= 0. ? cell(vG.x, vQ*1.38) : 0.;
  float mark = vK.x > 1.5 ? cell(29., vQ*2.5) : vK.x > .5 ? cell(31., vQ*2.1) : 0.;
  vec3 paper = mix(vec3(.965,.962,.940), vec3(.060,.090,.160), n);
  vec3 rc = mix(CINN, GOLD*1.12, n), cc = mix(mix(uInkD.rgb*.7, vec3(1.,.90,.62), n), rc, vK.w);
  vec4 a = vec4(paper, disc*mix(.70,.58,n)*step(0., vG.x + .5)*mix(.34, 1., vK.y));
  float ra = vG.x < -1.5 && vG.x > -2.5 ? dash : mix(dash*.72, ring*.96, lit);
  vec3 rcc = mix(mix(uFarD.rgb, vec3(.62,.70,.82), n), rc, lit);
  a = mix(a, vec4(rcc, 1.), ra);
  a = mix(a, vec4(cc, 1.), ch*vK.z);
  a = mix(a, vec4(rcc, 1.), mark*(1.-lit)*.8);
  float glow = n*lit*vK.y*exp(-abs(r-.80)*6.5)*.34;
  o = vec4(a.rgb + GOLD*glow, min(1., a.a + glow)) * vec4(1.,1.,1., vG.w*mix(1.,.20,uGhost));
}`];

  // ---------- 墨点 ----------
  S.blot = [COMMON + `
layout(location=0) in vec2 aQ; layout(location=3) in vec4 iA; layout(location=4) in vec4 iB;
out vec2 vQ; flat out vec4 vG;
void main(){
  vec2 q = vec2(aQ.x*2., aQ.y*2.-1.);
  float s = sin(iB.z), c = cos(iB.z); vec2 k = mat2(c,s,-s,c)*(q*vec2(1. + iB.w, 1.));
  vQ = q; vG = iB;
  vG.y *= smoothstep(iA.w*.8, iA.w*2.2 + 9., distance(iA.xyz, uCam.xyz));      // 贴近镜头的墨点化开，不挡视线
  gl_Position = uVP*vec4(iA.xyz + (uRight.xyz*k.x + uUp.xyz*k.y)*iA.w, 1.);
}`,
  COMMON + NIGHT + `
in vec2 vQ; flat in vec4 vG; out vec4 o;           // vG.x 0 墨点 1 朱点(夜为金) 2 雾 3 朱晕 4 灯火; vG.y 不透明
void main(){
  float n = nightAt(gl_FragCoord.xy);
  if (vG.x > 3.5) {                                                 // 灯火：中心近白，向外化成暖晕，只在夜里看得见
    float q = dot(vQ,vQ), g = max(0., exp(-q*4.2) - .015); float a = g*vG.y*n; if (a < .008) discard;
    o = vec4(mix(LAMP, vec3(1.,.95,.80), exp(-q*26.)), a); return;
  }
  float e = texture(uNoise, vQ*.17 + vG.z*.37).r - .5;
  float r = length(vQ) + e*.62;
  float a = vG.x > 2.5 ? pow(smoothstep(1.,0.,r), 1.4) : vG.x > 1.5 ? smoothstep(1.,.1,r)*.6 : smoothstep(.86,.70,r);
  vec3 ink = penCol(uCam.w*.11, n), acc = mix(CINN, vec3(1.,.86,.52), n);
  vec3 c = vG.x > 2.5 ? acc : vG.x > 1.5 ? mistCol(n)*1.05 : mix(ink, acc, vG.x);
  a *= vG.y; if (a < .01) discard;
  o = vec4(c, a);
}`];

  // ---------- 鹤 ----------
  S.crane = [COMMON + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aU;
uniform float uHull;
out vec3 vN; out vec3 vU; out vec3 vW;
void main(){ vec3 p = aP + aN*uHull; vN = aN; vU = aU; vW = p; gl_Position = uVP*vec4(p,1.); }`,
  COMMON + NIGHT + `
uniform sampler2D uTex; uniform float uHull; uniform vec3 uState; // x 墨量 y 受创 z 淡去（伴飞、旧迹）
in vec3 vN; in vec3 vU; in vec3 vW; out vec4 o;
void main(){
  float n = nightAt(gl_FragCoord.xy);
  vec3 line = mix(uInkD.rgb, GOLD*.95, n);
  if (uState.z > .7) {                                              // 旧迹：一只淡墨影子，不设细节
    if (vU.z > .5 && (uHull > 0. || texture(uTex, vU.xy).a < .45)) discard;
    float g = texture(uNoise, gl_FragCoord.xy/uMode.w/70.).b;
    o = vec4(mix(mix(mistCol(n), inkCol(.35, n), mix(.52, .66, g)), SILVER*mix(.82, 1.16, g), n), 1.); return;
  }
  if (uHull > 0.) { if (vU.z > .5) discard; o = vec4(mix(line, mistCol(n), uState.z*.6), 1.); return; }
  float ink, red = 0., a = 1.;
  if (vU.z > .5) { vec4 t = texture(uTex, vU.xy); a = t.a; if (a < .45) discard; ink = 1.-t.r; }
  else { ink = clamp(vU.x, 0., 1.); red = smoothstep(.5,1.,vU.y); }
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  float sh = 1. - (dot(N, normalize(vec3(-.35,.85,.35)))*.5+.5);
  vec3 body = mix(vec3(.985,.980,.962), vec3(.70,.74,.75), sh*.75);
  vec3 day = mix(body, uInkD.rgb*.85, ink);
  vec3 ngt = mix(mix(vec3(.98,.95,.84), vec3(.50,.58,.70), sh), vec3(.055,.075,.125), ink*.92);
  ngt += GOLD*smoothstep(.55,.95,1.-abs(dot(N, normalize(uCam.xyz-vW))))*ink*.55;
  vec3 c = mix(day, ngt, n);
  c = mix(c, mix(CINN, vec3(.92,.30,.18), n), red);
  c = mix(c, mix(CINN, vec3(1.,.55,.3), n), uState.y*.55);
  o = vec4(mix(c, mistCol(n), uState.z*.55), 1.);
}`];

  // ---------- 落纸 ----------
  S.post = [COMMON + `out vec2 vN; void main(){ vec2 p = vec2(gl_VertexID==1 ? 3. : -1., gl_VertexID==2 ? 3. : -1.); vN = p; gl_Position = vec4(p, 0., 1.); }`,
  COMMON + NIGHT + `
uniform sampler2D uScene, uPaper; uniform vec4 uFx; uniform vec4 uRect;  // uFx: x 受创 y 疾飞 z 墨将尽 w 颗粒; uRect: 画心上下界(px), 分辨率
in vec2 vN; out vec4 o;
void main(){
  vec2 res = uRect.zw, fc = gl_FragCoord.xy, px = fc/uMode.w;
  float n = nightAt(fc);
  vec3 pap = texture(uPaper, px/512.).rgb;
  // 墨沿纸纤维洇开，边缘微颤
  vec2 wob = (vec2(texture(uNoise, px/170.).r, texture(uNoise, px/170. + .5).r) - .5)*3.0 + (texture(uNoise, px/38.).rb - .5)*1.3;
  vec2 uv = (fc + wob*uMode.w)/res;
  vec2 c0 = vN; float rad = dot(c0,c0);
  vec3 c = texture(uScene, uv).rgb;
  vec2 e = 1.9*uMode.w/res;
  vec3 b = (texture(uScene, uv+vec2(e.x,0.)).rgb + texture(uScene, uv-vec2(e.x,0.)).rgb + texture(uScene, uv+vec2(0.,e.y)).rgb + texture(uScene, uv-vec2(0.,e.y)).rgb)*.25;
  c += (c-b)*.70;                                                     // 积墨：边缘略深
  if (uFx.y > .001) {                                                 // 疾飞：向心拖墨
    vec3 s = vec3(0.); for (int i=1;i<=6;i++) s += texture(uScene, uv - c0*mix(vec2(1.,.12), vec2(1.), uMode.x)*float(i)*.0085*uFx.y).rgb;
    c = mix(c, s/6., smoothstep(.15,1.1,rad)*.8*uFx.y);
  }
  float g = pap.r - .5;
  vec3 day = c*(1. + g*mix(.13,.32,1.-dot(c,vec3(.333))));
  day *= vec3(1.) - vec3(.050,.058,.075)*smoothstep(.5,2.1,rad);
  vec3 ngt = c*(1. + g*.30) + vec3(.010,.013,.018)*g*3.;
  ngt *= 1. - .30*smoothstep(.5,2.2,rad);
  c = mix(day, ngt, n);
  if (uMode.y != uMode.z) {                                            // 洇染前沿的一道水痕
    float w = n*(1.-n)*4.; c = mix(c, c*mix(vec3(.62,.66,.72), vec3(1.25,1.18,1.0), uMode.z), w*.55);
  }
  // 受创时四边溅墨
  float sp = texture(uNoise, px/300. + uFx.w).r;
  float bl = smoothstep(.62,.70, sp*.62 + rad*.34*uFx.x + .20*uFx.x) * smoothstep(.05,.5,uFx.x);
  c = mix(c, mix(uInkD.rgb, vec3(.70,.52,.24), n), bl*.82);
  // 墨将尽：四角渐渐褪成白纸
  c = mix(c, mix(uPaperD.rgb, TOPN*1.6, n), uFx.z*smoothstep(.35,1.9,rad + (sp-.5)*.9)*.75);
  o = vec4(c, 1.);
}`];
})(globalThis);

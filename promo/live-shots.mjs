// 实机段的剧本。每段都从题签页按回车起笔，一路真飞到开录的地方，得分、诗签、余墨都是飞出来的。
// from 是从就绪算起的帧号（scan 列出的第一栏），frames 是录多少帧。一局的走法由卷、骰子(seed)和飞法(fly)完全定下，每次重录都一样。
export const VIEW = [1600, 900, 1.6];                                // 窗口 1600×900，截成 2560×1440

const LEAP = 'await L.run(110); L.tap("Enter"); await L.run(2);';
const play = (scroll, fly, from, frames, more = {}) => ({ scroll, frames, script: new Function('L', `return (async () => { ${LEAP} L.play(L.fly(${fly})); await L.run(${from} - 112); })()`), ...more });
const whole = (scroll, fly) => ({ scroll, script: new Function('L', `return (async () => { ${LEAP} L.play(L.fly(${fly})); await L.run(9000, (G) => G.phase !== 'fly'); await L.run(240); })()`) });

// 三局：夜泊点满十二盏渔火；江雪昼夜各取一字；白帝城二十八字写满，一次不碰
const NIGHT = '(G) => { const s = G.s(); return { lead: 70, circle: false, boost: s > 3000, skip: [6, 8, 10, 12], river: s > 800 && s < 1720 && !(s > 1394 && s < 1470) ? 60 : 0 }; }', SNOW = '{ lead: 90 }', DAWN = '{ lead: 70 }';
export const SHOTS = {
  night: whole('fengqiao', NIGHT), snow: whole('jiangxue', SNOW), dawn: whole('baidi', DAWN),
  bell: play('fengqiao', NIGHT, 4532, 360),
  fires: play('fengqiao', NIGHT, 5217, 360),
  winter: play('jiangxue', SNOW, 2404, 288),
  gorge: play('baidi', DAWN, 2423, 216),
  finale: play('baidi', DAWN, 5143, 504),
  cover: { scroll: 'fengqiao', frames: 432, live: true, script: async () => {} },
};

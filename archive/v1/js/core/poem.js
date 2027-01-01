// 诗与卷。李白《早发白帝城》四句对应长卷四段，每字是一处朱圈。
// kind: plain 画卷平面上可取 | deep 在远山之间，须入画 | moon 月下才显形 | sun 只在白天显形
(function (g) {
  const FB = g.FB || (g.FB = {});

  const L = 3600;
  const lines = ['朝辞白帝彩云间', '千里江陵一日还', '两岸猿声啼不住', '轻舟已过万重山'];

  // [沿卷距离 s, 高度 y, 深度 z, 类型]
  const spots = [
    [130, 48, 0, 'plain'], [215, 60, 0, 'plain'], [345, 50, 0, 'plain'], [455, 100, -112, 'deep'],
    [600, 76, 0, 'sun'], [700, 86, 0, 'plain'], [835, 42, 0, 'moon'],

    [985, 42, 0, 'plain'], [1090, 28, 0, 'plain'], [1200, 21, 0, 'plain'], [1345, 72, -150, 'deep'],
    [1470, 46, 0, 'plain'], [1590, 90, 0, 'sun'], [1778, 42, 0, 'moon'],

    [1905, 54, 0, 'plain'], [2010, 66, -92, 'deep'], [2113, 68, 0, 'plain'], [2228, 40, 0, 'moon'],
    [2342, 90, -122, 'deep'], [2460, 76, 0, 'plain'], [2587, 44, 0, 'moon'],

    [2815, 74, 0, 'plain'], [2928, 25, 0, 'plain'], [3042, 94, -170, 'deep'], [3158, 52, 0, 'plain'],
    [3268, 122, -236, 'deep'], [3383, 60, 0, 'moon'], [3525, 88, 0, 'plain'],
  ];

  const glyphs = lines.join('').split('').map((ch, i) => {
    const [s, y, z, kind] = spots[i];
    return { i, ch, line: Math.floor(i / 7), col: i % 7, s, y, z, kind };
  });

  const sections = [
    { from: 0, to: 900, seal: '彩云', name: '白帝晨云' },
    { from: 900, to: 1800, seal: '江陵', name: '千里江陵' },
    { from: 1800, to: 2700, seal: '猿声', name: '两岸峡深' },
    { from: 2700, to: 3600, seal: '轻舟', name: '万重山外' },
  ];

  FB.poem = { title: '早发白帝城', author: '李白', L, lines, glyphs, sections };
})(globalThis);

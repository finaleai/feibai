// 测试共用：把纯逻辑模块装进 globalThis.FB（与浏览器里 <script> 的加载方式一致）
for (const f of ['core/math', 'scrolls/baidi', 'scrolls/jiangxue', 'scrolls/fengqiao', 'core/shape', 'core/course', 'core/world', 'core/game', 'core/seals', 'view/pace']) require(`../js/${f}.js`);
module.exports = globalThis.FB;

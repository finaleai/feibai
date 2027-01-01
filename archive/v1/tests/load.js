// 测试共用：把纯逻辑模块装进 globalThis.FB（与浏览器里 <script> 的加载方式一致）
for (const f of ['math', 'poem', 'world', 'game']) require(`../js/core/${f}.js`);
module.exports = globalThis.FB;

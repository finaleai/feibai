// 机器鹤：只用玩家也有的操作（方向、疾飞、入画、昼夜）飞完全程。
// Node 测试与无头浏览器试玩共用同一份逻辑。
(function (g) {
  function createBot(world) {
    const memo = new Map();                                        // 同一处的山高只算一次
    const top = (x) => { const k = Math.round(x); if (!memo.has(k)) memo.set(k, world.heightAt(k, 0, 0)); return memo.get(k); };
    return function decide(game) {
      const c = game.crane, input = { x: 0, y: 0, boost: false };
      const t = game.glyphs.find((_, i) => !game.got[i]);

      const cruiseY = (lookX) => {
        let need = 0;
        const dir = Math.sign(lookX - c.x) || -1;
        for (let d = 0; d <= 62; d += 4) need = Math.max(need, top(c.x + dir * d) + 11);
        return need;
      };
      const steerTo = (y) => Math.max(-1, Math.min(1, (y - c.y) / 7 - c.vy / 60));

      if (!t) {
        if (game.mode === 'free') game.toggleMode();
        input.x = -1;
        input.y = steerTo(Math.max(50, cruiseY(c.x - 60)));
        return input;
      }
      const gx = -t.s, dx = gx - c.x;
      if (t.kind === 'moon' && !game.night && Math.abs(dx) < 150) game.toggleNight();
      if (t.kind === 'sun' && game.night && Math.abs(dx) < 150) game.toggleNight();

      if (t.kind === 'deep') {
        if (game.mode === 'scroll' && !game.aligning && Math.abs(dx) < 34) game.toggleMode();
      } else if (game.mode === 'free') game.toggleMode();

      if (game.mode === 'scroll') {
        input.x = dx < 0 ? -1 : dx > 4 ? 1 : 0;
        const near = Math.abs(dx) < 75;
        let y = near ? t.y : cruiseY(gx);
        // 目标和鹤之间若有山，先越过去
        let block = 0;
        for (let d = 0; d < Math.min(Math.abs(dx), 48); d += 4) block = Math.max(block, top(c.x + Math.sign(dx) * d) + 9);
        input.y = steerTo(Math.max(y, block));
        return input;
      }

      // 自由飞行：转向目标，前方有山就拉高
      const dz = t.z - c.z, want = Math.atan2(-dz, -dx);
      let dy = want - c.yaw;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      input.x = Math.max(-1, Math.min(1, dy * 2.2));
      const dist = Math.hypot(dx, dz);
      let blocked = false;
      for (let d = 6; d < Math.min(dist, 60); d += 5) {
        const px = c.x - Math.cos(c.yaw) * d, pz = c.z - Math.sin(c.yaw) * d;
        const py = c.y + ((t.y - c.y) * d) / Math.max(dist, 1);
        if (world.hit(px, py, pz, 4, 1)) { blocked = true; break; }
      }
      input.y = blocked ? 1 : Math.max(-1, Math.min(1, (t.y - c.y) / Math.max(dist, 12) / 0.5));
      return input;
    };
  }
  g.FB = g.FB || {};
  g.FB.createBot = createBot;
  if (typeof module === 'object') module.exports = createBot;
})(globalThis);

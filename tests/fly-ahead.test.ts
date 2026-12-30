import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cost, near } from '../src/client/ahead.ts';
import { Walker } from '../src/core/player/physics.ts';

/** 90 с полёта: по два куска в работе, каждый — T секунд; ответ — какую долю времени игрок стоял у несозданной земли */
function stuck(sp: number, T: number, ang: number, price: typeof cost) {
  const R = 224, K = (x: number, z: number) => x + ',' + z, have = new Set<string>(), asked = new Set<string>(), q: string[] = []; let a = 32, b = 32, left = 0, hung = 0, n = 0;
  for (let x = -5; x < 6; x++) for (let z = -5; z < 6; z++) if (near(x, z, a, b) <= R) { have.add(K(x, z)); asked.add(K(x, z)); }
  for (let t = 0; t < 90; t += .05, n++) { const v = [Math.cos(ang) * sp, Math.sin(ang) * sp];
    while (q.length < 2) { let best = '', m = Infinity; for (let x = Math.floor((a - R) / 64); x <= (a + R) / 64; x++) for (let z = Math.floor((b - R) / 64); z <= (b + R) / 64; z++) if (!asked.has(K(x, z)) && near(x, z, a, b) <= R) { const c = price(x, z, [a, b], [Math.cos(ang), Math.sin(ang)], v); if (c < m) { m = c; best = K(x, z); } } if (!best) break; asked.add(best); if (q.push(best) === 1) left = T; }
    if (q.length && (left -= .05) <= 0) { have.add(q.shift()!); left = T; }
    if (have.has(K(Math.floor((a + v[0] * .05) / 64), Math.floor((b + v[1] * .05) / 64)))) { a += v[0] * .05; b += v[1] * .05; } else hung++; }
  return hung / n;
}
test('на элитрах земля впереди создаётся раньше боков', () => {
  const slow: typeof cost = (x, z, at, look) => cost(x, z, at, look, [0, 0]);
  for (const ang of [0, .4, .785, 1.2]) { const now = stuck(33, .86, ang, cost), was = stuck(33, .86, ang, slow); assert.ok(now < .02 && now <= was, `${ang}: ${was} → ${now}`); }
});
test('несозданная земля — не стена: ждём без урона и летим дальше с той же скоростью; не дождались — поворачиваем', () => {
  let ready = false, hurt = 0; const w = new Walker(x => !ready && x >= 10 ? [[x - .5, 0, -99, x + .5, 200, 99]] : null); Object.assign(w, { floor: false, wings: () => true, mayfly: false, gap: (x: number) => !ready && x >= 10 }); w.onSound = () => hurt++; w.place(0, 100, 0); w.gliding = true; w.vx = 1.6; w.yaw = -90; w.pitch = 0;
  const go = (n: number) => { for (let i = 0; i < n; i++) w.tick({ fwd: 0, side: 0, jump: false, sprint: false }); };
  go(20); const x = w.x, v = w.vx; assert.ok(x < 10 && v > 1.3); go(5); assert.equal(w.x, x); assert.equal(w.vx, v);
  ready = true; go(10); assert.ok(w.x > x + 10); assert.equal(hurt, 0);
  ready = false; w.place(0, 100, 0); w.gliding = true; w.vx = 1.6; go(20); w.yaw = 90; go(80); assert.ok(w.x < 5, 'улетел обратно: ' + w.x); assert.equal(hurt, 0);
});

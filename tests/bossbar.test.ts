// Полоска босса: видна только гуляющему и только рядом, наружу — одни перемены
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { MOBS } from '../src/core/entity/kinds.ts';
import type { Barred } from '../src/core/entity/bossBar.ts';

const box = (x: number, y = 1) => [x - .3, y, -.3, x + .3, y + 1.8, .3];
function run(bar: (hp: number) => Barred | null) {
  const sent: any[] = [], c = new Core({ boxes: () => null, full: () => true, variants: () => new Map() } as any, m => { if (m.t === 'boss') sent.push(m); }), w = new World();
  for (let x = -3; x < 4; x++) for (let z = -3; z < 4; z++) w.set(`${x},0,${z}`, 'minecraft:stone');
  c.handle({ t: 'load', world: w.dump() } as any); const e: any = c.mobs.born('pig', .5, 1, .5); MOBS.pig.bar = m => bar(m.hp);
  const at = (b: number[] | null) => { c.handle({ t: 'player', box: b, guard: b ? { inv: true, eye: 1.62 } : undefined } as any); c.tick(1); return sent.splice(0); };
  return { c, e, at, end: () => { c.stop(); delete MOBS.pig.bar; } };
}
test('полоска: появилась, убыла, пропала', () => {
  const r = run(hp => ({ name: 'entity.minecraft.wither', color: 'purple', left: hp / 10, dark: true }));
  try {
    assert.deepEqual(r.at(null), []); const a = r.at(box(3)); assert.equal(a.length, 1); assert.deepEqual(a[0].set, [{ id: r.e.id, name: 'entity.minecraft.wither', color: 'purple', left: 1, dark: true }]);
    assert.deepEqual(r.at(box(3)), [], 'без перемен молчит'); r.e.hp = 5; assert.equal(r.at(box(3))[0].set[0].left, .5);
    assert.deepEqual(r.at(box(170))[0].gone, [r.e.id], 'ушёл далеко'); assert.equal(r.at(box(150))[0].set.length, 1, 'вернулся'); assert.equal(r.at(box(150, 300)).length, 0, 'высота не мешает');
    assert.deepEqual(r.at(null)[0].gone, [r.e.id], 'вышел из прогулки');
  } finally { r.end(); }
});
test('полоска боя: шаром вокруг точки; null — скрыта', () => {
  let on = true; const r = run(() => on ? { name: 'x', color: 'pink', left: 2, from: [0, 128, 0], reach: 192 } : null);
  try { assert.equal(r.at(box(100))[0].set[0].left, 1, 'доля — не больше целого'); assert.equal(r.at(box(150))[0].gone.length, 1); r.at(box(3)); on = false; assert.equal(r.at(box(3))[0].gone.length, 1); } finally { r.end(); }
});

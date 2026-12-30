// /locate: ближняя постройка и биом. Места построек сверены с игрой в своих тестах; здесь — что поиск находит то, что там и правда стоит, и ближнее
import test from 'node:test'; import assert from 'node:assert/strict';
import { Endless } from '../src/core/worldgen/endless.ts';
import { family } from '../src/core/player/commands.ts';
import { gameFile } from './worldgenData.ts';

const e = await Endless.load(31337n, gameFile), P = (e as any).places, at = [0, 70, 0];
test('постройки', async () => {
  for (const k of ['buried_treasure', 'igloo', 'stronghold', 'monument', 'ancient_city', 'trial_chambers', 'mansion']) { const t = performance.now(), f = (await e.locate({ kinds: [k], at }))!; assert.ok(f, k); const [x, z] = f.at; assert.ok((await P.at(x >> 4, z >> 4)).some((s: any) => s.kind === k), k); assert.equal(x & 15, k === 'buried_treasure' ? 9 : 0); console.log(k, f.at.join(), Math.round(performance.now() - t) + ' мс'); }
  const v = (await e.locate({ kinds: family('#village'), at }))!; assert.match(v.kind, /^village_/); const own = (await e.locate({ kinds: [v.kind], at }))!; assert.deepEqual(own.at, v.at); assert.equal(await e.locate({ kinds: ['fortress'], at }), null, 'Незера нет');
  const s = (await e.locate({ kinds: ['stronghold'], at }))!, d = (p: number[]) => Math.hypot(p[0] + 8, p[1] + 8); for (const q of P.groups.find((g: any) => g.at.rings).at.rings.slice(0, 3)) { const [a, b] = P.ring(q); assert.ok(d(s.at) <= Math.hypot(a * 16 + 8, b * 16 + 8) + 1e-6); }
});
test('биомы: ровно тот, что в найденной точке', async () => {
  for (const b of ['desert', 'jungle', 'lush_caves', 'deep_dark', 'mushroom_fields']) { const t = performance.now(), f = await e.locate({ biome: b, at }); console.log(b, f?.at.join() ?? 'нет', Math.round(performance.now() - t) + ' мс'); if (!f) continue; const [x, y, z] = f.at; assert.equal(P.biome(x, y, z), b); assert.equal(x & 31, 0); assert.equal(Math.abs((y - 70) % 64), 0); }
  assert.equal(await e.locate({ biome: 'nether_wastes', at }), null);
});

// Рассадник: файлы разных версий и обратно, яйцо, кто где появляется
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowed, likes, type Spot } from '../src/core/entity/spawnRules.ts';
import { tag } from '../src/core/world/entities.ts';
import { nestNBT, setNest } from '../src/core/world/block/entity/spawner.ts';
import { beOf, readNBT, writeNBT } from '../src/formats/nbt.ts';

const id = 'minecraft:mob_spawner', R = (n: number) => ({ int: () => n, float: () => 0, double: () => 0 });
test('файлы: 1.8, 1.12–1.17, 1.18+, коротко', () => {
  assert.deepEqual(beOf({ id: 'MobSpawner', EntityId: 'PigZombie', Delay: 20 }), { spawn: 'zombified_piglin' });
  assert.deepEqual(beOf({ id, SpawnData: { id: 'minecraft:cave_spider' }, SpawnPotentials: [{ Weight: 1, Entity: { id: 'minecraft:cave_spider' } }], Delay: 7 }), { spawn: 'cave_spider', Delay: 7 });
  assert.deepEqual(beOf({ id, SpawnData: { entity: { id: 'minecraft:zombie' } }, SpawnPotentials: [], MaxSpawnDelay: 800 }), { spawn: 'zombie' }); assert.deepEqual(beOf({ id, spawn: 'spider' }), { spawn: 'spider' }); assert.equal(beOf({ id }), null);
});
test('в файл и обратно — то же самое', () => {
  for (const d of [{ spawn: 'blaze' }, { spawn: 'zombie', SpawnData: { entity: { id: 'minecraft:zombie', IsBaby: 1 } }, SpawnPotentials: [{ weight: 2, data: { entity: { id: 'minecraft:zombie' } } }, { weight: 1, data: { entity: { id: 'minecraft:husk' } } }], Delay: 3, SpawnRange: 2 }] as any[])
    assert.deepEqual(beOf({ id, ...(readNBT(new Uint8Array(writeNBT('', nestNBT(d, tag)!) as any).buffer as any) as any) }), d);
  assert.deepEqual(setNest({ spawn: 'pig', SpawnRange: 2 }, 'cow'), { spawn: 'cow', SpawnRange: 2 });
});
test('правила: монстрам — темно, животным — трава и свет, мирная сложность', () => {
  const q = (o: Partial<Spot>, below = 'minecraft:stone'): Spot => ({ at: (_x, y) => y === -1 ? below : undefined, block: 0, sky: 0, raw: 0, diff: 2, biome: 'plains', top: 320, y: 64, ...o });
  assert.ok(allowed('zombie', q({}), R(0))); assert.ok(!allowed('zombie', q({ block: 1, raw: 1 }), R(7))); assert.ok(!allowed('zombie', q({ diff: 0 }), R(0))); assert.ok(allowed('blaze', q({ block: 14, raw: 14 }), R(0)));
  assert.ok(likes('blaze', q({ raw: 11 }))); assert.ok(!likes('blaze', q({ raw: 12 }))); assert.ok(!allowed('pig', q({ sky: 15, raw: 15 }), R(0))); assert.ok(allowed('pig', q({ sky: 15, raw: 15 }, 'minecraft:grass_block[snowy=false]'), R(0)));
});

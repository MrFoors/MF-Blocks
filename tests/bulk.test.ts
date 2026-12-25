// Проверка: npm test — большая правка «как /fill» (ядро пропускает тихие клетки внутри мазка) даёт тот же мир,
// что и честный проход по всем клеткам: рядом вода, лава, песок, факел, провод, редстоун-блок.
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import type { Cell } from '../src/server/protocol.ts';

const full = (s: string) => !/redstone_wire|torch|lever|button|repeater|comparator|lantern|water|lava|sand\b|air/.test(s);
const make = (bulk: boolean) => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const c = new Core({ boxes: s => collisionOf(s) ?? null, full, variants: () => new Map(), random: rnd }, () => {});
  c.bulk = bulk; c.handle({ t: 'load', world: new World().dump() }); return c;
};
const fast = make(true), slow = make(false);
// порядок палитры — от порядка правок, важны сами клетки
const flat = (w: World) => JSON.stringify([...w.entries()].map(String).sort());
const both = (cells: Cell[], why: string) => {
  for (const c of [fast, slow]) c.handle({ t: 'edit', cells });
  for (const c of [fast, slow]) { c.tickFluids(20); c.tickRedstone(6); c.stop(); }
  assert.equal(flat(fast.world), flat(slow.world), 'мир разошёлся: ' + why);
};
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, s: string | null) => {
  const out: Cell[] = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) out.push([`${x},${y},${z}`, s]); return out;
};
const W = 'minecraft:redstone_wire[east=none,north=none,power=0,south=none,west=none]';

both(box(-8, 8, 0, 0, -8, 8, 'minecraft:stone'), 'пол');
both([['0,1,0', 'minecraft:water[level=0]'], ['5,1,5', 'minecraft:lava[level=0]'], ['-6,1,-6', 'minecraft:redstone_block'], ['-6,1,-5', W], ['-6,1,-4', W],
  ['4,1,-4', 'minecraft:torch'], ['6,6,0', 'minecraft:sand']], 'механизмы');
// большой мазок подзола вокруг (не трава: та случайно вянет, и сравнивались бы случайности): рядом вода, лава, провод, факел; под песком
both(box(-7, 7, 1, 3, -7, 7, 'minecraft:podzol[snowy=false]').filter(([k]) => !['0,1,0', '5,1,5', '-6,1,-6', '-6,1,-5', '-6,1,-4', '4,1,-4'].includes(k)), 'трава вокруг механизмов');
assert.ok(fast.world.size > 800);
// на верх мазка — факел, вода, провод; потом мазок стираем снизу: факел и провод отваливаются, вода течёт вниз
both([['2,4,2', 'minecraft:torch'], ['-3,4,-3', 'minecraft:water[level=0]'], ['3,4,-3', W]], 'на мазке');
// стереть мазком: факел и провод без опоры, песок падает, вода течёт
both(box(-7, 7, 1, 3, -7, 7, null), 'стёрли');
assert.equal(fast.world.get('2,4,2'), undefined, 'факел без опоры отвалился'); assert.equal(fast.world.get('3,4,-3'), undefined, 'провод без опоры отвалился');
assert.ok(fast.world.get('-3,1,-3')?.includes('water'), 'вода стекла вниз');
// отмена — тоже одинаково
for (const c of [fast, slow]) { c.handle({ t: 'undo' }); c.tickFluids(20); c.tickRedstone(6); c.stop(); }
assert.equal(flat(fast.world), flat(slow.world), 'отмена разошлась');
console.log('большая правка как /fill — мир тот же');

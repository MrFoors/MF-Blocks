// Проверка: npm test — поршни и наблюдатель как в игре (26.3: PistonBaseBlock, PistonStructureResolver, ObserverBlock).
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';

const full = (s: string) => !/redstone_wire|torch|lever|button|repeater|comparator|lantern|sugar_cane|piston_head|water/.test(s);
const mk = () => {
  const core = new Core({ boxes: s => collisionOf(s) ?? null, full, variants: () => new Map() }, () => {});
  core.handle({ t: 'load', world: new World().dump() });
  const fl: [string, string][] = []; for (let x = -6; x <= 8; x++) for (let z = -6; z <= 8; z++) fl.push([`${x},0,${z}`, 'minecraft:stone']);
  core.handle({ t: 'edit', cells: fl }); return core;
};
const at = (c: Core, k: string) => c.world.get(k)?.replace('minecraft:', '');
const name = (c: Core, k: string) => at(c, k)?.replace(/\[.*/, '');
const set = (c: Core, cells: [string, string | null][]) => c.handle({ t: 'edit', cells });
const LON = 'minecraft:lever[face=floor,facing=north,powered=true]', LOFF = 'minecraft:lever[face=floor,facing=north,powered=false]';

// поршень толкает блок и втягивается; обычный оставляет блок, липкий тянет назад
for (const kind of ['piston', 'sticky_piston']) {
  const c = mk();
  set(c, [['0,1,0', `minecraft:${kind}[extended=false,facing=east]`], ['1,1,0', 'minecraft:oak_planks']]);
  set(c, [['0,1,-1', LON]]); c.tickRedstone(5);
  assert.equal(at(c, '0,1,0'), `${kind}[extended=true,facing=east]`, kind + ' выдвинут');
  assert.equal(name(c, '1,1,0'), 'piston_head'); assert.equal(name(c, '2,1,0'), 'oak_planks', 'доска сдвинута');
  set(c, [['0,1,-1', LOFF]]); c.tickRedstone(5);
  assert.equal(at(c, '0,1,0'), `${kind}[extended=false,facing=east]`, kind + ' втянут');
  if (kind === 'piston') { assert.equal(at(c, '1,1,0'), undefined); assert.equal(name(c, '2,1,0'), 'oak_planks', 'обычный не тянет'); }
  else { assert.equal(name(c, '1,1,0'), 'oak_planks', 'липкий тянет назад'); assert.equal(at(c, '2,1,0'), undefined); }
  c.stop();
}
// больше 12 блоков — не толкает; обсидиан — не толкает; факел и тростник — ломаются
{
  const c = mk(), row: [string, string][] = []; for (let x = 1; x <= 13; x++) row.push([`${x},1,0`, 'minecraft:oak_planks']);
  set(c, [['0,1,0', 'minecraft:piston[extended=false,facing=east]'], ...row, ['0,1,-1', LON]]); c.tickRedstone(5);
  assert.equal(at(c, '0,1,0'), 'piston[extended=false,facing=east]', '13 блоков — не толкает');
  set(c, [['13,1,0', null]]); set(c, [['0,1,-1', LOFF]]); set(c, [['0,1,-1', LON]]); c.tickRedstone(5); // поршень сам не узнает, что дальний блок убрали — дёрнуть рычаг
  assert.equal(name(c, '13,1,0'), 'oak_planks', '12 блоков — толкает'); assert.equal(name(c, '1,1,0'), 'piston_head');
  set(c, [['0,1,3', 'minecraft:piston[extended=false,facing=east]'], ['1,1,3', 'minecraft:obsidian'], ['0,1,2', LON]]); c.tickRedstone(5);
  assert.equal(at(c, '0,1,3'), 'piston[extended=false,facing=east]', 'обсидиан не двигается');
  set(c, [['0,1,6', 'minecraft:piston[extended=false,facing=east]'], ['1,1,6', 'minecraft:oak_planks'], ['2,1,6', 'minecraft:redstone_torch[lit=true]']]);
  set(c, [['0,1,5', LON]]); c.tickRedstone(5);
  assert.equal(name(c, '2,1,6'), 'oak_planks', 'доска на месте факела'); assert.equal(at(c, '3,1,6'), undefined, 'факел сломан');
  c.stop();
}
// слизь тянет соседей сбоку; мёд к слизи не липнет
{
  const c = mk();
  set(c, [['0,1,0', 'minecraft:sticky_piston[extended=false,facing=east]'], ['1,1,0', 'minecraft:slime_block'], ['1,2,0', 'minecraft:oak_planks'], ['1,1,1', 'minecraft:honey_block']]);
  set(c, [['0,1,-1', LON]]); c.tickRedstone(5);
  assert.equal(name(c, '2,1,0'), 'slime_block'); assert.equal(name(c, '2,2,0'), 'oak_planks', 'доска на слизи поехала');
  assert.equal(name(c, '1,1,1'), 'honey_block', 'мёд остался');
  set(c, [['0,1,-1', LOFF]]); c.tickRedstone(5);
  assert.equal(name(c, '1,1,0'), 'slime_block'); assert.equal(name(c, '1,2,0'), 'oak_planks', 'и вернулась');
  c.stop();
}
// наблюдатель: блок перед лицом поменялся — мигает 2 тика сзади, лампа загорается
{
  const c = mk();
  set(c, [['0,1,0', 'minecraft:observer[facing=east,powered=false]'], ['-1,1,0', 'minecraft:redstone_lamp[lit=false]']]);
  set(c, [['1,1,0', 'minecraft:oak_planks']]); c.tickRedstone(2);
  assert.equal(at(c, '0,1,0'), 'observer[facing=east,powered=true]', 'сработал через 2 тика');
  assert.equal(at(c, '-1,1,0'), 'redstone_lamp[lit=true]');
  c.tickRedstone(2); assert.equal(at(c, '0,1,0'), 'observer[facing=east,powered=false]', 'погас через 2');
  c.stop();
}
// ферма тростника: вырос третий блок — наблюдатель, поршень ломает второй, верх падает; первый остаётся
{
  const c = mk();
  set(c, [['0,0,0', 'minecraft:sand'], ['1,0,0', 'minecraft:water[level=0]'], ['0,1,0', 'minecraft:sugar_cane[age=0]'], ['0,2,0', 'minecraft:sugar_cane[age=0]'],
    ['0,2,-1', 'minecraft:piston[extended=false,facing=south]'], ['0,3,-1', 'minecraft:observer[facing=south,powered=false]'],
    ['0,2,-2', 'minecraft:stone'], ['0,3,-2', 'minecraft:redstone_wire[east=none,north=none,power=0,south=none,west=none]']]);
  c.tickRedstone(10);
  assert.equal(at(c, '0,2,-1'), 'piston[extended=false,facing=south]', 'пока не выросло — стоит');
  set(c, [['0,3,0', 'minecraft:sugar_cane[age=0]']]); c.tickRedstone(20);
  assert.equal(name(c, '0,1,0'), 'sugar_cane', 'нижний остался');
  assert.equal(at(c, '0,2,0'), undefined, 'второй срезан'); assert.equal(at(c, '0,3,0'), undefined, 'верхний упал');
  assert.equal(at(c, '0,2,-1'), 'piston[extended=false,facing=south]', 'поршень вернулся');
  c.stop();
}
// летающая машина (2 липких поршня, 2 наблюдателя, 4 слизи): сдвинутый наблюдатель срабатывает сам — машина летит дальше
{
  const c = mk(), Y = 5;
  set(c, [[`0,${Y},0`, 'minecraft:slime_block'], [`0,${Y},1`, 'minecraft:slime_block'], [`0,${Y},2`, 'minecraft:sticky_piston[extended=false,facing=north]'], [`0,${Y},3`, 'minecraft:observer[facing=south,powered=false]'],
    [`1,${Y},0`, 'minecraft:observer[facing=north,powered=false]'], [`1,${Y},1`, 'minecraft:sticky_piston[extended=false,facing=south]'], [`1,${Y},2`, 'minecraft:slime_block'], [`1,${Y},3`, 'minecraft:slime_block']]);
  set(c, [[`0,${Y},4`, 'minecraft:stone']]); set(c, [[`0,${Y},4`, null]]); // толчок: блок перед наблюдателем
  c.tickRedstone(100);
  let minz = 1e9; for (const [k, s] of c.world.entries()) if (s.includes('slime')) minz = Math.min(minz, +k.split(',')[2]);
  assert.ok(minz <= -8, 'машина улетела на север (сейчас z=' + minz + ')');
  c.stop();
}
console.log('piston ok');

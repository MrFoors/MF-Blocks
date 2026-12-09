// Проверка: npm test — рост растений как в игре (26.3: случайные тики, CropBlock, FarmlandBlock, SugarCaneBlock, StemBlock…).
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';

let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const full = (s: string) => !/redstone_wire|torch|lever|piston_head|water|wheat|sugar_cane|stem|farmland/.test(s);
const mk = (grow: number) => {
  const c = new Core({ boxes: s => collisionOf(s) ?? null, full, variants: () => new Map(), random: rnd }, () => {});
  c.handle({ t: 'load', world: new World().dump() });
  c.handle({ t: 'rules', rules: { flow: false, fire: false, gravity: true, redstone: true, grow } });
  const fl: [string, string][] = []; for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) fl.push([`${x},0,${z}`, 'minecraft:stone']);
  c.handle({ t: 'edit', cells: fl }); c.stop(); return c;
};
const at = (c: Core, k: string) => c.world.get(k)?.replace('minecraft:', '');
const set = (c: Core, cells: [string, string | null][]) => { c.handle({ t: 'edit', cells }); c.stop(); };

const box: [string, string][] = []; for (let a = -1; a <= 1; a++) for (let b = 0; b <= 2; b++) for (let d = -1; d <= 1; d++) if (a || d || b === 2) box.push([`${5 + a},${1 + b},${5 + d}`, 'minecraft:stone']); // закрытая коробка: света нет
// пшеница на мокрой пашне у воды вырастает; под крышей без света — нет; пашня без воды и посевов сохнет в землю
{
  const c = mk(300);
  set(c, [['0,1,0', 'minecraft:farmland[moisture=0]'], ['1,1,0', 'minecraft:water[level=0]'], ['0,2,0', 'minecraft:wheat[age=0]'],
    ['5,1,5', 'minecraft:farmland[moisture=7]'], ['5,2,5', 'minecraft:wheat[age=0]'], ...box,
    ['-5,1,-5', 'minecraft:farmland[moisture=7]']]);
  c.tickGrow(3000);
  assert.equal(at(c, '0,1,0'), 'farmland[moisture=7]', 'пашня у воды намокла');
  assert.equal(at(c, '0,2,0'), 'wheat[age=7]', 'пшеница выросла');
  assert.equal(at(c, '5,2,5'), 'wheat[age=0]', 'в закрытой коробке без света не растёт');
  assert.equal(at(c, '-5,1,-5'), 'dirt', 'сухая пустая пашня — земля');
}
// выключено — не растёт
{
  const c = mk(0);
  set(c, [['0,1,0', 'minecraft:farmland[moisture=7]'], ['1,1,0', 'minecraft:water[level=0]'], ['0,2,0', 'minecraft:wheat[age=0]']]);
  c.tickGrow(3000); assert.equal(at(c, '0,2,0'), 'wheat[age=0]');
}
// тростник растёт до 3 блоков; стебель тыквы даёт тыкву рядом и цепляется к ней
{
  const c = mk(300);
  set(c, [['0,0,0', 'minecraft:sand'], ['1,0,0', 'minecraft:water[level=0]'], ['0,1,0', 'minecraft:sugar_cane[age=0]'],
    ['4,1,4', 'minecraft:farmland[moisture=7]'], ['4,2,4', 'minecraft:pumpkin_stem[age=0]'], ['3,1,4', 'minecraft:dirt'], ['5,1,4', 'minecraft:dirt'], ['4,1,3', 'minecraft:dirt'], ['4,1,5', 'minecraft:dirt'], ['3,0,3', 'minecraft:water[level=0]']]);
  c.tickGrow(8000);
  assert.equal(at(c, '0,2,0')?.replace(/\[.*/, ''), 'sugar_cane'); assert.equal(at(c, '0,3,0')?.replace(/\[.*/, ''), 'sugar_cane'); assert.equal(at(c, '0,4,0'), undefined, 'не выше 3');
  assert.match(at(c, '4,2,4')!, /^attached_pumpkin_stem\[facing=/, 'стебель прицепился');
  const fk = ['3,2,4', '5,2,4', '4,2,3', '4,2,5'].filter(k => at(c, k) === 'pumpkin'); assert.equal(fk.length, 1, 'одна тыква');
  set(c, [[fk[0], null]]); assert.equal(at(c, '4,2,4'), 'pumpkin_stem[age=7]', 'тыкву сломали — стебель выпрямился');
}
// тростниковая ферма целиком: тростник растёт сам, наблюдатель видит третий блок, поршень срезает
{
  const c = mk(300);
  set(c, [['0,0,0', 'minecraft:sand'], ['1,0,0', 'minecraft:water[level=0]'], ['0,1,0', 'minecraft:sugar_cane[age=0]'],
    ['0,2,-1', 'minecraft:piston[extended=false,facing=south]'], ['0,3,-1', 'minecraft:observer[facing=south,powered=false]'],
    ['0,2,-2', 'minecraft:stone'], ['0,3,-2', 'minecraft:redstone_wire[east=none,north=none,power=0,south=none,west=none]']]);
  let cuts = 0, was = false;
  for (let t = 0; t < 20000; t++) { c.tickGrow(1); c.tickRedstone(1); const ext = at(c, '0,2,-1')!.includes('extended=true'); if (ext && !was) cuts++; was = ext; }
  c.stop();
  assert.ok(cuts >= 2, 'ферма срезала тростник несколько раз: ' + cuts);
  assert.equal(at(c, '0,1,0')?.replace(/\[.*/, ''), 'sugar_cane', 'нижний остаётся');
}
// бамбук: росток — бамбук, растёт до 12–16, толстеет, листья большие наверху
{
  const c = mk(300);
  set(c, [['0,1,0', 'minecraft:grass_block[snowy=false]'], ['0,2,0', 'minecraft:bamboo_sapling[stage=0]']]);
  c.tickGrow(30000);
  let h = 0; while (at(c, `0,${2 + h},0`)?.startsWith('bamboo[')) h++;
  assert.ok(h >= 12 && h <= 16, 'высота бамбука ' + h);
  assert.match(at(c, '0,2,0')!, /age=1/, 'ствол толстый');
  assert.match(at(c, `0,${1 + h},0`)!, /leaves=large/, 'наверху большие листья');
}
// пол сцены: растения на нём не держатся (семена, цветок), остальное стоит (факел, рельсы…)
{
  const c = mk(3);
  set(c, [['20,0,20', 'minecraft:wheat[age=0]'], ['22,0,20', 'minecraft:poppy'], ['24,0,20', 'minecraft:torch']]);
  assert.equal(at(c, '20,0,20'), undefined, 'семена на полу'); assert.equal(at(c, '22,0,20'), undefined, 'цветок на полу'); assert.equal(at(c, '24,0,20'), 'torch', 'факел на полу стоит (не растение — решение 2026-12-09)');
}
// саженец сам вырастает в дерево (стадия, потом дерево)
{
  const c = mk(300);
  set(c, [['0,1,0', 'minecraft:grass_block[snowy=false]'], ['0,2,0', 'minecraft:oak_sapling[stage=0]']]);
  c.tickGrow(6000);
  assert.match(at(c, '0,2,0')!, /^oak_log/, 'дуб вырос');
}
// костная мука: пшеница подрастает на 2–5, саженец за несколько раз — дерево, бамбук +1–2, ягоды +1; камень — ничего; отмена возвращает
{
  const c = mk(0), meal = (k: string) => { c.handle({ t: 'bonemeal', k }); c.stop(); };
  set(c, [['0,1,0', 'minecraft:farmland[moisture=7]'], ['0,2,0', 'minecraft:wheat[age=0]'], ['3,1,3', 'minecraft:grass_block[snowy=false]'], ['3,2,3', 'minecraft:birch_sapling[stage=0]'],
    ['-3,1,-3', 'minecraft:grass_block[snowy=false]'], ['-3,2,-3', 'minecraft:sweet_berry_bush[age=0]']]);
  meal('0,2,0'); const a = +/age=(\d)/.exec(at(c, '0,2,0')!)![1]; assert.ok(a >= 2 && a <= 5, 'пшеница +2…5: ' + a);
  for (let i = 0; i < 4; i++) meal('0,2,0'); assert.equal(at(c, '0,2,0'), 'wheat[age=7]');
  for (let i = 0; i < 40 && !at(c, '3,2,3')!.startsWith('birch_log'); i++) meal('3,2,3'); assert.match(at(c, '3,2,3')!, /^birch_log/, 'берёза выросла');
  meal('-3,2,-3'); assert.equal(at(c, '-3,2,-3'), 'sweet_berry_bush[age=1]');
  c.handle({ t: 'undo' }); c.stop(); assert.equal(at(c, '-3,2,-3'), 'sweet_berry_bush[age=0]', 'отмена');
  const n = c.hist.length; meal('5,0,5'); assert.equal(c.hist.length, n, 'по камню — ничего');
}
console.log('grow ok');

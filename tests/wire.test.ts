// Проверка: npm test — редстоун как в игре (баги с телефона, 2026-12-07): провод соединяется в линии (RedstoneWireBlock),
// на тонких блоках (факел, фонарь) ничего не держится — даже если модель ещё не загружена.
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { parse, place, setBlocks, use } from '../src/core/world/blocks.ts';

const full = (s: string) => !/redstone_wire|torch|lever|button|repeater|comparator|lantern/.test(s);
const core = new Core({ boxes: s => collisionOf(s) ?? null, full, variants: () => new Map() }, () => {});
core.handle({ t: 'load', world: new World().dump() });
const fl: [string, string][] = []; for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) fl.push([`${x},0,${z}`, 'minecraft:stone']);
core.handle({ t: 'edit', cells: fl });
const W = 'minecraft:redstone_wire[east=none,north=none,power=0,south=none,west=none]';
const sides = (k: string) => { const p = parse(core.world.get(k)!).props; return [p.north, p.east, p.south, p.west].join(' '); };

// одна пыль — крестом (как в игре с 1.16), не точкой
core.handle({ t: 'edit', cells: [['0,1,0', W]] });
assert.equal(sides('0,1,0'), 'side side side side', 'одиночная пыль — крест');
// две рядом — линия восток-запад
core.handle({ t: 'edit', cells: [['1,1,0', W]] });
assert.equal(sides('0,1,0'), 'none side none side'); assert.equal(sides('1,1,0'), 'none side none side');
// убрали соседа — снова крест
core.handle({ t: 'edit', cells: [['1,1,0', null]] });
assert.equal(sides('0,1,0'), 'side side side side');
// повторитель: провод тянется только вдоль его оси
core.handle({ t: 'edit', cells: [['3,1,3', W], ['4,1,3', 'minecraft:repeater[delay=1,facing=north,locked=false,powered=false]']] });
assert.equal(sides('3,1,3'), 'side side side side', 'сбоку от повторителя — не тянется (крест)');
core.handle({ t: 'edit', cells: [['4,1,2', W]] });
assert.equal(sides('4,1,2'), 'side none side none', 'по оси повторителя — линия к нему');
// по блоку вверх: провод на полу, рядом блок с проводом сверху — «up»
core.handle({ t: 'edit', cells: [['-3,1,0', W], ['-2,1,0', 'minecraft:stone'], ['-2,2,0', W]] });
assert.equal(parse(core.world.get('-3,1,0')!).props.east, 'up', 'провод поднимается по блоку');
// на редстоун-факеле и фонаре ничего не стоит (модели не загружены — всё равно нельзя)
core.handle({ t: 'edit', cells: [['-4,1,-4', 'minecraft:redstone_torch[lit=true]']] });
core.handle({ t: 'edit', cells: [['-4,2,-4', 'minecraft:redstone_torch[lit=true]']] });
assert.equal(core.world.get('-4,2,-4'), undefined, 'факел на факеле');
core.handle({ t: 'edit', cells: [['-2,1,-4', 'minecraft:lantern[hanging=false,waterlogged=false]']] });
core.handle({ t: 'edit', cells: [['-2,2,-4', 'minecraft:lantern[hanging=false,waterlogged=false]']] });
assert.equal(core.world.get('-2,2,-4'), undefined, 'фонарь на фонаре');
// повторитель и компаратор: смотрю на север — стрелка (выход) на север, FACING = юг (DiodeBlock: взгляд, развёрнутый)
const nsew = ['north', 'south', 'east', 'west'];
setBlocks({ repeater: { props: { facing: nsew, delay: ['1', '2', '3', '4'], locked: ['true', 'false'], powered: ['true', 'false'] }, def: { facing: 'north', delay: '1', locked: 'false', powered: 'false' } },
  comparator: { props: { facing: nsew, mode: ['compare', 'subtract'], powered: ['true', 'false'] }, def: { facing: 'north', mode: 'compare', powered: 'false' } } }, [], 1);
for (const n of ['repeater', 'comparator']) assert.equal(parse(place(n, { normal: [0, 1, 0], look: [0, -.5, -1], hit: [0, 0, 0] })[0][3]).props.facing, 'south', n);
setBlocks({ hopper: { props: { facing: ['down', ...nsew], enabled: ['true', 'false'] }, def: { facing: 'down', enabled: 'true' } } }, [], 1);
const hop = (normal: number[]) => parse(place('hopper', { normal, look: [0, -.5, -1], hit: [0, 0, 0] })[0][3]).props.facing;
assert.equal(hop([1, 0, 0]), 'west', 'нажал по восточной грани блока — носик на запад, в этот блок');
assert.equal(hop([0, 0, -1]), 'south'); assert.equal(hop([0, 1, 0]), 'down'); assert.equal(hop([0, -1, 0]), 'down');
// нажатие на провод: крест ↔ точка (одиночный); провод с соседями по кругу — остаётся крестом
const tap = (k: string) => { const ns = use(core.world.get(k)!); if (ns) core.handle({ t: 'edit', cells: [[k, ns]], raw: true }); };
core.handle({ t: 'edit', cells: [['0,1,3', W]] });
tap('0,1,3'); assert.equal(sides('0,1,3'), 'none none none none', 'крест → точка');
tap('0,1,3'); assert.equal(sides('0,1,3'), 'side side side side', 'точка → крест');
core.handle({ t: 'edit', cells: [['-1,1,3', W], ['1,1,3', W], ['0,1,2', W], ['0,1,4', W]] });
tap('0,1,3'); assert.equal(sides('0,1,3'), 'side side side side', 'с четырьмя соседями — крест');
assert.equal(use(core.world.get('1,1,3')!), null, 'линия не переключается');
core.stop();
console.log('wire ok');

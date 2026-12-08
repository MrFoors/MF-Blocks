// Проверка: npm test — данные игры (Э1, docs/core-plan.md). Таблица data/game/<версия>/states.json.gz выгружена самой игрой
// (сервер без экрана в GitHub Actions, MF-GameDump); сгенерированные из неё таблицы ядра не устарели, и наши правила с ней сходятся.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { F, load, render, renderPush, renderStates } from '../tools/gamedata.ts';
import { FLAG, info, sturdy } from '../src/core/world/game.ts';
import { faceFull, sturdyTop, centerSupport } from '../src/core/world/shapes.ts';
import { ticks } from '../src/core/world/grow.ts';
import { INERT } from '../src/core/world/gen/inert.ts';

const root = new URL('..', import.meta.url).pathname, g = load(root), s = g.states;
assert.equal(g.version, '26.3');
assert.ok(g.blocks.length > 1200 && s.block.length > 35000, 'вся таблица: блоки и состояния');

// сгенерированное — из этой же таблицы (иначе: node tools/gamedata.ts)
assert.equal(readFileSync(`${root}src/core/world/gen/inert.ts`, 'utf8'), render(g), 'gen/inert.ts устарел — node tools/gamedata.ts');
assert.equal(readFileSync(`${root}src/core/world/gen/push.ts`, 'utf8'), renderPush(g), 'gen/push.ts устарел — node tools/gamedata.ts');
assert.equal(readFileSync(`${root}src/core/world/gen/states.ts`, 'utf8'), renderStates(g), 'gen/states.ts устарел — node tools/gamedata.ts');

// формы и опора — по данным игры, для любого состояния по строке (свойства не указаны — как по умолчанию)
for (let id = 0; id < s.block.length; id += 97) { // каждое 97-е состояние: строка → то же, что выгрузила игра
  const b = s.block[id]; if (b < 0) continue; const i = info(g.blocks[b].name + (s.props[id] ? `[${s.props[id]}]` : ''))!;
  assert.ok(i, g.blocks[b].name); assert.equal(i.sturdy, s.sturdy[id]); assert.equal(i.center, s.center[id]); assert.equal(i.flags, s.flags[id]);
}
assert.equal(info('minecraft:nope'), null);
assert.ok(sturdyTop('minecraft:stone') && sturdyTop('minecraft:oak_slab[type=top,waterlogged=false]') && !sturdyTop('minecraft:oak_slab[type=bottom,waterlogged=false]'));
assert.ok(!sturdyTop('minecraft:oak_fence') && centerSupport('minecraft:oak_fence', 'up'), 'на заборе факел стоит (середина), а целого верха нет');
assert.ok(faceFull('minecraft:glass', 'up') && !(info('minecraft:glass')!.flags & FLAG.conductor), 'стекло целое, но сигнал не проводит');
assert.ok(!(info('minecraft:oak_leaves')!.flags & FLAG.conductor) && !(info('minecraft:redstone_block')!.flags & FLAG.conductor) && !!(info('minecraft:stone')!.flags & FLAG.conductor));
assert.equal(Math.max(...info('minecraft:oak_fence')!.collision.map(b => b[4])), 1, 'забор — столкновение 1,5 блока');
assert.ok(sturdy(info('minecraft:stone')!, 'down', 'rigid'));

// реакции блоков — как в коде игры
const blk = (n: string) => g.blocks.find(b => b.name === 'minecraft:' + n)!;
assert.deepEqual(Object.keys(blk('stone').hooks), [], 'у камня нет реакций');
assert.ok(blk('redstone_wire').hooks.neighborChanged && blk('redstone_torch').hooks.tick && blk('sand').hooks.onPlace, 'провод, факел, песок реагируют');
assert.ok(blk('sand').class.includes('FallingBlock'));

// тихие для правки как /fill: камень и сухая трава — да; песок (падает), шалкер (компаратор), блок редстоуна (сигнал) — нет
assert.equal(INERT.stone, 1); assert.deepEqual(INERT.grass_block, ['snowy=false']);
for (const n of ['sand', 'shulker_box', 'redstone_block', 'water', 'air', 'observer', 'tube_coral_block']) assert.equal(INERT[n], undefined, n + ' не тихий');

// наш рост тикает только там, где тикает игра (isRandomlyTicking)
const bad: string[] = [];
s.block.forEach((b, id) => { if (b < 0) return; const st = g.blocks[b].name + (s.props[id] ? `[${s.props[id]}]` : ''); if (ticks(st) && !(s.flags[id] & F.randomTick)) bad.push(st); });
assert.deepEqual(bad, [], 'рост тикает там, где игра не тикает');
console.log('данные игры', g.version + ':', g.blocks.length, 'блоков,', s.block.length, 'состояний; тихих блоков', Object.keys(INERT).length);

// Проверка: npm test — данные игры (Э1, docs/core-plan.md). Таблица data/game/<версия>/states.json.gz выгружена самой игрой
// (сервер без экрана в GitHub Actions, MF-GameDump); сгенерированные из неё таблицы ядра не устарели, и наши правила с ней сходятся.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { F, load, render, renderPush } from '../tools/gamedata.ts';
import { ticks } from '../src/core/world/grow.ts';
import { INERT } from '../src/core/world/gen/inert.ts';

const root = new URL('..', import.meta.url).pathname, g = load(root), s = g.states;
assert.equal(g.version, '26.3');
assert.ok(g.blocks.length > 1200 && s.block.length > 35000, 'вся таблица: блоки и состояния');

// сгенерированное — из этой же таблицы (иначе: node tools/gamedata.ts)
assert.equal(readFileSync(`${root}src/core/world/gen/inert.ts`, 'utf8'), render(g), 'gen/inert.ts устарел — node tools/gamedata.ts');
assert.equal(readFileSync(`${root}src/core/world/gen/push.ts`, 'utf8'), renderPush(g), 'gen/push.ts устарел — node tools/gamedata.ts');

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

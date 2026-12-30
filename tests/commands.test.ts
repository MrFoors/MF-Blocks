// Команды чата: разбор, ошибки, подсказки и «что писать дальше» — как в Brigadier и CommandSuggestions игры
import test from 'node:test'; import assert from 'node:assert/strict';
import { hints, parse, usage, wrong } from '../src/core/player/brigadier.ts';
import { point, tree, vec3 } from '../src/core/player/commands.ts';
import { Reader } from '../src/core/player/brigadier.ts';

const T = tree(true, true), list = (s: string, t = T, look?: number[]) => hints(parse(t, s), s.length, { look: () => look ?? null }).map(h => s.slice(0, h.from) + h.text), err = (s: string) => { const e = wrong(parse(T, s)); return e && [e.key, e.at, e.around]; }, got = (s: string) => parse(T, s).steps.map(q => q.value ?? q.node.name);
test('подсказки: по началу слова, правила — и по части после «_», по алфавиту', () => {
  assert.deepEqual(list('/', tree(true, false)), ['/help', '/seed']); assert.deepEqual(list('/', tree(false, true)), ['/teleport', '/tp']); assert.deepEqual(list('/we'), ['/weather']); assert.deepEqual(list('/weather '), ['/weather clear', '/weather rain', '/weather thunder']); assert.deepEqual(list('/weather rain'), []);
  assert.deepEqual(list('/time set '), ['day', 'midnight', 'night', 'noon'].map(m => '/time set minecraft:' + m)); assert.deepEqual(list('/time set mid'), ['/time set minecraft:midnight']); assert.deepEqual(list('/time add 5'), ['/time add 5d', '/time add 5s', '/time add 5t']);
  assert.deepEqual(list('/gamerule keep'), ['/gamerule keep_inventory']); assert.deepEqual(list('/gamerule keep_inventory t'), ['/gamerule keep_inventory true']); assert.ok(!list('/gamerule ').includes('/gamerule locator_bar'), 'ещё не действует — не подсказываем');
  const E = tree(false, true); assert.deepEqual(list('/tp ', E), ['/tp ~', '/tp ~ ~', '/tp ~ ~ ~']); assert.deepEqual(list('/tp '), ['@a', '@e', '@n', '@p', '@r', '@s', '~', '~ ~', '~ ~ ~'].map(v => '/tp ' + v)); assert.deepEqual(list('/tp 5 ', E), ['/tp 5 ~', '/tp 5 ~ ~']); assert.deepEqual(list('/tp ^', E), ['/tp ^ ^', '/tp ^ ^ ^']); assert.deepEqual(list('/tp ', E, [1.5, 64, -2]), ['/tp 1.50', '/tp 1.50 64.00', '/tp 1.50 64.00 -2.00']); assert.deepEqual(list('/tp 1 2 3'), []);
});
test('ошибки: что не так и где', () => {
  for (const s of ['/seed', '/tp 1 2 3', '/tp ~ ~10 ~', '/time set 5s', '/time set day', '/gamerule raids false', '/difficulty', '/weather clear']) assert.equal(err(s), null, s);
  assert.deepEqual(err('/нет'), ['command.unknown.command', 1, '/<--[HERE]']); assert.deepEqual(err('/time set'), ['command.unknown.command', 9, '/time set<--[HERE]']); assert.deepEqual(err('/weather снег'), ['command.unknown.argument', 9, '/weather <--[HERE]']); assert.deepEqual(err('/seed 5'), ['command.unknown.argument', 6, '/seed <--[HERE]']);
  assert.equal(err('/summon cow 1 2')![0], 'argument.pos3d.incomplete'); assert.equal(err('/summon cow 1 ^ 3')![0], 'argument.pos.mixed'); assert.equal(err('/summon cow 1 2 x')![0], 'parsing.double.expected'); assert.equal(err('/gamerule random_tick_speed -1')![0], 'argument.integer.low'); assert.deepEqual(err('/gamerule raids да'), ['parsing.bool.expected', 16, '...ule raids <--[HERE]']); assert.equal(err('/time add 5x')![0], 'argument.time.invalid_unit'); assert.equal(err('/gamemode zen')![0], 'argument.gamemode.invalid');
  assert.deepEqual(got('/time set 1d'), ['time', 'set', 24000]); assert.deepEqual(got('/time add -5'), ['time', 'add', -5]); assert.equal(wrong(parse(tree(true, false), '/tp 1 2 3'))!.key, 'command.unknown.command', 'команды запрещены');
});
test('что писать дальше', () => {
  const use = (s: string) => usage(parse(T, s), s.length); assert.deepEqual(use('/tp '), { from: 4, lines: ['<location>', '<destination>', '<targets> (<location>|<destination>)'] }); assert.deepEqual(use('/gamerule raids '), { from: 16, lines: ['[<value>]'] }); assert.deepEqual(use('/time set '), { from: 10, lines: ['<time>', '<timemarker>'] }); assert.deepEqual(use('/weather ').lines, []);
});
test('координаты: целое x и z — середина блока, «~» — от себя, «^» — по взгляду', () => {
  const at = (s: string, look = [0, 0]) => point(vec3.read(new Reader(s)) as any, [10.3, 64, -5.7], look).map(v => +v.toFixed(6));
  assert.deepEqual(at('100 70 -200'), [100.5, 70, -199.5]); assert.deepEqual(at('100.0 70.5 -200.25'), [100, 70.5, -200.25]); assert.deepEqual(at('~ ~10 ~-1.5'), [10.3, 74, -7.2]);
  assert.deepEqual(at('^ ^ ^5'), [10.3, 64, -.7]); assert.deepEqual(at('^1 ^ ^'), [11.3, 64, -5.7]); assert.deepEqual(at('^ ^ ^5', [90, 0]), [5.3, 64, -5.7]); assert.deepEqual(at('^ ^ ^5', [0, 90]), [10.3, 59, -5.7]); assert.deepEqual(at('^ ^2 ^'), [10.3, 66, -5.7]);
});

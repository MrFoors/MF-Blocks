// Дёрн (SpreadingSnowyBlock): накрыли — через время земля, открытая земля рядом с дёрном зарастает; и что уступает место блоку (canBeReplaced).
// Под чем дёрн умирает — по записи игры (сцена turf: 49 блоков, ускоренные случайные тики; какой именно тик — случайно, сверяем итог)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Growth } from '../src/core/world/grow.ts';
import { yields } from '../src/core/world/blocks.ts';
import { setModels } from '../src/core/world/shapes.ts';

setModels(() => undefined); const G = 'minecraft:grass_block[snowy=false]', D = 'minecraft:dirt', K = (x: number, y: number, z: number) => `${x},${y},${z}`;
const make = (speed: number) => { const m = new Map<string, string>(), g = new Growth((x, y, z) => m.get(K(x, y, z)), (x, y, z, s) => { s ? m.set(K(x, y, z), s) : m.delete(K(x, y, z)); }, Math.random, () => 20); g.speed = speed; return { m, g }; };
const name = (s = '') => s.replace(/^minecraft:|\[.*/g, '');

test('под чем дёрн становится землёй — как в игре', () => {
  const sc = JSON.parse(readFileSync(new URL('./scenes/turf.json', import.meta.url), 'utf8')), r = JSON.parse(readFileSync(new URL('../data/game/26.3/scenes/turf.json', import.meta.url), 'utf8')), game = new Map<string, string>();
  for (const [x, y, z, s] of [...r.start, ...r.ticks.flat()]) game.set(K(x, y, z), s); const { m, g } = make(1500); for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) { m.set(K(x, 9, z), D); m.set(K(x, 10, z), G); }
  const covers = sc.actions.map((a: any[]) => a.slice(2)) as [number, number, number, string][]; for (const [x, y, z] of covers) { const s = game.get(K(x, y, z)); if (s && !/:air$/.test(s)) m.set(K(x, y, z), s); } g.touch([...m.keys()]); for (let i = 0; i < 300; i++) g.step();
  const bad: string[] = []; let dead = 0; for (const [x, y, z, s] of covers) { const a = name(game.get(K(x, y - 1, z))), b = name(m.get(K(x, y - 1, z))); if (a === 'dirt') dead++; if (a !== b) bad.push(`${s}: игра ${a}, ядро ${b}`); } assert.deepEqual(bad, []); assert.ok(dead > 10 && dead < covers.length - 10, `умер под ${dead}`);
});
test('земля зарастает от дёрна рядом; далеко, под блоком, под водой — нет; нечему меняться — не тикает', () => {
  const { m, g } = make(3000); for (let x = 0; x < 8; x++) m.set(K(x, 0, 0), x ? D : G); m.set('20,0,0', D); m.set('3,0,1', D); m.set('3,1,1', 'minecraft:stone'); m.set('4,0,1', D); m.set('4,1,1', 'minecraft:water[level=0]'); g.touch([...m.keys()]); for (let i = 0; i < 4000 && g.busy; i++) g.step();
  for (let x = 0; x < 8; x++) assert.equal(m.get(K(x, 0, 0)), G, 'x=' + x); for (const k of ['20,0,0', '3,0,1', '4,0,1']) assert.equal(m.get(k), D, k); assert.ok(!g.busy, 'заснуло');
  m.set('0,1,0', 'minecraft:stone'); g.touch(['0,1,0']); assert.ok(g.busy); for (let i = 0; i < 4000 && g.busy; i++) g.step(); assert.equal(m.get('0,0,0'), D); m.delete('0,1,0'); g.touch(['0,1,0']); for (let i = 0; i < 4000 && g.busy; i++) g.step(); assert.equal(m.get('0,0,0'), G, 'открыли — заросло'); assert.ok(!g.busy);
});
test('скорость: накрытый дёрн живёт в среднем 4096 / 3 тиков', () => {
  const { m, g } = make(3); for (let i = 0; i < 4000; i++) { m.set(K(i * 3, 0, 0), G); m.set(K(i * 3, 1, 0), 'minecraft:stone'); } g.touch([...m.keys()]); for (let i = 0; i < 1365; i++) g.step(); let left = 0; for (const s of m.values()) if (s === G) left++; assert.ok(Math.abs(left / 4000 - Math.exp(-1)) < .04, 'осталось ' + left / 4000);
});
test('уступают место: трава, папоротник, куст, лозы, вода, слой снега; цветы, саженцы, факел — нет', () => {
  for (const n of ['short_grass', 'tall_grass[half=lower]', 'fern', 'dead_bush', 'vine[north=true]', 'fire', 'water[level=0]', 'snow[layers=1]', 'leaf_litter']) assert.ok(yields('minecraft:' + n, 'stone'), n); for (const n of ['poppy', 'dandelion', 'oak_sapling', 'torch', 'white_carpet', 'snow[layers=2]', 'stone', 'pink_petals']) assert.ok(!yields('minecraft:' + n, 'stone'), n);
  assert.ok(!yields('minecraft:short_grass', 'short_grass'), 'тем же — нет');
});

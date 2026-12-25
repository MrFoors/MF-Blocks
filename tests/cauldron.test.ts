// Котёл рукой: что остаётся в руке — как в записи игры (сцена cauldron-hand); дождь и снег наполняют по уровню
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { rained } from '../src/core/world/cauldron.ts';
import { setBiomeData } from '../src/core/world/biomes.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { touch } from '../src/core/world/touch.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
test('в руке после котла — то же, что в игре', () => {
  const sc = read('tests/scenes/cauldron-hand.json'), rec = read('data/game/26.3/scenes/cauldron-hand.json'), at = new Map<string, string>(), M = 'minecraft:'; for (const c of sc.setup) if (c.length === 4) at.set(c.slice(0, 3).join(), c[3]);
  const got = sc.actions.map((a: any[]) => { const k = a.slice(2, 5).join(), up = at.get(`${a[2]},${a[3] + 1},${a[4]}`), d = touch(at.get(k), a[6].replace(M, ''), a[7], /water/.test(up ?? '')); if (d?.to) at.set(k, d.to);
    const own = { id: a[6], count: 1, ...(a[7] ? { components: a[7] } : {}) }, it = !d ? own : d.wash ? { ...own, components: d.wash } : d.spend ? d.give : own; if (it?.components && !Object.keys(it.components).length) delete (it as any).components; return [a[0], it]; });
  assert.deepEqual(got, rec.hands);
});
test('дождь: пустой и водяной, снег: пустой и снежный; полный — нет', () => {
  assert.deepEqual([rained('minecraft:cauldron', false), rained('minecraft:water_cauldron[level=2]', false), rained('minecraft:water_cauldron[level=3]', false), rained('minecraft:water_cauldron[level=1]', true), rained('minecraft:cauldron', true), rained('minecraft:lava_cauldron', false)],
    ['minecraft:water_cauldron[level=1]', 'minecraft:water_cauldron[level=3]', null, null, 'minecraft:powder_snow_cauldron[level=1]', null]);
});
test('дождь в равнине наливает котёл под небом, под крышей и в пустыне — нет', () => {
  setBiomeData({ plains: { temperature: .8, downfall: .4 }, desert: { temperature: 2, downfall: 0 }, snowy_plains: { temperature: 0, downfall: .5 } });
  const run = (biome: string) => { const w = new World(); w.bioDef = biome; for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); w.set('3,1,3', 'minecraft:cauldron'); w.set('6,1,6', 'minecraft:cauldron'); w.set('6,3,6', 'minecraft:stone');
    const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}); c.handle({ t: 'load', world: w.dump() }); c.handle({ t: 'rules', rules: { ...c.rules, weather: true, grow: 3 } }); c.stop(); for (let i = 0; i < 400; i++) { c.weather.column(3, 3); c.weather.column(6, 6); } return [c.world.get('3,1,3'), c.world.get('6,1,6')].map(s => s!.replace('minecraft:', '')); };
  assert.deepEqual(run('plains'), ['water_cauldron[level=3]', 'cauldron']); assert.deepEqual(run('desert'), ['cauldron', 'cauldron']); assert.deepEqual(run('snowy_plains'), ['powder_snow_cauldron[level=3]', 'cauldron']);
});

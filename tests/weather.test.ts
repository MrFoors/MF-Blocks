// Проверка: npm test — лёд и снег по биому как в игре (26.3: tickPrecipitation, Biome.shouldFreeze/shouldSnow, таяние от света).
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { setBiomeData } from '../src/core/world/biomes.ts';

setBiomeData({ plains: { temperature: .8, downfall: .4, effects: { water_color: '#3f76e4' } }, snowy_plains: { temperature: 0, downfall: .5, effects: { water_color: '#3d57d6' } } });
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const full = (s: string) => !/water|torch|snow\[|short_grass/.test(s);
const mk = (biome: string, weather: boolean) => {
  const c = new Core({ boxes: s => /water|short_grass/.test(s) ? [] : collisionOf(s) ?? [[0, 0, 0, 1, 1, 1]], full, variants: () => new Map(), random: rnd }, () => {});
  c.handle({ t: 'load', world: new World().dump() });
  c.handle({ t: 'rules', rules: { flow: false, fire: false, gravity: true, redstone: true, grow: 300, weather } });
  const cells: [string, string][] = []; for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) cells.push([`${x},0,${z}`, x >= 4 && x < 8 && z >= 4 && z < 8 ? 'minecraft:water[level=0]' : 'minecraft:grass_block[snowy=false]']);
  c.handle({ t: 'edit', cells }); c.handle({ t: 'apply', changes: [['v:*', null, biome]] }); c.stop(); return c;
};
const at = (c: Core, k: string) => c.world.get(k)?.replace('minecraft:', '');
{ // снежная равнина без осадков: вода замерзает, снега нет
  const c = mk('snowy_plains', false); c.tickGrow(4000);
  assert.equal(at(c, '4,0,4'), 'ice', 'край пруда замёрз'); assert.equal(at(c, '1,1,1'), undefined, 'без осадков снега нет');
}
{ // с осадками — снег слоем на траве; у факела — нет
  const c = mk('snowy_plains', true); c.handle({ t: 'edit', cells: [['12,1,12', 'minecraft:torch']] }); c.stop(); c.tickGrow(4000);
  assert.equal(at(c, '1,1,1'), 'snow[layers=1]', 'снег'); assert.equal(at(c, '1,0,1'), 'grass_block[snowy=true]', 'трава под снегом заснежена'); assert.equal(at(c, '12,1,13'), undefined, 'у факела снега нет');
  assert.notEqual(at(c, '12,1,12'), undefined);
}
{ // тёплая равнина: ни льда, ни снега
  const c = mk('plains', true); c.tickGrow(4000); assert.equal(at(c, '4,0,4'), 'water[level=0]'); assert.equal(at(c, '1,1,1'), undefined);
}
{ // лёд у светокамня тает в воду
  const c = mk('plains', false); c.handle({ t: 'edit', cells: [['10,1,10', 'minecraft:ice'], ['11,1,10', 'minecraft:glowstone']] }); c.stop(); c.tickGrow(4000);
  assert.equal(at(c, '10,1,10'), 'water[level=0]', 'растаял');
}
console.log('weather ok');

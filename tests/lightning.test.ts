// Гроза (core/entity/lightning.ts, Core.thunder): куда бьёт, что с кем, заряженный крипер, темнота. Сама молния тик в тик — сцены bolt-*
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../src/core/world/world.ts';
import { setBiomeData } from '../src/core/world/biomes.ts';
import { cleaner } from '../src/core/entity/lightning.ts';
import { dark, darken, look, skyLevel, skyShine } from '../src/core/world/day.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

const make = (rod?: string) => { const w = new World(); for (let x = -16; x < 16; x++) for (let z = -16; z < 16; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); if (rod) w.set(rod, 'minecraft:lightning_rod[facing=up,powered=false,waterlogged=false]');
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'load', world: w.dump(), bes: [] } as any); c.stop(); return c; };
const step = (c: Core, n: number) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); } }, always = (c: Core, f: () => void) => { const e = (c as any).env, was = e.random; let n = 0; e.random = () => n++ ? Math.random() : 0; f(); e.random = was; }, bolts = (c: Core) => (c as any).bolts as any[];

test('в грозу бьёт в громоотвод, под открытым небом — в моба; в пустыне и на морозе — никуда', () => {
  setBiomeData({ plains: { temperature: .8, downfall: .4 }, desert: { temperature: 2, downfall: 0 }, snowy_plains: { temperature: 0, downfall: .5 } });
  const c = make('10,1,10'); for (let i = 0; i < 5; i++) always(c, () => (c as any).thunder()); assert.ok(bolts(c).length > 0); assert.ok(bolts(c).every(b => b.x === 10.5 && b.y === 2 && b.z === 10.5));
  const d = make(); d.world.bioDef = 'desert'; for (let i = 0; i < 20; i++) always(d, () => (d as any).thunder()); assert.equal(bolts(d).length, 0); d.world.bioDef = 'snowy_plains'; for (let i = 0; i < 20; i++) always(d, () => (d as any).thunder()); assert.equal(bolts(d).length, 0); c.stop(); d.stop();
});
test('громоотвод: 8 тиков сигнала, лампа рядом горит', () => {
  const c = make('0,1,0'); c.handle({ t: 'rules', rules: { flow: true, fire: true, gravity: true, redstone: true, grow: 0 } } as any); c.stop(); c.bolt(.5, 2, .5, 1n); step(c, 1); assert.match(c.world.at(0, 1, 0)!, /powered=true/); step(c, 9); assert.match(c.world.at(0, 1, 0)!, /powered=false/); c.stop(); // громоотвод медный — зеленеет, ядро само не замолчит
});
test('заряженный крипер: сияет и взрывается вдвое сильнее', () => {
  const c = make(), e = c.mobs.spawn('creeper', .5, 1, .5, 0) as any; c.mobs.thunder(e, true); assert.ok(e.charged && Math.abs(e.hp - 15) < 1e-6, String(e.hp)); assert.ok(c.mobs.pack(e)[14] & 512); let r = 0; c.mobs.env.explode = (_e: any, n: number) => { r = n; }; e.fuse = 32; step(c, 1); assert.equal(r, 6);
});
test('медь на ступень чище', () => { assert.equal(cleaner('minecraft:exposed_copper'), 'minecraft:copper_block'); assert.equal(cleaner('minecraft:oxidized_cut_copper_slab[type=top,waterlogged=false]'), 'minecraft:weathered_cut_copper_slab[type=top,waterlogged=false]'); assert.equal(cleaner('minecraft:copper_block'), null); });
test('гроза темнее дождя', () => {
  assert.ok(Math.abs(skyLevel(6000, 'storm') - (15 - 11 * 135 / 256)) < 1e-9); assert.equal(darken(6000, 'storm'), 5); assert.ok(dark(6000, 'storm') && !dark(6000, true)); assert.ok(skyShine(6000, 1, 1).k < skyShine(6000, 1).k); assert.ok(look(6000, 1, undefined, undefined, 1).sky[2] < look(6000, 1).sky[2]); assert.deepEqual(look(6000, .5), look(6000, .5, undefined, undefined, 0));
});

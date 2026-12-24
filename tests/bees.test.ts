// Улей и пчёлы: то, чего нет в сценах mob-bee* (запись игры): злость роя на живого игрока, дым, сломанный улей, взрыв, гнездо на дереве, перезаход, схема.
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';
import { attracts, riper } from '../src/core/entity/animal/bee.ts';
import { beOf } from '../src/formats/nbt.ts';

const lodger = (ticks = 0, extra = {}) => ({ entity_data: { id: 'minecraft:bee', ...extra }, ticks_in_hive: ticks, min_ticks_in_hive: 600 });
function make(level = 5, bees: any[] = [lodger(), lodger(0, { Age: -3000 })], more: [string, string][] = []) {
  const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)), w = new World();
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) w.set(`${x},10,${z}`, 'minecraft:stone');
  w.set('0,12,0', `minecraft:beehive[facing=south,honey_level=${level}]`); for (const [k, s] of more) w.set(k, s);
  c.handle({ t: 'load', world: w.dump(), bes: [['0,12,0', { bees }]] }); c.stop(); return { c, sent };
}
const stand = (c: Core, x = 0, z = 2.5) => { c.handle({ t: 'player', box: [x - .3, 11, z - .3, x + .3, 12.8, z + .3], guard: { inv: false, diff: 2, eye: 1.62, hold: [], look: [0, 0] } }); c.stop(); };
const bees = (c: Core) => c.sim.filter(e => e.kind === 'mob') as any[], run = (c: Core, n: number) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); } }, left = (c: Core) => ((c.bes.get('0,12,0') as any)?.bees ?? []).length;

{ const { c, sent } = make(); stand(c); const out = c.mobs.spawn('bee', 3.5, 13, 3.5)!; c.handle({ t: 'honey', k: '0,12,0', item: 'shears' }); c.stop(); // ножницы: соты, все вон, злятся и те, что снаружи
  assert.equal(c.world.get('0,12,0'), 'minecraft:beehive[facing=south,honey_level=0]'); assert.equal(left(c), 0); assert.equal(bees(c).length, 3); assert.ok(bees(c).every(b => c.mobs.brain(b).foe === -1), 'рой злой'); assert.ok(bees(c).some(b => b.age < 0), 'детёныш остался детёнышем');
  assert.ok(c.sim.some(e => e.kind === 'item' && (e as any).item.id === 'minecraft:honeycomb' && (e as any).item.count === 3), 'три куска сот'); run(c, 200); const hit = sent.find(m => m.t === 'hit'); assert.ok(hit, 'ужалили'); assert.deepEqual(hit.bane, ['poison', 200]); assert.equal(hit.by, 'bee'); assert.ok(bees(c).some(b => b.mem.stung), 'жало одно'); void out; }
{ const { c } = make(5, undefined, [['0,11,0', 'minecraft:campfire[facing=north,lit=true,signal_fire=false,waterlogged=false]']]); stand(c); c.handle({ t: 'honey', k: '0,12,0', item: 'glass_bottle' }); c.stop(); // дым
  assert.equal(c.world.get('0,12,0'), 'minecraft:beehive[facing=south,honey_level=0]'); assert.equal(bees(c).length, 0, 'в дыму сидят'); assert.equal(left(c), 2); }
{ const { c } = make(3); stand(c); c.handle({ t: 'honey', k: '0,12,0', item: 'shears' }); c.stop(); assert.equal(left(c), 2, 'мёда мало — ничего'); c.handle({ t: 'edit', cells: [['0,12,0', null]], dig: 'iron_axe' }); c.stop(); // сломали
  assert.equal(bees(c).length, 2); assert.ok(bees(c).every(b => c.mobs.brain(b).foe === -1)); assert.equal(c.bes.get('0,12,0'), undefined); }
{ const { c } = make(0); c.handle({ t: 'edit', cells: [['0,12,0', null]] }); c.stop(); assert.equal(bees(c).length, 0); c.handle({ t: 'undo' }); c.stop(); assert.equal(left(c), 2, 'отмена вернула и пчёл'); run(c, 640); assert.equal(bees(c).length, 2, 'отсидели — вылетели'); }
{ const { c } = make(0); c.handle({ t: 'rules', rules: { ...c.rules, night: true } }); run(c, 700); assert.equal(bees(c).length, 0, 'ночью дома'); const save = JSON.parse(JSON.stringify([...c.bes])); assert.ok(save[0][1].bees[0].ticks_in_hive >= 600, 'сколько отсидели — в сохранении'); }
{ const { c } = make(0); c.tnt.explode(0.5, 11.5, .5, 4, null as any); run(c, 1); assert.equal(c.world.get('0,12,0'), undefined); assert.equal(bees(c).length + 0 >= 1, true, 'взрыв выгнал'); }
assert.ok(attracts('minecraft:poppy') && !attracts('minecraft:closed_eyeblossom') && !attracts('minecraft:sunflower[half=lower]') && attracts('minecraft:sunflower[half=upper]') && !attracts('minecraft:mangrove_propagule[age=4,hanging=true,stage=0,waterlogged=true]'));
assert.equal(riper('minecraft:wheat[age=6]'), 'minecraft:wheat[age=7]'); assert.equal(riper('minecraft:wheat[age=7]'), null); assert.equal(riper('minecraft:beetroots[age=3]'), null); assert.equal(riper('minecraft:torchflower_crop[age=1]'), 'minecraft:torchflower'); assert.equal(riper('minecraft:cave_vines[age=3,berries=false]'), 'minecraft:cave_vines[age=3,berries=true]'); assert.equal(riper('minecraft:pitcher_crop[age=1,half=lower]'), null);
assert.equal(beOf({ id: 'minecraft:beehive', bees: [{ entity_data: { id: 'minecraft:bee', Health: 10 }, ticks_in_hive: 5, min_ticks_in_hive: 600 }], flower_pos: new Int32Array([1, 2, 3]) }).bees.length, 1);
console.log('bees ok');

// Раздатчик одевает игрока и мобов, прыжок вытаптывает грядку (core/entity/dispensed.ts, FarmlandBlock.fallOn). Что вылетает из раздатчика тик в тик — сцены dispenser-*
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

const RULES = { flow: true, fire: true, gravity: true, redstone: true, drops: true, grow: 0 };
/** раздатчик у начала координат смотрит на юг, перед ним — клетка 0,1,1 */
function make(id: string, blocks: Record<string, string> = {}, components?: unknown) {
  const w = new World(), sent: any[] = []; for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) w.set(`${x},0,${z}`, 'minecraft:stone');
  w.set('0,1,0', 'minecraft:dispenser[facing=south,triggered=false]'); for (const [k, s] of Object.entries(blocks)) w.set(k, s);
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), (e: any) => sent.push(e)); c.handle({ t: 'load', world: w.dump(), bes: [['0,1,0', { Items: [{ Slot: 0, id: 'minecraft:' + id, count: 1, components }] }]] } as any); c.stop();
  c.handle({ t: 'rules', rules: RULES } as any); c.stop(); const left = () => ((c.bes.get('0,1,0') as any)?.Items ?? []).filter((i: any) => i.count > 0).length;
  return { c, sent, left, fire: () => { c.handle({ t: 'edit', cells: [['0,1,-1', 'minecraft:redstone_block']] } as any); c.stop(); for (let i = 0; i < 6; i++) { c.tick(1); c.stop(); } } };
}
const items = (c: Core) => c.sim.filter(e => e.kind === 'item' && !e.removed).map((e: any) => e.item.id.slice(10));

test('шлем: игроку на пустую голову, занятую — выпадает', () => {
  for (const bare of [31, 31 & ~8]) {
    const { c, sent, left, fire } = make('iron_helmet'); c.handle({ t: 'player', box: [.2, 1, 1.2, .8, 2.8, 1.8], guard: { inv: false, eye: 1.62, bare } } as any); c.stop(); fire();
    const got = sent.find(e => e.t === 'wear'); assert.equal(left(), 0); if (bare === 31) { assert.equal(got?.slot, 39); assert.equal(got.it.id, 'minecraft:iron_helmet'); assert.deepEqual(items(c), []); } else assert.equal(got, undefined); // выпал — игрок тут же подобрал
  }
});
test('седло, броня и сундук — приручённым; ножницы, кисть изнашиваются', () => {
  const on = (id: string, type: string, set: object = {}) => { const m = make(id), e = m.c.mobs.spawn(type, .5, 1, 1.5, 0) as any; Object.assign(e, set); m.fire(); return { e, items: items(m.c), slot: (m.c.bes.get('0,1,0') as any)?.Items?.[0] }; };
  assert.equal(on('saddle', 'horse', { tame: true }).e.saddle, true); assert.deepEqual(on('saddle', 'horse').items, ['saddle']); assert.equal(on('saddle', 'pig').e.saddle, true);
  const h = on('diamond_horse_armor', 'horse', { tame: true }).e; assert.equal(h.barding, 'diamond'); assert.deepEqual(h.guard, [11, 2]); assert.equal(on('red_carpet', 'llama', { tame: true }).e.barding, 'red'); assert.ok(on('chest', 'donkey', { tame: true }).e.pack);
  const s = on('shears', 'sheep'); assert.equal(s.e.shorn, true); assert.equal(s.slot.components['minecraft:damage'], 1); assert.equal(on('brush', 'armadillo').slot.components['minecraft:damage'], 16);
  const z = on('iron_boots', 'zombie', { picks: true, worn: undefined }).e; assert.equal(z.worn[0].id, 'minecraft:iron_boots'); assert.ok(z.sure.includes(0)); assert.deepEqual(on('iron_boots', 'zombie', { picks: false, worn: undefined }).items, ['iron_boots']);
  assert.equal(on('iron_helmet', 'armor_stand').e.worn[3].id, 'minecraft:iron_helmet');
});
test('шалкер ставится с вещами, а на моба — нет', () => {
  const box = { 'minecraft:container': [{ slot: 4, item: { id: 'minecraft:diamond', count: 3 } }] }, a = make('red_shulker_box', {}, box); a.fire(); assert.match(a.c.world.at(0, 1, 1)!, /red_shulker_box\[facing=up\]/); assert.equal((a.c.bes.get('0,1,1') as any).Items[0].count, 3);
  const b = make('red_shulker_box', {}, box); b.c.mobs.spawn('cow', .5, 1, 1.5, 0); b.fire(); assert.equal(b.left(), 1); assert.ok(!b.c.world.at(0, 1, 1));
});
test('рыба из ведра: вода, окрас и здоровье; ведро остаётся', () => {
  const { c, fire } = make('salmon_bucket', {}, { 'minecraft:salmon/size': 'large', 'minecraft:bucket_entity_data': { Health: 2 } }); fire();
  const e = c.sim.find(e => (e as any).type === 'salmon') as any; assert.equal(e.skin, 'large'); assert.equal(e.hp, 2); assert.ok(e.keep); assert.equal(c.world.at(0, 1, 1), 'minecraft:water[level=0]'); assert.equal((c.bes.get('0,1,0') as any).Items[0].id, 'minecraft:bucket');
});
test('прыжок на грядку: с двух блоков — всегда, с полблока и ползком — нет', () => {
  const jump = (fall: number, tall = 1.8) => { const { c } = make('stone', { '4,1,4': 'minecraft:farmland[moisture=0]' }); c.handle({ t: 'player', box: [4.2, 1.9375, 4.2, 4.8, 1.9375 + tall, 4.8], guard: { inv: false, eye: 1.62 } } as any); c.handle({ t: 'land', at: [4, 1, 4], fall } as any); c.stop(); return c.world.at(4, 1, 4); };
  assert.equal(jump(2), 'minecraft:dirt'); assert.match(jump(.5)!, /farmland/); assert.match(jump(5, .6)!, /farmland/);
});
test('печь от взрыва отдаёт и вещи, и опыт', () => {
  const { c } = make('stone', { '4,1,4': 'minecraft:furnace[facing=north,lit=false]' }); c.bes.set('4,1,4', { Items: [{ Slot: 2, id: 'minecraft:iron_ingot', count: 40 }], RecipesUsed: { 'minecraft:iron_ingot_from_smelting_raw_iron': 40 } } as any);
  (c as any).empty(4, 1, 4, c.world.at(4, 1, 4)); c.stop(); const l = c.sim.filter(e => e.kind === 'item') as any[]; assert.equal(l.reduce((n, e) => n + e.item.count, 0), 40); assert.ok(l.length > 1 && l.every(e => e.item.count <= 30)); assert.ok(!c.bes.get('4,1,4'));
});

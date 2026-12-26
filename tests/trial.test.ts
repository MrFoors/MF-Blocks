// Испытания без записи: весь круг рассадника из камеры, броня зловещих мобов, хранилище один раз на игрока, память после выхода, файлы и яйцо
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { tag } from '../src/core/world/entities.ts';
import { configOf, setTrial, trialNBT } from '../src/core/world/block/entity/trial.ts';
import { CONFIGS, TABLES } from '../src/core/world/gen/trials.ts';
import { touch } from '../src/core/world/touch.ts';
import { beOf, readNBT, writeNBT } from '../src/formats/nbt.ts';

const T = 'minecraft:trial_spawner[ominous=false,trial_spawner_state=waiting_for_players]', V = 'minecraft:vault[facing=south,ominous=false,vault_state=inactive]', K = '0,71,0';
function make(cell: string, data?: object, live?: unknown, bes: [string, unknown][] = data ? [[K, data]] : []) {
  const w = new World(); for (let x = -12; x < 12; x++) for (let z = -12; z < 12; z++) w.set(`${x},70,${z}`, 'minecraft:grass_block[snowy=false]'); w.set(K, cell); const sent: any[] = [], core = new Core(makeEnv(() => undefined, () => [], () => new Map()), e => { sent.push(e); });
  core.handle({ t: 'load', world: w.dump(), bes, ...(live ? { live } : {}) } as any); core.stop();
  const at = (p: number[] | null, more: object = {}) => { core.handle({ t: 'player', box: p && [p[0] - .3, p[1], p[2] - .3, p[0] + .3, p[1] + 1.8, p[2] + .3], guard: { inv: false, diff: 2, eye: 1.62, look: [0, 0], ...more } } as any); core.stop(); };
  const run = (n: number, each?: () => void) => { for (let i = 0; i < n; i++) { core.tick(); each?.(); } core.stop(); }, mobs = () => core.sim.filter(e => e.kind === 'mob' && !e.removed) as any[], state = () => /state=(\w+)/.exec(core.world.get(K)!)![1], items = () => core.sim.filter(e => e.kind === 'item').map((e: any) => e.item.id.replace('minecraft:', ''));
  return { core, sent, at, run, mobs, state, items };
}
const slay = (l: any[]) => { for (const e of l) e.hp = 0; };

test('настройки и таблицы: все имена на месте', () => { for (const c of Object.values(CONFIGS)) { assert.ok(c.spawn_potentials.length); for (const q of c.loot_tables_to_eject ?? []) assert.ok(TABLES[q.data], q.data); for (const p of c.spawn_potentials) if (p.data.equipment) assert.ok(TABLES[p.data.equipment.loot_table]); } });
test('круг: увидел — шесть зомби по три — награда — отдых; помнит после выхода', () => {
  const m = make(T, { normal_config: 'minecraft:trial_chamber/melee/zombie/normal', ominous_config: 'minecraft:trial_chamber/melee/zombie/ominous' }); m.run(30); assert.equal(m.state(), 'waiting_for_players'); assert.ok(!('spawn_data' in (m.core.bes.get(K) as any)), 'простое ожидание — не правка');
  m.at([6.5, 71, 0.5], { inv: true }); m.run(30); assert.equal(m.state(), 'waiting_for_players', 'творческого не видит'); m.at([6.5, 71, .5]); let most = 0, seen = new Set<number>(); m.run(1500, () => { const l = m.mobs().filter(e => e.hp > 0); most = Math.max(most, l.length); for (const e of l) { seen.add(e.id); assert.equal(e.keep, true); if (e.tickCount > 60) e.hp = 0; } });
  assert.equal(most, 3); assert.equal(seen.size, 6); assert.equal(m.state(), 'cooldown'); assert.ok(m.items().some(i => /key|bread|chicken|potato|potion/.test(i)));
  const d = m.core.bes.get(K) as any; assert.ok(d.cooldown > 30000); const q = make(m.core.world.get(K)!, d); q.at([6.5, 71, .5]); q.run(200); assert.equal(q.state(), 'cooldown'); assert.equal(q.mobs().length, 0);
});
test('зловещее: знак превращается, мобы в броне и не роняют её, сверху падают предметы', () => {
  const m = make(T, { normal_config: 'minecraft:trial_chamber/melee/zombie/normal', ominous_config: 'minecraft:trial_chamber/melee/zombie/ominous' }); const env = m.core.hop.env.trial!, hung: string[] = [], fell: string[] = [], hang = env.hang, fall = env.fall; env.hang = (at, it, n) => { hung.push(it.id); assert.ok(n >= 60 && n <= 120); hang(at, it, n); }; env.fall = (it, at) => { fell.push(it.id); fall(it, at); }; m.at([6.5, 71, .5], { omen: [3, 0, 0] }); m.run(500); assert.match(m.core.world.get(K)!, /ominous=true/);
  const l = m.sent.filter(e => e.t === 'effect' && /_omen$/.test(e.id)); assert.deepEqual(l.map(e => [e.id, e.ticks]), [['bad_omen', 0], ['trial_omen', 54000]]); const mobs = m.mobs().filter(e => e.type === 'zombie'); assert.ok(mobs.length >= 1); assert.ok(mobs.every(e => /_sword$/.test(e.tool?.id) && e.lent.includes(-1)));
  assert.ok(hung.length >= 2 && fell.length, 'предметы висят и срываются'); assert.equal(fell[0], hung[0]);
});
test('мирная сложность — никого; игрок ушёл — испытание не кончается', () => { const m = make(T, { normal_config: 'minecraft:trial_chamber/breeze/normal' }); m.at([5.5, 71, .5], { diff: 0 }); m.run(60); assert.equal(m.state(), 'waiting_for_players'); m.at([5.5, 71, .5]); m.run(120); assert.equal(m.mobs().length, 1); assert.equal(m.mobs()[0].type, 'breeze'); m.at(null); m.run(100); assert.equal(m.state(), 'active'); slay(m.mobs()); m.run(80); assert.equal(m.mobs().filter(e => e.hp > 0).length, 1); });
test('хранилище: ключ, вещи, второй раз — нет; помнит', () => {
  const m = make(V); m.at([2.5, 71, .5]); m.run(25); assert.equal(m.state(), 'active'); const s = () => m.core.world.get(K), d = () => m.core.bes.get(K);
  assert.deepEqual(touch(s(), 'stick', undefined, false, d()), { spend: 0 }); assert.deepEqual(touch(s(), 'ominous_trial_key', undefined, false, d()), { spend: 0 }); assert.equal(touch(s(), '', undefined, false, d()), null); assert.deepEqual(touch(s(), 'trial_key', undefined, false, d()), { spend: 1 });
  m.core.handle({ t: 'touch', k: K, item: 'trial_key' }); m.run(5); assert.equal(m.state(), 'unlocking'); m.run(260); assert.ok(m.items().length >= 2, String(m.items())); assert.equal(m.state(), 'inactive'); const was = d() as any; assert.equal(was.rewarded, 1); const q = make(V, was); q.at([2.5, 71, .5]); q.run(60); assert.equal(q.state(), 'inactive', 'своё уже получил');
});
test('сила зловещей бутылки — под тем именем, что читает игрок', () => { const l = JSON.stringify(TABLES).match(/set_ominous_bottle_amplifier/g); assert.ok(l && l.length >= 2); });
test('файлы и яйцо', () => {
  const nbt = (o: any) => readNBT(new Uint8Array(writeNBT('', o) as any).buffer as any) as any, d: any = { normal_config: 'minecraft:trial_chamber/breeze/normal', ominous_config: 'minecraft:trial_chamber/breeze/ominous', required_player_range: 20 }; assert.deepEqual(beOf({ id: 'minecraft:trial_spawner', ...nbt(trialNBT(d, tag)) }), d);
  const v: any = { config: { loot_table: 'minecraft:chests/trial_chambers/reward_ominous', key_item: { id: 'minecraft:ominous_trial_key', count: 1 } } }; assert.deepEqual(beOf({ id: 'minecraft:vault', ...nbt(trialNBT(v, tag)) }), v); assert.equal(configOf(setTrial(d, 'cow').normal_config).spawn_potentials![0].data.entity.id, 'minecraft:cow'); assert.equal(configOf(setTrial(d, 'cow').normal_config).total_mobs, 2);
});

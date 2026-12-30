// Правила игры, которые живут в ядре: выключенное правило меняет мир так же, как в игре (GameRules). Включённые по умолчанию — проверяют сцены
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAngry } from '../src/core/entity/ai/anger.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

function world(game: Record<string, boolean | number>, cells: [string, string][] = []) {
  const w = new World(); for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) w.set(`${x},9,${z}`, 'minecraft:dirt'); for (const [k, s] of cells) w.set(k, s);
  const got: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { got.push(m); }) as any; c.handle({ t: 'load', world: w.dump(), bes: [] });
  c.handle({ t: 'rules', rules: { flow: true, fire: true, redstone: true, cycle: false, grow: 0, game } }); c.stop();
  const live = (kind: string) => c.sim.filter((e: any) => e.kind === kind && !e.removed); return { c, got, live, tick: (n: number) => { for (let i = 0; i < n; i++) c.tick(1); c.stop(); } };
}
const me = (c: any, dead = false) => { c.handle({ t: 'player', box: [1.7, 10, .2, 2.3, 11.8, .8], guard: { inv: false, diff: 2, eye: 1.62, look: [0, 0], dead } }); c.stop(); };

test('mob_griefing: взрыв крипера ломает землю и вещи — или нет; кристалл ломает всегда', () => {
  for (const on of [true, false]) {
    const { c, live } = world({ mob_griefing: on }), e = c.mobs.spawn('creeper', .5, 10, .5, 0); c.items.drop(1, 10, 1, { id: 'minecraft:stone', count: 1 }); c.mobs.env.explode(e, 3);
    assert.equal(!!c.world.get('0,9,0'), !on); assert.equal(live('item').some((i: any) => /stone/.test(JSON.stringify(i))), !on);
  }
  const { c } = world({ mob_griefing: false }), k = c.mobs.spawn('end_crystal', .5, 10, .5, 0); c.mobs.env.explode(k, 6); assert.equal(c.world.get('0,9,0'), undefined);
});
test('mob_griefing: вещи мобы не берут', () => {
  const { c, live, tick } = world({ mob_griefing: false }); const z = c.mobs.spawn('fox', .5, 10, .5, 0); c.items.drop(0, 10, 0, { id: 'minecraft:bone', count: 1 }); tick(60); assert.ok(!z.mouth); assert.equal(live('item').length, 1);
});
test('mob_drops: ни вещей, ни опыта', () => {
  for (const on of [true, false]) { const { c, live } = world({ mob_drops: on }), e = c.mobs.spawn('cow', .5, 10, .5, 0); c.mobs.hurt(e, 100, { player: true }); for (let i = 0; i < 30; i++) c.tick(1); c.stop(); assert.equal(live('item').length > 0, on); assert.equal(live('xp').length > 0, on); }
});
test('tnt_explodes: не поджечь; уже горящий — пропадает без взрыва', () => {
  const { c, live, tick } = world({ tnt_explodes: false }, [['0,10,0', 'minecraft:tnt[unstable=false]']]); c.red.onPrime(0, 10, 0); assert.equal(live('tnt').length, 0);
  c.tnt.prime(4, 10, 4); tick(90); assert.equal(live('tnt').length, 0); assert.ok(c.world.get('4,9,4'));
});
test('источники: вода не прибывает, лава прибывает', () => {
  const pit = (f: string) => { const l: [string, string][] = []; for (let x = -1; x <= 3; x++) for (const z of [-1, 0, 1]) l.push([`${x},10,${z}`, 'minecraft:stone']); for (const x of [0, 2]) l.push([`${x},10,0`, `minecraft:${f}[level=0]`]); return l; };
  for (const [f, on] of [['water', true], ['water', false], ['lava', true], ['lava', false]] as const) { const { c, tick } = world({ [f + '_source_conversion']: on }, pit(f)); c.handle({ t: 'edit', cells: [['1,10,0', null]] }); tick(100); assert.equal(/level=0/.test(c.world.get('1,10,0') ?? ''), on, f + on); }
});
test('players_sleeping_percentage больше 100 — ночь не проспать', () => {
  const B = 'minecraft:red_bed[facing=north,occupied=false,part=', { c, got, tick } = world({ players_sleeping_percentage: 101 }, [['0,10,0', B + 'head]'], ['0,10,1', B + 'foot]']]); me(c); c.day.t = 18000; c.handle({ t: 'sleep', do: 'bed', k: '0,10,0', yaw: 0 }); c.stop();
  assert.ok(got.some(m => m.key === 'sleep.not_possible')); tick(150); assert.equal(c.day.t, 18000); assert.ok(c.nap.bed);
});
test('смерть игрока: волк прощает и жемчуг пропадает — по правилам', () => {
  for (const on of [true, false]) {
    const { c } = world({ forgive_dead_players: on, ender_pearls_vanish_on_death: on }); me(c); const w = c.mobs.spawn('wolf', 6.5, 10, 6.5, 0); for (let i = 0; i < 5; i++) c.tick(1); c.mobs.hurt(w, 1, { player: true }); for (let i = 0; i < 40; i++) c.tick(1); c.stop();
    assert.ok(isAngry(c.mobs.brain(w)), 'злится');
    c.handle({ t: 'throw', what: 'ender_pearl', pos: [2, 10, .5], eye: 1.62, yaw: 0, pitch: -80, move: [0, 0, 0], onGround: true }); c.stop(); const pearl = () => c.sim.some((e: any) => e.what === 'ender_pearl' && !e.removed); assert.ok(pearl());
    me(c, true); assert.equal(isAngry(c.mobs.brain(w)), !on); assert.equal(pearl(), !on);
  }
});
test('разоритель топчет посевы, пока мобам можно ломать мир', () => {
  for (const on of [true, false]) { const { c } = world({ mob_griefing: on }, [['0,9,0', 'minecraft:farmland[moisture=0]'], ['0,10,0', 'minecraft:wheat[age=3]']]), e = c.mobs.spawn('ravager', .5, 10, .5, 0); void e; c.tick(1); c.tick(1); c.stop(); assert.equal(!!c.world.get('0,10,0'), !on); }
});

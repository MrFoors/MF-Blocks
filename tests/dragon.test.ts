// Дракон Края: чего не видно в записях игры — урон игроку, выключатель «ломает блоки», кристаллы, сохранение
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';
import { PHASE, dragonPhase, setPhase, type Phase } from '../src/core/entity/monster/enderDragon.ts';

function arena(phase: Phase, at = [.5, 12, .5]) {
  const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)), w = new World();
  for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) w.set(`${x},8,${z}`, 'minecraft:end_stone'); for (let y = 9; y < 12; y++) w.set(`0,${y},0`, 'minecraft:bedrock');
  c.handle({ t: 'load', world: w.dump() } as any); c.stop(); const e = c.mobs.spawn('ender_dragon', at[0], at[1], at[2], 0)!; e.mem = { den: [0, -52, 0] }; setPhase(c.mobs.brain(e), phase);
  const stand = (x: number, y: number, z: number, more = {}) => { c.handle({ t: 'player', box: [x - .3, y, z - .3, x + .3, y + 1.8, z + .3], guard: { inv: false, diff: 2, eye: 1.62, hold: [], look: [0, 0], ...more } } as any); c.stop(); };
  const run = (n: number, f?: () => void) => { for (let i = 0; i < n; i++) { f?.(); c.tick(1); c.stop(); } }, hits = () => sent.filter(m => m.t === 'hit');
  return { c, e, sent, stand, run, hits, w: c.world };
}
test('дыхание ранит игрока магией — 3 раз в секунду, творческого — нет', () => {
  const a = arena(PHASE.flame); a.run(120, () => a.stand(.5, 9, -9.5)); const h = a.hits().filter(m => m.src === 'magic'); assert.ok(h.length >= 3 && h.length <= 6, 'ударов ' + h.length); assert.equal(h[0].dmg, 3); assert.equal(h[0].by, 'ender_dragon');
  const b = arena(PHASE.flame); b.run(120, () => b.stand(.5, 9, -9.5, { inv: true })); assert.equal(b.hits().filter(m => m.dmg > 0).length, 0);
});
test('голова кусает на 10, крыло отбрасывает', () => {
  const a = arena(PHASE.scan); a.run(2, () => a.stand(.5, 10.5, -6)); assert.ok(a.hits().some(m => m.dmg === 10 && m.src === 'mob'));
  const b = arena(PHASE.scan); b.run(2, () => b.stand(5, 12, .5)); assert.ok(b.hits().some(m => m.push && m.push[0] > 0 && m.dmg === 0), 'сидит — крылья только толкают');
});
test('блоки ломает только с включённым правилом; обсидиан — никогда', () => {
  for (const on of [false, true]) { const a = arena(PHASE.hover, [.5, 20, .5]); a.c.rules.dragon = on; a.w.set('0,21,0', 'minecraft:oak_planks'); a.w.set('1,21,0', 'minecraft:obsidian'); a.run(3); assert.equal(!!a.w.get('0,21,0'), !on); assert.ok(a.w.get('1,21,0')); }
});
test('кристалл, что лечит, разрушен — 10 в голову', () => {
  const a = arena(PHASE.hover, [.5, 20, .5]); const g = a.c.mobs.spawn('end_crystal', 12.5, 20, .5)!; a.e.hp = 100; a.run(60); const hp = a.e.hp; assert.ok(hp > 100, 'лечит'); a.c.mobs.hurt(g, 1, { player: true }); assert.ok(g.removed); assert.ok(a.e.hp <= hp - 10 + 1e-3);
});
test('кристалл ставится на обсидиан и только на пустое место', () => {
  const a = arena(PHASE.hover, [.5, 40, .5]), n = () => a.c.sim.filter(e => (e as any).type === 'end_crystal').length; a.w.set('9,9,9', 'minecraft:obsidian');
  a.c.handle({ t: 'crystal', k: '5,8,5' }); assert.equal(n(), 0); a.c.handle({ t: 'crystal', k: '9,9,9' }); assert.equal(n(), 1); a.c.handle({ t: 'crystal', k: '9,9,9' }); assert.equal(n(), 1); a.c.stop();
});
test('сохранение: та же фаза и центр боя; смерть доигрывает', () => {
  const a = arena(PHASE.flame); a.run(30); a.c.handle({ t: 'liveDump' } as any); const live = JSON.parse(JSON.stringify(a.sent.find(m => m.t === 'live').live)), b = arena(PHASE.hover); b.c.handle({ t: 'load', world: a.w.dump(), live } as any); b.c.stop(); b.run(5);
  const e = b.c.sim.find(e => (e as any).type === 'ender_dragon') as any; assert.equal(dragonPhase(b.c.mobs.brain(e)), PHASE.flame); assert.deepEqual(e.mem.den, [0, -52, 0]);
  b.c.mobs.hurt(e, 900, { player: true, limb: 0 }); b.run(120); b.sent.length = 0; b.c.handle({ t: 'liveDump' } as any); const l2 = JSON.parse(JSON.stringify(b.sent.find(m => m.t === 'live').live)), d = arena(PHASE.hover); d.c.handle({ t: 'load', world: a.w.dump(), live: l2 } as any); d.c.stop(); d.run(90); assert.ok(!d.c.sim.some(e => (e as any).type === 'ender_dragon'), 'умер через 200 тиков'); assert.ok(d.c.sim.some(e => e.kind === 'xp'));
});

// Набеги (core/entity/raid.ts): волны, кто и где появился, полоска, победа и поражение — тик в тик с записью игры от того же зерна; бутылка, знаки, «Герой деревни», сохранение
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { World } from '../src/core/world/world.ts';
import { GameRandom } from '../src/core/random.ts';
import { Raid, Raids, crown, type RaidEnv } from '../src/core/entity/raid.ts';
import { MOBS } from '../src/core/entity/mobs.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { mindOf } from '../src/core/entity/ai/mind.ts';
import { giftOf } from '../src/core/entity/ai/behavior/raid.ts';
import { reprice } from '../src/core/entity/npc/gossip.ts';

const root = new URL('..', import.meta.url).pathname, file = (p: string) => JSON.parse(readFileSync(root + p, 'utf8')), make = () => new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { });
const player = (core: Core, p: number[], more: object = {}) => { core.handle({ t: 'player', box: [p[0] - .3, p[1], p[2] - .3, p[0] + .3, p[1] + 1.8, p[2] + .3], guard: { inv: true, diff: 2, eye: 1.62, look: [0, 0], ...more } } as any); core.stop(); };
const NAMES: Record<string, string> = { 'event.minecraft.raid': 'Raid', 'event.minecraft.raid.victory.full': 'Raid - Victory', 'event.minecraft.raid.defeat.full': 'Raid - Defeat' }, STATUS: Record<string, string> = { on: 'ONGOING', won: 'VICTORY', lost: 'LOSS', stop: 'STOPPED' };

for (const name of ['raid-easy', 'raid-normal', 'raid-hard']) {
  const REC = `data/game/26.3/scenes/${name}.json`;
  test('как в игре: ' + name, { skip: !existsSync(root + REC) && 'нет записи' }, () => {
    const sc = file(`tests/scenes/${name}.json`), rec = file(REC), w = new World();
    for (const s of sc.setup) if (s.length === 4) { if (s[3].endsWith(':air')) w.delete(s.slice(0, 3).join()); else w.set(s.slice(0, 3).join(), s[3]); } else for (let x = s[0]; x <= s[3]; x++) for (let y = s[1]; y <= s[4]; y++) for (let z = s[2]; z <= s[5]; z++) w.set(`${x},${y},${z}`, s[6]);
    const core = make(); core.handle({ t: 'load', world: w.dump(), bes: [] } as any); core.stop(); core.day.run = false; player(core, sc.actions[0].slice(2)); const places = core.mobs.places, base = (core.raids as any).env as RaidEnv, born = new Map<any, number>(), got: any[] = [], log: any[] = []; let t = 0, id = 0, diff = 2, raid: Raid | null = null;
    const env: RaidEnv = { ...base, diff: () => diff, live: (x, z) => Math.abs(x) <= 5 && Math.abs(z) <= 5, here: () => true, idle: () => 0, arm: () => { }, crown, mount: (e, v) => { (e as any).on = v.type; }, horn: () => { }, bless: () => { }, born: (type, at) => ({ id: ++id, type, hp: MOBS[type].hp, x: at[0], y: at[1], z: at[2], tickCount: 0 }) as any }, raids = new Raids(env);
    for (t = 1; t <= sc.ticks; t++) {
      for (const a of sc.actions) { if (a[0] !== t) continue; if (a[1] === 'claim') for (const p of places.near([8, 101, 8], 48, () => true)) places.take(p.at); if (a[1] === 'unclaim') for (const p of places.near([8, 101, 8], 48, () => true)) places.release(p.at); if (a[1] === 'raid') { diff = a[6]; raid = new Raid(raids, env, 777, a.slice(2, 5)); raid.omen = a[5]; raid.rnd.seed(BigInt(a[7])); raids.list.push(raid); } }
      if (!raid) continue; const all = () => [...raid!.bands.values()].flatMap(l => [...l]);
      for (const e of all()) { const age = t - born.get(e)!; if (age === 10 || age === 15 || age === 40) { raid.gauge(); if (age === 10) e.hp -= 5; if (age === 40) { e.hp = 0; raids.died(e, false); } } }
      raids.tick(); for (const e of all()) if (!born.has(e)) { born.set(e, t); got.push([t, e.type, e.x, e.y, e.z, !!e.patrol?.chief, (e as any).on ?? '']); }
      log.push([STATUS[raid.status], raid.cool, raid.wave, raid.alive, raid.left, NAMES[raid.name] + (raid.few ? ` - Raiders Remaining: ${raid.few}` : ''), raid.total]);
    }
    const at = (q: any, on: string) => [q[0], q[1], Math.round(q[2] - .5), Math.round(q[4] - .5), q[5], on]; /* за свой первый тик они уже растолкали друг друга */ assert.deepEqual(got.map(q => at(q, q[6])), rec.raiders.map((q: any) => at(q, q[7]))); const f = (q: any) => q && [...q.slice(0, 4), Math.fround(q[4]), q[5].replace(/remaining/i, 'Remaining'), Math.fround(q[6])];
    for (let i = 0; i < rec.raids.length; i++) if (String(f(rec.raids[i])) !== String(f(log[i]))) assert.deepEqual(f(log[i]), f(rec.raids[i]), `тик ${i + 2}`); assert.equal(log.length, rec.raids.length); assert.ok(got.length > 8);
  });
}

/** деревня: занятые кровати посреди поля */
const village = () => {
  const w = new World(); for (let x = -96; x < 96; x++) for (let z = -96; z < 96; z++) w.set(`${x},70,${z}`, 'minecraft:grass_block[snowy=false]'); for (const x of [0, 6]) { w.set(`${x},71,4`, 'minecraft:red_bed[facing=west,occupied=false,part=head]'); w.set(`${x + 1},71,4`, 'minecraft:red_bed[facing=west,occupied=false,part=foot]'); }
  const core = make(); core.handle({ t: 'load', world: w.dump(), bes: [] } as any); core.stop(); core.day.run = false; for (const p of core.mobs.places.near([0, 71, 4], 48, () => true)) core.mobs.places.take(p.at); const sent: any[] = []; const send = (core as any).send; (core as any).send = (m: any) => { sent.push(m); send.call(core, m); }; player(core, [.5, 71, .5]); return { core, sent };
};
const step = (core: Core, n: number) => { for (let i = 0; i < n; i++) { core.tick(1); core.stop(); } }, foes = (core: Core) => (core.sim as any[]).filter(e => e.kind === 'mob' && !e.removed && e.hp > 0);
test('бутылка: дурной знак в деревне становится знаком набега, тот — набегом; победа — «Герой деревни»', () => {
  const { core, sent } = village(), fx = () => sent.splice(0).filter(m => m.t === 'effect').map(m => [m.id, m.ticks, m.amp]); player(core, [90.5, 71, 90.5], { omen: [1, 0, 0] }); assert.deepEqual(fx(), [], 'далеко от деревни — ничего');
  player(core, [.5, 71, .5], { omen: [1, 0, 0] }); assert.deepEqual(fx(), [['bad_omen', 0, undefined], ['raid_omen', 600, 0]]); player(core, [.5, 71, .5], { omen: [1, 0, 0] }); assert.deepEqual(fx(), [], 'один раз');
  player(core, [.5, 71, .5], { omen: [0, 1, 2] }); assert.equal(core.raids.list.length, 0); player(core, [.5, 71, .5], { omen: [0, 1, 1] }); const r = core.raids.list[0]; assert.ok(r); assert.equal(r.omen, 1); assert.deepEqual(r.at, [3, 71, 4]);
  player(core, [.5, 71, .5]); step(core, 40); (core as any).flush(false); const bar = sent.splice(0).filter(m => m.t === 'boss').at(-1); assert.equal(bar.set[0].name, 'event.minecraft.raid'); assert.equal(bar.set[0].notches, 10);
  for (let n = 1; n <= 5; n++) { for (let i = 0; i < 700 && r.wave < n; i++) step(core, 1); assert.equal(r.wave, n); const l = foes(core); assert.ok(l.length >= 4); assert.equal(l.filter(e => e.patrol?.chief).length, 1); for (const e of l) core.mobs.hurt(e, 1000, { player: true }); assert.equal(r.alive, 0); }
  step(core, 45); assert.equal(r.status, 'won'); assert.deepEqual(fx(), [['hero_of_the_village', 48000, 0]]); assert.ok(!(core.sim as any[]).some(e => e.kind === 'item' && /ominous_bottle/.test(e.item?.id) && Math.hypot(e.x - 3, e.z - 4) < 90), 'в набеге (до 96 блоков) бутылка не падает'); step(core, 620); assert.equal(core.raids.list.length, 0);
});
test('набег и его разбойники сохраняются; мирная — конец', () => {
  const { core, sent } = village(); core.raids.call([0, 71, 0], 1); step(core, 310); const r = core.raids.list[0], n = r.alive; assert.ok(n > 3); core.handle({ t: 'liveDump' } as any); const live = JSON.parse(JSON.stringify(sent.filter(m => m.t === 'live').at(-1).live)), next = make(); next.handle({ t: 'load', world: core.world.dump(), bes: [], live } as any); next.stop();
  const q = next.raids.list[0]; assert.equal(q.alive, n); assert.equal(q.omen, 2); assert.equal(q.wave, 1); assert.equal(q.leaders.size, 1); player(next, [.5, 71, .5], { diff: 0 }); step(next, 2); assert.equal(next.raids.list.length, 0);
});
test('чары волны: чем сильнее знак и позже волна; топор с Остротой бьёт как обычный и чуть сильнее', () => {
  const { core } = village(), env = (core.raids as any).env as RaidEnv, count = (type: string, wave: number, odds: number) => { let n = 0; for (let i = 0; i < 200; i++) { const e = core.mobs.spawn(type, 0, 80, 0, 0)!; env.arm(e, wave, odds); if (e.tool) n++; core.mobs.remove(e); } return n; };
  assert.equal(count('vindicator', 7, 0), 0); const n = count('vindicator', 1, .75); assert.ok(n > 110 && n < 190, `${n}`); assert.equal(count('pillager', 3, .75), 0); assert.ok(count('pillager', 4, .75) > 110); assert.equal(MOBS.vindicator.power!({ tool: { id: 'x', count: 1 } } as any, null as any), 5);
});
test('колокол: разбойники рядом — гудит, через две секунды светятся; жители слышат', () => {
  const { core } = village(), snd: string[] = [], real = (core as any).snd; (core as any).snd = (...a: any[]) => { snd.push(a[3]); real.apply(core, a); }; core.raids.list.length = 0; core.world.set('3,71,0', 'minecraft:bell[attachment=floor,facing=north,powered=false]'); const e = core.mobs.spawn('pillager', 20, 71, 20, 0)!, far = core.mobs.spawn('pillager', 70, 71, 70, 0)!, v = core.mobs.spawn('villager', 5, 71, 0, 0)!;
  step(core, 2); core.handle({ t: 'ring', k: '3,71,0' } as any); core.stop(); step(core, 1); assert.ok(mindOf(core.mobs.brain(v)).busy('hide')); assert.ok(!snd.includes('block.bell.use'), 'звук уже сыграл клиент'); step(core, 10); assert.ok(snd.includes('block.bell.resonate')); assert.ok(!e.fx?.has('glowing')); step(core, 40); assert.ok(e.fx?.has('glowing')); assert.ok(!far.fx?.has('glowing')); step(core, 70); assert.ok(!core.bells.busy);
});
test('герою — подарки и скидка', () => {
  const { core } = village(), v = core.mobs.spawn('villager', 3.5, 71, .5, 0)!, items = () => (core.sim as any[]).filter(e => e.kind === 'item'); core.day.t = 3000; for (let i = 0; i < 4000 && !items().length; i++) { player(core, [v.x + 2, 71, v.z], { hero: 1 }); step(core, 1); } assert.ok(items().some(i => i.item.id === 'minecraft:wheat_seeds'), 'безработный — семена');
  const d = { a: { id: 'minecraft:emerald', count: 10 }, out: { id: 'minecraft:bread', count: 1 }, uses: 0, max: 9, xp: 1, k: .05, demand: 0 } as any; v.vil!.deals = [d]; reprice(core.mobs.brain(v)); assert.equal(d.cut, -3); player(core, [.5, 71, .5], { hero: 5 }); reprice(core.mobs.brain(v)); assert.equal(d.cut, -5); player(core, [.5, 71, .5]); reprice(core.mobs.brain(v)); assert.equal(d.cut, 0);
  const got = new Set<string>(); let none = 0; for (let i = 0; i < 2000; i++) { const g = giftOf('fletcher', false, n => Math.floor(Math.random() * n)); if (g) got.add(g.id); else none++; } assert.deepEqual([...got].sort(), ['minecraft:arrow', 'minecraft:tipped_arrow']); assert.ok(none > 200 && none < 480, `${none}`); assert.equal(giftOf('mason', true, () => 0)!.id, 'minecraft:poppy');
});

// Особые появления (core/entity/special.ts): те же места, что у игры от того же зерна (запись special); кто с флагом; бессонница, сохранение, что выпадает с главаря
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { World } from '../src/core/world/world.ts';
import { GameRandom } from '../src/core/random.ts';
import { cats, odd, patrol, phantoms, siege, type Strange } from '../src/core/entity/special.ts';
import { charm } from '../src/core/entity/equip.ts';
import { OMINOUS } from '../src/core/entity/monster/illager.ts';
import { VCOMP } from '../src/core/assets/tabs.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

const root = new URL('..', import.meta.url).pathname, file = (p: string) => JSON.parse(readFileSync(root + p, 'utf8')), REC = 'data/game/26.3/scenes/special.json', skip = !existsSync(root + REC) && 'нет записи';
const make = () => new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }), mix = (seed: number) => BigInt.asIntN(64, BigInt(seed) * 0x9e3779b97f4a7c15n);
const player = (core: Core, p: number[], more: object = {}) => { core.handle({ t: 'player', box: [p[0] - .3, p[1], p[2] - .3, p[0] + .3, p[1] + 1.8, p[2] + .3], guard: { inv: true, diff: 2, eye: 1.62, look: [0, 0], ...more } } as any); core.stop(); };

test('как в игре: фантомы, патрули, кошки, осада', { skip }, () => {
  const sc = file('tests/scenes/special.json'), rec = file(REC), w = new World();
  for (const s of sc.setup) if (s.length === 4) { if (s[3].endsWith(':air')) w.delete(s.slice(0, 3).join()); else w.set(s.slice(0, 3).join(), s[3]); } else for (let x = s[0]; x <= s[3]; x++) for (let y = s[1]; y <= s[4]; y++) for (let z = s[2]; z <= s[5]; z++) w.set(`${x},${y},${z}`, s[6]);
  const core = make(); core.handle({ t: 'load', world: w.dump(), bes: [] } as any); core.stop(); core.day.run = false; core.day.t = 18000; player(core, sc.actions[0].slice(2));
  const d = new GameRandom(0n), got: any[] = [], note: string[] = [], kinds: Record<string, number> = {}; let act = -1, tries = 0, seed = 0n, n = 0, biome = '', diff = 2; const base = core.strangeEnv();
  const env: Strange = { ...base, dice: d, biome: () => biome, diff: () => diff, live: () => true, spot: c => Object.assign(core.mobs.spot(c), { diff, biome }), hard: () => { (core as any).guard.diff = diff; return base.hard(); }, born: (type, at, yaw) => { got.push([act, tries, type, ...at, yaw]); kinds[type] = (kinds[type] ?? 0) + 1; d.seed(seed * 31n + BigInt(++n)); } };
  for (const a of sc.actions) {
    if (a[1] === 'time') core.day.t = a[2]; if (a[1] === 'claim') for (const p of core.mobs.places.near([8, 101, 8], 48, () => true)) core.mobs.places.take(p.at); if (a[1] !== 'special') continue; act++; biome = a[3]; diff = a[4];
    for (tries = 0; tries < a[6]; tries++) { seed = BigInt(a[5] + tries); n = 0; d.seed(mix(a[5] + tries)); const s = odd(a[7] ?? 0); if (a[2] === 'siege') { s.siege.on = true; for (let i = 0; i < 70; i++) siege(env, s); } else (a[2] === 'phantom' ? phantoms : a[2] === 'patrol' ? patrol : cats)(env, s); while (note.length < got.length) note.push(a.join()); }
  }
  const f = (q: any) => [...q.slice(0, 6), /zombie|pillager/.test(q[2]) ? 0 : Math.fround(q[6])], want = rec.wild; // зомби осады: до поворота игра выбирает ему вещи; разбойник стоит, как создан, — почти прямо (0…6°, его случайное)
  for (let i = 0; i < Math.max(want.length, got.length); i++) if (String(want[i] && f(want[i])) !== String(got[i] && f(got[i]))) assert.deepEqual(got[i], want[i], `№ ${i} из ${want.length}, у нас ${got.length}: ${note[i]}`);
  for (const t of ['phantom', 'pillager', 'cat', 'zombie']) assert.ok(kinds[t] > 20, `${t}: ${kinds[t]}`);
});
test('с флагом — каждый семнадцатый, в патруле — только главарь; разоритель и ведьма — никогда', { skip }, () => {
  const acts = file('tests/scenes/special.json').actions.filter((a: any) => a[1] === 'outfit'); let flags = 0;
  for (const [act, i, t] of file(REC).outfit) {
    const [, , id, why, , , , , seed] = acts[act], type = id.slice(10), r = new GameRandom(mix(seed + i)); if (type === 'pillager') { charm(r, 0, { id: 'minecraft:crossbow', count: 1 }, .25); r.int(300); }
    const flag = why === 'natural' && !/ravager|witch/.test(type) && r.float() < Math.fround(.06); if (flag) flags++; assert.equal(t.e?.head?.id, flag ? 'minecraft:white_banner' : undefined, `${type} ${act}:${i}`); if (flag) assert.deepEqual(t.e.head.components['minecraft:banner_patterns'], OMINOUS.components['minecraft:banner_patterns']);
  }
  assert.ok(flags > 10, `${flags}`);
});
test('зловещий флаг — тот же предмет, что в творческом', () => assert.equal(JSON.stringify(OMINOUS.components), JSON.stringify(VCOMP['white_banner#ominous'])));

const land = () => {
  const w = new World(); for (let x = -64; x < 64; x++) for (let z = -64; z < 64; z++) w.set(`${x},70,${z}`, 'minecraft:grass_block[snowy=false]'); const core = make(); core.handle({ t: 'load', world: w.dump(), bes: [] } as any); core.stop();
  core.world.endless = true; for (const k of core.world.chunks.keys()) (core as any).awake.add(k); core.day.run = false; player(core, [.5, 71, .5]); return core;
};
const all = (core: Core, type: string) => (core.sim as any[]).filter(e => e.type === type && !e.removed), step = (core: Core, n: number) => { for (let i = 0; i < n; i++) { core.tick(1); core.stop(); } };
test('три ночи без сна — фантомы; поспал или умер — заново; сохраняется', () => {
  const core = land(), o = () => (core as any).odd; core.day.t = 18000; o().rest = 5; step(core, 3); assert.equal(o().rest, 8); let sent: any; (core as any).send = (m: any) => { if (m.t === 'live') sent = m.live; }; core.world.endless = true; core.handle({ t: 'liveDump' } as any); assert.equal(sent.rest, 8);
  for (let i = 0; i < 200 && !all(core, 'phantom').length; i++) { o().rest = 1e7; o().ghost = 0; step(core, 1); } assert.ok(all(core, 'phantom').length, 'прилетели'); player(core, [.5, 71, .5], { dead: true }); step(core, 1); assert.equal(o().rest, 0);
});
test('патруль приходит с пятого дня; с главаря — флаг и бутылка, пока идёт — вблизи не пропадает', () => {
  const core = land(); core.day.t = 6000; for (let i = 0; i < 60; i++) { (core as any).odd.gang = 0; step(core, 1); } assert.equal(all(core, 'pillager').length, 0);
  core.day.t = 126000; for (let i = 0; i < 400 && !all(core, 'pillager').length; i++) { (core as any).odd.gang = 0; step(core, 1); } const l = all(core, 'pillager'); assert.ok(l.length >= 2, `${l.length}`); const boss = l.find(e => e.patrol.chief); assert.ok(boss && boss.worn[3] && l.filter(e => e.patrol.chief).length === 1 && l.every(e => e.patrol.on));
  step(core, 260); /* в первый тик ещё не на земле — пути нет, пауза 200 тиков */ assert.ok(l.some(e => !e.patrol.chief && e.patrol.to), 'главарь ведёт'); for (const e of l) core.mobs.brain(e).noAction = 1e6; step(core, 100); assert.ok(l.every(e => !e.removed));
  core.mobs.hurt(boss, 1000); step(core, 2); const ids = (core.sim as any[]).filter(e => e.kind === 'item').map(e => e.id2 ?? e.item?.id ?? e.stack?.id); assert.ok(ids.some(i => /ominous_bottle/.test(i)) && ids.some(i => /white_banner/.test(i)), ids.join());
});

test('странствующий торговец: раз в день жребий, к колоколу, с двумя ламами; через 40 минут уходят все; сохраняется', () => {
  const core = land(), q = () => (core as any).odd.trader; core.day.t = 6000; step(core, 1200); assert.deepEqual([q().wait, q().odds], [22800, 25]);
  core.world.set('20,71,20', 'minecraft:bell[attachment=floor,facing=north,powered=false]'); core.handle({ t: 'edit', cells: [['20,71,20', 'minecraft:bell[attachment=floor,facing=north,powered=false]']] } as any); core.stop();
  for (let i = 0; i < 600 && !all(core, 'wandering_trader').length; i++) { Object.assign(q(), { tick: 0, wait: 0, odds: 100 }); step(core, 1); }
  const [e] = all(core, 'wandering_trader'), l = all(core, 'trader_llama'); assert.ok(e, 'пришёл'); assert.ok(l.length > 0 && l.length <= 2 && l.every(o => o.leash?.to === e.id)); assert.deepEqual(e.mem.home, [20, 71, 20]); assert.ok(e.mem.stay > 47000);
  let sent: any; const send = (core as any).send; (core as any).send = (m: any) => { if (m.t === 'live') sent = m.live; }; core.handle({ t: 'liveDump' } as any); (core as any).send = send; assert.equal(sent.trader.length, 2);
  e.mem.stay = 3; step(core, 5); assert.ok(!all(core, 'wandering_trader').length && !all(core, 'trader_llama').length, 'ушли');
});

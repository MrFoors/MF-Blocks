// Чары трезубца, арбалета, булавы, воды и шага — как считает сама игра (MF-GameDump, CharmsDump)
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bite, gasps, loadTime, lunge, surge, type Levels } from '../src/core/player/charms.ts';
import { attackDamage } from '../src/core/player/weapons.ts';
import { destroyProgress } from '../src/core/player/mining.ts';
import { Walker } from '../src/core/player/physics.ts';
import { arrowHit, tickArrow, type Arrow } from '../src/core/entity/projectile/arrow.ts';
import { fishing, fishLoot } from '../src/core/entity/projectile/fishingHook.ts';
import { GameRandom } from '../src/core/random.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
const d = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/(?<=[\s,[:])(-?)Infinity(?=[\s,\]}])/g, '$11e999')), f = Math.fround;
const it = (id: string, c: Levels = {}) => ({ id: 'minecraft:' + id, count: 1, components: { 'minecraft:enchantments': Object.fromEntries(Object.entries(c).map(([k, v]) => ['minecraft:' + k, v])) } });
const core = (t: TestContext, out: any[] = []) => { const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { out.push(m); }) as any; t.after(() => c.stop()); return c; };
const near = (a: number, b: number, what: string, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${what}: ${a}, в игре ${b}`);
const cow = (c: any, type = 'cow') => { const e = c.mobs.born(type, 8.5, 100, 10.5); e.hp = 100; e.vx = e.vy = e.vz = 0; e.onGround = true; return e; };
const stand = (c: any, x: number, y: number, z: number, guard: any = {}) => c.handle({ t: 'player', box: [x - .3, y, z - .3, x + .3, y + 1.8, z + .3], guard: { eye: f(1.62), ...guard } });

test(`Пронзатель: ${d.impaleCheck.length} мобов`, () => { for (const [type, l, dmg, want] of d.impaleCheck) assert.equal(dmg + bite({ impaling: l }, type), want, type); });
test(`Тягун: ${d.spinCheck.length} раз`, () => { for (const [l, yaw, pitch, vx, vy, vz] of d.spinCheck) { const w = new Walker(() => null); w.yaw = yaw; w.pitch = pitch; w.onGround = false; w.vx = w.vy = w.vz = 0; w.surge(surge(l)); near(w.vx, vx, 'vx'); near(w.vy, vy, 'vy'); near(w.vz, vz, 'vz'); } });
test(`Верность: ${d.loyalCheck.length} полётов`, t => { const c = core(t); stand(c, 8.5, 250, 8.5);
  for (const [l, p, v, way] of d.loyalCheck) { const e = c.xp.add({ ...c.xp.base(0, p[0], p[1], p[2], v), kind: 'arrow', mine: true, trident: it('trident', { loyalty: l }), loyal: l, dealt: true, inGround: false, life: 0, last: null, wet: false, fire: 0, dir: v }); way.forEach((q: number[], i: number) => { tickArrow(c.xp, e); near(e.x, q[0], `тик ${i} x`); near(e.y, q[1], `тик ${i} y`); near(e.z, q[2], `тик ${i} z`); }); } });
test('Быстрая перезарядка', () => { for (const [l, n] of d.chargeCheck) assert.equal(loadTime(l), n); });
test(`Тройной выстрел: ${d.multiCheck.length} раз`, t => { const c = core(t); c.xp.env.random = () => .5; // без разброса
  for (const [yaw, pitch, want] of d.multiCheck) { const got = c.xp.volley('crossbow', 0, 100, 0, 1.62, yaw, pitch, [0, 0, 0], true, 20, undefined, { multishot: 1 }).map((e: Arrow) => [e.vx, e.vy, e.vz]), key = (v: number[]) => v.map(q => q.toFixed(4).replace('-0.0000', '0.0000')).join(); assert.deepEqual(got.map(key).sort(), want.map(key).sort(), `${yaw} ${pitch}`); } });
test('Пронзающая стрела: скольких ранит', t => { const c = core(t);
  for (const [l, want] of d.pierceCheck) { const a = c.xp.add({ ...c.xp.base(0, 8.5, 100.7, 9, [0, 0, 3.15]), kind: 'arrow', mine: true, pierce: l || undefined, inGround: false, fire: 0 }) as Arrow; let n = 0; for (let k = 0; k < 8 && !a.removed; k++) { const e = cow(c); arrowHit(c.xp, a, e); if (e.hp < 100) n++; } assert.equal(n, want, 'уровень ' + l); } });
test('Пронзающая стрела летит сквозь ряд', t => { const c = core(t), row = [0, 1, 2, 3].map(i => { const e = cow(c); e.z = e.zo = 11 + i * 1.2; return e; }), a = c.xp.add({ ...c.xp.base(0, 8.5, 100.7, 9, [0, 0, 3.15]), kind: 'arrow', mine: true, pierce: 2, inGround: false, life: 0, last: null, wet: false, fire: 0, dir: [0, 0, 1] }); for (let i = 0; i < 4 && !a.removed; i++) tickArrow(c.xp, a); assert.deepEqual(row.map(e => e.hp < 100), [true, true, true, false]); });
test(`булава с падения: ${d.smashCheck.length} ударов`, () => { for (const [c, fall, run, want] of d.smashCheck) near(attackDamage('mace', 1, fall, 0, c.density) * (fall > 0 && !run ? 1.5 : 1), want, `${JSON.stringify(c)} ${fall} ${run}`, 1e-3); });
test(`Пробитие: ${d.breachCheck.length} ударов`, t => { const c = core(t);
  for (const [l, set, dmg, want] of d.breachCheck) { const e = cow(c, 'husk'); e.tool = undefined; e.worn = set.map((s: string | null) => s && it(s)); c.mobs.hurt(e, dmg, { breach: .15 * l, player: true, dir: [0, 1] }); near(100 - e.hp, want, `${l} ${set} ${dmg}`, 1e-3); c.sim.length = 0; } });
test('вода и шаг: числа чар', () => { const v = (n: string, l: number, a: string) => d.attrCheck.find((q: any) => q[0] === n && q[1] === l && q[2] === a)[3];
  for (let l = 0; l <= 3; l++) { near(Math.min(1, l / 3), v('depth_strider', l, 'water_movement_efficiency'), 'ходьба'); near(.3 + .15 * l, v('swift_sneak', l, 'sneaking_speed'), 'проворство'); near(l, v('respiration', l, 'oxygen_bonus'), 'дыхание'); near(.1 + (l ? .03 * (1 + l * .35) : 0), v('soul_speed', l, 'movement_speed'), 'душа'); near(l ? 1 : 0, v('soul_speed', l, 'movement_efficiency'), 'душа'); }
  near(v('aqua_affinity', 1, 'submerged_mining_speed'), 1, 'подводник'); near(v('aqua_affinity', 0, 'submerged_mining_speed'), .2, 'без чар'); assert.equal(destroyProgress('iron_pickaxe', 'stone', true, false) / destroyProgress('iron_pickaxe', 'stone', true, true) > 4.99, true); });
test(`Подводное дыхание: ${d.airCheck.length} раз`, () => { for (const [l, seed, want] of d.airCheck) { const r = new GameRandom(BigInt(seed)); let air = 300; for (let i = 0; i < 200; i++) if (gasps(l, () => r.double())) air--; assert.equal(air, want, `${l} №${seed}`); } });
test(`Ледоход: ${d.frostCheck.length} луж`, t => { const c = core(t);
  for (const [l, x, z, odd, want] of d.frostCheck) { const m = new Map(odd.map((o: any) => [o[0] + ',' + o[1], o])), cells: [string, string | null][] = []; for (let a = 1; a <= 15; a++) for (let b = 1; b <= 15; b++) { const o = m.get(a + ',' + b) as any; cells.push([`${a},39,${b}`, !o ? 'minecraft:water[level=0]' : o[2] === 'air' ? null : 'minecraft:' + o[2]], [`${a},40,${b}`, o?.[3] ? 'minecraft:glass' : null]); }
    for (const [k, s] of cells) c.put(k, s); c.trodden = ''; c.player = [x - .3, 40, z - .3, x + .3, 41.8, z + .3]; c.guard = { frost: l }; c.freeze();
    const got: string[] = []; for (let a = 1; a <= 15; a++) for (let b = 1; b <= 15; b++) if (c.world.at(a, 39, b)?.startsWith('minecraft:frosted_ice')) got.push(a + ',' + b); assert.deepEqual(got, want.map((q: number[]) => q.join()), `${l} ${x} ${z}`); } });
test('Громовержец: только в грозу и под открытым небом; Тягун задевает моба', t => { const out: any[] = [], c = core(t, out); let bolts = 0; c.bolt = () => { bolts++; };
  const hit = (sky: unknown, charms: Levels) => { c.sky = () => sky; const e = cow(c), a = { ...c.xp.base(0, 8.5, 101, 9, [0, 0, 2]), kind: 'arrow', mine: true, trident: it('trident', charms), fire: 0 } as unknown as Arrow; bolts = 0; arrowHit(c.xp, a, e); return [bolts, 100 - e.hp]; };
  assert.deepEqual(hit('storm', { channeling: 1 }), [1, 8]); assert.deepEqual(hit(true, { channeling: 1 }), [0, 8]); assert.deepEqual(hit('storm', {}), [0, 8]); c.handle({ t: 'edit', cells: [['8,110,10', 'minecraft:stone']] }); assert.deepEqual(hit('storm', { channeling: 1 }), [0, 8], 'под крышей');
  c.sky = () => false; c.sim.length = 0; const e = cow(c); stand(c, 8.5, 100, 6); c.handle({ t: 'spin', ticks: 20, charge: 1, charms: {} }); stand(c, 8.5, 100, 7); assert.equal(e.hp, 100); stand(c, 8.5, 100, 10); assert.equal(e.hp, 92); assert.ok(out.some(m => m.t === 'spun' || m.list?.some?.((q: any) => q.t === 'spun'))); });
test('дождь: ядро говорит клиенту, мокнет ли игрок', t => { const out: any[] = [], c = core(t, out), last = () => JSON.stringify(out).match(/"rained","on":(true|false)/g)?.at(-1)?.slice(-5); stand(c, 8.5, 100, 8.5); assert.equal(last(), undefined); c.sky = () => true; c.rainsAt = () => true; stand(c, 8.5, 100, 8.5); assert.equal(last(), ':true'); c.rainsAt = () => false; stand(c, 8.5, 100, 8.5); assert.equal(last(), 'false'); });
test(`Выпад: ${d.lungeCheck.length} раз`, () => { let none = 0; for (const [l, yaw, pitch, food, swim, vx, vy, vz, exh, wear] of d.lungeCheck) { const go = !swim && food > 6, [x, z] = go ? lunge(l, yaw, pitch) : [0, 0]; near(x, vx, 'vx', 1e-5); near(0, vy, 'vy'); near(z, vz, 'vz', 1e-5); assert.equal(go ? 4 * l : 0, exh); assert.equal(+go, wear); if (!go) none++; } assert.ok(none > 5); });
test(`Приманка: ${d.lureCheck.length} забросов`, t => { const c = core(t); c.xp.env.sky = () => true; c.xp.env.rain = () => false;
  for (const [l, seed, want, nibble] of d.lureCheck) { const h = c.xp.cast(8.5, 250, 8.5, 1.62, 0, 0, { lure: l }); h.rnd = new GameRandom(BigInt(seed)); h.x = 8.5; h.y = 250; h.z = 8.5; let n = 0; while (n < 3000 && h.nibble <= 0) { fishing(c.xp, h, 8, 250, 8); n++; } assert.deepEqual([n, h.nibble], [want, nibble], `${l} №${seed}`); } });
test('Морская удача: улов и чары сокровищ — как у игры', () => { const bad: string[] = [], N = 30000;
  for (const [l, open, got, ench] of d.luckCheck) { const sum: Record<string, number> = {}, on: Record<string, number> = {}; for (let i = 0; i < N; i++) { const it = fishLoot(open, Math.random, l), id = it.id.replace('minecraft:', ''); sum[id] = (sum[id] ?? 0) + 1; for (const [e, n] of Object.entries({ ...it.components?.['minecraft:enchantments'], ...it.components?.['minecraft:stored_enchantments'] })) { const k = `${id} ${e.replace('minecraft:', '')} ${n}`; on[k] = (on[k] ?? 0) + 1; } }
    for (const [ours, theirs] of [[sum, got], [on, ench]]) for (const k of new Set([...Object.keys(ours), ...Object.keys(theirs)])) { const a = (ours[k] ?? 0) / N, b = (theirs[k] ?? 0) / 3000; if (Math.abs(a - b) > 5 * Math.sqrt(Math.max(a, b, 1 / N) / 3000) + 1e-3) bad.push(`${l} ${open} ${k}: у нас ${a.toFixed(4)}, в игре ${b.toFixed(4)}`); } }
  assert.deepEqual(bad, []); });

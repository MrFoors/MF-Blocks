// Чары оружия, Починка, Шипы, проклятия — как считает сама игра (MF-GameDump, ItemsDump.weapons)
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { charmsOf, edge, thorns, type Levels } from '../src/core/player/charms.ts';
import { damageOf, mend } from '../src/core/player/gear.ts';
import { arrowHit, charmed, type Arrow } from '../src/core/entity/projectile/arrow.ts';
import { spoils } from '../src/core/entity/equip.ts';
import { GameRandom } from '../src/core/random.ts';
import { GEAR } from '../src/core/world/gen/items.ts';
import { MOBS } from '../src/core/entity/kinds.ts';
import { Inv, invSlot } from '../src/core/player/inventory.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
const d = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/(?<=[\s,[:])(-?)Infinity(?=[\s,\]}])/g, '$11e999')), f = Math.fround;
const it = (id: string, c: Levels, wear = 0) => ({ id: 'minecraft:' + id, count: 1, components: { 'minecraft:damage': wear, 'minecraft:enchantments': Object.fromEntries(Object.entries(c).map(([k, v]) => ['minecraft:' + k, v])) } });
const core = (t: TestContext) => { const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }) as any; t.after(() => c.stop()); return c; };
const near = (a: number, b: number, what: string, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${what}: ${a}, в игре ${b}`);
const cow = (c: any) => { const e = c.mobs.born('cow', 8.5, 100, 10.5); e.hp = 100; e.vx = e.vy = e.vz = 0; e.onGround = true; e.fire = 0; return e; };

test(`удар: ${d.swingCheck.length} раз`, t => { const c = core(t);
  for (const [id, charms, run, yaw, dmg, vx, vy, vz, fire] of d.swingCheck) { const e = cow(c), s = id + JSON.stringify(charms) + run; c.handle({ t: 'mobHit', id: e.id, dmg: 1 + (GEAR[id].dm ?? 0), pos: [8.5, 100, 8.5], yaw, how: 'strong', charge: 1, run, charms });
    near(100 - e.hp, dmg, s + ' урон', 1e-4); near(e.vx, vx, s + ' vx'); near(e.vy, vy, s + ' vy'); near(e.vz, vz, s + ' vz'); assert.equal(e.fire, Math.max(0, fire), s + ' огонь'); c.sim.length = 0; } });
test('Разящий клинок: доля', () => { for (const [l, p] of d.sweepCheck) assert.equal(edge({ sweeping_edge: l }), p); });
test(`стрелы: ${d.shotCheck.length} раз`, t => { const c = core(t);
  for (const [charms, v, dmg, vx, vy, vz, fire, lit] of d.shotCheck) { const e = cow(c), s = JSON.stringify(charms), a = { kind: 'arrow', x: 8.5, y: 100.7, z: 10, vx: v[0], vy: v[1], vz: v[2], mine: true, base: 2, fire: 0, ...charmed(charms) } as unknown as Arrow;
    assert.equal(Math.max(0, a.fire), Math.max(0, lit), s); arrowHit(c.xp, a, e); near(100 - e.hp, dmg, s + ' урон', 1e-4); near(e.vx, vx, s + ' vx'); near(e.vy, vy, s + ' vy'); near(e.vz, vz, s + ' vz'); assert.equal(e.fire, Math.max(0, fire), s + ' огонь'); c.sim.length = 0; } });
test(`Починка: ${d.mendCheck.length} раз`, () => { let some = 0; for (const [set, n, seed, then, left] of d.mendCheck) { const r = new GameRandom(BigInt(seed)), items = set.map((q: any) => q && it(q[0], q[2] ? { mending: 1 } : {}, q[1])), got = mend(items, [0, 1, 2, 3, 4, 5], n, k => r.int(k)); assert.deepEqual([items.map((q: any) => q ? damageOf(q) : 0), got], [then, left], `№${seed}`); if (got !== n) some++; } assert.ok(some > 30); });
test(`Шипы: ${d.thornCheck.length} раз`, () => { let some = 0; for (const [l, s1, s2, dmg, wear] of d.thornCheck) { const a = new GameRandom(BigInt(s1)), b = new GameRandom(BigInt(s2)), got = thorns([it('iron_chestplate', { thorns: l })], () => a.float(), () => b.float()); near(got[0]?.dmg ?? 0, dmg, `№${s1}`, 1e-4); assert.equal(got.length * 2, wear); some += got.length; } assert.ok(some > 10); });

const OWN = /^(iron_axe|crossbow|golden_sword|golden_spear|trident|bow)$/; // вещи мобов — не из таблиц
test('добыча мобов без чар и с «Добычей» III — как у игры', t => { const c = core(t), bad: string[] = [], N = 4000;
  for (const [type, lv, want] of d.mobLoot) { if (!MOBS[type] || type === 'wither') continue; // великана и иллюзиониста у нас нет, звезда Незера — не из таблицы
     const sum: Record<string, [number, number, number]> = {}, e = c.mobs.born(type, 8.5, 100, 8.5); e.age = 0; e.byPlayer = c.level.time; e.sheared = false;
    if (type === 'sheep') e.skin = 'white'; const env = c.mobs.env, was = env.drop, xp = env.xp, toss = env.toss; env.xp = env.toss = () => { }; let one: Record<string, number> = {}; env.drop = (_e: any, _h: number, id: string, n: number) => { id = id.replace('minecraft:', '').replace(/[#:|{[].*/, ''); one[id] = (one[id] ?? 0) + n; };
    e.tool = e.worn = undefined; for (let i = 0; i < N; i++) { one = {}; e.fire = 0; c.mobs.loot(e, { loot: lv }); for (const [k, v] of Object.entries(one)) { const q = sum[k] ??= [0, 0, 0]; q[0] += v; q[1] += v * v; q[2] = Math.max(q[2], v); } }
    env.drop = was; env.xp = xp; env.toss = toss; c.sim.length = 0;
    for (const id of new Set([...Object.keys(want), ...Object.keys(sum)])) { if (OWN.test(id)) continue; const [s, sq, max] = sum[id] ?? [0, 0, 0], m = s / N, sd = Math.sqrt(Math.max(sq / N - m * m, m, .002) / 400), [all, top] = want[id] ?? [0, 0]; if (Math.abs(all / 400 - m) > 4.5 * sd || top > max && max < 8) bad.push(`${type} ${lv} ${id}: у нас ${m.toFixed(3)} до ${max}, в игре ${all / 400} до ${top}`); } }
  assert.deepEqual(bad, []); });
test('проклятия: утраченное не выпадает, несъёмное не снять', () => {
  const r = new GameRandom(5n), kept = Array.from({ length: 200 }, () => spoils(r, [it('iron_helmet', { vanishing_curse: 1 }) as any, null, null, null], undefined, [], true, 90)).flat(); assert.equal(kept.length, 0);
  const inv = new Inv(); inv.items[39] = it('iron_helmet', { binding_curse: 1 }) as any; const s = invSlot(inv, 39); assert.ok(!s.locked?.()); inv.strict = true; assert.ok(s.locked!()); assert.ok(charmsOf(inv.items[39]).binding_curse);
});

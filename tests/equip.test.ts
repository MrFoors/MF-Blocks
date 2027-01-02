// С чем появляются мобы (core/entity/equip.ts): броня, оружие, чары, детёныши — как у игры от того же зерна (запись outfit); кому нужна вещь; сложность местности
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GameRandom } from '../src/core/random.ts';
import { DRESSED, harsh, mettle, outfit, spoils, wants } from '../src/core/entity/equip.ts';

const root = new URL('..', import.meta.url).pathname, file = (p: string) => JSON.parse(readFileSync(root + p, 'utf8')), REC = 'data/game/26.3/scenes/outfit.json', it = (id: string, d = 0) => ({ id: 'minecraft:' + id, count: 1, ...(d ? { components: { 'minecraft:damage': d } } : {}) });

test('как в игре: кто в чём появился', { skip: !existsSync(root + REC) && 'нет записи' }, () => {
  const acts = file('tests/scenes/outfit.json').actions.filter((a: any) => a[1] === 'outfit'), rec = file(REC).outfit; let n = 0, dressed = 0; const S = ['feet', 'legs', 'chest', 'head'];
  for (const [act, i, tree] of rec) {
    const [, , id, , diff, age, stay, moon, seed] = acts[act], type = id.replace('minecraft:', ''); if (!DRESSED.test(type)) continue; const mix = BigInt.asIntN(64, BigInt(seed + i) * 0x9e3779b97f4a7c15n), r = new GameRandom(mix), own = new GameRandom(mix ^ 77n); let tool;
    if (type === 'piglin') { if (r.float() < .2) continue; tool = it(own.float() < .5 ? 'crossbow' : own.int(10) ? 'golden_sword' : 'golden_spear'); } // маленький — без брони
    const all = [tree, ...tree.r ?? []], t = all.find((q: any) => q.t === type), q = outfit(type, r, harsh(diff, age, stay, moon), diff === 3, { wild: true, tool }), e = t.e ?? {}, where = `${type} ${act}:${i}`;
    assert.deepEqual(q.tool ?? null, e.mainhand ?? null, where + ' рука'); if (type !== 'piglin') { assert.equal(!!q.baby, !!t.b, where); assert.equal(!!q.picks, !!t.p, where + ' поднимает'); assert.equal(q.ride ?? type, tree.t, where + ' верхом'); }
    S.forEach((s, k) => assert.deepEqual(q.worn?.[k] ?? null, e[s] ?? null, `${where} ${s}`)); n++; if (q.worn) dressed++;
  }
  assert.ok(n > 1000 && dressed > 100, `${n}, одетых ${dressed}`);
});
test('как в игре: вожаки, подмога, кто ломает двери', { skip: !existsSync(root + REC) && 'нет записи' }, () => {
  const acts = file('tests/scenes/outfit.json').actions.filter((a: any) => a[1] === 'outfit'); let n = 0, chiefs = 0, rams = 0;
  for (const [act, i, tree] of file(REC).outfit) {
    const [, , id, , diff, age, stay, moon, seed] = acts[act], type = id.replace('minecraft:', ''), t = [tree, ...tree.r ?? []].find((q: any) => q.t === type); if (!t?.z) continue;
    const mix = BigInt.asIntN(64, BigInt(seed + i) * 0x9e3779b97f4a7c15n), k = harsh(diff, age, stay, moon), q = mettle(type, new GameRandom(mix ^ 77n), k), own = new GameRandom(mix), /* у любого моба зрение чуть своё — этого у нас нет */ [door, calls, stout, far, full, hp] = t.z, where = `${type} ${act}:${i}`;
    for (const [a, b, what] of [[q.calls, calls, 'подмога'], [q.stout, stout, 'устойчивость'], [35 * (1 + .11485 * (own.double() - own.double())) * (q.keen ?? 1), far, 'зрение'], [q.full ?? 20, full, 'здоровье'], [q.full ?? 20, hp, 'здоров']] as const) assert.ok(Math.abs(a - b) < 1e-4, `${where} ${what}: игра ${b}, у нас ${a}`);
    if (/^(zombie|husk|zombie_villager)$/.test(type)) assert.equal(!!(q.rams || outfit(type, new GameRandom(mix), k, diff === 3, { wild: true }).rams), !!door, where + ' двери'); n++; if (q.full) chiefs++; if (door) rams++;
  }
  assert.ok(n > 1000 && chiefs > 20 && rams > 50, `${n}, вожаков ${chiefs}, с дверями ${rams}`);
});
test('сложность местности', () => { assert.equal(harsh(2, 0, 0, 1), 0); assert.equal(harsh(3, 2e6, 4e6, 1), 1); assert.equal(harsh(0, 2e6, 4e6, 1), 0); assert.ok(harsh(2, 2e6, 0, 1) === .25); });
test('поднимает только лучшее', () => {
  const W = [null, null, null, it('golden_helmet')]; assert.equal(wants(it('iron_chestplate'), W, undefined), 2); assert.equal(wants(it('leather_helmet'), W, it('dirt')), null); assert.equal(wants(it('leather_helmet'), W, undefined), -1); assert.equal(wants(it('diamond_helmet'), W, undefined), 3);
  assert.equal(wants(it('iron_sword'), W, it('dirt')), -1); assert.equal(wants(it('wooden_sword'), W, it('iron_sword')), null); assert.equal(wants(it('iron_sword'), W, it('iron_sword', 5)), -1); assert.equal(wants(it('iron_sword'), W, it('bow'), true), null);
});
test('поднятое падает всегда и целым, своё — редко и потёртым', () => {
  const r = new GameRandom(5n); assert.deepEqual(spoils(r, [null, null, null, it('iron_helmet')], it('dirt'), [3, -1], false), [[it('dirt'), -1], [it('iron_helmet'), 3]]); let n = 0;
  for (let i = 0; i < 4000; i++) for (const [q] of spoils(r, undefined, it('iron_sword'), [], true)) { n++; assert.ok(((q as any).components?.['minecraft:damage'] ?? 0) <= 250, JSON.stringify(q)); } assert.ok(n > 270 && n < 410, `${n}`); assert.equal(spoils(r, undefined, it('iron_sword'), [], false).length, 0);
});

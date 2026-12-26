// Чары в деле — как считает сама игра (MF-GameDump, ItemsDump.charms): износ с Прочностью, защита брони, урон Остроты с роднёй, скорость с Эффективностью, добыча с Шёлковым касанием и Удачей
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bite, lasting, magic, ward, warded, type Levels } from '../src/core/player/charms.ts';
import { destroyProgress } from '../src/core/player/mining.ts';
import { GameRandom } from '../src/core/random.ts';
import { blockDrops } from '../src/core/world/loot.ts';
import { Life } from '../src/core/player/life.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
const d = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/(?<=[\s,[:])(-?)Infinity(?=[\s,\]}])/g, '$11e999')), f = Math.fround;
const it = (id: string, c: Levels) => ({ id: 'minecraft:' + id, count: 1, components: { 'minecraft:enchantments': Object.fromEntries(Object.entries(c).map(([k, v]) => ['minecraft:' + k, v])) } });
test(`Прочность: ${d.wearCheck.length} раз`, () => { let saved = 0; for (const [id, lv, n, seed, left] of d.wearCheck) { const r = new GameRandom(BigInt(seed)), got = lasting(it(id, lv ? { unbreaking: lv } : {}), n, () => r.float()); assert.equal(got, left, `${id} ${lv} ×${n}`); if (got < n) saved++; } assert.ok(saved > 60, String(saved)); });
test(`защиты: ${d.wardCheck.length} раз`, () => { let some = 0; for (const [set, src, dmg, pts, left] of d.wardCheck) { const worn = set.map((c: Levels | null) => c && it('iron_helmet', c)); assert.equal(ward(worn, src), pts, src + JSON.stringify(set)); assert.equal(magic(dmg, pts), f(left)); if (pts) some++; } assert.ok(some > 120); });
test('голод и бездну чары не держат; в здоровье — после сопротивления', () => { const a = [it('iron_helmet', { protection: 4 })]; assert.equal(warded(a, 'starve', 3), 3); const l = new Life(); l.ward = (s, n) => warded(a, s, n); l.hurt('cactus', 5); assert.ok(Math.abs(l.hp - (20 - 5 * .84)) < 1e-5, String(l.hp)); });
test(`удар: ${d.strikeCheck.length} раз`, () => { for (const [c, type, dmg, want] of d.strikeCheck) assert.equal(dmg + bite(c, type), want, type + JSON.stringify(c)); });
test(`Эффективность: ${d.effCheck.length} пар`, () => { for (const [id, lv, bl, p] of d.effCheck) assert.equal(destroyProgress(id, bl, true, false, 0, 0, lv), f(p), `${id} ${lv} × ${bl}`); });
test(`добыча: ${d.digCheck.length} раз`, () => { let any = 0; for (const [s, tool, charms, seed, want] of d.digCheck) {
  const m = /^minecraft:([^[]+)(?:\[(.*)\])?$/.exec(s)!, props = Object.fromEntries((m[2] ?? '').split(',').filter(Boolean).map(q => q.split('='))), r = new GameRandom(BigInt(seed));
  const got = blockDrops({ name: m[1], props, rnd: r as any, tool, charms, at: () => undefined }).map(i => [i.id.replace('minecraft:', ''), i.count]); assert.deepEqual(got, want.filter((w: any) => w[1]), `${s} — ${tool} ${JSON.stringify(charms)} №${seed}`); if (want.length) any++; } assert.ok(any > 300, String(any)); });
test('в мире: руда, лёд, заражённый камень, улей; кара бьёт зомби', t => {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }) as any, at = (x: number) => c.world.at(x, 1, 0), ids = () => c.sim.filter((e: any) => !e.removed && e.kind === 'item').map((e: any) => e.item.id.replace('minecraft:', '')), dig = (x: number, charms?: Levels) => c.handle({ t: 'edit', cells: [[`${x},1,0`, null]], dig: 'diamond_pickaxe', charms }); t.after(() => c.stop());
  const hive = 'minecraft:beehive[facing=north,honey_level=5]', cells: [string, string][] = Array.from({ length: 9 }, (_, i) => [`${i},0,0`, 'minecraft:stone']); [['diamond_ore'], ['ice'], ['ice'], ['infested_stone'], ['infested_stone']].forEach(([n], i) => cells.push([`${i},1,0`, 'minecraft:' + n])); cells.push(['5,1,0', hive]);
  c.handle({ t: 'edit', cells }); const silk = { silk_touch: 1 }; dig(0, silk); assert.deepEqual(ids(), ['diamond_ore']); assert.ok(!c.sim.some((e: any) => e.kind === 'xp'), 'опыта нет'); dig(1, silk); assert.equal(at(1), undefined); assert.ok(ids().includes('ice')); dig(2); assert.match(at(2) ?? '', /water/); dig(3, silk); assert.ok(!c.sim.some((e: any) => e.type === 'silverfish')); dig(4); assert.ok(c.sim.some((e: any) => e.type === 'silverfish'));
  dig(5, silk); const h = c.sim.find((e: any) => e.item?.id === 'minecraft:beehive'); assert.equal(h.item.components['minecraft:block_state'].honey_level, '5');
  c.handle({ t: 'edit', cells: [['6,1,0', hive]], items: ['6,1,0', { bees: [{ entity_data: { id: 'minecraft:bee' }, ticks_in_hive: 0, min_ticks_in_hive: 600 }] }] }); dig(6, silk); const full = c.sim.filter((e: any) => e.item?.id === 'minecraft:beehive').at(-1); assert.equal(full.item.components['minecraft:bees'].length, 1, 'пчела уехала с ульем'); assert.ok(!c.sim.some((e: any) => e.type === 'bee'));
  for (const [type, want] of [['zombie', 12.5], ['pig', 0]] as [string, number][]) { const e = c.mobs.born(type, 7.5, 1, .5), hp = e.hp, hit = (charms?: Levels) => { e.hp = hp; e.cd = 0; c.handle({ t: 'mobHit', id: e.id, dmg: 1, pos: [7.5, 1, 2], yaw: 180, how: 'strong', charge: 1, charms }); return hp - e.hp; }; const plain = hit(), more = hit({ smite: 5 }); assert.ok(want ? more > plain + 8 : more === plain, `${type} ${plain} ${more}`); }
});

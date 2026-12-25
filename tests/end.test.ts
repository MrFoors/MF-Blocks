// Главный остров Края против острова, который создала сама игра (EndDump.java → data/game/<версия>/structures/_end.json): суммы слоёв 16×16×1
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { gate, gateOrder, gems, island, pillars, podium } from '../src/core/structure/endIsland.ts';

const rec = JSON.parse(readFileSync(new URL('../data/game/26.3/structures/_end.json', import.meta.url), 'utf8')), seed = BigInt(rec.seed), cells = new Map<string, string[]>();
const put = (x: number, y: number, z: number, s: string) => { const k = `${x >> 4},${z >> 4},${y}`; let l = cells.get(k); if (!l) { if (!s) return; cells.set(k, l = Array(256).fill('')); } l[(z & 15) * 16 + (x & 15)] = s; };
/** слои, где не сошлось: у нас против записи */
function wrong(area: Record<string, [number, number][]>, only = false) {
  const want = new Map(Object.entries(area).flatMap(([c, l]) => l.map(([y, h]) => [`${c},${y}`, h] as [string, number]))), bad: string[] = [];
  for (const [k, h] of want) { const l = cells.get(k); if (!l || crc32(l.join(';') + ';') !== h) bad.push(k); }
  for (const [k, l] of cells) if (!want.has(k) && l.some(Boolean) && (!only || k.split(',').slice(0, 2).join(',') in area)) bad.push('лишний ' + k);
  return bad;
}
test('остров Края: земля, столбы, портал, врата — блок в блок как в игре', () => {
  const g = island(seed, put); let r = g.next(); while (!r.done) r = g.next();
  assert.equal(r.value, rec.portal[1], 'высота портала');
  assert.deepEqual(wrong(rec.closed, true), [], 'портал закрыт');
  podium(r.value, true, put); assert.deepEqual(wrong(rec.open, true), [], 'портал открыт');
  const rest = Object.fromEntries(Object.entries(rec.island).filter(([c]) => !(c in rec.closed))) as any; const bad = wrong(rest).filter(k => !/^(лишний )?(-1|0),(-1|0),/.test(k)); assert.deepEqual(bad, [], 'остров');
  assert.deepEqual(pillars(seed).map(p => [p.x, p.z, p.r, p.top, +p.cage]), rec.spikes);
  const key = (l: number[][]) => l.map(String).sort(); assert.deepEqual(key(gems(seed)), key(rec.gems));
  assert.deepEqual(gateOrder(seed), rec.gateways);
  gate(gateOrder(seed).pop()!, put); assert.deepEqual(wrong(Object.fromEntries(Object.entries(rec.gate).filter(([, l]) => (l as any[]).length)) as any, true), [], 'врата');
});

// ─── остров в мире редактора ───
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import { patch } from '../src/server/end.ts';
import { World } from '../src/core/world/world.ts';
/** мир без пустых кусков */ const full = (w: World) => JSON.stringify(w.dump().c.filter(c => c[2].length));

test('остров встаёт над миром, клиент получает то же; отмена и повтор — одним шагом', () => {
  const copy = new World(), msgs: any[] = [], core = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { msgs.push(m); if (m.t === 'cells') for (const [k, v] of m.cells) k.startsWith('l:') ? patch(copy, k, v!) : v ? copy.set(k, v) : copy.delete(k); });
  const w = new World(); for (let x = 0; x < 40; x++) for (let z = 0; z < 40; z++) w.set(`${x},3,${z}`, 'minecraft:stone'); core.handle({ t: 'load', world: w.dump() }); core.stop(); copy.load(w.dump());
  const before = full(core.world); core.handle({ t: 'island', x: 100, z: -37, seed: rec.seed }); core.ends.finish(); core.stop(); core.flushNow();
  const f = [...core.ends.fights.values()][0]; assert.deepEqual(f.at, [100, 4, -37], 'над самым высоким'); assert.equal(core.world.at(100, 4 + rec.portal[1], -37 + 3), 'minecraft:bedrock');
  assert.ok(core.world.size > 1e6); assert.equal(full(copy), full(core.world)); assert.equal(core.sim.filter(e => (e as any).type === 'end_crystal').length, 10);
  assert.ok(msgs.filter(m => m.t === 'cells').length > 10, 'по кускам'); assert.equal(core.hist.length, 1);
  core.handle({ t: 'undo' }); core.stop(); core.flushNow(); assert.equal(full(core.world), before); assert.equal(full(copy), before); assert.equal(core.sim.length, 0); assert.equal(core.ends.fights.size, 0); assert.equal(copy.size, 1600);
  core.handle({ t: 'redo' }); core.stop(); core.flushNow(); assert.ok(core.world.size > 1e6 && copy.size === core.world.size); assert.equal(core.sim.length, 10); assert.equal(core.ends.fights.size, 1);
});

import { STAGE } from '../src/core/entity/monster/dragonFight.ts';
/** остров с центром в (100, 4, −37), игрок рядом; число мира — из записи */
function arena(world?: any, live?: any) {
  const sent: any[] = [], core = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)); if (world) core.handle({ t: 'load', world, live } as any); else { const w = new World(); w.set('100,3,-37', 'minecraft:stone'); core.handle({ t: 'load', world: w.dump() }); }
  core.stop(); if (!world) { core.handle({ t: 'island', x: 100, z: -37, seed: rec.seed }); core.ends.finish(); core.stop(); }
  const run = (n: number) => { let worst = 0; for (let i = 0; i < n; i++) { core.handle({ t: 'player', box: [99.7, 70, -30.3, 100.3, 71.8, -29.7], guard: { inv: true, diff: 2, eye: 1.62, hold: [], look: [0, 0] } } as any); core.stop(); const t = performance.now(); core.tick(1); worst = Math.max(worst, performance.now() - t); core.stop(); } return worst; };
  const f = () => [...core.ends.fights.values()][0], of = (type: string) => core.sim.filter(e => (e as any).type === type) as any[]; return { core, sent, run, f, of, at: (x: number, y: number, z: number) => core.world.at(100 + x, 4 + y, -37 + z) };
}
/** четыре кристалла у портала */
const call = (a: ReturnType<typeof arena>) => { for (const [x, z] of [[0, -3], [3, 0], [0, 3], [-3, 0]]) a.core.handle({ t: 'crystal', k: `${100 + x},${4 + rec.portal[1]},${-37 + z}` }); a.core.stop(); };

test('бой на острове: дракон прилетает к игроку; убит — портал, яйцо, врата; возрождение — столбы заново, чужое цело; сохранение; отмена убирает всё', () => {
  const a = arena(); a.run(2); assert.equal(a.of('ender_dragon').length, 1); assert.deepEqual(a.of('ender_dragon')[0].mem.den, [100, 4, -37]); a.run(100); assert.equal(a.f().gems, 10);
  const e = a.of('ender_dragon')[0]; e.hp = 0; a.run(210); assert.equal(a.of('ender_dragon').length, 0); const y = rec.portal[1];
  assert.equal(a.at(1, y, 0), 'minecraft:end_portal'); assert.equal(a.at(0, y + 4, 0), 'minecraft:dragon_egg'); const g = gateOrder(seed).pop()!, ga = [0, 0, 0]; gate(g, (p, q, r, s) => { if (s === 'minecraft:end_gateway') ga.splice(0, 3, p, q, r); }); assert.equal(a.at(ga[0], ga[1], ga[2]), 'minecraft:end_gateway');
  // яйцо тронули — прыгнуло
  const eggs = () => [...a.core.world.entries()].filter(([, s]) => s.startsWith('minecraft:dragon_egg'));
  a.core.handle({ t: 'leap', k: `100,${4 + y + 4},-37` } as any); a.core.stop(); assert.equal(a.at(0, y + 4, 0), undefined); assert.equal(eggs().length, 1);
  // чужой блок у верха столба
  const p = pillars(seed)[0], mine = `${100 + p.x + 8},${4 + p.top},${-37 + p.z}`; a.core.handle({ t: 'edit', cells: [[mine, 'minecraft:oak_planks']] }); a.core.stop();
  call(a); assert.equal(a.f().st.stage, STAGE.start); assert.equal(a.at(1, y, 0), undefined, 'портал закрылся'); a.run(200); assert.equal(a.f().st.stage, STAGE.pillars);
  // сохранить посреди возрождения и продолжить
  a.sent.length = 0; a.core.handle({ t: 'liveDump' } as any); const live = JSON.parse(JSON.stringify(a.sent.find(m => m.t === 'live').live)), b = arena(JSON.parse(JSON.stringify(a.core.world.dump())), live); assert.equal(b.f().st.stage, STAGE.pillars);
  const worst = b.run(440); console.log('самый долгий тик', Math.round(worst)); assert.ok(worst < 400, 'тик ' + worst); assert.equal(b.of('ender_dragon').length, 1); assert.equal(b.f().st.killed, false); assert.equal(b.f().st.stage, undefined); assert.equal(b.of('end_crystal').length, 10, 'старые кристаллы взорвались, встали новые'); assert.equal(b.core.world.get(mine), 'minecraft:oak_planks');
  a.core.handle({ t: 'undo' }); a.core.handle({ t: 'undo' }); a.core.stop(); assert.equal(a.of('ender_dragon').length + a.of('end_crystal').length, 0); const left = [...a.core.world.entries()].filter(([, s]) => s !== 'minecraft:dragon_egg'); assert.deepEqual(left, [['100,3,-37', 'minecraft:stone']]);
});

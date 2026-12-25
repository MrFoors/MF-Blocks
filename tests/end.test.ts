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
  const g = island(seed, put), closed: [number, number, number, string][] = []; let r = g.next(); while (!r.done) r = g.next();
  assert.equal(r.value, rec.portal[1], 'высота портала');
  assert.deepEqual(wrong(rec.closed, true), [], 'портал закрыт'); void closed;
  podium(r.value, true, put); assert.deepEqual(wrong(rec.open, true), [], 'портал открыт');
  const rest = Object.fromEntries(Object.entries(rec.island).filter(([c]) => !(c in rec.closed))) as any; const bad = wrong(rest).filter(k => !/^(лишний )?(-1|0),(-1|0),/.test(k)); assert.deepEqual(bad, [], 'остров');
  assert.deepEqual(pillars(seed).map(p => [p.x, p.z, p.r, p.top, +p.cage]), rec.spikes);
  const key = (l: number[][]) => l.map(String).sort(); assert.deepEqual(key(gems(seed)), key(rec.gems));
  assert.deepEqual(gateOrder(seed), rec.gateways);
  gate(gateOrder(seed).pop()!, put); assert.deepEqual(wrong(Object.fromEntries(Object.entries(rec.gate).filter(([, l]) => (l as any[]).length)) as any, true), [], 'врата');
});

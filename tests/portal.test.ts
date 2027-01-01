// Портал Незера вне сцены: рамки, которые не зажигаются, и портал, поставленный сам по себе (core/world/portal.ts)
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { cells, out, shapeAt, unlit, within, type Gate } from '../src/core/world/portal.ts';
import { Core } from '../src/server/core.ts'; import { makeEnv } from '../src/server/env.ts'; import { World } from '../src/core/world/world.ts';
const O = 'minecraft:obsidian';
const rect = (w: number, h: number, hole?: string) => { const m = new Map<string, string>(); for (let x = -1; x <= w; x++) for (let y = -1; y <= h; y++) if (x < 0 || y < 0 || x === w || y === h) m.set(`${x},${y},0`, O); if (hole) m.delete(hole); return (x: number, y: number, z: number) => m.get(`${x},${y},${z}`); };
test('рамка: от 2×3 до 21×21', () => {
  for (const [w, h, ok] of [[2, 3, 1], [1, 3, 0], [2, 2, 0], [21, 21, 1], [22, 3, 0], [3, 22, 0]]) { const s = unlit(rect(w, h), [0, 0, 0]); assert.equal(!!s, !!ok, `${w}×${h}`); if (s) assert.equal(cells(s).length, w * h); }
  assert.ok(unlit(rect(21, 21), [20, 20, 0])); assert.equal(shapeAt(rect(4, 5, '4,2,0'), [1, 1, 0], 'x'), null);
});
test('портал без рамки стоит, пока рядом ничего не сменилось', () => {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }), w = new World(); w.set('0,5,0', O); c.handle({ t: 'load', world: w.dump() } as any);
  const put = (k: string, s: string) => { c.handle({ t: 'edit', cells: [[k, s]] } as any); c.tick(2); };
  put('5,5,0', 'minecraft:nether_portal[axis=x]'); assert.ok(c.world.at(5, 5, 0)); put('6,5,0', O); assert.ok(!c.world.at(5, 5, 0)); c.stop();
});
test('выход из портала: место внутри сохраняется, при другой оси — поворот; в Незере портал не выше 127, лава течёт дальше', () => {
  const A: Gate = { at: [10, 70, 5], axis: 'x', width: 4, height: 5 }, B: Gate = { at: [1, 60, 2], axis: 'z', width: 2, height: 3 }, r = within(A, [11.3, 70, 5.5], .6, 1.8);
  assert.deepEqual(out(A, 'x', r, .6, 1.8).at.map(v => +v.toFixed(6)), [11.3, 70, 5.5]); const o = out(B, 'x', r, .6, 1.8); assert.equal(o.turn, 90); assert.ok(o.at[2] >= 2.3 && o.at[2] <= 3.7 && o.at[0] === 1.5);
  const got: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => got.push(m)), w = new World(); for (let x = -20; x <= 20; x++) for (let z = -20; z <= 20; z++) { w.set(`${x},126,${z}`, 'minecraft:bedrock'); w.set(`${x},30,${z}`, 'minecraft:netherrack'); }
  const d = w.dump(); d.h = [0, 255]; c.handle({ t: 'load', world: d, dim: 'the_nether' } as any); c.handle({ t: 'arrive', at: [0, 200, 0], axis: 'z' }); const g = got.find(m => m.t === 'arrived').gate as Gate; assert.equal(g.at[1], 31); assert.ok(c.world.at(...g.at)?.includes('nether_portal[axis=z]'));
  c.handle({ t: 'arrive', at: [0, 40, 0], axis: 'x', gate: [g.at[0], g.at[1] + 1, g.at[2]] }); assert.deepEqual(got.filter(m => m.t === 'arrived')[1].gate, g);
  c.handle({ t: 'edit', cells: [['-15,31,-15', 'minecraft:lava[level=0]']] } as any); c.tick(90); assert.ok(c.world.at(-9, 31, -15)?.startsWith('minecraft:lava'), 'лава дошла за 6 клеток');
  c.handle({ t: 'edit', cells: [['15,31,15', 'minecraft:wet_sponge']] } as any); c.tick(2); assert.equal(c.world.at(15, 31, 15), 'minecraft:sponge'); c.stop();
});

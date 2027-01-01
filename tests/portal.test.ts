// Портал Незера вне сцены: рамки, которые не зажигаются, и портал, поставленный сам по себе (core/world/portal.ts)
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { cells, shapeAt, unlit } from '../src/core/world/portal.ts';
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

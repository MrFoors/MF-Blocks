// Мир целиком: собирается по числу, края и высота на месте, жидкости есть чему течь
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { singleWorld } from '../src/core/worldgen/single.ts';
import { gameFile } from './worldgenData.ts';

test('одиночный мир 128×128: одно число — один мир, без дыр по краям чанков', async t => {
  let a, b; try { a = await singleWorld(20261225n, 128, gameFile); b = await singleWorld(20261225n, 128, gameFile); } catch (e) { if (!/fetch/.test(String(e))) throw e; return t.skip('нет сети'); }
  assert.deepEqual(a, b); const w = new World(); w.load(a.dump); assert.deepEqual([w.min, w.max], [-64, 319]); let ores = 0;
  for (let x = -64; x < 64; x++) for (let z = -64; z < 64; z++) { assert.equal(w.at(x, -64, z), 'minecraft:bedrock'); assert.ok(w.top(x, z) > -20); for (let y = -60; y < 60; y += 7) if (/_ore\b/.test(w.at(x, y, z) ?? '')) ores++; }
  assert.equal(w.at(64, -64, 0), undefined); assert.ok(ores > 50); assert.ok(a.flow.length > 0); for (const [k] of a.data) assert.ok(w.get(k), k);
});

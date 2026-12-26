// Кафедра и яйцо дракона: чего нет в сценах (tests/scenes/lectern-turn.json — листание тик в тик)
import test from 'node:test';
import assert from 'node:assert/strict';
import { leap } from '../src/core/world/block/dragonEgg.ts';

test('яйцо дракона прыгает и ниже нуля, под собой всегда пол', () => { let deep = 0;
  for (let i = 0; i < 300; i++) { const p = leap((_x, y) => y < -30 ? 'minecraft:stone' : undefined, 0, -30, 0, n => Math.floor(Math.random() * n), -64)!; assert.equal(p[1], -30); deep++; } assert.equal(deep, 300);
  assert.equal(leap(() => 'minecraft:stone', 0, 5, 0, n => Math.floor(Math.random() * n)), null); });

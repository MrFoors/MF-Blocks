// Таблицы добычи (Э7): расчёт без записи игры — своим случайным (как в редакторе). Сверка с игрой тик в тик — сцены loot-* (scenes.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockDrops } from '../src/core/world/loot.ts';

const drops = (name: string, props: Record<string, string> = {}, f = 0, explosion?: number) =>
  blockDrops({ name, props, explosion, rnd: { int: () => 0, float: () => f }, at: () => undefined }).map(i => i.id.replace('minecraft:', '') + ':' + i.count).join(' ');

test('добыча блоков без инструмента', () => {
  assert.equal(drops('stone'), 'cobblestone:1');            // без шёлкового касания — булыжник
  assert.equal(drops('glass'), '');                          // стекло — ничего
  assert.equal(drops('short_grass', {}, 0), 'wheat_seeds:1'); // 1/8 — семена
  assert.equal(drops('short_grass', {}, .5), '');
  assert.equal(drops('wheat', { age: '7' }, 0), 'wheat:1 wheat_seeds:4'); // спелая: пшеница и семена 1 + 3 удачных броска
  assert.equal(drops('wheat', { age: '0' }), 'wheat_seeds:1');
  assert.equal(drops('dirt', {}, .5, 4), '');                 // взрыв силы 4: 0.5 > 1/4 — не пережил
});

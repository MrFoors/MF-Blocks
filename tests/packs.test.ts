import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conflicts, fits, merge, plainText, shifted, toggled } from '../src/core/assets/packs.ts';

const f = (...ps: string[]) => new Map(ps.map(p => [p, async () => new Blob([p])]));
test('паки: верхний главный, ручной выбор, конфликты', () => {
  const A = { id: 'A', files: f('textures/block/glass.png', 'textures/block/dirt.png', 'models/block/x.json') };
  const B = { id: 'B', files: f('textures/block/dirt.png', 'textures/block/stone.png') };
  const m = merge([A, B]);
  assert.equal(m.get('textures/block/dirt.png')![1], 'A'); // A выше в списке
  assert.equal(m.get('textures/block/stone.png')![1], 'B'); // меняет только B — берём из B
  assert.equal(m.get('textures/block/glass.png')![1], 'A');
  assert.equal(merge([A, B], { 'textures/block/dirt.png': 'B' }).get('textures/block/dirt.png')![1], 'B'); // выбрал вручную
  assert.equal(merge([A], { 'textures/block/dirt.png': 'B' }).get('textures/block/dirt.png')![1], 'A'); // пак выключен — выбор не действует
  assert.deepEqual(conflicts([A, B]), [['textures/block/dirt.png', ['A', 'B']]]);
});
test('меню паков: выбрать, подвинуть, подходит ли игре, описание', () => {
  const p = (id: string, on: boolean) => ({ id, name: id, on }), ids = (l: any[], on: boolean) => l.filter(q => q.on === on).map(q => q.id).join(''); let l = [p('a', true), p('x', false), p('b', true), p('y', false)];
  l = toggled(l, 'y'); assert.equal(ids(l, true), 'yab'); assert.equal(ids(l, false), 'x'); l = shifted(l, 'y', 1); assert.equal(ids(l, true), 'ayb'); l = shifted(l, 'b', -1); assert.equal(ids(l, true), 'aby'); assert.equal(shifted(l, 'a', -1), l); assert.equal(shifted(l, 'y', 1), l); l = toggled(l, 'a'); assert.equal(ids(l, false), 'ax');
  assert.deepEqual([{ pack_format: 15 }, { pack_format: 97 }, { pack_format: 120 }, {}, undefined, { pack_format: 15, supported_formats: [15, 99] }, { pack_format: 15, supported_formats: { min_inclusive: 15, max_inclusive: 34 } }, { min_format: [90, 1], max_format: 97 }, { min_format: 98, max_format: [99, 0] }].map(q => fits(q, 97)), ['old', 'ok', 'new', 'unknown', 'unknown', 'ok', 'old', 'ok', 'new']);
  assert.equal(plainText('§6Пак §lлистьев'), 'Пак листьев'); assert.equal(plainText([{ text: 'a', extra: ['b', { text: '§cc' }] }, 'd']), 'abcd'); assert.equal(plainText(undefined), '');
});

// Книга с пером: запись, подпись, чтение (core/world/pages.ts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARS, pagesOf, sign, textOf, titleOf, write } from '../src/core/world/pages.ts';

test('пишет, хвост пустых страниц не хранит, подписывает; чужая книга с видом текста читается', () => {
  const b = { id: 'minecraft:writable_book', count: 1 }, w = write(b, ['раз', '', 'я'.repeat(2000), '', '']); assert.deepEqual(pagesOf(w).map(textOf).map(s => s.length), [3, 0, CHARS]);
  assert.deepEqual(write(w, ['', '']), b, 'всё стёр — как новая'); const s = sign(w, ['раз', 'два', ''], '  Моя книга  ', 'Player') as any;
  assert.equal(s.id, 'minecraft:written_book'); assert.equal(titleOf(s), 'Моя книга'); assert.deepEqual(pagesOf(s), ['раз', 'два']); assert.equal(s.components['minecraft:writable_book_content'], undefined);
  assert.deepEqual(pagesOf({ id: 'x', count: 1, components: { 'minecraft:written_book_content': { pages: [{ text: 'a', extra: ['b'] }, 'c'] } } }).map(textOf), ['ab', 'c']);
});

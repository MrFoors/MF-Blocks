// Таблички: текст из файлов разных версий и обратно, правка, окно
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { faceOf, linesOf, press, readSign, runs, signNBT, write } from '../src/core/world/sign.ts';
import { tag } from '../src/core/world/entities.ts';
import { beOf, readNBT, writeNBT } from '../src/formats/nbt.ts';

const S = 'minecraft:oak_sign[rotation=0,waterlogged=false]';
test('старые файлы: Text1…4 — JSON (1.8–1.19), строки JSON (1.20–1.21.4), компоненты (1.21.5+)', () => {
  assert.deepEqual(readSign({ Text1: '{"text":"Раз"}', Text2: '"Два"', Text3: '{"text":""}', Text4: '""', Color: 'red', GlowingText: 1 }), { front_text: { messages: [{ text: 'Раз' }, 'Два', { text: '' }, ''], color: 'red', has_glowing_text: true } });
  assert.deepEqual(readSign({ front_text: { messages: ['"Привет"', '{"text":"мир","bold":true}', '""', '""'], color: 'black', has_glowing_text: 0 }, back_text: { messages: ['""', '""', '""', '""'], color: 'black', has_glowing_text: 0 }, is_waxed: 1 }), { front_text: { messages: ['Привет', { text: 'мир', bold: true }, '', ''] }, is_waxed: true });
  assert.deepEqual(readSign({ front_text: { messages: [{ '': 'Привет' }, { text: 'мир', color: 'gold' }, { '': '' }, { '': '' }], color: 'black', has_glowing_text: 0 } }), { front_text: { messages: ['Привет', { text: 'мир', color: 'gold' }, '', ''] } });
  assert.deepEqual(readSign({ front_text: { messages: ['12', 'true', '', ''], color: 'black' } }), { front_text: { messages: ['12', 'true', '', ''] } }); assert.equal(readSign({ front_text: { messages: ['', '', '', ''], color: 'black' } }), null);
});
test('в файл и обратно — то же самое', () => {
  for (const d of [{ front_text: { messages: ['ёжик', '', 'x', ''], color: 'lime', has_glowing_text: true } }, { front_text: { messages: ['a', { text: 'b', bold: true, extra: [{ text: 'c', color: '#ff0000' }] }, '', ''] }, back_text: { messages: ['', '', '', 'z'] }, is_waxed: true }] as any[])
    assert.deepEqual(beOf(readNBT(new Uint8Array(writeNBT('', signNBT(d, tag)!) as any).buffer as any)), d);
});
test('правка: цвет строки остаётся, вложенные куски — одной строкой; воск не даёт', () => {
  const d = { front_text: { messages: [{ text: 'a', color: 'gold', extra: ['б'] }, '', '', ''] } }; assert.deepEqual(linesOf(d.front_text), ['aб', '', '', '']);
  assert.deepEqual(write(d, 'front_text', ['aбв', '§cку', '', '']), { front_text: { messages: [{ text: 'aбв', color: 'gold' }, 'ку', '', ''] } }); assert.equal(write(d, 'front_text', ['', '', '', '']) !== null, true);
  assert.deepEqual(write({ is_waxed: true }, 'front_text', ['a', '', '', '']), { is_waxed: true }); assert.deepEqual(runs({ text: 'a', bold: true, extra: ['b', { text: 'c', bold: false }] }), [{ text: 'a', bold: true }, { text: 'b', bold: true }, { text: 'c', bold: false }]);
});
test('перевод и команду рукой не правят', () => {
  assert.equal(press(S, { front_text: { messages: [{ translate: 'gui.done' }, '', '', ''] } }, 'air', 'front_text'), null); assert.deepEqual(press(S, { front_text: { messages: [{ text: 'жми', click_event: { action: 'run_command' } }, '', '', ''] } }, 'air', 'front_text'), { spend: 0 });
  assert.equal(faceOf(S, 0, 0, .5, 3), 'front_text'); assert.equal(faceOf(S, 0, 0, .5, -3), 'back_text');
});

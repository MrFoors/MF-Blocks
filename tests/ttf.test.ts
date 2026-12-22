// Шрифт из картинок игры: ширина букв, прямоугольники, целостность файла TrueType
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTtf, sheetGlyphs, type Glyph } from '../src/core/assets/ttf.ts';
// две буквы 4×4: «А» — столбик в 2 пикселя шириной с дыркой, «Б» — пустая
const rows = ['.##.....', '.##.....', '.#......', '.##.....'], im = { w: 8, h: 4, data: Uint8Array.from(rows.flatMap(r => [...r].flatMap(c => [255, 255, 255, c === '#' ? 255 : 0]))) } as any;
const have = new Map<number, Glyph>(); sheetGlyphs(im, { chars: ['АБ'], height: 4, ascent: 3 }, have);
test('буква: ширина до последнего столбца + 1, одинаковые ряды слиты', () => { const a = have.get('А'.charCodeAt(0))!; assert.equal(a.adv, 4); assert.deepEqual(a.rects, [[1, 1, 2, 2], [1, 0, 1, 1], [1, -1, 2, 1]]); assert.equal(have.get('Б'.charCodeAt(0))!.adv, 1); });
test('файл: таблицы на местах, сумма сходится', () => { const b = new DataView(buildTtf([...have.values()], 'T')), n = b.getUint16(4); assert.equal(n, 10); let s = 0; for (let i = 0; i < b.byteLength; i += 4) s = (s + b.getUint32(i)) >>> 0; assert.equal(s, 0xb1b0afba);
  for (let i = 0; i < n; i++) { const o = b.getUint32(12 + i * 16 + 8), l = b.getUint32(12 + i * 16 + 12); assert.ok(o % 4 === 0 && o + l <= b.byteLength); } });

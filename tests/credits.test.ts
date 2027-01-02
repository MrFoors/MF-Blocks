// Титры (client/creditsText.ts): § и перенос, порядок строк. Тексты здесь свои
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bits, script, wrap } from '../src/client/creditsText.ts';
const wide = (s: string) => s.length * 6, text = (l: { s: string }[]) => l.map(b => b.s).join('');
test('цвета и бегущие знаки', () => {
  assert.deepEqual(bits('a§2b§kc§6d'), [{ s: 'a', c: '#ffffff', k: false }, { s: 'b', c: '#00aa00', k: false }, { s: 'c', c: '#00aa00', k: true }, { s: 'd', c: '#ffaa00', k: false }]);
});
test('перенос по словам: пробел пропадает, цвет остаётся', () => {
  const l = wrap(bits('§2один два §3три четыре'), 54, wide); assert.deepEqual(l.map(text), ['один два', 'три', 'четыре']); assert.equal(l[2][0].c, '#00aaaa'); assert.deepEqual(wrap([], 54, wide), [[]]);
});
test('стихи, имена, послесловие', () => {
  const l = script('§3Привет, PLAYERNAME\n\n§f§k§a§bконец\n', [{ section: 'Раздел', disciplines: [{ discipline: '', titles: [{ title: 'Роль', names: ['Имя'] }] }] }], 'Всё\n', 'Игрок', wide), s = l.map(q => text(q.bits));
  assert.deepEqual(s.slice(0, 4), ['Привет, Игрок', '', '', '']); assert.match(s[4], /^X{3,6}конец$/); assert.equal(l[4].bits[0].k, true);
  const i = s.indexOf('Раздел'); assert.equal(i, 15); assert.ok(l[i].mid); assert.deepEqual(s.slice(i + 1, i + 6), ['============', '', '', 'Роль', '           Имя']); assert.equal(s.at(-10), 'Всё'); assert.equal(l.length, i + 18);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSeed } from '../src/core/worldgen/seed.ts';

test('сид из строки — как в игре', () => {
  for (const [text, want] of [['', null], ['  ', null], ['5345332239976162135', '5345332239976162135'], [' -42 ', '-42'], ['+7', '7'], ['007', '7'],
    ['-9223372036854775808', '-9223372036854775808'], ['hello', '99162322'], ['Привет', String([...'Привет'].reduce((h, c) => Number(BigInt.asIntN(32, BigInt(h) * 31n + BigInt(c.charCodeAt(0)))), 0))], ['polygenelubricants', '-2147483648'],
    ['9223372036854775808', String([...'9223372036854775808'].reduce((h, c) => Number(BigInt.asIntN(32, BigInt(h) * 31n + BigInt(c.charCodeAt(0)))), 0))]] as const) assert.equal(parseSeed(text), want, text);
});

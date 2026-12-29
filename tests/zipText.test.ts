import assert from 'node:assert/strict'; import test from 'node:test';
import { textOf, zipped } from '../src/client/zipText.ts';
test('сжатая запись читается так же, прежняя несжатая — тоже', async () => {
  const s = JSON.stringify({ имя: 'земля', l: Array.from({ length: 50000 }, (_, i) => i % 7) }), r = await zipped(s), n = (await r.clone().arrayBuffer()).byteLength; assert.ok(n * 4 < s.length, 'сжато ' + n);
  assert.equal(await textOf(r), s); assert.equal(await textOf(new Response(s)), s);
});

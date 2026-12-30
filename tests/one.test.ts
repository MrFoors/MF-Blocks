// Мелкие файлы игры одним куском (core/assets/one.ts): каждый файл возвращается тем же, части дописываются и после перезапуска находятся
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Parts } from '../src/core/assets/one.ts';
for (const disk2 of [false, true]) test('one: файлы возвращаются байт в байт' + (disk2 ? ', с диска' : ''), async () => {
  const disk = new Map<number, ArrayBuffer>(), open = () => new Parts(async n => { const b = disk.get(n); return b ? disk2 ? new Blob([b]) : b : null; }, async (n, b) => { disk.set(n, b.slice().buffer); }), file = (i: number) => new Uint8Array(i % 7 * 100).fill(i).buffer;
  const a = open(); await Promise.all([a.add([['а/0', file(0)], ['б/1', file(1)]]), a.add([['в/2', file(2)]])]); const b = open(); await b.add([['г/3', file(3)]]); assert.equal(disk.size, 3);
  for (const p of [a, open()]) for (const [i, n] of ['а/0', 'б/1', 'в/2', 'г/3'].entries()) assert.deepEqual(new Uint8Array(await new Response(await p.find(n)).arrayBuffer()), new Uint8Array(file(i)), n); assert.equal(await a.find('нет'), undefined);
});

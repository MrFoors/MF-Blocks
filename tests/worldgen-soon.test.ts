// Постройки ищутся заранее (Endless.soon): кусок потом ничего не ждёт, а мир — тот же
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Endless } from '../src/core/worldgen/endless.ts';
import { first2 } from '../src/client/ahead.ts';
import { gameFile } from './worldgenData.ts';

test('предупреждённый кусок построек не ищет и выходит таким же', async t => {
  const make = () => Endless.load(20261225n, gameFile); let a: any, b: any; try { a = await make(); b = await make(); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  let n = 0; const { start } = b.places; b.places.start = function (...q: unknown[]) { n++; return start.apply(this, q); };
  void b.soon([[5, 5]]); await b.soon([[20, 3]]); while (b.busy) await new Promise(ok => setTimeout(ok, 5)); assert.ok(n > 0, 'рядом есть постройки'); n = 0; // первый список сменился вторым
  const got = await b.tile(20, 3); assert.equal(n, 0, 'искал заново'); assert.deepEqual(got, await a.tile(20, 3));
});
test('скорее всего нужны два самых дешёвых куска', () => { assert.deepEqual(first2([[7, 30], [8, 10], [9, 20]]), [8, 9]); assert.deepEqual(first2([]), []); });

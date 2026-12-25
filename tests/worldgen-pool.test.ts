// Генерация в нескольких потоках: мир от их числа не зависит; упавший поток остальных не останавливает
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { Endless } from '../src/core/worldgen/endless.ts';
import { Pool, threads } from '../src/core/worldgen/pool.ts';
import { gameFile } from './worldgenData.ts';

const SEED = 20261225n, spots = [[0, 0], [1, 0], [-1, -1], [27, 68]]; // последний — аванпост: подогнанная земля тоже приходит из потоков
test('один поток и четыре — один и тот же мир', async t => {
  let one: Endless; try { one = await Endless.load(SEED, gameFile); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const want = []; for (const [x, z] of spots) want.push(await one.tile(x, z));
  const ws = Array.from({ length: 4 }, () => new Worker(new URL('./landThread.ts', import.meta.url), { workerData: SEED })), pool = new Pool(SEED, ws.map(w => m => w.postMessage(m))); ws.forEach((w, i) => { w.on('message', r => pool.got(i, r)); w.on('error', e => pool.lost(i, String(e))); });
  try { const many = await Endless.load(SEED, gameFile, undefined, pool); assert.deepEqual(await many.spawn(), await one.spawn());
    const got = Promise.all(spots.map(([x, z]) => many.tile(x, z))); setTimeout(() => { pool.lost(2, 'упал'); }, 1500); (await got).forEach((g, i) => assert.deepEqual(g, want[i], spots[i].join())); } finally { for (const w of ws) await w.terminate(); }
});
test('все потоки упали — ошибка, а не вечное ожидание', async () => {
  const pool = new Pool(SEED, [() => { }, () => { }]), p = Promise.all([1, 2, 3, 4, 5, 6].map(x => pool.chunk(x, 0))); pool.lost(0, 'упал'); pool.lost(1, 'упал'); await assert.rejects(p, /упал/); await assert.rejects(pool.chunk(9, 9), /упал/);
});
test('сколько потоков: половина ядер, от 1 до 4', () => assert.deepEqual([undefined, 1, 2, 4, 6, 8, 16].map(n => threads(n)), [1, 1, 1, 2, 3, 4, 4]));

// Поток толщи для теста: то же, что client/landWorker.ts, но в node
import { parentPort, workerData } from 'node:worker_threads';
import { serve } from '../src/core/worldgen/pool.ts';
import { gameFile } from './worldgenData.ts';
const work = serve(workerData, gameFile, 2); parentPort!.on('message', async m => { const [r, move] = await work(m); parentPort!.postMessage(r, move); });

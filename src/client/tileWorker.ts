// Создание кусков бесконечного мира в своём потоке: украшает сам, толщу раздаёт потокам landWorker (один поток — считает и её)
import { setBlocks } from '../core/world/blocks.ts';
import { Endless } from '../core/worldgen/endless.ts';
import { Pool } from '../core/worldgen/pool.ts';
import { serveMesh } from '../render/meshPort.ts';
import { giveFile, workerFiles } from './workerFiles.ts';

let world: Promise<Endless>; const files = workerFiles(m => postMessage(m));
function pool(seed: string, gen: number, n: number, blocks: any, mesh?: MessagePort[]) {
  const ws = Array.from({ length: n }, () => new Worker(new URL('./landWorker.ts', import.meta.url), { type: 'module' })), p = new Pool(BigInt(seed), ws.map(w => m => w.postMessage(m)));
  ws.forEach((w, i) => { w.onmessage = ({ data: m }) => { if (!giveFile(w, m, files.get)) p.got(i, m); }; w.onerror = e => p.lost(i, e.message || 'worker'); w.postMessage({ seed, gen, blocks, mesh: mesh?.[i] }, mesh ? [mesh[i]] : []); }); return p;
}
onmessage = async ({ data: m }: MessageEvent) => {
  if (files.took(m)) return;
  if (m.seed) { setBlocks(m.blocks, [], 0); const n = typeof Worker === 'undefined' ? 1 : m.threads; world = Endless.load(BigInt(m.seed), files.get, m.gen, n > 1 ? pool(m.seed, m.gen, n, m.blocks, m.mesh) : undefined); if (n < 2) m.mesh?.forEach(serveMesh); world.catch(() => { }); return; }
  try { const w = await world; if (m.spawn) return postMessage({ spawn: await w.spawn() }); const t0 = performance.now(), t = await w.tile(m.x, m.z), move = (t.data[2] as unknown as [number, Uint16Array][]).map(l => l[1].buffer); (postMessage as (m: unknown, t: Transferable[]) => void)({ k: m.k, t, ms: performance.now() - t0 }, move); }
  catch (e) { postMessage({ k: m.k, error: String((e as Error)?.message ?? e) }); }
};

// Создание кусков бесконечного мира в своём потоке: украшает сам, толщу раздаёт потокам landWorker (один поток — считает и её)
import { setBlocks } from '../core/world/blocks.ts';
import { Endless, type Tile } from '../core/worldgen/endless.ts';
import { DECOR, drain, spend } from '../core/tally.ts';
import type { WorldOpts } from '../core/world/opts.ts';
import type { Dim } from '../core/worldgen/dims.ts';
import { Pool } from '../core/worldgen/pool.ts';
import { serveMesh } from '../render/meshPort.ts';
import { pack, unpack } from './tileText.ts';
import { giveFile, workerFiles } from './workerFiles.ts';

/** земля одним потоком: просьбы — по одной, остальные ждут (когда — решает tiles.ts, lanes) */
const one = { on: false, out: 0, held: [] as (() => void)[], next() { while (this.held.length && !(this.on && this.out)) this.held.shift()!(); } };
/** карта загрузки (loading.ts): какой чанк попросили и у какого готова толща — пока мир открывается */ let telling = true; const spots = new Map<number, [number, number]>();
import { rift } from '../core/worldgen/rift.ts';
let world: Promise<Endless>; const files = workerFiles(m => postMessage(m));
function pool(seed: string, gen: number, n: number, blocks: any, mesh?: MessagePort[], opts?: WorldOpts, dim?: Dim) {
  const ws = Array.from({ length: n }, () => new Worker(new URL('./landWorker.ts', import.meta.url), { type: 'module' })), p = new Pool(BigInt(seed), ws.map(w => m => { if (telling && m.x !== undefined) { spots.set(m.id, [m.x, m.z!]); postMessage({ at: [m.x, m.z, 2] }); } if (one.on && one.out) one.held.push(() => { one.out++; w.postMessage(m); }); else { one.out++; w.postMessage(m); } }), dim);
  ws.forEach((w, i) => { w.onmessage = ({ data: m }) => { if (giveFile(w, m, files.get)) return; one.out--; one.next(); const c = spots.get(m.id); if (c) { spots.delete(m.id); postMessage({ at: [...c, 3] }); } p.got(i, m); }; w.onerror = e => { one.on = false; one.next(); p.lost(i, e.message || 'worker'); }; w.postMessage({ seed, gen, blocks, mesh: mesh?.[i], opts, dim }, mesh ? [mesh[i]] : []); }); const { chunk } = p; p.chunk = (x, z, beard) => { if (telling) postMessage({ at: [x, z, 1] }); return chunk(x, z, beard); }; return p;
}
/** слои — без копирования */ const send = (m: unknown, t: Tile) => (postMessage as (m: unknown, t: Transferable[]) => void)(m, (t.data[2] as unknown as [number, Uint16Array][]).map(l => l[1].buffer));
onmessage = async ({ data: m }: MessageEvent) => {
  if (files.took(m)) return; if ('map' in m) { telling = m.map; spots.clear(); return; } if ('slow' in m) { one.on = m.slow; one.next(); return; }
  if (m.seed) { setBlocks(m.blocks, [], 0); const n = typeof Worker === 'undefined' ? 1 : m.threads; world = Endless.load(BigInt(m.seed), files.get, m.gen, n > 1 ? pool(m.seed, m.gen, n, m.blocks, m.mesh, m.opts, m.dim) : undefined, m.opts, m.dim); if (n < 2) m.mesh?.forEach(serveMesh); world.catch(() => { }); return; }
  if (m.soon) { void world.then(w => w.soon(m.soon), () => { }); return; }
  if (m.rift) { try { const w = await world; postMessage({ find: await rift(m.rift, (x, z) => w.tile(x, z)) }); } catch (e) { postMessage({ find: null, error: String((e as Error)?.message ?? e) }); } return; }
  if (m.inside) { try { postMessage({ find: await (await world).inside(m.inside.kinds, m.inside.at) }); } catch (e) { postMessage({ find: null, error: String((e as Error)?.message ?? e) }); } return; }
  if (m.find) { try { postMessage({ find: await (await world).locate(m.find) }); } catch (e) { postMessage({ find: null, error: String((e as Error)?.message ?? e) }); } return; }
  if (m.s) { try { const t = unpack(m.s); send({ k: m.k, t }, t); } catch (e) { postMessage({ k: m.k, error: String((e as Error)?.message ?? e) }); } return; }
  try { const w = await world; if (m.spawn) return postMessage({ spawn: await w.spawn() }); const t0 = performance.now(), t = await w.tile(m.x, m.z), ms = performance.now() - t0, t1 = performance.now(), s = pack(t); spend(DECOR + 'упаковка', performance.now() - t1); send({ k: m.k, t, s, ms, cost: drain() }, t); }
  catch (e) { postMessage({ k: m.k, error: String((e as Error)?.message ?? e) }); }
};

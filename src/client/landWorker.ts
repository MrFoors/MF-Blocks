// Один из потоков толщи (core/worldgen/pool.ts)
import { setBlocks } from '../core/world/blocks.ts';
import { serve } from '../core/worldgen/pool.ts';
import { serveMesh } from '../render/meshPort.ts';
import { workerFiles } from './workerFiles.ts';

const files = workerFiles(m => postMessage(m)); let work: ReturnType<typeof serve>;
onmessage = async ({ data: m }: MessageEvent) => { if (files.took(m)) return; if (m.seed) { if (m.mesh) serveMesh(m.mesh); /* и сборка кусков — здесь же */ setBlocks(m.blocks, [], 0); work = serve(BigInt(m.seed), files.get, m.gen, m.dim, m.opts); return; } const [r, move] = await work(m); (postMessage as (m: unknown, t: Transferable[]) => void)(r, move); };

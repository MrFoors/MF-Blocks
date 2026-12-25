// Один из потоков толщи (core/worldgen/pool.ts)
import { serve } from '../core/worldgen/pool.ts';
import { workerFiles } from './workerFiles.ts';

const files = workerFiles(m => postMessage(m)); let work: ReturnType<typeof serve>;
onmessage = async ({ data: m }: MessageEvent) => { if (files.took(m)) return; if (m.seed) { work = serve(BigInt(m.seed), files.get, m.gen); return; } const [r, move] = await work(m); (postMessage as (m: unknown, t: Transferable[]) => void)(r, move); };

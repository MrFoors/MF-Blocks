// Новый одиночный мир: генерация — в фоновом потоке, здесь — файлы игры для неё и вещи в сундуках
import * as mc from '../core/assets/mc.ts';
import { chest } from '../core/structure/chest.ts';
import { beOf } from '../formats/nbt.ts';
import type { Single } from '../core/worldgen/single.ts';
import type { Dump } from '../core/world/world.ts';

const file = (path: string) => mc.gameData(path, '26.3').then(r => r.json()); // правила — всегда от этой версии: формула написана под неё
export async function genWorld(seed: string, size: number, step: (done: number) => void): Promise<{ dump: Dump, bes: Record<string, any>, flow: [string, number][] }> {
  const w = new Worker(new URL('./genWorldWorker.ts', import.meta.url), { type: 'module' });
  try {
    const { dump, data, flow } = await new Promise<Single>((ok, no) => {
      w.onerror = e => no(Error(e.message || 'worker')); w.onmessage = ({ data: m }) => { if (m.file) file(m.file).then(json => w.postMessage({ file: m.file, json }), e => w.postMessage({ file: m.file, error: String(e?.message ?? e) })); else if (m.world) ok(m.world); else if (m.error) no(Error(m.error)); else step(m.done); }; w.postMessage({ seed, size }); });
    const bes: Record<string, any> = {}; for (const [k, d] of data) { const b = d.LootTable ? { Items: chest(await file(`loot_table/${d.LootTable}.json`), BigInt(d.LootTableSeed!)) } : beOf(d); if (b) bes[k] = b; }
    return { dump, bes, flow: flow.map(k => [k, 1]) };
  } finally { w.terminate(); }
}

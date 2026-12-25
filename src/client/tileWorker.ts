// Создание кусков бесконечного мира в своём потоке. Файлы игры просит у страницы: там они уже в хранилище браузера
import { Endless } from '../core/worldgen/endless.ts';

const wait = new Map<string, [(v: unknown) => void, (e: Error) => void]>(), got = new Map<string, Promise<any>>(); let world: Promise<Endless>;
const get = (path: string) => { let p = got.get(path); if (!p) { got.set(path, p = new Promise((ok, no) => { wait.set(path, [ok, no]); postMessage({ file: path }); })); p.catch(() => got.delete(path)); } return p; };
onmessage = async ({ data: m }: MessageEvent) => {
  if (m.file) { const [ok, no] = wait.get(m.file)!; wait.delete(m.file); if (m.error) no(Error(m.error)); else ok(m.json); return; }
  if (m.seed) { world = Endless.load(BigInt(m.seed), get); world.catch(() => { }); return; }
  try { const w = await world; if (m.spawn) return postMessage({ spawn: w.spawn() }); const t0 = performance.now(), t = await w.tile(m.x, m.z), move = (t.data[2] as unknown as [number, Uint16Array][]).map(l => l[1].buffer); (postMessage as (m: unknown, t: Transferable[]) => void)({ k: m.k, t, ms: performance.now() - t0 }, move); }
  catch (e) { postMessage({ k: m.k, error: String((e as Error)?.message ?? e) }); }
};

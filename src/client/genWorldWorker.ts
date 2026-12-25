// Генерация одиночного мира в своём потоке: файлы игры просит у страницы (там они уже в хранилище браузера), отдаёт ход работы и готовый мир
import { singleWorld } from '../core/worldgen/single.ts';

const wait = new Map<string, [(v: unknown) => void, (e: Error) => void]>(), got = new Map<string, Promise<any>>();
const get = (path: string) => { let p = got.get(path); if (!p) got.set(path, p = new Promise((ok, no) => { wait.set(path, [ok, no]); postMessage({ file: path }); })); return p; };
onmessage = async ({ data: m }: MessageEvent) => {
  if (m.file) { const [ok, no] = wait.get(m.file)!; wait.delete(m.file); if (m.error) no(Error(m.error)); else ok(m.json); return; }
  try { postMessage({ world: await singleWorld(BigInt(m.seed), m.size, get, done => postMessage({ done })) }); } catch (e) { postMessage({ error: String((e as Error)?.message ?? e) }); }
};

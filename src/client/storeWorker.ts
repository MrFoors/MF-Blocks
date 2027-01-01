import { openBox } from './box.ts';
import { unpack } from './tileText.ts';
import { textOf, zipped } from './zipText.ts';

// Запись в хранилище браузера своим потоком (ui/projects.ts, dPut): перевести текст в байты и отдать их хранилищу стоило странице до 15 мс на запись, а в пути записей — несколько в секунду
// Чтение созданной земли (tiles.ts) — тоже здесь: достать, распаковать, разобрать. Раньше разбирал поток, что украшает новую землю, и готовый кусок ждал, пока он освободится
const box = openBox().then(b => b ?? Promise.reject(Error('хранилище не открылось'))); box.catch(() => { });
type Put = [id: number, key: string, text: string, zip?: boolean]; type Open = { open: number, key: string };
onmessage = ({ data }: MessageEvent<Put | Open | MessagePort>) => { if (Array.isArray(data)) put(data); else if ('open' in data) take(data); else data.onmessage = e => put(e.data); /* порт — от ядра */ };
async function put([id, key, text, zip]: Put) { let ok = false; try { await (await box).put(key, zip ? await zipped(text) : text); ok = true; } catch (e) { console.warn('запись', e); } postMessage([id, ok]); }
async function take({ open, key }: Open) {
  try { const r = await (await box).match(key); if (!r) return postMessage([open, null]); const t = unpack(await textOf(r)); (postMessage as (m: unknown, t: Transferable[]) => void)([open, t], (t.data[2] as unknown as [number, Uint16Array][]).map(l => l[1].buffer)); }
  catch (e) { console.warn('чтение', e); postMessage([open, null]); }
}

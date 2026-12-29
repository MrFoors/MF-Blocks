// Запись в хранилище браузера своим потоком (ui/projects.ts, dPut): перевести текст в байты и отдать их хранилищу стоило странице до 15 мс на запись, а в пути записей — несколько в секунду
const box = caches.open('mfb-data');
type Put = [id: number, key: string, text: string];
onmessage = ({ data }: MessageEvent<Put | MessagePort>) => { if (Array.isArray(data)) put(data); else data.onmessage = e => put(e.data); /* порт — от ядра */ };
async function put([id, key, text]: Put) { let ok = false; try { await (await box).put(key, new Response(text)); ok = true; } catch (e) { console.warn('запись', e); } postMessage([id, ok]); }

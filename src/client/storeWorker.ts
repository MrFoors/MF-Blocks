// Запись в хранилище браузера своим потоком (ui/projects.ts, dPut): перевести текст в байты и отдать их хранилищу стоило странице до 15 мс на запись, а в пути записей — несколько в секунду
const box = caches.open('mfb-data');
onmessage = async ({ data: [id, key, text] }: MessageEvent<[number, string, string]>) => { let ok = false; try { await (await box).put(key, new Response(text)); ok = true; } catch (e) { console.warn('запись', e); } postMessage([id, ok]); };

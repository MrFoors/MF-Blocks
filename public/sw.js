// Свежая версия сайта при каждом открытии: сначала сеть, без сети — сохранённая копия. Файлы сайта целиком сохраняются сами вскоре после входа (сообщение keep из main.ts):
// раньше оставалось только то, что успели открыть, и без сети не открывался новый мир, а после первого захода — ничего (проверка 2026-12-29)
const APP = 'mfb-app', HOME = new URL('./', self.registration.scope).href, LIST = HOME + 'files.json';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const box = () => caches.open(APP), save = async (key, r) => { if (r.ok) await (await box()).put(key, r); };
/** Саму страницу здесь не запоминаем: это делает keep, когда сохранены все её файлы. Раньше после обновления сайта новая страница ложилась сразу, а её потоки — через полминуты; выключил интернет раньше — игра не открывалась,
 *  хотя прошлая версия лежала целиком (пользователь, 2026-12-29).
 *  сеть, а копия — если сети нет или она молчит wait мс */
async function live(url, key, wait) {
  const old = await (await box()).match(key), net = fetch(url, { cache: 'no-cache' }).then(r => { if (r.ok && key !== HOME) save(key, r.clone()).catch(() => {}); return r; }); if (!old) return net; // ошибку (404) не запоминаем вместо рабочей копии
  net.catch(() => {}); return Promise.race([net.then(r => r.ok || r.status === 404 ? r : old, () => old), new Promise(ok => setTimeout(() => ok(old), wait))]);
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || e.request.method !== 'GET' || u.href === LIST) return;
  if (e.request.mode === 'navigate' && (u.origin + u.pathname).replace(/index\.html$/, '') === HOME) e.respondWith(live(HOME, HOME, 5000)); // мир и редактор — та же страница, адрес разбирает она сама
  else if (/\/assets\/[^/]+-[\w-]{8}\.\w+$/.test(u.pathname)) e.respondWith((async () => { const old = await (await box()).match(u.href); if (old) return old; const r = await fetch(e.request.url); save(u.href, r.clone()).catch(() => {}); return r; })()); // в имени — отпечаток содержимого: такой файл не меняется
  else e.respondWith(live(e.request.url, u.href, 5000));
});
/** сохранить весь сайт. Файлы прошлой версии остаются до следующей: она может быть ещё открыта, и ей нужны свои */
async function keep() {
  const r = await fetch(LIST, { cache: 'no-cache' }); if (!r.ok) return; const now = await r.clone().json(), c = await box(), was = await (await c.match(LIST))?.json(); let bad = 0; const have = new Set((await c.keys()).map(q => q.url)), names = now.list.map(n => HOME + n), same = was?.id === now.id;
  for (const [i, url] of names.entries()) if (!have.has(url) || !same && !/^assets\//.test(now.list[i])) try { const f = await fetch(url, { cache: 'no-cache' }); if (f.ok) await c.put(url, f); else bad++; } catch { bad++; }
  if (bad || same && have.has(HOME)) return;
  // страница — последней и только от этой же версии: сервер мог отдать список новый, а страницу ещё прошлую (или наоборот)
  const page = await fetch(HOME, { cache: 'no-cache' }); if (!page.ok || ((await page.clone().text()).match(/assets\/[^"'\s)]+/g) ?? []).some(n => !now.list.includes(n))) return; await c.put(HOME, page);
  const need = new Set([HOME, LIST, ...names, ...(was?.list ?? []).map(n => HOME + n)]); for (const q of await c.keys()) if (!need.has(q.url)) await c.delete(q); await c.put(LIST, r);
}
let busy; self.addEventListener('message', e => { if (e.data === 'keep') e.waitUntil(busy ??= keep().catch(() => {}).finally(() => { busy = undefined; })); });

// Свежая версия сайта при каждом открытии: сначала сеть (с проверкой на сервере), без сети — сохранённая копия.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  // по адресу, а не по самому запросу: запрос открытия страницы (navigate) нельзя копировать с параметрами
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' })
    .then(r => { if (r.ok) { const c = r.clone(); caches.open('mfb-app').then(x => x.put(e.request.url, c)); } return r; }) // ошибку (404) не запоминаем вместо рабочей копии
    .catch(async () => (await caches.match(e.request.url)) || Response.error()));
});

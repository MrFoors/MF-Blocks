// Свежая версия сайта при каждом открытии: сначала сеть (с проверкой на сервере), без сети — сохранённая копия.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' })
    .then(r => { const c = r.clone(); caches.open('mfb-app').then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});

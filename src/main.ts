import './style.css';

// Без WebGL 2 (LibreWolf и некоторые браузеры выключают его ради приватности) 3D не запустится — вместо вечной загрузки говорим, что делать
const L = (navigator.language || 'en').slice(0, 2), say = (m: Record<string, string>) => { document.documentElement.classList.remove('quiet'); document.getElementById('loadT').textContent = m[L] || m.en; };
const gl = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
if (!gl) say({
  ru: 'В этом браузере выключен WebGL — без него 3D не работает. LibreWolf: about:config → webgl.disabled = false, затем перезапуск. Или откройте в Google Chrome.',
  uk: 'У цьому браузері вимкнено WebGL — без нього 3D не працює. LibreWolf: about:config → webgl.disabled = false, потім перезапуск. Або відкрийте в Google Chrome.',
  en: 'WebGL is turned off in this browser — 3D cannot work without it. LibreWolf: about:config → webgl.disabled = false, then restart. Or open it in Google Chrome.',
});
// без адреса мира и без ?edit — главное меню: оно лёгкое, ядро, земля и видеокарта в нём не работают
else import('./client/state.ts').then(async ({ SOLO }) => { if (SOLO) (await import('./client/loading.ts')).openLoading(); /* экран загрузки — раньше, чем скачано приложение */ await import('./client/keys.ts'); /* свои клавиши — первыми: их обработчик обязан сработать раньше остальных */ return SOLO || new URLSearchParams(location.search).has('edit') ? import('./client/boot.ts') : import('./client/title.ts'); }).catch(e => { console.error(e); say({ ru: 'Не удалось запустить: ', uk: 'Не вдалося запустити: ', en: 'Could not start: ' }); document.getElementById('loadT').textContent += String(e?.message || e); });
navigator.serviceWorker?.register('sw.js').catch(() => {}); // обновления сайта приходят сразу
// сохранить весь сайт: игра откроется и без интернета (public/sw.js). В меню — сразу, в мире — через полминуты, когда всё нужное для входа уже скачано
setTimeout(() => navigator.serviceWorker?.ready.then(r => r.active?.postMessage('keep')).catch(() => {}), location.search ? 30000 : 2000);

// После сборки сайта (npm run build): dist/files.json — все файлы сайта (их сохраняет sw.js), dist/offline.txt — какие файлы игры скачать для игры без интернета (client/offline.ts).
// Имена и размеры файлов игры — data/game/26.3/files.txt (записывает .github/workflows/offline-list.yml); самих файлов у нас нет, качаются оттуда же, откуда всегда
import { createHash } from 'node:crypto'; import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const D = new URL('../dist/', import.meta.url);
// описания (json) и картинки блоков, предметов, мобов — пачками (core/assets/bundle.ts), здесь остальное: картинки окон и частиц, описания движущихся картинок, шаблоны построек
const GAME = { assets: /^textures\/(?!(gui\/(realms|title|advancements|presets)|block|item|entity)\/).*\.(png|mcmeta)$|^textures\/(block|item|entity)\/.*mcmeta$|^sounds\.json$/, data: /^structure\// },
  SOUND = /^sounds\/(?!music\/|ambient\/(?!weather\/|cave\/|underwater\/))/, out = [], late = [], last = []; // музыки и шорохов Незера в игре пока нет; пластинки (34 МБ) — сразу (решил пользователь 2026-12-30)
for (const l of readFileSync(new URL('../data/game/26.3/files.txt', import.meta.url), 'utf8').split('\n')) { const [b, size, ...p] = l.split(' '), path = p.join(' '); if (!path) continue; const k = GAME[b].test(path) ? b[0] : b === 'assets' && SOUND.test(path) ? 's' : ''; if (/^texts\/(end|credits|postcredits)\./.test(path)) late.push(`a ${size} ${path}`); /* титры, а за ними картинки достижений — в конец: список помнят по номеру */ if (b === 'assets' && /^textures\/gui\/advancements\//.test(path)) last.push(`a ${size} ${path}`); if (k) out.push(`${k} ${size} ${path}`); }
out.push(...late, ...last); writeFileSync(new URL('offline.txt', D), out.join('\n'));
const list = readdirSync(D, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => (f.parentPath + '/' + f.name).replaceAll('\\', '/').split('/dist/').pop().replace(/^\/+/, '')).filter(n => !/^(sw\.js|files\.json|index\.html)$/.test(n)).sort(), h = createHash('sha1');
for (const n of [...list, 'index.html']) h.update(n).update(readFileSync(new URL(n, D))); writeFileSync(new URL('files.json', D), JSON.stringify({ id: h.digest('hex').slice(0, 12), list }));
console.log(`без сети: сайт — ${list.length} файлов, игра — ${out.length}`);

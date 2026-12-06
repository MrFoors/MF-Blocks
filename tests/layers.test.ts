// Проверка: npm test — правило структуры папок (src/README.md). Мир и игрок (core/world, core/player) и встроенный сервер (server)
// работают без браузера: в облаке и в отдельном потоке. Им нельзя брать three.js, DOM и код интерфейса, рендера, редактора.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const src = new URL('../src/', import.meta.url).pathname;
const walk = (d: string): string[] => !existsSync(d) ? [] : readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []);
const BAD_IMPORT = /from\s+['"](three\b[^'"]*|[^'"]*\/(render|client|editor|core\/assets|net|play|account)\/[^'"]*)['"]/;
const BAD_GLOBAL = /\b(document|window|localStorage|sessionStorage|HTMLElement|HTMLCanvasElement|requestAnimationFrame)\b/;
let bad = 0;
for (const dir of ['core/world', 'core/player', 'server']) for (const f of walk(join(src, dir))) {
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '');
    const m = BAD_IMPORT.exec(code) || BAD_GLOBAL.exec(code);
    if (m) { bad++; console.error(`${f.slice(src.length)}:${i + 1}: ${m[0]}`); }
  });
}
if (bad) { console.error(`FAIL: ${bad} нарушений — ядро мира должно работать без браузера`); process.exit(1); }
console.log('layers ok');

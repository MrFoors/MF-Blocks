// Проверка: npm test — физика прогулки против записей из настоящей игры (MF-GameDump, F8 → tests/moves/*.json)
// Каждая запись прогоняется через Walker с теми же нажатиями; позиция должна совпасть на каждом тике (до 0.001 блока)
import { readdirSync, readFileSync } from 'node:fs';
import { replay } from '../tools/replay.ts';

const dir = new URL('./moves/', import.meta.url);
let bad = 0;
for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) {
  console.log('— ' + f);
  const r = replay(JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
  if (r.first >= 0) bad++;
}
if (bad) { console.error(`FAIL: ${bad} запис(ей) расходятся с игрой`); process.exit(1); }

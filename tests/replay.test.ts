// Проверка: npm test — физика прогулки против записей из настоящей игры (MF-GameDump, F8 → tests/moves/*.json[.gz])
// Каждая запись прогоняется через Walker с теми же нажатиями. Часть записей пока расходится (строил во время записи и т.п.) —
// их число расходящихся тиков записано в tests/moves/baseline.json: больше — провал (физика стала хуже), меньше — обнови baseline
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { replay } from '../tools/replay.ts';

const dir = new URL('./moves/', import.meta.url), bl = new URL('baseline.json', dir);
const base: Record<string, number> = (() => { try { return JSON.parse(readFileSync(bl, 'utf8')); } catch { return {}; } })(), now: Record<string, number> = {};
let bad = 0;
for (const f of readdirSync(dir).filter(f => /\.json(\.gz)?$/.test(f) && f !== 'baseline.json').sort()) {
  const raw = readFileSync(new URL(f, dir)), r = replay(JSON.parse((f.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')), false);
  const n = r.list.length; now[f] = n;
  const was = base[f] ?? 0;
  console.log(`${n > was ? 'FAIL' : 'ok  '} ${f}: расходится ${n} тиков (было ${was})`);
  if (n > was) bad++;
}
if (process.env.UPDATE_BASELINE) writeFileSync(bl, JSON.stringify(now, null, 1) + '\n');
if (bad) { console.error(`FAIL: ${bad} запис(ей) расходятся с игрой сильнее, чем раньше`); process.exit(1); }

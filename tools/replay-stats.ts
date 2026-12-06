// Сводка расхождений: по состоянию (земля/воздух, полёт, вода, лестница, крадётся, бег) и блоку под ногами — сколько тиков и насколько
//   npx tsx tools/replay-stats.ts moves-*.json
import { readFileSync } from 'node:fs';
import { replay } from './replay.ts';
const g = new Map<string, { n: number, sum: number, max: number, ex: string }>();
for (const f of process.argv.slice(2)) {
  const r = replay(JSON.parse(readFileSync(f, 'utf8')), false);
  for (const e of r.list) {
    const st = [e.fly ? 'полёт' : e.water ? 'вода' : e.climb ? 'лестница' : e.ground ? 'земля' : 'воздух', e.sneaking ? 'крадётся' : '', e.sprinting ? 'бег' : '', e.wsprint !== e.sprinting ? 'БЕГ≠' : '', e.ground !== e.wg ? 'ЗЕМЛЯ≠' : '', e.using ? 'предмет' : '',
      (e.below || '').replace(/^minecraft:|\[.*$/g, ''), (e.feet || '').replace(/^minecraft:|\[.*$/g, '')].filter(Boolean).join(' ');
    const v = g.get(st) ?? { n: 0, sum: 0, max: 0, ex: '' }; v.n++; v.sum += e.d; if (e.d > v.max) { v.max = e.d; v.ex = f.split('/').pop() + ' #' + e.i + ' ' + e.k + ` d(${e.dx.toFixed(3)},${e.dy.toFixed(3)},${e.dz.toFixed(3)})`; } g.set(st, v);
  }
}
for (const [k, v] of [...g].sort((a, b) => b[1].n - a[1].n)) console.log(String(v.n).padStart(5), (v.sum / v.n).toFixed(4), v.max.toFixed(4), k.padEnd(40), v.ex);

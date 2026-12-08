// Замер ядра (Э2, docs/core-plan.md): node bench/core.bench.ts [brush|water|red] — кисть, вода, редстоун (то же, что «Замер скорости» на телефоне);
// профиль: node --cpu-prof bench/core.bench.ts water
import { coreBench } from '../src/server/bench.ts';
const NAME = { brush: 'кисть: 30 мазков по ~6000', water: 'вода: 9 источников, 200 тиков', red: 'редстоун: 20 раз вкл/выкл линии 400' };
for (const r of coreBench(process.argv[2] as any)) console.log(NAME[r.k].padEnd(40), Math.round(r.ms), 'мс');
process.exit(0);

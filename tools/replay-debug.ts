// Отладка сверки: тики вокруг номера — клавиши, позиция и скорость игры, блоки под ногами и над головой
//   npx tsx tools/replay-debug.ts moves.json тик [сколько]
import { readFileSync } from 'node:fs';
const rec = JSON.parse(readFileSync(process.argv[2], 'utf8')), at = +process.argv[3], n = +(process.argv[4] || 4);
const cells = new Map<string, number>(); for (const [x, y, z, i] of rec.cells) cells.set(x + ',' + y + ',' + z, i);
const blk = (x: number, y: number, z: number) => { const i = cells.get(x + ',' + y + ',' + z); return i == null ? '·' : rec.palette[i].state.replace('minecraft:', '') + ' ' + JSON.stringify(rec.palette[i].boxes.map((b: number[]) => b.map(v => +v.toFixed(3)))); };
for (let i = Math.max(0, at - n); i <= Math.min(rec.ticks.length - 1, at + n); i++) {
  const t = rec.ticks[i], k = Object.entries(t.in).filter(([, v]) => v).map(([a]) => a).join('+') || '—';
  console.log(i, k, 'yaw', t.yaw.toFixed(2), 'pos', t.pos.map((v: number) => v.toFixed(4)).join(' '), 'vel', t.vel.map((v: number) => v.toFixed(4)).join(' '), t.ground ? 'земля' : 'воздух', t.fly ? 'полёт' : '', t.sneaking ? 'крадётся' : '', t.sprinting ? 'бег' : '', t.attr ? JSON.stringify(t.attr) : '');
}
const t = rec.ticks[at], x = Math.floor(t.pos[0]), y = Math.floor(t.pos[1]), z = Math.floor(t.pos[2]);
console.log('под ногами', blk(x, y - 1, z), '| в ногах', blk(x, y, z), '| над головой', blk(x, y + 1, z), blk(x, y + 2, z));

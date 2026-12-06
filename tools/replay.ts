// Сверка физики MF-Blocks с игрой: запись движения из MF-GameDump (F8 → mf-gamedump/moves-*.json) прогоняется через Walker
// с теми же нажатиями и поворотом, позиция сравнивается на каждом тике.
//   node --experimental-strip-types tools/replay.ts moves-….json [ещё файлы]
// Координаты записи — от точки origin, блок (x,y,z) занимает [x, x+1]; у MF-Blocks блок с центром (x,y,z) — [x-.5, x+.5], поэтому всё − 0.5
import { readFileSync } from 'node:fs';
import { Walker } from '../src/core/player/physics.ts';

export function replay(rec: any, log = true) {
  const pal = rec.palette, cells = new Map<string, number>();
  for (const [x, y, z, i] of rec.cells) cells.set(x + ',' + y + ',' + z, i);
  const changes: number[][] = rec.changes ?? []; let ci = 0; // поставил/сломал во время записи — блок меняется с этого тика
  const boxesAt = (x: number, y: number, z: number) => { const i = cells.get(x + ',' + y + ',' + z); if (i == null) return null;
    return pal[i].boxes.map((b: number[]) => [x + b[0] - .5, y + b[1] - .5, z + b[2] - .5, x + b[3] - .5, y + b[4] - .5, z + b[5] - .5]); };
  const blockAt = (x: number, y: number, z: number) => { const i = cells.get(x + ',' + y + ',' + z); return i == null ? null : pal[i].state; };
  const T = rec.ticks, w = new Walker(boxesAt, blockAt), P = (t: any) => t.pos.map((v: number) => v - .5);
  w.floor = false; // в записи — настоящая земля
  w.mayfly = T.some((t: any) => t.fly); // старые записи без mayfly: летал — значит творческий
  const t0 = T[0]; [w.x, w.y, w.z] = P(t0); w.px = w.x; w.py = w.y; w.pz = w.z; [w.vx, w.vy, w.vz] = t0.vel;
  w.onGround = t0.ground; w.flying = t0.fly; w.sprinting = t0.sprinting; w.sneaking = t0.sneaking;
  let max = 0, first = -1, bad = 0; const list: any[] = [];
  for (let i = 1; i < T.length; i++) {
    const t = T[i], k = t.in, YS = +(process.env.YAW_SHIFT ?? 0); w.yaw = (T[i + YS] ?? t).yaw; w.pitch = t.pitch; // YAW_SHIFT — опыт: поворот с соседнего тика
    for (; ci < changes.length && changes[ci][0] <= i; ci++) { const [, x, y, z, b] = changes[ci]; if (b < 0) cells.delete(x + ',' + y + ',' + z); else cells.set(x + ',' + y + ',' + z, b); }
    const pr = T[i - 1]; if (t.paused || (pr.pos.every((v: number, j: number) => v === t.pos[j]) && pr.vel.every((v: number, j: number) => v === t.vel[j]) && t.vel.some((v: number) => v !== 0))) continue; // пауза — игра стоит
    if (t.attr) { w.speedAttr = t.attr.speed / (T[i - 1].sprinting ? 1.3 : 1); /* в атрибуте игры уже +30% бега, у нас бег — отдельно */ w.sneakAttr = t.attr.sneak; if (t.attr.mayfly != null) w.mayfly = t.attr.mayfly; } // скорость и «крадучись» игрока — как в игре (зелья, проворство)
    w.tick({ fwd: +k.w - +k.s, side: +k.a - +k.d, jump: k.jump, sprint: (k.sprint || T[i - 1].sprinting) && !(t.food != null && t.food <= 6 && !T[i - 1].sprinting) /* голодный (≤ 6) — бег не начать */, sneak: k.sneak, down: k.sneak && w.flying, using: !!t.using });
    const [x, y, z] = P(t), hurt = t.hurt > 0 && !(T[i - 1].hurt > 0); // только что получил урон: скорость меняет сервер — не сравниваем, а берём из игры
    const d = hurt ? 0 : Math.hypot(w.x - x, w.y - y, w.z - z);
    if (hurt) { [w.x, w.y, w.z] = [x, y, z]; [w.vx, w.vy, w.vz] = t.vel; }
    if (d > max) max = d;
    if (d > 1e-3) { bad++; list.push({ i, d, dx: w.x - x, dy: w.y - y, dz: w.z - z, k: Object.entries(k).filter(([, v]) => v).map(([n]) => n).join('+') || '—', ground: t.ground, wg: w.onGround, fly: t.fly, water: t.water, climb: t.climb, sneaking: t.sneaking, sprinting: t.sprinting, wsprint: w.sprinting, using: t.using, below: blockAt(Math.round(x), Math.floor(y - 1e-6), Math.round(z)), feet: blockAt(Math.round(x), Math.round(y + .01), Math.round(z)) }); }
    if (d > 1e-3 && first < 0) first = i;
    if (d > 1e-3 && bad <= 12) {
      if (log) console.log(`расхождение с тика ${i}: MF-Blocks (${w.x.toFixed(4)}, ${w.y.toFixed(4)}, ${w.z.toFixed(4)}) игра (${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)}); ` +
        `клавиши ${Object.entries(k).filter(([, v]) => v).map(([n]) => n).join('+') || '—'}, на земле: мы ${w.onGround} / игра ${t.ground}, бег: ${w.sprinting} / ${t.sprinting}`);
    }
    if (d > 1e-3) { [w.x, w.y, w.z] = [x, y, z]; [w.vx, w.vy, w.vz] = t.vel; w.onGround = t.ground; w.flying = t.fly; } // дальше — снова от игры, чтобы найти и следующие расхождения
  }
  if (log) console.log(`${T.length} тиков, расходится ${bad}, наибольшее расхождение ${max.toFixed(5)} блока` + (first < 0 ? ' — совпадает с игрой' : ''));
  return { max, first, list };
}
if (import.meta.url === 'file://' + process.argv[1]) for (const f of process.argv.slice(2)) { console.log('— ' + f); replay(JSON.parse(readFileSync(f, 'utf8'))); }

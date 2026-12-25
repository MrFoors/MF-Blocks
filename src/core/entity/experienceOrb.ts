// Шарики опыта (ExperienceOrb): тяжесть 0.03 (если не внутри блока), в воде всплывают, скольжение 0.98 × трение блока, отскок 0.4; раз в 20 тиков
// сливаются с такими же (номер отличается на кратное 40, те же очки); живут 6000 тиков; летят к игроку в 8 блоках
import { fluidOf } from '../world/fluid.ts';
import { box, boxesNear, f32, fluidHeight, fluidPush, friction, move, onPos, type Ent } from './base.ts';
import type { Shots, Spawn } from './projectile/projectile.ts';

export type Orb = Ent & { kind: 'xp', value: number, count: number, age: number };
/** ExperienceOrb.getExperienceValue: самый крупный шар, который влезает */
const SIZES = [2477, 1237, 617, 307, 149, 73, 37, 17, 7, 3, 1];
export const orbValue = (n: number) => SIZES.find(s => n >= s)!;

/** ExperienceOrb.hurtServer: здоровье 5, урон отнимается целым — кончилось — шар исчезает (взрыв). Снаряды не ранятся (Projectile.hurtServer — false) */
export function hurtOrb(w: Shots, e: Ent, d: number) { if (e.kind !== 'xp' || e.removed) return; const o = e as Orb & { health?: number }; o.health = Math.trunc((o.health ?? 5) - d); if (o.health <= 0) w.remove(o); }
/** new ExperienceOrb: один шарик, очки не делятся (улов, детёныш) */
export function oneOrb(w: Shots, x: number, y: number, z: number, value: number) {
  const R = w.env.random, o = w.orbs?.find(t => t.length)?.shift();
  if (o) { const [v, count] = (o[8] ?? '1:1').split(':').map(Number); w.add<Orb>({ ...w.base(o[0], o[2], o[3], o[4], [o[5], o[6], o[7]]), kind: 'xp', value: v, count, age: 0 }); }
  else w.add<Orb>({ ...w.base(0, x, y, z, [(R() * .2 - .1) * 2, R() * .2 * 2, (R() * .2 - .1) * 2]), kind: 'xp', value, count: 1, age: 0 });
}
/** ExperienceOrb.awardWithDirection: очки — самыми крупными шарами, разлетаются в сторону n */
/** tryMergeToExisting: рядом такой же шар, и номер подошёл (1 из 40) — влился в него; сверка — как в записи */
function merged(w: Shots, x: number, y: number, z: number, v: number, g?: Spawn[]) {
  const all = w.env.list.filter(o => o.kind === 'xp' && !o.removed && (o as Orb).value === v) as Orb[]; let o: Orb | undefined;
  if (w.orbs) { const i = g?.findIndex(s => s[1] === 'experience_orb_merge') ?? -1; o = i < 0 ? undefined : all.find(q => q.id === g![i][0]); if (o) g!.splice(i, 1); }
  else { const id = Math.floor(w.env.random() * 40); o = all.find(q => (q.id - id) % 40 === 0 && Math.abs(q.x - x) < .75 && Math.abs(q.z - z) < .75 && q.y < y + .5 && q.y + .5 > y - .5); }
  if (o) { o.count++; o.age = 0; } return !!o;
}
export function award(w: Shots, x: number, y: number, z: number, left: number, n = [0, 0, 0]) {
  const R = w.env.random; while (left > 0) {
    const v = orbValue(left); left -= v;
    const g = w.orbs?.find(t => t.length), i = g?.findIndex(s => s[1] === 'experience_orb' && s[8] === v + ':1' && Math.hypot(s[2] - x, s[4] - z) < 1) ?? -1; // сверка: разлёт — из записи
    if (merged(w, x, y, z, v, i < 0 ? g : undefined)) continue;
    if (i >= 0) { const s = g!.splice(i, 1)[0]; w.add<Orb>({ ...w.base(s[0], s[2], s[3], s[4], [s[5], s[6], s[7]]), kind: 'xp', value: v, count: 1, age: 0 }); continue; }
    let m = [(R() * .2 - .1) * 2, R() * .2 * 2, (R() * .2 - .1) * 2]; if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) m = m.map(q => -q);
    w.add<Orb>({ ...w.base(0, x, y, z, m), kind: 'xp', value: v, count: 1, age: 0 }); // ponytail: без unstuck
  }
}

/** ExperienceOrb.tick */
export function tickOrb(w: Shots, e: Orb) {
  const get = w.env.get;
  if (fluidPush(e, get).lava > 0) { hurtOrb(w, e, 4); if (e.removed) return; } // baseTick: течение толкает, лава сжигает за 2 тика
  e.xo = e.x; e.yo = e.y; e.zo = e.z;
  const a = box(e).map((v, i) => v + (i < 3 ? 1e-7 : -1e-7));
  const inside = boxesNear(get, w.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] && b[3] > a[0] && b[1] < a[4] && b[4] > a[1] && b[2] < a[5] && b[5] > a[2]);
  if (eyeInWater(w, e)) { e.vx *= f32(.99); e.vy = Math.min(e.vy + f32(5e-4), f32(.06)); e.vz *= f32(.99); } // setUnderwaterMovement
  else if (!inside) e.vy -= .03;
  if (fluidOf(get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)) ?? undefined)?.t === 'lava') { const R = () => (w.env.random() - w.env.random()) * f32(.2); e.vx = R(); e.vy = f32(.2); e.vz = R(); }
  if (e.tickCount % 20 === 1) mergeNear(w, e);
  if (e.removed) return;
  const pl = w.env.player?.(); // followNearbyPlayer: игрок в 8 блоках — летит к середине его роста, ближе — быстрее
  if (pl && !w.env.ignored?.()) { const d = [pl.x - e.x, pl.y + (w.env.eye?.() ?? f32(1.62)) / 2 - e.y, pl.z - e.z], far = (pl.x - e.x) ** 2 + (pl.y - e.y) ** 2 + (pl.z - e.z) ** 2;
    if (far < 64) { const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), p = 1 - l / 8, k = p * p * .1; if (l > f32(1e-5)) { e.vx += d[0] / l * k; e.vy += d[1] / l * k; e.vz += d[2] / l * k; } } }
  const fall = e.vy;
  move(e, get, w.env.minY, .03);
  let fr = f32(.98); if (e.onGround) { const p = onPos(e, f32(.999999), get); fr = f32(fr * friction(get(p[0], p[1], p[2]))); }
  e.vx *= fr; e.vy *= fr; e.vz *= fr;
  if (e.onGround && fall < 0 && fall < -.03) e.vy = -fall * .4; // verticalCollisionBelow: отскок
  if (++e.age >= 6000) { w.remove(e); return; }
  w.changed.add(e);
}
/** isEyeInFluid(WATER): глаза на 0.85 высоты (0.425) */
function eyeInWater(w: Shots, e: Orb) {
  const y = e.y + f32(.425), X = Math.floor(e.x), Y = Math.floor(y), Z = Math.floor(e.z), f = fluidOf(w.env.get(X, Y, Z) ?? undefined);
  return f?.t === 'water' && y < Y + fluidHeight(w.env.get, X, Y, Z, f);
}
/** scanForMerges: шары в коробке + 0.5, номер отличается на кратное 40, те же очки — забирает их */
function mergeNear(w: Shots, e: Orb) {
  const b = box(e); b[0] -= .5; b[1] -= .5; b[2] -= .5; b[3] += .5; b[4] += .5; b[5] += .5;
  for (const o of w.env.list) {
    if (o === e || o.removed || o.kind !== 'xp') continue; const q = o as Orb, c = box(q);
    if (!(c[0] < b[3] && c[3] > b[0] && c[1] < b[4] && c[4] > b[1] && c[2] < b[5] && c[5] > b[2]) || (q.id - e.id) % 40 !== 0 || q.value !== e.value) continue;
    e.count += q.count; e.age = Math.min(e.age, q.age); w.remove(q);
  }
}

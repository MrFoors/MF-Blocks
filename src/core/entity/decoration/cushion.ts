// Подушка (Cushion, BlockAttachedEntity): лежит на блоке, на неё садятся. От любого удара, огня, лавы и поршня ломается; без опоры — в течение 5 секунд.
// Не живая: у нас она среди мобов (thing), как кристалл Края, — так её уже умеют бить, показывать, сохранять и на неё садиться
import { remains } from '../mob.ts';
import { info, FLAG } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { box, boxesNear, f32, nm, type Get } from '../base.ts';
import type { Kind, Mob, MobEnv } from '../mob.ts';
import type { Mobs } from '../mobs.ts';

const THIN = 1 / 64;
/** hasAnchorBelow: под низом коробки b есть блок (по его контуру); ниже minY — пол сцены */
function anchored(get: Get, minY: number, b: number[]) {
  const lo = b[1] - THIN; if (lo < minY) return true; const x = Math.floor(b[0]), z = Math.floor(b[2]); // ponytail: коробка всегда ровно над одной клеткой — подушку ставят в середину
  for (let y = Math.floor(lo - .125); y <= Math.floor(b[1]); y++) { const o = info(get(x, y, z) ?? '')?.outline; if (o?.length && y + .5 + Math.min(...o.map(q => q[1])) < b[1] && y + .5 + Math.max(...o.map(q => q[4])) > lo) return true; }
  return false;
}
/** isCoveredBySuffocatingBlocks */
const covered = (get: Get, b: number[]) => { for (let y = Math.floor(b[1]); y < b[4]; y++) { const f = info(get(Math.floor(b[0]), y, Math.floor(b[2])) ?? '')?.flags ?? 0; if (!(f & FLAG.conductor && f & FLAG.collisionFull)) return false; } return true; };
/** isAnchorBuried: место, где она ляжет (слой в 1/64), целиком занято */
function buried(get: Get, minY: number, b: number[]) {
  const s = [b[0], b[1], b[2], b[3], b[1] + THIN, b[5]], bs = boxesNear(get, minY, s, [0, 0, 0]).filter(q => [0, 1, 2].every(i => q[i] < s[i + 3] && q[i + 3] > s[i])), cut = [0, 1, 2].map(i => [...new Set([s[i], s[i + 3], ...bs.flatMap(q => [q[i], q[i + 3]]).filter(v => v > s[i] && v < s[i + 3])])].sort((p, q) => p - q));
  for (let i = 1; i < cut[0].length; i++) for (let j = 1; j < cut[1].length; j++) for (let k = 1; k < cut[2].length; k++) { const c = [(cut[0][i - 1] + cut[0][i]) / 2, (cut[1][j - 1] + cut[1][j]) / 2, (cut[2][k - 1] + cut[2][k]) / 2]; if (!bs.some(q => c.every((v, n) => v > q[n] && v < q[n + 3]))) return false; }
  return true;
}
const at = (x: number, y: number, z: number) => [x - .5, y, z - .5, x + .5, y + .25, z + .5];
/** CushionItem.useOn: лечь на верх блока (середина клетки x, z; y — куда нажали); null — нельзя */
export function lay(w: Mobs, x: number, y: number, z: number, yaw: number, color: string): Mob | null {
  const { get, minY, list } = w.env, b = at(x, y, z); if (!anchored(get, minY, b) || covered(get, b) || buried(get, minY, b)) return null;
  if (list.some(e => { if (e.removed || (e as Mob).type !== 'cushion') return false; const q = box(e); return [0, 1, 2].every(i => q[i] < b[i + 3] && q[i + 3] > b[i]); })) return null;
  const e = w.spawn('cushion', x, y, z, (Math.floor(yaw / 90 + .5) & 3) * 90)!; e.skin = color; if (!burnt(w.env, e)) w.env.sound(e, 'entity.cushion.place', .75, .8); else crush(w.env, x => w.remove(x), e); return e;
}
/** destroyIfInFire и лава в её клетке */
const burnt = ({ get }: MobEnv, e: Mob) => { const x = Math.floor(e.x), y = Math.floor(e.y), z = Math.floor(e.z), f = fluidOf(get(x, y, z) ?? undefined); for (let j = y; j < e.y + .25; j++) if (/^(soul_)?fire$/.test(nm(get(x, j, z)))) return true; return f?.t === 'lava' && e.y < y + f.a / 9; };
/** сломалась: предмет — если не творческий игрок; кто сидел — остаётся на месте */
function crush(env: MobEnv, remove: (e: Mob) => void, e: Mob, rich = false) { if (e.removed) return; if (e.rider) { e.rider = undefined; env.unride([e.x, e.y, e.z]); } env.sound(e, 'entity.cushion.break', 1, 1); remove(e); if (!rich && remains(env)) env.drop(e, 0, (e.skin ?? 'white') + '_cushion', 1); } // ponytail: без крошек шерсти

/** сдвинул поршень (BlockAttachedEntity.move) — ломается там, где лежала */
export const shoved = (w: Mobs, e: Mob, x: number, y: number, z: number) => { [e.x, e.y, e.z] = [x, y, z]; crush(w.env, q => w.remove(q), e); };

export const cushion: Kind = {
  w: 1, h: .25, eye: f32(.25 * .85), hp: 1, quiet: 1e9, mute: true, loot: [], xp: 0, speed: 0, swims: false, noFall: true, silent: true, aloof: true, fireproof: true, ghostly: true, airy: true, thing: true, goals: () => {},
  seat: .25, exit: (w, e) => { w.env.sound(e, 'entity.cushion.get_up', 1, 1); return [e.x, e.y + .25, e.z]; },
  begin: (w, e) => { e.life ??= 0; if (e.life++ < 100) return true; e.life = 0; const { get, minY } = w.env, b = box(e); if (burnt(w.env, e) || !anchored(get, minY, b) || covered(get, b)) crush(w.env, x => w.remove(x), e); return true; }, // CHECK_INTERVAL
  hurt: (e, by, b) => { if (e.removed) return false; crush(b.env, b.env.remove, e, !!by.player && b.env.rich()); return true; },
  use: (w, e) => { if (e.rider) return null; w.env.sound(e, 'entity.cushion.sit', 1, 1); return 'ride'; },
  coat: e => e.skin ?? 'white',
};

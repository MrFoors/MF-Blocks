// Стрела (AbstractArrow, Arrow): летит, втыкается, ранит; трезубец — та же стрела со своими отличиями (trident.ts)
import type { Who } from '../../player/feats.ts';
import { repelled } from './windCharge.ts';
import { dims, boxesNear, f32, fluidPush, type Ent } from '../base.ts';
import type { Owned, Shots } from './projectile.ts';
import { stab } from './trident.ts';
import { INSTANT, brewIn } from '../../world/potion.ts';
import { charmsOf, draw, type Levels } from '../../player/charms.ts';
import type { Dose } from '../../world/gen/items.ts';

/** стрела (AbstractArrow): летит (тяжесть 0.05 после шага), втыкается в блок и лежит до 1200 тиков; блок под ней пропал — падает */
export type Arrow = Ent & { kind: 'arrow', inGround: boolean, life: number, last: string | null, wet: boolean, fire: number, /** куда смотрит (по скорости в полёте) — для картинки */ dir: number[],
  /** чем была: спектральная, с эффектом (нет — обычная); выстрелил творческий игрок — подберёт только он */ ammo?: Ammo, free?: boolean, crit?: boolean, /** «Откидывание» лука */ punch?: number, /** «Пронзающая стрела»: уровень и кого уже прошла */ pierce?: number, through?: number[], /** из арбалета; кого убила насквозь */ cross?: boolean, slain?: Who[], /** «Верность» трезубца; летит назад сквозь блоки (isNoPhysics) */ loyal?: number, home?: boolean,
  /** трезубец (ThrownTrident): каким предметом был, сколько тиков в блоке, уже ранил или полежал — больше никого не заденет */ trident?: { id: string, count: number, components?: any }, ground?: number, dealt?: boolean } & Owned;

type Ammo = { id: string, count: number, components?: any };
/** какая стрела: обычная — без подробностей; прозвища сущностей записи — spectral_arrow и arrow */
export const loaded = (it?: Ammo): Pick<Arrow, 'ammo'> => it && /^(minecraft:)?(spectral|tipped)_arrow$/.test(it.id) ? { ammo: { ...it, id: 'minecraft:' + it.id.replace('minecraft:', ''), count: 1 } } : {};
/** что даст попавшая стрела: [эффект, тиков, усилитель] (doPostHurtEffects); с эффектом — на восьмую часть времени зелья */
export function sting(e: Arrow): Dose[] {
  if (!e.ammo) return []; if (e.ammo.id === 'minecraft:spectral_arrow') return [['glowing', 200, 0]];
  const k = f32(e.ammo.components?.['minecraft:potion_duration_scale'] ?? .125); return brewIn(e.ammo.components).list.map(([id, t, a]) => [id, INSTANT.test(id) ? 1 : Math.max(1, Math.trunc(f32(t * k))), a]);
}
/** чары лука (onProjectileSpawned, modifyDamage): Сила — урон, Горящая стрела — огонь на 100 секунд, Откидывание, Бесконечность — подберёт только творческий */
export const charmed = (c: Levels, base = 2): Partial<Arrow> => ({ ...(c.power ? { base: f32(base + draw(c)) } : {}), ...(c.flame ? { fire: 2000 } : {}), ...(c.punch ? { punch: c.punch } : {}), ...(c.piercing ? { pierce: c.piercing } : {}) });
/** Откидывание (AbstractArrow.doKnockback): толчок по полёту; soft — какую долю отдачи цель не гасит */
export function punched(e: Arrow, soft = 1): [number, number, number] | undefined { const l = Math.hypot(e.vx, e.vz), k = (e.punch ?? 0) * .6 * soft; return k > 0 && l > 1e-5 ? [e.vx / l * k, .1, e.vz / l * k] : undefined; }
/** как показать: предмет, цвет эффекта, горит ли */
export const arrowName = (e: Arrow) => (!e.ammo ? 'minecraft:arrow' : e.ammo.id + (e.ammo.id.endsWith('tipped_arrow') ? '#c' + brewIn(e.ammo.components).color.toString(16).padStart(6, '0') : '')) + (e.fire > 0 ? '#fire' : '');

export function thud(w: Shots, e: Arrow) { w.env.sound?.(e, e.trident ? 'item.trident.hit_ground' : 'entity.arrow.hit', 1, 1.2 / (Math.random() * .2 + .9)); }
/** Верность (ThrownTrident.tick): летит к глазам хозяина сквозь блоки, всё быстрее; хозяина нет — падает предметом */
function comeHome(w: Shots, e: Arrow) {
  const p = w.env.ignored?.() ? null : w.env.player?.(); if (!p) { if (!e.free) w.env.dropArrow?.(e.x, e.y + f32(.1), e.z, e.trident); w.remove(e); return; }
  if (!e.home) { e.home = true; e.inGround = false; w.env.sound?.(e, 'item.trident.return', 10, 1); } const n = e.loyal!; e.xo = e.x; e.yo = e.y; e.zo = e.z;
  const d = [p.x - e.x, p.y + (w.env.eye?.() ?? f32(1.62)) - e.y, p.z - e.z], l = Math.hypot(d[0], d[1], d[2]), k = l < 1e-5 ? 0 : .05 * n / l; e.y += d[1] * .015 * n;
  e.vx = e.vx * .95 + d[0] * k; e.vy = e.vy * .95 + d[1] * k; e.vz = e.vz * .95 + d[2] * k; e.dir = [-e.vx, -e.vy, -e.vz]; const v = [e.vx, e.vy, e.vz];
  if (e.wet) { e.vx *= f32(.99); e.vy *= f32(.99); e.vz *= f32(.99); } w.leave(e); e.x += v[0]; e.y += v[1]; e.z += v[2]; if (!e.wet) { e.vx *= f32(.99); e.vy *= f32(.99); e.vz *= f32(.99); }
  e.wet = fluidPush(e, w.env.get, false).water > 0; w.changed.add(e);
}
/** AbstractArrow.tick */
export function tickArrow(w: Shots, e: Arrow) {
  if ((e.ground ?? 0) > 4) e.dealt = true; // ThrownTrident.tick
  if (e.loyal && (e.dealt || e.home)) { comeHome(w, e); return; }
  const get = w.env.get, X = Math.floor(e.x), Y = Math.floor(e.y), Z = Math.floor(e.z), here = get(X, Y, Z) ?? null;
  if (here && Y >= w.env.minY && boxesNear(get, w.env.minY, [e.x, e.y, e.z, e.x, e.y, e.z], [0, 0, 0]).some(b => b[6] === X && b[7] === Y && b[8] === Z && b[0] <= e.x && e.x < b[3] && b[1] <= e.y && e.y < b[4] && b[2] <= e.z && e.z < b[5])) { e.vx = e.vy = e.vz = 0; e.inGround = true; } // форма блока только своей клетки содержит точку (AABB.contains)
  e.xo = e.x; e.yo = e.y; e.zo = e.z;
  if (e.wet) e.fire = Math.min(0, e.fire); // isInWaterOrRain → clearFire (дождя в сценах нет — ponytail)
  if (!e.inGround) e.ground = 0; else {
    e.ground = (e.ground ?? 0) + 1;
    const a = [e.x - .06, e.y - .06, e.z - .06, e.x + .06, e.y + .06, e.z + .06];
    if (e.last !== here && !boxesNear(get, w.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] && b[3] > a[0] && b[1] < a[4] && b[4] > a[1] && b[2] < a[5] && b[5] > a[2])) { // shouldFall → startFalling
      const R = w.env.random; e.inGround = false; e.vx *= f32(R() * .2); e.vy *= f32(R() * .2); e.vz *= f32(R() * .2); e.life = 0;
    } else if (++e.life >= 1200) { w.remove(e); return; } // tickDespawn
    if (e.ground >= 600 && e.ammo?.id === 'minecraft:tipped_arrow') { e.ammo = undefined; w.changed.add(e); } // выдохлась — обычная
    w.effects(e, [e.x, e.y, e.z], [e.x, e.y, e.z]); // воткнутая: огонь не убывает (baseTick не идёт) — горит, пока лежит
    return;
  }
  w.leave(e); const mv = [e.vx, e.vy, e.vz]; if (e.vx || e.vy || e.vz) e.dir = mv; // шаг и поворот — по скорости в начале тика
  if (e.wet) { const k = f32(e.trident ? .99 : .6); e.vx *= k; e.vy *= k; e.vz *= k; } // getWaterInertia — скорость тормозит, но шаг этого тика — прежний (movement взят до неё)
  const from = [e.x, e.y, e.z], end = [e.x + mv[0], e.y + mv[1], e.z + mv[2]], hit = w.clip(from, end), bt = hit ? hit.slice(0, 3) : end;
  const one = e.trident && !e.dealt ? w.nearestTarget(e, from, bt) : null, fresh = (l: { t: Ent, p: number[] }[]) => e.through ? l.filter(h => !e.through!.includes(h.t.id)) : l; let at = from, hits = e.trident ? one ? [one] : [] : fresh(w.arrowTargets(e, from, bt)); const to = hits.length ? hits[0].p : bt; // stepMoveAndHit: сущности на пути до блока — ближайшая (по её позиции) первой
  e.x = to[0]; e.y = to[1]; e.z = to[2]; w.effects(e, from, to); // сначала блоки на пути, потом попадание
  while (e.pierce && hits.length && !e.removed) { for (const h of hits) { arrowHit(w, e, h.t); if (e.removed) break; } if (e.removed) break; const next = fresh(w.arrowTargets(e, at = [e.x, e.y, e.z], bt)), q = next.length ? next[0].p : bt; e.x = q[0]; e.y = q[1]; e.z = q[2]; w.effects(e, at, q); hits = next; } // Пронзающая стрела летит дальше в том же тике
  if (hits.length) { if (!e.removed) for (const h of hits) { arrowHit(w, e, h.t); if (e.removed) break; } } // hitTargetsOrDeflectSelf: пока стрела жива
  else if (hit && !e.removed) { // onHitBlock: запомнить блок, отойти на 0.05 назад, воткнуться
    e.last = get(hit[4], hit[5], hit[6]) ?? null; w.env.hit?.(hit[4], hit[5], hit[6], hit[3], hit, e);
    const d = f32(.05); e.x -= Math.sign(e.vx) * d; e.y -= Math.sign(e.vy) * d; e.z -= Math.sign(e.vz) * d; e.vx = e.vy = e.vz = 0; e.inGround = true; e.crit = false; e.pierce = e.through = undefined; thud(w, e);
  }
  if (!e.wet) { const k = f32(.99); e.vx *= k; e.vy *= k; e.vz *= k; }
  if (!e.inGround) e.vy -= .05;
  e.wet = fluidPush(e, get, !e.inGround).water > 0; w.changed.add(e); // super.tick → baseTick: течение толкает, пока летит (isPushedByFluid = !inGround)
  if (e.fire > 0) e.fire--; // baseTick: горит — убывает (урон снаряду ничего не делает)
}
/** AbstractArrow.onHitEntity: урон — ⌈скорость × 2⌉; ранил — стрела исчезает; нет (TNT, падающий блок) — отскок назад (×−0.1),
 *  почти остановилась — падает предметом. Крит (полный лук, арбалет игрока) — до половины урона сверху, случайно; в сверке с записью — без него */
export function arrowHit(w: Shots, e: Arrow, t: Ent) {
  if (repelled(w, e, t)) return; if (e.trident) return stab(w, e, t);
  const pow = f32(Math.hypot(e.vx, e.vy, e.vz)), hit = Math.ceil(Math.max(0, pow * (e.base ?? 2))), dmg = hit + (e.crit && !w.replay ? Math.floor(w.env.random() * (Math.trunc(hit / 2) + 2)) : 0);
  if (e.pierce) { if ((e.through ??= []).length > e.pierce) { w.remove(e); return; } e.through.push(t.id); }
  const hurt = w.env.hitEntity?.(e, t, dmg); w.env.struck?.(e); if (hurt) { thud(w, e); if (!e.pierce) w.remove(e); return; }
  e.vx *= -.1; e.vy *= -.1; e.vz *= -.1; // ProjectileDeflection.REVERSE, сила 0.2: × −0.5 · 0.2
  if (e.vx * e.vx + e.vy * e.vy + e.vz * e.vz < 1e-7) { w.env.dropArrow?.(e.x, e.y + f32(.1), e.z, e.ammo); w.remove(e); }
}
/** скелет стреляет (AbstractSkeleton.performRangedAttack), утопленник бросает трезубец (Drowned), разбойник — из арбалета: всё так же: от глаз − 0.1 в треть роста цели, чем дальше — тем выше; сила 1.6, разброс и урон — по сложности */
export function mobShot(w: Shots, e: Ent, eye: number, t: Ent, diff: number, what: 'arrow' | 'trident' | 'bolt' = 'arrow') {
  const R = w.env.random, tri = () => .0172275 * f32(14 - diff * 4) * (R() - R()), y = e.y + eye - f32(.1); const trident = what === 'trident'; let base = what === 'bolt' ? 2 : 2 + diff * .11 + .57425 * (R() - R()); /* арбалет — без прибавки */ const xd = t.x - e.x, zd = t.z - e.z, yd = t.y + dims(t)[1] * .3333333333333333 - y + Math.sqrt(xd * xd + zd * zd) * f32(.2), l = Math.hypot(xd, yd, zd) || 1;
  let p = [e.x, y, e.z], v = [xd, yd, zd].map(q => (q / l + tri()) * f32(1.6)), id = 0;
  const s = w.taped(trident ? 'trident' : 'arrow'); if (s) { id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; base = +(s[8] || 2); }
  return w.add<Arrow>({ ...w.base(id, p[0], p[1], p[2], v), kind: 'arrow', own: e.id, base, from: (e as { type?: string }).type, inGround: false, life: 0, last: null, wet: false, fire: 0, dir: [...v], ...(trident ? { trident: { id: 'minecraft:trident', count: 1 } } : charmed(charmsOf((e as { tool?: { id: string } }).tool), base)) });
}

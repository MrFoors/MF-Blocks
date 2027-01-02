// С чем появляются монстры (Mob.finalizeSpawn, populateDefaultEquipmentSlots): броня, оружие, чары — чем труднее и старше мир, тем чаще; что поднимают и надевают (equipItemIfPossible), что роняют (DropChances). Без мира вокруг
// ponytail: чары на вещах есть, но пока ни на что не влияют — ни у мобов, ни у игрока; копьём зомби бьёт как мечом
import { f32 } from './base.ts';
import { enchant } from './npc/trade.ts';
import { TRADES } from '../world/gen/trades.ts';
import { GEAR } from '../world/gen/items.ts';
import { bare, type It } from '../player/inventory.ts';
import { charmsOf } from '../player/charms.ts';
import { damageOf, maxDamage, withDamage } from '../player/gear.ts';

export type Rnd = { int: (n: number) => number, float: () => number, double: () => number };
export const ZOMBIES = /^(zombie|husk|zombie_villager)$/, BONES = /^(skeleton|stray|bogged|parched)$/, DRESSED = /^(zombie|husk|zombie_villager|skeleton|stray|bogged|parched|piglin)$/;
/** надето: ботинки, поножи, нагрудник, шлем — как у стойки для брони */
export type Kit = { worn?: (It | null)[], tool?: It, /** поднимает вещи с земли */ picks?: boolean, /** ломает двери */ rams?: boolean, baby?: boolean, /** всадник появился бы с ним: курица под маленьким зомби, верблюд под кадавром */ ride?: 'chicken' | 'camel_husk' };
/** стая: первый решил, маленькие ли все (ZombieGroupData); кадавр уже пробовал верблюда */
export type Gang = { baby?: boolean, camel?: boolean };
const MAT = ['leather', 'copper', 'golden', 'chainmail', 'iron', 'diamond'], PLACE = ['boots', 'leggings', 'chestplate', 'helmet'], M = 'minecraft:', it = (id: string): It => ({ id: M + id, count: 1 }), clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** DifficultyInstance.getEffectiveDifficulty: 0…6,75; diff — сложность 0…3, age — тиков мира, stay — тиков в этом чанке, moon — доля луны */
export function effective(diff: number, age: number, stay: number, moon: number) {
  if (!diff) return 0; const world = f32(clamp(f32(f32(age - 72000) / 1440000), 0, 1) * .25);
  let local = f32(f32(clamp(f32(stay / 3600000), 0, 1) * (diff === 3 ? 1 : .75)) + clamp(f32(moon * .25), 0, world)); if (diff === 1) local = f32(local * .5);
  return f32(diff * f32(f32(.75 + world) + local));
}
/** getSpecialMultiplier: 0…1 */
export function harsh(diff: number, age: number, stay: number, moon: number) { const v = effective(diff, age, stay, moon); return v < 2 ? 0 : v > 4 ? 1 : f32(f32(v - 2) / 2); }
/** populateDefaultEquipmentSlots: материал — чем реже, тем лучше; от шлема вниз, пока не прервётся */
function armor(r: Rnd, k: number, hard: boolean) {
  if (!(r.float() < f32(f32(.15) * k))) return; let m = r.int(3); for (let i = 0; i < 3; i++) if (r.float() < f32(.1087)) m++;
  const worn: (It | null)[] = [null, null, null, null], stop = hard ? f32(.1) : .25; for (let s = 3; s >= 0; s--) { if (s < 3 && r.float() < stop) break; worn[s] = it(MAT[m] + '_' + PLACE[s]); } return worn;
}
/** enchantSpawnedEquipment */
export function charm(r: Rnd, k: number, q: It, chance: number): It {
  if (!(r.float() < f32(chance * k))) return q; const l = enchant(r, bare(q.id), 5 + r.int(Math.trunc(f32(k * 17)) + 1), TRADES.tags['enchantment/on_mob_spawn_equipment']);
  return l.length ? { ...q, components: { [M + 'enchantments']: Object.fromEntries(l.map(([e, n]) => [M + e, n])) } } : q;
}
function charms(r: Rnd, k: number, o: Kit) { if (o.tool) o.tool = charm(r, k, o.tool, .25); if (o.worn) o.worn = o.worn.map(q => q && charm(r, k, q, .5)); }
/** Mob.finalizeSpawn: дальность зрения, левша. ponytail: зрение у всех одно, все правши */
const base = (r: Rnd) => { r.double(); r.double(); r.float(); };

/** finalizeSpawn; k — harsh, hard — сложная сложность, wild — появился сам (не яйцом и не из рассадника), room — есть ли место верблюду, tool — что уже в руке */
export function outfit(type: string, r: Rnd, k: number, hard: boolean, o: { tool?: It, gang?: Gang, wild?: boolean, room?: () => boolean } = {}): Kit {
  const q: Kit = { tool: o.tool }, lucky = () => r.float() < f32(f32(.55) * k);
  if (type === 'piglin') { r.int(1801); /* initMemories */ for (let s = 3; s >= 0; s--) if (r.float() < f32(.1)) (q.worn ??= [null, null, null, null])[s] = it('golden_' + PLACE[s]); charms(r, k, q); return q; }
  base(r);
  if (BONES.test(type)) { q.worn = armor(r, k, hard); q.tool = it('bow'); charms(r, k, q); q.picks = lucky(); return q; }
  q.picks = lucky(); const g = o.gang ?? {}, first = g.baby === undefined; if (first) g.baby = r.float() < f32(.05);
  if (g.baby) { q.baby = true; if (!(r.float() < .05) && r.float() < .05) { q.ride = 'chicken'; r.int(1); r.int(2); base(r); } } // рядом кур нет — вторая попытка: своя
  q.rams = r.float() < f32(k * f32(.1)); q.worn = armor(r, k, hard); if (r.float() < (hard ? f32(.05) : f32(.01))) { const n = r.int(6); q.tool = it(n === 0 ? 'iron_sword' : n === 1 ? 'iron_spear' : 'iron_shovel'); } charms(r, k, q);
  if (type === 'husk') { q.picks = lucky(); if (o.wild && !g.camel && (o.room?.() ?? true)) { g.camel = true; if (r.float() < f32(.1)) { q.tool = it('iron_spear'); q.ride = 'camel_husk'; } } }
  return q;
}

/** Zombie.handleAttributes: шанс позвать подмогу, устойчивость, зрение; вожак — зовёт чаще, здоровья вдвое–впятеро больше, ломает двери */
export function mettle(type: string, r: Rnd, k: number): { calls: number, stout: number, keen?: number, full?: number, rams?: boolean } {
  const q: ReturnType<typeof mettle> = { calls: type === 'zombified_piglin' ? 0 : r.double() * f32(.1), stout: r.double() * f32(.05) }, far = r.double() * 1.5 * k; if (far > 1) q.keen = 1 + far;
  if (r.float() < f32(k * f32(.05))) { q.calls += r.double() * .25 + .5; q.full = 20 * (1 + (r.double() * 3 + 1)); q.rams = true; } return q;
}

/** куда надевается: 0…3, −1 — в руку */
export const placeOf = (id: string) => { const g = GEAR[bare(id)]; return g?.s ? ['feet', 'legs', 'chest', 'head'].indexOf(g.s) : -1; };
const charmed = (q: It) => Object.keys((q.components as any)?.[M + 'enchantments'] ?? {}).length;
/** canReplaceEqualItem */
const fresher = (a: It, b: It) => charmed(a) !== charmed(b) ? charmed(a) > charmed(b) : damageOf(a) !== damageOf(b) ? damageOf(a) < damageOf(b) : !!(a.components as any)?.[M + 'custom_name'] && !(b.components as any)?.[M + 'custom_name'];
/** equipItemIfPossible: место для вещи (−1 — рука), null — не нужна; bow — с луком не расстаётся (getPreferredWeaponType) */
export function wants(a: It, worn: (It | null)[] | undefined, tool: It | undefined, bow = false): number | null {
  if (charmsOf(worn?.[placeOf(a.id)]).binding_curse) return null; const s = placeOf(a.id), G = (q: It) => GEAR[bare(q.id)] ?? {}, A = G(a), num = (v?: number) => v ?? 0;
  if (s >= 0) { const b = worn?.[s]; if (!b) return s; const B = G(b), d = num(A.ar) - num(B.ar) || num(A.to) - num(B.to); return d ? d > 0 ? s : tool ? null : -1 : fresher(a, b) ? s : tool ? null : -1; }
  if (!tool) return -1; if (bow && bare(tool.id) === 'bow' !== (bare(a.id) === 'bow')) return bare(a.id) === 'bow' ? -1 : null;
  const d = num(A.dm) - num(G(tool).dm); return (d ? d > 0 : fresher(a, tool)) ? -1 : null;
}
/** dropCustomDeathLoot: что выпало из надетого и из руки и откуда (−1 — рука, 0…3 — место в worn); sure — поднятое, падает всегда и целым; mine — убил игрок */
export function spoils(r: Rnd, worn: (It | null)[] | undefined, tool: It | undefined, sure: number[], mine: boolean, looting = 0): [It, number][] {
  const out: [It, number][] = []; [tool, ...worn ?? []].forEach((q, i) => {
    const keep = sure.includes(i - 1); if (!q || charmsOf(q).vanishing_curse || !mine && !keep || !(r.float() < (keep ? 2 : f32(f32(.085) + f32(.01 * looting))))) return; const m = maxDamage(q);
    out.push([keep || !m ? q : withDamage(q, m - r.int(1 + r.int(Math.max(m - 3, 1)))), i - 1]); }); return out;
}

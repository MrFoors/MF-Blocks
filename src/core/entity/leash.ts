// Поводок (Leashable, LeadItem, LeashFenceKnotEntity): к игроку, к узлу на заборе или к другому мобу. Ближе — идёт следом, дальше 6 блоков поводок тянет, дальше 12 — рвётся.
// Узел — не сущность: он есть, пока к забору кто-то привязан. ponytail: четыре верёвки к счастливому гасту не нарисованы и не тянут по отдельности — одна
import { remains } from './mob.ts';
import { box, dims, f32, friction, onPos, type Ent } from './base.ts';
import { mcos, msin } from '../mth.ts';
import { MOBS } from './kinds.ts';
import type { Mob } from './mob.ts';
import type { Mobs } from './mobs.ts';
import { MOVE, foot, type Brain } from './ai/brain.ts';

/** за что держит: 'me' — игрок, номер моба, клетка забора; spin — насколько верёвка его раскручивает (angularMomentum) */
export type Leash = { to: 'me' | number | number[], spin: number, /** когда завязан узел на заборе (тик мира) */ at?: number };
type Holder = { x: number, y: number, z: number, w: number, h: number, cell: number[], v: number[] };
/** блоки, на которых держится узел (тег fences) */
export const FENCE = /^minecraft:[a-z_]*fence(\[|$)/;
/** Mob.canBeLeashed: не враги, не жители, не рыбы */
const NEVER = /^(villager|wandering_trader|bat|cod|salmon|tropical_fish|pufferfish|tadpole|panda|turtle|slime|magma_cube|shulker|ghast|phantom|hoglin|piglin|piglin_brute|enderman|zombified_piglin|creaking)$/;
export const tieable = (type: string, angry = false) => type === 'zoglin' || !MOBS[type].monster && !NEVER.test(type) && !(angry && /^(wolf|nautilus|zombie_nautilus)$/.test(type));
const may = (w: Mobs, e: Mob) => tieable(e.type, w.brain(e).foe !== null || !!w.brain(e).angry);
const snap = (e: Mob) => e.type === 'happy_ghast' ? 16 : 12, slack = (e: Mob) => e.type === 'happy_ghast' ? 10 : 6;
const mid = (b: number[]) => [0, 1, 2].map(i => (b[i] + b[i + 3]) / 2), gap = (a: number[], b: number[]) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
const of = (o: Ent, v: number[]): Holder => { const [r, h] = dims(o); return { x: o.x, y: o.y, z: o.z, w: f32(r * 2), h: f32(h), cell: foot(o), v }; };
const knot = (c: number[]): Holder => ({ x: c[0] + .5, y: c[1] + .375, z: c[2] + .5, w: .375, h: .5, cell: c, v: [0, 0, 0] });
const center = (h: Holder) => [h.x, h.y + h.h / 2, h.z];
/** кто держит; нет его — null */
export function holder(w: Mobs, e: Mob): Holder | null {
  const to = e.leash?.to; if (to === undefined) return null; if (Array.isArray(to)) return knot(to);
  if (to === 'me') { const p = w.env.player(); return p && of(p, w.replay ? [0, 0, 0] : w.env.pace()); } const o = w.env.list.find(o => o.id === to) as Mob | undefined; return o && !o.removed && o.hp > 0 ? of(o, [o.vx, o.vy, o.vz]) : null;
}
/** canHaveALeashAttachedTo */
const reaches = (w: Mobs, e: Mob, h: Holder) => gap(mid(box(e)), center(h)) <= snap(e) && may(w, e);
const say = (w: Mobs, h: Holder | Mob, ev: string) => w.env.noiseAt(h.x, h.y, h.z, 'item.lead.' + ev);
/** отвязать; lead — поводок падает на землю */
export function untie(w: Mobs, e: Mob, lead: boolean) { if (!e.leash) return; e.leash = undefined; w.brain(e).post = null; w.changed.add(e); if (lead) w.env.drop(e, 0, 'lead', 1); }
function tie(w: Mobs, e: Mob, to: Leash['to'], at?: number) { if (e.leash) Object.assign(e.leash, { to, at }); else e.leash = { to, spin: 0, at }; w.changed.add(e); }
/** leashableInArea: кто на поводке у него, в 16 блоках */
const held = (w: Mobs, at: number[], ok: (to: Leash['to']) => boolean) => (w.env.list as Mob[]).filter(o => o.kind === 'mob' && !o.removed && o.leash && ok(o.leash.to) && (b => at.every((v, i) => b[i] < v + 16 && b[i + 3] > v - 16))(box(o)));
const same = (c: number[]) => (to: Leash['to']) => Array.isArray(to) && to[0] === c[0] && to[1] === c[1] && to[2] === c[2];

/** Leashable.tickLeash — в конце Entity.baseTick */
export function tug(w: Mobs, e: Mob, b: Brain) {
  const l = e.leash; if (!l) return; const h = holder(w, e), cut = Array.isArray(l.to) && (w.env.time() - (l.at ?? 0)) % 101 === 1 && w.env.time() > (l.at ?? 0) + 1 && !FENCE.test(w.env.get(l.to[0], l.to[1], l.to[2]) ?? ''); // BlockAttachedEntity.tick: узел проверяет забор раз в 101 тик
  if (!h || cut || e.hp <= 0) { if (h && cut) say(w, h, 'untied'); return untie(w, e, remains(w.env)); }
  const d = gap(mid(box(e)), center(h)), W = f32(e.wide! * 2); b.post = { c: h.cell, r: slack(e) - 1 }; // whenLeashedTo: дальше 5 блоков сам не уходит
  if (d > snap(e)) { say(w, h, 'break'); untie(w, e, true); b.off = MOVE; }
  else if (d > slack(e) - h.w - W && pull(e, l, h, slack(e))) { if (e.vy > -.5 && e.fall > 1) e.fall = 1; MOBS[e.type].pulled?.(w, e, b); }
  else if (!/^(allay|happy_ghast)$/.test(e.type) && !b.panicking) { // closeRangeLeashBehaviour: подходит на 2 блока
    b.off = 0; const x = h.x - e.x, y = h.y - e.y, z = h.z - e.z, X = f32(x), Y = f32(y), Z = f32(z), far = f32(Math.sqrt(f32(f32(f32(X * X) + f32(Y * Y)) + f32(Z * Z)))), n = Math.sqrt(x * x + y * y + z * z), k = n < 1e-5 ? 0 : Math.max(f32(far - 2), 0) / n;
    b.moveTo([e.x + x * k, e.y + y * k, e.z + z * k].map(Math.floor), /llama$/.test(e.type) ? 2 : 1);
  }
  e.rot = f32(e.rot - l.spin); l.spin *= e.onGround ? f32(friction(w.env.get(...onPos(e, f32(.500001), w.env.get))) * f32(.91)) : e.water > 0 || e.lava > 0 ? f32(.8) : f32(.91);
}
/** computeElasticInteraction: пружина от середины держащего к груди моба; тянет и поворачивает */
function pull(e: Mob, l: Leash, h: Holder, free: number) {
  const W = f32(e.wide! * 2), a = -f32(e.rot * f32(Math.PI / 180)), c = mcos(a), s = msin(a), lz = .5 * W, arm = [lz * s, .5 * e.tall!, lz * c], p = [h.x - (e.x + arm[0]), h.y + .5 * h.h - (e.y + arm[1]), h.z - (e.z + arm[2])], d = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
  if (d < free) return false; let f = p.map(v => (d < 1e-5 ? 0 : v / d) * (d - free)); const turn = arm[2] * f[0] - arm[0] * f[2], v = [e.vx, e.vy, e.vz];
  if (v[0] * f[0] + v[1] * f[1] + v[2] * f[2] >= 0) f = f.map(q => q * f32(.3)); l.spin += 10 * turn;
  e.vx += f[0] * .8 + (h.v[0] - v[0]) * .11; e.vy += f[1] * .2 + (h.v[1] - v[1]) * .11; e.vz += f[2] * .8 + (h.v[2] - v[2]) * .11; return true;
}

/** Entity.shearOffAllLeashConnections: срезать все поводки у моба — на нём и к нему */
export function snip(w: Mobs, e: Mob) { const l = held(w, center(of(e, [])), to => to === e.id); if (e.leash) l.push(e); if (!l.length) return false; for (const o of l) untie(w, o, true); w.env.noiseAt(e.x, e.y, e.z, 'item.shears.snip'); return true; }
/** Entity.interact: поводок в руке, отвязать, ножницы, присев — привязать своих к этому мобу. undefined — поводок ни при чём */
export function hitch(w: Mobs, e: Mob, item: string): 'fed' | 'sit' | 'shear' | undefined {
  const { env } = w, eye = env.eye(), p = env.player(); w.brain(e);
  if (eye < 1.5 && eye > 1 && e.age >= 0 && may(w, e)) { const h = of(e, []); let any = false; for (const o of held(w, center(h), to => to === 'me')) if (o !== e && reaches(w, o, h)) { tie(w, o, e.id); any = true; } if (any) { say(w, e, 'tied'); return 'sit'; } }
  if (item === 'shears') return snip(w, e) ? 'shear' : undefined;
  if (e.leash?.to === 'me') { untie(w, e, !env.rich()); say(w, e, 'untied'); return 'sit'; }
  if (item === 'lead' && p && reaches(w, e, of(p, []))) { untie(w, e, true); tie(w, e, 'me'); say(w, e, 'tied'); return 'fed'; }
}
/** нажали на забор (LeadItem.bindPlayerMobs) или на узел (LeashFenceKnotEntity.interact): свои — к забору; своих нет — отвязанных с узла берёт игрок */
export function fence(w: Mobs, c: number[]) {
  if (!FENCE.test(w.env.get(c[0], c[1], c[2]) ?? '')) return false; const h = knot(c), p = w.env.player(), tied = held(w, center(h), same(c)), eye = w.env.eye(); let any = false; if (!p) return false;
  const me = of(p, []); for (const o of held(w, tied.length ? center(me) : c.map(v => v + .5), to => to === 'me')) if (reaches(w, o, h)) { tie(w, o, c, tied[0]?.leash!.at ?? w.env.time()); any = true; }
  if (!any && !(eye < 1.5 && eye > 1)) for (const o of tied) if (reaches(w, o, me)) { tie(w, o, 'me'); any = true; }
  if (any) say(w, h, 'tied'); return any;
}
/** клиенту: кто на поводке и у кого */
export const leads = (list: Ent[]): [number, Leash['to']][] => (list as Mob[]).filter(o => o.kind === 'mob' && o.leash && !o.removed).map(o => [o.id, o.leash!.to]);

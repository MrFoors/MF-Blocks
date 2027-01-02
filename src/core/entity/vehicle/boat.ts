// Лодки и плоты (AbstractBoat, Boat, Raft, AbstractChestBoat, BoatItem): плавают, скользят по земле и льду, держат двоих (с сундуком — одного и 27 слотов).
// Живых, что задели пустую, сажают сами. Не живые: у нас они среди мобов (thing), как подушка, — их уже умеют бить, показывать, сохранять и на них садиться.
// Правит игрок: кнопки шлёт клиент, считает ядро (в игре — сам клиент, AbstractBoat.controlBoat)
// ponytail: поводка у лодок (четыре верёвки) нет; порталов нет
import type { Cart } from '../minecart.ts';
import { remains } from '../mob.ts';
import { mcos, msin } from '../../mth.ts';
import { info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import type { Container } from '../../world/containers.ts';
import { box, boxesNear, f32, fluidHeight, fluidPush, friction, move, nm, type Ent, type Get } from '../base.ts';
import { state, type Brain } from '../ai/brain.ts';
import type { Kind, Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { room } from '../steering.ts';

type Status = 'water' | 'under' | 'stream' | 'land' | 'air';
const WOODS = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'cherry', 'dark_oak', 'pale_oak', 'mangrove', 'poplar'];
export const BOAT = /_(boat|raft)$/, CHEST_BOAT = /_chest_(boat|raft)$/;
const W = 1.375, H = .5625, D = f32(Math.PI / 180), BUBBLES = 60, S = state(() => ({ now: null as Status | null, was: null as Status | null, /** сколько тиков под водой */ lost: 0, spin: 0, level: 0, rub: 0, lastVy: 0, over: false, down: false, bubble: 0, left: false, right: false, hurt: 0, side: 1 }));
/** CANNOT_BE_PUSHED_ONTO_BOATS */ const NO = /^(elder_guardian|cod|pufferfish|salmon|tropical_fish|dolphin|squid|glow_squid|tadpole|creaking|nautilus|zombie_nautilus|sulfur_cube)$/;
/** насколько ниже сиденья ноги (EntityType.ridingOffset) */
const LOWER: Record<string, number> = { zombie: .7, husk: .7, drowned: .7, zombie_villager: .7, zombified_piglin: .7, piglin: .7, piglin_brute: .7, skeleton: .7, stray: .7, bogged: .7, parched: .7, wither_skeleton: .875, evoker: .6, vindicator: .6, pillager: .6, illusioner: .6, phantom: .125, ghast: -.5, happy_ghast: -.5, allay: -.04, vex: -.04 };
/** у детёнышей — свои числа (BABY_DIMENSIONS) */ export const lower = (type: string, baby: boolean) => f32(!baby ? LOWER[type] ?? 0 : type === 'zombie_villager' ? .125 : type === 'happy_ghast' ? -.5 * .2375 : LOWER[type] ? .1875 : 0);
const hit = (a: number[], b: number[]) => [0, 1, 2].every(i => a[i] < b[i + 3] - 1e-7 && a[i + 3] > b[i] + 1e-7), at = (x: number, y: number, z: number) => [x - W / 2, y, z - W / 2, x + W / 2, y + H, z + W / 2];
const size = (e: Mob) => (e.rider ? 1 : 0) + (e.crew?.length ?? 0), room4 = (e: Mob) => CHEST_BOAT.test(e.type) ? 1 : 2;
/** где сидит i-й из n (getPassengerAttachmentPoint): вперёд от середины; сундук сзади */
export const seatShift = (type: string, i: number, n: number, animal = false) => f32(n > 1 ? f32(i ? -.6 : .2) + (animal ? f32(.2) : 0) : CHEST_BOAT.test(type) ? f32(.15) : 0);
export const seatHeight = (type: string) => f32(/_raft$/.test(type) ? f32(H) * f32(.8888889) : f32(H) / 3);
const crewOf = (w: Mobs, e: Mob) => { if (!e.crew?.length) return []; const l = e.crew.map(id => w.env.list.find(o => o.id === id && o.kind === 'mob' && !o.removed && (o as Mob).aboard === e.id) as Mob | undefined).filter(o => !!o); if (l.length !== e.crew.length) e.crew = l.map(o => o.id); return l; };
/** место седока и поворот вместе с лодкой (positionRider, clampRotation): животное вдвоём сидит боком */
function settle(w: Mobs, e: Mob, p: Mob) {
  const n = size(e), i = e.crew!.indexOf(p.id) + (e.rider ? 1 : 0), beast = w.kind(p).xp === 'animal', off = seatShift(e.type, i, n, beast), a = f32(-e.rot * D), low = lower(p.type, p.age < 0);
  p.x = e.x + off * msin(a); p.y = e.y + seatHeight(e.type) - low; p.z = e.z + off * mcos(a); p.fall = 0;
  if (p.type === 'breeze') return; const s = S(w.brain(e)), body = f32(e.rot + (beast && n === room4(e) ? p.id % 2 ? 270 : 90 : 0)), neck = w.kind(p).neck ?? 75, wrap = (d: number) => { d %= 360; return d >= 180 ? d - 360 : d < -180 ? d + 360 : d; };
  const head = f32(p.head + s.spin), d = f32(wrap(f32(body - head))); p.yaw = p.rot = body; p.head = f32(f32(head + d) - Math.max(-neck, Math.min(neck, d)));
}
/** сел сам (startRiding) */
export function board(w: Mobs, e: Mob | Cart, p: Mob) { p.aboard = e.id; p.leash = undefined; (e.crew ??= []).push(p.id); w.env.noise('entity_mount', [e.x, e.y, e.z], p); w.changed.add(p); if (e.kind === 'mob') w.changed.add(e); }
/** слез: у берега или на лодку (getDismountLocationForPassenger); лодки уже нет — на месте */
export function ashore(w: Mobs, p: Mob, e?: Mob) {
  p.aboard = undefined; p.shy = 60; if (e) { e.crew = e.crew?.filter(id => id !== p.id); w.changed.add(e); const to = land(w, e, p.rot, p.wide! * 2, [p.tall!]); [p.x, p.y, p.z] = to; w.env.noise('entity_dismount', [e.x, e.y, e.z], p); } p.path = []; w.changed.add(p);
}
function land(w: Mobs, e: Mob, yaw: number, wide: number, tall: number[]) {
  const far = (f32(f32(W) * f32(Math.SQRT2)) + wide + f32(1e-5)) / 2, a = f32(yaw * D), dx = -msin(a), dz = mcos(a), k = Math.max(Math.abs(dx), Math.abs(dz)), x = e.x + dx * far / k, z = e.z + dz * far / k, X = Math.floor(x), Y = Math.floor(e.y + H), Z = Math.floor(z);
  if (fluidOf(w.env.get(X, Y - 1, Z) ?? undefined)?.t !== 'water') for (const h of tall) for (const y of [Y, Y - 1]) { const p = room(w, X, y, Z, h, [x, z], wide); if (p) return p; }
  return [e.x, e.y + H, e.z];
}
const eject = (w: Mobs, e: Mob) => { for (const p of crewOf(w, e).reverse()) ashore(w, p, e); w.unride(e); };

/** во что она упирается (canVehicleCollide): живые, вагонетки и другие лодки — кроме своих седоков */
export function hulls(w: Mobs, e: Ent): number[][] | null {
  const m = e as Mob, own = e.kind === 'mob' && BOAT.test(m.type), out: number[][] = [];
  if (!own) { for (const b of w.fleet) if (b !== m && !b.removed && m.aboard !== b.id && near(b, e)) out.push(box(b)); return out; }
  for (const o of w.env.list) if (o !== e && !o.removed && near(o, e) && (o as Mob).aboard !== e.id && shoves(w, o)) out.push(box(o));
  const p = w.ghost ? null : w.env.player(); if (p && !m.rider) out.push(box(p)); return out;
}
const near = (o: Ent, e: Ent) => Math.abs(o.x - e.x) < 12 && Math.abs(o.z - e.z) < 12 && Math.abs(o.y - e.y) < 24;
/** isPushable */
export const shoves = (w: Mobs, o: Ent) => { if (o.kind !== 'mob') return o.kind === 'minecart'; const m = w.kind(o as Mob); return (o as Mob).hp > 0 && !(o as Mob).sunk && !m.airy && (!m.thing || !!m.boat); };
const free = (w: Mobs, e: Mob | null, b: number[]) => !boxesNear(w.env.get, w.env.minY, b, [0, 0, 0]).some(q => hit(q, b)) && !w.env.list.some(o => o !== e && !o.removed && (!e || (o as Mob).aboard !== e.id) && shoves(w, o) && hit(box(o), b)) && !(!w.ghost && !e?.rider && w.env.player() && hit(box(w.env.player()!), b));

/** первая вода или лава на луче (ClipContext.Fluid.ANY): точка; ponytail: луч идёт шагами по 0.02 блока */
export function surface(get: Get, o: number[], d: number[], far: number): number[] | null {
  let last = ''; for (let t = 0; t <= far; t += .02) {
    const c = o.map((v, i) => Math.floor(v + d[i] * t)), k = c.join(); if (k === last) continue; last = k; const f = fluidOf(get(c[0], c[1], c[2]) ?? undefined); if (!f) continue;
    const hi = [c[0] + 1, c[1] + fluidHeight(get, c[0], c[1], c[2], f), c[2] + 1]; let a = 0, b = far; for (let i = 0; i < 3; i++) { if (Math.abs(d[i]) < 1e-9) { if (o[i] < c[i] || o[i] > hi[i]) b = -1; continue; } const p = (c[i] - o[i]) / d[i], q = (hi[i] - o[i]) / d[i]; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); }
    if (a <= b) return o.map((v, i) => v + d[i] * a);
  } return null;
}
/** BoatItem.use: спустить в точку; занято — null */
export function launch(w: Mobs, type: string, x: number, y: number, z: number, yaw: number): Mob | null { return BOAT.test(type) && free(w, null, at(x, y, z)) ? w.spawn(type, x, y, z, yaw) : null; }
/** BoatDispenseItemBehavior: на воду перед раздатчиком или под этой клеткой; иначе — предметом */
export function dispenseBoat(w: Mobs, x: number, y: number, z: number, d: number[], type: string) {
  const c = [x + d[0], y + d[1], z + d[2]], out = .5625 + W / 2, water = (q: number[]) => fluidOf(w.env.get(q[0], q[1], q[2]) ?? undefined)?.t === 'water', up = water(c) ? 1 : !w.env.get(c[0], c[1], c[2]) && water([c[0], c[1] - 1, c[2]]) ? 0 : -1; if (up < 0) return false;
  w.spawn(type, x + .5 + d[0] * out, y + .5 + d[1] * f32(1.125) + up, z + .5 + d[2] * out, d[0] ? d[0] > 0 ? 270 : 90 : d[2] < 0 ? 180 : 0); return true;
}

const height = (get: Get, x: number, y: number, z: number) => { const f = fluidOf(get(x, y, z) ?? undefined); return f?.t === 'water' ? { h: fluidHeight(get, x, y, z, f), src: f.src } : null; };
function statusOf(e: Mob, get: Get, minY: number, s: ReturnType<typeof S>): Status {
  const b = box(e), x0 = Math.floor(b[0]), x1 = Math.ceil(b[3]), z0 = Math.floor(b[2]), z1 = Math.ceil(b[5]), top = b[4] + .001; let under = false;
  for (let x = x0; x < x1; x++) for (let y = Math.floor(b[4]); y < Math.ceil(top); y++) for (let z = z0; z < z1; z++) { const f = height(get, x, y, z); if (f && top < f32(y + f.h)) { if (!f.src) { s.level = b[4]; return 'stream'; } under = true; } }
  if (under) { s.level = b[4]; return 'under'; }
  let wet = false; s.level = -Infinity; for (let x = x0; x < x1; x++) for (let y = Math.floor(b[1]); y < Math.ceil(b[1] + .001); y++) for (let z = z0; z < z1; z++) { const f = height(get, x, y, z); if (f) { const h = f32(y + f.h); s.level = Math.max(h, s.level); wet ||= b[1] < h; } }
  if (wet) return 'water';
  // getGroundFriction: среднее по блокам под дном
  const under1 = [b[0], b[1] - .001, b[2], b[3], b[1], b[5]], X0 = Math.floor(b[0]) - 1, X1 = Math.ceil(b[3]) + 1, Y0 = Math.floor(under1[1]) - 1, Y1 = Math.ceil(b[1]) + 1, Z0 = Math.floor(b[2]) - 1, Z1 = Math.ceil(b[5]) + 1; let sum = 0, n = 0;
  for (let x = X0; x < X1; x++) for (let z = Z0; z < Z1; z++) { const edge = +(x === X0 || x === X1 - 1) + +(z === Z0 || z === Z1 - 1); if (edge === 2) continue;
    for (let y = Y0; y < Y1; y++) { if (edge && (y === Y0 || y === Y1 - 1)) continue; const t = y < minY ? undefined : get(x, y, z), l = y < minY ? [[-.5, -.5, -.5, .5, .5, .5]] : t && nm(t) !== 'lily_pad' ? info(t)?.collision ?? [] : []; if (l.some(c => hit([x + .5 + c[0], y + .5 + c[1], z + .5 + c[2], x + .5 + c[3], y + .5 + c[4], z + .5 + c[5]], under1))) { sum = f32(sum + f32(friction(t))); n++; } } }
  if (n && sum > 0) { s.rub = f32(sum / n); return 'land'; } return 'air';
}
/** getWaterLevelAbove */
function levelAbove(e: Mob, get: Get, lastVy: number) {
  const b = box(e), y1 = Math.ceil(b[4] - lastVy);
  for (let y = Math.floor(b[4]); y < y1; y++) { let h = 0; full: for (let x = Math.floor(b[0]); x < Math.ceil(b[3]); x++) for (let z = Math.floor(b[2]); z < Math.ceil(b[5]); z++) { h = Math.max(h, height(get, x, y, z)?.h ?? 0); if (h >= 1) break full; } if (h < 1) return f32(y + h); }
  return y1 + 1;
}
function float(w: Mobs, e: Mob, s: ReturnType<typeof S>) {
  const G = .04; let v = -G, lift = 0, k = f32(.05);
  if (s.was === 'air' && s.now !== 'air' && s.now !== 'land') {
    s.level = e.y + H; const y = levelAbove(e, w.env.get, s.lastVy) - H + .101;
    if (free(w, e, box(e).map((q, i) => i % 3 === 1 ? q + (y - e.y) : q))) { e.y = y; e.vy = 0; s.lastVy = 0; } s.now = 'water'; return;
  }
  if (s.now === 'water') { lift = (s.level - e.y) / H; k = f32(.9); } else if (s.now === 'stream') { v = -7e-4; k = f32(.9); } else if (s.now === 'under') { lift = f32(.01); k = f32(.45); } else if (s.now === 'air') k = f32(.9); else if (s.now === 'land') { k = s.rub; if (e.rider) s.rub = f32(s.rub / 2); }
  e.vx *= k; e.vy += v; e.vz *= k; s.spin = f32(s.spin * k); if (lift > 0) e.vy = (e.vy + lift * (G / .65)) * .75;
}
function control(e: Mob, s: ReturnType<typeof S>) {
  const r = e.rider!, L = r.side > .3, R = r.side < -.3, up = r.fwd > .3, down = r.fwd < -.3; let a = 0; if (L) s.spin = f32(s.spin - 1); if (R) s.spin = f32(s.spin + 1); if (R !== L && !up && !down) a = f32(a + f32(.005));
  e.rot = e.yaw = e.head = f32(e.rot + s.spin); if (up) a = f32(a + f32(.04)); if (down) a = f32(a - f32(.005)); e.vx += f32(msin(f32(-e.rot * D)) * a); e.vz += f32(mcos(f32(e.rot * D)) * a); s.left = R && !L || up; s.right = L && !R || up;
}
/** Entity.push: разошлись в стороны; кто везёт — не сдвинется */
function nudge(e: Mob, o: Ent) {
  if (BOAT.test((o as Mob).type) ? o.y >= e.y + H : o.y > e.y) return; let x = o.x - e.x, z = o.z - e.z, d = Math.max(Math.abs(x), Math.abs(z)); if (d < f32(.01)) return; d = Math.sqrt(d); x /= d; z /= d; const k = Math.min(1, 1 / d); x = x * k * f32(.05); z = z * k * f32(.05);
  if (!size(e)) { e.vx -= x; e.vz -= z; } if (o.kind !== 'player' && !(o as Mob).rider && !(o as Mob).crew?.length) { o.vx += x; o.vz += z; }
}
function tick(w: Mobs, e: Mob, b: Brain) {
  const s = S(b); if (s.lost >= 60) eject(w, e);
  if (!e.rider) s.left = s.right = false; float(w, e, s); if (e.rider) control(e, s);
  e.path = []; move(e, w.env.get, w.env.minY, .04); s.lastVy = e.vy;
  for (let i = 0; i < 2; i++) { w.touch(e); if (!e.removed && fluidPush(e, w.env.get, false).lava > 0) { e.fire = 300; w.hurt(e, 4); } if (e.removed) return; } // applyEffectsFromBlocks — у неё дважды; лава сжигает сразу
  if (!s.over) s.bubble = 0; if (s.bubble > 0) { if (--s.bubble === 0) { if (s.down) { eject(w, e); e.vy -= .7; } else e.vy = .6; } s.over = false; }
  const q = box(e).map((v, i) => i % 3 === 1 ? v + (i < 3 ? f32(.01) : -f32(.01)) : v + (i < 3 ? -f32(.2) : f32(.2))), taken = !!e.rider;
  for (const o of [...w.env.list]) { if (o === e || o.removed || !shoves(w, o) || !hit(box(o), q) || (o as Mob).aboard === e.id) continue; const p = o as Mob;
    if (!taken && o.kind === 'mob' && size(e) < room4(e) && p.aboard === undefined && !p.crew?.length && p.wide! * 2 < W && !w.kind(p).thing && !NO.test(p.type)) { if (!p.shy && !p.rider && !w.dunked(e)) board(w, e, p); } else nudge(e, o); }
  const p = w.ghost || e.rider ? null : w.env.player(); if (p && hit(box(p), q)) { nudge(e, p); nudge(e, p); } // и сам игрок толкает её в свой тик
  for (const p of crewOf(w, e)) { p.tickCount++; p.vx = p.vy = p.vz = 0; w.tick(p); if (!p.removed && p.aboard === e.id) settle(w, e, p); w.sync(p); } // rideTick
}
/** сломали: предмет; груз и седоков отпускает gone */
function wreck(w: Brain['env'], e: Mob, item: boolean) { if (item && remains(w)) w.drop(e, 0, e.type, 1); w.remove(e); w.noise('entity_die', [e.x, e.y, e.z], e); }

const boat = (type: string): Kind => ({
  w: W, h: H, eye: H, hp: 1, quiet: 1e9, mute: true, loot: [], xp: 0, speed: 0, step: 0, swims: false, noFall: true, thing: true, silent: true, boat: true, goals: () => {}, still: () => true, seat: seatHeight(type),
  begin: (w, e, b) => { const s = S(b); w.fleet.add(e); s.was = s.now; s.now = statusOf(e, w.env.get, w.env.minY, s); s.lost = s.now === 'under' || s.now === 'stream' ? s.lost + 1 : 0; if (s.hurt > 0) s.hurt--; if (e.harm) e.harm = Math.max(0, f32(e.harm - 1)); if (e.shy) e.shy--; },
  drives: tick, exit: (w, e) => land(w, e, e.rider?.yaw ?? e.rot, f32(.6), [1.8, 1.5, .6]),
  /** VehicleEntity.hurtServer: урон × 10 копится, больше 40 — сломана; от творческого игрока — сразу и без предмета */
  hurt: (e, by, b, _harm, dmg) => { if (e.removed) return false; const s = S(b), rich = !!by.player && !by.shot && b.env.rich(); s.side = -s.side; s.hurt = 10; e.harm = f32(f32(e.harm ?? 0) + f32(dmg * 10)); b.env.noise('entity_damage', [e.x, e.y, e.z], e); if (rich || e.harm > 40) wreck(b.env, e, !rich); return true; },
  gone: (w, e) => { w.fleet.delete(e); for (const p of crewOf(w, e)) { p.aboard = undefined; p.shy = 60; p.y = Math.max(p.y, e.y); p.path = []; w.changed.add(p); } for (const it of (e.cont as Container | undefined)?.Items ?? []) if (it.count > 0) w.env.toss({ ...it } as any, [e.x, e.y, e.z], 10); e.cont = undefined; e.crew = undefined; }, // ponytail: стопки — одной кучкой, как у вагонеток
  use: (w, e, _item, b) => { if (e.rider || size(e) >= room4(e) || S(b).lost >= 60 || w.dunked(e)) return null; w.env.noise('entity_mount', [e.x, e.y, e.z]); return 'ride'; },
  over: (e, b, down) => { const s = S(b); s.over = true; s.down = down; if (!s.bubble) s.bubble = BUBBLES; },
  /** 4, 8 — вёсла; 16 — мест нет; 32 — качается в другую сторону; 64 — на земле; 128 — под водой; 256 — правит игрок; 512 — на пузырьках; дальше — сколько ещё качаться (4 бита) и насколько сильно */
  act: (e, b) => { const s = S(b), u = s.now === 'under' || s.now === 'stream'; return (s.left ? 4 : 0) | (s.right ? 8 : 0) | (size(e) >= room4(e) ? 16 : 0) | (s.side < 0 ? 32 : 0) | (s.now === 'land' ? 64 : 0) | (u ? 128 : 0) | (e.rider ? 256 : 0) | (s.bubble > 0 ? 512 : 0) | s.hurt << 10 | Math.min(127, Math.ceil(e.harm ?? 0)) << 14; },
});
export const boats: Record<string, Kind> = Object.fromEntries([...WOODS.flatMap(n => [n + '_boat', n + '_chest_boat']), 'bamboo_raft', 'bamboo_chest_raft'].map(n => [n, boat(n)]));

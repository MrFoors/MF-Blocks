// Общее у сущностей ядра (Э7): один список в порядке появления (ServerLevel тикает сущности по очереди), движение со столкновениями
// (Entity.move: коробки блоков из игры, сначала Y, потом бо́льшая из X/Z; отскок по данным игры — слизь, кровать), опорный блок
// (трение, замедление — на нём), блоки, через которые прошла сущность (паутина, рыхлый снег, воронка).
// Координаты — как в игре: клетка x занимает [x, x + 1), сущность — центр по x и z, низ по y.
import { fastStride } from './ai/pathFast.ts';
import { CROWD, bodyFast } from './bodyFast.ts';
import { info, sturdy } from '../world/game.ts';
import { fluidOf, lava, type Fl } from '../world/fluid.ts';
import { BLOCK_PHYS, FLUID_BLOCKING, NO_BOUNCE } from '../world/gen/items.ts';
import { mcos, msin } from '../mth.ts';

export const f32 = Math.fround;
export const DRAG = f32(.98); // getAirDrag: 0.98F
const NAME = /^minecraft:([^\[]+)/;
const NAMES = new Map<string, string>(); // состояний немного, а спрашивают имя сотни раз за тик
export const nm = (s: string | null | undefined) => { if (!s) return ''; let n = NAMES.get(s); if (n === undefined) { if (NAMES.size > 100000) NAMES.clear(); NAMES.set(s, n = NAME.exec(s)?.[1] ?? ''); } return n; };
const NOBOUNCE = new Set(NO_BOUNCE);
/** трение блока (Block.getFriction): обычный — 0.6, лёд — 0.98, синий лёд — 0.989, слизь — 0.8 */
export const friction = (s: string | null | undefined) => BLOCK_PHYS[nm(s)]?.[0] ?? f32(.6);
export const speedFactor = (s: string | null | undefined) => BLOCK_PHYS[nm(s)]?.[1] ?? 1;
const bounce = (s: string | null | undefined) => BLOCK_PHYS[nm(s)]?.[3] ?? 0;

export type Get = ((x: number, y: number, z: number) => string | null | undefined) & { /** мир за этой функцией: менялся ли он (World.ver, revOf) */ w?: { ver: number, revOf: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => number } };
export type Ent = {
  /** horizontalCollision: последний сдвиг упёрся вбок */
  hcol?: boolean, /** прошёл вбок за последний move() — и когда уперся и место не сменил (clippedMovement) */ went?: number, /** высота игрока: присел, ползёт — ниже */ tall?: number, /** полширины моба — у каждого своя */ wide?: number, /** на какую ступеньку поднимается (maxUpStep: мобы 0.6) */ step?: number,
  id: number, kind: 'falling' | 'item' | 'tnt' | 'minecart' | 'bottle' | 'xp' | 'arrow' | 'hook' | 'player' | 'mob', x: number, y: number, z: number, vx: number, vy: number, vz: number,
  xo: number, yo: number, zo: number, tickCount: number, removed: boolean, onGround: boolean,
  /** опорный блок (mainSupportingBlockPos), null — нет */
  support: [number, number, number] | null, /** на земле, а опоры не нашлось (onGroundNoBlocks) */ ledge?: boolean,
  /** застрял (паутина, рыхлый снег): следующий шаг умножается на это (Entity.makeStuckInBlock) */
  stuck?: number[], /** замёрз: сколько тиков, до 140; насколько от этого медленнее (LivingEntity.tryAddFrost); был в рыхлом снегу в этот тик, в прошлый */ frost?: number, chill?: number, snowed?: boolean, wasSnowed?: boolean,
  /** серный куб с блоком внутри: отскок (BOUNCINESS), во сколько раз сильнее трение о землю (FRICTION_MODIFIER), трение воздуха (getAirDrag) */
  bounce?: number, slip?: number, drag?: number, /** не поддаётся взрыву, 0…1 (EXPLOSION_KNOCKBACK_RESISTANCE) */ firm?: number,
  /** путь за тик (для блоков, через которые прошла) */
  path: number[][],
  /** участок 16³, в котором сущность числится, и когда она в него попала (порядок внутри участка) */
  sec?: string, secSeq?: number, /** участок числом — чтобы не складывать строку каждый тик */ secN?: number, /** своя коробка относительно места (открытый шалкер) */ hull?: number[],
  /** сдвиг поршнями за тик pdT по осям (limitPistonMovement) */
  /** noPhysics: застрял в блоке (ItemEntity) — толчки поршня без столкновений */
  noPhys?: boolean
  pd?: number[], pdT?: number,
  /** место в таблице координат (seat) */ slot?: number,
};
let SEQ = 0;
/** где мобы — плотной таблицей x, z: в тесном загоне каждый ищет соседей среди сотен, и читать координаты у самих мобов вчетверо дольше. Место в таблице — e.slot; его обновляет secTouch, а его зовёт всякий, кто двигает сущность */
export let SPOTS: Float64Array = new Float64Array(1024), WIDE: Float64Array = new Float64Array(512); export let WHO: Ent[] = [];
export function seat(l: Ent[]) { WHO = l; const R = bodyFast(); if (R && l.length <= CROWD) { SPOTS = R.spots; WIDE = R.wide; } else if (SPOTS.length < l.length * 2 || R && SPOTS === R.spots) { SPOTS = new Float64Array(l.length * 4); WIDE = new Float64Array(l.length * 2); }
  for (let i = 0; i < l.length; i++) { const e = l[i]; e.slot = i; SPOTS[i * 2] = e.x; SPOTS[i * 2 + 1] = e.z; WIDE[i] = e.wide!; } }
/** EntitySectionStorage: сущность числится в участке своей клетки; перешла в другой — встаёт в его конец */
export function secTouch(e: Ent) {
  const i = e.slot; if (i !== undefined && WHO[i] === e) { SPOTS[i * 2] = e.x; SPOTS[i * 2 + 1] = e.z; WIDE[i] = e.wide!; } else if (e.kind === 'mob') WHO = []; // новый — собрать заново: один пропал, другой появился, а длина списка та же
  const X = Math.floor(e.x), Y = Math.floor(e.y), Z = Math.floor(e.z);
  const n = (((X >> 4) + 2097152) * 4194304 + (Z >> 4) + 2097152) * 1024 + ((Y >> 4) & 1023); if (e.secN === n && e.sec !== undefined) return; e.secN = n;
  const k = (X >> 4) + ',' + (Y >> 4) + ',' + (Z >> 4); if (e.sec !== k) { e.sec = k; e.secSeq = SEQ++; }
}
/** Level.getEntities: порядок игры — участки по x; при одном x — по упакованному номеру участка (SectionPos.asLong: сначала z,
 *  потом y, оба как числа без знака — отрицательные после положительных); внутри участка — кто раньше в него попал */
export function entityOrder<T extends Ent>(list: T[]): T[] {
  for (const e of list) if (e.sec === undefined) secTouch(e); if (list.length < 2) return list.slice();
  const key = (e: Ent) => { const [x, y, z] = e.sec!.split(',').map(Number); return [x, (z & 0x3fffff), (y & 0xfffff)]; };
  return list.map(e => [e, key(e)] as const).sort(([p, a], [q, b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || p.secSeq! - q.secSeq!).map(([e]) => e);
}
/** половина ширины и высота (EntityType: предмет 0.25 × 0.25, падающий блок и TNT 0.98 × 0.98, вагонетка 0.98 × 0.7 — у TNT и вагонетки во float, как в игре) */
export const SIZE: Record<Ent['kind'], readonly [number, number]> = { falling: [.49, .98], item: [.125, .25], tnt: [f32(.98) / 2, f32(.98)], minecart: [f32(.98) / 2, f32(.7)], bottle: [.125, .25], xp: [.25, .5], arrow: [.25, .5], hook: [.125, .25], player: [.3, 1.8], mob: [.3, 1.8] };

/** ниже дна мира на 64 блока (Entity.checkBelowWorld): обычный мир — −128, Незер и Край — −64 */ export const ABYSS = 64;
/** коробки столкновений блоков вокруг (в координатах игры); ниже minY — пол редактора */
/** движущиеся блоки поршня: форма клетки (в долях, от её угла) — задаёт ядро; noclip — направление толчка поршнем сейчас */
/** solids — коробки сущностей, в которые упирается движущаяся (getEntityCollisions: вагонетка — в толкаемые сущности) */
export const MOVING: { at: ((x: number, y: number, z: number) => number[][] | null) | null, noclip: string | null, solids: number[][] | null, /** лодки, в которые упрётся эта сущность */ hulls: ((e: Ent) => number[][] | null) | null, /** едет ли сейчас хоть один блок */ any: (() => boolean) | null, /** ниже дна — пол редактора; нет — бездна (одиночный мир) */ floor: boolean } = { floor: true, at: null, noclip: null, solids: null, hulls: null, any: null };
const still = () => !MOVING.at || !!MOVING.any && !MOVING.any();
export function boxesNear(get: Get, minY: number, a: number[], m: number[]) {
  const out: number[][] = [], x0 = Math.floor(Math.min(a[0], a[0] + m[0])) - 1, x1 = Math.floor(Math.max(a[3], a[3] + m[0])) + 1;
  const y0 = Math.floor(Math.min(a[1], a[1] + m[1])) - 1, y1 = Math.floor(Math.max(a[4], a[4] + m[1])) + 1;
  const z0 = Math.floor(Math.min(a[2], a[2] + m[2])) - 1, z1 = Math.floor(Math.max(a[5], a[5] + m[2])) + 1;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    if (y < minY) { if (MOVING.floor) out.push([x, y, z, x + 1, y + 1, z + 1, x, y, z]); continue; }
    if (MOVING.at) { const mb = MOVING.at(x, y, z); if (mb) { for (const b of mb) out.push([x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5], x, y, z]); continue; } } // движущийся блок — форма по прогрессу (в мире уже стоит конечный)
    const s = get(x, y, z); if (!s) continue;
    const c = info(s)?.collision; if (!c) continue;
    for (const b of c) out.push([x + .5 + b[0], y + .5 + b[1], z + .5 + b[2], x + .5 + b[3], y + .5 + b[4], z + .5 + b[5], x, y, z]);
  }
  return out;
}
/** что есть в клетках вокруг: жидкость; то, что действует на того, кто внутри (огонь, паутина, плиты…); по чему лезут; яйца черепахи */
export const HAS = { fluid: 1, acts: 2, climb: 4, eggs: 8, ore: 16, snow: 32, /** посевы: их топчет разоритель */ crop: 64 };
export const CROP = /^(wheat|carrots|potatoes|beetroots|torchflower_crop|pitcher_crop)$/;
/** блоки, которые что-то делают с тем, кто в них зашёл (applyEffectsFromBlocks): новый такой блок — сюда же, иначе моб его не заметит */
const ACTS = /^(fire|soul_fire|cobweb|powder_snow|lily_pad|bubble_column|cactus|tripwire|sweet_berry_bush|wither_rose|honey_block|\w+_pressure_plate)$/;
export const LADDER = /^(ladder|vine|scaffolding|weeping_vines(_plant)?|twisting_vines(_plant)?|cave_vines(_plant)?)$/;
const MARKS = new Map<string, number>();
const marks = (s: string) => { let n = MARKS.get(s); if (n === undefined) { const t = nm(s); if (MARKS.size > 100000) MARKS.clear(); MARKS.set(s, n = (fluidOf(s) ? HAS.fluid : 0) | (ACTS.test(t) ? HAS.acts : 0) | (LADDER.test(t) ? HAS.climb : 0) | (t === 'turtle_egg' ? HAS.eggs : 0) | (t.endsWith('redstone_ore') ? HAS.ore : 0) | (t === 'powder_snow' ? HAS.snow : 0) | (CROP.test(t) ? HAS.crop : 0)); } return n; };
export type Around = { get: Get, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, ver: number, sum: number, /** коробки столкновений — читать, не менять */ boxes: number[][], has: number, /** где стояла и какой была, когда смотрели */ px: number, py: number, pz: number, pw?: number, ph?: number, /** глаза в стене? — на какой они высоте и ответ */ eye?: number, wall?: boolean, /** стоял на месте: где, с какой скоростью вниз и что из этого вышло (move) */ stood?: { x: number, y: number, z: number, m: number, bounce?: number, drag?: number, vy: number, support: [number, number, number] } };
const AROUND = Symbol('вокруг'); type Knows = Ent & { [AROUND]?: Around }; // символ: в сохранение и сообщения не попадает
/** клетки вокруг сущности (на клетку шире её коробки) — один обход на всё: столкновения, жидкость, что внутри. Пока она в тех же клетках и блоки те же —
 *  прошлый ответ. null — запомнить нельзя: едет поршень или мир не говорит, менялся ли */
export function aroundOf(e: Ent, get: Get, minY: number): Around | null {
  const w = get.w; if (!w || !still()) return null; let a = (e as Knows)[AROUND]; if (a && a.get === get && a.ver === w.ver && a.px === e.x && a.py === e.y && a.pz === e.z && a.pw === e.wide && a.ph === e.tall) return a; // спрашивают по восемь раз за тик
  const [h, ht] = dims(e), x0 = Math.floor(e.x - h) - 1, y0 = Math.floor(e.y - .1) - 1, z0 = Math.floor(e.z - h) - 1, x1 = Math.floor(e.x + h) + 1, y1 = Math.floor(e.y + ht) + 1, z1 = Math.floor(e.z + h) + 1;
  if (a) { a.px = e.x; a.py = e.y; a.pz = e.z; a.pw = e.wide; a.ph = e.tall; a.eye = undefined; }
  if (a && a.get === get && a.x0 === x0 && a.y0 === y0 && a.z0 === z0 && a.x1 === x1 && a.y1 === y1 && a.z1 === z1) { if (a.ver === w.ver) return a; const sum = w.revOf(x0, y0, z0, x1, y1, z1); a.ver = w.ver; if (a.sum === sum) return a; }
  const boxes: number[][] = []; let has = 0;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    if (y < minY) { if (MOVING.floor) boxes.push([x, y, z, x + 1, y + 1, z + 1, x, y, z]); if (y < minY - 1) continue; }
    const s = get(x, y, z); if (!s) continue; has |= marks(s); if (y < minY) continue;
    const c = info(s)?.collision; if (c) for (const b of c) boxes.push([x + .5 + b[0], y + .5 + b[1], z + .5 + b[2], x + .5 + b[3], y + .5 + b[4], z + .5 + b[5], x, y, z]);
  }
  return (e as Knows)[AROUND] = { get, x0, y0, z0, x1, y1, z1, ver: w.ver, sum: w.revOf(x0, y0, z0, x1, y1, z1), boxes, has, px: e.x, py: e.y, pz: e.z, pw: e.wide, ph: e.tall };
}
/** boxesNear для сущности: всё нужное уже вокруг неё — готовый список (в нём может быть и лишнее: кто спрашивает, всё равно проверяет, задело ли). Не менять! */
function boxesAt(e: Ent, get: Get, minY: number, a: number[], m: number[]) {
  const n = aroundOf(e, get, minY); if (n && Math.floor(Math.min(a[0], a[0] + m[0])) - 1 >= n.x0 && Math.floor(Math.max(a[3], a[3] + m[0])) + 1 <= n.x1 && Math.floor(Math.min(a[1], a[1] + m[1])) - 1 >= n.y0 && Math.floor(Math.max(a[4], a[4] + m[1])) + 1 <= n.y1
    && Math.floor(Math.min(a[2], a[2] + m[2])) - 1 >= n.z0 && Math.floor(Math.max(a[5], a[5] + m[2])) + 1 <= n.z1) return n.boxes;
  return boxesNear(get, minY, a, m);
}
/** упрётся ли взгляд из a в b в блок. Только клетки вдоль луча: форма не выходит из своей клетки дальше чем на 1/4 (рука поршня), вверх — на 1/2 (забор) */
export function blind(get: Get, minY: number, a: number[], b: number[]) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], p = [a[0] + d[0] * .001, a[1] + d[1] * .001, a[2] + d[2] * .001], wall = (c: number[]) => !!clipBox(c, a, b) || c[0] <= p[0] && p[0] < c[3] && c[1] <= p[1] && p[1] < c[4] && c[2] <= p[2] && p[2] < c[5]; // глаза внутри блока (вредина в стене) — ничего не видит
  if (!still()) return boxesNear(get, minY, [...a, ...a], d).some(wall);
  const E = .26, lo = (i: number, s: number, t: number) => Math.min(a[i] + d[i] * s, a[i] + d[i] * t), hi = (i: number, s: number, t: number) => Math.max(a[i] + d[i] * s, a[i] + d[i] * t);
  /** часть луча (доли s…t) в полосе клетки c по оси i */
  const cut = (i: number, c: number, s: number, t: number): [number, number] => { if (Math.abs(d[i]) < 1e-9) return [s, t]; const u = (c - E - a[i]) / d[i], v = (c + 1 + E - a[i]) / d[i]; return [Math.max(s, Math.min(u, v)), Math.min(t, Math.max(u, v))]; };
  for (let x = Math.floor(lo(0, 0, 1) - E), X = Math.floor(hi(0, 0, 1) + E); x <= X; x++) { const [s, t] = cut(0, x, 0, 1); if (s > t) continue;
    for (let z = Math.floor(lo(2, s, t) - E), Z = Math.floor(hi(2, s, t) + E); z <= Z; z++) { const [q, r] = cut(2, z, s, t); if (q > r) continue;
      for (let y = Math.floor(lo(1, q, r) - .51), Y = Math.floor(hi(1, q, r) + E); y <= Y; y++) {
        if (y < minY) { if (wall([x, y, z, x + 1, y + 1, z + 1])) return true; continue; }
        const st = get(x, y, z), c = st ? info(st)?.collision : null; if (c) for (const o of c) if (wall([x + .5 + o[0], y + .5 + o[1], z + .5 + o[2], x + .5 + o[3], y + .5 + o[4], z + .5 + o[5]])) return true;
      } } }
  return false;
}
/** Shapes.collide по одной оси: коробки, что пересекаются по двум другим */
function clip(boxes: number[][], a: number[], ax: number, d: number) {
  if (Math.abs(d) < 1e-7) return 0;
  const o1 = (ax + 1) % 3, o2 = (ax + 2) % 3;
  for (const b of boxes) {
    if (b[o1 + 3] <= a[o1] + 1e-7 || b[o1] >= a[o1 + 3] - 1e-7 || b[o2 + 3] <= a[o2] + 1e-7 || b[o2] >= a[o2 + 3] - 1e-7) continue;
    if (d > 0 && b[ax] >= a[ax + 3] - 1e-7) d = Math.min(d, b[ax] - a[ax + 3]);
    else if (d < 0 && b[ax + 3] <= a[ax] + 1e-7) d = Math.max(d, b[ax + 3] - a[ax]);
  }
  return d;
}
/** полширины и высота сущности */
export const dims = (e: Ent): readonly [number, number] => [e.wide ?? SIZE[e.kind][0], e.tall ?? SIZE[e.kind][1]];
export const box = (e: Ent): number[] => { if (e.hull) return e.hull.map((v, i) => v + (i % 3 === 0 ? e.x : i % 3 === 1 ? e.y : e.z)); const [h, ht] = dims(e); return [e.x - h, e.y, e.z - h, e.x + h, e.y + ht, e.z + h]; };

/** CollisionGetter.findFreePosition: ближайшая к c середина, где коробка size (ширина, высота) ничего не задевает; искать — в пределах room (в ширину и в высоту) */
export function freePosition(get: Get, minY: number, c: number[], room: number[], size: number[], /** к чему ближе: нет — к середине */ near = c): number[] | null {
  const R = [room[0], room[1], room[0]], Z = [size[0], size[1], size[0]], lo = c.map((v, i) => v - R[i] / 2), hi = c.map((v, i) => v + R[i] / 2);
  const bad = boxesNear(get, minY, [...lo.map((v, i) => v - Z[i]), ...hi.map((v, i) => v + Z[i])], [0, 0, 0]).map(b => b.slice(0, 6).map((v, i) => i < 3 ? v - Z[i] / 2 : v + Z[i - 3] / 2));
  const cuts = [0, 1, 2].map(i => [...new Set([lo[i], hi[i], ...bad.flatMap(b => [b[i], b[i + 3]]).filter(v => v > lo[i] && v < hi[i])])].sort((p, q) => p - q)); let best: number[] | null = null, d = Infinity;
  for (let x = 1; x < cuts[0].length; x++) for (let y = 1; y < cuts[1].length; y++) for (let z = 1; z < cuts[2].length; z++) {
    const a = [cuts[0][x - 1], cuts[1][y - 1], cuts[2][z - 1]], b = [cuts[0][x], cuts[1][y], cuts[2][z]], m = a.map((v, i) => (v + b[i]) / 2); if (a.some((v, i) => b[i] - v < 1e-7) || bad.some(q => m.every((v, i) => v > q[i] && v < q[i + 3]))) continue;
    const p = near.map((v, i) => Math.max(a[i], Math.min(b[i], v))), n = (p[0] - near[0]) ** 2 + (p[1] - near[1]) ** 2 + (p[2] - near[2]) ** 2; if (n < d) { d = n; best = p; }
  }
  return best;
}

/** refreshDimensions: стал другой высоты; вырос в тесноте — сдвигается (fudgePositionAfterSizeChange) */
export function stretch(w: { get: Get, minY: number }, e: Ent, H: number) {
  const h = e.tall!, W = e.wide! * 2; e.tall = H; if (H <= h) return; const p = freePosition(w.get, w.minY, [e.x, e.y + h / 2, e.z], [1e-6, f32(H - h) + 1e-6], [W, H]); if (p) { e.x = p[0]; e.y = p[1] - H / 2; e.z = p[2]; secTouch(e); }
}

/** Level.findSupportingBlock: блок под сущностью (коробка на 1e-6 ниже), ближайший к ней по центру */
function findSupport(boxes: number[][], a: number[], e: Ent): [number, number, number] | null {
  const t = [a[0], a[1] - 1e-6, a[2], a[3], a[1], a[5]]; let best: [number, number, number] | null = null, bd = Infinity;
  for (const b of boxes) {
    if (!(b[0] < t[3] && b[3] > t[0] && b[1] < t[4] && b[4] > t[1] && b[2] < t[5] && b[5] > t[2])) continue;
    const d = (b[6] + .5 - e.x) ** 2 + (b[7] + .5 - e.y) ** 2 + (b[8] + .5 - e.z) ** 2;
    if (d < bd || d === bd && best && (b[7] < best[1] || b[7] === best[1] && (b[6] < best[0] || b[6] === best[0] && b[8] < best[2]))) { bd = d; best = [b[6], b[7], b[8]]; }
  }
  return best;
}
/** Entity.getOnPos(offset): опорный блок (по высоте — на offset ниже ног), иначе клетка под ногами */
export function onPos(e: Ent, offset: number, get: Get): [number, number, number] {
  if (e.support) { const p = e.support; if (!(offset > 1e-5)) return p; const s = nm(get(p[0], p[1], p[2]));
    return offset <= .5 && /_fence$|_wall$|_fence_gate$/.test(s) ? p : [p[0], Math.floor(e.y - offset), p[2]]; }
  return [Math.floor(e.x), Math.floor(e.y - offset), Math.floor(e.z)];
}

const GRAVITY: Record<Ent['kind'], number> = { item: .04, tnt: .04, falling: .04, minecart: .04, bottle: .07, xp: .03, arrow: .05, hook: f32(.03), player: .08, mob: .08 };
/** Entity.move(PISTON): сдвиг поршнем — не больше 0,51 за тик по оси (limitPistonMovement), сквозь сам толкающий блок (NOCLIP) */
export function moveBy(e: Ent, get: Get, minY: number, dir: string, amount: number, time: number, noclip = dir) { // moveEntityByPiston(noclip, e, amount, dir)
  const ax = dir === 'east' || dir === 'west' ? 0 : dir === 'up' || dir === 'down' ? 1 : 2, v = (dir === 'west' || dir === 'down' || dir === 'north' ? -1 : 1) * amount;
  if (e.pdT !== time) { e.pd = [0, 0, 0]; e.pdT = time; }
  const lim = Math.min(.51, Math.max(-.51, v + e.pd![ax])), d = lim - e.pd![ax]; e.pd![ax] = lim;
  if (Math.abs(d) <= f32(1e-5)) return;
  if (e.noPhys) { if (ax === 0) e.x += d; else if (ax === 1) e.y += d; else e.z += d; return; } // Entity.move при noPhysics (застрял в блоке): без столкновений
  const m = [0, 0, 0]; m[ax] = d; MOVING.noclip = noclip;
  try { move(e, get, minY, GRAVITY[e.kind], m); } finally { MOVING.noclip = null; }
}
/** Entity.collide: упёрся вбок, а под ногами земля — пробует подняться на верх каждого блока рядом, не выше ступеньки; r — сдвиг без подъёма */
function stepUp(e: Ent, get: Get, minY: number, m: number[], r: number[], hulls: number[][]) {
  const a = box(e), land = r[1] !== m[1] && m[1] < 0, g = land ? a.map((v, i) => i % 3 === 1 ? v + r[1] : v) : a, st = f32(e.step!);
  const z = [g[0] + Math.min(0, m[0]), g[1] - (land ? 0 : f32(1e-5)), g[2] + Math.min(0, m[2]), g[3] + Math.max(0, m[0]), g[4] + st, g[5] + Math.max(0, m[2])], all = boxesNear(get, minY, z, [0, 0, 0]);
  // блоки, у которых хоть одна коробка задета, — целиком. Коробки одного блока идут подряд. Без строк и множеств: в тесном загоне стены и соседи заставляют пробовать подъём каждый тик каждого моба
  const boxes: number[][] = []; for (let i = 0, j; i < all.length; i = j) { const c = all[i]; let hit = false; for (j = i; j < all.length; j++) { const b = all[j]; if (b[6] !== c[6] || b[7] !== c[7] || b[8] !== c[8]) break; if (!hit) hit = b[0] < z[3] - 1e-7 && b[3] > z[0] + 1e-7 && b[1] < z[4] - 1e-7 && b[4] > z[1] + 1e-7 && b[2] < z[5] - 1e-7 && b[5] > z[2] + 1e-7; } if (hit) for (let k = i; k < j; k++) boxes.push(all[k]); }
  for (const h of hulls) boxes.push(h); const hs: number[] = [], own = f32(r[1]); for (const b of boxes) for (let k = 1; k < 5; k += 3) { const h = f32(b[k] - g[1]); if (h >= 0 && h !== own && h <= st && !hs.includes(h)) hs.push(h); } hs.sort((p, q) => p - q);
  for (const h of hs) { const c = [...g], o = [0, 0, 0], v = [m[0], h, m[2]], go = (ax: number) => { o[ax] = clip(boxes, c, ax, v[ax]); c[ax] += o[ax]; c[ax + 3] += o[ax]; };
    go(1); if (Math.abs(m[0]) < Math.abs(m[2])) { go(2); go(0); } else { go(0); go(2); }
    if (o[0] * o[0] + o[2] * o[2] > r[0] * r[0] + r[2] * r[2]) return [o[0], o[1] - (a[1] - g[1]), o[2]]; }
  return null;
}
/** кто ходит по рыхлому снегу: зверьки (тег powder_snow_walkable_mobs) и те, на ком кожаные ботинки */
export const snowproof = (e: Ent) => e.kind === 'mob' && (/^(rabbit|endermite|silverfish|fox)$/.test((e as Ent & { type: string }).type) || (e as Ent & { worn?: ({ id: string } | null)[] }).worn?.[0]?.id === 'minecraft:leather_boots');
/** PowderSnowBlock.getCollisionShape: летел с высоты больше 2,5 — пласт в 0,9 блока; падающему блоку и тому, кто умеет, если он сверху, — целый; остальные проваливаются */
function snowBoxes(e: Ent, get: Get, n: { x0: number, y0: number, z0: number, x1: number, y1: number, z1: number }) {
  const deep = ((e as { fall?: number }).fall ?? 0) > 2.5, walks = e.kind === 'falling' || snowproof(e), out: number[][] = []; if (!deep && !walks) return out;
  for (let x = n.x0; x <= n.x1; x++) for (let y = n.y0; y <= n.y1; y++) for (let z = n.z0; z <= n.z1; z++) if (nm(get(x, y, z)) === 'powder_snow' && (deep || e.kind === 'falling' || e.y > y + 1 - f32(1e-5))) out.push([x, y, z, x + 1, y + (deep ? f32(.9) : 1), z + 1, x, y, z]);
  return out;
}
/** Entity.move (MoverType.SELF; push — сдвиг поршнем): застревание, столкновения, на земле ли, отскок (restituteMovementAfterCollisions), замедление блока */
/** Entity.moveRelative: ввод (вбок, вверх, вперёд; длиннее 1 — до 1) × сила, повёрнутый по ходу, — к скорости */
export function moveRelative(e: Ent, x: number, y: number, z: number, sp: number) {
  const l = x * x + y * y + z * z; if (l < 1e-7) return; const k = l > 1 ? Math.sqrt(l) : 1, X = x / k * sp, Z = z / k * sp, a = f32((e as Ent & { rot: number }).rot * f32(Math.PI / 180)), s = msin(a), c = mcos(a);
  if (y) e.vy += y / k * sp; e.vx += X * c - Z * s; e.vz += Z * c + X * s;
}
/** заснеженные биомы: белые кролики и лисы (SPAWNS_WHITE_RABBITS, SPAWNS_SNOW_FOXES) */
export const SNOWY = /^(snowy_plains|ice_spikes|(deep_)?frozen_ocean|snowy_taiga|frozen_river|snowy_beach|frozen_peaks|jagged_peaks|snowy_slopes|grove)$/;
export function move(e: Ent, get: Get, minY: number, gravity: number, push?: number[]) {
  let m = push ?? [e.vx, e.vy, e.vz];
  if (e.stuck) { if (!push) m = [m[0] * e.stuck[0], m[1] * e.stuck[1], m[2] * e.stuck[2]]; e.stuck = undefined; e.vx = e.vy = e.vz = 0; }
  const hulls = MOVING.hulls?.(e) ?? [], fixed = e.kind === 'mob' && !push && !MOVING.solids && !hulls.length && m[0] === 0 && m[2] === 0, home = fixed ? aroundOf(e, get, minY) : null, was = home?.stood;
  if (was && was.x === e.x && was.y === e.y && was.z === e.z && was.m === m[1] && was.bounce === e.bounce && was.drag === e.drag) { e.went = 0; e.hcol = false; e.onGround = true; e.support = was.support; e.ledge = false; e.vy = was.vy; return; } // стоит, и вокруг ничего не поменялось — всё как тик назад
  const r = [0, 0, 0], fast = e.hull || MOVING.solids || hulls.length ? null : fastStride(get, minY, e, m, !!push); let boxes: number[][], snow: number[][] = [];
  if (fast) { const w = fast.went; r[0] = w[0]; r[1] = w[1]; r[2] = w[2]; } else { // path.rs, stride — то же самое
    const a = box(e); boxes = boxesAt(e, get, minY, a, m); if (MOVING.solids || hulls.length) boxes = [...boxes, ...MOVING.solids ?? [], ...hulls];
    const near = aroundOf(e, get, minY); snow = near && near.has & HAS.snow ? snowBoxes(e, get, near) : []; if (snow.length) boxes = [...boxes, ...snow];
    const go = (ax: number) => { r[ax] = clip(boxes, a, ax, m[ax]); a[ax] += r[ax]; a[ax + 3] += r[ax]; };
    const s = [0, 1, 2].map(i => a[i] + Math.min(0, m[i])).concat([0, 1, 2].map(i => a[i + 3] + Math.max(0, m[i]))); // коробка, растянутая на сдвиг: в ней пусто — сдвиг как есть (collideBoundingBox), даже меньше 1e-7
    if (!boxes.some(b => b[0] < s[3] && b[3] > s[0] && b[1] < s[4] && b[4] > s[1] && b[2] < s[5] && b[5] > s[2])) { r[0] = m[0]; r[1] = m[1]; r[2] = m[2]; }
    else { go(1); if (Math.abs(m[0]) < Math.abs(m[2])) { go(2); go(0); } else { go(0); go(2); } }
    if (e.step && !push && (r[1] !== m[1] && m[1] < 0 || e.onGround) && (r[0] !== m[0] || r[2] !== m[2])) { const u = stepUp(e, get, minY, m, r, hulls); if (u) { r[0] = u[0]; r[1] = u[1]; r[2] = u[2]; } }
  }
  const len = r[0] * r[0] + r[1] * r[1] + r[2] * r[2], dl = m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
  if (len > 1e-7 || dl - len < 1e-7) { const from = [e.x, e.y, e.z]; e.x += r[0]; e.y += r[1]; e.z += r[2]; if (!push) e.path.push([...from, e.x, e.y, e.z, ...m]); } // поршень: removeLatestMovementRecording // + запрошенный сдвиг (обход клеток по осям)
  const xc = Math.abs(r[0] - m[0]) >= f32(1e-5), zc = Math.abs(r[2] - m[2]) >= f32(1e-5), vert = m[1] !== r[1], below = vert && m[1] < 0;
  e.went = Math.sqrt(r[0] * r[0] + r[2] * r[2]); e.hcol = xc || zc; e.onGround = below; // setOnGroundWithMovement (на сервере — всегда, isLocalInstanceAuthoritative)
  if (below) { // checkSupportingBlock: сошёл с края — первый тик опорой ещё прежний блок
    const find = (x: number, z: number) => { const q = box(e); q[0] -= x; q[3] -= x; q[2] -= z; q[5] -= z; return findSupport(snow.length ? [...boxesAt(e, get, minY, q, [0, -1e-6, 0]), ...snow] : boxesAt(e, get, minY, q, [0, -1e-6, 0]), q, e); };
    e.support = fast ? fast.held ? [fast.went[3], fast.went[4], fast.went[5]] : null : find(0, 0) ?? (e.ledge ? null : find(r[0], r[2])); e.ledge = !e.support;
  } else { e.support = null; e.ledge = false; }
  const effPos = onPos(e, f32(.2), get), effState = get(effPos[0], effPos[1], effPos[2]);
  if (vert && Math.abs(m[1]) > 0 || xc || zc) { // restituteMovementAfterCollisions
    let rest = e.bounce ?? 0; const cur = [e.vx, e.vy, e.vz], nv = [...cur];
    if (xc) nv[0] = -cur[0] * rest; if (zc) nv[2] = -cur[2] * rest;
    if (vert) {
      if (below) rest = !(-cur[1] <= gravity) && !NOBOUNCE.has(nm(effState)) ? Math.max(rest, f32(bounce(effState) * (e.kind === 'mob' ? 1 : f32(.8)))) : 0; // не живое — отскок × 0.8
      let gc = 0, dr = 1; if (rest > 0) { const part = r[1] / cur[1]; gc = part * gravity; dr = 1 + part * ((e.drag ?? DRAG) - 1); }
      nv[1] = (gc - cur[1]) * dr * rest;
    }
    e.vx = nv[0]; e.vy = nv[1]; e.vz = nv[2];
  }
  const sf = speedFactor(get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))), bp = onPos(e, f32(.999999), get); // getBlockSpeedFactor
  const f = sf === 1 ? speedFactor(get(bp[0], bp[1], bp[2])) : sf; if (f !== 1) { e.vx *= f; e.vz *= f; }
  if (home) home.stood = e.onGround && e.support && !r[0] && !r[1] && !r[2] && dl >= 1e-7 ? { x: e.x, y: e.y, z: e.z, m: m[1], bounce: e.bounce, drag: e.drag, vy: e.vy, support: e.support } : undefined;
}

/** блоки, в которых побывала сущность за тик (applyEffectsFromBlocks: коробка на 1e-5 меньше, вдоль пути) */
export function insideCells(e: Ent): [number, number, number][] {
  const [h, ht] = dims(e), seen = new Set<string>(), out: [number, number, number][] = [];
  const steps = e.path.length ? e.path : [[e.x, e.y, e.z, e.x, e.y, e.z]];
  for (const [x0, y0, z0, x1, y1, z1] of steps) {
    const ax = Math.floor(Math.min(x0, x1) - h + 1e-5), bx = Math.floor(Math.max(x0, x1) + h - 1e-5), ay = Math.floor(Math.min(y0, y1) + 1e-5), by = Math.floor(Math.max(y0, y1) + ht - 1e-5);
    const az = Math.floor(Math.min(z0, z1) - h + 1e-5), bz = Math.floor(Math.max(z0, z1) + h - 1e-5);
    for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) { const k = x + ',' + y + ',' + z; if (!seen.has(k)) { seen.add(k); out.push([x, y, z]); } }
  }
  return out;
}

// ─── КЛЕТКИ НА ПУТИ (Entity.checkInsideBlocks, BlockGetter.forEachBlockIntersectedBetween) ──────────
type V3 = [number, number, number];
/** Direction.axisStepOrder: сначала Y, потом бо́льшая из X/Z */
const stepOrder = (m: number[]): (0 | 1 | 2)[] => Math.abs(m[0]) < Math.abs(m[2]) ? [1, 2, 0] : [1, 0, 2];
/** BlockPos.betweenCornersInDirection: клетки коробки от угла, откуда идёт движение (оси — в порядке stepOrder) */
function corners3(a: V3, b: V3, dir: number[], visit: (x: number, y: number, z: number) => boolean) {
  const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])], hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
  const start = [0, 1, 2].map(i => dir[i] >= 0 ? lo[i] : hi[i]), ax = stepOrder(dir), sg = [0, 1, 2].map(i => dir[i] >= 0 ? 1 : -1), mx = ax.map(i => hi[i] - lo[i]);
  const p = [0, 0, 0];
  for (let i = 0; i <= mx[0]; i++) for (let j = 0; j <= mx[1]; j++) for (let k = 0; k <= mx[2]; k++) {
    p[0] = start[0]; p[1] = start[1]; p[2] = start[2]; p[ax[0]] += sg[ax[0]] * i; p[ax[1]] += sg[ax[1]] * j; p[ax[2]] += sg[ax[2]] * k;
    if (!visit(p[0], p[1], p[2])) return false;
  }
  return true;
}
const fl3 = (a: number[], o: number): V3 => [Math.floor(a[o]), Math.floor(a[o + 1]), Math.floor(a[o + 2])];
/** AABB.clip: где отрезок from→to входит в коробку (только через грани, по ходу движения) */
export function clipBox(c: number[], f: number[], t: number[]): number[] | null {
  const d = [t[0] - f[0], t[1] - f[1], t[2] - f[2]]; let sc = 1, hit = false;
  const side = (a: number, b: number, cc: number, point: number) => {
    const s = (point - f[a]) / d[a], pb = f[b] + s * d[b], pc = f[cc] + s * d[cc];
    if (0 < s && s < sc && c[b] - 1e-7 < pb && pb < c[b + 3] + 1e-7 && c[cc] - 1e-7 < pc && pc < c[cc + 3] + 1e-7) { sc = s; hit = true; }
  };
  if (d[0] > 1e-7) side(0, 1, 2, c[0]); else if (d[0] < -1e-7) side(0, 1, 2, c[3]);
  if (d[1] > 1e-7) side(1, 2, 0, c[1]); else if (d[1] < -1e-7) side(1, 2, 0, c[4]);
  if (d[2] > 1e-7) side(2, 0, 1, c[2]); else if (d[2] < -1e-7) side(2, 0, 1, c[5]);
  return hit ? [f[0] + sc * d[0], f[1] + sc * d[1], f[2] + sc * d[2]] : null;
}
/** BlockGetter.forEachBlockIntersectedBetween: клетки, которые задела коробка на пути from→to (коробка — в конце пути), с номером шага */
export function blocksBetween(from: number[], to: number[], a: number[], visit: (x: number, y: number, z: number, it: number) => boolean) {
  const tr = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  if (tr[0] * tr[0] + tr[1] * tr[1] + tr[2] * tr[2] < f32(1e-5) ** 2) { // BlockPos.betweenClosed: x, потом y, потом z
    const lo = fl3(a, 0), hi = fl3(a, 3);
    for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) if (!visit(x, y, z, 0)) return false;
    return true;
  }
  const seen = new Set<string>(), key = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
  const back = a.map((v, i) => v - tr[i % 3]);
  if (!corners3(fl3(back, 0), fl3(back, 3), tr, (x, y, z) => { if (!visit(x, y, z, 0)) return false; seen.add(key(x, y, z)); return true; })) return false;
  // addCollisionsAlongTravel: дальний угол коробки идёт по клеткам вдоль пути, у каждой — клетки до противоположного угла
  const size = [a[3] - a[0], a[4] - a[1], a[5] - a[2]], ad = tr.map(Math.abs), sg = tr.map(v => v >= 0 ? 1 : -1);
  const cd = ad[0] <= ad[1] && ad[0] <= ad[2] ? [-sg[0], -sg[2], sg[1]] : ad[1] <= ad[2] ? [sg[2], -sg[1], -sg[0]] : [-sg[1], sg[0], -sg[2]]; // getFurthestCorner
  const ctr = [(a[0] + a[3]) / 2, (a[1] + a[4]) / 2, (a[2] + a[5]) / 2], toC = [0, 1, 2].map(i => ctr[i] + size[i] * .5 * cd[i]), fromC = toC.map((v, i) => v - tr[i]);
  const cur = fromC.map(Math.floor), sn = tr.map(Math.sign), td = sn.map((v, i) => v === 0 ? Number.MAX_VALUE : v / tr[i]);
  const frac = (v: number) => v - Math.floor(v), t = [0, 1, 2].map(i => td[i] * (sn[i] > 0 ? 1 - frac(fromC[i]) : frac(fromC[i])));
  let its = 0;
  while (t[0] <= 1 || t[1] <= 1 || t[2] <= 1) {
    let k: number; if (t[0] < t[1]) k = t[0] < t[2] ? 0 : 2; else k = t[1] < t[2] ? 1 : 2;
    cur[k] += sn[k]; t[k] += td[k];
    const hp = clipBox([cur[0], cur[1], cur[2], cur[0] + 1, cur[1] + 1, cur[2] + 1], fromC, toC); if (!hp) continue;
    its++; const e5 = f32(1e-5), it = its;
    const hc = [0, 1, 2].map(i => Math.min(Math.max(hp[i], cur[i] + e5), cur[i] + 1 - e5)), opp = [0, 1, 2].map(i => Math.floor(hc[i] - size[i] * cd[i]));
    if (!corners3([cur[0], cur[1], cur[2]], opp as V3, tr, (x, y, z) => { const q = key(x, y, z); if (seen.has(q)) return true; seen.add(q); return visit(x, y, z, it); })) return false;
  }
  return corners3(fl3(a, 0), fl3(a, 3), tr, (x, y, z) => { const q = key(x, y, z); if (seen.has(q)) return true; seen.add(q); return visit(x, y, z, its + 1); });
}
/** Entity.checkInsideBlocks: по каждому сдвигу за тик (сдвиг с запрошенным движением — по осям: Y, потом бо́льшая из X/Z) — клетки на пути,
 *  не больше 16 шагов; visit(x, y, z, шаг, точно, from, to) — true: клетка «внутри», больше за этот тик её не трогают */
export function eachInside(e: Ent, moves: number[][], visit: (x: number, y: number, z: number, it: number, precise: boolean, from: number[], to: number[]) => boolean) {
  const [h, ht] = dims(e), done = new Set<string>(), d5 = f32(1e-5);
  const check = (from: number[], to: number[], max: number) => {
    const a = [to[0] - h + d5, to[1] + d5, to[2] - h + d5, to[0] + h - d5, to[1] + ht - d5, to[2] + h - d5];
    const far = (to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2 + (to[2] - from[2]) ** 2 > .9999900000002526 ** 2; let last = 0;
    blocksBetween(from, to, a, (x, y, z, it) => {
      if (e.removed || it >= max) return false; last = it;
      const k = x + ',' + y + ',' + z; if (done.has(k)) return true;
      const precise = far || a[0] < x + 1 && a[3] > x && a[1] < y + 1 && a[4] > y && a[2] < z + 1 && a[5] > z;
      if (visit(x, y, z, it, precise, from, to)) done.add(k);
      return true;
    });
    return last + 1;
  };
  for (const mv of moves) {
    let pos = mv.slice(0, 3); const to = mv.slice(3, 6), d = [to[0] - pos[0], to[1] - pos[1], to[2] - pos[2]]; let max = 16;
    if (mv.length > 6 && d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > 0) {
      for (const ax of stepOrder(mv.slice(6))) { if (d[ax] === 0) continue; const nx = [...pos]; nx[ax] += d[ax]; max -= check(pos, nx, max); pos = nx; }
    } else max -= check(pos, to, 16);
    if (max <= 0) check(to, to, 1);
  }
}

// ─── ЖИДКОСТИ (EntityFluidInteraction, FlowingFluid.getFlow) ──────────────────────────
const BLOCKS_FLOW = new Set(FLUID_BLOCKING);
const N1E5 = f32(1e-5);
const own = (f: Fl | null) => f ? f32(f.a / 9) : 0; // getOwnHeight: количество / 9F
/** Vec3.normalize: короче 1e-5F — ноль */
const norm = (v: number[]) => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return l < N1E5 ? [0, 0, 0] : [v[0] / l, v[1] / l, v[2] / l]; };
/** высота жидкости в клетке (getHeight): та же жидкость сверху — 1, иначе количество / 9 */
export const fluidHeight = (get: Get, x: number, y: number, z: number, f: Fl) => fluidOf(get(x, y + 1, z) ?? undefined)?.t === f.t ? 1 : own(f);
/** FlowingFluid.isSolidFace: та же жидкость — нет; лёд — нет; иначе целая грань соседа (в ту же сторону) */
function solidFace(get: Get, x: number, y: number, z: number, dir: string, t: Fl['t']) {
  const s = get(x, y, z); if (!s) return false; if (fluidOf(s)?.t === t) return false;
  const n = nm(s); if (n === 'ice' || n === 'frosted_ice') return false;
  const i = info(s); return !!i && sturdy(i, dir);
}
const HOR: [string, number, number][] = [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]];
/** FlowingFluid.getFlow: куда течёт (единичный вектор или нули) — к соседям ниже уровнем, у стены падающая тянет вниз */
export function fluidFlow(get: Get, x: number, y: number, z: number, f: Fl): number[] {
  const me = own(f), same = (g: Fl | null) => !g || g.t === f.t; // affectsFlow: пусто или та же жидкость
  let fx = 0, fz = 0;
  for (const [, dx, dz] of HOR) {
    const X = x + dx, Z = z + dz, nf = fluidOf(get(X, y, Z) ?? undefined); if (!same(nf)) continue;
    let nh = own(nf), d = 0;
    if (nh === 0) {
      if (!BLOCKS_FLOW.has(nm(get(X, y, Z)))) { const bf = fluidOf(get(X, y - 1, Z) ?? undefined); if (same(bf)) { nh = own(bf); if (nh > 0) d = f32(me - f32(nh - f32(.8888889))); } }
    } else if (nh > 0) d = f32(me - nh);
    if (d !== 0) { fx += dx * d; fz += dz * d; }
  }
  let v = [fx, 0, fz];
  if (f.fall) for (const [dir, dx, dz] of HOR) if (solidFace(get, x + dx, y, z + dz, dir, f.t) || solidFace(get, x + dx, y + 1, z + dz, dir, f.t)) { v = norm(v); v[1] += -6; break; }
  return norm(v);
}
export type FluidHit = { water: number, lava: number, any: boolean };
/** EntityFluidInteraction.update + applyCurrentTo: в какой жидкости и насколько глубоко (от низа коробки); течение толкает
 *  (вода 0.014, лава 0.0023…; не игрок — по направлению суммы течений; почти стоит — не меньше 0.0045) */
/** near — коробка вместо своей (седок лодки); null — воды не касается */
export function fluidPush(e: Ent, get: Get, push = true, near?: number[] | null): FluidHit {
  if (near === null) return { water: 0, lava: 0, any: false };
  const a = box(e), b = near ?? a.map((v, i) => v + (i < 3 ? .001 : -.001)), ey = a[1];
  const x0 = Math.floor(b[0]), y0 = Math.floor(b[1]), z0 = Math.floor(b[2]), x1 = Math.ceil(b[3]) - 1, y1 = Math.ceil(b[4]) - 1, z1 = Math.ceil(b[5]) - 1;
  const tr = new Map<string, number>(), cur = { water: { h: 0, v: [0, 0, 0], n: 0 }, lava: { h: 0, v: [0, 0, 0], n: 0 } };
  let any = false;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    const f = fluidOf(get(x, y, z) ?? undefined); if (!f) continue;
    const top = y + fluidHeight(get, x, y, z, f); if (top < b[1]) continue;
    any = true; const type = f.t + (f.src ? '' : '_flowing'); // источник и течение — разные жидкости игры (у каждой своя глубина)
    const th = Math.max(top - ey, tr.get(type) ?? 0); tr.set(type, th);
    if (!push) continue;
    const c = cur[f.t]; let v = fluidFlow(get, x, y, z, f); c.h = Math.max(th, c.h); if (c.h < .4) v = v.map(q => q * c.h);
    c.v = [c.v[0] + v[0], c.v[1] + v[1], c.v[2] + v[2]]; c.n++;
  }
  const hit = { water: Math.max(tr.get('water') ?? 0, tr.get('water_flowing') ?? 0), lava: Math.max(tr.get('lava') ?? 0, tr.get('lava_flowing') ?? 0), any };
  for (const [t, scale] of [['water', .014], ['lava', lava.push]] as const) {
    if (!(t === 'water' ? hit.water : hit.lava) || !push) continue;
    const c = cur[t]; if (!c.n || c.v[0] * c.v[0] + c.v[1] * c.v[1] + c.v[2] * c.v[2] < N1E5) continue;
    let im = norm(c.v).map(q => q * scale);
    if (Math.abs(e.vx) < .003 && Math.abs(e.vz) < .003 && Math.hypot(im[0], im[1], im[2]) < .0045000000000000005) im = norm(im).map(q => q * .0045000000000000005);
    e.vx += im[0]; e.vy += im[1]; e.vz += im[2];
  }
  return hit;
}
/** AABB.collidedAlongVector: коробка сущности, сдвигаемая из from в to, задевает коробку c */
export function sweptHits(e: Ent, from: number[], to: number[], c: number[]) {
  const [h, ht] = dims(e), f = [from[0], from[1] + ht / 2, from[2]], t = [to[0], to[1] + ht / 2, to[2]], hs = [h - 1e-7, ht / 2 - 1e-7, h - 1e-7];
  const b = [c[0] - hs[0], c[1] - hs[1], c[2] - hs[2], c[3] + hs[0], c[4] + hs[1], c[5] + hs[2]];
  const inside = (p: number[]) => p[0] >= b[0] && p[0] < b[3] && p[1] >= b[1] && p[1] < b[4] && p[2] >= b[2] && p[2] < b[5];
  return inside(t) || inside(f) || !!clipBox(b, f, t);
}

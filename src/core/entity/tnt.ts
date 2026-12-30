// TNT и взрыв (Э7, шаг 4): PrimedTnt, ServerExplosion. Подожжённый TNT (огниво, сигнал редстоуна, другой взрыв) — сущность
// 0.98 × 0.98: падает (0.04 за тик, × 0.98), на земле × 0.7 и отскок × −0.5, течение воды несёт; через 80 тиков (от взрыва — 10…29)
// взрывается силой 4 на высоте 0.06 над низом.
// Взрыв: 1352 луча из центра (16×16×16 — грани куба), у каждого сила 4 × (0.7…1.3); луч идёт шагами по 0.3 и теряет 0.225 за шаг
// и (стойкость + 0.3) × 0.3 в каждой непустой клетке (стойкость блоков и жидкостей — из игры); где сила ещё есть — блок ломается.
// Сущности в 8 блоках: урон и отброс по тому, насколько их видно из центра (getSeenPercent: лучи от точек коробки к центру через
// формы блоков); предмет от урона пропадает (кроме незерита… — blastProof), TNT отлетает. Потом блоки ломаются в случайном порядке;
// задетый TNT поджигается с коротким фитилём. Случайное (сила лучей, порядок, фитиль, направление толчка при поджоге) в сверке со
// сценой берётся из записи игры. Выпадение блоков (таблицы добычи) — позже: сцены взрывов — со стеклом и обсидианом.
import { STACK } from '../world/gen/items.ts';
import type { Item } from './items.ts';
import { MOBS, eyeH } from './kinds.ts';
import type { Mob } from './mob.ts';
import { breaks } from './monster/wither.ts';
import type { Thrown } from './projectile/throw.ts';
import { slide } from '../world/honey.ts';
import { box, dims, DRAG, eachInside, secTouch, f32, fluidPush, move, nm, type Ent, type Get } from './base.ts';
import { fluidOf } from '../world/fluid.ts';
import { FLAG, info } from '../world/game.ts';
import { BLAST } from '../world/gen/items.ts';

export type Tnt = Ent & { kind: 'tnt', fuse: number };
/** взрыв из записи игры: центр, радиус, сила лучей (случайные 0…1), порядок, в котором ломались блоки */
export type Boom = { c: number[], r: number, rays: number[], order: number[][] };

export type TntEnv = {
  /** включено ли правило игры */ on?: (rule: string) => boolean,
  get: Get, minY: number, random: () => number, list: Ent[], nextId: () => number, /** огонь в клетку (createFire) */ fire?: (x: number, y: number, z: number) => void,
  /** блок ломается взрывом (setBlockAndUpdate — воздух) */
  destroy: (x: number, y: number, z: number) => void, /** ветер задел блок */ poke?: (x: number, y: number, z: number, s: string) => void,
  /** добыча блока при взрыве силы r (таблица добычи с EXPLOSION_RADIUS) и выпадение кучки (Block.popResource) */
  drops?: (x: number, y: number, z: number, s: string, r: number) => Item[],
  pop?: (x: number, y: number, z: number, it: Item) => void,
  /** взрыв слышно (вибрации) */ noise?: (ev: 'explode', at: number[], who: Ent | null) => void,
  /** урон сущности от взрыва (предмет — здоровье) */
  hurt: (e: Ent, dmg: number) => void,
  /** TNT коснулся блока (нажимная плита, нить) */
  inside: (x: number, y: number, z: number, s: string, e: Ent, from: number[], to: number[]) => boolean,
  /** сущности в коробке, в порядке игры (getEntities) */
  entitiesIn: (b: number[]) => Ent[],
  /** игрок «Прогулки», высота его глаз и взрыв по нему: урон, толчок, где взорвалось */
  player?: () => Ent | null, eye?: () => number, blast?: (dmg: number, push: number[], at: { x: number, z: number }) => void,
};
const AIR = new Set(['air', 'cave_air', 'void_air']), RAILS = /^(rail|powered_rail|detector_rail|activator_rail)$/;
const EYE: Record<string, number> = { item: f32(.2125), falling: f32(f32(.98) * f32(.85)), tnt: f32(.15), minecart: f32(f32(.7) * f32(.85)),
  xp: f32(f32(.5) * f32(.85)), arrow: f32(.13), bottle: f32(f32(.25) * f32(.85)) }; // глаза: 0.85 высоты, у стрелы — 0.13 (EntityTypes)

export class TntEntities {
  env: TntEnv;
  /** сверка со сценой: появления TNT из записи (номер, место, скорость, фитиль) и взрывы (лучи, порядок) */
  replay: [number, string, number, number, number, number, number, number, string][] | null = null;
  booms: Boom[] | null = null;
  /** взрыв случился (частицы у клиента): центр, сила, сколько клеток задето */
  onGale?: (x: number, y: number, z: number, r: number) => void;
  onBoom?: (x: number, y: number, z: number, r: number, blocks: number) => void;
  /** взрыв моба при выключенном mob_griefing: вещи, вагонетки и лодки целы */ calm = false;
  changed = new Set<Tnt>(); gone: number[] = [];
  constructor(env: TntEnv) { this.env = env; }

  /** PrimedTnt(level, x, y, z): толчок в случайную сторону 0.02 и вверх 0.2, фитиль 80 */
  spawn(x: number, y: number, z: number, fuse = 80) {
    const rot = this.env.random() * f32(Math.PI * 2); let vx = -Math.sin(rot) * .02, vy = f32(.2), vz = -Math.cos(rot) * .02, id = 0;
    if (this.replay) { const i = this.replay.findIndex(s => s[1] === 'tnt'); if (i >= 0) { const s = this.replay.splice(i, 1)[0]; id = s[0]; x = s[2]; y = s[3]; z = s[4]; vx = s[5]; vy = s[6]; vz = s[7]; if (s[8]) fuse = +s[8]; } }
    const e: Tnt = { id: id || this.env.nextId(), kind: 'tnt', x, y, z, vx, vy, vz, xo: x, yo: y, zo: z, tickCount: 0, removed: false, onGround: false, support: null, path: [], fuse };
    this.env.list.push(e); secTouch(e); this.changed.add(e); return e;
  }
  /** TntBlock.prime: сущность в центре клетки (по высоте — низ) */
  prime(x: number, y: number, z: number) { return this.spawn(x + .5, y, z + .5); }
  /** TntBlock.wasExploded: задело взрывом — короткий фитиль 10…29 (getRandomShortFuse) */
  primeShort(x: number, y: number, z: number) { const e = this.prime(x, y, z); if (!this.replay) e.fuse = Math.floor(this.env.random() * Math.max(1, 80 / 4)) + 80 / 8; return e; }
  remove(e: Ent) { e.removed = true; const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.changed.delete(e as Tnt); this.gone.push(e.id); }

  /** PrimedTnt.tick */
  tick(e: Tnt) {
    e.xo = e.x; e.yo = e.y; e.zo = e.z;
    e.vy -= .04; // applyGravity
    e.path = []; move(e, this.env.get, this.env.minY, .04);
    this.effects(e);
    e.vx *= DRAG; e.vy *= DRAG; e.vz *= DRAG;
    if (e.onGround) { e.vx *= .7; e.vy *= -.5; e.vz *= .7; }
    e.fuse--;
    if (e.fuse <= 0) { this.remove(e); if (this.env.on?.('tnt_explodes') !== false) this.explode(e.x, e.y + f32(.98) * .0625, e.z, 4, e); return; }
    fluidPush(e, this.env.get); // updateFluidInteraction: течение несёт
    this.changed.add(e);
  }
  /** applyEffectsFromBlocks: паутина держит, пузырьковая колонна несёт, плиты и нить нажимаются */
  private effects(e: Tnt) {
    if (!e.path.length) e.path = [[e.xo, e.yo, e.zo, e.x, e.y, e.z]];
    eachInside(e, e.path, (x, y, z, _it, precise, from, to) => {
      const s = this.env.get(x, y, z); if (!s) return false; const n = nm(s); if (AIR.has(n)) return false;
      if (n === 'cobweb') e.stuck = [.25, .05, .25]; else if (n === 'powder_snow') e.stuck = [f32(.9), 1.5, f32(.9)];
      else if (n === 'honey_block') slide(e, dims(e)[0], x, y, z);
      else if (n === 'bubble_column') { if (precise) bubble(e, s, this.env.get, x, y, z); }
      else return this.env.inside(x, y, z, s, e, from, to);
      return true;
    });
    e.path = [];
  }

  // ─── ВЗРЫВ (ServerExplosion.explode) ─────────────────────────────────────────
  /** keepRails — горящая TNT-вагонетка: рельсы и блоки под рельсами не ломаются (и лучи через них идут как через прочность 0) */
  explode(cx: number, cy: number, cz: number, r: number, source: Ent | null, keepRails = false, fire = false, /** ветер: никого не ранит и ничего не ломает — толкает (во сколько раз сильнее) и нажимает */ wind = 0, /** блоки не ломает (ExplosionInteraction.NONE) */ soft = false) {
    const rec = this.booms ? this.booms.shift() ?? null : null;
    if (rec && source?.kind === 'minecart') r = rec.r; // ponytail: сила вагонетки случайна (её random) — в сверке из записи
    const blow = this.rays(cx, cy, cz, r, rec, keepRails, !!wind, !!(source as Thrown | null)?.blue); if (wind) this.onGale?.(cx, cy, cz, r); else this.onBoom?.(cx, cy, cz, r, blow.size); this.env.noise?.('explode', [cx, cy, cz], source);
    this.hurtEntities(cx, cy, cz, r, source, wind);
    // interactWithBlocks: в случайном порядке (Util.shuffle) — в сверке порядок из записи
    if (soft) return; let order = [...blow.values()];
    if (rec) { const want = new Set(rec.order.map(p => p.join(','))); const mine = new Set(order.map(p => p.join(',')));
      if (want.size === mine.size && [...want].every(k => mine.has(k))) order = rec.order as [number, number, number][]; }
    else for (let i = order.length - 1; i >= 1; i--) { const j = Math.floor(this.env.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    if (wind) { if (!soft) for (const [x, y, z] of order) { const s = this.env.get(x, y, z); if (s) this.env.poke?.(x, y, z, s); } return; }
    // onExplosionHit: добыча собирается в кучки (StackCollector: одинаковые — до 16 в кучке), блок — в воздух; кучки выпадают в конце
    const piles: [number, number, number, Item][] = [];
    for (const [x, y, z] of order) {
      const s = this.env.get(x, y, z); if (!s || AIR.has(nm(s))) continue;
      if (nm(s) !== 'tnt') for (const it of this.env.drops?.(x, y, z, s, r) ?? []) { // TntBlock.dropFromExplosion — нет
        let left = it.count; const max = Math.min(64, STACK[nm(it.id)] ?? 64);
        for (const p of piles) { if (p[3].id !== it.id || p[3].count + left > max) continue; const d = Math.min(Math.min(max, 16) - p[3].count, left); p[3] = { ...p[3], count: p[3].count + d }; left -= d; if (!left) break; }
        if (left) piles.push([x, y, z, { ...it, count: left }]);
      }
      this.env.destroy(x, y, z);
      if (nm(s) === 'tnt' && this.env.on?.('tnt_explodes') !== false) this.primeShort(x, y, z); // TntBlock.wasExploded
    }
    for (const [x, y, z, it] of piles) this.env.pop?.(x, y, z, it);
    if (fire) for (const [x, y, z] of order) { if (Math.floor(this.env.random() * 3) !== 0 || this.env.get(x, y, z)) continue; const f = (s => s ? info(s)?.flags ?? 0 : 0)(this.env.get(x, y - 1, z)); if (f & FLAG.occlude && f & FLAG.collisionFull) this.env.fire?.(x, y, z); }
  }
  /** calculateExplodedPositions: какие клетки ломаются */
  private rays(cx: number, cy: number, cz: number, r: number, rec: Boom | null, keepRails = false, wind = false, /** синий череп: крепче 0.8 только то, что иссушитель не ломает */ blue = false) {
    const out = new Map<string, [number, number, number]>(), get = this.env.get; let ri = 0;
    const s03 = f32(.3), dec = f32(.22500001);
    for (let xx = 0; xx < 16; xx++) for (let yy = 0; yy < 16; yy++) for (let zz = 0; zz < 16; zz++) {
      if (!(xx === 0 || xx === 15 || yy === 0 || yy === 15 || zz === 0 || zz === 15)) continue;
      let xd = f32(f32(f32(xx / 15) * 2) - 1), yd = f32(f32(f32(yy / 15) * 2) - 1), zd = f32(f32(f32(zz / 15) * 2) - 1);
      const d = Math.sqrt(xd * xd + yd * yd + zd * zd); xd /= d; yd /= d; zd /= d;
      const rnd = rec ? rec.rays[ri++] : f32(this.env.random());
      let power = f32(r * f32(f32(.7) + f32(rnd * f32(.6)))), xp = cx, yp = cy, zp = cz;
      for (; power > 0; power = f32(power - dec)) {
        const x = Math.floor(xp), y = Math.floor(yp), z = Math.floor(zp);
        if (y < -64 || y >= 320) break; // isInWorldBounds
        const st = get(x, y, z) ?? undefined, n = nm(st), fl = fluidOf(st);
        if (wind) { if (n === 'barrier' || n === 'bedrock') break; } else if (!(AIR.has(n) || !st) || fl) { // getBlockExplosionResistance: не воздух или есть жидкость — max(блок, жидкость)
          const keep = keepRails && (RAILS.test(n) || RAILS.test(nm(get(x, y + 1, z) ?? undefined))); // MinecartTNT.getBlockExplosionResistance / shouldBlockExplode
          let res = keep ? 0 : Math.max(st && !AIR.has(n) ? BLAST[n] ?? 0 : 0, fl ? BLAST['#' + fl.t] ?? 100 : 0); if (blue && breaks(st)) res = Math.min(f32(.8), res);
          power = f32(power - f32(f32(f32(res) + s03) * s03));
          if (keep) { xp += xd * s03; yp += yd * s03; zp += zd * s03; continue; }
        }
        if (power > 0) out.set(x + ',' + y + ',' + z, [x, y, z]);
        xp += xd * s03; yp += yd * s03; zp += zd * s03;
      }
    }
    return out;
  }
  /** hurtEntities: урон и отброс сущностям в 2 × радиус */
  private hurtEntities(cx: number, cy: number, cz: number, r: number, source: Ent | null, wind = 0) {
    if (r < f32(1e-5)) return;
    const dr = f32(r * 2);
    const b = [Math.floor(cx - dr - 1), Math.floor(cy - dr - 1), Math.floor(cz - dr - 1), Math.floor(cx + dr + 1), Math.floor(cy + dr + 1), Math.floor(cz + dr + 1)];
    const pl = this.env.player?.(), near = this.env.entitiesIn(b); if (pl) near.push(pl); // игрок: урон и толчок считает его программа (щит, броня)
    for (const e of near) {
      if (this.calm && (/^(item|minecart)$/.test(e.kind) || /_(boat|raft)$|^armor_stand$/.test((e as Mob).type ?? '')) || e === source || e.removed || (e as Mob).sunk || wind && e.kind === 'item' && source && source.kind !== 'mob') continue; // ItemEntity.ignoreExplosion: ветер заряда предметы не трогает, а от эффекта и булавы — толкает
      const dist = Math.sqrt((e.x - cx) ** 2 + (e.y - cy) ** 2 + (e.z - cz) ** 2) / dr; if (dist > 1) continue;
      const oy = e.kind === 'tnt' ? e.y : e.y + (e === pl ? this.env.eye?.() ?? 1.62 : e.kind === 'mob' ? f32(eyeH(e as Mob)) : e.kind === 'bottle' && e.tall && !/wind_charge/.test((e as Thrown).what) ? f32(e.tall * f32(.85)) : EYE[e.kind]);
      let dx = e.x - cx, dy = oy - cy, dz = e.z - cz; const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < f32(1e-5)) dx = dy = dz = 0; else { dx /= l; dy /= l; dz /= l; }
      const exposure = seenPercent(cx, cy, cz, e, this.env.get);
      const pw = (1 - dist) * exposure; if (e === pl) { const k = (1 - dist) * exposure * (wind || 1); this.env.blast?.(wind ? 0 : f32((pw * pw + pw) / 2 * 7 * dr + 1), [dx * k, dy * k, dz * k], source ?? { x: cx, z: cz }); continue; }
      const mine = (e as Mob).type === 'wither' && ((source as Thrown | null)?.what === 'wither_skull' || (source as Mob | null)?.type === 'wither'); /* свои черепа иссушителя не ранят */ if (!wind && !mine) this.env.hurt(e, f32((pw * pw + pw) / 2 * 7 * dr + 1)); // getEntityDamageAmount
      if (e.removed) continue;
      const kp = (1 - dist) * exposure * (wind || 1) * (1 - (e.firm ?? 0));
      e.vx += dx * kp; e.vy += dy * kp; e.vz += dz * kp; // pushFromExplosion
    }
  }
}

/** BubbleColumnBlock.entityInside: над колонной пусто — сильно (вверх до 1.8, +0.1; вниз до −0.9, −0.03), внутри — слабее (0.7, +0.06; −0.3) */
export function bubble(e: Ent, s: string, get: Get, x: number, y: number, z: number) {
  const drag = /drag=true/.test(s), up = get(x, y + 1, z), open = !(up && info(up)?.collision?.length) && !fluidOf(up ?? undefined);
  e.vy = open ? drag ? Math.max(-.9, e.vy - .03) : Math.min(1.8, e.vy + .1) : drag ? Math.max(-.3, e.vy - .03) : Math.min(.7, e.vy + .06);
}

/** ServerExplosion.getSeenPercent: доля точек коробки сущности, от которых луч до центра не упирается в форму блока */
export function seenPercent(cx: number, cy: number, cz: number, e: Ent, get: Get) {
  const bb = box(e), xs = 1 / ((bb[3] - bb[0]) * 2 + 1), ys = 1 / ((bb[4] - bb[1]) * 2 + 1), zs = 1 / ((bb[5] - bb[2]) * 2 + 1);
  const xo = (1 - Math.floor(1 / xs) * xs) / 2, zo = (1 - Math.floor(1 / zs) * zs) / 2;
  if (xs < 0 || ys < 0 || zs < 0) return 0;
  let hits = 0, count = 0;
  for (let xx = 0; xx <= 1; xx += xs) for (let yy = 0; yy <= 1; yy += ys) for (let zz = 0; zz <= 1; zz += zs) {
    const x = bb[0] + xx * (bb[3] - bb[0]), y = bb[1] + yy * (bb[4] - bb[1]), z = bb[2] + zz * (bb[5] - bb[2]);
    if (!clipBlocks([x + xo, y, z + zo], [cx, cy, cz], get)) hits++;
    count++;
  }
  return f32(hits / count);
}

/** BlockGetter.clip (COLLIDER, без жидкостей): задевает ли отрезок форму столкновения какого-нибудь блока на пути (traverseBlocks) */
export function clipBlocks(from: number[], to: number[], get: Get) {
  if (from[0] === to[0] && from[1] === to[1] && from[2] === to[2]) return false;
  const T = [0, 1, 2].map(i => to[i] + -1e-7 * (from[i] - to[i])), F = [0, 1, 2].map(i => from[i] + -1e-7 * (to[i] - from[i]));
  const cur = F.map(Math.floor);
  if (hitCell(cur[0], cur[1], cur[2], from, to, get)) return true;
  const d = [T[0] - F[0], T[1] - F[1], T[2] - F[2]], sg = d.map(Math.sign), td = sg.map((s, i) => s === 0 ? Number.MAX_VALUE : s / d[i]);
  const frac = (v: number) => v - Math.floor(v), t = [0, 1, 2].map(i => td[i] * (sg[i] > 0 ? 1 - frac(F[i]) : frac(F[i])));
  while (t[0] <= 1 || t[1] <= 1 || t[2] <= 1) {
    let k: number; if (t[0] < t[1]) k = t[0] < t[2] ? 0 : 2; else k = t[1] < t[2] ? 1 : 2;
    cur[k] += sg[k]; t[k] += td[k];
    if (hitCell(cur[0], cur[1], cur[2], from, to, get)) return true;
  }
  return false;
}
/** VoxelShape.clip: точка чуть впереди начала внутри формы — да; иначе луч входит в одну из коробок через грань */
function hitCell(x: number, y: number, z: number, f: number[], t: number[], get: Get) {
  const s = get(x, y, z); if (!s) return false; const c = info(s)?.collision; if (!c?.length) return false;
  const d = [t[0] - f[0], t[1] - f[1], t[2] - f[2]]; if (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] < 1e-7) return false;
  const p = [f[0] + d[0] * .001, f[1] + d[1] * .001, f[2] + d[2] * .001];
  const boxes = c.map(b => [x + .5 + b[0], y + .5 + b[1], z + .5 + b[2], x + .5 + b[3], y + .5 + b[4], z + .5 + b[5]]);
  if (boxes.some(b => p[0] >= b[0] && p[0] < b[3] && p[1] >= b[1] && p[1] < b[4] && p[2] >= b[2] && p[2] < b[5])) return true;
  let sc = 1, hit = false;
  for (const b of boxes) {
    const side = (a: number, bb: number, cc: number, point: number) => {
      const s2 = (point - f[a]) / d[a], pb = f[bb] + s2 * d[bb], pc = f[cc] + s2 * d[cc];
      if (0 < s2 && s2 < sc && b[bb] - 1e-7 < pb && pb < b[bb + 3] + 1e-7 && b[cc] - 1e-7 < pc && pc < b[cc + 3] + 1e-7) { sc = s2; hit = true; }
    };
    if (d[0] > 1e-7) side(0, 1, 2, b[0]); else if (d[0] < -1e-7) side(0, 1, 2, b[3]);
    if (d[1] > 1e-7) side(1, 2, 0, b[1]); else if (d[1] < -1e-7) side(1, 2, 0, b[4]);
    if (d[2] > 1e-7) side(2, 0, 1, b[2]); else if (d[2] < -1e-7) side(2, 0, 1, b[5]);
  }
  return hit;
}

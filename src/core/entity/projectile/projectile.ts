// Общее у снарядов (Projectile, ProjectileUtil): появление, хозяин, во что попал по пути, огонь и вода на пути.
// Чем снаряд отличается — в его файле: arrow, trident, throwable (снежок, яйцо, жемчуг, пузырёк опыта), fishingHook; список — projectiles.ts
import type { Facts } from '../../player/feats.ts';
import { fluidOf } from '../../world/fluid.ts';
import { box, boxesNear, clipBox, eachInside, f32, fluidHeight, nm, secTouch, sweptHits, type Ent, type Get } from '../base.ts';

/** снаряд игрока: пока не отлетел (left), в него самого не попадает (Projectile.leftOwner) */
type Ride = Ent & { rider?: unknown, crew?: number[], aboard?: number };
export type Owned = { mine?: boolean, left?: boolean, /** номер моба, который стрелял; урон на единицу скорости */ own?: number, base?: number, /** вид стрелявшего (эффект стрелы) */ from?: string };
export type Shot = Ent & { fire: number, wet: boolean } & Owned;
/** [номер, тип, x, y, z, vx, vy, vz] — появление из записи игры */
export type Spawn = [number, string, number, number, number, number, number, number, string?];
export type ShotEnv = { /** звук у сущности; случайная высота — не из random сцены */ sound?: (e: Ent, ev: string, vol: number, pitch: number) => void, /** снаряд попал в блок: клетка, грань, точка — onProjectileHit */ hit?: (x: number, y: number, z: number, face: number, pt: number[], e: Shot) => void,
  /** игрок «Прогулки» как сущность, высота его глаз; ignored — умер: шарики к нему не летят */ player?: () => Ent | null, eye?: () => number, ignored?: () => boolean,
  /** сущности, в которые может попасть снаряд (canBeHitByProjectile: вагонетки, зажжённый TNT, падающие блоки), в порядке игры */
  pickable?: (b: number[], /** и предметы — для поплавка */ items?: boolean) => Ent[],
  /** снаряд попал в сущность с уроном (hurtOrSimulate): удалось ли ранить (вагонетка — да, TNT и падающий блок — нет) */
  hitEntity?: (p: Shot, t: Ent, dmg: number) => boolean,
  /** попал в кого-то (onHit) — слышно */ struck?: (p: Shot) => void,
  /** живые и игрок в коробке; свой ли он хозяину клыков; магия снаряда: урон и эффект; осколки зелья */ near?: (b: number[]) => Ent[], friends?: (own: number, t: Ent) => boolean, hex?: (p: Ent & Owned, t: Ent, dmg: number, /** эффект, сколько тиков (мгновенный — какая доля силы), усилитель */ fx?: [string, number, number]) => void, /** возьмёт ли этот эффект */ takes?: (t: Ent, id: string) => boolean,
  /** вода из бутылки: погасить клетку; облить (рядом ли — ближе 4 блоков) */ douse?: (x: number, y: number, z: number) => void, soak?: (p: Shot, t: Ent, close: boolean) => void, /** пуля шалкера разбилась: сама (облачко) или от удара */ burst?: (e: Ent, own: boolean) => void, shatter?: (e: Ent, color: number, instant: boolean) => void,
  /** заряд ветра лопнул: где, радиус, во сколько раз сильнее толкает */ gale?: (e: Ent, x: number, y: number, z: number, r: number, push: number) => void,
  /** облако дыхания: этот тик, какой радиус; брызги огненного шара дракона */ breath?: (e: Ent, r: number, color?: number) => void, spew?: (x: number, y: number, z: number) => void,
  /** ранило взрывом ракеты */ scorch?: (e: Ent & Owned, t: Ent, dmg: number) => void,
  /** взорвался (и поджёг) */ boom?: (e: Ent, r: number, fire?: boolean) => void, /** огонь в пустую клетку, если там держится */ ignite?: (x: number, y: number, z: number, /** чей огонь */ own?: number) => void,
  /** стрела остановилась после отскока — уронить её предметом (spawnAtLocation, +0.1 по высоте) */
  dropArrow?: (x: number, y: number, z: number, it?: { id: string, count: number, components?: unknown }) => void,
  /** из яйца вылупился цыплёнок; нет места — false */ chick?: (egg: string, x: number, y: number, z: number, yaw: number) => boolean,
  /** жемчуг упал — перенести игрока (ноги) */
  teleport?: (x: number, y: number, z: number) => void, /** стрела в клетке (applyEffectsFromBlocks) */ inside?: (e: Ent, x: number, y: number, z: number, from: number[], to: number[]) => boolean, get: Get, minY: number, random: () => number, list: Ent[], nextId: () => number,
  /** поплавок: видно ли небо и идёт ли дождь над клеткой, частицы, выловленный предмет */ sky?: (x: number, y: number, z: number) => boolean, rain?: (x: number, y: number, z: number) => boolean, fx?: (l: Fx) => void, /** событие для достижений */ feat?: (trigger: string, facts: Facts) => void, fish?: (x: number, y: number, z: number, it: { id: string, count: number, components?: any }, v?: [number, number, number]) => void };
export type Fx = ['wake' | 'splash' | 'bubble' | 'eye' | 'eyeBreak', ...number[]] | /** ракета взорвалась: где, скорость, звёзды */ ['rocket', x: number, y: number, z: number, vx: number, vy: number, vz: number, stars: unknown[]] | /** искра за ракетой */ ['trail', x: number, y: number, z: number, vy: number];

export class Shots {
  env: ShotEnv;
  /** сверка со сценой: появления снарядов из записи, по порядку; шары — по тикам записи (orbs) */
  replay: Spawn[] | null = null; /** сверка: зерно случайного у яйца */ luck: bigint | null = null; /** сверка: что выловили — из записи */ caught: { id: string, count: number }[] | null = null; orbs: Spawn[][] | null = null;
  changed = new Set<Ent>(); gone: number[] = [];
  constructor(env: ShotEnv) { this.env = env; }

  add<T extends Ent>(e: T) { this.env.list.push(e); secTouch(e); this.changed.add(e); return e; }
  base(id: number, x: number, y: number, z: number, v: number[]) {
    return { id: id || this.env.nextId(), x, y, z, vx: v[0], vy: v[1], vz: v[2], xo: x, yo: y, zo: z, tickCount: 0, removed: false, onGround: false, support: null, path: [] };
  }
  remove(e: Ent) { e.removed = true; const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.changed.delete(e); this.gone.push(e.id); }
  /** сверка: этот снаряд уже появился в записи — номер, место и скорость оттуда */
  taped(what: string) { what = what.replace(/^(brown|blue)_egg$/, 'egg'); // сущность у всех яиц одна
    const i = this.replay?.findIndex(s => s[1] === what) ?? -1; return i < 0 ? null : this.replay!.splice(i, 1)[0]; }

  /** Entity.applyEffectsFromBlocks на одном сдвиге: огонь (FIRE_IGNITE: −1 → 0, потом 8 с), лава (LAVA_IGNITE: 15 с), вода гасит —
   *  по шагам и в конце, как у предметов (InsideBlockEffectApplier.StepBasedCollector); плиты, нить, кнопки — env.inside.
   *  Не горит и не подожгли за сдвиг — огонь в 0 (getFireImmuneTicks 0) */
  effects(e: Shot, from: number[], to: number[]) {
    const get = this.env.get, fire0 = e.fire, done: string[] = []; let step = -1, inStep = new Set<string>();
    const flush = () => { for (const t of ['fire', 'lava', 'wet']) if (inStep.delete(t)) done.push(t); };
    eachInside(e, [[...from, ...to]], (x, y, z, it, _p, f, t) => {
      const s = get(x, y, z); if (!s) return false; const n = nm(s);
      if (n === 'air' || n === 'cave_air' || n === 'void_air') return false;
      if (step !== it) { step = it; flush(); }
      if (n === 'fire' || n === 'soul_fire') inStep.add('fire');
      else if (this.env.inside && !this.env.inside(e, x, y, z, f, t) && !fluidOf(s)) return false; // нить и плита: не задел — клетка не «внутри»
      const fl = fluidOf(s);
      if (fl && sweptHits(e, f, t, [x, y, z, x + 1, y + fluidHeight(get, x, y, z, fl), z + 1])) inStep.add(fl.t === 'lava' ? 'lava' : 'wet');
      return true;
    });
    flush();
    for (const t of done) { if (t === 'fire') { if (e.fire < 0) e.fire++; if (e.fire >= 0) e.fire = Math.max(e.fire, 160); } else if (t === 'lava') e.fire = Math.max(e.fire, 300); else e.fire = Math.min(0, e.fire); }
    if (!(e.fire > 0) && !(e.fire > fire0)) e.fire = 0;
  }
  /** хозяин снаряда и все, кто едет с ним вместе: лодка, лошадь, сосед (getRootVehicle, getSelfAndPassengers) */
  private party(e: Ent & Owned): Ent[] {
    const l = this.env.list as Ride[], me = e.mine ? this.env.player?.() : l.find(o => o.id === e.own); if (!me) return []; const at = (me as Ride).aboard, v = l.find(o => !o.removed && (e.mine ? !!o.rider : at !== undefined && o.id === at)), p = v?.rider && !e.mine ? this.env.player?.() : null;
    return v ? [me, v, ...p ? [p] : [], ...l.filter(o => o !== me && v.crew?.includes(o.id))] : [me];
  }
  /** Projectile.checkLeftOwner: коробка снаряда, растянутая на скорость и на 1, больше не задевает хозяина */
  leave(e: Ent & Owned) { if (!e.mine && e.own === undefined || e.left) return; const l = this.party(e); if (!e.mine && !l.length) e.left = true; if (!l.length) return; const a = this.searchBox(e); e.left = !l.some(p => { const b = box(p); return a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2]; }); }
  /** в кого можно попасть: свой снаряд, пока не отлетел, хозяина не заденет; поплавок игрока не цепляет */
  targets(e: Ent & Owned, items = false) { const own = e.left || !e.mine && e.own === undefined ? [] : this.party(e).filter(o => o.kind !== 'player' || !e.mine); return (this.env.pickable?.(this.searchBox(e), items) ?? []).filter(o => o.kind !== 'player' || e.kind !== 'hook' && !(e.mine && !e.left)).filter(o => !own.some(q => q.id === o.id && q.kind === o.kind)); }
  /** ProjectileUtil.computeMargin: коробка цели шире на (тиков − 2) / 20, но не больше 0.3 (первые 2 тика — без запаса) */
  margin(e: Ent) { return Math.max(0, Math.min(f32(.3), f32((e.tickCount - 2) / f32(20)))); }
  /** где искать цели: своя коробка, растянутая на скорость и расширенная на 1 (expandTowards(delta).inflate(1)) */
  searchBox(e: Ent) { const b = box(e); return [Math.min(b[0], b[0] + e.vx) - 1, Math.min(b[1], b[1] + e.vy) - 1, Math.min(b[2], b[2] + e.vz) - 1, Math.max(b[3], b[3] + e.vx) + 1, Math.max(b[4], b[4] + e.vy) + 1, Math.max(b[5], b[5] + e.vz) + 1]; }
  /** ProjectileUtil.getEntityHitResult (снежок, яйцо, жемчуг, пузырёк): ближайшая точка входа в коробку цели, расширенную на запас */
  nearestTarget(e: Ent, f: number[], t: number[]) {
    let best: { t: Ent, p: number[] } | null = null, nd = Number.MAX_VALUE; const m = this.margin(e);
    for (const o of this.targets(e, e.kind === 'hook')) {
      if (o === e) continue; const b = box(o), q = clipBox([b[0] - m, b[1] - m, b[2] - m, b[3] + m, b[4] + m, b[5] + m], f, t); if (!q) continue;
      const d = (q[0] - f[0]) ** 2 + (q[1] - f[1]) ** 2 + (q[2] - f[2]) ** 2; if (d < nd) { nd = d; best = { t: o, p: q }; }
    }
    return best;
  }
  /** ProjectileUtil.getManyEntityHitResult (стрела): точно в коробку — точка входа; иначе в расширенную на запас — если от неё к центру цели
   *  нет блока до коробки; по расстоянию от начала до позиции цели (сортировка устойчивая) */
  arrowTargets(e: Ent, f: number[], t: number[]) {
    return this.manyTargets(this.targets(e), f, t, this.margin(e), e).sort((a, b) => ((a.t.x - f[0]) ** 2 + (a.t.y - f[1]) ** 2 + (a.t.z - f[2]) ** 2) - ((b.t.x - f[0]) ** 2 + (b.t.y - f[1]) ** 2 + (b.t.z - f[2]) ** 2));
  }
  manyTargets(list: Ent[], f: number[], t: number[], m: number, e?: Ent) {
    const out: { t: Ent, p: number[] }[] = [];
    for (const o of list) {
      if (o === e) continue; const b = box(o), q = clipBox(b, f, t) ?? (!e && b[0] <= f[0] && f[0] < b[3] && b[1] <= f[1] && f[1] < b[4] && b[2] <= f[2] && f[2] < b[5] ? f : null); // копьё достаёт и того, в ком начало луча (includeFromEntity)
     
      if (q) { out.push({ t: o, p: q }); continue; }
      if (!(m > 0)) continue;
      const qo = clipBox([b[0] - m, b[1] - m, b[2] - m, b[3] + m, b[4] + m, b[5] + m], f, t); if (!qo) continue;
      let c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; const bh = this.clip(qo, c); if (bh) c = bh.slice(0, 3);
      if (clipBox(b, qo, c)) out.push({ t: o, p: qo });
    }
    return out;
  }
  /** кого достаёт копьё (ProjectileUtil.getHitEntitiesAlong, AttackRange 2…4.5, в творческом до 6.5, запас 0.125): от глаз по взгляду до блока; reach — ещё и на шаг вперёд */
  alongLook(eye: number[], look: number[], max: number, reach: number) {
    const at = (d: number) => eye.map((v, i) => v + look[i] * d), f = at(2), end = at(max + Math.max(0, reach)), h = this.clip(eye, end), t = h ? h.slice(0, 3) : end, d2 = (p: number[]) => (p[0] - eye[0]) ** 2 + (p[1] - eye[1]) ** 2 + (p[2] - eye[2]) ** 2;
    if (h && d2(t) < d2(f)) return []; const m = .125, r = m / 2 + 1;
    return this.manyTargets((this.env.pickable?.([0, 1, 2].map(i => Math.min(f[i], t[i]) - r).concat([0, 1, 2].map(i => Math.max(f[i], t[i]) + r))) ?? []).filter(o => o.kind !== 'player'), f, t, m).map(q => q.t);
  }
  /** Level.clip (COLLIDER, без жидкостей) — BlockGetter.traverseBlocks: клетки по лучу от начальной, в каждой — форма только её блока
   *  (VoxelShape.clip: точка чуть впереди начала уже внутри формы — попадание сразу; иначе ближайшая коробка). Первая клетка с попаданием — ответ,
   *  поэтому верх забора (1,5 блока) луч задевает, только если проходит через клетку самого забора.
   *  Ответ: точка, грань (0…5: −x +x −y +y −z +z), клетка */
  clip(f: number[], t: number[]) {
    if (f[0] === t[0] && f[1] === t[1] && f[2] === t[2]) return null;
    const lerp = (k: number, a: number, b: number) => a + k * (b - a), frac = (v: number) => v - Math.floor(v);
    const T = [0, 1, 2].map(i => lerp(-1e-7, t[i], f[i])), F = [0, 1, 2].map(i => lerp(-1e-7, f[i], t[i])), c = F.map(Math.floor);
    let r = this.clipCell(c[0], c[1], c[2], f, t); if (r) return r;
    const d = [0, 1, 2].map(i => T[i] - F[i]), sg = d.map(Math.sign), td = d.map((v, i) => sg[i] === 0 ? Number.MAX_VALUE : sg[i] / v);
    const tt = [0, 1, 2].map(i => td[i] * (sg[i] > 0 ? 1 - frac(F[i]) : frac(F[i])));
    while (tt[0] <= 1 || tt[1] <= 1 || tt[2] <= 1) {
      const a = tt[0] < tt[1] ? (tt[0] < tt[2] ? 0 : 2) : tt[1] < tt[2] ? 1 : 2;
      c[a] += sg[a]; tt[a] += td[a];
      r = this.clipCell(c[0], c[1], c[2], f, t); if (r) return r;
    }
    return null;
  }
  clipCell(x: number, y: number, z: number, f: number[], t: number[]) {
    const boxes = boxesNear(this.env.get, this.env.minY, [x + .5, y + .5, z + .5, x + .5, y + .5, z + .5], [0, 0, 0]).filter(b => b[6] === x && b[7] === y && b[8] === z);
    if (!boxes.length) return null;
    const df = [t[0] - f[0], t[1] - f[1], t[2] - f[2]]; if (df[0] ** 2 + df[1] ** 2 + df[2] ** 2 < 1e-7) return null;
    const p = [f[0] + df[0] * .001, f[1] + df[1] * .001, f[2] + df[2] * .001];
    if (boxes.some(b => b[0] <= p[0] && p[0] < b[3] && b[1] <= p[1] && p[1] < b[4] && b[2] <= p[2] && p[2] < b[5])) { // уже внутри: грань — против самого сильного направления (Direction.getApproximateNearest)
      let best = -Infinity, face = 0; for (const [ax, sgn] of [[1, -1], [1, 1], [2, -1], [2, 1], [0, -1], [0, 1]]) { const v = df[ax] * sgn; if (v > best) { best = v; face = ax * 2 + (sgn > 0 ? 0 : 1); } }
      return [p[0], p[1], p[2], face, x, y, z];
    }
    let best: number[] | null = null, bd = Infinity;
    for (const b of boxes) {
      const q = clipBox(b, f, t); if (!q) continue;
      const dd = (q[0] - f[0]) ** 2 + (q[1] - f[1]) ** 2 + (q[2] - f[2]) ** 2; if (dd >= bd) continue;
      const face = [0, 1, 2].map(a => Math.abs(q[a] - b[a]) < 1e-7 ? a * 2 : Math.abs(q[a] - b[a + 3]) < 1e-7 ? a * 2 + 1 : -1).find(v => v >= 0) ?? 3;
      bd = dd; best = [q[0], q[1], q[2], face, x, y, z];
    }
    return best;
  }
}

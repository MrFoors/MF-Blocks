// Опыт (Э7): пузырёк опыта (ThrownExperienceBottle) летит из раздатчика, разбивается о блок — шары опыта (ExperienceOrb).
// Пузырёк: ThrowableProjectile.tick — тяжесть 0.07, сопротивление 0.99 (в воде 0.8), луч по скорости до блока — там разбился.
// Шар: тяжесть 0.03 (если не внутри блока), в воде всплывает, скольжение 0.98 × трение блока, отскок 0.4; раз в 20 тиков
// сливается с такими же (номер отличается на кратное 40, те же очки); живёт 6000 тиков. Игрока нет — к игроку не летит.
import { GEAR } from '../world/gen/items.ts';
import { fluidOf } from '../world/fluid.ts';
import { GameRandom } from '../random.ts';
import { SIZE, dims, box, boxesNear, clipBox, eachInside, f32, fluidHeight, fluidPush, friction, move, nm, onPos, secTouch, sweptHits, type Ent, type Get } from './base.ts';

/** брошенное (ThrowableProjectile): пузырёк опыта (тяжесть 0.07) или снежок/яйцо (0.03) */
/** Mth.sin / Mth.cos — по таблице из 65536 значений, как в игре */
const SIN = Float32Array.from({ length: 65536 }, (_, i) => Math.sin(i / 10430.378350470453));
const ix = (v: number) => ((Math.trunc(v) % 65536) + 65536) % 65536;
export const msin = (r: number) => SIN[ix(r * 10430.378350470453)], mcos = (r: number) => SIN[ix(r * 10430.378350470453 + 16384)];
export type Bottle = Ent & { kind: 'bottle', wet: boolean, what: string, /** remainingFireTicks: > 0 — горит */ fire: number } & Shot;
/** снаряд игрока: пока не отлетел (left), в него самого не попадает (Projectile.leftOwner) */
type Shot = { mine?: boolean, left?: boolean, /** номер моба, который стрелял; урон на единицу скорости */ own?: number, base?: number, /** вид стрелявшего (эффект стрелы) */ from?: string };
/** стрела (AbstractArrow): летит (тяжесть 0.05 после шага), втыкается в блок и лежит до 1200 тиков; блок под ней пропал — падает */
export type Arrow = Ent & { kind: 'arrow', inGround: boolean, life: number, last: string | null, wet: boolean, fire: number, /** куда смотрит (по скорости в полёте) — для картинки */ dir: number[],
  /** трезубец (ThrownTrident): каким предметом был, сколько тиков в блоке, уже ранил или полежал — больше никого не заденет */ trident?: { id: string, count: number, components?: any }, ground?: number, dealt?: boolean } & Shot;
/** поплавок удочки (FishingHook): летит → качается на воде или держит сущность; случайное — от зерна (rnd — своё, sync — от UUID и времени мира) */
export type Hook = Ent & { kind: 'hook', fire: number, wet: boolean, first: boolean, state: 0 | 1 | 2, hooked: Ent | null, life: number, biting: boolean, dry: number, nibble: number, lured: number, hookedT: number, angle: number, open: boolean,
  rnd: GameRandom, sync: GameRandom, uuid: bigint, time: bigint, /** ноги хозяина */ owner: number[] };
/** таблица добычи fishing (LootTable): что — [вес, предмет, доля износа до]. ponytail: лук, удочка и книга из сокровищ — без зачарований; бамбук (только в джунглях) не ловится */
const FISH: [number, string, number?][] = [[60, 'cod'], [25, 'salmon'], [2, 'tropical_fish'], [13, 'pufferfish']],
  JUNK: [number, string, number?][] = [[17, 'lily_pad'], [10, 'leather_boots', .9], [10, 'leather'], [10, 'bone'], [10, 'potion'], [5, 'string'], [2, 'fishing_rod', .9], [10, 'bowl'], [5, 'stick'], [1, 'ink_sac'], [10, 'tripwire_hook'], [10, 'rotten_flesh']],
  TREASURE: [number, string, number?][] = [[1, 'name_tag'], [1, 'saddle'], [1, 'bow', .25], [1, 'fishing_rod', .25], [1, 'book'], [1, 'nautilus_shell']];
const pick = <T extends [number, ...unknown[]]>(l: T[], r: number) => { let n = r * l.reduce((a, e) => a + e[0], 0); return l.find(e => (n -= e[0]) < 0) ?? l[0]; };
/** что поймалось; open — открытая вода (только в ней — сокровища), r — случайное */
export function fishLoot(open: boolean, r: () => number): { id: string, count: number, components?: any } {
  const [, table] = pick<[number, typeof FISH]>([[10, JUNK], ...(open ? [[5, TREASURE] as [number, typeof FISH]] : []), [85, FISH]], r()), [, id, wear] = pick(table, r()), d = wear && GEAR[id]?.d ? Math.floor((1 - r() * wear) * GEAR[id].d!) : 0; // setDamage: доля — сколько прочности осталось
  return { id: 'minecraft:' + id, count: id === 'ink_sac' ? 10 : 1, ...(d ? { components: { 'minecraft:damage': d } } : id === 'potion' ? { components: { 'minecraft:potion_contents': { potion: 'minecraft:water' } } } : {}) };
}
export type Orb = Ent & { kind: 'xp', value: number, count: number, age: number };
/** [номер, тип, x, y, z, vx, vy, vz] — появление из записи игры */
type Spawn = [number, string, number, number, number, number, number, number, string?];
export type XpEnv = { /** звук у сущности; случайная высота — не из random сцены */ sound?: (e: Ent, ev: string, vol: number, pitch: number) => void, /** снаряд попал в блок: клетка, грань, точка — onProjectileHit */ hit?: (x: number, y: number, z: number, face: number, pt: number[], e: Arrow | Bottle) => void,
  /** игрок «Прогулки» как сущность, высота его глаз; ignored — умер: шарики к нему не летят */ player?: () => Ent | null, eye?: () => number, ignored?: () => boolean,
  /** сущности, в которые может попасть снаряд (canBeHitByProjectile: вагонетки, зажжённый TNT, падающие блоки), в порядке игры */
  pickable?: (b: number[], /** и предметы — для поплавка */ items?: boolean) => Ent[],
  /** снаряд попал в сущность с уроном (hurtOrSimulate): удалось ли ранить (вагонетка — да, TNT и падающий блок — нет) */
  hitEntity?: (p: Arrow | Bottle, t: Ent, dmg: number) => boolean,
  /** стрела остановилась после отскока — уронить её предметом (spawnAtLocation, +0.1 по высоте) */
  dropArrow?: (x: number, y: number, z: number) => void,
  /** жемчуг упал — перенести игрока (ноги) */
  teleport?: (x: number, y: number, z: number) => void, /** стрела в клетке (applyEffectsFromBlocks) */ inside?: (e: Ent, x: number, y: number, z: number, from: number[], to: number[]) => boolean, get: Get, minY: number, random: () => number, list: Ent[], nextId: () => number,
  /** поплавок: видно ли небо и идёт ли дождь над клеткой, частицы, выловленный предмет */ sky?: (x: number, y: number, z: number) => boolean, rain?: (x: number, y: number, z: number) => boolean, fx?: (l: Fx) => void, fish?: (x: number, y: number, z: number, it: { id: string, count: number, components?: any }, v: [number, number, number]) => void };
type Fx = ['wake' | 'splash' | 'bubble', ...number[]];

/** ExperienceOrb.getExperienceValue: самый крупный шар, который влезает */
const SIZES = [2477, 1237, 617, 307, 149, 73, 37, 17, 7, 3, 1];
export const orbValue = (n: number) => SIZES.find(s => n >= s)!;

export class XpEntities {
  env: XpEnv;
  /** сверка со сценой: появления пузырьков из записи, по порядку; шары — по тикам записи (orbs) */
  replay: Spawn[] | null = null; /** сверка: что выловили — из записи */ caught: { id: string, count: number }[] | null = null; orbs: Spawn[][] | null = null;
  changed = new Set<Ent>(); gone: number[] = [];
  constructor(env: XpEnv) { this.env = env; }

  private add<T extends Ent>(e: T) { this.env.list.push(e); secTouch(e); this.changed.add(e); return e; }
  private base(id: number, x: number, y: number, z: number, v: number[]) {
    return { id: id || this.env.nextId(), x, y, z, vx: v[0], vy: v[1], vz: v[2], xo: x, yo: y, zo: z, tickCount: 0, removed: false, onGround: false, support: null, path: [] };
  }
  remove(e: Ent) { e.removed = true; const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.changed.delete(e); this.gone.push(e.id); }

  /** ProjectileDispenseBehavior: из центра + 0.7 по направлению и 0.1 вверх; Projectile.shoot — направление (вверх не прибавляется)
   *  + разброс triangle(0, 0.0172275 × разброс) по осям, × сила. Снежок и яйцо: разброс 6, сила 1.1; пузырёк: 3 и 1.1 × 1.25 */
  dispense(x: number, y: number, z: number, d: number[], what = 'experience_bottle') {
    const R = this.env.random, bottle = what === 'experience_bottle', tri = () => .0172275 * f32(bottle ? 3 : 6) * (R() - R()), pow = bottle ? f32(f32(1.1) * f32(1.25)) : f32(1.1);
    let p = [x + .5 + .7 * d[0], y + .5 + .7 * d[1] + .1, z + .5 + .7 * d[2]], v = [(d[0] + tri()) * pow, (d[1] + tri()) * pow, (d[2] + tri()) * pow], id = 0;
    if (this.replay) { const i = this.replay.findIndex(s => s[1] === what); if (i >= 0) { const s = this.replay.splice(i, 1)[0]; id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; } }
    if (what === 'arrow') return this.add<Arrow>({ ...this.base(id, p[0], p[1], p[2], v), kind: 'arrow', inGround: false, life: 0, last: null, wet: false, fire: 0, dir: [...v] });
    return this.add<Bottle>({ ...this.base(id, p[0], p[1], p[2], v), kind: 'bottle', wet: false, what, fire: 0 });
  }

  /** игрок бросает или стреляет (Projectile.spawnProjectileFromRotation → shootFromRotation): из глаз −0.1 (ThrowableItemProjectile, AbstractArrow), направление по
   *  повороту (Mth.sin/cos — таблица), разброс (getMovementToShoot: triangle 0.0172275 · неточность), плюс движение игрока (по вертикали — только в воздухе).
   *  Снежок и яйцо — сила 1.5, пузырёк — 0.7 и на 20° выше, лук — 3 · натяжение (BowItem.getPowerForTime) */
  shootFrom(what: string, x: number, y: number, z: number, eye: number, yaw: number, pitch: number, move: number[], onGround: boolean, held = 20, item?: Arrow['trident']) { // what: снаряд, 'bow' или 'crossbow' (заряженный)
    const R = this.env.random, rad = f32(Math.PI / 180), xbow = what === 'crossbow', bow = what === 'bow' || xbow, trident = what === 'trident';
    let pow = what === 'experience_bottle' ? f32(.7) : f32(1.5);
    if (trident) pow = 2.5; // TridentItem: PROJECTILE_SHOOT_POWER
    else if (xbow) pow = f32(3.15); // CrossbowItem: ARROW_POWER
    else if (bow) { let k = f32(held / f32(20)); k = f32(f32(f32(k * k) + f32(k * f32(2))) / f32(3)); if (k > 1) k = 1; if (k < .1) return null; pow = f32(k * f32(3)); }
    const yOff = what === 'experience_bottle' ? -20 : 0, xr = f32(pitch), yr = f32(yaw);
    let xd = f32(-msin(f32(yr * rad)) * mcos(f32(xr * rad))), yd = -msin(f32(f32(xr + yOff) * rad)), zd = f32(mcos(f32(yr * rad)) * mcos(f32(xr * rad)));
    if (xbow) { const rx = f32(xr * rad), ry = f32(-yr * rad); xd = f32(msin(ry) * mcos(rx)); yd = -msin(rx); zd = f32(mcos(ry) * mcos(rx)); move = [0, 0, 0]; } // арбалет: getViewVector (calculateViewVector), projectile.shoot — без скорости стрелка
    const l = Math.sqrt(xd * xd + yd * yd + zd * zd), n = l < 1e-5 ? [0, 0, 0] : [xd / l, yd / l, zd / l], tri = () => .0172275 * (R() - R());
    let v = [(n[0] + tri()) * pow + move[0], (n[1] + tri()) * pow + (onGround ? 0 : move[1]), (n[2] + tri()) * pow + move[2]], p = [x, y + f32(eye) - f32(.1), z], id = 0;
    const kind = bow ? 'arrow' : what;
    if (this.replay) { const i = this.replay.findIndex(s => s[1] === kind); if (i >= 0) { const s = this.replay.splice(i, 1)[0]; id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; } }
    if (bow || trident) return this.add<Arrow>({ mine: true, ...this.base(id, p[0], p[1], p[2], v), kind: 'arrow', inGround: false, life: 0, last: null, wet: false, fire: 0, dir: [...v], ...(trident ? { trident: item ?? { id: 'minecraft:trident', count: 1 } } : {}) });
    return this.add<Bottle>({ mine: true, ...this.base(id, p[0], p[1], p[2], v), kind: 'bottle', wet: false, what: kind, fire: 0 });
  }

  /** скелет стреляет (AbstractSkeleton.performRangedAttack): от глаз − 0.1 в треть роста цели, чем дальше — тем выше; сила 1.6, разброс и урон — по сложности */
  mobShot(e: Ent, eye: number, t: Ent, diff: number) {
    const R = this.env.random, tri = () => .0172275 * f32(14 - diff * 4) * (R() - R()), y = e.y + eye - f32(.1); let base = 2 + diff * .11 + .57425 * (R() - R()); const xd = t.x - e.x, zd = t.z - e.z, yd = t.y + dims(t)[1] * .3333333333333333 - y + Math.sqrt(xd * xd + zd * zd) * f32(.2), l = Math.hypot(xd, yd, zd) || 1;
    let p = [e.x, y, e.z], v = [xd, yd, zd].map(q => (q / l + tri()) * f32(1.6)), id = 0;
    if (this.replay) { const i = this.replay.findIndex(s => s[1] === 'arrow'); if (i >= 0) { const s = this.replay.splice(i, 1)[0]; id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; base = +(s[8] || 2); } }
    return this.add<Arrow>({ ...this.base(id, p[0], p[1], p[2], v), kind: 'arrow', own: e.id, base, from: (e as { type?: string }).type, inGround: false, life: 0, last: null, wet: false, fire: 0, dir: [...v] });
  }

  tick(e: Ent) { if (e.kind === 'bottle') this.fly(e as Bottle); else if (e.kind === 'arrow') this.arrow(e as Arrow); else if (e.kind === 'hook') this.bob(e as Hook); else this.orb(e as Orb); }

  private thud(e: Arrow) { this.env.sound?.(e, e.trident ? 'item.trident.hit_ground' : 'entity.arrow.hit', 1, 1.2 / (Math.random() * .2 + .9)); }
  /** AbstractArrow.tick */
  private arrow(e: Arrow) {
    if ((e.ground ?? 0) > 4) e.dealt = true; // ThrownTrident.tick
    const get = this.env.get, X = Math.floor(e.x), Y = Math.floor(e.y), Z = Math.floor(e.z), here = get(X, Y, Z) ?? null;
    if (here && Y >= this.env.minY && boxesNear(get, this.env.minY, [e.x, e.y, e.z, e.x, e.y, e.z], [0, 0, 0]).some(b => b[6] === X && b[7] === Y && b[8] === Z && b[0] <= e.x && e.x < b[3] && b[1] <= e.y && e.y < b[4] && b[2] <= e.z && e.z < b[5])) { e.vx = e.vy = e.vz = 0; e.inGround = true; } // форма блока только своей клетки содержит точку (AABB.contains)
    e.xo = e.x; e.yo = e.y; e.zo = e.z;
    if (e.wet) e.fire = Math.min(0, e.fire); // isInWaterOrRain → clearFire (дождя в сценах нет — ponytail)
    if (!e.inGround) e.ground = 0; else {
      e.ground = (e.ground ?? 0) + 1;
      const a = [e.x - .06, e.y - .06, e.z - .06, e.x + .06, e.y + .06, e.z + .06];
      if (e.last !== here && !boxesNear(get, this.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] && b[3] > a[0] && b[1] < a[4] && b[4] > a[1] && b[2] < a[5] && b[5] > a[2])) { // shouldFall → startFalling
        const R = this.env.random; e.inGround = false; e.vx *= f32(R() * .2); e.vy *= f32(R() * .2); e.vz *= f32(R() * .2); e.life = 0;
      } else if (++e.life >= 1200) { this.remove(e); return; } // tickDespawn
      this.effects(e, [e.x, e.y, e.z], [e.x, e.y, e.z]); // воткнутая: огонь не убывает (baseTick не идёт) — горит, пока лежит
      return;
    }
    this.leave(e); const mv = [e.vx, e.vy, e.vz]; if (e.vx || e.vy || e.vz) e.dir = mv; // шаг и поворот — по скорости в начале тика
    if (e.wet) { const k = f32(e.trident ? .99 : .6); e.vx *= k; e.vy *= k; e.vz *= k; } // getWaterInertia — скорость тормозит, но шаг этого тика — прежний (movement взят до неё)
    const from = [e.x, e.y, e.z], end = [e.x + mv[0], e.y + mv[1], e.z + mv[2]], hit = this.clip(from, end), bt = hit ? hit.slice(0, 3) : end;
    const one = e.trident && !e.dealt ? this.nearestTarget(e, from, bt) : null, hits = e.trident ? one ? [one] : [] : this.arrowTargets(e, from, bt), to = hits.length ? hits[0].p : bt; // stepMoveAndHit: сущности на пути до блока — ближайшая (по её позиции) первой
    e.x = to[0]; e.y = to[1]; e.z = to[2]; this.effects(e, from, to); // сначала блоки на пути, потом попадание
    if (hits.length) { if (!e.removed) for (const h of hits) { this.arrowHit(e, h.t); if (e.removed) break; } } // hitTargetsOrDeflectSelf: пока стрела жива
    else if (hit && !e.removed) { // onHitBlock: запомнить блок, отойти на 0.05 назад, воткнуться
      e.last = get(hit[4], hit[5], hit[6]) ?? null; this.env.hit?.(hit[4], hit[5], hit[6], hit[3], hit, e);
      const d = f32(.05); e.x -= Math.sign(e.vx) * d; e.y -= Math.sign(e.vy) * d; e.z -= Math.sign(e.vz) * d; e.vx = e.vy = e.vz = 0; e.inGround = true; this.thud(e);
    }
    if (!e.wet) { const k = f32(.99); e.vx *= k; e.vy *= k; e.vz *= k; }
    if (!e.inGround) e.vy -= .05;
    e.wet = fluidPush(e, get, !e.inGround).water > 0; this.changed.add(e); // super.tick → baseTick: течение толкает, пока летит (isPushedByFluid = !inGround)
    if (e.fire > 0) e.fire--; // baseTick: горит — убывает (урон снаряду ничего не делает)
  }
  /** Entity.applyEffectsFromBlocks на одном сдвиге: огонь (FIRE_IGNITE: −1 → 0, потом 8 с), лава (LAVA_IGNITE: 15 с), вода гасит —
   *  по шагам и в конце, как у предметов (InsideBlockEffectApplier.StepBasedCollector); плиты, нить, кнопки — env.inside.
   *  Не горит и не подожгли за сдвиг — огонь в 0 (getFireImmuneTicks 0) */
  private effects(e: Arrow | Bottle, from: number[], to: number[]) {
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

  /** FishingHook: заброс из глаз (на 0.3 вперёд) по взгляду, скорость ≈ 1.1 */
  cast(x: number, y: number, z: number, eye: number, yaw: number, pitch: number) {
    const R = this.env.random, rad = f32(Math.PI / 180), a = f32(f32(-f32(yaw) * rad) - f32(Math.PI)), yc = mcos(a), ys = msin(a), xc = -mcos(f32(-f32(pitch) * rad)), xs = msin(f32(-f32(pitch) * rad));
    const m = [-ys, Math.max(-5, Math.min(5, f32(-f32(xs / xc)))), -yc], d = Math.hypot(...m); let v = m.map(q => q * (.6 / d + .5 + .0103365 * (R() - R()))), p = [x - ys * .3, y + f32(eye), z - yc * .3], id = 0, uuid = BigInt(Math.floor(R() * 2 ** 48)), time = 0n, seed = BigInt(Math.floor(R() * 2 ** 48));
    if (this.replay) { const i = this.replay.findIndex(s => s[1] === 'fishing_bobber'); if (i >= 0) { const s = this.replay.splice(i, 1)[0]; id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; [uuid, time] = s[8]!.split(':').map(BigInt); seed = 0n; } }
    return this.add<Hook>({ ...this.base(id, p[0], p[1], p[2], v), kind: 'hook', fire: 0, wet: false, first: true, state: 0, hooked: null, life: 0, biting: false, dry: 0, nibble: 0, lured: 0, hookedT: 0, angle: 0, open: true, rnd: new GameRandom(seed), sync: new GameRandom(0n), uuid, time, owner: [x, y, z] });
  }
  private bite(e: Hook, on: boolean) { if (e.biting === on) return; e.biting = on; if (on) e.vy = f32(f32(-.4) * f32(f32(e.sync.float() * f32(f32(1) - f32(.6))) + f32(.6))); }
  /** FishingHook.tick */
  private bob(e: Hook) {
    const get = this.env.get, R = e.rnd; e.sync.seed(e.uuid ^ ++e.time); e.xo = e.x; e.yo = e.y; e.zo = e.z; this.changed.add(e);
    const v0 = [e.vx, e.vy, e.vz], was = e.wet; e.wet = fluidPush(e, get).water > 0; // baseTick: течение толкает; вошёл в воду — брызги (случайное тратится и на сервере)
    if (e.wet && !was && !e.first) { R.float(); R.float(); for (let i = 0; i < 30; i++) R.double(); this.env.fx?.(['splash', e.x, e.y, e.z, ...v0]); } e.first = false;
    if (e.fire > 0) e.fire--;
    if ((e.x - e.owner[0]) ** 2 + (e.y - e.owner[1]) ** 2 + (e.z - e.owner[2]) ** 2 > 1024) { this.remove(e); return; } // дальше 32 блоков — обрыв
    if (e.onGround) { if (++e.life >= 1200) { this.remove(e); return; } } else e.life = 0;
    const X = Math.floor(e.x), Y = Math.floor(e.y), Z = Math.floor(e.z), fl = fluidOf(get(X, Y, Z) ?? undefined), water = fl?.t === 'water', h = water ? fluidHeight(get, X, Y, Z, fl!) : 0;
    if (e.state === 0) {
      if (e.hooked) { e.vx = e.vy = e.vz = 0; e.state = 1; return; }
      if (h > 0) { e.vx *= .3; e.vy *= .2; e.vz *= .3; e.state = 2; return; }
      const from = [e.x, e.y, e.z], to = [e.x + e.vx, e.y + e.vy, e.z + e.vz], hit = this.clip(from, to), ent = this.nearestTarget(e, from, hit ? hit.slice(0, 3) : to); // checkCollision
      if (ent) e.hooked = ent.t;
      else if (hit) { this.env.hit?.(hit[4], hit[5], hit[6], hit[3], hit, e as unknown as Bottle); const l = Math.hypot(e.vx, e.vy, e.vz), k = l < 1e-5 ? 0 : ((hit[0] - e.x) ** 2 + (hit[1] - e.y) ** 2 + (hit[2] - e.z) ** 2) / l; e.vx *= k; e.vy *= k; e.vz *= k; }
    } else if (e.state === 1) { const t = e.hooked!; if (t.removed) { e.hooked = null; e.state = 0; } else { e.x = t.x; e.y = t.y + dims(t)[1] * .8; e.z = t.z; } return; }
    else {
      let force = e.y + e.vy - Y - h; if (Math.abs(force) < .01) force += Math.sign(force) * .1;
      e.vx *= .9; e.vy -= force * R.float() * .2; e.vz *= .9;
      e.open = e.nibble <= 0 && e.hookedT <= 0 || e.open && e.dry < 10 && this.openWater(X, Y, Z);
      if (h > 0) { e.dry = Math.max(0, e.dry - 1); if (e.biting) e.vy += -.1 * e.sync.float() * e.sync.float(); this.fishing(e, X, Y, Z); } else e.dry = Math.min(10, e.dry + 1);
    }
    if (!water && !e.onGround && !e.hooked) e.vy -= f32(.03);
    const from = [e.x, e.y, e.z]; e.path = []; move(e, get, this.env.minY, f32(.03)); this.effects(e as unknown as Bottle, from, [e.x, e.y, e.z]);
    if (e.state === 0 && (e.onGround || e.hcol)) e.vx = e.vy = e.vz = 0;
    e.vx *= .92; e.vy *= .92; e.vz *= .92;
  }
  /** FishingHook.catchingFish: ждёт 5–30 с, рыба плывёт 1–4 с (дорожка пузырей), клюёт 1–2 с; дождь ускоряет, без неба — медленнее */
  private fishing(e: Hook, X: number, Y: number, Z: number) {
    const R = e.rnd, F = f32, water = (x: number, z: number) => /^minecraft:water\b/.test(this.env.get(Math.floor(x), Math.floor(e.y), Math.floor(z)) ?? ''), top = Math.floor(e.y) + 1; let sp = 1;
    if (R.float() < .25 && this.env.rain?.(X, Y + 1, Z)) sp++; if (R.float() < .5 && !(this.env.sky?.(X, Y + 1, Z) ?? true)) sp--;
    if (e.nibble > 0) { if (--e.nibble <= 0) { e.lured = e.hookedT = 0; this.bite(e, false); } }
    else if (e.hookedT > 0) {
      e.hookedT -= sp;
      if (e.hookedT > 0) { e.angle = F(e.angle + F(R.tri(0, 9.188))); const a = F(e.angle * F(Math.PI / 180)), s = msin(a), c = mcos(a), x = e.x + F(F(s * e.hookedT) * F(.1)), z = e.z + F(F(c * e.hookedT) * F(.1));
        if (water(x, z)) { if (R.float() < F(.15)) this.env.fx?.(['bubble', x, top - .1, z, s * .1, .1, c * .1]); this.env.fx?.(['wake', x, top, z, c * .04, .01, -s * .04]); this.env.fx?.(['wake', x, top, z, -c * .04, .01, s * .04]); } }
      else { R.float(); R.float(); this.env.sound?.(e, 'entity.fishing_bobber.splash', .25, 1 + (Math.random() - Math.random()) * .4); for (let i = 0; i < 6; i++) { const q = () => (Math.random() - .5) * .5; this.env.fx?.(['bubble', e.x + q(), e.y + .5, e.z + q(), 0, .1, 0]); this.env.fx?.(['wake', e.x + q(), e.y + .5, e.z + q(), q() * .4, .05, q() * .4]); }
        e.nibble = 20 + R.int(21); this.bite(e, true); }
    } else if (e.lured > 0) {
      e.lured -= sp; let ch = F(.15); if (e.lured < 20) ch = F(ch + F((20 - e.lured) * F(.05))); else if (e.lured < 40) ch = F(ch + F((40 - e.lured) * F(.02))); else if (e.lured < 60) ch = F(ch + F((60 - e.lured) * F(.01)));
      if (R.float() < ch) { const a = F(F(R.float() * 360) * F(Math.PI / 180)), d = F(F(R.float() * 35) + 25), x = e.x + F(msin(a) * d) * .1, z = e.z + F(mcos(a) * d) * .1;
        if (water(x, z)) for (let i = 2 + R.int(2); i > 0; i--) this.env.fx?.(['splash', x, top, z]); }
      if (e.lured <= 0) { e.angle = F(R.float() * 360); e.hookedT = 20 + R.int(61); }
    } else e.lured = 100 + R.int(501);
  }
  /** calculateOpenWater: 5×5, слои −1…2 — вода-источник, выше воздух (или кувшинки) */
  private openWater(X: number, Y: number, Z: number) {
    let prev = 0; // 0 — не годится, 1 — вода, 2 — воздух
    for (let y = -1; y <= 2; y++) { let l = -1; for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { const s = this.env.get(X + x, Y + y, Z + z), t = !s || /^minecraft:(air|cave_air|void_air|lily_pad)\b/.test(s) ? 2 : fluidOf(s)?.t === 'water' && /^minecraft:(water\[level=0\]|bubble_column|kelp|seagrass|tall_seagrass)/.test(s) ? 1 : 0; if (l >= 0 && l !== t) return false; l = t; }
      if (l === 0 || l === 2 && prev === 0 || l === 1 && prev === 2) return false; prev = l; }
    return true;
  }
  /** FishingHook.retrieve: подтянуть зацепленное или вытащить улов; ответ — износ удочки */
  reel(e: Hook) {
    let dmg = 0; const [x, y, z] = e.owner, d = [x - e.x, y - e.y, z - e.z];
    if (e.hooked) { const t = e.hooked; t.vx += d[0] * .1; t.vy += d[1] * .1; t.vz += d[2] * .1; dmg = t.kind === 'item' ? 3 : 5; }
    else if (e.nibble > 0) { const R = this.env.random; dmg = 1;
      this.env.fish?.(e.x, e.y, e.z, this.caught?.shift() ?? fishLoot(e.open, R), [d[0] * .1, d[1] * .1 + Math.sqrt(Math.sqrt(d[0] ** 2 + d[1] ** 2 + d[2] ** 2)) * .08, d[2] * .1]);
      this.one(x, y + .5, z + .5, 1 + Math.floor(R() * 6)); } // шарик опыта у игрока
    if (e.onGround) dmg = 2; this.remove(e); return dmg;
  }

  /** ThrowableProjectile.tick */
  private fly(e: Bottle) {
    e.xo = e.x; e.yo = e.y; e.zo = e.z;
    e.vy -= e.what === 'experience_bottle' ? .07 : .03; // applyGravity
    const k = e.wet ? f32(.8) : f32(.99); e.vx *= k; e.vy *= k; e.vz *= k; // applyInertia
    const from = [e.x, e.y, e.z], to = [e.x + e.vx, e.y + e.vy, e.z + e.vz], hit = this.clip(from, to), bt = hit ? hit.slice(0, 3) : to;
    const ent = this.nearestTarget(e, from, bt); // getHitResultOnMoveVector: сущность ближе блока (коробка шире на computeMargin) — попадание в неё
    const p = ent ? ent.p : hit ?? to; e.x = p[0]; e.y = p[1]; e.z = p[2];
    this.effects(e, from, p.slice(0, 3)); // applyEffectsFromBlocks: огонь, лава, вода; плиты и нить
    e.wet = fluidPush(e, this.env.get, false).water > 0; // baseTick: в воде ли
    if (e.fire > 0) e.fire--;
    this.changed.add(e);
    if (ent) { // onHitEntity: снежок, яйцо, жемчуг — урон 0 (вагонетка вздрагивает); потом onHit, как об блок, но без onProjectileHit
      if (e.what !== 'experience_bottle') this.env.hitEntity?.(e, ent.t, 0);
      if (e.what === 'ender_pearl') this.env.teleport?.(from[0], from[1], from[2]);
      if (e.what === 'experience_bottle') this.smash(e, ent.p, [-e.vx, -e.vy, -e.vz]); else this.remove(e);
    } else if (hit) { this.env.hit?.(hit[4], hit[5], hit[6], hit[3], hit, e);
      if (e.what === 'ender_pearl') this.env.teleport?.(from[0], from[1], from[2]); // ThrownEnderpearl.onHit: хозяина — в oldPosition (место в начале тика, не в блок)
      if (e.what === 'experience_bottle') this.smash(e, hit, hit[3]); else this.remove(e); } else this.leave(e); // onHitBlock → onProjectileHit; снежок и яйцо исчезают (яйцо: цыплёнок 1/8 — мобов нет)
  }
  /** Projectile.checkLeftOwner: коробка снаряда, растянутая на скорость и на 1, больше не задевает хозяина */
  private leave(e: Ent & Shot) { if (!e.mine && e.own === undefined || e.left) return; const p = e.mine ? this.env.player?.() : this.env.list.find(o => o.id === e.own); if (!e.mine && !p) e.left = true; if (!p) return; const a = this.searchBox(e), b = box(p); e.left = !(a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2]); }
  /** в кого можно попасть: свой снаряд, пока не отлетел, хозяина не заденет; поплавок игрока не цепляет */
  private targets(e: Ent & Shot, items = false) { return (this.env.pickable?.(this.searchBox(e), items) ?? []).filter(o => o.kind !== 'player' || e.kind !== 'hook' && !(e.mine && !e.left)).filter(o => e.own === undefined || o.id !== e.own || e.left); }
  /** ExperienceOrb.hurtServer: здоровье 5, урон отнимается целым — кончилось — шар исчезает (взрыв). Снаряды не ранятся (Projectile.hurtServer — false) */
  hurt(e: Ent, d: number) { if (e.kind !== 'xp' || e.removed) return; const o = e as Orb & { health?: number }; o.health = Math.trunc((o.health ?? 5) - d); if (o.health <= 0) this.remove(o); }
  /** ProjectileUtil.computeMargin: коробка цели шире на (тиков − 2) / 20, но не больше 0.3 (первые 2 тика — без запаса) */
  private margin(e: Ent) { return Math.max(0, Math.min(f32(.3), f32((e.tickCount - 2) / f32(20)))); }
  /** где искать цели: своя коробка, растянутая на скорость и расширенная на 1 (expandTowards(delta).inflate(1)) */
  private searchBox(e: Ent) { const b = box(e); return [Math.min(b[0], b[0] + e.vx) - 1, Math.min(b[1], b[1] + e.vy) - 1, Math.min(b[2], b[2] + e.vz) - 1, Math.max(b[3], b[3] + e.vx) + 1, Math.max(b[4], b[4] + e.vy) + 1, Math.max(b[5], b[5] + e.vz) + 1]; }
  /** ProjectileUtil.getEntityHitResult (снежок, яйцо, жемчуг, пузырёк): ближайшая точка входа в коробку цели, расширенную на запас */
  private nearestTarget(e: Ent, f: number[], t: number[]) {
    let best: { t: Ent, p: number[] } | null = null, nd = Number.MAX_VALUE; const m = this.margin(e);
    for (const o of this.targets(e, e.kind === 'hook')) {
      if (o === e) continue; const b = box(o), q = clipBox([b[0] - m, b[1] - m, b[2] - m, b[3] + m, b[4] + m, b[5] + m], f, t); if (!q) continue;
      const d = (q[0] - f[0]) ** 2 + (q[1] - f[1]) ** 2 + (q[2] - f[2]) ** 2; if (d < nd) { nd = d; best = { t: o, p: q }; }
    }
    return best;
  }
  /** ProjectileUtil.getManyEntityHitResult (стрела): точно в коробку — точка входа; иначе в расширенную на запас — если от неё к центру цели
   *  нет блока до коробки; по расстоянию от начала до позиции цели (сортировка устойчивая) */
  private arrowTargets(e: Ent, f: number[], t: number[]) {
    return this.manyTargets(this.targets(e), f, t, this.margin(e), e).sort((a, b) => ((a.t.x - f[0]) ** 2 + (a.t.y - f[1]) ** 2 + (a.t.z - f[2]) ** 2) - ((b.t.x - f[0]) ** 2 + (b.t.y - f[1]) ** 2 + (b.t.z - f[2]) ** 2));
  }
  private manyTargets(list: Ent[], f: number[], t: number[], m: number, e?: Ent) {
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
  /** AbstractArrow.onHitEntity: урон — ⌈скорость × 2⌉; ранил — стрела исчезает; нет (TNT, падающий блок) — отскок назад (×−0.1),
   *  почти остановилась — падает предметом. Крит (полный лук, арбалет) — ponytail: добавка случайная, у нас без неё */
  private arrowHit(e: Arrow, t: Ent) {
    if (e.trident) { e.dealt = true; this.env.sound?.(e, 'item.trident.hit', 1, 1); this.env.hitEntity?.(e, t, 8); e.vx *= -.01; e.vy *= -.1; e.vz *= -.01; return; } // ThrownTrident.onHitEntity: отскок REVERSE ×(0.02, 0.2, 0.02)
    const pow = f32(Math.hypot(e.vx, e.vy, e.vz)), dmg = Math.ceil(Math.max(0, pow * (e.base ?? 2)));
    if (this.env.hitEntity?.(e, t, dmg)) { this.thud(e); this.remove(e); return; }
    e.vx *= -.1; e.vy *= -.1; e.vz *= -.1; // ProjectileDeflection.REVERSE, сила 0.2: × −0.5 · 0.2
    if (e.vx * e.vx + e.vy * e.vy + e.vz * e.vz < 1e-7) { this.env.dropArrow?.(e.x, e.y + f32(.1), e.z); this.remove(e); }
  }
  /** Level.clip (COLLIDER, без жидкостей) — BlockGetter.traverseBlocks: клетки по лучу от начальной, в каждой — форма только её блока
   *  (VoxelShape.clip: точка чуть впереди начала уже внутри формы — попадание сразу; иначе ближайшая коробка). Первая клетка с попаданием — ответ,
   *  поэтому верх забора (1,5 блока) луч задевает, только если проходит через клетку самого забора.
   *  Ответ: точка, грань (0…5: −x +x −y +y −z +z), клетка */
  private clip(f: number[], t: number[]) {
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
  private clipCell(x: number, y: number, z: number, f: number[], t: number[]) {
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
  /** ThrownExperienceBottle.onHit: 3…11 очков, шары по ExperienceOrb.awardWithDirection — от грани наружу */
  /** dir: грань блока (номер 0…5) или направление (в сущность — против скорости пузырька, awardWithDirection) */
  private smash(e: Bottle, p: number[], face: number | number[]) {
    this.env.sound?.(e, 'entity.splash_potion.break', 1, Math.random() * .1 + .9); // 1053
    this.remove(e);
    if (this.orbs) { // сверка: шары этого пузырька — в первом тике записи с шарами, рядом с точкой удара
      const g = this.orbs.find(t => t.length); if (!g) return;
      const mine = g.filter(q => Math.abs(q[2] - p[0]) < 1 && Math.abs(q[3] - p[1]) < 1 && Math.abs(q[4] - p[2]) < 1); for (const q of mine) g.splice(g.indexOf(q), 1);
      for (const s of mine) { // по порядку записи: шар может влиться в шар этого же пузырька
        if (s[1] === 'experience_orb_merge') { const o = this.env.list.find(q => q.id === s[0] && q.kind === 'xp') as Orb | undefined; if (o) { o.count++; o.age = 0; this.changed.add(o); } } // tryMergeToExisting
        else if (s[1] === 'experience_orb') { const [v, c] = (s[8] ?? '1:1').split(':').map(Number); this.add<Orb>({ ...this.base(s[0], s[2], s[3], s[4], [s[5], s[6], s[7]]), kind: 'xp', value: v, count: c || 1, age: 0 }); } }
      return;
    }
    const R = this.env.random, n = [0, 0, 0]; if (Array.isArray(face)) n.splice(0, 3, ...face); else n[face >> 1] = face & 1 ? 1 : -1;
    this.award(p[0] + n[0] * .25, p[1] + n[1] * .25, p[2] + n[2] * .25, 3 + Math.floor(R() * 5) + Math.floor(R() * 5), n);
  }
  /** new ExperienceOrb: один шарик, очки не делятся (улов, детёныш) */
  one(x: number, y: number, z: number, value: number) {
    const R = this.env.random, o = this.orbs?.find(t => t.length)?.shift();
    if (o) { const [v, count] = (o[8] ?? '1:1').split(':').map(Number); this.add<Orb>({ ...this.base(o[0], o[2], o[3], o[4], [o[5], o[6], o[7]]), kind: 'xp', value: v, count, age: 0 }); }
    else this.add<Orb>({ ...this.base(0, x, y, z, [(R() * .2 - .1) * 2, R() * .2 * 2, (R() * .2 - .1) * 2]), kind: 'xp', value, count: 1, age: 0 });
  }
  /** ExperienceOrb.awardWithDirection: очки — самыми крупными шарами, разлетаются в сторону n */
  award(x: number, y: number, z: number, left: number, n = [0, 0, 0]) {
    const R = this.env.random; while (left > 0) {
      const v = orbValue(left); left -= v;
      let m = [(R() * .2 - .1) * 2, R() * .2 * 2, (R() * .2 - .1) * 2]; if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) m = m.map(q => -q);
      this.add<Orb>({ ...this.base(0, x, y, z, m), kind: 'xp', value: v, count: 1, age: 0 }); // ponytail: без tryMergeToExisting и unstuck
    }
  }

  /** ExperienceOrb.tick */
  private orb(e: Orb) {
    const get = this.env.get;
    fluidPush(e, get); // baseTick: течение толкает
    e.xo = e.x; e.yo = e.y; e.zo = e.z;
    const a = box(e).map((v, i) => v + (i < 3 ? 1e-7 : -1e-7));
    const inside = boxesNear(get, this.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] && b[3] > a[0] && b[1] < a[4] && b[4] > a[1] && b[2] < a[5] && b[5] > a[2]);
    if (this.eyeInWater(e)) { e.vx *= f32(.99); e.vy = Math.min(e.vy + f32(5e-4), f32(.06)); e.vz *= f32(.99); } // setUnderwaterMovement
    else if (!inside) e.vy -= .03;
    if (e.tickCount % 20 === 1) this.mergeNear(e);
    if (e.removed) return;
    const pl = this.env.player?.(); // followNearbyPlayer: игрок в 8 блоках — летит к середине его роста, ближе — быстрее
    if (pl && !this.env.ignored?.()) { const d = [pl.x - e.x, pl.y + (this.env.eye?.() ?? f32(1.62)) / 2 - e.y, pl.z - e.z], far = (pl.x - e.x) ** 2 + (pl.y - e.y) ** 2 + (pl.z - e.z) ** 2;
      if (far < 64) { const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), p = 1 - l / 8, k = p * p * .1; if (l > f32(1e-5)) { e.vx += d[0] / l * k; e.vy += d[1] / l * k; e.vz += d[2] / l * k; } } }
    const fall = e.vy;
    move(e, get, this.env.minY, .03);
    let fr = f32(.98); if (e.onGround) { const p = onPos(e, f32(.999999), get); fr = f32(fr * friction(get(p[0], p[1], p[2]))); }
    e.vx *= fr; e.vy *= fr; e.vz *= fr;
    if (e.onGround && fall < 0 && fall < -.03) e.vy = -fall * .4; // verticalCollisionBelow: отскок
    if (++e.age >= 6000) { this.remove(e); return; }
    this.changed.add(e);
  }
  /** isEyeInFluid(WATER): глаза на 0.85 высоты (0.425) */
  private eyeInWater(e: Orb) {
    const y = e.y + f32(.425), X = Math.floor(e.x), Y = Math.floor(y), Z = Math.floor(e.z), f = fluidOf(this.env.get(X, Y, Z) ?? undefined);
    return f?.t === 'water' && y < Y + fluidHeight(this.env.get, X, Y, Z, f);
  }
  /** scanForMerges: шары в коробке + 0.5, номер отличается на кратное 40, те же очки — забирает их */
  private mergeNear(e: Orb) {
    const b = box(e); b[0] -= .5; b[1] -= .5; b[2] -= .5; b[3] += .5; b[4] += .5; b[5] += .5;
    for (const o of this.env.list) {
      if (o === e || o.removed || o.kind !== 'xp') continue; const q = o as Orb, c = box(q);
      if (!(c[0] < b[3] && c[3] > b[0] && c[1] < b[4] && c[4] > b[1] && c[2] < b[5] && c[5] > b[2]) || (q.id - e.id) % 40 !== 0 || q.value !== e.value) continue;
      e.count += q.count; e.age = Math.min(e.age, q.age); this.remove(q);
    }
  }
}

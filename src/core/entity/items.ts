// Предметы на земле (Э7, шаг 2): ItemEntity. Появляются из выбрасывателя и раздатчика (DefaultDispenseItemBehavior.spawnItem),
// когда падающий блок ломается (spawnAtLocation), из крафтера без контейнера перед ним. Падают (0.04 за тик), в воздухе — 0.98,
// на земле — трение блока под ними × 0.98, отскакивают от слизи; лёжа — двигаются раз в 4 тика (если почти стоят). Рядом одинаковые
// сливаются в одну кучку (раз в 2 тика, пока двигаются, или в 40, когда лежат). Через 6000 тиков (5 минут) пропадают.
// Воронка забирает их: сверху (своим тиком — всё, что лежит над ней в коробке до 2 блоков) и когда предмет касается её (entityInside).
// Скорость при появлении — случайная (как в игре); в сверке со сценой ядро берёт её из записи игры (replay).
// В воде и лаве (шаг 3): течение несёт (EntityFluidInteraction — дважды за тик), не падают, а всплывают (+0.0005, вода ×0.99 по
// сторонам, лава ×0.95); пузырьковая колонна поднимает (песок душ) или тянет вниз (магма). Горят: лава (4 урона, поджигает на 15 с),
// огонь (1, огонь душ — 2, поджигает на 8 с), горящий — 1 урон раз в 20 тиков; вода гасит. Кактус — 1 урон за тик. У предмета 5 здоровья;
// незерит и другие из данных игры (fireProof) не горят.
import { slide } from '../world/honey.ts';
import { ABYSS, MOVING, box, boxesNear, dims, entityOrder, secTouch, DRAG, f32, fluidHeight, fluidPush, friction, eachInside, move, nm, onPos, sweptHits, type Ent, type FluidHit, type Get } from './base.ts';
import { fluidOf } from '../world/fluid.ts';
import { bubble } from './tnt.ts';
import { inBundle } from '../world/bundle.ts';
import { unpackItems } from '../world/containers.ts';
import { FLAG, info } from '../world/game.ts';
import { BLAST_PROOF, FIRE_PROOF, STACK } from '../world/gen/items.ts';

export type Item = { id: string, count: number, components?: unknown };
export type ItemEnt = Ent & { kind: 'item', item: Item, age: number, pickupDelay: number, lastPath: number[][],
  /** здоровье (5), сколько ещё гореть (remainingFireTicks), первый тик, в воде (wasTouchingWater), глубина в жидкостях */
  health: number, fire: number, first: boolean, /** бросил игрок (thrower) */ mine?: boolean, wet: boolean, fl: FluidHit };
/** запись игры: [номер, тип, x, y, z, vx, vy, vz, что] — подменяет случайную скорость (и номер) при появлении */
export type Spawn = [number, string, number, number, number, number, number, number, number, string];

const maxStack = (id: string) => Math.min(64, STACK[id.replace(/^minecraft:/, '')] ?? 64);
const FIREPROOF = new Set(FIRE_PROOF), BLASTPROOF = new Set(BLAST_PROOF);
const same = (a: Item, b: Item) => a.id === b.id && JSON.stringify(a.components ?? null) === JSON.stringify(b.components ?? null);

export type ItemsEnv = {
  get: Get, minY: number, random: () => number,
  /** общий список сущностей (порядок тиков) и номер следующей */
  list: Ent[], nextId: () => number,
  /** предмет коснулся блока (воронка: entityInside) */
  inside: (x: number, y: number, z: number, s: string, e: ItemEnt, from: number[], to: number[]) => boolean,
};

export class ItemEntities {
  env: ItemsEnv;
  /** сверка со сценой: появления из записи игры по порядку (скорость, номер) */
  replay: Spawn[] | null = null;
  /** сверка со сценой: случайные числа выталкивания из блока (moveTowardsClosestSpace) — [номер сущности, число] */
  rands: [number, number][] | null = null;
  /** для показа: что поменялось (номер → предмет и где) и что пропало */
  changed = new Set<ItemEnt>(); gone: number[] = [];
  constructor(env: ItemsEnv) { this.env = env; }
  get all() { return this.env.list.filter(e => e.kind === 'item' && !e.removed) as ItemEnt[]; }

  /** ItemEntity(level, x, y, z, stack): скорость (±0.1, 0.2, ±0.1) — случайная; задержка подбора pickup */
  spawn(x: number, y: number, z: number, item: Item, v?: [number, number, number], pickupDelay = 0) {
    const R = this.env.random;
    let vel = v ?? [R() * .2 - .1, .2, R() * .2 - .1], id = 0;
    if (this.replay) { const i = this.replay.findIndex(s => s[1] === 'item'); if (i >= 0) { const s = this.replay.splice(i, 1)[0]; id = s[0]; x = s[2]; y = s[3]; z = s[4]; vel = [s[5], s[6], s[7]]; } }
    const e: ItemEnt = { id: id || this.env.nextId(), kind: 'item', x, y, z, vx: vel[0], vy: vel[1], vz: vel[2], xo: x, yo: y, zo: z, tickCount: 0, removed: false, onGround: false,
      support: null, path: [], lastPath: [], item: { ...item }, age: 0, pickupDelay, health: 5, fire: 0, first: true, wet: false, fl: { water: 0, lava: 0, any: false } };
    this.env.list.push(e); secTouch(e); this.changed.add(e); return e;
  }
  /** DefaultDispenseItemBehavior.spawnItem: из центра + 0.7 по направлению, чуть ниже; скорость 0.2…0.3 туда и 0.2 вверх с разбросом (точность 6) */
  dispense(x: number, y: number, z: number, d: [number, number, number], item: Item, /** разброс */ wild = 6) {
    const R = this.env.random, tri = (a: number, b: number) => a + b * (R() - R()), acc = .0172275 * wild;
    const px = x + .5 + .7 * d[0], py = y + .5 + .7 * d[1] - (d[1] !== 0 ? .125 : .15625), pz = z + .5 + .7 * d[2];
    const pow = R() * .1 + .2;
    return this.spawn(px, py, pz, item, [tri(d[0] * pow, acc), tri(.2, acc), tri(d[2] * pow, acc)]);
  }
  /** Entity.spawnAtLocation: в позиции сущности, задержка подбора 10 */
  drop(x: number, y: number, z: number, item: Item) { return this.spawn(x, y, z, item, undefined, 10); }

  remove(e: ItemEnt) { e.removed = true; const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.changed.delete(e); this.gone.push(e.id); }
  setItem(e: ItemEnt, it: Item | null) { if (!it || it.count <= 0) { e.item = { ...e.item, count: 0 }; this.remove(e); } else { e.item = it; this.changed.add(e); } }

  /** предметы, чья коробка пересекает [x0..x1] (getEntitiesOfClass) — в порядке игры (entityOrder) */
  inBox(b: number[]) {
    return entityOrder(this.all.filter(e => { const a = box(e); return a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2]; }));
  }

  /** ItemEntity.tick */
  tick(e: ItemEnt) {
    if (e.item.count <= 0) { this.remove(e); return; }
    // Entity.baseTick: жидкости (течение толкает), горение (раз в 20 тиков — 1 урон, не в лаве), ниже мира — пропал
    this.fluids(e);
    if (e.fire > 0) { if (this.fireProof(e)) e.fire = Math.min(0, e.fire); else { if (e.fire % 20 === 0 && !this.inLava(e)) this.hurt(e, 1, true); e.fire--; } }
    if (e.removed) return;
    if (e.y < this.env.minY - ABYSS) { this.remove(e); return; } // ниже мира (onBelowWorld) — у редактора пол, сюда не упадёт
    e.first = false;
    if (e.pickupDelay > 0 && e.pickupDelay !== 32767) e.pickupDelay--;
    e.xo = e.x; e.yo = e.y; e.zo = e.z; const ox = e.vx, oy = e.vy, oz = e.vz;
    if (e.wet && e.fl.water > f32(.1)) this.swim(e, f32(.99)); // setUnderwaterMovement: не падает, всплывает
    else if (this.inLava(e) && e.fl.lava > f32(.1)) this.swim(e, f32(.95));
    else e.vy -= .04; // applyGravity
    const get = this.env.get;
    const noPhysics = e.noPhys = this.stuckInBlock(e); // внутри блока — выталкивает к ближайшей свободной стороне, движение без столкновений
    if (noPhysics) this.towardsSpace(e);
    if (e.onGround && !(e.vx * e.vx + e.vz * e.vz > f32(1e-5)) && (e.tickCount + e.id) % 4 !== 0) this.effects(e, e.lastPath); // лежит — без движения (те же сдвиги, что в прошлый раз)
    else {
      e.path = [];
      if (noPhysics) { const from = [e.x, e.y, e.z]; e.x += e.vx; e.y += e.vy; e.z += e.vz; e.path.push([...from, e.x, e.y, e.z]); } // Entity.move без физики: «на земле» не меняется — лежавший и застрявший двигается раз в 4 тика
      else move(e, get, this.env.minY, .04);
      this.effects(e);
      let gf = DRAG; if (e.onGround) { const p = onPos(e, f32(.999999), get); gf = f32(DRAG * friction(get(p[0], p[1], p[2]))); }
      e.vx *= gf; e.vy *= DRAG; e.vz *= gf;
      if (e.onGround && e.vy < 0) e.vy *= -.5;
    }
    if (e.removed) return;
    const moved = Math.floor(e.xo) !== Math.floor(e.x) || Math.floor(e.yo) !== Math.floor(e.y) || Math.floor(e.zo) !== Math.floor(e.z);
    if (e.tickCount % (moved ? 2 : 40) === 0 && this.mergeable(e)) this.merge(e);
    if (e.removed) return;
    if (e.age !== -32768) e.age++;
    this.fluids(e); // updateFluidInteraction ещё раз — течение толкает второй раз за тик
    if (e.age >= 6000) { this.remove(e); return; }
    if (e.x !== e.xo || e.y !== e.yo || e.z !== e.zo || e.vx !== ox || e.vy !== oy || e.vz !== oz) this.changed.add(e);
  }
  /** !Level.noCollision: коробка (на 1e-7 меньше) пересекает форму блока */
  private stuckInBlock(e: ItemEnt) {
    const a = box(e).map((v, i) => v + (i < 3 ? 1e-7 : -1e-7));
    return boxesNear(this.env.get, this.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] && b[3] > a[0] && b[1] < a[4] && b[4] > a[1] && b[2] < a[5] && b[5] > a[2]);
  }
  /** Entity.moveTowardsClosestSpace: из клетки середины предмета — к ближайшей стороне, где не целый блок (север, юг, запад, восток, верх) */
  private towardsSpace(e: ItemEnt) {
    const cy = e.y + .125, px = Math.floor(e.x), py = Math.floor(cy), pz = Math.floor(e.z), d = [e.x - px, cy - py, e.z - pz];
    let dir: [number, number, number] = [0, 1, 0], best = Number.MAX_VALUE;
    for (const n of [[0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0], [0, 1, 0]] as [number, number, number][]) {
      const X = px + n[0], Y = py + n[1], Z = pz + n[2], s = this.env.get(X, Y, Z); if (s && !MOVING.at?.(X, Y, Z) && ((info(s)?.flags ?? 0) & FLAG.collisionFull)) continue; // движущийся блок — не целый (moving_piston)
      const ax = n[0] ? 0 : n[1] ? 1 : 2, pos = n[ax] > 0, dist = pos ? 1 - d[ax] : d[ax]; if (dist < best) { best = dist; dir = n; }
    }
    let r = f32(this.env.random()); // случайная (своя у сущности, как в игре); в сверке со сценой — из записи
    if (this.rands) { const i = this.rands.findIndex(q => q[0] === e.id); if (i >= 0) r = f32(this.rands.splice(i, 1)[0][1]); } // в записи — десятичная запись float
    const speed = f32(f32(r * f32(.2)) + f32(.1)), step = dir[0] + dir[1] + dir[2];
    const mx = e.vx * .75, my = e.vy * .75, mz = e.vz * .75;
    if (dir[0]) { e.vx = step * speed; e.vy = my; e.vz = mz; } else if (dir[1]) { e.vx = mx; e.vy = step * speed; e.vz = mz; } else { e.vx = mx; e.vy = my; e.vz = step * speed; }
  }
  private fluids(e: ItemEnt) { e.fl = fluidPush(e, this.env.get); e.wet = e.fl.water > 0; }
  private inLava(e: ItemEnt) { return !e.first && e.fl.lava > 0; }
  /** setFluidMovement: по сторонам × k, вниз медленнее — +0.0005, пока скорость вверх меньше 0.06 */
  private swim(e: ItemEnt, k: number) { e.vx *= k; e.vy += e.vy < f32(.06) ? f32(5e-4) : 0; e.vz *= k; }
  private fireProof(e: ItemEnt) { return FIREPROOF.has(e.item.id.replace(/^minecraft:/, '')); }
  /** ItemEntity.hurtServer: огонь и лава не трогают незерит (fireProof), взрыв — звезду Незера… (blastProof); здоровье до 0 — пропал */
  hurt(e: ItemEnt, dmg: number, fire = false, blast = false) {
    if (e.removed || fire && this.fireProof(e) || blast && BLASTPROOF.has(e.item.id.replace(/^minecraft:/, ''))) return;
    e.health = Math.trunc(e.health - dmg); if (e.health > 0) return;
    for (const s of unpackItems(e.item.components) ?? inBundle(e.item)) this.spawn(e.x, e.y, e.z, { id: s.id, count: s.count, ...(s.components !== undefined ? { components: s.components } : {}) }); this.remove(e); // шалкер и мешок рассыпаются (onContainerDestroyed)
  }
  /** applyEffectsFromBlocks: блоки на пути — паутина, рыхлый снег держат; кактус колет, пузырьковая колонна несёт, воронка забирает;
   *  жидкость в клетке (если коробка её задела): лава поджигает и жжёт, вода гасит; огонь поджигает и жжёт. Поджог и урон от огня —
   *  в конце, по порядку игры (InsideBlockEffectType: поджог огнём, поджог лавой, тушение) */
  private effects(e: ItemEnt, path?: number[][]) {
    if (!path) { // applyEffectsFromBlocks: сдвиги за тик; не было — из старого места в новое; в конце ещё сдвиг до места, если оно сменилось
      const p = e.path.length ? e.path : [[e.xo, e.yo, e.zo, e.x, e.y, e.z]], l = p[p.length - 1];
      if ((l[3] - e.x) ** 2 + (l[4] - e.y) ** 2 + (l[5] - e.z) ** 2 > f32(9.9999994e-11)) p.push([l[3], l[4], l[5], e.x, e.y, e.z]);
      e.lastPath = p;
    }
    const get = this.env.get, fire0 = e.fire;
    // InsideBlockEffectApplier.StepBasedCollector: поджог и тушение — по шагам, в шаге — по порядку типов; применяются в конце
    const final: (() => void)[] = []; let step = -1, inStep = new Set<string>(), after: Record<string, (() => void)[]> = { fire: [], lava: [] };
    const flush = () => {
      for (const t of ['fire', 'lava', 'wet']) {
        if (inStep.delete(t)) final.push(t === 'fire' ? () => { if (this.fireProof(e)) return; if (e.fire < 0) e.fire++; if (e.fire >= 0) e.fire = Math.max(e.fire, 160); }
          : t === 'lava' ? () => { if (!this.fireProof(e)) e.fire = Math.max(e.fire, 300); } : () => { e.fire = Math.min(0, e.fire); });
        if (t !== 'wet') { final.push(...after[t]); after[t] = []; }
      }
    };
    const advance = (it: number) => { if (step !== it) { step = it; flush(); } };
    eachInside(e, e.lastPath, (x, y, z, it, precise, from, to) => {
      const s = get(x, y, z); if (!s) return false; const n = nm(s);
      if (n === 'air' || n === 'cave_air' || n === 'void_air') return false;
      advance(it); // блок: всё, кроме особых форм, — «внутри» (getEntityInsideCollisionShape — целый блок)
      if (n === 'cobweb') e.stuck = [.25, .05, .25]; else if (n === 'powder_snow') e.stuck = [f32(.9), 1.5, f32(.9)];
      else if (n === 'honey_block') slide(e, dims(e)[0], x, y, z);
      else if (n === 'cactus') this.hurt(e, 1);
      else if (n === 'fire' || n === 'soul_fire') { inStep.add('fire'); const d = n === 'fire' ? 1 : 2; after.fire.push(() => this.hurt(e, d, true)); }
      else if (n === 'bubble_column') { if (precise) bubble(e, s, get, x, y, z); }
      else if (!this.env.inside(x, y, z, s, e, from, to) && !fluidOf(s)) return false; // нить: не задели её форму — клетка не «внутри» (на следующем сдвиге — ещё раз)
      const f = fluidOf(s); // жидкость: если коробка на пути её задела (collidedWithFluid)
      if (f && !e.removed && sweptHits(e, from, to, [x, y, z, x + 1, y + fluidHeight(get, x, y, z, f), z + 1])) {
        advance(it); if (f.t === 'lava') { inStep.add('lava'); after.lava.push(() => this.hurt(e, 4, true)); } else inStep.add('wet');
      }
      return true;
    });
    flush();
    for (const a of final) { if (e.removed) break; a(); }
    if (!e.removed && !(e.fire > 0 && !this.fireProof(e)) && !(e.fire > fire0)) e.fire = 0; // не горит и не подожгли — сброс (до 0)
    e.path = [];
  }
  private mergeable(e: ItemEnt) { return !e.removed && e.pickupDelay !== 32767 && e.age !== -32768 && e.age < 6000 && e.item.count < maxStack(e.item.id); }
  /** mergeWithNeighbours: одинаковые рядом (коробка шире на 0.5 по x и z) — в одну кучку */
  private merge(e: ItemEnt) {
    const b = box(e); b[0] -= .5; b[2] -= .5; b[3] += .5; b[5] += .5;
    for (const o of this.inBox(b)) {
      if (o === e || !this.mergeable(o)) continue;
      if (same(e.item, o.item) && o.item.count + e.item.count <= maxStack(o.item.id)) { // tryToMerge: меньшая кучка — в бо́льшую
        const [to, from] = o.item.count < e.item.count ? [e, o] : [o, e];
        const d = Math.min(Math.min(maxStack(to.item.id), 64) - to.item.count, from.item.count);
        to.item = { ...to.item, count: to.item.count + d }; this.changed.add(to); from.item = { ...from.item, count: from.item.count - d };
        to.pickupDelay = Math.max(to.pickupDelay, from.pickupDelay); to.age = Math.min(to.age, from.age);
        if (from.item.count <= 0) this.remove(from);
      }
      if (e.removed) break;
    }
  }
}

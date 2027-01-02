// Вагонетка (Э7): AbstractMinecart + OldMinecartBehavior (старое движение — оно в игре по умолчанию). Сущность 0.98 × 0.7, падает 0.04
// (в воде 0.005). На рельсах — moveAlongTrack: скорость вдоль рельса (не больше 2), склон тянет вниз 1/128, рельс с питанием разгоняет
// на 0.06 (стоит — толчок 0.02 от целого блока сзади), без питания тормозит (× 0.5, медленнее 0.03 — стоп); сдвиг не больше 0.4 за тик
// (в воде 0.2), сопротивление × 0.96. Без рельсов — comeOffTrack (на земле × 0.5, в воздухе × 0.95). Кактус бьёт: урон × 10 копится,
// убывает на 1 за тик, больше 40 — вагонетка ломается и роняет себя предметом. Лава (в ней или в котле с лавой) — урон 4.
// Мобы в вагонетке — vehicle/cartCrew.ts.
import type { Item } from './items.ts';
import type { Mobs } from './mobs.ts';
import { empty, pick, touches } from './vehicle/cartCrew.ts';
import { parse } from '../world/blocks.ts';
import { containerSignal, type Container } from '../world/containers.ts';
import { box, eachInside, f32, fluidHeight, fluidPush, move, MOVING, nm, onPos, SIZE, secTouch, sweptHits, type Ent, type Get } from './base.ts';
import { fluidOf } from '../world/fluid.ts';
import { info } from '../world/game.ts';
import { msin, mcos } from '../mth.ts';

export type Cart = Ent & { kind: 'minecart', type: string, damage: number, wet: boolean, /** Entity.fallDistance */ fall?: number, /** печка: тики топлива и толчок */ fuel?: number, push?: number[], cont?: Container,
  /** TNT: фитиль (−1 — не горит); воронка: выключена активирующим рельсом */
  fuse?: number, off?: boolean,
  /** поворот (yRot, градусы) и «задом наперёд» (flipped) — для толчков */
  yRot?: number, flip?: boolean,
  /** седок-игрок (только обычная вагонетка — isRideable): нажатые вперёд/назад (fwd) и влево/вправо (side, влево +1) и его поворот (градусы) */
  rider?: { fwd: number, side: number, yaw: number }, /** седок-моб (номер) */ crew?: number[], /** ещё трясётся (hurtTime) */ jolt?: number };

export type CartEnv = {
  /** включено ли правило игры */ on?: (rule: string) => boolean,
  get: Get, minY: number, random: () => number, list: Ent[], nextId: () => number, /** MinecartTNT.primeFuse — звук */ primed?: (x: number, y: number, z: number) => void,
  /** блок — проводник редстоуна (isRedstoneConductor) */
  /** ударили — трясётся (markHurt) */ shake?: (e: Cart) => void,
  conductor: (x: number, y: number, z: number) => boolean,
  /** Entity.spawnAtLocation: предмет в точке (скорость случайная, задержка подбора 10) */
  drop: (x: number, y: number, z: number, it: Item) => void,
  /** вагонетка с воронкой: MinecartHopper.tryConsumeItems (после своего тика) */
  suck?: (e: Cart) => void,
  /** entityInside блоков редстоуна (нажимной рельс, плиты, нить) */
  inside?: (x: number, y: number, z: number) => void,
  /** взрыв TNT-вагонетки силы r (рельсы и блоки под ними не ломаются, пока она горит) */
  explode?: (e: Cart, x: number, y: number, z: number, r: number, primed: boolean) => void,
  /** вагонетка с седоком пропала (сломали, взорвалась) — седок слезает (LivingEntity.dismountVehicle) */
  unride?: (e: Cart) => void,
  /** активирующий рельс высадил игрока */ eject?: (e: Cart) => void, mobs?: () => Mobs,
};

const RAILS = new Set(['rail', 'powered_rail', 'detector_rail', 'activator_rail']);
/** полширины и высота вагонетки */
const [W, H] = SIZE.minecart;
/** вагонетки-контейнеры (AbstractMinecartContainer): слотов */
export const CART_SLOTS: Record<string, number> = { hopper_minecart: 5, chest_minecart: 27 };
export const isRail = (s: string | null | undefined) => RAILS.has(nm(s));
const shapeOf = (s: string) => /shape=([a-z_]+)/.exec(s)?.[1] ?? 'north_south';
type V3 = [number, number, number];
/** AbstractMinecart.EXITS: два выхода рельса (смещения клеток) */
const EXITS: Record<string, [V3, V3]> = {
  north_south: [[0, 0, -1], [0, 0, 1]], east_west: [[-1, 0, 0], [1, 0, 0]],
  ascending_east: [[-1, -1, 0], [1, 0, 0]], ascending_west: [[-1, 0, 0], [1, -1, 0]],
  ascending_north: [[0, 0, -1], [0, -1, 1]], ascending_south: [[0, -1, -1], [0, 0, 1]],
  south_east: [[0, 0, 1], [1, 0, 0]], south_west: [[0, 0, 1], [-1, 0, 0]], north_west: [[0, 0, -1], [-1, 0, 0]], north_east: [[0, 0, -1], [1, 0, 0]],
};
const hlen = (x: number, z: number) => Math.sqrt(x * x + z * z);
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;

export class Minecarts {
  env: CartEnv;
  /** сверка со сценой: появления из записи (номер) */
  replay: [number, string, number, number, number, number, number, number, string][] | null = null;
  changed = new Set<Cart>(); gone: number[] = [];
  constructor(env: CartEnv) { this.env = env; }

  /** AbstractMinecart.createMinecart: в точке, без скорости */
  spawn(x: number, y: number, z: number, type = 'minecart') {
    let id = 0;
    if (this.replay) { const i = this.replay.findIndex(s => s[1] === type); if (i >= 0) { const s = this.replay.splice(i, 1)[0]; id = s[0]; x = s[2]; y = s[3]; z = s[4]; } }
    const e: Cart = { id: id || this.env.nextId(), kind: 'minecart', type, x, y, z, vx: 0, vy: 0, vz: 0, xo: x, yo: y, zo: z, tickCount: 0, removed: false, onGround: false, support: null, path: [], damage: 0, wet: false };
    if (type === 'tnt_minecart') e.fuse = -1;
    this.env.list.push(e); secTouch(e); this.changed.add(e); return e;
  }
  /** MinecartDispenseItemBehavior: перед раздатчиком рельс (на 0.1 выше, склон — 0.6) или воздух над рельсом (−0.9, склон сбоку — −0.4);
   *  иначе false — выбросить предметом */
  dispense(x: number, y: number, z: number, d: number[], type: string) {
    const get = this.env.get, fx = x + d[0], fy = y + d[1], fz = z + d[2], front = get(fx, fy, fz);
    let off: number;
    if (isRail(front)) off = shapeOf(front!).startsWith('ascending') ? .6 : .1;
    else {
      if (front && !/^minecraft:(air|cave_air|void_air)$/.test(front)) return false;
      const below = get(fx, fy - 1, fz); if (!isRail(below)) return false;
      off = d[1] !== -1 && shapeOf(below!).startsWith('ascending') ? -.4 : -.9;
    }
    this.spawn(x + .5 + d[0] * 1.125, y + d[1] + off, z + .5 + d[2] * 1.125, type); return true;
  }
  remove(e: Ent) { if ((e as Cart).rider) { this.env.unride?.(e as Cart); (e as Cart).rider = undefined; } e.removed = true; if ((e as Cart).crew && this.env.mobs) empty(this.env.mobs(), this, e as Cart); const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.changed.delete(e as Cart); this.gone.push(e.id); }

  /** AbstractMinecart.tick → OldMinecartBehavior.tick */
  tick(e: Cart) {
    if (e.jolt) e.jolt--; if (e.damage > 0) e.damage = f32(e.damage - 1);
    e.xo = e.x; e.yo = e.y; e.zo = e.z; const yo = e.yRot ?? 0;
    e.vy -= e.wet ? .005 : .04; // applyGravity
    const [px, py, pz] = this.railPos(e), s = this.env.get(px, py, pz);
    if (isRail(s)) { this.alongTrack(e, px, py, pz, s!); if (nm(s) === 'activator_rail') this.activate(e, parse(s!).props.powered === 'true'); } else this.offTrack(e);
    if (e.removed) return;
    this.effects(e);
    if (e.removed) return;
    this.turn(e, yo); this.pushOthers(e);
    const fl = fluidPush(e, this.env.get); e.wet = fl.water > 0; if (e.wet) e.fall = 0; // updateFluidInteraction: в воде высота падения — заново
    if (fl.lava > 0) { this.hurt(e, 4, true); e.fall = (e.fall ?? 0) * .5; } // isInLava → lavaHurt (поджог вагонетке не страшен — у неё нет огня)
    if (e.removed) return;
    this.changed.add(e);
    if (e.type === 'hopper_minecart' && !e.off) this.env.suck?.(e);
    if (e.type === 'tnt_minecart') { // MinecartTNT.tick: фитиль; врезалась вбок на скорости ≥ 0.1 — взрыв
      if (e.fuse! > 0) e.fuse!--; else if (e.fuse === 0) { this.boom(e); return; }
      if (e.hcol && e.vx * e.vx + e.vz * e.vz >= f32(.01)) this.boom(e);
    }
    if (e.type === 'furnace_minecart') { if ((e.fuel ?? 0) > 0) e.fuel!--; if (!((e.fuel ?? 0) > 0)) e.push = [0, 0, 0]; } // MinecartFurnace.tick: топливо убывает, кончилось — толчка нет
  }
  /** OldMinecartBehavior.tick: поворот по сдвигу; разворот больше 170° — «задом наперёд» */
  private turn(e: Cart, yo: number) {
    let y = e.yRot ?? 0; const dx = e.xo - e.x, dz = e.zo - e.z;
    if (dx * dx + dz * dz > .001) { y = f32(Math.atan2(dz, dx) * 180 / Math.PI); if (e.flip) y = f32(y + 180); } // ponytail: Math.atan2 вместо таблиц Mth — разница в тысячных градуса
    let d = (y - yo) % 360; if (d >= 180) d -= 360; if (d < -180) d += 360;
    if (d < -170 || d >= 170) { y = f32(y + 180); e.flip = !e.flip; }
    e.yRot = f32(y % 360);
  }
  /** pushAndPickupEntities: вагонетки в коробке, раздутой на 0.2 вбок, толкаются (AbstractMinecart.push → pushOtherMinecart) */
  private pushOthers(e: Cart) {
    const f = f32(.2); if (e.type === 'minecart' && this.env.mobs && e.vx * e.vx + e.vz * e.vz >= .01) pick(this.env.mobs(), e, [e.x - W - f, e.y, e.z - W - f, e.x + W + f, e.y + H, e.z + W + f]);
    for (const o of this.env.list) {
      if (o === e || o.removed || o.kind !== 'minecart' || Math.abs(o.x - e.x) >= 2 * W + f || Math.abs(o.z - e.z) >= 2 * W + f || o.y >= e.y + H || e.y >= o.y + H) continue;
      this.push(o as Cart, e);
    }
  }
  /** a.push(b): b толкает a */
  private push(a: Cart, b: Cart) {
    let xa = b.x - a.x, za = b.z - a.z, dd = xa * xa + za * za;
    if (dd < f32(1e-4)) return;
    dd = Math.sqrt(dd); xa /= dd; za /= dd; const pow = Math.min(1 / dd, 1);
    xa = xa * pow * f32(.1) * .5; za = za * pow * f32(.1) * .5;
    const xo = b.x - a.x, zo = b.z - a.z, l = Math.sqrt(xo * xo + zo * zo), r = f32((a.yRot ?? 0) * f32(Math.PI / 180));
    const fx = f32(Math.cos(r)), fz = f32(Math.sin(r)), fl = Math.sqrt(fx * fx + fz * fz);
    if (Math.abs((xo / l) * (fx / fl) + (zo / l) * (fz / fl)) < f32(.8)) return;
    const af = a.type === 'furnace_minecart', bf = b.type === 'furnace_minecart', mx = a.vx, mz = a.vz, ex = b.vx, ez = b.vz;
    if (bf && !af) { a.vx = mx * .2 + (ex - xa); a.vz = mz * .2 + (ez - za); b.vx = ex * .95; b.vz = ez * .95; }
    else if (!bf && af) { b.vx = ex * .2 + (mx + xa); b.vz = ez * .2 + (mz + za); a.vx = mx * .95; a.vz = mz * .95; }
    else { const xd = (ex + mx) / 2, zd = (ez + mz) / 2; a.vx = mx * .2 + (xd - xa); a.vz = mz * .2 + (zd - za); b.vx = ex * .2 + (xd + xa); b.vz = ez * .2 + (zd + za); }
    this.changed.add(a); this.changed.add(b);
  }
  /** activateMinecart (активирующий рельс): воронка выключается под сигналом, TNT поджигается */
  private activate(e: Cart, on: boolean) {
    if (e.type === 'minecart' && on) { if (e.rider) this.env.eject?.(e); if (e.crew && this.env.mobs) empty(this.env.mobs(), this, e); if (!e.jolt) { e.jolt = 10; e.damage = 50; this.env.shake?.(e); } } // Minecart.activateMinecart
    else if (e.type === 'hopper_minecart') e.off = on;
    else if (e.type === 'tnt_minecart' && on && e.fuse! < 0) { e.fuse = 80; this.env.primed?.(e.x, e.y, e.z); }
  }
  /** MinecartTNT.explode: сила 4 + случайное × 1.5 × скорость (до 5) */
  private boom(e: Cart, sq = e.vx * e.vx + e.vz * e.vz) {
    if (this.env.on?.('tnt_explodes') === false) { if (e.fuse! > -1) this.remove(e); return; } // не взрывается: подожжённая просто пропадает
    const sp = Math.min(Math.sqrt(sq), 5), r = f32(4 + this.env.random() * 1.5 * sp);
    const primed = e.fuse! > -1; this.remove(e); this.env.explode?.(e, e.x, e.y, e.z, r, primed);
  }
  /** getCurrentBlockPosOrRailBelow */
  private railPos(e: Ent): V3 {
    const x = Math.floor(e.x), z = Math.floor(e.z); let y = Math.floor(e.y);
    if (isRail(this.env.get(x, y - 1, z))) y--;
    return [x, y, z];
  }
  /** move + applyEffectsFromBlocks (старое движение: клетки только там, где вагонетка стоит) */
  private move(e: Cart, m: number[]) {
    e.path = []; const y0 = e.y; MOVING.solids = this.env.list.filter(o => o !== e && !o.removed && o.kind === 'minecart').map(o => [o.x - W, o.y, o.z - W, o.x + W, o.y + H, o.z + W]); if (this.env.mobs) for (const o of touches(this.env.mobs(), e)) MOVING.solids!.push(box(o)); // canVehicleCollide: вагонетки упираются друг в друга и в мобов
    try { move(e, this.env.get, this.env.minY, .04, m); } finally { MOVING.solids = null; }
    const dy = e.y - y0; // Entity.checkFallDamage: падение копится (не в воде), встала на землю — Block.fallOn, высота — заново
    if (!e.wet && dy < 0) e.fall = (e.fall ?? 0) - dy;
    if (e.onGround) { if ((e.fall ?? 0) > 0) this.fallOn(e); e.fall = 0; }
    if (e.removed) return;
    if (!e.removed) this.effects(e);
  }
  /** Block.fallOn → causeFallDamage: TNT-вагонетка с высоты от 3 блоков взрывается, сила (высота / 10)² (MinecartTNT.causeFallDamage); кровать — высота × 0.5,
   *  острие сталагмита — +2.5, порошковый снег — без урона. Остальным вагонеткам падение ничего не делает */
  private fallOn(e: Cart) {
    if (e.type !== 'tnt_minecart') return;
    const [x, y, z] = onPos(e, f32(.2), this.env.get), s = this.env.get(x, y, z) ?? '', n = nm(s); let d = e.fall ?? 0;
    if (n === 'powder_snow') return;
    if (/_bed$/.test(n)) d *= f32(.5); else if (n === 'pointed_dripstone' && /vertical_direction=up/.test(s) && /thickness=tip[,\]]/.test(s)) d += 2.5;
    if (d >= 3) { const p = d / 10; this.boom(e, p * p); }
  }
  /** applyEffectsFromBlocks(position, position): кактус бьёт */
  private effects(e: Cart) {
    let lava = false;
    eachInside(e, [[e.x, e.y, e.z, e.x, e.y, e.z]], (x, y, z) => {
      const n = nm(this.env.get(x, y, z));
      if (n === 'cactus') this.hurt(e, 1); else if (n === 'lava_cauldron') lava = true; // LavaCauldronBlock.entityInside: поджог, после — lavaHurt
      else if (n === 'detector_rail' || /_pressure_plate$|^tripwire$/.test(n)) this.env.inside?.(x, y, z); // нажимной рельс, плиты, нить — редстоуну
      else { const f = fluidOf(this.env.get(x, y, z) ?? undefined); if (!f) return false; // жидкость: если коробка её задела (collidedWithFluid) — LavaFluid.entityInside
        if (f.t === 'lava' && sweptHits(e, [e.x, e.y, e.z], [e.x, e.y, e.z], [x, y, z, x + 1, y + fluidHeight(this.env.get, x, y, z, f), z + 1])) lava = true; }
      return true;
    });
    if (lava) this.hurt(e, 4, true);
    e.path = [];
  }
  /** игрок подкинул топливо (MinecartFurnace.addFuel): уголь или древесный уголь, если влезает (+3600, не больше 32000); толчок — от игрока к вагонетке
   *  (по горизонтали, длина — расстояние) */
  addFuel(e: Cart, item: string, px: number, pz: number) {
    if (e.type !== 'furnace_minecart' || !/^(minecraft:)?(coal|charcoal)$/.test(item) || (e.fuel ?? 0) + 3600 > 32000) return false;
    e.fuel = (e.fuel ?? 0) + 3600; e.push = [e.x - px, 0, e.z - pz]; return true;
  }
  /** игрок садится (Minecart.interact): только обычная, свободная, не присев */
  mount(e: Cart, fwd = 0, side = 0, yaw = 0) { if (e.removed || e.type !== 'minecart' || e.rider || e.crew?.length) return false; e.rider = { fwd, side, yaw }; return true; }
  /** куда слезает седок (AbstractMinecart.getDismountLocationForPassenger): клетки сбоку, сзади, спереди от направления движения — стоя, присев,
   *  ползком, на уровне вагонетки, выше и ниже; пол — верх формы (лестницы, лианы, открытый люк — не пол); нет места — на крышу вагонетки */
  dismountAt(e: Cart, /** позы: рост и на сколько выше-ниже; у моба — одна */ poses: [number, number[]][] = [[1.8, [0, 1, -1]], [1.5, [0, 1, -1]], [.6, [0, 1]]], w = .3): number[] {
    const get = this.env.get, STEP = [[0, 1], [-1, 0], [0, -1], [1, 0]]; // Direction 2D: юг, запад, север, восток
    const dir = Math.floor((e.yRot ?? 0) / 90 + .5) & 3, cw = (i: number) => (i + 1) & 3, fwd = e.flip ? cw((dir + 2) & 3) : cw(dir); // OldMinecartBehavior.getMotionDirection
    const right = cw(fwd), left = (right + 2) & 3, back = (fwd + 2) & 3, add = (a: number, b: number) => [STEP[a][0] + STEP[b][0], STEP[a][1] + STEP[b][1]];
    const offs = [STEP[right], STEP[left], add(back, right), add(back, left), add(fwd, right), add(fwd, left), STEP[back], STEP[fwd]]; // DismountHelper.offsetsForDirection
    const shape = (x: number, y: number, z: number) => { const s = get(x, y, z); if (!s) return null; const n = nm(s);
      if (/^(ladder|vine|scaffolding|weeping_vines(_plant)?|twisting_vines(_plant)?|cave_vines(_plant)?)$/.test(n) || /_trapdoor$/.test(n) && /open=true/.test(s)) return null; // nonClimbableShape
      const c = info(s)?.collision; return c && c.length ? c : null; };
    const top = (c: number[][] | null) => c ? Math.max(...c.map(b => b[4] + .5)) : -Infinity;
    const free = (a: number[]) => { for (let x = Math.floor(a[0]); x <= Math.floor(a[3]); x++) for (let y = Math.floor(a[1]) - 1; y <= Math.floor(a[4]); y++) for (let z = Math.floor(a[2]); z <= Math.floor(a[5]); z++) {
      const s = get(x, y, z), c = s ? info(s)?.collision : null; if (!c) continue;
      for (const b of c) if (x + .5 + b[0] < a[3] - 1e-7 && x + .5 + b[3] > a[0] + 1e-7 && y + .5 + b[1] < a[4] - 1e-7 && y + .5 + b[4] > a[1] + 1e-7 && z + .5 + b[2] < a[5] - 1e-7 && z + .5 + b[5] > a[2] + 1e-7) return false; }
      return true; };
    const bx = Math.floor(e.x), by = Math.floor(e.y), bz = Math.floor(e.z);
    for (const [h, dys] of poses) for (const dy of dys) for (const [ox, oz] of offs) { // Player.getDismountPoses: стоя, присев, ползком
      const x = bx + ox, y = by + dy, z = bz + oz, c = shape(x, y, z), below = top(shape(x, y - 1, z)), fl = c ? top(c) : below >= 1 ? below - 1 : -Infinity;
      if (!isFinite(fl) || fl >= 1) continue;
      if (free([x + .5 - w, y + fl, z + .5 - w, x + .5 + w, y + fl + h, z + .5 + w])) return [x + .5, y + fl, z + .5];
    }
    return [e.x, e.y + H, e.z]; // Entity.getDismountLocationForPassenger: на крышу
  }
  /** игрок ударил (VehicleEntity.hurtServer, урон игрока): в творческом — исчезает сразу без добычи; иначе урон × 10 копится — больше 40 — ломается */
  playerHit(e: Cart, dmg: number, creative: boolean) { if (e.removed) return; if (creative) { this.remove(e); return; } this.hurt(e, dmg); }
  /** попал снаряд (урон 0 — снежок, яйцо, жемчуг): MinecartTNT.hurtServer — горящая стрела взрывает сразу, сила по скорости стрелы (её квадрат);
   *  потом VehicleEntity.hurtServer (уже взорвалась — ничего). Ранить вагонетку снаряд может всегда */
  shot(e: Cart, dmg: number, fireArrow: boolean, speedSq: number) {
    if (e.removed) return true;
    if (fireArrow && e.type === 'tnt_minecart') this.boom(e, speedSq);
    this.hurt(e, dmg); return true;
  }
  /** VehicleEntity.hurtServer: урон × 10 копится; больше 40 — destroy (роняет себя). fire — огонь или взрыв: TNT-вагонетку губит сразу
   *  (shouldSourceDestroy) и поджигает; без огня на скорости ≥ 0.1 — тоже поджигает (фитиль 0…38), иначе роняет себя */
  hurt(e: Cart, amount: number, fire = false) {
    if (e.removed) return;
    e.jolt = 10; e.damage = f32(e.damage + f32(amount * 10)); this.env.shake?.(e);
    if (e.type === 'tnt_minecart' && (fire || e.damage > 40)) {
      if (fire || e.vx * e.vx + e.vz * e.vz >= f32(.01)) { if (e.fuse! < 0) e.fuse = Math.floor(this.env.random() * 20) + Math.floor(this.env.random() * 20); return; }
    }
    if (e.damage > 40) { this.remove(e); if (this.env.on?.('entity_drops') === false) return; this.env.drop(e.x, e.y, e.z, { id: 'minecraft:' + e.type, count: 1 });
      for (const it of e.cont?.Items ?? []) if (it.count > 0) this.env.drop(e.x, e.y, e.z, { id: it.id, count: it.count, components: it.components }); } // ponytail: Containers.dropContents разбрасывает стопки случайно — тут одной кучкой
  }
  /** getMaxSpeed: 0.4, в воде 0.2; печка — × 0.5 (в воде × 0.75) */
  private maxSpeed(e: Cart) { const m = e.wet ? .2 : .4; return e.type === 'furnace_minecart' ? m * (e.wet ? .75 : .5) : m; }
  /** AbstractMinecart.comeOffTrack */
  private offTrack(e: Cart) {
    const m = this.maxSpeed(e); e.vx = clamp(e.vx, -m, m); e.vz = clamp(e.vz, -m, m);
    if (e.onGround) { e.vx *= .5; e.vy *= .5; e.vz *= .5; }
    this.move(e, [e.vx, e.vy, e.vz]);
    if (!e.onGround) { const d = f32(.95); e.vx *= d; e.vy *= d; e.vz *= d; }
  }
  /** как повёрнута для картинки, градусы: поворот и наклон (AbstractMinecartRenderer.oldRender) — на рельсе по точкам в 0.3 впереди и позади, даже если стоит; не на рельсе — по yRot */
  pose(e: Cart): [number, number] {
    const p = this.railPoint(e.x, e.y, e.z); if (!p) return [e.yRot ?? 0, 0];
    const f = this.posOffs(e.x, e.y, e.z, .3) ?? p, b = this.posOffs(e.x, e.y, e.z, -.3) ?? p, d = [b[0] - f[0], b[1] - f[1], b[2] - f[2]], l = Math.hypot(...d);
    return l ? [Math.atan2(d[2], d[0]) * 180 / Math.PI, Math.atan(d[1] / l) * 73] : [e.yRot ?? 0, 0];
  }
  /** OldMinecartBehavior.getPosOffs: точка на рельсе на offs дальше вдоль него */
  private posOffs(x: number, y: number, z: number, offs: number) {
    const X = Math.floor(x), Z = Math.floor(z); let Y = Math.floor(y); if (isRail(this.env.get(X, Y - 1, Z))) Y--;
    const s = this.env.get(X, Y, Z); if (!isRail(s)) return null; const shape = shapeOf(s!), [a, b] = EXITS[shape], xd = b[0] - a[0], zd = b[2] - a[2], l = Math.sqrt(xd * xd + zd * zd);
    y = shape.startsWith('ascending') ? Y + 1 : Y; x += xd / l * offs; z += zd / l * offs; const q = [a, b].find(v => v[1] && Math.floor(x) - X === v[0] && Math.floor(z) - Z === v[2]);
    return this.railPoint(x, q ? y + q[1] : y, z);
  }
  /** OldMinecartBehavior.getPos: точка на рельсе под x, y, z (null — не рельс) */
  private railPoint(x: number, y: number, z: number): V3 | null {
    const xt = Math.floor(x), zt = Math.floor(z); let yt = Math.floor(y);
    if (isRail(this.env.get(xt, yt - 1, zt))) yt--;
    const s = this.env.get(xt, yt, zt); if (!isRail(s)) return null;
    const [a, b] = EXITS[shapeOf(s!)];
    const x0 = xt + .5 + a[0] * .5, y0 = yt + .0625 + a[1] * .5, z0 = zt + .5 + a[2] * .5;
    const x1 = xt + .5 + b[0] * .5, y1 = yt + .0625 + b[1] * .5, z1 = zt + .5 + b[2] * .5;
    const xD = x1 - x0, yD = (y1 - y0) * 2, zD = z1 - z0;
    const p = xD === 0 ? z - zt : zD === 0 ? x - xt : ((x - x0) * xD + (z - z0) * zD) * 2;
    let ny = y0 + yD * p; if (yD < 0) ny++; else if (yD > 0) ny += .5;
    return [x0 + xD * p, ny, z0 + zD * p];
  }
  /** OldMinecartBehavior.moveAlongTrack */
  private alongTrack(e: Cart, px: number, py: number, pz: number, s: string) {
    e.fall = 0; // OldMinecartBehavior.moveAlongTrack: resetFallDistance
    const old = this.railPoint(e.x, e.y, e.z), shape = shapeOf(s);
    let y = py, power = false, halt = false;
    if (nm(s) === 'powered_rail') { power = /powered=true/.test(s); halt = !power; }
    const slide = e.wet ? .0078125 * .2 : .0078125;
    if (shape === 'ascending_east') { e.vx -= slide; y++; } else if (shape === 'ascending_west') { e.vx += slide; y++; }
    else if (shape === 'ascending_north') { e.vz += slide; y++; } else if (shape === 'ascending_south') { e.vz -= slide; y++; }
    const [a, b] = EXITS[shape];
    let xD = b[0] - a[0], zD = b[2] - a[2]; const len = Math.sqrt(xD * xD + zD * zD);
    if (e.vx * xD + e.vz * zD < 0) { xD = -xD; zD = -zD; }
    const pow = Math.min(2, hlen(e.vx, e.vz));
    e.vx = pow * xD / len; e.vz = pow * zD / len;
    if (e.rider) { // седок жмёт кнопки (ServerPlayer.getLastClientMoveIntent → getInputVector, скорость 1): почти стоит (< 0.1) — толчок 0.001 по взгляду, тормоз рельса не держит
      let ix = e.rider.side, iz = e.rider.fwd; const l = ix * ix + iz * iz;
      if (l >= 1e-7) { if (l > 1) { const q = Math.sqrt(l); ix /= q; iz /= q; }
        const r = f32(e.rider.yaw) * f32(Math.PI / 180), sn = msin(r), cs = mcos(r), mx = ix * cs - iz * sn, mz = iz * cs + ix * sn;
        if (e.vx * e.vx + e.vz * e.vz < .01) { e.vx += mx * .001; e.vz += mz * .001; halt = false; } }
    }
    if (halt) { if (hlen(e.vx, e.vz) < .03) { e.vx = 0; e.vy = 0; e.vz = 0; } else { e.vx *= .5; e.vy = 0; e.vz *= .5; } }
    const x0 = px + .5 + a[0] * .5, z0 = pz + .5 + a[2] * .5, x1 = px + .5 + b[0] * .5, z1 = pz + .5 + b[2] * .5;
    const dx = x1 - x0, dz = z1 - z0;
    const p = dx === 0 ? e.z - pz : dz === 0 ? e.x - px : ((e.x - x0) * dx + (e.z - z0) * dz) * 2;
    e.x = x0 + dx * p; e.y = y; e.z = z0 + dz * p; // setPos
    const m = this.maxSpeed(e), sc = e.rider || e.crew ? .75 : 1; // с седоком сдвиг × 0.75
    this.move(e, [clamp(sc * e.vx, -m, m), 0, clamp(sc * e.vz, -m, m)]);
    if (e.removed) return;
    if (a[1] !== 0 && Math.floor(e.x) - px === a[0] && Math.floor(e.z) - pz === a[2]) e.y += a[1];
    else if (b[1] !== 0 && Math.floor(e.x) - px === b[0] && Math.floor(e.z) - pz === b[2]) e.y += b[1];
    if (CART_SLOTS[e.type]) { // AbstractMinecartContainer.applyNaturalSlowdown: 0.98 + 0.001 × пустота (15 − сигнал), в воде × 0.95 (float)
      let k = f32(f32(.98) + f32((15 - containerSignal([{ size: CART_SLOTS[e.type], items: e.cont?.Items ?? [] }])) * f32(.001))); if (e.wet) k = f32(k * f32(.95));
      e.vx *= k; e.vy = 0; e.vz *= k;
    } else {
      if (e.type === 'furnace_minecart') { const p = e.push ?? [0, 0, 0]; // MinecartFurnace.applyNaturalSlowdown
        if (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] > 1e-7) { // толчок: вдоль движения (calculateNewPushAlong — длина толчка та же), скорость × 0.8 + толчок, в воде × 0.1
          const pl = Math.hypot(p[0], p[1], p[2]), dd = e.vx * e.vx + e.vy * e.vy + e.vz * e.vz;
          if (p[0] * p[0] + p[2] * p[2] > 1e-4 && e.vx * e.vx + e.vz * e.vz > .001) { const k = (p[0] * e.vx + p[1] * e.vy + p[2] * e.vz) / dd, q = [e.vx * k, e.vy * k, e.vz * k], ql = Math.hypot(q[0], q[1], q[2]); e.push = q.map(v => v / ql * pl); }
          const n = e.push!; e.vx = e.vx * .8 + n[0]; e.vy = e.vy * 0 + n[1]; e.vz = e.vz * .8 + n[2];
          if (e.wet) { e.vx *= .1; e.vy *= .1; e.vz *= .1; }
        } else { e.vx *= .98; e.vz *= .98; } // без толчка (нет топлива) сначала × 0.98
      }
      const fr = e.rider || e.crew ? .997 : .96; e.vx *= fr; e.vy = 0; e.vz *= fr; // applyNaturalSlowdown (multiply(f, 0, f)); с седоком — 0.997
      if (e.wet) { const w = f32(.95); e.vx *= w; e.vz *= w; }
    }
    const now = this.railPoint(e.x, e.y, e.z);
    if (now && old) {
      const sp = (old[1] - now[1]) * .05, op = hlen(e.vx, e.vz);
      if (op > 0) { e.vx *= (op + sp) / op; e.vz *= (op + sp) / op; }
      e.y = now[1];
    }
    const xn = Math.floor(e.x), zn = Math.floor(e.z);
    if (xn !== px || zn !== pz) { const op = hlen(e.vx, e.vz); e.vx = op * (xn - px); e.vz = op * (zn - pz); }
    if (power) {
      const sl = hlen(e.vx, e.vz);
      if (sl > .01) { e.vx += e.vx / sl * .06; e.vz += e.vz / sl * .06; }
      else if (shape === 'east_west') { if (this.env.conductor(px - 1, py, pz)) e.vx = .02; else if (this.env.conductor(px + 1, py, pz)) e.vx = -.02; }
      else if (shape === 'north_south') { if (this.env.conductor(px, py, pz - 1)) e.vz = .02; else if (this.env.conductor(px, py, pz + 1)) e.vz = -.02; }
    }
  }
}

// Тело моба (LivingEntity.travel и всё вокруг): падает, скользит, плавает, лезет, толкается, наступает на плиты. Урон и жизнь — mobs.ts
import type { Cart } from './minecart.ts';
import { shove } from './vehicle/cartCrew.ts';
import { bubble } from './tnt.ts';
import type { Brain } from './ai/brain.ts';
import { mindOf } from './ai/mind.ts';
import type { Blow, Mob, MobEnv } from './mob.ts';
import { griefs } from './mob.ts';
import { MOBS, eyeH } from './kinds.ts';
import { info, FLAG } from '../world/game.ts';
import { fluidOf } from '../world/fluid.ts';
import { msin, mcos } from '../mth.ts';
import { EGGS } from '../world/turtleEgg.ts';
import { fallDamage } from '../world/landing.ts';
import { slide } from '../world/honey.ts';
import { bodyFast } from './bodyFast.ts';
import { SPOTS, WIDE, WHO, seat, CROP, HAS, LADDER, MOVING, aroundOf, box, boxesNear, dims, eachInside, f32, fluidHeight, fluidPush, friction, move, moveRelative, nm, onPos, secTouch, snowproof, type Ent } from './base.ts';

const GRAVITY = .08, D = f32(Math.PI / 180);

/** страйдеру лава — как плита в полблока (LiquidBlock.getCollisionShape), если он выше неё, а над ней лавы нет */
const overLava = (e: Mob, get: MobEnv['get']): MobEnv['get'] => (x, y, z) => { const s = get(x, y, z), f = s ? fluidOf(s) : null; return f?.t === 'lava' && f.src && e.y > y + .5 - f32(1e-5) && fluidOf(get(x, y + 1, z) ?? undefined)?.t !== 'lava' ? 'minecraft:stone_slab[type=bottom,waterlogged=false]' : s; };
/** computeModifiedFriction: трение × свойство моба */
export const rub = (f: number, by: number) => Math.max(0, Math.min(1, f32(1 - f32(f32(1 - f32(f)) * f32(by)))));
/** под всадником их не сдвинуть, но сами других отталкивают; у лошадей под всадником — ни того, ни другого (AbstractHorse.isPushable) */
const NUDGE = /^(pig|strider|(zombie_)?nautilus|\w+_(boat|raft))$/;
/** getEffectiveGravity: с медленным падением вниз тянет в 8 раз слабее */
const weight = (e: Mob) => e.vy <= 0 && e.fx?.has('slow_falling') ? .01 : GRAVITY;
const DRY = { water: 0, lava: 0 };
export abstract class MobBody {
  env!: MobEnv; changed = new Set<Mob>();
  protected abstract tread(e: Mob, b: Brain, s: string): void; protected abstract fell(e: Mob): void;
  protected abstract bump(e: Mob, o: Mob): void;
  abstract brain(e: Mob): Brain;
  abstract hurt(e: Mob, dmg: number, by?: Blow): boolean;

  /** коробка для воды, если сидит в лодке (modifyPassengerFluidInteractionBox): что ниже борта — сухо; null — сухо совсем */
  private dry(e: Mob) {
    const v = e.aboard === undefined ? undefined : this.env.list.find(o => o.id === e.aboard) as Mob | undefined; if (!v || !MOBS[v.type]?.boat || this.sunk(v)) return undefined; const b = box(e).map((q, i) => q + (i < 3 ? .001 : -.001)), top = v.y + v.tall!;
    if (top >= b[4]) return null; b[1] = Math.max(b[1], top); return b;
  }
  /** лодка под водой */ private sunk(v: Mob) { return !!(MOBS[v.type].act?.(v, this.brain(v))! & 128); }
  /** глаза под водой (isEyeInFluid) */
  dunked(e: Mob) { if (this.none(e, HAS.fluid) || e.aboard !== undefined && this.dry(e) === null) return false; const h = e.y + eyeH(e), [x, y, z] = [e.x, h, e.z].map(Math.floor), f = fluidOf(this.env.get(x, y, z) ?? undefined); return f?.t === 'water' && h < y + fluidHeight(this.env.get, x, y, z, f); }
  /** ничего такого (HAS) нет даже в соседних клетках */
  private none(e: Mob, what: number) { const a = aroundOf(e, this.env.get, this.env.minY); return !!a && !(a.has & what); }
  /** LivingEntity.isInWall: глаза в глухом блоке */
  protected inWall(e: Mob) {
    if (e.bed || MOBS[e.type].ghostly) return false;
    const w = f32(f32(e.wide! * 2) * f32(.8)) / 2, y = e.y + eyeH(e), near = aroundOf(e, this.env.get, this.env.minY); if (near) { if (near.eye === y) return near.wall!; near.eye = y; near.wall = false; const Y = Math.floor(y); if (Y <= near.y1) { let any = false; for (const q of near.boxes) if (q[7] === Y) { any = true; break; } if (!any) return false; } } // на уровне глаз блоков нет; стоит — ответ прежний
    for (let x = Math.floor(e.x - w); x <= Math.floor(e.x + w); x++) for (let z = Math.floor(e.z - w); z <= Math.floor(e.z + w); z++) { const s = this.env.get(x, Math.floor(y), z), i = s ? info(s) : null; if (i && i.flags & FLAG.conductor && i.flags & FLAG.collisionFull) { if (near) near.wall = true; return true; } }
    return false;
  }
  /** Entity.updateFluidInteraction: глубина, течение; вошёл — брызги (их случайное — по порядку игры) */
  protected fluid(e: Mob, b: Brain) {
    if (this.none(e, HAS.fluid)) { e.water = e.lava = 0; b.wet = false; return DRY; }
    const v = [e.vx, e.vy, e.vz], fl = fluidPush(e, this.env.get, !MOBS[e.type].steady, this.dry(e)); e.water = fl.water; e.lava = fl.lava;
    if (fl.water > 0) { e.fall = 0; if (!b.wet && !b.first) { const r = b.rnd; r.float(); r.float(); for (let i = 0, n = Math.ceil(f32(1 + f32(f32(e.wide! * 2) * 20))) * 5; i < n; i++) r.double(); this.env.splash(e, v); this.env.noise('splash', [e.x, e.y, e.z], e); } }
    b.wet = fl.water > 0; return fl;
  }
  /** ввод ума → прыжок и ходьба (LivingEntity.aiStep) */
  protected walk(e: Mob, b: Brain) {
    if (b.jumping) {
      const water = e.water > 0, lava = e.lava > 0, h = lava ? e.lava : e.water, dip = MOBS[e.type].dip, th = (typeof dip === 'function' ? dip(e) : dip) ?? (eyeH(e) < .4 ? 0 : .4), wet = water && h > 0;
      if (wet && !(e.onGround && !(h > th)) || lava && !(e.onGround && e.lava <= th)) { const own = lava && MOBS[e.type].hop?.(e, true).set; if (own) e.vy = own; else e.vy += MOBS[e.type].buoy ?? (lava || MOBS[e.type].swims ? f32(.04) : .3); } // jumpInLiquid
      else if ((e.onGround || wet && h <= th) && b.noJump === 0) { // jumpFromGround; на бегу — ещё и вперёд
        e.vy = Math.max(f32(f32(MOBS[e.type].spring?.(e, b) ?? e.leap ?? MOBS[e.type].leap ?? .42) * (nm(this.env.get(...onPos(e, f32(.500001), this.env.get))) === 'honey_block' ? .5 : 1) + (e.fx?.spring ?? 0)), e.vy); b.noJump = 10; const more = MOBS[e.type].hop?.(e, false).add; if (more) e.vy = f32(e.vy + more); MOBS[e.type].sprung?.(e, b);
        if (b.sprint) { const a = f32(e.rot * D); e.vx += -msin(a) * .2; e.vz += mcos(a) * .2; }
      }
    } else b.noJump = 0;
    this.travel(e, b, e.water > 0, e.lava > 0 && !(MOBS[e.type].wades && fluidOf(this.env.get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)) ?? undefined)?.t === 'lava'));
  }
  /** Entity.isInRain: дождь на ногах или на макушке */
  rainOn(e: Mob) { const { rain, rainAt } = this.env, x = Math.floor(e.x), z = Math.floor(e.z); return rain() && (rainAt ? rainAt(x, Math.floor(e.y), z) || rainAt(x, Math.floor(e.y + e.tall!), z) : this.sunlit(e)); }
  sunlit(e: Mob) { return this.env.sky(Math.floor(e.x), Math.floor(e.y + eyeH(e)), Math.floor(e.z)); }
  /** LivingEntity.travel: ввод (zza — вперёд) → скорость; в воздухе — трение блока × 0.91, вниз 0.08, × 0.98; в воде — × 0.8, вниз 0.08 / 16; в лаве — × 0.5, вниз 0.08 / 4 */
  protected travel(e: Mob, b: Brain, water: boolean, lava: boolean) {
    if (e.fx?.has('levitation') || e.fx?.has('slow_falling')) e.fall = 0;
    const falling = e.vy <= 0, y0 = e.y, x0 = e.x, z0 = e.z; let fr = 1; if (MOBS[e.type].solid) { e.vx = e.vy = e.vz = 0; e.path = []; return; }
    if (this.shells.size) { const own = e; MOVING.solids = [...this.shells].filter(o => o !== own && o.hp > 0 && !o.removed).map(box); try { return this.go(e, b, water, lava, falling, y0, x0, z0, fr); } finally { MOVING.solids = null; } }
    return this.go(e, b, water, lava, falling, y0, x0, z0, fr);
  }
  private go(e: Mob, b: Brain, water: boolean, lava: boolean, falling: boolean, y0: number, x0: number, z0: number, fr: number) {
    const M = MOBS[e.type], get = this.env.get, g = weight(e);
    if (M.drifts) { const push = M.thrust; if (push) moveRelative(e, b.xxa, b.yya, b.zza, push); if (M.glides === 'steered') moveRelative(e, b.xxa, b.yya, b.zza, water || lava ? f32(.02) : b.speed); /* travelFlying */ e.path = []; move(e, get, this.env.minY, GRAVITY); if (!(e.water > 0) && !M.aloof) this.fluid(e, b); if (!(e.water > 0) && e.y < y0) e.fall += y0 - e.y; if (e.onGround) this.land(e); if (M.glides) { const k = f32(water ? .8 : lava ? .5 : .91); e.vx *= k; e.vy *= k; e.vz *= k; } return; }
    if (!water && !lava && e.onGround && e.fall === 0 && e.vx === 0 && e.vz === 0 && !b.xxa && !b.yya && !b.zza && !b.slick && !b.climbing && !M.wades && !M.ghostly && !e.stuck && !MOVING.hulls && !MOVING.solids) { /* стоит, и вокруг всё по-старому — тик выйдет таким же, как прошлый */
      const n = aroundOf(e, get, this.env.minY), s = n?.stood; if (s && !(n!.has & (HAS.fluid | HAS.climb)) && s.x === e.x && s.y === e.y && s.z === e.z && s.m === e.vy && s.bounce === e.bounce && s.drag === e.drag) {
        e.path = []; e.went = 0; e.hcol = false; e.support = s.support; e.ledge = false; this.fell(e); if (e.walk > (e.next ?? 1)) this.steps(e, b, 0);
        const up = e.fx?.level('levitation') ?? 0; e.vy = (up ? s.vy + (.05 * up - s.vy) * .2 : s.vy - (b.light ? 0 : weight(e))) * (e.drag ?? f32(M.nav === 'fly' && !M.dense ? .91 : .98)); return; } }
    const swum = water && (M.nav === 'swim' || M.nav === 'amphi' && (M.dives?.(b) ?? true));
    if (!water && !lava && e.onGround) { const p = onPos(e, f32(.500001), get); fr = f32(friction(get(p[0], p[1], p[2]))); if (e.slip !== undefined) fr = rub(fr, e.slip); }
    { const sp = water && (M.breach || M.paces) ? b.speed : swum ? f32(M.stroke ?? .01) : water && M.stroke ? f32(M.stroke!) : water || lava ? f32(.02) : !e.onGround ? b.air : fr > f32(.6) ? f32(b.speed * f32(f32(.21600002) / f32(f32(fr * fr) * fr))) : b.speed; moveRelative(e, b.xxa, b.yya, b.zza, sp); }
    const ladder = () => !M.noClimb && (b.climbing || !this.none(e, HAS.climb) && LADDER.test(nm(get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))))), air = !water && !lava, L = f32(.15);
    if (air && ladder()) { e.fall = 0; e.vx = Math.max(-L, Math.min(L, e.vx)); e.vz = Math.max(-L, Math.min(L, e.vz)); e.vy = Math.max(e.vy, -L); } // handleOnClimbable
    e.path = []; if (M.ghostly) { e.path.push([e.x, e.y, e.z, e.x += e.vx, e.y += e.vy, e.z += e.vz, e.vx, e.vy, e.vz]); e.hcol = false; secTouch(e); } else move(e, M.wades ? overLava(e, get) : get, this.env.minY, GRAVITY); if (air && (e.hcol || b.jumping) && (ladder() || e.wasSnowed && snowproof(e))) e.vy = .2;
    if (M.wades && e.lava > 0) e.fall = 0; else if (!(e.water > 0) && !M.aloof) this.fluid(e, b); // checkFallDamage; страйдер в лаве — не падает и её не пересчитывает
    if (!(e.water > 0) && e.y < y0) e.fall += y0 - e.y; if (e.onGround) this.land(e);
    this.steps(e, b, f32((M.ghostly ? Math.hypot(e.x - x0, e.z - z0) : e.went!) * f32(.6)));
    if (swum) { e.vx *= .9; e.vy *= .9; e.vz *= .9; if (!b.enemy() && (M.sinks?.(b) ?? true)) e.vy -= .005; } // AbstractFish.travelInWater
    else if (water) { const k = f32(M.wade ?? .8); e.vx *= k; e.vy *= f32(.8); e.vz *= k; if (!b.light) e.vy = this.sink(e, falling, g); this.climbOut(e, y0); }
    else if (lava) { if (e.lava <= (eyeH(e) < .4 ? 0 : .4)) { e.vx *= .5; e.vy *= f32(.8); e.vz *= .5; e.vy = this.sink(e, falling, g); } else { e.vx *= .5; e.vy *= .5; e.vz *= .5; } e.vy -= g / 4; this.climbOut(e, y0); }
    if (water || lava) M.bobs?.(e, b);
    if ((water || lava) && e.rider && !M.sinksRidden && (water ? e.water : e.lava) > .4) e.vy += f32(.04); // floatInLiquidWhileRidden
    if (air && b.slick) e.vy -= GRAVITY; else if (air) { const up = e.fx?.level('levitation') ?? 0, k = f32(fr * (e.drag ?? f32(.91))); e.vx *= k; e.vy = (up ? e.vy + (.05 * up - e.vy) * .2 : e.vy - (b.light ? 0 : weight(e))) * (e.drag ?? f32(M.nav === 'fly' && !M.dense ? .91 : .98)); e.vz *= k; }
  }
  /** Entity.move вне travel (дельфин всплывает за воздухом): сдвиг и всплеск */
  shift(e: Mob, b: Brain) { move(e, this.env.get, this.env.minY, GRAVITY); this.steps(e, b, f32(e.went! * f32(.6))); }
  /** getFluidFallingAdjustedMovement */
  protected sink(e: Mob, falling: boolean, g = GRAVITY) { return falling && Math.abs(e.vy - .005) >= .003 && Math.abs(e.vy - g / 16) < .003 ? -.003 : e.vy - g / 16; }
  /** jumpOutOfFluid: упёрся в берег, а выше свободно — выпрыгивает */
  protected climbOut(e: Mob, y0: number) {
    if (!e.hcol) return; const d = [e.vx, e.vy + f32(.6) - e.y + y0, e.vz], a = box(e).map((v, i) => v + d[i % 3]), get = this.env.get;
    if (boxesNear(get, this.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] - 1e-7 && b[3] > a[0] + 1e-7 && b[1] < a[4] - 1e-7 && b[4] > a[1] + 1e-7 && b[2] < a[5] - 1e-7 && b[5] > a[2] + 1e-7)) return;
    for (let x = Math.floor(a[0]); x < Math.ceil(a[3]); x++) for (let y = Math.floor(a[1]); y < Math.ceil(a[4]); y++) for (let z = Math.floor(a[2]); z < Math.ceil(a[5]); z++) if (fluidOf(get(x, y, z) ?? undefined)) return;
    e.vy = f32(.3);
  }
  /** applyMovementEmissionAndPlaySound: шаг слышно раз в 1/0.6 блока; плывёт — всплеск (звука нет, но случайное тратится) */
  protected steps(e: Mob, b: Brain, d: number) {
    if (MOBS[e.type].silent || e.aboard !== undefined) return; const mute = MOBS[e.type].worm; // MovementEmission.EVENTS: шагов не слышно, но они есть — вибрацией
    e.walk = f32(e.walk + d); if (!(e.walk > (e.next ?? 1))) return; const get = this.env.get, at = get(...onPos(e, f32(1e-5), get)), leg = get(...onPos(e, f32(.2), get));
    if (!at || !e.onGround && !(e.water > 0)) return; const st = MOBS[e.type].stride; e.next = st ? f32(e.walk + f32(st)) : Math.trunc(e.walk) + 1; if (e.onGround) { if (leg && !mute) this.tread(e, b, leg); this.env.noise('step', [e.x, e.y, e.z], e, at); } else { if (!mute) { b.rnd.float(); b.rnd.float(); } this.env.noise('swim', [e.x, e.y, e.z], e); } // в воздухе шаг ждёт земли
  }
  /** TurtleEggBlock.destroyEgg: наступил на яйца (каждый тик 1 из 100) или упал на них (1 из 3) — одно разбилось; черепахи и летучие мыши не давят */
  private crush(e: Mob, n: number) {
    if (this.none(e, HAS.eggs)) return;
    const p = onPos(e, f32(.2), this.env.get); if (!EGGS.test(this.env.get(...p) ?? '') || e.type === 'turtle' || e.type === 'bat') return;
    if ((this.ghost ? this.brain(e).rnd.int(n) : Math.floor(this.env.random() * n)) === 0) this.env.crush(...p); // сверка: случайное — моба (EggMixin)
  }
  /** FarmlandBlock.fallOn: спрыгнул на грядку выше чем с полблока — может вытоптать; мелочь (кролик, курица) — нет */
  private trample(e: Mob) {
    const p = onPos(e, f32(.2), this.env.get); if (!this.env.get(...p)?.startsWith('minecraft:farmland')) return; const r = mindOf(this.brain(e))?.lvl; // у жителя — случайное мира его тика
    if ((r ? r.float() : this.env.random()) < e.fall - .5 && f32(f32(e.wide! * 2) * f32(e.wide! * 2)) * e.tall! > f32(.512)) this.env.trample(...p);
  }
  /** causeFallDamage: дальше 3 блоков — по урону за блок; курица — нет */
  protected land(e: Mob) { const fell = e.fall > 0; if (fell && !STOMPS.test(e.type)) this.crush(e, 3); if (fell) this.trample(e); this.thump(e); if (fell && !MOBS[e.type].aloof) this.env.noise('hit_ground', [e.x, e.y, e.z], e, this.env.get(...onPos(e, e.support ? 0 : f32(.2), this.env.get))); }
  private thump(e: Mob) {
    if (e.fall <= .4) { this.fell(e); e.fall = 0; return; } // урона нет ни на чём, даже на сталагмите
    const n = fallDamage(e.fall - (MOBS[e.type].soft ?? 0), this.env.get(...onPos(e, f32(.2), this.env.get)), 3 + (e.fx?.level('jump_boost') ?? 0)).dmg - (MOBS[e.type].pads ?? 0); this.fell(e); e.fall = 0; if (n <= 0 || MOBS[e.type].noFall || e.hp <= 0) return;
    this.env.sound(e, MOBS[e.type].monster ? n > 4 ? 'entity.hostile.big_fall' : 'entity.hostile.small_fall' : n > 4 ? 'entity.generic.big_fall' : 'entity.generic.small_fall', 1, 1); this.hurt(e, n, { fall: true });
  }
  /** LivingEntity.randomTeleport: вниз до первого твёрдого блока; там должно быть свободно, сухо и безопасно; w, h — полширины и высота. Ответ — на какой высоте встанет, null — нельзя */
  warpSpot(x: number, y: number, z: number, w: number, h: number, /** опасные блоки тоже годятся (плод хоруса: CONSUMABLE_DOES_NOT_TELEPORT_TO пуст) */ any = false): number | null {
    const { get, minY } = this.env, X = Math.floor(x), Z = Math.floor(z); let q = Math.floor(y), s: string | undefined; const bad = (s: string | null | undefined) => !any && /^(bedrock|fire|soul_fire|lava_cauldron|campfire|soul_campfire|cactus|magma_block|sweet_berry_bush|wither_rose|pointed_dripstone|powder_snow)$/.test(nm(s ?? undefined));
    if (q < minY) return null; for (;; y--) { if (q <= minY) { if (this.ghost) return null; s = undefined; break; } /* пол сцены — тоже опора; в записях игры под постройкой пусто */ s = get(X, --q, Z) ?? undefined; if (s && (info(s)?.flags ?? 0) & FLAG.solid && !/^(cobweb|bamboo_sapling)$/.test(nm(s))) break; } if (bad(s)) return null;
    const a = [x - w, y, z - w, x + w, y + h, z + w]; if (boxesNear(get, minY, a, [0, 0, 0]).some(b => b[0] < a[3] - 1e-7 && b[3] > a[0] + 1e-7 && b[1] < a[4] - 1e-7 && b[4] > a[1] + 1e-7 && b[2] < a[5] - 1e-7 && b[5] > a[2] + 1e-7)) return null;
    for (let i = Math.floor(a[0]); i < Math.ceil(a[3]); i++) for (let j = Math.floor(a[1]); j < Math.ceil(a[4]); j++) for (let k = Math.floor(a[2]); k < Math.ceil(a[5]); k++) { const c = get(i, j, k) ?? undefined; if (c && (fluidOf(c) || bad(c))) return null; }
    return y;
  }
  protected warp(e: Mob, x: number, y: number, z: number) {
    const to = this.warpSpot(x, y, z, e.wide!, e.tall!); if (to === null) return false; y = to; const { get } = this.env, X = Math.floor(x), Z = Math.floor(z);
    if (fluidOf(get(X, Math.floor(y) - 1, Z) ?? undefined)?.t === 'water') return false;
    const from = [e.x, e.y, e.z]; e.x = e.xo = x; e.y = e.yo = y; e.z = e.zo = z; e.path = []; secTouch(e); this.env.trail(e, from); this.changed.add(e); return true;
  }
  /** LivingEntity.knockback: (x, z) — откуда ударили */
  knock(e: Mob, power: number, x: number, z: number) {
    if (MOBS[e.type].kicked?.(this.brain(e), power)) return;
    if (MOBS[e.type].rooted?.(this.brain(e))) return; power *= 1 - (MOBS[e.type].heavy ?? 0) - (e.stout ?? 0); if (!(power > 0)) return;
    const r = this.brain(e).rnd; while (x * x + z * z < f32(1e-5)) { x = (r.double() - r.double()) * .01; z = (r.double() - r.double()) * .01; } const l = Math.sqrt(x * x + z * z); // не hypot: он иногда расходится с игрой в последнем знаке
    e.vx = e.vx / 2 - x / l * power; e.vz = e.vz / 2 - z / l * power; if (e.onGround) e.vy = Math.min(.4, e.vy / 2 + power);
  }
  /** твёрдые мобы (шалкеры) */ readonly shells = new Set<Mob>();
  /** сцены: болванчик записи — не сущность, толкаться не может */ ghost = false; /** …но датчики ума его видят (сцена с "watch") */ watched = false;
  /** мобы для поиска соседей; список собирается заново каждый тик и как только кто-то появился или пропал. Таблица координат одна на всех (seat), поэтому чужой список — тоже повод */
  private crowd: Mob[] = []; private crowdT = -1; private crowdN = -1; private big: number[] = []; /** вагонетки */ private wheels: Cart[] = [];
  /** мобы, до которых от точки не больше far по x и по z (лишние возможны, пропущенных нет), — в порядке общего списка; огромные — всегда */
  protected close(x: number, z: number, far: number, /** far — без полширины соседа: её добавить каждому свою */ own = false) {
    const { list } = this.env, t = this.env.time();
    if (this.crowdT !== t || this.crowdN !== list.length || WHO !== this.crowd) {
      this.crowdT = t; this.crowdN = list.length; const c: Mob[] = this.crowd = []; this.big = []; this.wheels = []; for (const o of list) if (o.kind === 'minecart') this.wheels.push(o as Cart); else if (o.kind === 'mob') { if (o.wide! > 2.5) this.big.push(c.length); c.push(o as Mob); } seat(c);
    }
    const out: Mob[] = [], { crowd, big } = this, S = SPOTS, W = WIDE, n = crowd.length, R = bodyFast(); let b = 0;
    if (R && !big.length && R.spots === S) { const k = R.near(x, z, far, own ? 1 : 0, n), o = R.out; for (let i = 0; i < k; i++) out.push(crowd[o[i]]); return out; }
    for (let i = 0; i < n; i++) { if (big[b] === i) { b++; out.push(crowd[i]); continue; } const dx = S[i * 2] - x, dz = S[i * 2 + 1] - z, f = own ? far + W[i] : far; if (dx <= f && dx >= -f && dz <= f && dz >= -f) out.push(crowd[i]); } return out;
  }
  /** pushEntities → Entity.push: живые расталкивают друг друга (0.05); игрок — тоже */
  protected pushOthers(e: Mob) {
    const m = MOBS[e.type]; if (m.airy || m.ghostly || m.thing) return; // вредину толкают, а сама она — нет
    const { x: ex, y: ey, z: ez } = e, p = this.ghost ? null : this.env.player(), some: Ent[] = e.hull || e.wide! > 2.5 ? this.close(ex, ez, 20) : this.close(ex, ez, e.wide! + .6, true) /* запас — вдруг сосед только что вырос */, n = some.length, hull = !!e.hull;
    const a = box(e), aw = e.wide ?? .3, top = ey + (e.tall ?? 1.8) + .01, near = a[3] - a[0] + 9 /* шире 16 никого нет */; let hits: Ent[] | null = null;
    // Сперва — кого задел (getPushableEntities), потом теснота, потом толчки: толчок меняет только скорости, поэтому список от него не зависит. На ферме стоит сотня мобов вплотную, и каждый смотрит на каждого — заведомо далёких отсеивают два вычитания
    for (let i = 0; i < n + (p ? 1 : 0); i++) { const o = i < n ? some[i] : p!; if (o === e) continue;
      { const dx = o.x - ex, dz = o.z - ez, g = hull || o.hull ? near : aw + (o.wide ?? .3) + .01; if (dx > g || dx < -g || dz > g || dz < -g || !hull && !o.hull && (o.y > top || o.y + (o.tall ?? 1.8) + .01 < ey)) continue; }
      if (o.removed || o.kind !== 'mob' && o.kind !== 'player') continue; const q = o.kind === 'mob' ? o as Mob : null, M = q && MOBS[q.type];
      if (q && (q.hp <= 0 || q.bed || q.sunk || M!.airy) || (o as Mob).rider && !NUDGE.test((o as Mob).type) || e.rider && o === p) continue;
      if (hull || o.hull) { const b = box(o); if (!(a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2])) continue; } else { const [h, t] = dims(o); if (!(a[0] < o.x + h && a[3] > o.x - h && a[1] < o.y + t && a[4] > o.y && a[2] < o.z + h && a[5] > o.z - h)) continue; }
      if (q && M!.rooted?.(this.brain(q))) continue; if (hits) hits.push(o); else hits = [o]; }
    if (this.wheels.length) { const q = this.wheels.filter(c => { if (c.removed || Math.abs(c.x - ex) > 9 || Math.abs(c.z - ez) > 9) return false; const b = box(c); return a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2]; }); if (q.length) { (hits ??= []).push(...q); } }
    if (!hits) return; this.cram(e, hits);
    for (const o of hits) {
      if (o.kind === 'minecart') { shove(o as Cart, e); continue; }
      if (o.kind === 'mob' && (e.aboard !== undefined && (e.aboard === o.id || e.aboard === (o as Mob).aboard) || (o as Mob).aboard === e.id || MOBS[(o as Mob).type].boat && e.y > o.y)) continue; // isPassengerOfSameVehicle; AbstractBoat.push
      m.rubs?.(this.brain(e), o); if (o.kind === 'mob') this.bump(e, o as Mob); if (MOBS[(o as Mob).type]?.solid) continue; let xa = o.x - e.x, za = o.z - e.z, dd = Math.max(Math.abs(xa), Math.abs(za)); if (dd < f32(.01)) continue;
      dd = Math.sqrt(dd); xa /= dd; za /= dd; const k = Math.min(1, 1 / dd); xa = xa * k * f32(.05); za = za * k * f32(.05); // по очереди, как в игре: у широких (лошадь) k < 1
      const fixed = m.rooted?.(this.brain(e)); if (!e.rider && !e.crew?.length && e.hp > 0 && !e.sunk && !fixed) { e.vx -= xa; e.vz -= za; } if (o.kind === 'mob') { if (!(o as Mob).rider && !(o as Mob).crew?.length) { o.vx += xa; o.vz += za; } } else if (!fixed) { e.vx -= xa; e.vz -= za; } // игрок толкает сам в свой тик (второй раз); его самого мобы пока не двигают
    }
  }
  /** LivingEntity.pushEntities: задел столько, сколько позволяет правило max_entity_cramming (24), — раз в четыре тика 6 урона; кто верхом — не в счёт */
  private cram(e: Mob, hits: Ent[]) {
    const max = this.env.cram?.() ?? 24; if (!(max > 0) || hits.length < max || this.brain(e).rnd.int(4)) return;
    let n = 0; for (const o of hits) if ((o as Mob).aboard === undefined) n++; if (n >= max) this.hurt(e, 6, { fall: true });
  }
  /** applyEffectsFromBlocks: паутина, рыхлый снег, пузырьки, кактус, плиты и нить */
  /** PowderSnowBlock.entityInside: вязнет, если ноги в снегу; горящего тушит, а снег тает; мёрзнет */
  private snowIn(e: Mob, x: number, y: number, z: number, fresh: boolean) {
    if (MOBS[e.type].thing || nm(this.env.get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))) === 'powder_snow') { e.stuck = [f32(.9), 1.5, f32(.9)]; e.fall = 0; }
    if ((e.fire ?? 0) > 0 && griefs(this.env)) this.env.destroy(x, y, z); e.snowed = true; if (fresh && this.freezes(e)) e.frost = Math.min(140, (e.frost ?? 0) + 1); e.fire = 0;
  }
  /** canFreeze: не северный, не скелет и без кожаной одежды */
  private freezes(e: Mob) { return !/^(stray|polar_bear|snow_golem|wither|skeleton)$/.test(e.type) && !MOBS[e.type].thing && !e.worn?.some(i => i && /:leather_/.test(i.id)); }
  /** LivingEntity.aiStep, «freezing»: оттаивает вдвое быстрее, замёрзший идёт медленнее и раз в две секунды теряет здоровье */
  protected freeze(e: Mob) {
    if (!e.frost && !e.snowed) { if (e.chill) e.chill = 0; e.wasSnowed = false; return; } if (!e.snowed || !this.freezes(e)) e.frost = Math.max(0, (e.frost ?? 0) - 2);
    const on = this.env.get(...onPos(e, f32(.2), this.env.get)); e.chill = e.frost! > 0 && on && !/^minecraft:(cave_)?air\b/.test(on) ? f32(f32(.05) * f32(e.frost! / 140)) : 0;
    if (e.tickCount % 40 === 0 && e.frost! >= 140 && this.freezes(e)) this.hurt(e, /^(strider|blaze|magma_cube)$/.test(e.type) ? 5 : 1); e.wasSnowed = e.snowed; e.snowed = false;
  }
  protected effects(e: Mob) {
    if (e.onGround) { this.crush(e, 100); if (this.env.vibes.any || !this.none(e, HAS.ore)) this.env.stepOn(e, onPos(e, f32(.2), this.env.get)); } // stepOn
    if (!e.path.length) e.path = [[e.xo, e.yo, e.zo, e.x, e.y, e.z]];
    const near = aroundOf(e, this.env.get, this.env.minY), h = e.wide!, tramples = e.type === 'ravager' && griefs(this.env), inert = !!near && !(near.has & (tramples ? HAS.acts | HAS.crop : HAS.acts)) && e.path.every(p => Math.floor(Math.min(p[0], p[3]) - h) >= near.x0 && Math.floor(Math.max(p[0], p[3]) + h) <= near.x1 && Math.floor(Math.min(p[1], p[4])) >= near.y0 && Math.floor(Math.max(p[1], p[4]) + e.tall!) <= near.y1 && Math.floor(Math.min(p[2], p[5]) - h) >= near.z0 && Math.floor(Math.max(p[2], p[5]) + h) <= near.z1);
    let cold = -1; if (!inert) eachInside(e, e.path, (x, y, z, it, precise, from, to) => { // вокруг пусто или простые блоки — обходить нечего
      const s = this.env.get(x, y, z); if (!s) return false; const n = nm(s);
      if (n === 'fire' || n === 'soul_fire') { if (e.water > 0 || MOBS[e.type].fireproof) return true; e.fire = Math.max(e.fire ?? 0, 160); if (!e.fx?.has('fire_resistance')) this.hurt(e, n === 'fire' ? 1 : 2, { fire: 'in' }); } else if (n === 'cobweb' || n === 'powder_snow' && MOBS[e.type].unstuck) { if (MOBS[e.type].climbs || MOBS[e.type].unstuck) return true; e.stuck = [.25, .05, .25]; e.fall = 0; } else if (n === 'powder_snow') { this.snowIn(e, x, y, z, it !== cold); cold = it; } // InsideBlockEffectApplier: за один шаг пути — раз, сколько бы клеток снега ни задел
      else if (n === 'honey_block') { if (slide(e, e.wide! / 2, x, y, z) && this.env.random() < .2) this.env.sound(e, 'block.honey_block.slide', 1, 1); }
      else if (n === 'sweet_berry_bush') { if (/^(fox|bee)$/.test(e.type) || MOBS[e.type].thing) return true; e.stuck = [f32(.8), .75, f32(.8)]; e.fall = 0; if (!/age=0/.test(s) && (Math.abs(e.xo - e.x) >= f32(.003) || Math.abs(e.zo - e.z) >= f32(.003))) this.hurt(e, 1, { calm: true }); }
      else if (n === 'wither_rose') { if (!MOBS[e.type].thing && this.env.diff() > 0) (this as unknown as { afflict: (e: Mob, id: string, ticks: number) => void }).afflict(e, 'wither', 40); }
      else if (tramples && CROP.test(n)) this.env.destroy(x, y, z); // CropBlock.entityInside
      else if (n === 'lily_pad' && MOBS[e.type].boat) this.env.destroy(x, y, z);
      else if (n === 'bubble_column') { const top = this.env.get(x, y + 1, z); if (!precise) return true; if (MOBS[e.type].over && !(top && info(top)?.collision?.length) && !fluidOf(top ?? undefined)) MOBS[e.type].over!(e, this.brain(e), /drag=true/.test(s)); else bubble(e, s, this.env.get, x, y, z); } else if (n === 'cactus') this.hurt(e, 1);
      else return this.env.inside(x, y, z, s, e, from, to);
      return true;
    });
    e.path = []; if (e.fire! > 0 && (e.water > 0 || this.rainOn(e))) { const r = this.brain(e).rnd; e.fire = 0; this.env.sound(e, 'entity.generic.extinguish_fire', .7, 1.6 + (r.float() - r.float()) * .4); }
  }
}
/** упали на яйца — не бьют их (TurtleEggBlock.fallOn): зомби и родня */
const STOMPS = /^(zombie|husk|drowned|zombie_villager|zombified_piglin)$/;

// Ядро редактора — «встроенный сервер» (как в самом Minecraft). Хранит мир, данные блоков, сущности и историю отмены;
// считает правила игры: соединения заборов и стен, пары сундуков, опору, падение, воду и лаву, огонь, редстоун.
// С клиентом говорит только сообщениями (protocol.ts): получает действия, отдаёт изменения. Без three.js и браузера —
// поэтому одно и то же ядро работает в фоновом потоке браузера и в облаке. Перенесено из editor/edit.ts без изменения правил.
import { turnTo } from '../core/world/block/book.ts';
import { ENEMY } from '../core/entity/mob.ts';
import { thrown } from '../core/world/geyser.ts';
import { draw, flagAt, inkOf, toggle, type Chart, type Flag, type Land } from '../core/world/charts.ts';
import { PHASE, limbs, setPhase, shattered, whole } from '../core/entity/monster/enderDragon.ts';
import { BossBars, type Barred } from '../core/entity/bossBar.ts';
import { pique } from '../core/entity/monster/piglin.ts';
import { barter } from '../core/entity/monster/piglinBarter.ts';
import { placeType } from '../core/entity/ai/poi.ts';
import { type Area, P3, World, ck, ckXZ, pack } from '../core/world/world.ts';
import { Ends, HOME, isL, patch } from './end.ts';
import { gateOrder, platform, type Put } from '../core/structure/endIsland.ts';
import { at as hour, creaks, dark, darken, MARKS, sunAngle, moonPhase, moveTo, type Clock, type Sky } from '../core/world/day.ts';
import { chorus } from '../core/player/chorus.ts';
import { opened } from '../core/world/endPortal.ts';
import { blast, starsOf, type Rocket } from '../core/entity/projectile/fireworkRocket.ts';
import { dress, stand } from '../core/entity/decoration/armorStand.ts';
import { lay, shoved } from '../core/entity/decoration/cushion.ts';
import { brush, brushable, found, type Find } from '../core/world/block/brushable.ts';
import { leap } from '../core/world/block/dragonEgg.ts';
import { Level } from '../core/world/level.ts';
import { Vibrations, blockNoise, muffles, type Noise } from '../core/world/vibrations.ts';
import * as B from '../core/world/blocks.ts';
import { correctTool } from '../core/player/mining.ts';
import { NETHER } from '../core/world/bed.ts';
import { bite, burst, charmsOf, edge, numb, thorns, type Levels } from '../core/player/charms.ts';
import { CHARMS } from '../core/world/gen/items.ts';
import { isRail, placeRail } from '../core/world/rails.ts';
import { blockDrops, roll as rollLoot } from '../core/world/loot.ts';
import { SOUND_OF, SOUND_TYPES } from '../core/world/gen/sounds.ts';
import { FLAG, info } from '../core/world/game.ts';
import { add as compost } from '../core/world/block/entity/composter.ts';
import { touch } from '../core/world/touch.ts';
import { Light } from '../core/world/light.ts';
import { needsSupport, settle as settleSupport, survives as stands } from '../core/world/support.ts';
import { sturdyTop } from '../core/world/shapes.ts';
import { free } from '../core/world/gravity.ts';
import { FallingBlocks, fallDelay, falls, hardened, type Falling } from '../core/entity/falling.ts';
import { ItemEntities, type ItemEnt, type Item } from '../core/entity/items.ts';
import { chested, dressed, poured, sheared } from '../core/entity/dispensed.ts';
import { equipSlot } from '../core/player/inventory.ts';
import { customOf } from '../core/world/pages.ts';
import { TntEntities, type Tnt } from '../core/entity/tnt.ts';
import { CART_SLOTS, Minecarts, type Cart } from '../core/entity/minecart.ts';
import { ride as rideCart } from '../core/entity/vehicle/cartCrew.ts';
import { BOAT, CHEST_BOAT, dispenseBoat, hulls, launch } from '../core/entity/vehicle/boat.ts';
import { mcos, msin } from '../core/mth.ts';
import { Projectiles } from '../core/entity/projectile/projectiles.ts';
import { hurt as blunt } from '../core/player/gear.ts';
import { arrowName, punched, sting, type Arrow } from '../core/entity/projectile/arrow.ts';
import type { Hook } from '../core/entity/projectile/fishingHook.ts';
import type { Thrown } from '../core/entity/projectile/throw.ts';
import type { Owned, Shots } from '../core/entity/projectile/projectile.ts';
import type { Orb } from '../core/entity/experienceOrb.ts';
import { summoned } from '../core/entity/monster/wither.ts';
import { fence, leads } from '../core/entity/leash.ts';
import type { Facts } from '../core/player/feats.ts';
import { whoOf } from '../core/entity/mob.ts';
import { BLANK, MOBS, Mobs, type Mob } from '../core/entity/mobs.ts';
import { EGGS, fewer, hatches } from '../core/world/turtleEgg.ts';
import type { Chest } from '../core/entity/mob.ts';
import { eyeH } from '../core/entity/kinds.ts';
import { memOf } from '../core/entity/animal/bee.ts';
import { bind, crumble, stuck, twitch } from '../core/entity/monster/creaking.ts';
import { isHive, packHive, smoky } from '../core/world/block/entity/beehive.ts';
import { GameRandom } from '../core/random.ts';
import { settle, settlers } from '../core/structure/settlers.ts';
import type { Mob as Folk } from '../core/structure/site.ts';
import type { Zone } from '../core/world/world.ts';
import type { Cloud } from '../core/entity/projectile/areaEffectCloud.ts';
import type { Potion } from '../core/entity/projectile/splashPotion.ts';
import { Effects } from '../core/player/effects.ts';
import { GEAR, EFFECT_COLORS } from '../core/world/gen/items.ts';
import { INSTANT } from '../core/world/potion.ts';
import { allied, crown } from '../core/entity/monster/illager.ts';
import { ruleOf } from '../core/world/rules.ts';
import { aim } from '../core/entity/ai/goal/patrol.ts';
import { llamas } from '../core/entity/npc/wanderingTrader.ts';
import { STICKS, spur } from '../core/entity/steering.ts';
import { unseen } from '../core/entity/ai/pathFast.ts';
import { ABYSS, HAS, MOVING, SIZE, aroundOf, box, boxesNear, clipBox, entityOrder, f32, secTouch, sweptHits, type Ent as SimEnt, onPos } from '../core/entity/base.ts';
import { moverBoxes, pushEntities, type Dir, type Mover } from '../core/entity/piston.ts';
import { fluidOf, Fluids } from '../core/world/fluid.ts';
import { PORTAL, gateAt, raise, sheet, type Axis, type Gate } from '../core/world/portal.ts';
import { Passage } from './passage.ts';
import { Rifts } from './rifts.ts';
import { DIMS, type Dim } from '../core/worldgen/dims.ts';
import { wireState } from '../core/world/block/wire.ts';
import { Redstone } from '../core/world/redstone.ts';
import { CUBE_OF } from '../core/world/gen/cubes.ts';
import { D, DIRS } from '../core/world/block/block.ts';
import { Sleep } from '../core/player/sleep.ts';
import { rise } from '../core/entity/ai/behavior/place.ts';
import { newBolt, tickBolt, type Bolt, type BoltEnv } from '../core/entity/lightning.ts';
import { measure, recount } from '../core/world/block/daylight.ts';
import { charge as chargeRod } from '../core/world/block/lightningRod.ts';
import { effective, harsh, placeOf } from '../core/entity/equip.ts';
import { Lot } from '../core/entity/spawnFast.ts';
import { herd, herdDice, hosts, lodged, may, rests, roam, soil, type Folk as Dwellers, type Wild } from '../core/entity/natural.ts';
import { odd, strange, type Strange } from '../core/entity/special.ts';
import { MOST, Raids } from '../core/entity/raid.ts';
import { Bells } from '../core/world/block/entity/bell.ts';
import { mindOf } from '../core/entity/ai/mind.ts';
import { atPlayer, calm as forgive, isAngry } from '../core/entity/ai/anger.ts';
import { inChunk, scanChunk } from '../core/world/chunkFast.ts';
import { Growth, earthy, sortOf, ticks as growTicks } from '../core/world/grow.ts';
import { Weather } from '../core/world/weather.ts';
import { calm, choose, heading, reset, skyOf, turn, type Skies } from '../core/world/skies.ts';
import { BIOMES } from '../core/world/biomes.ts';
import { order } from './order.ts';
import type { Listens } from '../core/world/block/entity/sculk.ts';
import { keepsData } from '../core/world/bes.ts';
import { fair, isLamp, lampData, type Own } from '../core/world/block/entity/beacon.ts';
import { isNest, setNest, type Nest } from '../core/world/block/entity/spawner.ts';
import { bare as bareId, isTrial, setTrial, tableOf, type Trial, type TrialEnv } from '../core/world/block/entity/trial.ts';
import { shape as outfitted } from '../core/structure/chest.ts';
import { setSize } from '../core/entity/monster/cubemob.ts';
import { BORN, HOSTILE, ROOM, SWIMS, allowed, likes } from '../core/entity/spawnRules.ts';
import { brokenBanner, type Banner } from '../core/world/banner.ts';
import { faceOf, isSign, press, write, type Sign } from '../core/world/sign.ts';
import { BlockEntities, ticking } from '../core/world/blockEntities.ts';
import { CHESTS, containerSignal, maxStack, packItems, type Container, type Stack } from '../core/world/containers.ts';
import { cells, supports, spill, survives, type Ent, type Variant } from '../core/world/entities.ts';
import { INERT } from '../core/world/gen/inert.ts';
import { SPEARS, charge } from '../core/player/weapons.ts';
import { ORE_XP } from '../core/world/gen/items.ts';
import type { Live, Action, Cell, Change, Event, Fx, Guard, Nap, Perf, Rules } from './protocol.ts';

/** что ядру даёт хозяин: формы блоков (пока — из моделей клиента; позже ядро прочитает их из файлов игры само) */
export type Env = {
  /** коробки формы блока для воды (столкновения как в игре; [] — пусто; null — форма неизвестна) */
  boxes: (state: string) => number[][] | null;
  /** целая ли форма (проводит ли сигнал редстоуна) */
  full: (state: string) => boolean;
  /** размеры картин по вариантам (рамки и картины отваливаются без стены) */
  variants: () => Map<string, Variant>;
  random?: () => number;
};
const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
/** кусок 64×64, в котором сущность */
const chunkOf = (e: SimEnt) => ck(Math.floor(e.x / 64), Math.floor(e.z / 64));
const P = P3;
// ─── БОЛЬШАЯ ПРАВКА, КАК /fill ─────────────────────────────────────────
// FillCommand: сначала ставит все блоки, потом один проход updateNeighboursOnBlockSet. Соседу без своих реакций сигнал ничего
// не делает — в Java это пустой вызов. У нас «проверка соседей» (вода, редстоун, опора, соединения) — настоящая работа, поэтому её
// не делаем там, где ничего не случится: клетка правки «тихая» (было и стало тихое, все 6 соседей тихие).
// Тихие состояния — из данных игры (gen/inert.ts, tools/gamedata.ts): целая коробка, без жидкости и сигналов, без реакций на соседей
const isE = (k: string) => k.startsWith('e:'), isB = (k: string) => k.startsWith('b:'), isV = (k: string) => k.startsWith('v:'), isX = (k: string) => isE(k) || isB(k) || isV(k); // v: — биом клетки 4×4×4 («v:x,y,z»), «v:*» — биом мира
/** можно зажечь (canLight): костёр, свеча — не в воде, торт со свечой */
const unlit = (s: string) => /lit=false/.test(s) && !/waterlogged=true/.test(s) && /^minecraft:((soul_)?campfire|(\w+_)?candle|(\w+_)?candle_cake)\[/.test(s);
export const SIDES: Record<string, number[]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
const TICK = 50; // мс — 20 тиков в секунду, как в игре
const LATE = 5; // на сколько тиков ядро может отстать и ещё догонять; больше шести шагов разом клиент и не покажет плавно (render/mobs.ts)

const nmOf = (s: string | null | undefined) => (s ?? '').replace(/^minecraft:/, '').replace(/\[.*/, '');
/** опыт за блок (spawnAfterBreak): руда — по таблице игры, редстоун — 1…5, рассадник, скалк */
const DRY = new Set(CHARMS.dry);
const oreXp = (b: string, r: () => number) => { const o = ORE_XP[b]; return o ? o[0] + Math.floor(r() * (o[1] - o[0] + 1)) : /redstone_ore$/.test(b) ? 1 + Math.floor(r() * 5) : b === 'spawner' ? 15 + Math.floor(r() * 15) + Math.floor(r() * 15) : /^(calibrated_)?sculk_sensor$|^sculk_(shrieker|catalyst)$/.test(b) ? 5 : 0; };
/** звук моба, вместе с которым игра шлёт вибрацию (gameEvent в его классе) */
const HEARD: Record<string, Noise> = { 'creeper.primed': 'prime_fuse', 'enderman.teleport': 'teleport', 'shulker.teleport': 'teleport', 'shulker.open': 'container_open', 'shulker.close': 'container_close', 'witch.drink': 'drink', 'ravager.roar': 'entity_action', 'wolf.shake': 'entity_action', 'horse.eat': 'eat', 'donkey.eat': 'eat', 'mule.eat': 'eat', 'panda.eat': 'eat', 'sheep.shear': 'shear', 'mooshroom.shear': 'shear', 'snow_golem.shear': 'shear', 'bogged.shear': 'shear', 'chicken.egg': 'entity_place' };
/** доля луны по дням (MOON_BRIGHTNESS_PER_PHASE) */ const MOON = [1, .75, .5, .25, 0, .25, .5, .75];
const blankPerf = (): Perf => ({ n: 0, ms: 0, max: 0, by: {}, land: { n: 0, ms: 0, max: 0 } });
const chief = (e: SimEnt) => (e as Mob).type === 'ender_dragon' && !!(e as Mob).mem?.boss;
/** когда проверять бездну: true — после шага (стрелы и всё брошенное: super.tick у них в конце), false — до него, undefined — не здесь */
const flung = (e: SimEnt) => e.kind === 'arrow' || e.kind === 'bottle' && !/^(firework_rocket|eye_of_ender|llama_spit|shulker_bullet|area_effect_cloud|evoker_fangs)$/.test((e as Thrown).what) ? true : /^(minecart|bottle|xp|hook)$/.test(e.kind) ? false : undefined;
export class Core {
  /** сцены: мобы вдали пропадают и не в одиночном мире */ fading = false;
  /** вибрации: кто слушает и что слышно */ readonly vibes: Vibrations; /** чья это правка — рычаг, дверь: шумит игрок */ private actor: SimEnt | null = null;
  readonly world = Object.assign(new World().keep(), { track: false }); // мир ядра: картинку не рисует, проект не пишет — без учёта задетых клеток
  readonly bes = new Map<string, unknown>();
  readonly ents = new Map<number, Ent>();
  hist: Change[][] = []; fut: Change[][] = [];
  rules: Rules = { flow: true, fire: true, gravity: true, redstone: true, grow: 3 };
  /** правило игры (в редакторе — по умолчанию) */ private rule(id: string) { return ruleOf(this.rules.game, id); }
  /** игрок умер: злые на него мобы прощают (tellNeutralMobsThatIDied — в 32 блоках), жемчуг в полёте пропадает */ private mourn() {
    const p = this.hero(); for (const e of this.sim) {
      if (e.kind === 'mob' && p && this.rule('forgive_dead_players') && Math.abs(e.x - p.x) < 32.5 && Math.abs(e.z - p.z) < 32.5 && Math.abs(e.y - p.y) < 11) { const b = this.mobs.brain(e as Mob); if (atPlayer(b)) forgive(b); }
      else if ((e as Thrown).what === 'ender_pearl' && this.rule('ender_pearls_vanish_on_death')) this.xp.remove(e as Thrown);
    }
  }
  /** взрыв моба (ExplosionInteraction.MOB): правило mob_griefing выключено — блоки, вещи и вагонетки целы */ private mobBlast(f: () => void) { this.tnt.calm = !this.rule('mob_griefing'); try { f(); } finally { this.tnt.calm = false; } }
  readonly fluids: Fluids; readonly red: Redstone; readonly hop: BlockEntities; readonly grow: Growth; readonly weather: Weather; private coldVer = -1; private coldAny = false;
  /** падающие блоки (сущности, Э7) */
  falling!: FallingBlocks;
  /** предметы на земле (сущности, Э7) */
  items!: ItemEntities;
  tnt!: TntEntities;
  carts!: Minecarts;
  mobs!: Mobs;
  /** хозяин сущности: кто её двигает и о ком говорит клиенту */
  private store(e: SimEnt) { return e.kind === 'item' ? this.items : e.kind === 'tnt' ? this.tnt : e.kind === 'minecart' ? this.carts : e.kind === 'mob' ? this.mobs : this.xp; }
  xp!: Projectiles;
  /** живые сущности ядра (падающие блоки, предметы) — в порядке появления (так их тикает игра) */
  sim: SimEnt[] = [];
  private entId = 1;
  private out = new Map<string, string | null>(); private dataOut = new Map<string, string | null>();
  // одни часы ядра (Э3, шаг 3): тик мира Level 20 раз в секунду, как ServerLevel.tick; старые части — в своих местах тика
  /** острова Края и бои с драконом */ readonly ends: Ends;
  readonly level: Level; private clock: any = 0; private clockLast = 0; private idleSince = 0; /** пауза; idle — и до неё делать было нечего */ private halted = false; private idle = false;

  /** свет: считается, только когда его спросят или присылают картинке */ light!: Light;
  private env: Env; private send: (e: Event) => void;
  constructor(env: Env, send: (e: Event) => void) {
    this.env = env; this.send = send;
    const w = this.world; w.lit = this.light = new Light(w); w.store?.moved.push(() => { for (const c of this.tops.values()) c.y = new Int16Array(w.store!.memory.buffer, c.p, 4096); }); // память мира выросла и переехала
    // свет у мобов и растений — из общего счёта (world/light.ts): небо и блоки отдельно, как в игре
    const day = (x: number, y: number, z: number, sky = true) => { const l = this.light.at(x, y, z); return sky ? Math.max(l >> 4, l & 15) : l & 15; };
    this.red = new Redstone((x, y, z) => w.at(x, y, z), (x, y, z, s) => this.put(K(x, y, z), s), env.full); this.red.earsAt = (x, y, z) => this.hears()[w.idAt(x, y, z)];
    this.red.data = (x, y, z) => this.bes.get(K(x, y, z)); this.red.onHeart = (x, y, z) => ({ signal: (this.hop.entry(K(x, y, z))?.own as { signal?: number } | undefined)?.signal ?? 0, awake: creaks(this.day.t) });
    this.hop = new BlockEntities({ min: () => w.min, get: (x, y, z) => w.at(x, y, z), data: k => k.startsWith('cart:') ? this.cartOf(k)?.cont : this.bes.get(k) as Container | undefined, time: () => this.level.time, tune: (x, y, z, on) => this.mobs.tune(x, y, z, on),
      spill: (x, y, z, it) => { const R = env.random || Math.random, tri = (m: number) => m + .11485000171139836 * (R() - R()), at = [x + R() * .75 + .125, y + R() * .75, z + R() * .75 + .125]; // большая стопка — кучками по 10–30
        for (let left = it.count; left > 0;) { const n = left > 10 ? Math.min(left, 10 + Math.floor(R() * 21)) : left; left -= n; this.items.spawn(at[0], at[1], at[2], { ...it, count: n }, [tri(0), tri(.2), tri(0)], 0); } this.wake(); },
      setData: (k, v) => { if (k.startsWith('cart:')) { const c = this.cartOf(k); if (c) { c.cont = v ?? undefined; this.dataOut.set('b:' + k, v ? JSON.stringify(v) : null); } return; } if (v) this.bes.set(k, v); else this.bes.delete(k); this.dataOut.set('b:' + k, v ? JSON.stringify(v) : null); },
      feat: (k, f, near, r) => this.feat(k, f, near, r), changed: (x, y, z) => { if (this.rules.redstone) this.red.dataChanged(x, y, z); },
      random: env.random || Math.random, lootRnd: (x, y, z, what) => this.lootRnd(x, y, z, what), moving: (x, y, z) => !!this.red.movingAt(`${x},${y},${z}`), destroy: (x, y, z) => this.level.destroyBlock(x, y, z), neighbors: (x, y, z) => this.red.neighborsAt(x, y, z), schedule: (x, y, z, d) => this.red.scheduleAt(x, y, z, d), place: (x, y, z, s) => this.hell && s && (s === 'minecraft:water[level=0]' || /waterlogged=true/.test(s) && !/waterlogged=true/.test(w.at(x, y, z) ?? '')) /* ведро воды в Незере */ ? this.steam(x, y, z) : this.red.setBlockAndUpdate(x, y, z, s), quiet: (x, y, z, s) => this.red.setQuietAt(x, y, z, s),
      itemsIn: b => this.items.inBox(b), itemTaken: (e, it) => this.items.setItem(e as ItemEnt, it),
      spawnItem: (x, y, z, d, it, acc) => { this.items.dispense(x, y, z, d as [number, number, number], it, acc); this.wake(); }, trial: this.trialEnv(),
      shot: (x, y, z, d) => this.fx.push(['shoot', x, y, z, ...d]), sound: (x, y, z, ev, pitch) => this.snd(x + .5, y + .5, z + .5, ev, 1, pitch),
      hive: { stays: () => this.mobs.dusk(), hum: (x, y, z, ev) => this.snd(x + .5, y + .5, z + .5, 'block.beehive.' + ev), dice: () => new GameRandom(this.mobs.replay ? 0n : BigInt(Math.floor((env.random || Math.random)() * 2 ** 48))),
        release: (at, { data: d, ticks }, hive, flower) => { const e = this.mobs.born('bee', at[0], at[1], at[2]), age = +d.Age || 0; if (!this.mobs.replay) e.head = 0; this.mobs.setAge(e, age < 0 ? Math.min(0, age + ticks) : Math.max(0, age - ticks)); // Occupant.createEntity
          e.love = Math.max(0, (+d.InLove || 0) - ticks); e.extra = +d.ForcedAge || 0; if (+d.Health > 0) e.hp = +d.Health; Object.assign(memOf(e), { hive, flower: Array.isArray(d.flower_pos) ? d.flower_pos : flower, nectar: !!d.HasNectar, stung: !!d.HasStung }); this.mobs.brain(e).light = true; this.wake(); return e; } },
      heart: { awake: () => creaks(this.day.t), dice: () => new GameRandom(this.mobs.replay ? 0n : BigInt(Math.floor((env.random || Math.random)() * 2 ** 48))), find: id => this.creak(e => e.id === id), own: h => this.creak(e => !!e.heart?.every((v, i) => v === h[i])),
        near: (x, y, z) => { const p = this.hero(); return !!p && !this.guard?.dead && this.guard?.diff !== 0 && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < 1024; },
        spawn: (at, yaw, heart) => { const a = [at[0] - .45, at[1], at[2] - .45, at[0] + .45, at[1] + 2.7, at[2] + .45]; if (boxesNear((x, y, z) => w.at(x, y, z), w.min, a, [0, 0, 0]).some(b => [0, 1, 2].every(i => b[i] < a[i + 3] - 1e-7 && b[i + 3] > a[i] + 1e-7)) || this.entitiesIn(a).some(e => /^(mob|minecart|tnt)$/.test(e.kind)) || this.hitsPlayer(a).length && !this.mobs.ghost) return null; const e = this.mobs.appear('creaking', at[0], at[1], at[2], yaw); bind(this.mobs, e, heart); this.wake(); return e; },
        stuck: c => stuck(this.mobs.brain(c as Mob)), crumble: c => crumble(this.mobs, c as Mob), twitch: c => { twitch(this.mobs, c as Mob); this.wake(); }, sound: (x, y, z, ev, vol) => this.snd(x + .5, y + .5, z + .5, ev, vol) },
      lamp: { roof: (x, z) => w.top(x, z) + 1, floor: () => w.min, sound: (x, y, z, ev) => this.snd(x + .5, y + .5, z + .5, 'block.beacon.' + ev), shine: (x, y, z, n, l) => { this.fx.push(['beam', x, y, z, n, ...l.flatMap(q => [q.color, q.high])]); },
        bless: (b, id, ticks, amp) => { const p = this.flesh; if (p && !this.guard?.dead && p[0] < b[3] && p[3] > b[0] && p[1] < b[4] && p[4] > b[1] && p[2] < b[5] && p[5] > b[2]) this.send({ t: 'effect', id, ticks, amp, soft: true }); } },
      sea: { sound: (x, y, z, ev) => this.snd(x + .5, y + .5, z + .5, 'block.conduit.' + ev), show: (x, y, z, on, hunts, id) => { this.fx.push(['conduit', x, y, z, +on, +hunts, id ?? -1]); },
        bless: (x, y, z, n) => { const h = this.hero(); if (h && !this.guard?.dead && (Math.floor(h.x) - x) ** 2 + (Math.floor(h.y) - y) ** 2 + (Math.floor(h.z) - z) ** 2 < n * n && this.soaked()) this.send({ t: 'effect', id: 'conduit_power', ticks: 260, amp: 0, soft: true }); },
        prey: (x, y, z, was) => { const alive = (e: SimEnt) => e.kind === 'mob' && !e.removed && (e as Mob).hp > 0; if (was !== null) { const e = this.sim.find(e => e.id === was); return e && alive(e) && (Math.floor(e.x) - x) ** 2 + (Math.floor(e.y) - y) ** 2 + (Math.floor(e.z) - z) ** 2 < 64 ? was : null; }
          const l = this.entitiesIn([x - 8, y - 8, z - 8, x + 9, y + 9, z + 9]).filter(e => alive(e) && ENEMY.test((e as Mob).type) && ((e as Mob).water > 0 || this.rainsAt(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)))); return l.length ? l[Math.floor(Math.random() * l.length)].id : null; },
        hurt: id => { const e = this.sim.find(e => e.id === id) as Mob | undefined; if (!e) return; this.snd(e.x, e.y, e.z, 'block.conduit.attack.target'); this.mobs.hurt(e, 4, { magic: true }); this.wake(); } },
      nest: { near: (x, y, z, r) => { const p = this.hero(); return !!p && on('spawner_blocks_work') && !this.guard?.dead && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < r * r; }, dice: (x, y, z) => this.lootRnd(x, y, z, 'spawner'), known: t => !!MOBS[t],
        room: (t, at) => { const k = ROOM[t] ?? 1, a = this.mobRoom(t, at, k); return !boxesNear((x, y, z) => w.at(x, y, z), w.min, a, [0, 0, 0]).some(b => [0, 1, 2].every(i => b[i] < a[i + 3] - 1e-7 && b[i + 3] > a[i] + 1e-7)); },
        allowed: (t, at, r, rules) => { const q = this.mobs.spot(at.map(Math.floor)); if (!rules) return allowed(t, q, r); if (HOSTILE.test(t) && q.diff === 0) return false; const ok = (l: any, v: number) => { const [a, b] = Array.isArray(l) ? l : [l?.min_inclusive ?? 0, l?.max_inclusive ?? 15]; return typeof l === 'number' ? v === l : v >= a && v <= b; }; return ok(rules.block_light_limit, q.block) && ok(rules.sky_light_limit, q.sky && q.raw); },
        crowd: (t, b) => this.entitiesIn(b).filter(e => e.kind === 'mob' && (e as Mob).type === t).length, fits: (t, at, custom, size) => { const a = this.mobRoom(t, at, size ?? BORN[t]); return (custom || likes(t, this.mobs.spot(at.map(Math.floor)))) && this.vacant(t, a); },
        bring: (t, at, yaw, tags, x, y, z) => { const e = this.mobs.hatch(t, at, yaw, !tags); if (tags && (Number(tags.IsBaby) || Number(tags.Age) < 0)) this.mobs.setAge(e, Math.min(-1, Number(tags.Age ?? -24000))); this.fx.push(['nest', x, y, z]); this.noise('entity_place', at, e); this.mobs.poof(e); this.wake(); }, sync: (x, y, z, wait) => { this.fx.push(['nestWait', x, y, z, wait]); } },
      sculk: { listen: e => this.vibes.listen(e), pass: e => this.vibes.tick(e), noise: (ev, at, who, s) => this.noise(ev, at, who as SimEnt | null, s), back: (x, y, z, d) => this.red.signal(x, y, z, d as Dir), player: who => this.byPlayer(who as SimEnt | null), harsh: () => this.guard?.diff !== 0 && on('spawn_wardens'),
        flies: (a, b, ticks) => { this.fx.push(['ripple', a[0], a[1], a[2], 0, ticks, b]); }, warn: at => this.warn(at), warden: (at, yaw) => this.callWarden(at, yaw), sound: (x, y, z, ev, vol, pitch) => this.snd(x + .5, y + .5, z + .5, ev, vol, pitch), shriek: (x, y, z) => { this.fx.push(['shriek', x, y, z]); this.wake(); },
        dark: at => { const p = this.hero(); if (p && !this.guard!.inv && !this.guard!.dead && (p.x - at[0]) ** 2 + (p.y - at[1]) ** 2 + (p.z - at[2]) ** 2 < 1600) this.mobs.env.bless('darkness', 260); }, dice: () => new GameRandom(this.mobs.replay ? 0n : BigInt(Math.floor((env.random || Math.random)() * 2 ** 48))) },
      measure: (x, y, z) => measure(this.red, x, y, z),
      geyser: { seed: () => this.wildSeed, clear: (a, b) => !this.xp.clip(a, b), launch: (b, max) => { for (const e of this.entitiesIn(b)) { const m = e as Mob; if (e.kind === 'mob' && (m.hp <= 0 || m.type === 'ender_dragon') || m.aboard !== undefined) continue; const v = thrown(e.vy, max); if (v === e.vy) continue; if (e.vy > -.5 && m.fall > 1) m.fall = 1; e.vy = v; } this.wake(); },
        living: b => { const l = this.entitiesIn(b).filter(e => e.kind === 'mob' && (e as Mob).hp > 0).map(e => ({ who: (e as Mob).type, eye: [e.x, e.y + eyeH(e as Mob), e.z], sick: () => this.mobs.afflict(e as Mob, 'nausea', 80) })), q = this.player; if (q && this.guard && !this.guard.dead && q[0] < b[3] && q[3] > b[0] && q[1] < b[4] && q[4] > b[1] && q[2] < b[5] && q[5] > b[2]) { const p = this.hero()!; l.push({ who: 'player', eye: [p.x, q[1] + (this.guard!.eye ?? 1.62), p.z], sick: () => { this.send({ t: 'effect', id: 'nausea', ticks: 80, amp: 0 }); } }); } return l; } },
      bloom: { dice: () => new GameRandom(this.mobs.replay ? BigInt.asIntN(64, BigInt(this.level.time) * -7046029254386353131n) : BigInt(Math.floor((env.random || Math.random)() * 2 ** 48))), sound: (x, y, z, ev, vol, pitch) => this.snd(x + .5, y + .5, z + .5, ev, vol, pitch), souls: (x, y, z) => { this.fx.push(['souls', x, y, z]); this.wake(); },
        charge: (x, y, z, n, faces) => { this.fx.push(['charge', x, y, z, n, faces]); }, lift: (x, y, z, was) => { const h = Math.max(0, ...(info(was)?.collision ?? []).map(b => b[4] + .5)); if (h < 1) for (const e of this.entitiesIn([x, y, z, x + 1, y + 1, z + 1])) e.y = Math.max(e.y, y + 1); } },
      hands: { head: (x, y, z, s) => { this.red.setBlockAndUpdate(x, y, z, s); this.red.emit(x, y, z, s, true); this.wake(); }, calm: () => this.guard?.diff === 0, sound: (x, y, z, ev) => this.snd(x + .5, y + .5, z + .5, ev),
        light: (x, y, z) => { const k = K(x, y, z), s = w.at(x, y, z); if (this.mobsIn(x, y, z).some(e => e.type === 'sulfur_cube' && this.mobs.use(e, 'flint_and_steel') === 'lit')) return true;
          if (/^minecraft:tnt\b/.test(s ?? '')) this.prime(k); else if (s && unlit(s)) this.red.setBlockAndUpdate(x, y, z, s.replace('lit=false', 'lit=true')); else if (!s) this.setFire(x, y, z); this.wake(); return true; },
        wear: (x, y, z, it) => { if (dressed(this.mobs, this.mobsIn(x, y, z), it)) { this.wake(); return true; }
          const n = equipSlot(it.id) - 36, g = this.guard; if (n < 0 || !g || g.dead || !((g.bare ?? 0) >> n & 1) || !this.hitsPlayer([x, y, z, x + 1, y + 1, z + 1]).length) return false; g.bare! &= ~(1 << n); this.send({ t: 'wear', slot: 36 + n, it: { ...it, count: 1 } }); return true; },
        hatch: (x, y, z, type, it, up) => { const e = this.mobs.egg(type, x, y, z, [0, 0, 0], up ? 'up' : 'down'); if (!e) return false; const n = customOf(it); if (n) e.name = n; this.noise('entity_place', [x + .5, y + .5, z + .5]); this.wake(); return true; },
        pour: (x, y, z, type, it) => { const e = this.mobs.egg(type, x, y, z, [0, 0, 0], 'down'); if (e) poured(this.mobs, e, it); this.snd(x + .5, y + .5, z + .5, 'item.bucket.empty_' + (/^(axolotl|tadpole|sulfur_cube)$/.test(type) ? type : 'fish')); this.wake(); },
        stand: (x, y, z, yaw, it) => { const e = this.mobs.spawn('armor_stand', x + .5, y, z + .5, yaw)!, n = customOf(it); if (n) e.name = n; this.wake(); },
        chest: (x, y, z) => chested(this.mobs, this.mobsIn(x, y, z)), shear: (x, y, z) => { const ok = sheared(this.mobs, this.mobsIn(x, y, z)); if (ok) this.wake(); return ok; },
        brush: (x, y, z) => { const ok = this.mobsIn(x, y, z).some(e => e.type === 'armadillo' && this.mobs.use(e, 'brush') === 'shear'); if (ok) this.wake(); return ok; },
        clear: (x, y, z) => { const b = [x, y, z, x + 1, y + 1, z + 1]; return !this.entitiesIn(b).some(e => /^(mob|minecart|tnt|falling)$/.test(e.kind)) && !this.hitsPlayer(b).length; } },
      cube: (x, y, z, id) => id in CUBE_OF && this.entitiesIn([x, y, z, x + 1, y + 1, z + 1]).some(o => o.kind === 'mob' && (o as Mob).type === 'sulfur_cube' && this.mobs.use(o as Mob, id) === 'fed'),
      harvest: (x, y, z, item) => this.harvest(x, y, z, item, false),
      spawnTnt: (x, y, z) => { if (!on('tnt_explodes')) return false; this.tnt.prime(x, y, z); this.wake(); },
      carts: b => this.entitiesIn(b).filter(e => e.kind === 'minecart' && CART_SLOTS[(e as Cart).type] !== undefined || CHEST_BOAT.test((e as Mob).type)) as Cart[],
      spawnXp: (x, y, z, d, what, comps) => { this.xp.dispense(x, y, z, d, what, comps); this.wake(); },
      spawnCart: (x, y, z, d, type) => { const ok = BOAT.test(type) ? dispenseBoat(this.mobs, x, y, z, d, type) : this.carts.dispense(x, y, z, d, type); if (ok) this.wake(); return ok; },
      bonemeal: (x, y, z) => this.meal(x, y, z) });
    this.red.onGlow = (x, y, z) => { const l = this.light.at(x, y, z); return Math.max((l >> 4) - this.dusk(), l & 15); };
    this.red.onShriek = (x, y, z) => this.hop.shriek(x, y, z);
    this.red.onLiquid = (x, y, z) => { if (this.rules.flow) this.fluids.liquidChanged(x, y, z); };
    this.red.onDispense = (x, y, z, s) => s.startsWith('minecraft:crafter') ? this.hop.crafterFire(x, y, z, s) : this.hop.dispense(x, y, z, s);
    this.fluids = new Fluids((x, y, z) => w.at(x, y, z), (x, y, z, s) => this.put(K(x, y, z), s), env.random || Math.random, (_x, _y, _z, s) => !s ? [] : env.boxes(s));
    { const hot: boolean[] = []; this.fluids.molten = (x, y, z) => { const id = w.idAt(x, y, z); return hot[id] ??= /^minecraft:lava\[/.test(w.pal[id] ?? ''); }; }
    this.grow = new Growth((x, y, z) => w.at(x, y, z), (x, y, z, s) => { this.put(K(x, y, z), s); if (s?.startsWith('minecraft:bee_nest[')) this.setData('b:' + K(x, y, z), this.swarm()); }, env.random || Math.random, () => w.maxY() + 1, day);
    { const k: number[] = []; this.grow.sort = (x, y, z) => { const id = w.idAt(x, y, z); return k[id] ??= sortOf(w.pal[id] || undefined); }; } // палитра только растёт
    this.level = new Level(w);
    this.vibes = new Vibrations((x, y, z) => w.at(x, y, z), () => this.level.time);
    this.level.onChange = (x, y, z, old, now) => { this.reshaped(x, y, z, w.pal[old], w.pal[now]); const k = K(x, y, z), v = this.world.get(k) || null; this.out.set(k, v); if (this.hop.size || ticking(v)) this.hop.sync(k, v); }; // Level.setBlock в обход put (огонь от огнива, треснувший горшок) — клиенту и воронкам
    this.level.randomTickSpeed = 0; // случайные тики пока у роста свои (grow.ts) — переедут в Э4
    this.red.afterEvent = () => { const rc = this.red.take(); if (!rc.length) return; const ch = this.settle(rc); this.evCh.push(...rc, ...ch); if (ch.length) this.red.touch(ch); }; // кнопка на выдвинутом поршне отваливается сразу — короткий импульс
    this.level.onBlockTicks = () => { if (this.red.busy) this.tickRedstone(1); else this.red.skip(); }; // время редстоуна идёт всегда
    this.level.onFluidTicks = () => this.fluidsAfter();
    // вода, лава, огонь, пузыри — на очередях тиков мира (порядок и «один тик на клетку и тип» — как в игре)
    const L = this.level;
    this.fluids.ext = { fluid: (x, y, z, t, d) => { L.scheduleFluidTick(x, y, z, t, d); }, block: (x, y, z, t, d) => { L.scheduleTick(x, y, z, t, d); },
      pending: () => L.fluidTicks.count() > 0 || L.blockTicks.count() > 0, list: () => L.saveTicks()[1].map(([, x, y, z, d]) => [K(x, y, z), d] as [string, number]), clear: () => { L.fluidTicks.clear(); L.blockTicks.clear(); } };
    L.onFluidTick = (x, y, z) => { if (this.rules.flow || this.rules.fire) this.fluids.runFluid(x, y, z); };
    L.onBlockTick = (x, y, z, t) => this.fluids.runBlock(x, y, z, t);
    this.level.onChunks = () => { this.raids.tick(); if (this.growBusy()) this.tickGrow(1); if (w.endless) this.roamers(); if (this.sky() === 'storm') this.thunder(); this.bells.hear(); };
    const nextId = () => this.entId++, on = (id: string) => !!this.rule(id);
    this.items = new ItemEntities({ get: (x, y, z) => w.at(x, y, z), get minY() { return w.min; }, random: env.random || Math.random, list: this.sim, nextId,
      inside: (x, y, z, s, e, from, to) => { if (s.startsWith('minecraft:hopper[')) { this.hop.entityInside(x, y, z, e, box(e)); return true; }
        if (s.startsWith('minecraft:big_dripleaf[')) { if (this.rules.redstone) this.red.entityInside(x, y, z, e.onGround && e.y > y + f32(.6875)); return true; } // BigDripleafBlock.canEntityTilt
        if (!/^minecraft:(tripwire\[|[a-z_]+_pressure_plate)/.test(s)) return true; if (!this.touches(e, x, y, z, s, from, to)) return false;
        if (this.rules.redstone) this.red.entityInside(x, y, z); return true; } }); // нить и плиты от предметов
    const hitP = (b: number[]) => { const a = this.flesh; return !!a && a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2] ? 1 : 0; };
    this.red.arrows = b => this.entitiesIn(b).filter(e => e.kind === 'arrow').length;
    this.red.entityCount = (b, living) => (living ? 0 : this.entitiesIn(b).filter(e => e.kind !== 'falling' && e.kind !== 'mob').length) + this.entitiesIn(b).filter(e => e.kind === 'mob' && (e as Mob).hp > 0).length + hitP(b); // живые — игрок «Прогулки» и мобы
    this.boltEnv = { get: (x, y, z) => w.at(x, y, z), set: (x, y, z, s) => { this.level.setBlock(x, y, z, this.level.id(s), 3); this.wake(); }, random: () => (env.random || Math.random)(), burns: () => this.rules.fire, fire: (x, y, z) => { const was = this.world.at(x, y, z); kindle(x, y, z); return was !== this.world.at(x, y, z); }, over: b => { const h = this.hero(), at = [b.x, b.y, b.z]; if (h && (h.x - b.x) ** 2 + (h.y - b.y) ** 2 + (h.z - b.z) ** 2 < 256 ** 2) this.feat('lightning_strike', { entity: { type: 'lightning_bolt', fires: b.fires, away: at }, victims: this.entitiesIn([b.x - 15, b.y - 15, b.z - 15, b.x + 15, b.y + 21, b.z + 15]).filter(e => e.kind === 'mob' && !b.hit.has(e.id)).map(e => whoOf(e as Mob)) }); }, sparks: () => (this.guard?.diff ?? 2) >= 2 ? 4 : 0,
      rod: (x, y, z) => { if (chargeRod(this.red, x, y, z)) this.wake(); }, show: (x, y, z, seed, first) => { this.fx.push(['bolt', x, y, z, seed, first ? 1 : 0]); if (first) this.noise('lightning_strike', [x, y, z]); }, strike: (b, hit) => this.thunderHit(b, hit) };
    const kindle = (x: number, y: number, z: number) => this.setFire(x, y, z);
    this.tnt = new TntEntities({ on, noise: (ev, at, who) => this.noise(ev, at, who), fire: kindle, get: (x, y, z) => w.at(x, y, z), get minY() { return w.min; }, random: env.random || Math.random, list: this.sim, nextId,
      poke: (x, y, z, s) => this.poke(x, y, z, s),
      destroy: (x, y, z) => { const k = K(x, y, z), hive = !!this.hop.evict(x, y, z).length; this.hop.heart(x, y, z)?.smash(); this.empty(x, y, z, w.get(k) ?? ''); if (this.bes.has(k)) { this.bes.delete(k); this.dataOut.set('b:' + k, null); } this.red.setBlockAndUpdate(x, y, z, null); if (hive) this.enrage(x, y, z); },
      drops: (x, y, z, s) => { if (this.rules.drops) this.infest(x, y, z, s); return this.loot(x, y, z, s); }, pop: (x, y, z, it) => this.pop(x, y, z, it), // TNT: правило tntExplosionDropDecay выкл (по умолчанию) — добыча без потерь
      hurt: (t, d) => { const [e, limb] = whole(t); if (e.kind === 'item') this.items.hurt(e as ItemEnt, d, false, true); else if (e.kind === 'minecart') this.carts.hurt(e as Cart, d, true); else if (e.kind === 'mob') this.mobs.hurt(e as Mob, d, { blast: true, limb }); else this.xp.hurt(e, d); }, // взрыв — поджигает TNT-вагонетку; шары опыта — здоровье 5
      inside: (x, y, z, s, e, from, to) => { if (!/^minecraft:(tripwire\[|[a-z_]+_pressure_plate)/.test(s)) return true; if (!this.touches(e, x, y, z, s, from, to)) return false;
        if (this.rules.redstone) this.red.entityInside(x, y, z); return true; },
      player: () => this.hero(), eye: () => this.guard?.eye ?? 1.62, blast: (dmg, push, at) => { if (!dmg) { this.send({ t: 'hit', src: 'wind', dmg: 0, blocked: false, push, gust: (at as Thrown).what === 'wind_charge' ? (at as Thrown).y : undefined }); return; } this.strike('explosion', dmg, at, { push }); }, entitiesIn: b => [...this.entitiesIn(b), ...this.limbsIn(b)] });
    this.xp = new Projectiles({ feat: (k, f) => this.feat(k, f), scorch: (e, t, dmg) => { if (t.kind === 'player') this.strike('explosion', dmg, e, { dir: [t.x - e.x, t.z - e.z] }); else this.mobs.hurt(t as Mob, dmg, { blast: true, dir: [e.x - t.x, e.z - t.z], player: !!e.mine, by: e.mine ? -1 : undefined }); }, fx: l => this.fx.push(l), sound: (e, ev, vol, pitch) => this.snd(e.x, e.y, e.z, ev, vol, pitch), sky: (x, y, z) => { for (let h = y; h <= w.maxY(); h++) { const s = w.at(x, h, z); if (s && this.red.conductorAt(x, h, z)) return false; } return true; }, rain: (x: number, y: number, z: number) => this.rainsAt(x, y, z), fish: (x, y, z, it, v) => { this.items.spawn(x, y, z, it, v); }, hit: (x, y, z, face, pt, e) => { this.projectileHit(x, y, z, face, pt, e as Arrow | Thrown); this.noise('projectile_land', [x + .5, y + .5, z + .5], e, w.at(x, y, z)); }, struck: e => this.noise('projectile_land', [e.x, e.y, e.z], e),
      pickable: (b, items) => [...this.entitiesIn(b), ...this.limbsIn(b)].filter(o => (o as Mob).type !== 'ender_dragon' || 'limb' in o).filter(o => !o.removed && (items && o.kind === 'item' || o.kind === 'minecart' || o.kind === 'tnt' || o.kind === 'falling' || o.kind === 'mob' && (o as Mob).hp > 0)).concat(this.hitsPlayer(b)), player: () => this.hero(), eye: () => f32(this.guard?.eye ?? 1.62), ignored: () => !!this.guard?.dead, // isPickable: вагонетки, зажжённый TNT, падающие блоки
      hitEntity: (p, t, dmg) => t.kind === 'mob' ? this.shotMob(p as Arrow, t as Mob, dmg) : t.kind === 'player' ? dmg > 0 && (this.shotBy(p as Arrow), true) && this.stung(p as Arrow, this.strike((p as Arrow).trident ? 'trident' : 'arrow', dmg, p, { dir: [p.vx, p.vz], by: this.kindOf((p as Arrow).own), bane: this.bane((p as Thrown).what === 'wither_skull' ? 'wither' : (p as Arrow).from), fire: p.fire > 0 || (p as Thrown).what === 'small_fireball' ? 100 : undefined, push: p.kind === 'arrow' ? punched(p as Arrow) : undefined })) : t.kind === 'minecart' ? this.carts.shot(t as Cart, dmg, p.kind === 'arrow' && p.fire > 0, p.vx * p.vx + p.vy * p.vy + p.vz * p.vz) : false, // TNT и падающий блок: hurtServer — false
      near: b => [...this.entitiesIn(b).filter(o => o.kind === 'mob' && !o.removed && (o as Mob).hp > 0), ...this.hitsPlayer(b)], friends: (own, t) => { const find = (id: number) => this.sim.find(o => o.id === id && o.kind === 'mob') as Mob | undefined ?? null; return t.kind === 'mob' && !!find(own) && allied(t as Mob, find); },
      hex: (p, t, dmg, fx) => { const dir = [p.x - t.x, p.z - t.z], now = fx && INSTANT.test(fx[0]), harm = now && fx[0] === 'instant_damage';
        if (t.kind === 'mob') { const e = t as Mob, blow = { magic: true, dir: dir as [number, number], player: !!p.mine, by: p.mine ? -1 : p.own }; if (now) this.mobs.jolt(e, fx[0], fx[1], fx[2], blow); else if (fx) this.mobs.afflict(e, ...fx); else this.mobs.hurt(e, dmg, blow); return; }
        if (now) { dmg = Math.trunc(fx[1] * ((harm ? 6 : 4) << fx[2]) + .5); if (!harm) return void this.send({ t: 'effect', id: fx[0], ticks: dmg }); } else if (fx) { if (!this.guard?.dead) this.send({ t: 'effect', id: fx[0], ticks: fx[1], amp: fx[2] }); return; }
        if (p.own !== undefined) this.mobs.struck = { id: p.own, at: this.level.time }; this.strike('magic', dmg, p, { dir: [-dir[0], -dir[1]], by: this.kindOf(p.own) }); },
      takes: (t, id) => t.kind !== 'mob' || this.mobs.takes(t as Mob, id),
      soak: (p, t, close) => { if (t.kind !== 'mob') { if (close) this.send({ t: 'effect', id: 'douse', ticks: 1 }); return; } const e = t as Mob; if (close && /^(blaze|enderman|snow_golem|strider)$/.test(e.type)) this.mobs.hurt(e, 1, { magic: true, dir: [p.x - e.x, p.z - e.z], player: !!p.mine, by: p.mine ? -1 : p.own }); if (close && e.hp > 0) e.fire = 0; if (e.type === 'axolotl') e.air = Math.min(6000, e.air + 1800); },
      douse: (x, y, z) => { const s = w.at(x, y, z); if (!s) return; if (/^minecraft:(soul_)?fire\b/.test(s)) { this.broke(x, y, z, s); this.red.setBlockAndUpdate(x, y, z, null); } else if (/(candle(_cake)?|campfire)\[.*lit=true/.test(s)) this.red.setBlockAndUpdate(x, y, z, s.replace('lit=true', 'lit=false')); else return; this.wake(); },
      burst: (e, own) => { this.fx.push(['sparkle', e.x, e.y, e.z, own ? 1 : 0]); },
      shatter: (e, color, instant) => { this.fx.push(['shatter', Math.floor(e.x), Math.floor(e.y), Math.floor(e.z), color, instant ? 1 : 0]); },
      breath: (e, r, color) => { this.fx.push(['breath', e.x, e.y, e.z, r, color ?? -1]); }, spew: (x, y, z) => { this.fx.push(['spew', x, y, z]); },
      gale: (e, x, y, z, r, push) => { this.tnt.explode(x, y, z, r, e, false, false, push, (e as Thrown).what !== 'wind_charge' && !on('mob_griefing')); this.snd(x, y, z, `entity.${(e as Thrown).what === 'wind_charge' ? 'wind_charge.wind_burst' : 'breeze.wind_burst'}`, 4, (1 + (Math.random() - Math.random()) * .2) * .7); this.wake(); },
      ignite: (x, y, z, own) => { if (on('mob_griefing') || own === undefined) kindle(x, y, z); }, boom: (e, r, fire = true) => { this.mobBlast(() => this.tnt.explode(e.x, e.y, e.z, r, e, false, fire && on('mob_griefing'), 0, !on('mob_griefing'))); this.wake(); },
      chick: (egg, x, y, z, yaw) => this.mobs.chick(egg, x, y, z, yaw),
      dropArrow: (x, y, z, it) => { this.items.spawn(x, y, z, it ?? { id: 'minecraft:arrow', count: 1 }, undefined, 10); }, teleport: (x, y, z) => { if (this.player) this.send({ t: 'teleport', pos: [x, y, z], dmg: 5 }); },
      inside: (e, x, y, z, from, to) => { const s = w.at(x, y, z); if (!s) return true; const plate = /^minecraft:(tripwire\[|[a-z_]+_pressure_plate)/.test(s); if (!plate && !/_button\[/.test(s)) return true;
        if (plate && !this.touches(e, x, y, z, s, from, to)) return false; if (this.rules.redstone) this.red.entityInside(x, y, z); return true; }, /* нить и плита: не задел — клетку не отмечать (как у предметов) */ get: (x, y, z) => w.at(x, y, z), get minY() { return w.min; }, random: env.random || Math.random, list: this.sim, nextId });
    const near = (e: Mob) => { for (let i = 0; i < 20; i++) this.fx.push(['poof', e.x + (Math.random() * 2 - 1) * e.wide!, e.y + Math.random() * e.tall!, e.z + (Math.random() * 2 - 1) * e.wide!]); };
    const peek = Object.assign((x: number, y: number, z: number) => w.at(x, y, z), { w });
    this.mobs = new Mobs({ full: () => moonPhase(this.day.t) === 0 && this.world.endless, feat: (k, f) => this.feat(k, f), on, cram: () => +this.rule('max_entity_cramming'), raids: this.raids, world: w,
      get: peek, get minY() { return w.min; }, random: env.random || Math.random, list: this.sim, nextId, time: () => this.level.time,
      light: (x, y, z) => { const l = this.light.at(x, y, z); return Math.max((l >> 4) - this.dusk(), l & 15); }, // ночью небо светит слабее, до 11 (skyDarken)
      hell: () => this.hell, end: () => this.end, fades: () => !!w.endless || this.fading, lit: day, sky: (x, y, z) => this.light.at(x, y, z) >> 4 >= 15, night: () => this.gloom(), day: () => hour(this.day.t), rain: () => !!this.sky(), rainAt: (x, y, z) => this.rainsAt(x, y, z), biome: (x, y, z) => w.biomeAt(x, y, z).replace('minecraft:', ''),
      blocked: (a, b) => unseen(peek, w.min, a, b),
      player: () => this.guard?.dead ? null : this.hero(), eye: () => f32(this.guard?.eye ?? 1.62), hold: () => this.guard?.hold ?? [], gaze: () => this.guard?.look ?? null, touches: b => this.hitsPlayer(b).length > 0,
      gale: (e, x, y, z, r) => { this.xp.env.gale!(e, x, y, z, r, 1); },
      veil: () => this.guard?.veil ?? 1, swirl: (e, l) => { const [id] = l[Math.floor(Math.random() * l.length)]; if (Math.random() < (e.fx!.has('invisibility') ? 1 / 15 : 1 / 4)) this.fx.push(['swirl', e.id, EFFECT_COLORS[id] ?? 0]); }, // tickEffects на клиенте
      safe: () => !this.guard || this.guard.inv || this.guard.diff === 0, rushes: () => !!this.guard?.run, diff: () => this.guard?.diff ?? 2, gold: () => !!this.guard?.gold, barter: () => this.barter(),
      set: (x, y, z, s) => { this.red.setBlockAndUpdate(x, y, z, s); const i = this.red.of(s ?? undefined); i?.b.arrive?.(this.red, x, y, z, i, K(x, y, z)); this.wake(); }, destroy: (x, y, z) => { this.level.destroyBlock(x, y, z, true); this.wake(); }, reap: (x, y, z) => { this.reaping = true; try { this.level.destroyBlock(x, y, z, true); } finally { this.reaping = false; } this.wake(); },
      meal: (x, y, z, r) => { const ok = this.meal(x, y, z, r); this.wake(); return ok; }, trample: (x, y, z) => { if (on('mob_griefing')) this.trample(x, y, z); }, compost: ([x, y, z], id) => { if (id) compost(this.hop, { x, y, z }, { id: 'minecraft:' + id, count: 1 }); else this.unload(x, y, z); this.wake(); return +B.parse(this.world.at(x, y, z)!).props.level; }, filled: ([x, y, z], ok) => this.filled(x, y, z, ok),
      place: (e, x, y, z, s) => this.mobPlaces(e, x, y, z, s),
      eat: (x, y, z, below) => { const s = w.at(x, y, z); if (s) this.broke(x, y, z, s); if (below) this.level.setBlock(x, y, z, w.id('minecraft:dirt'), 2); else this.level.destroyBlock(x, y, z, false); this.wake(); },
      tend: (x, y, z, s) => { this.red.setBlockAndUpdate(x, y, z, s); this.fx.push(['bloom', x, y, z]); this.wake(); },
      heart: h => this.hop.heart(h[0], h[1], h[2]),
      chests: (a, b) => this.chestsIn(a, b), chest: at => this.chestAt(at), lidStuck: at => this.lidStuck(at),
      hive: (x, y, z) => { const h = this.hop.hive(x, y, z); return h && { full: h.full, fire: h.fire, enter: e => { const m = memOf(e); // Occupant.of
        h.enter({ ...(e.age ? { Age: e.age } : {}), ...(e.extra ? { ForcedAge: e.extra } : {}), ...(e.love > 0 ? { InLove: e.love } : {}), Health: e.hp, HasNectar: m.nectar ? 1 : 0, ...(m.flower ? { flower_pos: [...m.flower] } : {}) }, m.flower); this.mobs.remove(e); this.wake(); } }; },
      crush: (x, y, z) => { if (on('mob_griefing')) this.crushEgg(x, y, z); }, eggs: () => w.pal.some((s, i) => i > 0 && w.cnt[i] > 0 && EGGS.test(s!)),
      crack: (e, at, n) => { this.fx.push(['crack', at[0], at[1], at[2], e.id, n]); },
      muster: (t, x, y, z) => { if (!this.rule('spawn_mobs') || !this.rule('spawn_monsters')) return false; const w = this.wildEnv(), at = [x, y, z], d = w.far(x, y, z); return rests(t, w, x, y, z) && may(t, w, x, y, z, w.dice, true) && !(d !== null && d < 49 && !this.guard?.dead) && w.room(t, at) && w.fits(t, at); },
      noiseAt: (x, y, z, ev) => this.snd(x, y, z, ev), pace: () => this.pace, rich: () => !this.guard || !!this.guard.inv,
      nibble: (x, y, z, s) => { this.broke(x, y, z, w.at(x, y, z)!); this.level.setBlock(x, y, z, w.id(s), 2); this.wake(); }, dig: (x, y, z, s) => { if (this.fx.length < 64) this.fx.push(['broke', x, y, z, s]); }, ink: (e, d, glow) => { this.fx.push(['ink', e.x + d[0], e.y + d[1] + .5, e.z + d[2], d[0], d[1], d[2], glow ? 1 : 0, e.age < 0 ? .1 : .3]); },
      explode: (e, r, y = e.y) => { if (e.type === 'end_crystal') this.tnt.explode(e.x, y, e.z, r, e); else this.mobBlast(() => this.tnt.explode(e.x, y, e.z, r, e, false, false, 0, !on('mob_griefing'))); }, powered: (x, y, z) => this.red.hasNeighborSignal(x, y, z) || DIRS.some(d => this.red.signal(x, y, z, d) > 0),
      inside: (x, y, z, s, e, from, to) => { if (!/^minecraft:(tripwire\[|[a-z_]+_pressure_plate)/.test(s)) return true; if (!this.touches(e, x, y, z, s, from, to)) return false; if (this.rules.redstone) this.red.entityInside(x, y, z); return true; },
      around: (b, e) => [...this.entitiesIn(b).filter(o => o !== e && o.kind === 'mob' && !MOBS[(o as Mob).type].thing), ...(this.guard?.inv || this.guard?.dead ? [] : this.hitsPlayer(b))], wreck: () => !!this.rules.dragon, boomlet: (x, y, z) => { this.fx.push(['burst', x, y, z]); }, breathe: (e, at, d) => { this.xp.spit(e, at, d, 'dragon_fireball'); },
      cloud: (e, at, r, ticks, amp, grow) => this.xp.cloud(e.id, at, r, ticks, amp, grow), clear: o => { if (!o.removed) this.xp.remove(o); }, bout: e => this.ends.of(e), gemGone: (d, gem, mine) => { if (!this.mobs.ghost) shattered(this.mobs, d, gem, mine); }, // в игре без боя дракон о кристалле не узнаёт
      spit: (e, at, d, what) => { this.xp.spit(e, at, d, what); }, hurl: (e, t, what = 'trident') => { this.xp.mobShot(e, eyeH(e), t, this.guard?.diff ?? 2, what); },
      zap: (e, t, dmg, thorns, push, still) => { if (t.kind === 'mob') { if (dmg) this.mobs.hurt(t as Mob, dmg, { dir: [e.x - t.x, e.z - t.z], by: e.id, shot: true }); if (push) { t.vx += push[0]; t.vy += push[1]; t.vz += push[2]; } } else { this.mobs.struck = { id: e.id, at: this.level.time }; this.strike(thorns ? 'mob' : 'magic', dmg, e, { dir: still ? undefined : [t.x - e.x, t.z - e.z], push, by: e.type }); } }, roof: (x, z) => w.top(x, z) + 1,
      lob: (e, t, what) => { if (what) { const s = this.xp.spew(e, eyeH(e), t); for (let i = 0; i < 7; i++) this.fx.push(['poof', s.x + s.vx * i * .1, s.y, s.z + s.vz * i * .1]); return; } this.xp.mobThrow('snowball', e, eyeH(e), t, t.y + (t.kind === 'mob' ? eyeH(t as Mob) : this.guard?.eye ?? 1.62)); }, strike: (e, t) => this.mobStrike(e, t), ram: (e, t, dmg, power, dir, angers) => this.ram(e, t, dmg, power, dir, angers), shoot: (e, t) => { this.xp.mobShot(e, f32(1.74), t, this.guard?.diff ?? 2); this.snd(e.x, e.y, e.z, 'entity.skeleton.shoot', 1, 1 / (this.mobs.brain(e).rnd.float() * .4 + .8)); },
      stepOn: (e, at) => this.stepOn(e, at), vibes: this.vibes, noise: (ev, at, who, state) => this.noise(ev, at, who, state), ripple: (at, e, ticks) => { this.fx.push(['ripple', at[0], at[1], at[2], e.id, ticks]); },
      sonic: (e, t, at, d, steps) => { // SonicBoom: 10 урона мимо брони и щита, отбрасывает — если ранило
        for (let i = 1; i < steps; i++) this.fx.push(['sonic', at[0] + d[0] * i, at[1] + d[1] * i, at[2] + d[2] * i]); const push = (k: number) => [d[0] * 2.5 * k, d[1] * .5 * k, d[2] * 2.5 * k];
        if (t.kind === 'mob') { if (this.mobs.hurt(t as Mob, 10, { magic: true, dir: [e.x - t.x, e.z - t.z], by: e.id })) { const v = push(1 - (MOBS[(t as Mob).type].heavy ?? 0)); t.vx += v[0]; t.vy += v[1]; t.vz += v[2]; } return; }
        this.mobs.struck = { id: e.id, at: this.level.time }; const g = this.guard; if (g && !g.inv) this.strike('magic', 10, e, { dir: [t.x - e.x, t.z - e.z], by: e.type, ...(10 > (g.hot ?? 0) ? { push: push(1) } : {}) }); },
      bullet: (e, t, axis) => { this.xp.bullet(e, t, axis); }, blink: (a, b) => { this.fx.push(['blink', ...a, ...b]); },
      gust: (e, at, d) => { this.xp.puff(e, at, d, this.guard?.diff ?? 2); }, clip: (a, b) => this.xp.clip(a, b),
      fangs: (e, x, y, z, a, warm) => { this.xp.fangs(e, x, y, z, a, warm); }, potion: (e, t, id) => { this.xp.lob(e, eyeH(e), t, t.kind === 'mob' ? eyeH(t as Mob) : f32(this.guard?.eye ?? 1.62), id); }, spell: e => { this.fx.push(['witch', e.id]); },
      hang: f => { const id = 1 + Math.max(0, ...this.ents.keys()); this.setData('e:' + id, JSON.stringify({ id, type: 'item_frame', ...f })); }, chime: c => { this.bells.ring(c); }, rocket: (e, comps) => { this.xp.launch([e.x, e.y + eyeH(e), e.z], comps); }, heroic: () => this.guard?.hero ?? 0,
      vitals: t => t.kind === 'mob' ? { hp: (t as Mob).hp, fx: id => !!(t as Mob).fx?.has(id) } : { hp: this.guard?.hp ?? 20, fx: id => !!this.guard?.fx?.includes(id) },
      perch: e => this.perch(e),
      loose: (e, w0, h, any) => { const a = box(e); return this.items.inBox([a[0] - w0, a[1] - h, a[2] - w0, a[3] + w0, a[4] + h, a[5] + w0]).filter(i => any || i.pickupDelay === 0); },
      grab: (e, i, all) => { const it = (i as ItemEnt).item; const some = all === 'one' ? 1 : typeof all === 'number' ? all : 0; if (some && it.count > some) { it.count -= some; this.items.changed.add(i as ItemEnt); this.snd(e.x, e.y, e.z, 'entity.item.pickup', .2, 1.4 + Math.random() * 1.2); return it.id.replace('minecraft:', ''); } if (it.count > 1 && !all) this.items.spawn(e.x, e.y, e.z, { ...it, count: it.count - 1 }); this.items.remove(i as ItemEnt); this.snd(e.x, e.y, e.z, 'entity.item.pickup', .2, 1.4 + Math.random() * 1.2); return it.id.replace('minecraft:', ''); },
      spills: () => !!this.rules.drops, toss: (id, at, wait = 0, v) => { this.items.spawn(at[0], at[1], at[2], typeof id !== 'string' ? id : { id: 'minecraft:' + id.split('#')[0], count: 1, ...(id.includes('#') ? { components: { 'minecraft:instrument': 'minecraft:' + id.split('#')[1] } } : {}) }, v, wait); }, swims: () => { const h = this.hero(); return !!h && this.guard!.eye < .5 && /^minecraft:(water|bubble_column|kelp|seagrass|tall_seagrass)\b|waterlogged=true/.test(w.at(Math.floor(h.x), Math.floor(h.y + .3), Math.floor(h.z)) ?? ''); }, bless: (id, ticks, amp) => this.send({ t: 'effect', id, ticks, amp }),
      pop: (x, y, z, it) => { if (this.rules.drops) this.pop(x, y, z, it); }, // Block.popResource: правило blockDrops
      harsh: () => harsh(this.guard?.diff ?? 2, w.endless ? this.day.t : 0, 0, MOON[moonPhase(this.day.t)]), // ponytail: сколько игрок пробыл в чанке, не считаем
      drop: (e, dy, id, count) => this.items.spawn(e.x, e.y + dy, e.z, { id: 'minecraft:' + id.split('#')[0], count, ...(id.includes('#') ? { components: { 'minecraft:potion_contents': { potion: 'minecraft:' + id.split('#')[1] } } } : {}) }, undefined, 10),
      gear: (e, g) => this.send({ t: 'gear', id: e.id, ...(g ? { gear: g } : {}) }),
      shop: (e, n) => this.send({ t: 'shop', id: e.id, ...(n === null ? {} : { shop: { n, deals: e.vil!.deals!, job: e.vil!.job, rank: e.vil!.rank, xp: e.vil!.xp } }) }),
      xp: (e, n, one) => one ? this.xp.one(e.x, e.y, e.z, n) : this.xp.award(e.x, e.y, e.z, n),
      sound: (e, ev, vol, pitch) => { this.snd(e.x, e.y, e.z, ev, vol, pitch); const n = HEARD[ev.slice(7)]; if (n) this.noise(n, [e.x, e.y, e.z], e); }, hearts: (e, n, glint) => { this.fx.push(['hearts', e.id, n, glint === 'angry' ? 3 : glint ? 1 : 0]); }, smoke: e => { this.fx.push(['hearts', e.id, 7, 2]); }, poof: near, puff: (x, y, z) => { this.fx.push(['poof', x, y, z]); },
      splash: (e, v) => { this.fx.push(['splash', e.x, e.y, e.z, ...v]); }, trail: (e, from) => { this.fx.push(['warp', ...from, e.x, e.y, e.z]); this.snd(e.x, e.y, e.z, 'entity.enderman.teleport', 1, 1); this.noise('teleport', from, e); },
      unride: at => { const h = this.player; if (!h) return; this.player = [at[0] - .3, at[1], at[2] - .3, at[0] + .3, at[1] + 1.8, at[2] + .3]; this.send({ t: 'teleport', pos: at }); }, riderFell: dmg => { if (dmg > 0) this.send({ t: 'rideFell', dmg }); },
      step: (e, s) => { const m = MOBS[e.type], own = !m.plainSteps, t = SOUND_TYPES[SOUND_OF[s.replace(/^minecraft:|\[.*/g, '')] ?? 0]; this.snd(e.x, e.y, e.z, own ? `entity.${m.voice ?? e.type}.step` : t[3], own ? .15 : t[0] * .15, own ? 1 : t[1]); },
    });
    this.carts = new Minecarts({ on, shake: e => { this.fx.push(['shake', e.id, e.damage]); }, primed: (x, y, z) => this.snd(x, y, z, 'entity.tnt.primed'), get: (x, y, z) => w.at(x, y, z), get minY() { return w.min; }, random: env.random || Math.random, list: this.sim, nextId,
      conductor: (x, y, z) => this.red.conductorAt(x, y, z), drop: (x, y, z, it) => { this.items.spawn(x, y, z, it, undefined, 10); }, suck: e => { if (this.hop.cartSuck(e.id, e.x, e.y, e.z)) this.wake(); }, inside: (x, y, z) => { if (this.rules.redstone) this.red.entityInside(x, y, z); },
      explode: (e, x, y, z, r, primed) => { this.tnt.explode(x, y, z, r, e, primed); this.wake(); },
      unride: e => { const p = this.player; if (p) this.send({ t: 'teleport', pos: [(p[0] + p[3]) / 2, Math.max(p[1], e.y), (p[2] + p[5]) / 2] }); }, eject: e => { e.rider = undefined; this.send({ t: 'teleport', pos: this.carts.dismountAt(e) }); }, mobs: () => this.mobs }); // вагонетки нет — слезает на месте (не ниже её)
    this.red.carts = b => { const cs = this.entitiesIn(b).filter(e => e.kind === 'minecart') as Cart[], c = cs.find(e => CART_SLOTS[e.type]); // getEntitiesOfClass(AbstractMinecart)
      return { count: cs.length, fill: c ? containerSignal([{ size: CART_SLOTS[c.type], items: c.cont?.Items ?? [] }]) : null }; };
    this.red.onPrime = (x, y, z) => { if (!on('tnt_explodes')) return; this.tnt.prime(x, y, z); this.red.setBlockAndUpdate(x, y, z, null); this.wake(); }; // TntBlock.prime + removeBlock
    this.falling = new FallingBlocks({ get: (x, y, z) => w.at(x, y, z), set: (x, y, z, s) => this.red.setBlockAndUpdate(x, y, z, s), get minY() { return w.min; }, list: this.sim, nextId, random: env.random || Math.random,
      crush: (e, dmg) => { const b = box(e); for (const t of this.sim) if (t.kind === 'mob' && (t as Mob).hp > 0 && !t.removed && (o => b[0] < o[3] && b[3] > o[0] && b[1] < o[4] && b[4] > o[1] && b[2] < o[5] && b[5] > o[2])(box(t))) this.mobs.hurt(t as Mob, dmg, { dir: [e.x - t.x, e.z - t.z], fall: true }); // упало на голову: сосулька, наковальня
        for (const h of this.hitsPlayer(b)) this.strike(e.state.includes('anvil') ? 'fallingAnvil' : 'fallingStalactite', dmg, e, { dir: [e.x - h.x, e.z - h.z] }); },
      drop: (x, y, z, it) => { if (on('entity_drops')) this.items.drop(x, y, z, it); }, sound: (x, y, z, ev, vol) => this.snd(x + .5, y + .5, z + .5, ev, vol, Math.random() * .1 + .9) });
    // добыча из сломанных блоков (таблицы добычи, правило игры doTileDrops): поршень, вода, потеря опоры, Level.destroyBlock
    this.red.onVanish = (x, y, z, s) => this.broke(x, y, z, s); this.red.peaceful = () => this.guard?.diff === 0; this.red.onGolem = (type, x, y, z, rust) => { this.feat('summoned_entity', { entity: { type, away: [x, y, z] } }, [x + .5, y, z + .5]); if (type === 'wither') { summoned(this.mobs.born(type, x + .5, y + .55, z + .5), rust ?? 0); this.wake(); return; } const e = this.mobs.born(type, x + .5, y + .05, z + .5); if (type === 'iron_golem') e.made = true; if (rust) e.rust = rust; if (type === 'copper_golem') this.snd(e.x, e.y, e.z, 'entity.copper_golem.spawn'); this.wake(); };
    this.red.onBreak = (x, y, z, s) => { if (!/^minecraft:(soul_)?fire\b/.test(s)) this.broke(x, y, z, s); this.dropLoot(x, y, z, s); };
    this.fluids.onFizz = (x, y, z) => this.fx.push(['fizz', x, y, z]); this.fluids.onDry = (x, y, z) => this.snd(x + .5, y + .5, z + .5, 'block.wet_sponge.dries', 1, (1 + (env.random || Math.random)() * .2) * .7); this.red.onBurnout = (x, y, z) => this.fx.push(['burnout', x, y, z]); this.tnt.onBoom = (...a) => this.fx.push(['boom', ...a]); this.tnt.onGale = (...a) => this.fx.push(['gust', ...a]);
    this.fluids.onWash = (x, y, z, s) => this.dropLoot(x, y, z, s);
    this.level.onDrop = (x, y, z, s) => { this.broke(x, y, z, s); this.dropLoot(x, y, z, s); };
    this.red.onNote = (x, y, z) => this.ring(x, y, z);
    this.red.arid = this.grow.arid = this.arid;
    this.grow.hatch = () => hatches(this.mobs.clock ?? hour(this.day.t));
    this.grow.ajar = (x, y, z) => (this.red.open.get(K(x, y, z)) ?? 0) > 0; { const night = () => creaks(this.day.t), heard = (x: number, y: number, z: number, what: string, long: boolean) => this.snd(x + .5, y + .5, z + .5, `block.eyeblossom.${what}${long ? '_long' : ''}`);
      this.grow.night = this.red.night = night; this.grow.later = (x, y, z, d) => this.red.schedule(K(x, y, z), d); this.grow.bloomed = (x, y, z, what) => heard(x, y, z, what, true); this.red.onBloom = heard; this.red.bloomDice = (x, y, z) => this.lootRnd(x, y, z, 'bloom');
      this.red.sun = (x, y, z) => this.hell ? null : [Math.max(0, (this.light.at(x, y, z) >> 4) - this.dusk()), sunAngle(this.day.t)]; this.red.recount = (x, y, z) => this.reopen(x, y, z); } this.grow.onSound = (x, y, z, ev) => this.snd(x + .5, y + .5, z + .5, 'block.chorus_flower.' + ev);
    this.red.dries = (x, y, z) => this.lootRnd(x, y, z, 'coral').int(40); this.red.sprouts = (x, y, z) => this.lootRnd(x, y, z, 'sprout').int(25);
    this.grow.onDrip = (x, y, z, delay) => { this.red.scheduleAt(x, y, z, delay); this.wake(); };
    this.red.onSettled = (x, y, z) => { const k = K(x, y, z), d = this.bes.get(k) as Find | undefined; if (!d) return; const { hit_direction: _, ...rest } = d; this.setBe(k, Object.keys(rest).length ? rest : null); };
    this.red.onDrip = (x, y, z, f) => this.snd(x + .5, y + .5, z + .5, `block.pointed_dripstone.drip_${f}_into_cauldron`, 2, Math.random() * .1 + .9);
    this.grow.onDecay = (x, y, z, s) => this.dropLoot(x, y, z, s);
    this.grow.onPortal = (x, y, z) => { const R = this.env.random || Math.random, p = this.hero(), d = this.guard?.diff ?? 2; // NetherPortalBlock.randomTick
      if (this.dim !== 'overworld' || !w.endless || !this.rule('spawn_monsters') || !(Math.floor(R() * 2000) < d) || !p || (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 > 128 * 128) return; while (w.at(x, y, z)?.startsWith('minecraft:nether_portal')) y--;
      if (!soil('zombified_piglin', w.at(x, y, z))) return; this.mobs.hatch('zombified_piglin', [x + .5, y + 1, z + .5], R() * 360, true); this.wake(); };
    this.grow.onHatch = (x, y, z, n, s) => { // TurtleEggBlock.randomTick: лопнули — черепашата, дом — здесь
      this.snd(x + .5, y + .5, z + .5, 'entity.turtle.egg_hatch', .7, .9 + Math.random() * .2); this.broke(x, y, z, s);
      for (let i = 0; i < n; i++) { const e = this.mobs.born('turtle', x + .3 + i * .2, y, z + .3); this.mobs.setAge(e, -24000); e.mem = { home: [x, y, z] }; } this.wake();
    };
    this.red.onSpawn = (x, y, z) => { // FrogspawnBlock.hatchFrogspawn: 2–5 головастиков; SnifferEggBlock.tick — детёныш нюхача
      if (/^minecraft:sniffer_egg\b/.test(w.at(x, y, z) ?? '')) { this.level.destroyBlock(x, y, z, false); const e = this.mobs.spawn('sniffer', x + .5, y + .5, z + .5, Math.random() * 360); if (e) { this.mobs.setAge(e, MOBS.sniffer.youth!); this.mobs.env.sound(e, 'block.sniffer_egg.hatch', f32(.7), .9 + Math.random() * .2); } this.wake(); return; }
      const dry = /^minecraft:dried_ghast\[.*facing=(\w+)/.exec(w.at(x, y, z) ?? ''); if (dry) { this.red.setBlockAndUpdate(x, y, z, 'minecraft:water[level=0]'); const e = this.mobs.spawn('happy_ghast', x + .5, y, z + .5, { south: 0, west: 90, north: 180, east: -90 }[dry[1]] ?? 0); if (e) { this.mobs.setAge(e, -24000); this.mobs.env.sound(e, 'entity.ghastling.spawn', 1, 1); } this.wake(); return; } // spawnGhastling; вода из блока остаётся
      this.level.destroyBlock(x, y, z, false); const R = Math.random, off = () => Math.max(f32(.2), Math.min(.7999999970197678, R())), n = 2 + Math.floor(R() * 4);
      for (let i = 0; i < n; i++) { const e = this.mobs.spawn('tadpole', x + off(), y - .5, z + off(), 1 + Math.floor(R() * 360)); if (e && !i) this.mobs.env.sound(e, 'block.frogspawn.hatch', 1, 1); } this.wake();
    };
    this.red.onTrod = (x, y, z) => this.trample(x, y, z);
    this.red.onFall = (x, y, z, s, hurts) => { if (!this.rules.gravity) return; if (hurts === undefined) this.falling.blockTick(x, y, z, s); else { this.falling.spawn(x, y, z, s, hurts); this.wake(); } }; // тик сыпучего блока: под ним свободно — сущность
    this.level.onEntities = () => { if (!this.sim.length && !this.player && !this.bolts.length) return; this.strays(); this.tickEnts(); if (this.bolts.length) this.bolts = this.bolts.filter(b => tickBolt(b, this.boltEnv)); this.playerInside(); if (this.player) this.stepPlayer(); this.treadEggs(); this.playerPickup(); this.afterSim(this.red.take()); }; // сущности — после тиков блоков, до блок-сущностей
    // поршень толкает сущности: его шаг — в фазе блок-сущностей (после сущностей и воронок), форма для столкновений — по прогрессу
    const pushes: Mover[] = [], nps: number[] = [];
    this.red.onPush = (k, moved, dir, extending, source, p, np) => { const [x, y, z] = P3(k); if (!p) this.fx.push(['slide', x, y, z, dir, extending ? 1 : 0, source ? 1 : 0, moved]); if (!this.sim.length) return; pushes.push({ x, y, z, moved, dir, extending, source, p }); nps.push(np); };
    this.red.onConnect = (k, s) => { const [x, y, z] = P3(k), g = (q: string) => this.red.viewAt(q) ?? w.get(q), nb: Record<string, string | undefined> = {};
      for (const [n, d] of Object.entries(SIDES)) nb[n] = g(K(x + d[0], y, z + d[1])); nb.up = g(K(x, y + 1, z)); return B.connect(s, nb); };
    this.red.onShapeSupport = (k, s) => { if (!needsSupport(s)) return false; const [x, y, z] = P3(k), get = (q: string) => this.red.viewAt(q) ?? w.get(q);
      const ns = settleSupport(s, (dx, dy, dz) => get(K(x + dx, y + dy, z + dz)), y - w.min, w.maxY() + 1 - w.min); if (ns === s) return false;
      if (!ns) { this.broke(x, y, z, s); this.dropLoot(x, y, z, s, get); } this.put(k, ns); return !ns; };
    MOVING.any = () => this.red.anyMoving; MOVING.at = (x, y, z) => { if (!this.red.anyMoving) return null; const m = this.red.movingAt(K(x, y, z)); return m ? moverBoxes({ x, y, z, ...m }, MOVING.noclip as Dir | null) : null; };
    this.level.onBlockEntities = () => { this.bells.tick();
      if (this.hop.busy || this.sim.some(e => e.kind === 'item' || e.kind === 'minecart' && CART_SLOTS[(e as Cart).type]) || this.mobs.fleet.size) { this.hop.tick(); this.red.take(); } // предмет или вагонетка-контейнер — воронкам есть что проверить
      const get = (x: number, y: number, z: number) => w.at(x, y, z);
      const flat = pushes.length ? this.sim.filter(e => (e as Mob).type === 'cushion').map(e => [e as Mob, e.x, e.y, e.z] as const) : [];
      for (let i = 0; i < pushes.length; i++) pushEntities(pushes[i], nps[i], entityOrder(this.sim), get, 0, this.level.time);
      for (const [e, x, y, z] of flat) if (e.x !== x || e.y !== y || e.z !== z) shoved(this.mobs, e, x, y, z); pushes.length = nps.length = 0;
    }; // воронки — после сущностей (ServerLevel.tickBlockEntities); есть предметы на земле — воронки берут их и без дела
    this.fluids.rain = this.grow.rain = (x, y, z) => this.rainsAt(x, y, z);
    this.weather = new Weather({ get: (x, y, z) => w.at(x, y, z), put: (x, y, z, s) => this.put(K(x, y, z), s), rnd: env.random || Math.random, biomeAt: (x, y, z) => this.world.biomeAt(x, y, z),
      areas: () => this.areas(), top: (x, z) => this.world.endless ? this.topOf(x, z) : this.world.top(x, z), blocksMotion: s => (env.boxes(s)?.length ?? 1) > 0, maxY: () => this.world.maxY(), lit: (x, y, z) => day(x, y, z, false) });
    const lay = (x: number, y: number, z: number, s: string) => { this.red.setBlockAndUpdate(x, y, z, s || null); if (!s) bare(x, y, z); }, bare = (x: number, y: number, z: number) => { // убрали опору — факел рядом падает сразу (updateShape)
      for (const [a, b, c] of [[-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0]]) { const X = x + a, Y = y + b, Z = z + c, t = w.at(X, Y, Z); if (t && needsSupport(t) && !settleSupport(t, (d, e, f) => w.at(X + d, Y + e, Z + f), Y - w.min, 0)) this.level.destroyBlock(X, Y, Z, true); } };
    this.ends = new Ends(w, { get: (x, y, z) => w.at(x, y, z), set: lay, swap: this.swap = (x, y, z, s) => { const was = w.at(x, y, z); if (nmOf(was) === nmOf(s)) return; if (was) { this.level.destroyBlock(x, y, z, true); bare(x, y, z); } if (s) lay(x, y, z, s); },
      ready: () => { if (!w.endless) return true; for (let x = -2; x < 2; x++) for (let z = -2; z < 2; z++) if (!this.awake.has(ck(x, z))) return false; return true; },
      recall: () => { const l = this.waiting.filter(chief); if (l.length) { this.waiting = this.waiting.filter(e => !chief(e)); this.restoreEnts(l); } },
      top: (x, z) => { let y = w.endless ? this.topOf(x, z) : w.top(x, z); for (; y >= w.min; y--) { const s = w.at(x, y, z); if (s && (/^minecraft:(water|lava)\b/.test(s) || (env.boxes(s)?.length ?? 1) > 0)) break; } return y + 1; },
      mobs: () => this.sim.filter(e => e.kind === 'mob') as Mob[], spawn: (t, x, y, z, yaw = 0) => { const rec = this.mobs.replay?.[0]?.[8], e = this.mobs.born(t, x, y, z); e.rot = rec ? Math.fround(+String(rec).split(':')[1]) : yaw; this.wake(); return e; }, risen: () => this.feat('summoned_entity', { entity: { type: 'ender_dragon' } }), fly: e => setPhase(this.mobs.brain(e), PHASE.hold), remove: e => { if (!e.removed) this.mobs.remove(e); }, changed: e => { this.mobs.changed.add(e); },
      explode: (e, x, y, z, r, blocks) => { this.tnt.explode(x, y, z, r, e, false, false, 0, !blocks); this.wake(); }, roar: (x, y, z) => this.snd(x, y, z, 'entity.ender_dragon.growl', 64, .8 + Math.random() * .3), gateway: (x, y, z) => { this.fx.push(['rift', x, y, z, 1]); this.snd(x + .5, y + .5, z + .5, 'block.end_gateway.spawn', 10, (1 + (Math.random() - Math.random()) * .2) * .7); this.fx.push(['burst', x + .5, y + .5, z + .5]); },
      random: () => (env.random || Math.random)(), wreck: () => this.end || !!this.rules.dragon, shattered: (d, gem, mine) => shattered(this.mobs, d, gem, mine) },
      { cells: c => this.send({ t: 'cells', cells: c }), zone: (k, v) => { this.world.setBiome(k.slice(2), v); this.dataOut.set(k, v); }, told: (p, done) => this.send({ t: 'island', p, done }), step: ch => { this.setData(ch[ch.length - 1][0], ch[ch.length - 1][2]); this.hist.push(ch); if (this.hist.length > 300) this.hist.shift(); this.fut = []; this.flush(); } });
    const ents = this.level.onEntities; this.level.onEntities = () => { for (const f of this.ends.fights.values()) f.tick(this.guard?.dead ? null : this.hero(), this.mobs.ghost); if (this.end) this.rifts.tick(); ents?.(); }; // бой с драконом — перед сущностями (ServerLevel.tick)
    this.fluids.inEnd = (x, y, z) => this.end || [...this.ends.fights.values()].some(f => f.holds({ x, y, z } as Mob));
    this.gauge(); const far = (x: number, z: number) => this.afar(x, z); this.grow.far = this.hop.far = this.level.blockTicks.far = this.level.fluidTicks.far = far;
  }

  // ─── ДЕЙСТВИЯ ──────────────────────────────────────────────────────────
  /** часы стояли (нечего делать) — время мира всё равно шло, как в игре: засчитываем простой без тиков (окно выгорания факела).
   *  ДО действия: иначе задержка, поставленная этим действием (повторитель — 4 тика), «съедается» простоем и срабатывает сразу */
  private catchUp() {
    if (!this.idleSince) return;
    const n = Math.floor((Date.now() - this.idleSince) / TICK); if (n > 0) { this.level.time += n; this.red.skip(n); if (this.day.run) this.day.t += n; if (this.rules.turns) for (let i = Math.min(n, 1e6); i > 0; i--) turn(this.skies, this.dice); } this.idleSince = 0;
  }
  handle(a: Action) {
    this.catchUp(); this.actor = a.t === 'edit' || a.t === 'ignite' || a.t === 'bucket' ? this.hero() : null; if (a.t === 'edit' && this.actor && this.vibes.any && !a.quiet && a.cells.length <= 4) this.built(a.cells);
    try { this.act(a); } finally { this.actor = null; }
  }
  private act(a: Action) {
    switch (a.t) {
      case 'load': this.load(a); break;
      case 'land': { const [x, y, z] = a.at, p = this.player; // FarmlandBlock.fallOn: с высоты больше полблока — чем выше, тем вернее; ползком — нет
        if (p && !this.guard?.dead && (p[4] - p[1]) * .36 > .512 && nmOf(this.world.at(x, y, z)) === 'farmland' && (this.env.random || Math.random)() < a.fall - .5) { this.trample(x, y, z); this.afterSim(this.red.take()); } break; }
      case 'player': if (a.guard?.dead && !this.guard?.dead) this.mourn(); this.player = a.box; this.guard = a.guard ?? null; this.ghost = !!a.ghost; if (this.guard?.omen) this.omens(); else this.told = false; if (this.nap.bed && !this.hero()) this.nap.wake(); if (this.birds.length && (!a.box || a.ghost || this.guard?.shed)) this.unperch(!a.box); this.picks = !!a.pick; if (a.box) { this.wake(); this.freeze(); this.drizzle(); this.whirl(); } if (!a.box || this.guard?.dead) for (const e of this.sim) if (e.kind === 'mob' || !a.box && e.kind === 'minecart') (e as Cart).rider = undefined; break;
      case 'ride': { const c = this.cartOf('cart:' + a.id); if (c && this.carts.mount(c, 0, 0, a.yaw)) this.wake(); const m = this.sim.find(e => e.id === a.id && e.kind === 'mob') as Mob | undefined; if (m && this.mobs.use(m, '') === 'ride') { m.rider = { fwd: 0, side: 0, yaw: m.rot, pitch: 0 }; this.wake(); } break; }
      case 'rideInput': for (const e of this.sim) { const c = e as Cart; if (c.kind === 'minecart' && c.rider) c.rider = { fwd: a.fwd, side: a.side, yaw: a.yaw }; else if (e.kind === 'mob' && (e as Mob).rider && a.jump !== undefined && STICKS[(e as Mob).type]) spur(this.mobs.brain(e as Mob)); else if (e.kind === 'mob' && (e as Mob).rider) (e as Mob).rider = { fwd: a.fwd, side: a.side, yaw: a.yaw, pitch: a.pitch ?? 0, jump: a.jump ?? (e as Mob).rider!.jump, run: a.run }; } break;
      case 'dismount': for (const e of this.sim) { const c = e as Cart; if (c.kind === 'minecart' && c.rider && !c.removed) { c.rider = undefined; this.send({ t: 'teleport', pos: this.carts.dismountAt(c) }); this.wake(); } else if (e.kind === 'mob' && (e as Mob).rider) { this.mobs.unride(e as Mob); this.wake(); } } break;
      case 'ignite': { const s = this.world.get(a.k), [x, y, z] = a.k.split(',').map(Number); if (!s) break;
        const n = B.parse(s).name.replace(/^minecraft:/, ''), p = B.parse(s).props;
        if (a.tnt && n === 'tnt') { this.prime(a.k); this.wake(); break; } // TntBlock.useItemOn: поджечь, блок убрать
        if (/^(soul_)?campfire$/.test(n) && p.lit === 'false' && p.waterlogged !== 'true' || /(^|_)candle$/.test(n) && p.lit === 'false' && p.waterlogged !== 'true' || /candle_cake$/.test(n) && p.lit === 'false') {
          this.red.setBlockAndUpdate(x, y, z, s.replace('lit=false', 'lit=true')); this.wake(); break; } // CampfireBlock / CandleBlock / CandleCakeBlock.canLight — зажечь
        const X = x + a.face[0], Y = y + a.face[1], Z = z + a.face[2]; this.setFire(X, Y, Z); break; } // иначе — огонь на соседнюю клетку, если держится
      case 'bucket': { const s = this.world.get(a.k), [x, y, z] = a.k.split(',').map(Number); if (!s) break;
        if (a.fill) { if (this.hell) this.steam(x, y, z); else if (/waterlogged=false/.test(s)) { this.red.setBlockAndUpdate(x, y, z, s.replace('waterlogged=false', 'waterlogged=true')); if (this.rules.flow) this.fluids.liquidChanged(x, y, z); this.wake(); } break; }
        if (/^minecraft:(water|lava)\[level=0\]$/.test(s) || s === 'minecraft:powder_snow') this.red.setBlockAndUpdate(x, y, z, null); // LiquidBlock / PowderSnowBlock.pickupBlock — флаг 11
        else if (/waterlogged=true/.test(s)) { this.red.setBlockAndUpdate(x, y, z, s.replace('waterlogged=true', 'waterlogged=false')); } // SimpleWaterloggedBlock.pickupBlock
        else break; this.wake(); break; }
      case 'carve': { const [x, y, z] = P3(a.k), f = a.face, R = this.env.random || Math.random; if (this.world.at(x, y, z) !== 'minecraft:pumpkin') break; // PumpkinBlock.useItemOn: семена вылетают с лица, потом тыква вырезана
        this.items.spawn(x + .5 + f[0] * .65, y + .1, z + .5 + f[2] * .65, { id: 'minecraft:pumpkin_seeds', count: 4 }, [.05 * f[0] + R() * .02, .05, .05 * f[2] + R() * .02], 0); this.snd(x + .5, y + .5, z + .5, 'block.pumpkin.carve');
        this.edit([[a.k, `minecraft:carved_pumpkin[facing=${B.dirOf(f)}]`]]); this.noise('shear', [x + .5, y + .5, z + .5], this.hero()); this.wake(); break; }
      case 'chart': if (a.m) this.charts.set(a.id, { m: a.m, step: 0 }); else this.charts.delete(a.id); this.wake(); break;
      case 'chartFlag': { const c = this.charts.get(a.id), f = c && flagAt(a.k, this.world.get(a.k), this.bes.get(a.k)); if (f && this.hell) { const i = Math.imul, t = Math.trunc(this.level.time / 10); f.rot = i(i(t, t), 34187121) + i(t, 121) >> 15 & 15; } if (f && toggle(c.m, f)) this.send({ t: 'chart', id: a.id, at: [], v: [], flags: c.m.flags }); break; }
      case 'chorus': { const h = this.hero(), m = this.mobs.env; if (!h) break; const to = chorus([h.x, h.y, h.z], this.env.random || Math.random, m.minY + DIMS[this.dim].deep - 1, m.minY, (x, y, z) => this.mobs.warpSpot(x, y, z, .3, h.tall!, true)); if (!to) break;
        this.fx.push(['warp', h.x, h.y, h.z, ...to]); this.noise('teleport', [h.x, h.y, h.z], h); this.send({ t: 'teleport', pos: to, fruit: true }); break; }
      case 'crystal': { const [x, y, z] = P3(a.k), c = [x, y + 1, z, x + 1, y + 3, z + 1]; if (!/^minecraft:(obsidian|bedrock)\b/.test(this.world.at(x, y, z) ?? '') || this.world.at(x, y + 1, z) || this.entitiesIn(c).length || this.hitsPlayer(c).length) break; const e = this.mobs.spawn('end_crystal', x + .5, y + 1, z + .5)!; e.mem = { bare: true }; this.ends.of(e)?.call(); this.send({ t: 'mobUsed', what: 'egg', id: e.id }); this.wake(); break; } // EndCrystalItem.useOn
      case 'stand': { const e = stand(this.mobs, a.pos[0], a.pos[1], a.pos[2], a.yaw); if (e) { this.noise('entity_place', a.pos, this.hero()); this.send({ t: 'mobUsed', what: 'egg', id: e.id }); this.wake(); } break; }
      case 'gear': { const e = this.sim.find(e => e.id === a.id && (e as Mob).type === 'armor_stand' && !e.removed) as Mob | undefined, hand = e && dress(this.mobs, e, a.it, a.y); if (hand !== undefined) { this.noise('entity_interact', [e!.x, e!.y, e!.z], this.hero()); this.send({ t: 'mobUsed', what: 'gear', id: a.id, hand }); this.wake(); } break; }
      case 'launch': { const e = launch(this.mobs, a.what, a.pos[0], a.pos[1], a.pos[2], a.yaw); if (e) { this.noise('entity_place', a.pos, this.hero()); this.send({ t: 'mobUsed', what: 'egg', id: e.id }); this.wake(); } break; }
      case 'cushion': { const e = lay(this.mobs, a.pos[0], a.pos[1], a.pos[2], a.yaw, a.color); if (e) { this.noise('entity_place', a.pos, this.hero()); this.send({ t: 'mobUsed', what: 'egg', id: e.id }); this.wake(); } break; }
      case 'egg': { const p = P3(a.k); if (isTrial(this.world.get(a.k))) { const was = this.bes.get(a.k) as Trial | undefined, s = this.world.get(a.k)!; this.hand = true; this.apply([['b:' + a.k, was ? JSON.stringify(was) : null, JSON.stringify(setTrial(was, a.type))]]); this.hand = false; this.red.setBlockAndUpdate(p[0], p[1], p[2], s.replace(/trial_spawner_state=\w+/, 'trial_spawner_state=inactive')); this.wake(); break; } if (isNest(this.world.get(a.k))) { const was = this.bes.get(a.k) as Nest | undefined; this.hand = true; this.apply([['b:' + a.k, was ? JSON.stringify(was) : null, JSON.stringify(setNest(was, a.type))]]); this.hand = false; this.noise('block_change', p.map(v => v + .5), this.hero(), this.world.get(a.k)); this.wake(); break; } const e = this.mobs.egg(a.type, p[0], p[1], p[2], a.d); if (e) { if (a.skin) { if (a.type === 'sulfur_cube') e.grip = { id: a.skin, count: 1 }; else e.skin = a.skin; } if (a.age) { if (a.type === 'tadpole') e.mem = { age: a.age }; else this.mobs.setAge(e, a.age); } if (a.hp) { e.hp = a.hp; e.keep = true; } this.wake(); } break; }
      case 'noise': { const h = this.hero(); if (h && !this.guard!.dead) this.noise(a.ev, a.at ?? [h.x, h.y, h.z], h, a.state); break; }
      case 'pique': pique(this.mobs, a.seen); break;
      case 'mobUse': { const e = this.sim.find(e => e.id === a.id && e.kind === 'mob' && !e.removed) as Mob | undefined, what = e && this.mobs.use(e, a.item, a.it); if (what) { this.feat('player_interacted_with_entity', { item: { id: 'minecraft:' + a.item, count: 1 }, entity: whoOf(e) }); this.noise('entity_interact', [e.x, e.y, e.z], this.hero()); if (what === 'sit' && /^(villager|wandering_trader)$/.test(e.type) && e.age >= 0) this.feat('talked_to_villager', {}); if (what === 'ride') e.rider = { fwd: 0, side: 0, yaw: e.rot, pitch: 0 }; this.send({ t: 'mobUsed', what, id: a.id, ...(what === 'fish' ? { fish: [e.type, e.type === 'sulfur_cube' ? e.grip?.id ?? '' : e.skin ?? '', e.mem?.age ?? e.age, e.hp] } : {}) }); this.wake(); } break; }
      case 'knot': { const p = P3(a.k); if (fence(this.mobs, p)) { this.noise('block_attach', p, this.hero()); this.wake(); } break; }
      case 'stable': { const e = this.sim.find(e => e.id === a.id && e.kind === 'mob' && !e.removed) as Mob | undefined; if (e) MOBS[e.type].stable?.(this.mobs, e, this.mobs.brain(e), a); this.wake(); break; }
      case 'trade': { const e = this.sim.find(e => e.id === a.id && e.kind === 'mob' && !e.removed) as Mob | undefined; if (e) MOBS[e.type].trade?.(this.mobs, e, this.mobs.brain(e), a); this.wake(); break; }
      case 'page': { const d = this.bes.get(a.k) as Record<string, unknown> | undefined, [x, y, z] = P3(a.k); if (turnTo(this.red, a.k, d as never, +a.page || 0, page => this.setBe(a.k, { ...d, Page: page }))) { this.snd(x + .5, y + .5, z + .5, 'item.book.page_turn'); this.noise('block_change', [x + .5, y + .5, z + .5], this.hero()); this.wake(); } break; } // LecternMenu.clickMenuButton
      case 'leap': { const [x, y, z] = P3(a.k), s = this.world.at(x, y, z); if (!s?.startsWith('minecraft:dragon_egg')) break; const to = leap((a, b, c) => this.world.at(a, b, c), x, y, z, n => Math.floor((this.env.random || Math.random)() * n), this.world.min); if (!to) break;
        this.red.setBlockAndUpdate(to[0], to[1], to[2], s); this.level.removeBlock(x, y, z); this.fallTouch([K(...to as [number, number, number])]); this.afterSim(this.red.take()); this.fx.push(['warp', x + .5, y, z + .5, to[0] + .5, to[1], to[2] + .5]); this.wake(); break; }
      case 'ring': if (/^minecraft:bell\b/.test(this.world.at(...P3(a.k) as [number, number, number]) ?? '')) { this.bells.ring(P3(a.k), true); this.wake(); } else this.ring(...P3(a.k) as [number, number, number]); break;
      case 'swat': { const q = this.sim.find(e => e.id === a.id && (e as Thrown).what === 'shulker_bullet' && !e.removed); if (q) { this.xp.burst(q); this.wake(); break; } const e = this.sim.find(e => e.id === a.id && ((e as Thrown).what === 'fireball' || /wind_charge$/.test((e as Thrown).what) && !(e.tickCount < 5 && (e as Thrown).what === 'wind_charge')) && !e.removed) as Thrown | undefined; if (e) { [e.vx, e.vy, e.vz] = a.v; e.mine = e.left = true; e.own = undefined; this.wake(); } break; } // Projectile.deflect, AIM_DEFLECT
      case 'mobHit': { const e = this.sim.find(e => e.id === a.id && e.kind === 'mob' && !e.removed) as Mob | undefined; if (!e) break; if (a.creative) { this.mobs.remove(e); break; }
        const p = a.pos, hp = e.hp, r = f32(f32(a.yaw ?? 0) * f32(Math.PI / 180)), say = (n: string) => { if (p) this.snd(p[0], p[1], p[2], 'entity.player.attack.' + n); }; this.wake(); // Player.attack
        const magic = (a.charge ?? 1) * bite(a.charms, e.type), dull = (t: Mob) => { const n = numb(a.charms, t.type); if (n) this.mobs.afflict(t, 'slowness', n, 3); const f = a.charms?.fire_aspect; if (f && t.hp > 0) this.kindle(t, 80 * f); }, spoil = { breach: .15 * (a.charms?.breach ?? 0), loot: a.charms?.looting, smelt: !!a.charms?.fire_aspect }; /* чары оружия: getEnchantedDamage, doPostAttackEffects */
        if (!this.mobs.hurt(e, a.dmg + magic, { ...spoil, limb: a.limb, smash: (a.smash ?? 0) > 1.5, dir: p && [p[0] - e.x, p[2] - e.z], player: true, from: p && [p[0], p[1], p[2], this.guard?.eye ?? 1.62, a.yaw ?? 0, this.guard?.look?.[1] ?? 0] })) { say('nodamage'); break; }
        const fall = a.smash ?? 0; if (fall > 1.5 && p) this.smash(e, p, fall, a.charms?.wind_burst);
        dull(e); const kb = (a.charms?.knockback ?? 0) / 2 + (a.run ? .5 : 0); if (kb) this.mobs.knock(e, kb, msin(r), -mcos(r)); // causeExtraKnockback: Отдача и разбег
        for (const q of thorns(e.worn ?? [])) { this.strike('thorns', q.dmg, e, { dir: [(p?.[0] ?? e.x) - e.x, (p?.[2] ?? e.z) - e.z], by: e.type }); e.worn![q.i] = blunt(e.worn![q.i]!, 2) as never; }
        if (p && a.how === 'sweep') { const b = box(e); // doSweepAttack: 1 урона, доля от удара (Разящий клинок) и добавка чар всем живым рядом с целью, ближе 3 блоков от игрока
          for (const o of this.entitiesIn([b[0] - 1, b[1] - .25, b[2] - 1, b[3] + 1, b[4] + .25, b[5] + 1])) if (o !== e && o.kind === 'mob' && (o.x - p[0]) ** 2 + (o.y - p[1]) ** 2 + (o.z - p[2]) ** 2 < 9 && this.mobs.hurt(o as Mob, (a.charge ?? 1) * (1 + edge(a.charms) * a.dmg + bite(a.charms, (o as Mob).type)), { ...spoil, dir: [p[0] - o.x, p[2] - o.z], player: true })) { this.mobs.knock(o as Mob, f32(.4), msin(r), -mcos(r)); dull(o as Mob); }
          this.fx.push(['sweep', p[0] - msin(r), p[1] + .9, p[2] + mcos(r)]); }
        say(a.how ?? 'strong'); const lost = hp - Math.max(0, e.hp); this.feat('damage_dealt', { n: lost }); this.fx.push(['hit', e.id, a.how === 'crit' ? 1 : 0, lost > 2 ? Math.floor(lost * .5) : 0, magic > 0 ? 1 : 0]); break; } // damageStatsAndHearts
      case 'cartHit': { const c = this.sim.find(e => e.id === a.id && e.kind === 'minecart' && !e.removed) as Cart | undefined; if (c) { this.carts.playerHit(c, a.dmg, a.creative); if (a.yaw !== undefined) this.shove(c, a.yaw, a.push ?? .5); this.wake(); } break; }
      case 'open': this.openBy(a.k); break;
      case 'watch': this.watch = a.k; this.watchSent = ''; if (a.k) this.flushNow(); break;
      case 'cartOpen': { const c = this.cartOf('cart:' + a.id); if (c) { this.dataOut.set('b:cart:' + a.id, c.cont ? JSON.stringify(c.cont) : null); this.flushNow(); } break; } // открыли окно вагонетки — её предметы клиенту
      case 'cartUse': { const c = this.sim.find(e => e.id === a.id && e.kind === 'minecart' && !e.removed) as Cart | undefined; if (c && this.carts.addFuel(c, a.item, a.pos[0], a.pos[2])) this.wake(); break; }
      case 'cart': { // MinecartItem.useOn: только на рельс; над серединой клетки, +0.0625, на склоне ещё +0.5
        const st = this.world.get(a.k), [x, y, z] = a.k.split(',').map(Number); if (!st || !/^minecraft:[a-z_]*rail\[/.test(st)) break;
        this.carts.spawn(x + .5, y + .0625 + (/shape=ascending/.test(st) ? .5 : 0), z + .5, a.what); this.wake(); break; }
      case 'taken': { this.asked.delete(a.id); const e = this.sim.find(e => e.id === a.id && !e.removed); if (!e) break;
        if (a.left <= 0) e.kind === 'arrow' ? this.xp.remove(e) : this.items.remove(e as ItemEnt); else { if (e.kind === 'item' && a.left < (e as ItemEnt).item.count) this.items.setItem(e as ItemEnt, { ...(e as ItemEnt).item, count: a.left }); this.asked.set(a.id, this.level.time + 20); } break; } // не влезло — спросим снова через секунду
      case 'dropItem': { const e = this.items.spawn(a.pos[0], a.pos[1], a.pos[2], a.item, a.v as [number, number, number] | undefined, a.v ? 40 : 10); if (a.v) e.mine = true; this.wake(); break; }
      case 'eye': this.xp.eye(a.pos, a.to); this.wake(); break;
      case 'rocket': if (a.mid) blast(this.xp, { ...this.xp.base(0, a.pos[0], a.pos[1], a.pos[2], a.mid), kind: 'bottle', mine: true } as Rocket, starsOf(a.item), a.mid); else this.xp.launch(a.pos, a.item); this.wake(); break;
      case 'throw': { const s = this.xp.volley(a.what, a.pos[0], a.pos[1], a.pos[2], a.eye, a.yaw, a.pitch, a.move, a.onGround, a.held, a.item, a.charms) as (Arrow | null)[]; for (const q of s) if (q?.kind === 'arrow' && (a.free || this.guard?.inv && !q.trident)) q.free = true; } this.wake(); break;
      case 'stab': this.stab(a); break;
      case 'spin': this.spin = a.ticks ? { left: a.ticks, charge: a.charge ?? 1, charms: a.charms } : null; break;
      case 'thorns': { const s = this.mobs.struck, e = s && this.level.time - s.at < 20 ? this.sim.find(e => e.id === s.id && e.kind === 'mob' && !e.removed) as Mob | undefined : undefined, h = this.hero(); if (e && h) for (const d of a.dmg) this.mobs.hurt(e, d, { dir: [h.x - e.x, h.z - e.z], player: true, by: -1, loot: this.guard?.loot }); this.wake(); break; } // Шипы игрока
      case 'xp': if (a.dead && this.hop.size && this.hop.bloom(a.pos, () => a.n)) { this.wake(); break; } this.xp.award(a.pos[0], a.pos[1], a.pos[2], a.n); this.wake(); break;
      case 'rod': { const h = this.hook; if (h) { h.owner = a.pos; let wear = 0; if (a.off) this.xp.remove(h); else { const t = h.hooked; if (t?.kind === 'item') this.feat('fishing_rod_hooked', { item: (t as ItemEnt).item }); wear = this.xp.reel(h); } this.hook = null; this.send({ t: 'hook', id: null, wear }); }
        else if (!a.off) { this.hook = this.xp.cast(a.pos[0], a.pos[1], a.pos[2], a.eye, a.yaw, a.pitch, a.charms); this.send({ t: 'hook', id: this.hook.id }); } this.wake(); break; }
      case 'edit': if (a.quiet) this.place(a.cells, a.part); else if (a.use) { // «Нажать»: от того, что в ядре сейчас (как сервер игры), а не от копии мира у клиента — быстрые щелчки не теряются
        const cells = a.cells.map(([k]) => [k, B.use(this.world.get(k) || 'minecraft:air')] as Cell).filter(([, s]) => s); for (const [k] of cells) this.ring(...P3(k) as [number, number, number]); if (cells.length) this.edit(cells, true); } else if (a.dig !== undefined) this.dig(a.cells, a.dig, a.charms); else if (this.hell && this.actor && !a.raw && a.cells.length === 1 && a.cells[0][1] === 'minecraft:water[level=0]') this.steam(...P3(a.cells[0][0]) as [number, number, number]); else this.edit(a.cells, a.raw, a.items); break;
      case 'bonemeal': { const p = P(a.k), m = this.grow.bonemeal(...p as [number, number, number]); if (m) this.snd(p[0] + .5, p[1] + .5, p[2] + .5, 'item.bone_meal.use'); if (m) this.apply([...m].map(([k, v]) => [k, this.world.get(k) || null, v] as Change).flatMap(c => c[2]?.startsWith('minecraft:bee_nest[') ? [c, ['b:' + c[0], null, this.swarm()] as Change] : [c])); break; }
      case 'order': this.wake(); this.send({ t: 'order', ...order(a, { sim: () => this.sim, mobs: this.mobs, carts: this.carts, level: this.level, diff: () => this.guard?.diff ?? 2, remove: e => { if (e.kind === 'falling') this.falling.remove(e as Falling); else this.store(e as SimEnt).remove(e as never); this.wake(); },
        cart: (type, p) => { this.carts.spawn(p[0], p[1], p[2], type); }, tnt: p => { this.tnt.spawn(p[0], p[1], p[2]); }, bolt: p => this.bolt(p[0], p[1], p[2]), orb: p => { this.xp.award(p[0], p[1], p[2], 1); },
        changed: l => { for (const k of l) if (this.bes.has(k) && !keepsData(this.world.get(k) || null)) this.setData('b:' + k, null); this.fluids.touch(l); if (this.rules.redstone) this.red.touch(l); this.afterSim(this.red.take()); if (this.rules.gravity) this.fallTouch(l); this.grow.touch(l); this.wake(); } }) }); break;
      case 'breath': { const [x, y, z] = a.pos, c = this.sim.find(e => (e as Cloud).what === 'area_effect_cloud' && (e as Cloud).brew.color === undefined && Math.abs(e.x - x) < (e as Cloud).r + 2.3 && Math.abs(e.z - z) < (e as Cloud).r + 2.3 && e.y < y + 3.8 && e.y + .5 > y - 2) as Cloud | undefined; if (c) c.r = c.wide = f32(c.r - .5); break; }
      case 'honey': { const [x, y, z] = P3(a.k); this.harvest(x, y, z, a.item, true); break; }
      case 'brush': this.brushAt(...P3(a.k) as [number, number, number], a.side); break;
      case 'sleep': this.doze(a); break;
      case 'touch': { const [x, y, z] = P3(a.k); this.touch(x, y, z, a.item, a.comps); break; }
      case 'apply': this.hand = !!a.hand; this.apply(a.changes); this.hand = false; break;
      case 'ticks': this.tap = a.on ? { ms: [], land: [], by: { ...this.perf.by }, was: this.perf.land.ms } : null; break;
      case 'perf': this.send({ t: 'perf', ...this.perf }); this.perf = blankPerf(); if (a.on) this.perf.kinds = {}; break;
      case 'arrive': { const gate = a.end ? null : this.forge(a.at, a.axis, a.gate); if (a.end && this.end) this.landing(); let steed: number | undefined;
        for (const g of this.passage.follow(gate)) { const e = g.ents[0] as Mob | undefined; if (g.with === 'birds') for (const b of g.ents as Mob[]) { this.mobs.remove(b); this.birds.push(b); this.birdT = this.level.time; } else if (g.with === 'ride' && e && !e.removed) { e.rider = { fwd: 0, side: 0, yaw: e.rot ?? 0, pitch: 0 }; steed = e.id; } }
        if (this.birds.length) this.sayBirds(); this.wake(); this.send({ t: 'arrived', gate, steed }); break; }
      case 'rift': if (a.found === undefined) this.rifts.player(a.at); else this.rifts.found(a.at, a.found); this.wake(); break;
      case 'depart': this.passage.birds(a.to, this.birds.map(b => this.saveEnt(this.landed(b))), a.at); this.birds = []; this.sayBirds(); break;
      case 'sentOff': this.passage.gone = this.passage.gone.filter(g => !a.n.includes(g.n)); break;
      case 'gate': this.passage.answer(a.cell); this.wake(); break;
      case 'wild': this.wildSeed = BigInt(a.seed); this.wildHome = a.home; this.range = a.range ?? 32; break;
      case 'island': if (a.stop) this.ends.cancel(); else this.ends.put(a.x, a.z, BigInt(a.seed)); break;
      case 'pause': if (this.halted === a.on) break; this.halted = a.on; if (a.on) { this.idle = !this.clock; this.stop(); } else { if (this.idle) this.idleSince = Date.now(); this.tellDay = true; this.wake(); } break; // простой до паузы уже засчитан (catchUp), сама пауза — нет
      case 'undo': { this.ends.cancel(); const c = this.hist.pop(); if (c) { this.hand = true; this.run(c, true); this.hand = false; if (c !== this.batch?.ch) this.fut.push(c); } break; }
      case 'redo': { this.ends.cancel(); const c = this.fut.pop(); if (c) { this.hand = true; this.run(c); this.hand = false; this.hist.push(c); } break; }
      case 'beacon': { const o = this.hop.entry(a.k)?.own as Own | undefined, was = this.bes.get(a.k), [x, y, z] = P3(a.k); if (!isLamp(this.world.get(a.k)) || !fair(a.first, a.second, o?.levels ?? 0)) break; const to = lampData(a.first, a.second);
        if (o?.rays.length) this.hop.env.lamp!.sound(x, y, z, 'power_select'); this.hand = true; this.apply([['b:' + a.k, was ? JSON.stringify(was) : null, to && JSON.stringify(to)]]); this.hand = false; this.wake(); break; }
      case 'sign': { const [x, y, z] = P3(a.k); this.sign(x, y, z, a.item, a.from, a.lines); break; }
      case 'light': this.light.watch = a.on; if (a.on) { this.light.again(); this.flushNow(); } break;
      case 'clock': this.day.t = Math.max(0, a.to); this.tellDay = true; this.wake(); break;
      case 'time': this.day.t = moveTo(this.day.t, MARKS[a.mark]); this.tellDay = true; this.wake(); break;
      case 'rules': if (this.day.run !== (a.rules.cycle !== false)) { this.day.run = !this.day.run; this.tellDay = true; } this.rules = { ...a.rules }; this.weather.snow = !!this.sky(); this.fluids.enabled = a.rules.flow; this.fluids.fireOn = a.rules.fire; this.fluids.fireNear = this.fireReach(); this.grow.speed = a.rules.grow ?? 3; this.fluids.renews = { water: !!this.rule('water_source_conversion'), lava: !!this.rule('lava_source_conversion') }; this.weather.maxSnow = +this.rule('max_snow_accumulation_height'); this.wake(); break;
      case 'weather': choose(this.skies, a.sky, this.dice); this.wake(); break;
      case 'chunk': this.timed(() => this.streamChunk(a.pal, a.data, a.bes || [], a.flow, a.area, a.mobs, a.zones)); break;
      case 'drop': this.timed(() => this.streamDrop(a.k)); break;
      case 'liveDump': { const live: Live = { day: { ...this.day }, hunt: { ...this.hunt }, ...(this.rules.turns ? { skies: { ...this.skies } } : {}), sim: [...[...this.sim.filter(e => !e.removed && e.kind !== 'hook'), ...this.birds.map(b => this.landed(b))].map(e => this.saveEnt(e)), ...this.waiting], red: this.red.save(), ticks: this.level.saveTicks(), leaves: true, ...(this.world.endless ? { naps: this.saveNaps(), rest: this.odd.rest, trader: [this.odd.trader.wait, this.odd.trader.odds] } : {}), ...(this.raids.busy ? { raids: this.raids.save() } : {}), ...(this.passage.on ? this.passage.save() : {}), ...(this.ends.fights.has(HOME) ? { dragon: this.ends.fights.get(HOME)!.st } : {}) }; this.send(a.text ? { t: 'liveText', text: JSON.stringify(live), ...a.to && { to: a.to } } : { t: 'live', live }); return; }
      case 'assets': return; // данные игры принимает хозяин ядра (worker.ts)
    }
    this.flush();
    if (a.t === 'edit' && a.id) this.send({ t: 'ack', id: a.id });
  }
  /** остановить тики (тесты, выгрузка мира) */
  stop() { clearTimeout(this.clock); this.clock = 0; }

  // ─── МИР ───────────────────────────────────────────────────────────────
  /** форма клетки другая — мобам пора искать путь заново (sendBlockUpdated) */
  private reshaped(x: number, y: number, z: number, was: string | null | undefined, s: string | null | undefined) { if (this.vibes.any && was && s) { const n = blockNoise(was, s); if (n) this.noise(n, [x + .5, y + .5, z + .5], this.actor, s); } const f = (q: string | null | undefined) => { const c = q ? info(q)?.collision : null; return c?.length ? c : null; }; if (this.sim.length) this.mobs.places.put(x, y, z, s); else this.mobs.places.stale = true; if (s?.startsWith('minecraft:fire[')) for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) this.hop.evict(x + a, y + b, z + c); /* BeehiveBlock.updateShape */ if (this.sim.length && f(was) !== f(s)) this.mobs.blockChanged(x, y, z); }
  private put(k: string, s: string | null) { const near = this.sim.length > 0 || this.vibes.any, was = near ? this.world.get(k) : null; if (s) this.world.set(k, s); else this.world.delete(k); if (near) { const p = P3(k); this.reshaped(p[0], p[1], p[2], was, s); } /* путь заново — уже по новому миру */ this.out.set(k, s || null); if (this.hop.size || ticking(s)) this.hop.sync(k, s); }
  /** событие для достижений — клиенту; near — только если игрок не дальше пяти блоков (getEntitiesOfClass … inflate(5)) */
  private feat(k: string, f: Facts, near?: number[], r = 5) { const h = near && this.hero(); if (near && (!h || near.some((v, i) => Math.abs([h.x, h.y, h.z][i] - v) > r + (i === 1 ? 2 : 1)))) return; this.send({ t: 'feat', k, f }); }
  /** Level.gameEvent: шумнуло — услышат, кто слушает. Хранитель и шерсть не шумят */
  private noise(ev: Noise, at: number[], who: SimEnt | null = null, state?: string | null) {
    if (ev === 'entity_die' && who?.kind === 'mob' && !(who as Mob).eaten && !BOAT.test((who as Mob).type) && this.hop.size && this.hop.bloom(at, () => this.mobs.worth(who as Mob))) { (who as Mob).eaten = true; this.wake(); if (this.level.time - ((who as Mob).byPlayer ?? -1e9) < 100) this.feat('kill_mob_near_sculk_catalyst', {}); }
    if (!this.vibes.any) return; const eye = this.guard?.eye ?? 1.62;
    const heard = this.vibes.post(ev, at, who, { state, owner: who && this.ownerOf(who), sneaks: who?.kind === 'player' && eye > 1 && eye < 1.5, soft: (who as Mob | null)?.type === 'warden' || who?.kind === 'item' && muffles((who as ItemEnt).item.id) }); if (heard) this.wake();
  }
  /** SculkShriekerBlockEntity.tryGetPlayer: игрок сам, моб под ним, его снаряд, брошенный им предмет */
  private byPlayer(e: SimEnt | null) { return !!e && (e.kind === 'player' || e.kind === 'mob' && !!(e as Mob).rider || e.kind === 'item' && !!(e as ItemEnt).mine || this.ownerOf(e)?.kind === 'player'); }
  /** кто открыл контейнер: игрок — части того, что у него в окне; медные големы — по клеткам */ private mine: string[] = []; private hauls = new Map<string, number>();
  /** игрок открыл контейнер в клетке или закрыл (null) */
  openBy(k: string | null) { const was = this.mine; this.mine = k ? this.hop.containerAt(...P3(k) as [number, number, number])?.parts.map(p => K(p.x, p.y, p.z)) ?? [] : []; for (const q of new Set([...was, ...this.mine])) this.reopen(...P3(q) as [number, number, number]); this.afterSim(this.red.take()); this.wake(); }
  /** сколько раз открыт сейчас (ContainerOpenersCounter); голем пропал — его не считаем */
  private reopen(x: number, y: number, z: number) { const k = K(x, y, z); if (this.hauls.has(k) && !this.entitiesIn([x - 4, y - 4, z - 4, x + 5, y + 5, z + 5]).some(e => (e as Mob).type === 'copper_golem')) this.hauls.delete(k); recount(this.red, x, y, z, (this.mine.includes(k) ? 1 : 0) + (this.hauls.get(k) ?? 0)); }
  /** RedStoneOreBlock.interact: коснулись — светится */
  private graze(x: number, y: number, z: number) { const s = this.world.at(x, y, z); if (s && /redstone_ore\[.*lit=false/.test(s)) { this.red.setBlockAndUpdate(x, y, z, s.replace('lit=false', 'lit=true')); this.wake(); return true; } return false; }
  /** Block.stepOn: стоит на датчике — тот слышит шаг без проверок (и крадучись), игрок на крикуне — тот кричит */
  private stepOn(e: SimEnt, [x, y, z]: number[]) {
    if (this.graze(x, y, z)) return; const s = this.world.at(x, y, z); if (!s?.startsWith('minecraft:') || !/^minecraft:((calibrated_)?sculk_sensor|sculk_shrieker)\b/.test(s) || (e as Mob).type === 'warden') return;
    if (s.startsWith('minecraft:sculk_shrieker')) { this.hop.shriek(x, y, z, e); return; } const ear = (this.hop.entry(K(x, y, z))?.own as Listens | undefined)?.ear; if (ear?.can('step', [x, y, z], e)) { this.vibes.force(ear, 'step', [e.x, e.y, e.z], e); this.wake(); }
  }
  /** WardenSpawnTracker: сколько раз крикуны уже предупредили игрока (на четвёртый — хранитель); через 10 минут тишины — на одно меньше, между двумя — не меньше 10 секунд */
  private hunt = { since: 0, level: 0, cool: 0 };
  private hunted() { const h = this.hunt; if (h.since >= 12000) { h.level = Math.max(0, h.level - 1); h.since = 0; } else h.since++; if (h.cool > 0) h.cool--; }
  private warn([x, y, z]: number[]) { const h = this.hunt; if (h.cool > 0 || this.entitiesIn([x - 23.5, y - 23.5, z - 23.5, x + 24.5, y + 24.5, z + 24.5]).some(e => (e as Mob).type === 'warden')) return 0; h.since = 0; h.cool = 200; return h.level = Math.min(4, h.level + 1); }
  /** хранитель вылезает из земли (EntitySpawnReason.TRIGGERED), если ему хватает места */
  private callWarden(at: number[], yaw: number) {
    const w = this.world, a = [at[0] - .45, at[1], at[2] - .45, at[0] + .45, at[1] + 2.9, at[2] + .45], get = (x: number, y: number, z: number) => w.at(x, y, z), low = [a[0], a[1], a[2], a[3], at[1] + 1, a[5]];
    if (boxesNear(get, w.min, a, [0, 0, 0]).some(b => [0, 1, 2].every(i => b[i] < a[i + 3] - 1e-7 && b[i + 3] > a[i] + 1e-7)) || this.entitiesIn(low).some(e => /^(mob|minecart|tnt)$/.test(e.kind)) || this.hitsPlayer(low).length) return false;
    for (const x of [a[0], a[3]]) for (const z of [a[2], a[5]]) if (fluidOf(get(Math.floor(x), Math.floor(at[1]), Math.floor(z)))) return false;
    const e = this.mobs.appear('warden', at[0], at[1], at[2], yaw, { rise: 134 }); this.snd(e.x, e.y, e.z, 'entity.warden.agitated', 5, 1); this.wake(); return true;
  }
  /** снаряд — и чей он (Projectile.getOwner); клыки из земли — не снаряд */
  /** части драконов в коробке: по ним попадают снаряды и взрывы */
  private limbsIn(b: number[]) { const out: SimEnt[] = []; for (const e of this.sim) if (e.kind === 'mob' && (e as Mob).type === 'ender_dragon' && !e.removed) for (const l of limbs(this.mobs.brain(e as Mob))) { const a = box(l); if (a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2]) out.push(l as unknown as SimEnt); } return out; }
  private isShot(e: SimEnt) { return e.kind === 'arrow' || e.kind === 'hook' || e.kind === 'bottle' && (e as Thrown).what !== 'evoker_fangs'; }
  /** вылетел (Projectile.tick): стрела и брошенное шумят уже после первого шага, поплавок, плевок и пуля шалкера — до него */
  private shot(e: SimEnt) { this.noise('projectile_shoot', [e.x, e.y, e.z], this.ownerOf(e)); }
  private ownerOf(e: SimEnt): SimEnt | null { const o = e as Owned; return !this.isShot(e) ? null : o.mine || e.kind === 'hook' ? this.hero() : o.own === undefined ? null : this.sim.find(q => q.id === o.own && q.kind === 'mob') ?? null; }
  /** игрок сломал или поставил блок */
  private built(cells: Cell[]) { for (const [k, s] of cells) { const was = this.world.get(k), [x, y, z] = P3(k); if (isX(k) || nmOf(was) === nmOf(s)) continue; this.noise(s ? 'block_place' : 'block_destroy', [x + .5, y + .5, z + .5], this.actor, s || was); } }
  private drops = new WeakMap<SimEnt, number>();
  /** не живое приземлилось (Entity.checkFallDamage): предмет, TNT, падающий блок, вагонетка, шар опыта */
  private thud(e: SimEnt, y: number) {
    if ((e as ItemEnt).noPhys) return; // застрял в блоке — выталкивает без столкновений и без шума
    const fell = /^minecraft:(water|bubble_column)\b/.test(this.world.at(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)) ?? '') ? 0 : (this.drops.get(e) ?? 0) + Math.max(0, y - e.y);
    if (e.onGround && fell > 0) this.noise('hit_ground', [e.x, e.y, e.z], e, e.support && this.world.at(...e.support)); this.drops.set(e, e.onGround ? 0 : fell);
  }
  private snd(x: number, y: number, z: number, ev: string, vol = 1, pitch = 1) { this.fx.push(['sound', x, y, z, ev, vol, pitch]); }
  private broke(x: number, y: number, z: number, s: string) { this.noise('block_destroy', [x + .5, y + .5, z + .5], this.actor, s); if (this.fx.length < 64) this.fx.push(['broke', x, y, z, s]); } // снесли опору у сотни факелов — хватит и части
  private fx: Fx[] = []; // события для частиц (взрывы, шипение) — клиенту вместе с клетками
  private hand = false; // правка — рукой в окне (или отмена/повтор): печь начинает готовку заново
  /** забрал результат из печи (FurnaceResultSlot.onTake) — опыт у ног игрока */
  private smelted(k: string, was: unknown, v: string | null) {
    const m = /^minecraft:(furnace|smoker|blast_furnace)\[/.exec(this.world.get(k) ?? ''), p = this.player, n = (b: any) => b?.Items?.find((i: Item & { Slot: number }) => i.Slot === 2)?.count ?? 0; if (!m || !p || n(was) <= n(v ? JSON.parse(v) : null)) return;
    for (const id of this.hop.furnaceUsed(k)) this.feat('smelted', { name: m[1] + ' ' + id });
    for (const x of this.hop.furnaceXp(k, m[1], this.env.random || Math.random)) this.xp.award((p[0] + p[3]) / 2, p[1], (p[2] + p[5]) / 2, x);
  }
  private setData(k: string, v: string | null) {
    this.dataOut.set(k, v); if (k.startsWith('v:s:') && !v) this.ends.zone(k.slice(4), undefined); // до dataSet: блок может дописать своё (проигрыватель — «играет»)
    if (isE(k)) { const id = +k.slice(2); if (v) this.ents.set(id, JSON.parse(v)); else this.ents.delete(id); }
    else if (isV(k)) { if (k === 'v:*') this.world.setBiomeDef(v || 'plains'); else this.world.setBiome(k.slice(2), v); if (k.startsWith('v:s:')) { settlers(this.mobs, this.carts, k, v); if (v && this.rules.flow) for (const c of JSON.parse(v).flow ?? []) this.fluids.liquidChanged(...P3(c) as [number, number, number]); /* колодец крепости Незера */ if (v) this.ends.zone(k.slice(4), this.world.zones.get(k.slice(4))); } this.wake(); } // холодный биом — пойдут лёд и снег
    else if (k.startsWith('b:cart:')) { const c = this.cartOf(k.slice(2)); if (c) c.cont = v ? JSON.parse(v) : undefined; this.wake(); } // окно вагонетки с сундуком / воронкой (отмена — тоже); вагонетки уже нет — ничего
    else { const c = k.slice(2), was = this.bes.get(c); if (this.hand) this.smelted(c, was, v); if (v) this.bes.set(c, JSON.parse(v)); else this.bes.delete(c); this.hop.dataSet(c, this.hand ? { was: was as Container | undefined } : undefined); }
  }
  /** отдать накопленное клиенту: клетки, данные, историю, занятость */
  /** отправить накопленное клиенту сейчас (тесты: после tick без часов) */
  flushNow() { this.flush(false); }
  /** сущности, чья коробка пересекает b (Level.getEntities) — в порядке игры (entityOrder) */
  private cartOf(k: string) { const id = +k.slice(5); return this.sim.find(e => e.id === id && (e.kind === 'minecart' || CHEST_BOAT.test((e as Mob).type))) as Cart | undefined; }
  entitiesIn(b: number[]) {
const out: SimEnt[] = [], [x0, y0, z0, x1, y1, z1] = b;
    for (const e of this.sim) { if (e.removed) continue; if (e.hull) { const a = box(e); if (a[0] < x1 && a[3] > x0 && a[1] < y1 && a[4] > y0 && a[2] < z1 && a[5] > z0) out.push(e); continue; }
      const h = e.wide ?? SIZE[e.kind][0]; if (e.x - h < x1 && e.x + h > x0 && e.z - h < z1 && e.z + h > z0 && e.y < y1 && e.y + (e.tall ?? SIZE[e.kind][1]) > y0) out.push(e); } // то же, что box(e), но без массива на каждую: спрашивают сотни раз за тик
    return entityOrder(out);
  }
  /** коробка моба в точке; k — во сколько раз больше */
  private mobRoom(t: string, at: number[], k = 1) { const m = MOBS[t], r = f32(f32(k * f32(m.w)) / 2), h = f32(k * f32(m.h)); return [at[0] - r, at[1], at[2] - r, at[0] + r, at[1] + h, at[2] + r]; }
  /** LevelReader.containsAnyLiquid */
  private wetIn(a: number[]) { for (let x = Math.floor(a[0]); x < Math.ceil(a[3]); x++) for (let y = Math.floor(a[1]); y < Math.ceil(a[4]); y++) for (let z = Math.floor(a[2]); z < Math.ceil(a[5]); z++) if (fluidOf(this.world.at(x, y, z) ?? undefined)) return true; return false; }
  /** поджечь TNT в клетке k (как огнивом: TntBlock.prime, блок — в воздух) */
  /** снаряд попал в блок (Block.onProjectileHit). Хозяина у снарядов из раздатчика нет — mayInteract да; ломают блоки только «ударные»
   *  (тег impact_projectiles: стрелы, снежок, яйцо; пузырёк опыта — нет), правило projectiles_can_break_blocks — да */
  private projectileHit(x: number, y: number, z: number, face: number, pt: number[], e: Arrow | Thrown) {
    const s = this.world.at(x, y, z); if (!s) return; if ((e as Arrow).trident && /lightning_rod\b/.test(s)) this.channel(e as Arrow, x + .5, y + .5, z + .5); // пол редактора (ниже мира) — блока нет
    const i = B.parse(s), n = i.name.replace(/^minecraft:/, ''), p = i.props, fire = e.fire > 0;
    const impact = e.kind === 'arrow' || e.what === 'snowball' || /^(.+_)?egg$/.test(e.what ?? '') || e.what === 'small_fireball', lit = (v: string) => this.red.setBlockAndUpdate(x, y, z, s.replace(/lit=(true|false)/, 'lit=' + v));
    if (n === 'tnt') { if (fire) this.red.onPrime?.(x, y, z); return; } // TntBlock: горящий — поджечь, блок убрать
    if (/^(soul_)?campfire$/.test(n)) { if (fire && p.lit === 'false' && p.waterlogged !== 'true') lit('true'); return; } // CampfireBlock: зажечь (не под водой)
    if (/(^|_)candle$/.test(n) && p.waterlogged !== 'true' || /candle_cake$/.test(n)) { if (fire && p.lit === 'false') lit('true'); return; } // AbstractCandleBlock.setLit
    if (/^(amethyst_block|budding_amethyst|amethyst_cluster|[a-z]+_amethyst_bud)$/.test(n)) { this.snd(x + .5, y + .5, z + .5, 'block.amethyst_block.chime', 1, .5 + (this.env.random || Math.random)() * 1.2); return; } // AmethystBlock
    if (n === 'chorus_flower') { if (impact) this.level.destroyBlock(x, y, z, true); return; } // ChorusFlowerBlock: ломается с добычей
    if (n === 'decorated_pot') { // DecoratedPotBlock: треснул (флаг 260 — без побочных действий), потом сломать — добыча треснувшего (черепки)
      if (impact) { this.level.setBlock(x, y, z, this.level.id(s.replace(/cracked=false/, 'cracked=true')), 260); this.level.destroyBlock(x, y, z, true); } return; }
    this.red.projectileHit(x, y, z, face, pt, e.kind === 'arrow'); // мишень, большой капельник
    if (n === 'target' && e.mine) this.feat('target_hit', { n: +(/power=(\d+)/.exec(this.world.at(x, y, z) ?? '')?.[1] ?? 0), entity: { type: e.kind, away: [e.x, e.y, e.z] } });
  }
  prime(k: string) { const [x, y, z] = P3(k); if (!this.world.get(k)?.startsWith('minecraft:tnt') || !this.rule('tnt_explodes')) return; this.tnt.prime(x, y, z); this.red.setBlockAndUpdate(x, y, z, null); this.afterSim(this.red.take()); this.wake(); }
  /** слои острова (отмена, повтор) — клиенту по куску в сообщении, чтобы не подвесить картинку */ private sheets: Cell[] = [];
  private flush(hist = true) {
    if (this.light.watch) { const l = this.light.take(); if (l) this.send({ t: 'light', ...l }); }
    if (this.tellDay) { this.tellDay = false; this.send({ t: 'time', day: { ...this.day } }); }
    { const s = this.rules.turns ? heading(this.skies) : this.sky(); if (s !== this.skyTold) { this.send({ t: 'sky', sky: s, now: this.skyTold === null }); this.skyTold = s; } }
    if (this.sheets.length) { const by = new Map<string, Cell[]>(); for (const c of this.sheets) { const k = c[0].slice(0, c[0].lastIndexOf(',')); by.get(k)?.push(c) ?? by.set(k, [c]); } this.sheets = []; for (const cells of by.values()) this.send({ t: 'cells', cells }); }
    if (this.out.size) { const cells: Cell[] = [...this.out]; this.out.clear(); this.send({ t: 'cells', cells }); }
    if (this.dataOut.size) { const changes: Cell[] = [...this.dataOut]; this.dataOut.clear(); this.send({ t: 'data', changes }); }
    if (this.fx.length) { this.send({ t: 'fx', list: this.fx }); this.fx = []; }
    const it = this.items; if (it.changed.size || it.gone.length) { this.send({ t: 'items', set: [...it.changed].map(e => [e.id, e.x, e.y, e.z, e.item.id, e.item.count] as [number, number, number, number, string, number]), gone: it.gone }); it.changed.clear(); it.gone = []; } // предметы на земле — показать
    const xp = this.xp; if (xp.changed.size || xp.gone.length) { this.send({ t: 'items', set: [...xp.changed].map(e => [e.id, e.x, e.y, e.z, e.kind === 'hook' ? 'minecraft:fishing_bobber' : e.kind === 'bottle' ? 'minecraft:' + ((e as any).what === 'dragon_fireball' ? 'dragon_fireball' : /fireball$/.test((e as any).what) ? 'fire_charge' : (e as Thrown).what === 'wither_skull' ? 'skull_shot' + ((e as Thrown).blue ? '#blue' : '') : (e as Potion).brew?.color !== undefined ? (e as Thrown).what + '#c' + (e as Potion).brew.color.toString(16).padStart(6, '0') : (e as any).what) : e.kind === 'arrow' ? (e as Arrow).trident ? 'minecraft:trident' : arrowName(e as Arrow) : 'minecraft:experience_orb', e.kind === 'xp' ? (e as Orb).value : (e as any).what === 'fireball' ? 3 : 1, ...(e.kind === 'arrow' ? [(e as Arrow).dir] : (e as any).what === 'evoker_fangs' ? [[(e as any).yaw]] : (e as any).what === 'wither_skull' ? [[e.vx, e.vy, e.vz]] : e.kind === 'bottle' || e.kind === 'hook' || e.kind === 'xp' ? ['thrown'] : [])] as [number, number, number, number, string, number, (number[] | 'thrown')?]), gone: xp.gone }); xp.changed.clear(); xp.gone = []; } // ponytail: пузырёк и шар опыта показаны предметом-пузырьком (своей модели шара пока нет)
    const tn = this.tnt; if (tn.changed.size || tn.gone.length) { this.send({ t: 'tnts', set: [...tn.changed].map(e => [e.id, e.x, e.y, e.z, e.fuse] as [number, number, number, number, number]), gone: tn.gone }); tn.changed.clear(); tn.gone = []; } // подожжённый TNT — показать
    if (this.mobs.changed.size || this.mobs.gone.length) { this.send({ t: 'mobs', ...this.mobs.take() }); const l = leads(this.sim), s = JSON.stringify(l); if (s !== this.ropes) { this.ropes = s; this.send({ t: 'leads', list: l }); } }
    const bb = this.bars.take(this.player && { x: (this.player[0] + this.player[3]) / 2, y: this.player[1], z: (this.player[2] + this.player[5]) / 2 }, this.bosses()); if (bb) this.send({ t: 'boss', ...bb });
    const ca = this.carts; if (ca.changed.size || ca.gone.length) { this.send({ t: 'carts', set: [...ca.changed].map(e => [e.id, e.x, e.y, e.z, ...ca.pose(e as Cart), e.type, (e as Cart).crew?.[0] ?? 0] as [number, number, number, number, number, number, string, number]), gone: ca.gone }); ca.changed.clear(); ca.gone = []; } // вагонетки — показать
    const fl = this.falling; if (fl.added.length || fl.gone.length) { this.send({ t: 'falls', add: fl.added, gone: fl.gone }); fl.added = []; fl.gone = []; } // падающие блоки — показать
    if (this.watch) { const f = this.hop.furnaceState(this.watch), j = JSON.stringify(f); if (f && j !== this.watchSent) { this.watchSent = j; this.send({ t: 'furnace', k: this.watch, st: f }); } }
    if (hist) this.send({ t: 'hist', undo: this.hist.length, redo: this.fut.length });
    const busy = this.fluids.busy || this.red.busy; if (busy !== this.wasBusy) { this.wasBusy = busy; this.send({ t: 'busy', busy }); }
  }
  private bars = new BossBars(); private *bosses(): Generator<[{ id: number }, Barred | null]> { yield* this.raids.bars(); for (const e of this.sim) if (e.kind === 'mob') { const f = MOBS[(e as Mob).type]?.bar; if (f) yield [e as Mob, f(e as Mob)]; } }
  private wasBusy = false;
  /** открытое окно печи: клетка и что уже отправили (огонёк и стрелка — AbstractFurnaceMenu.data) */
  private watch: string | null = null; private watchSent = '';
  private inertC = new Map<string, boolean>();
  bulk = true; // большая правка как /fill (тест сверяет с bulk = false — по всем клеткам)
  private hint: Set<string> | null = null; // тихие клетки, посчитанные в edit — unhinge и run не считают заново
  private inert(s: string | null | undefined) {
    if (!s) return true; let v = this.inertC.get(s);
    if (v === undefined) { const { name, props } = B.parse(s), e = INERT[name.replace(/^minecraft:/, '')];
      v = e === 1 || (!!e && e.includes(Object.keys(props).sort().map(k => k + '=' + props[k]).join(','))); this.inertC.set(s, v); }
    return v;
  }
  /** «тихие» клетки правки: было и стало тихое (gen/inert.ts), и все 6 соседей после правки тихие — сообщать некому.
   *  ch — [ключ, было]; after — что стало в правке (поверх мира); соседи — числом клетки (pack), без строк «x,y,z» */
  private quiet(ch: [string, string | null | undefined][], after: Map<string, string | null> | null) {
    const out = new Set<string>(); if (ch.length < 64 || !this.bulk) return out; // маленькая правка — как раньше, по всем клеткам
    const w = this.world, ov = new Map<number, string | null>();
    if (after) for (const [k, v] of after) { const [x, y, z] = P3(k); ov.set(pack(x, y, z), v); }
    const at = (x: number, y: number, z: number) => { const n = pack(x, y, z), v = ov.get(n); return v !== undefined ? v : w.at(x, y, z); };
    for (const [k, was] of ch) {
      if (!this.inert(was)) continue;
      const [x, y, z] = P3(k);
      if (this.inert(at(x, y, z)) && this.inert(at(x + 1, y, z)) && this.inert(at(x - 1, y, z)) && this.inert(at(x, y + 1, z)) && (y === this.world.min || this.inert(at(x, y - 1, z)))
        && this.inert(at(x, y, z + 1)) && this.inert(at(x, y, z - 1))) out.add(k);
    }
    return out;
  }
  // ─── СУЩНОСТИ В СОХРАНЕНИИ (Entity.saveWithoutId / load): вагонетки, предметы, TNT, падающие блоки, стрелы, опыт. Поплавок в игре тоже не сохраняется (noSave)
  /** весь мир Minecraft: кусок сущности не загружен — ждёт его (в игре такие сущности не тикают) */
  private waiting: SimEnt[] = [];
  private saveEnt(e: SimEnt) { const { sec, secSeq, secN, col, rider, ...o } = e as any; if (o.fx) o.fx = o.fx.save(); return { ...o, path: [], ...(o.lastPath ? { lastPath: [] } : {}) } as SimEnt; }
  /** вернуть в мир — с новым номером: старый мог достаться другой */
  private restoreEnts(l: SimEnt[]) {
    const ids = new Map(l.map(s => [s.id, this.entId++])); for (const s of l) if ((s as Mob).mem?.anger) (s as Mob).mem = { ...(s as Mob).mem, anger: (s as Mob).mem!.anger.flatMap(([id, n]: [number, number]) => id < 0 ? [[id, n]] : ids.has(id) ? [[ids.get(id), n]] : []) }; // хранитель помнит, на кого злился
    for (const s of l) { if (s.kind === 'mob' && !MOBS[(s as Mob).type]) { this.waiting.push(s); continue; } /* мир из версии новее: такого моба ещё не знаем — не показываем, но и не теряем */ const e = { ...s.kind === 'mob' ? BLANK : null, ...s, id: ids.get(s.id) } as SimEnt, { fx, poison, wither } = s as any; if (s.kind === 'mob' && (fx || poison || wither)) { delete (e as any).poison; delete (e as any).wither; ((e as Mob).fx = new Effects()).load({ ...fx, ...(poison ? { poison } : {}), ...(wither ? { wither } : {}) }); } /* до 25.12.2026 яд и иссушение лежали отдельно */ { const m = e as Mob; if (m.aboard !== undefined) m.aboard = ids.get(m.aboard); if (m.crew) m.crew = m.crew.flatMap(i => ids.get(i) ?? []); } /* седок и тот, на ком он сидит, — по новым номерам */ this.sim.push(e); secTouch(e); if ((e as Mob).raid) this.raids.back(e as Mob);
      if (e.kind === 'falling') this.falling.added.push([e.id, e.x, e.y, e.z, (e as Falling).state]); else (this.store(e).changed as Set<SimEnt>).add(e); }
  }
  /** портал рядом есть — он, нет — новый (PortalForcer) */
  private forge(at: [number, number, number], axis: Axis, cell?: [number, number, number]): Gate {
    const w = this.world, B = 128 - 1, top = (x: number, z: number) => { let y = w.endless ? this.topOf(x, z) : w.top(x, z); for (; y >= w.min; y--) { const s = w.at(x, y, z); if (s && (fluidOf(s) || (this.env.boxes(s)?.length ?? 1) > 0)) break; } return y + 1; }, flag = (x: number, y: number, z: number, f: number) => ((info(w.at(x, y, z) ?? 'minecraft:air')?.flags ?? 0) & f) !== 0;
        let g = cell ? gateAt((x, y, z) => w.at(x, y, z), cell) : null; if (!g) { const made = raise({ min: w.min, max: this.dim === 'the_nether' ? w.min + B : w.max, top, yields: (x, y, z) => { const s = w.at(x, y, z); return !s || flag(x, y, z, FLAG.replaceable) && !fluidOf(s); }, solid: (x, y, z) => flag(x, y, z, FLAG.solid) }, at, axis);
          for (const [[x, y, z], s] of made.frame) if (s ? w.at(x, y, z) !== s : w.at(x, y, z)) this.red.setBlockAndUpdate(x, y, z, s); for (const [x, y, z] of sheet(made.gate)) this.put(K(x, y, z), PORTAL(axis)); g = made.gate; this.afterSim(this.red.take()); this.wake(); this.flushNow(); this.passage.made(g); }
    return g; }
  /** площадка прибытия в Край: встаёт заново при каждом переходе, лишнее ломается (createEndPlatform) */
  private landing() { platform(this.swap); this.afterSim(this.red.take()); this.wake(); this.flushNow(); } private swap: Put = () => { };
  private rifts = new Rifts({ fight: () => this.end ? this.ends.fights.get(HOME)?.st ?? null : null, time: () => this.level.time, get: (x, y, z) => this.world.at(x, y, z), put: (x, y, z, s) => { this.red.setBlockAndUpdate(x, y, z, s || null); this.wake(); }, awake: (x, z) => !this.world.endless || this.awake.has(ck(x >> 6, z >> 6)),
    ask: at => this.send({ t: 'rift', ask: at }), go: to => this.send({ t: 'rift', to }), land: (pos, dmg) => this.send({ t: 'rift', pos, dmg }), flare: (at, born) => { this.fx.push(['rift', ...at, +born]); } });
  /** мобы, предметы, вагонетки — через портал */
  private passage = new Passage({ dim: () => this.dim, sim: () => this.sim, get: (x, y, z) => this.world.at(x, y, z), minY: () => this.world.min, id: (x, y, z) => this.world.idAt(x, y, z), pal: () => this.world.pal, open: to => to !== 'the_nether' || this.rule('allow_entering_nether_using_portals') !== false,
    take: e => { const s = this.saveEnt(e as SimEnt); this.goneEnt(e as SimEnt); this.sim.splice(this.sim.indexOf(e as SimEnt), 1); return s; }, put: l => { const n = this.sim.length; this.restoreEnts(l as SimEnt[]); this.wake(); return this.sim.slice(n); },
    awake: (x, z) => !this.world.endless || this.awake.has(ck(x >> 6, z >> 6)), forge: (at, axis, cell) => this.forge(at, axis, cell), ask: (at, r) => this.send({ t: 'askGate', at, r }), home: () => this.wildHome ?? [0, 63, 0], rift: at => this.rifts.enter(at), pearl: at => this.rifts.player(at, 5), spot: w => this.rifts.spot(w), landing: () => this.landing(), top: (x, z) => this.ends.top(x, z), carry: g => this.send({ t: 'carried', pearl: g.with === 'pearl' || undefined, to: g.to, at: g.at, axis: g.axis, rel: g.rel }) });
  private goneEnt(e: SimEnt) { e.removed = true; (e.kind === 'falling' ? this.falling : this.store(e)).gone.push(e.id); }
  /** под дном мира — бездна (одиночный мир) */ private deep = false; /** измерение открытого мира */ private dim: Dim = 'overworld'; private get hell() { return this.dim === 'the_nether'; } private get end() { return this.dim === 'the_end'; }
  /** насколько небо темнее полудня; в Крае время стоит: ни дня, ни ночи */ private dusk() { return this.end ? 0 : darken(this.day.t, this.sky()); } private gloom() { return this.end || dark(this.day.t, this.sky()); }
  /** вода в Незере: шипение и дым вместо неё (BucketItem.emptyContents) */ private steam(x: number, y: number, z: number) { this.fx.push(['fizz', x, y, z]); this.wake(); }
  private load(a: Extract<Action, { t: 'load' }>) {
    this.sim.forEach(e => this.goneEnt(e)); this.sim.length = 0; this.vibes.clear(); // другой мир — сущности прошлого пропали
    this.stop(); this.fluids.clear(); this.red.clear(); this.grow.clear(); this.hop.clear(); this.hist = []; this.fut = [];
    this.herds = []; this.charts.clear(); for (const k of [...this.tops.keys()]) this.untop(k);
    this.world.endless = !!a.endless; this.naps.clear(); this.awake.clear(); this.fresh.clear(); this.homes.clear(); this.early.clear(); for (const [k, n] of a.live?.naps ?? []) this.naps.set(k, n);
    this.world.load(a.world); this.mobs.places.stale = true; this.world.unsaved.clear(); for (const o of [this.fluids, this.red, this.grow, this.weather]) o.min = this.world.min;
    this.bes.clear(); for (const [k, v] of a.bes || []) this.bes.set(k, v);
    this.ents.clear(); for (const e of (a.ents || []) as Ent[]) this.ents.set(e.id, e);
    this.day.t = a.live?.day?.t ?? MARKS.morning; this.hunt = { since: 0, level: 0, cool: 0, ...a.live?.hunt }; this.odd = odd(a.live?.rest, a.live?.trader); this.raids.load(a.live?.raids); this.bells.clear(); this.omenAt = null; this.tellDay = true; Object.assign(this.skies, calm(), a.live?.skies); this.skyTold = null;
    this.deep = !!a.deep; MOVING.floor = !this.deep; this.dim = a.dim ?? 'overworld'; this.fluids.hell = this.hell; this.light.mask = this.hell ? 15 : 255; if (a.live?.ticks) { this.level.loadTicks(a.live.ticks); this.red.restore(a.live.red); } else if (a.flow?.length) this.fluids.restore(a.flow); // течение, огонь, редстоун — с того же места (flow — сохранения до 22.12.2026)
    if (a.endless) for (const [k, n] of this.naps) if (!n.red && !n.ticks) { this.awake.add(k); this.lull(k); } // при записи эти куски жили: их дела — им, а не в пустой мир
    // лава в загруженной постройке — ей случайные тики (может поджечь горючее рядом)
    const ids = new Set<number>(); this.world.pal.forEach((s, i) => { if (s?.startsWith('minecraft:lava[')) ids.add(i); });
    if (ids.size) { const keys: string[] = []; for (const c of this.world.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (ids.has(l[i])) keys.push(K(c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6))); this.fluids.seed(keys); }
    // растения, которым нужны случайные тики (посевы, тростник, пашня…) — в список роста
    const gid = new Set<number>(); this.world.pal.forEach((st, i) => { if (st && growTicks(st)) gid.add(i); });
    if (gid.size) { const keys: string[] = []; for (const c of this.world.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (gid.has(l[i])) keys.push(K(c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6))); this.grow.touch(keys); }
    const eid = new Set<number>(); this.world.pal.forEach((st, i) => { if (earthy(st ?? undefined)) eid.add(i); }); // дёрн и земля
    if (eid.size) for (const c of this.world.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (eid.has(l[i])) this.grow.earth(c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6));
    // воронки и печи — в очередь тиков блок-сущностей
    const hid = new Set<number>(); this.world.pal.forEach((st, i) => { if (ticking(st)) hid.add(i); });
    const hk: [string, string][] = []; if (hid.size) for (const c of this.world.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (hid.has(l[i])) hk.push([K(c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6)), this.world.pal[l[i]]!]);
    hk.sort((p, q) => { const [ax, ay, az] = p[0].split(',').map(Number), [bx, by, bz] = q[0].split(',').map(Number); return ay - by || az - bz || ax - bx; }); // снизу вверх, с севера на юг, с запада на восток
    this.hop.load(hk); this.ripen();
    const far = (e: SimEnt) => !!a.endless || !!a.stream && !this.world.chunks.has(chunkOf(e)), sim = (a.live?.sim || []) as SimEnt[]; this.waiting = sim.filter(far); this.restoreEnts(sim.filter(e => !far(e)));
    this.passage.seenEnd = !!a.credits; this.passage.load(!!a.endless, a.live); this.ends.load(); if (this.end && a.endless) this.ends.start(HOME, a.live?.dragon ?? { at: [0, 0, 0], seed: a.seed ?? '0', portal: -1, killed: false, before: false, gates: gateOrder(BigInt(a.seed ?? 0)) }); this.rifts.clear(); this.wake();
  }

  // ─── ПРАВКА И ИСТОРИЯ ──────────────────────────────────────────────────
  private run(ch: Change[], back?: boolean) {
    for (const [k, b, a] of back ? [...ch].reverse() : ch) { const v = back ? b : a; if (isL(k)) { patch(this.world, k, v!); this.sheets.push([k, v]); } else if (isX(k)) this.setData(k, v); else this.put(k, v); }
    const all = ch.filter(([k]) => !isX(k) && !isL(k)), inn = this.hint ?? this.quiet(all.map(([k, b, a]) => [k, back ? a : b]), null), keys = all.map(([k]) => k).filter(k => !inn.has(k)); this.snowy(keys);
    this.fluids.enabled = this.rules.flow; this.fluids.fireOn = this.rules.fire; this.fluids.touch(keys); this.wake(); // вода и лава рядом с правкой — потекут
    if (this.rules.redstone) { const old = new Map(all.map(([k, b, a]) => [k, back ? a : b] as [string, string | null])); this.red.touch(keys, old); const rc = this.red.take(); if (rc.length) this.fluids.touch(rc); this.wake(); } // что поменял сигнал (поджог TNT — блок в воздух) — вода рядом потечёт
    if (this.rules.redstone) for (const [k] of ch) if (isB(k) && !k.startsWith('b:cart:')) { const [x, y, z] = P3(k.slice(2)); this.red.dataChanged(x, y, z); this.red.take(); this.wake(); } // предметы в контейнере — компаратор рядом (setChanged) // сигнал от правки — сразу; задержки — тиками
    if (this.rules.gravity) { this.fallTouch(keys); this.wake(); } // песок, гравий: через 2 тика — падать, если под ним свободно
    this.grow.touch(all.map(([k]) => k)); this.wake(); // посадили — растёт (тихие клетки тоже: случайный тик не зависит от соседей)
  }
  apply(ch: Change[]) {
    if (!ch.length) return;
    const es = ch.filter(([k]) => isX(k)); ch = ch.filter(([k]) => !isX(k)); // сущности и данные блоков — отдельно: физика блоков их не касается
    ch = this.unhinge(ch);
    ch = [...ch, ...es]; ch.push(...this.unhang(ch));
    for (const [k, , a] of ch) if (!isX(k) && this.bes.has(k) && !keepsData(a) && !ch.some(([q]) => q === 'b:' + k)) ch.push(['b:' + k, JSON.stringify(this.bes.get(k)), null]); // горшок сломали — содержимое пропало
    if (!ch.length) return;
    this.run(ch); this.hist.push(ch); if (this.hist.length > 300) this.hist.shift(); this.fut = [];
  }
  /** постройка, которая ставится порциями: пока не вся — «Повтор» после отмены её не вернёт (была бы половина) */
  private batch: { id: number, ch: Change[] } | null = null;
  /** вставка постройки — как Litematica в одиночной игре: клетки встают как есть, соседи не узнают — наблюдатели не срабатывают,
   *  провод и заборы не пересчитываются, вода не течёт, песок не падает (машина из схемы не запускается сама: дверь 3×3 —
   *  иначе наблюдатели видят, как рядом ставятся блоки, и поршни ломают провод). Случайные тики — как у загруженного мира. Отмена — шагом истории */
  private place(list: Cell[], part?: [number, number, number]) {
    if (part?.[1] && !(this.batch?.id === part[0] && this.hist.includes(this.batch.ch))) return; // постройку отменили на полпути или открыли другой мир — остаток не нужен
    if (part && part[1] < 0) { const ch = this.batch!.ch; this.batch = null; this.hist.splice(this.hist.indexOf(ch), 1); this.hand = true; this.run(ch, true); this.hand = false; return; } // «Отмена» посреди постановки
    const w = this.world, ch: Change[] = [];
    const data: Change[] = []; // данные блоков из схемы (предметы в контейнерах) — после блоков
    for (const [k, s] of list) { if (isV(k)) { data.push([k, null, s]); continue; } if (isB(k)) { const c = k.slice(2), b = this.bes.has(c) ? JSON.stringify(this.bes.get(c)) : null, a = s || null; if (a !== b) data.push([k, b, a]); continue; }
      const b = w.get(k) || null, a = s || null; if (a !== b) ch.push([k, b, a]); }
    ch.sort(([p], [q]) => { const a = P3(p), b = P3(q); return a[1] - b[1] || a[2] - b[2] || a[0] - b[0]; }); // воронки встают в очередь тиков, как при загрузке
    const given = new Set(data.map(([k]) => k)); ch.push(...data);
    for (const [k, , a] of [...ch]) if (!isX(k) && this.bes.has(k) && !keepsData(a) && !given.has('b:' + k)) ch.push(['b:' + k, JSON.stringify(this.bes.get(k)), null]);
    if (!ch.length && !part) return;
    for (const [k, , a] of ch) { if (isX(k)) this.setData(k, a); else this.put(k, a); }
    const keys = ch.filter(([k]) => !isX(k)).map(([k]) => k);
    this.fluids.seed(keys.filter(k => this.world.get(k)?.startsWith('minecraft:lava['))); // лаве — случайные тики (поджечь рядом), как при загрузке
    this.grow.touch(keys); this.wake();
    if (part?.[1]) { for (const c of ch) this.batch!.ch.push(c); if (part[1] === part[2] - 1) this.batch = null; return; }
    if (part && part[2] > 1) this.batch = { id: part[0], ch };
    this.hist.push(ch); if (this.hist.length > 300) this.hist.shift(); this.fut = [];
  }
  /** list: [ключ, состояние | null] — плюс пересчёт соединений заборов, стен, панелей, пар сундуков у соседей */
  edit(list: Cell[], raw?: boolean, items?: [string, Stack[] | Banner]) {
    const w = this.world, over = new Map<string, string | null>(list), get = (k: string) => over.has(k) ? over.get(k) || undefined : w.get(k);
    const touched = new Set<string>(), inn = raw ? new Set<string>() : this.quiet(list.map(([k]) => [k, w.get(k)]), over);
    for (const [k] of list) { touched.add(k); if (inn.has(k)) continue; const p = P(k); for (const d of Object.values(SIDES)) touched.add(K(p[0] + d[0], p[1], p[2] + d[1]));
      const below = K(p[0], p[1] - 1, p[2]); if (/_wall\b/.test(get(below) || '')) touched.add(below); } // стена под правкой: сверху сменился блок
    // провод по диагонали выше и ниже (поднимается по блоку) и под правкой (сверху появился блок — провод не идёт вверх) — тоже пересчитать
    for (const [k] of list) { if (inn.has(k)) continue; const p = P(k); for (const [a, b, c] of [[0, -1, 0], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1], [1, -1, 0], [-1, -1, 0], [0, -1, 1], [0, -1, -1]]) { const q = K(p[0] + a, p[1] + b, p[2] + c); if (get(q)?.startsWith('minecraft:redstone_wire')) touched.add(q); } }
    // нажали на провод (без пересчёта соседей): крест → точка, но провод с соседями остаётся крестом (getConnectionState)
    if (raw) for (const [k, s] of list) if (s?.startsWith('minecraft:redstone_wire')) { const p = P(k); over.set(k, wireState(s, (a, b, d) => get(K(p[0] + a, p[1] + b, p[2] + d)), this.env.full, false)); }
    // рельс поставлен (другой блок был) — форма по соседям и соседние рельсы поворачиваются к нему (BaseRailBlock.onPlace → RailState.place)
    if (!raw) for (const [k, st] of list) { if (!st || !isRail(st) || inn.has(k) || B.parse(w.get(k) || 'minecraft:air').name === B.parse(st).name) continue;
      placeRail((x, y, z) => get(K(x, y, z)), (x, y, z, v) => { const q = K(x, y, z); over.set(q, v); touched.add(q); }, P(k) as [number, number, number], this.rules.redstone && this.red.hasNeighborSignal(...P(k) as [number, number, number])); }
    if (!raw) for (const k of touched) {
      const s = get(k); if (!s || inn.has(k)) continue;
      const p = P(k), nb: Record<string, string | undefined> = {};
      for (const [n, d] of Object.entries(SIDES)) nb[n] = get(K(p[0] + d[0], p[1], p[2] + d[1]));
      nb.up = get(K(p[0], p[1] + 1, p[2])); // стене — блок сверху (высокая сторона, столбик)
      let c = B.connect(s, nb);
      if ((/chest$/.test(c) || c.includes('chest[')) && !c.startsWith('minecraft:ender_chest')) { // пара сундуков: смотрим и пару партнёра, чтобы третий сундук не цеплялся
        c = B.chestPair(c, nb);
        const pt = B.parse(c).props.type;
        if (pt !== 'single') { const d = SIDES[({ left: { north: 'east', east: 'south', south: 'west', west: 'north' }, right: { north: 'west', east: 'north', south: 'east', west: 'south' } } as any)[pt][B.parse(c).props.facing]];
          const pk = K(p[0] + d[0], p[1], p[2] + d[1]), ps = get(pk); if (ps) { const want = B.str(B.parse(ps).name, { ...B.parse(ps).props, type: pt === 'left' ? 'right' : 'left' }); if (want !== ps) { over.set(pk, want); touched.add(pk); } } }
      }
      // нить у соседа правки: как TripWireBlock.updateShape — меняется только сторона к тому, что сменилось; остальные — как были
      if (c.startsWith('minecraft:tripwire[') && !list.some(([q]) => q === k)) { const cp = B.parse(c).props, sp = B.parse(s).props, np: Record<string, string> = { ...sp };
        for (const [n, d] of Object.entries(SIDES)) if (over.has(K(p[0] + d[0], p[1], p[2] + d[1]))) np[n] = cp[n];
        c = B.str(B.parse(s).name, np); }
      if (c.startsWith('minecraft:redstone_wire')) { const was = w.get(k); c = wireState(c, (a, b, d) => get(K(p[0] + a, p[1] + b, p[2] + d)), this.env.full, !was?.startsWith('minecraft:redstone_wire')); } // провод: линии к соседям (как в игре)
      if (c !== s) { over.set(k, c); // поменялся — соседи узнают (форма передаётся дальше: стена над стеной, ряд заборов), не дальше 512 клеток
        if (touched.size < 4096) { for (const d of Object.values(SIDES)) touched.add(K(p[0] + d[0], p[1], p[2] + d[1])); const below = K(p[0], p[1] - 1, p[2]); if (/_wall\b/.test(get(below) || '')) touched.add(below); } }
    }
    const ch: Change[] = [];
    for (const k of touched) { const b = w.get(k) || null, a = get(k) || null; if (a !== b) ch.push([k, b, a]); }
    if (items && ch.some(([k]) => k === items[0])) { const b = this.bes.get(items[0]); ch.push(['b:' + items[0], b ? JSON.stringify(b) : null, JSON.stringify(Array.isArray(items[1]) ? { Items: items[1] } : items[1])]); } // шалкер поставлен с содержимым — тем же шагом отмены
    this.hint = inn.size ? inn : null; try { this.apply(ch); } finally { this.hint = null; }
  }

  // ─── ОПОРА (support.ts) ────────────────────────────────────────────────
  // от изменённых клеток — они сами и соседи; сломалось или поменялось (у лианы отпала грань) — проверяем и его соседей
  private loose(keys: string[], get: (k: string) => string | undefined, put: (k: string, s: string | null) => void) {
    let front = keys, top = -1;
    for (let round = 0; front.length && round < 64; round++) {
      const next: string[] = [], seen = new Set<string>();
      for (const k of front) { const [x, y, z] = P(k);
        for (const q of [k, K(x, y + 1, z), K(x, y - 1, z), K(x + 1, y, z), K(x - 1, y, z), K(x, y, z + 1), K(x, y, z - 1)]) {
          if (seen.has(q)) continue; seen.add(q);
          const s = get(q); if (!s || !needsSupport(s) || q === k && s.startsWith('minecraft:nether_portal')) continue; // портал смотрит на рамку, только когда сменился сосед
          const [qx, qy, qz] = P(q); if (top < 0) top = this.world.maxY() + 1 - this.world.min; // грибам — до какой высоты смотреть небо
          const ns = settleSupport(s, (dx, dy, dz) => get(K(qx + dx, qy + dy, qz + dz)), qy - this.world.min, top); if (ns === s) continue;
          if (!ns) { this.broke(qx, qy, qz, s); this.dropLoot(qx, qy, qz, s, get); } // Block.updateOrDestroy → destroyBlock: без опоры — роняет добычу
          put(q, !ns && s.includes('waterlogged=true') ? 'minecraft:water[level=0]' : ns); next.push(q); // была вода — остаётся
        } }
      front = next;
    }
  }
  /** поставить огонь, если держится; в рамке из обсидиана — портал. Раньше огонь от огнива не заводил своего тика: не разгорался и не гас */
  private setFire(x: number, y: number, z: number) { const f = this.fluids.placeFire(x, y, z); if (!f) return; if (!this.fluids.gate(x, y, z)) { this.level.setBlock(x, y, z, this.level.id(f), 11); this.fluids.fireUpdate(x, y, z, f); } this.wake(); }
  // течение и огонь меняют мир сами (без истории) — то, что держалось на смытом или сгоревшем, ломается так же
  private looseAfterFluids(keys: string[]) {
    const ch: string[] = [];
    this.loose(keys, k => this.world.get(k), (k, s) => { this.put(k, s); ch.push(k); });
    if (ch.length) this.fluids.touch(ch); // освободилось место — жидкость может туда потечь
  }
  private unhinge(ch: Change[]) {
    const w = this.world, after = new Map<string, string | null>(ch.map(([k, , a]) => [k, a])), get = (k: string) => after.has(k) ? after.get(k) || undefined : w.get(k);
    const out = [...ch];
    // без опоры ломается (фонарь, факел, кнопка, табличка, рельсы, растения…) и не ставится линией, кистью
    const ks = out.map(([k]) => k), inn = this.hint ?? this.quiet(out.map(([k, b]) => [k, b]), after);
    this.loose(inn.size ? ks.filter(k => !inn.has(k)) : ks, get, (q, ns) => { const i = out.findIndex(([kk]) => kk === q); if (i >= 0) out[i] = [q, out[i][1], ns]; else out.push([q, w.get(q) || null, ns]); after.set(q, ns); });
    return out.filter(([, b, a]) => (b || null) !== (a || null));
  }
  // рамки и картины, у которых пропала стена или в чью клетку поставили блок, отваливаются (как HangingEntity.survives)
  private unhang(ch: Change[]): Change[] {
    if (!this.ents.size) return [];
    const after = new Map<string, string | null>(ch.filter(([k]) => !isX(k)).map(([k, , a]) => [k, a]));
    if (!after.size) return [];
    const get = (c: number[]) => { const k = c.join(','); return after.has(k) ? after.get(k) || undefined : this.world.get(k); }, vs = this.env.variants(), out: Change[] = [];
    const gone = new Set(ch.filter(([k, , a]) => isE(k) && !a).map(([k]) => k));
    for (const [id, e] of this.ents) {
      if (gone.has('e:' + id) || ![...cells(e, vs), ...supports(e, vs)].some(c => after.has(c.join(',')))) continue;
      if (!survives(e, c => { const s = get(c); return !!s && !free(s); }, c => { const s = get(c); return !s || free(s); }, vs, this.world.min)) { out.push(['e:' + id, JSON.stringify(e), null]); if (this.rules.drops) { const { at, items } = spill(e, true); for (const it of items) this.items.spawn(at[0], at[1], at[2], it); } }
    }
    return out;
  }
  // ─── ПАДЕНИЕ (entity/falling.ts) ──────────────────────────────────────
  /** клетки сменились: сыпучий блок в них (FallingBlock.onPlace) и рядом (updateShape) — тик через 2; сухой бетон у воды — застывает
   *  (ConcretePowderBlock.updateShape) */
  private fallTouch(keys: Iterable<string>) {
    const seen = new Set<string>();
    for (const k of keys) { const [x, y, z] = P(k); for (const [a, b, c] of [[0, 0, 0], [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
      const X = x + a, Y = y + b, Z = z + c, q = K(X, Y, Z); if (seen.has(q)) continue; seen.add(q); const s = this.world.at(X, Y, Z); if (!falls(s)) continue;
      if (/_concrete_powder\b/.test(s!) && this.falling.touchesWater(X, Y, Z)) { this.red.setQuietAt(X, Y, Z, hardened(s!)); continue; }
      this.red.scheduleAt(X, Y, Z, fallDelay(s)); } }
  }
  /** коробка сущности задевает форму блока, в которой она «внутри» (getEntityInsideCollisionShape): нить — её форма; плита — вся клетка */
  /** нить: getEntityInsideCollisionShape — её форма; «внутри», если коробка на пути from→to её задела (collidedWithShapeMovingFrom) */
  private touches(e: SimEnt, x: number, y: number, z: number, s: string, from?: number[], to?: number[]) {
    if (!s.startsWith('minecraft:tripwire[')) return true;
    const b = /attached=true/.test(s) ? [x, y + 1 / 16, z, x + 1, y + 2.5 / 16, z + 1] : [x, y, z, x + 1, y + .5, z + 1];
    if (from && to) return sweptHits(e, from, to, b);
    const a = box(e); return a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2];
  }
  /** правило fire_spread_radius_around_player (canSpreadFireAround): −1 — везде; 128, как по умолчанию, у нас дальше живых кусков — не проверяем */
  private fireReach() { const r = +this.rule('fire_spread_radius_around_player'); return r < 0 || r >= 128 ? null : (x: number, y: number, z: number) => { const p = this.hero(); return !!p && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < r * r; }; }
  /** Block.dropResources: таблица добычи блока → предметы на земле (popResource: центр ± 0.25, задержка подбора 10).
   *  Случайное добычи — лентой из записи игры (сверка со сценой), иначе своё */
  private dropLoot(x: number, y: number, z: number, s: string, get = (k: string) => this.world.get(k)) {
    for (const it of this.loot(x, y, z, s, get)) this.pop(x, y, z, it);
    if (this.rules.drops) this.infest(x, y, z, s); this.empty(x, y, z, s);
  }
  /** мобы, что задевают клетку, — в порядке игры */
  private mobsIn(x: number, y: number, z: number) { return this.entitiesIn([x, y, z, x + 1, y + 1, z + 1]).filter(e => e.kind === 'mob' && !e.removed) as Mob[]; }
  /** что лежит в блоке и высыпается, когда его не стало (предмет подозрительного песка — нет) */
  private held(k: string, s: string): Item[] {
    const d = this.bes.get(k) as Record<string, unknown> | undefined; if (!d || /shulker_box\b/.test(s)) return []; // шалкер уносит содержимое с собой (loot)
    return ([...(d.Items as Item[] ?? []), d.RecordItem as Item, d.Book as Item, /^minecraft:decorated_pot\b/.test(s) ? d.item as Item : null] as (Item | null)[]).flatMap(it => it?.id && (it.count ?? 1) > 0 ? [{ id: it.id, count: it.count ?? 1, ...(it.components !== undefined ? { components: it.components } : {}) } as Item] : []);
  }
  /** BlockEntity.preRemoveSideEffects: сломал взрыв, поршень, вода — содержимое высыпается, печь отдаёт опыт; данные клетки стираются */
  private empty(x: number, y: number, z: number, s: string) {
    if (!this.rules.drops) return; const k = K(x, y, z), n = nmOf(s), R = this.env.random || Math.random;
    for (const it of this.held(k, s)) {
      if (n === 'lectern') { const [a, b] = SIDES[/facing=(\w+)/.exec(s)![1]]; this.items.spawn(x + .5 + .25 * a, y + 1, z + .5 + .25 * b, it, undefined, 10); this.wake(); }
      else if (n === 'jukebox') { this.items.spawn(x + .5 + (R() - .5) * .7, y + 1.01, z + .5 + (R() - .5) * .7, it, undefined, 10); this.wake(); }
      else this.hop.env.spill!(x, y, z, it);
    }
    if (/^(furnace|smoker|blast_furnace)$/.test(n)) for (const v of this.hop.furnaceXp(k, n, R)) if (v > 0) { this.xp.award(x + .5, y + .5, z + .5, v); this.wake(); }
    const d = this.bes.get(k) as object | undefined; if (d && ('Items' in d || 'RecordItem' in d || 'Book' in d || n === 'decorated_pot')) this.setBe(k, null);
  }
  /** InfestedBlock.spawnAfterBreak: из сломанного заражённого блока вылезает чешуйница */
  private infest(x: number, y: number, z: number, s: string) { if (/^minecraft:infested_/.test(s)) { this.mobs.born('silverfish', x + .5, y, z + .5); this.wake(); } }
  /** Block.popResource: центр ± 0.25 (по высоте — минус полпредмета), задержка подбора 10 */
  private pop(x: number, y: number, z: number, it: Item) {
    const R = this.env.random || Math.random;
    this.items.spawn(x + .5 + R() * .5 - .25, y + .5 + R() * .5 - .25 - .125, z + .5 + R() * .5 - .25, it, undefined, 10); this.wake();
  }
  /** случайное для LootContext в точке (добыча, компостер): лента ['loot', x, y, z] из записи игры, иначе своё */
  private lootRnd(x: number, y: number, z: number, what = 'loot') {
    const R = this.env.random || Math.random, tapes = this.grow.tapes;
    const ti = tapes ? tapes.findIndex(t => t[0] === what && t[1] === x && t[2] === y && t[3] === z) : -1, tape: [string, number][] | null = ti >= 0 ? [...tapes!.splice(ti, 1)[0][4]] : null;
    return { int: (n: number) => tape?.length ? tape.shift()![1] : Math.floor(R() * n), float: () => tape?.length ? tape.shift()![1] : Math.fround(R()), double: () => tape?.length ? tape.shift()![1] : R() };
  }
  /** игрок сломал в выживании (ServerPlayerGameMode.destroyBlock): добыча, если предмет годен (hasCorrectToolForDrops), и всё, что лежало в контейнере
   *  (Containers.dropContents); шалкер уносит содержимое с собой (loot) */
  private dig(cells: Cell[], tool: string | null, charms?: Levels) { const silk = !!charms?.silk_touch;
    for (const [k, to] of cells) if (!to) { const [x, y, z] = P3(k); this.hop.heart(x, y, z)?.smash(); } // CreakingHeartBlock.playerWillDestroy
    if (tool === null) { // творческий: добычи нет, но шалкер с вещами выпадает целиком (ShulkerBoxBlock.playerWillDestroy) — ровно из середины
      const boxes = cells.flatMap(([k, to]) => { const s = this.world.get(k), c = !to && /shulker_box\b/.test(s ?? '') && packItems((this.bes.get(k) as Container | undefined)?.Items); return c ? [[P3(k), { id: B.parse(s!).name.replace(/^(minecraft:)?/, 'minecraft:'), count: 1, components: c }] as [number[], Item]] : []; });
      this.edit(cells); for (const [[x, y, z], it] of boxes) { this.items.spawn(x + .5, y + .5, z + .5, it, undefined, 10); this.wake(); } return;
    }
    if (silk) for (const [k, to] of cells) if (!to && /^minecraft:bee_nest\b/.test(this.world.get(k) ?? '')) this.feat('bee_nest_destroyed', { name: 'bee_nest', n: (this.bes.get(k) as { bees?: unknown[] } | undefined)?.bees?.length ?? 0, item: { id: 'minecraft:' + tool, count: 1, components: { 'minecraft:enchantments': { 'minecraft:silk_touch': 1 } } } });
    const out: [number, number, number, Item][] = [], bugs: [number, number, number, string][] = [], R = this.env.random || Math.random; let xp: [string, number][] = [];
    for (const [k, to] of cells) { const b0 = nmOf(this.world.get(k)); if (!to && !silk && correctTool(tool, this.world.get(k) ?? '')) xp.push([k, oreXp(b0, R)]); if (!to && b0 === 'creaking_heart' && /natural=true/.test(this.world.get(k)!)) xp.push([k, 20 + Math.floor(R() * 5)]); if (!to && /^(furnace|smoker|blast_furnace)$/.test(b0)) for (const n of this.hop.furnaceXp(k, b0, R)) xp.push([k, n]);
      const s = this.world.get(k); if (to || !s) continue; const [x, y, z] = P3(k); if (!silk) bugs.push([x, y, z, s]); if (correctTool(tool, s)) for (const it of this.loot(x, y, z, s, undefined, undefined, tool, charms)) out.push([x, y, z, it]);
      for (const it of this.held(k, s)) out.push([x, y, z, it]); }
    const hives = cells.flatMap(([k, to]) => { const s = this.world.get(k), own = this.hop.entry(k)?.own; return !to && !silk && /^minecraft:(beehive|bee_nest)\[/.test(s ?? '') && own ? [[P3(k), s, own] as const] : []; });
    cells = cells.map(([k, to]) => { const s = this.world.get(k); return !to && EGGS.test(s ?? '') ? [k, fewer(s!)] : !to && !silk && nmOf(s) === 'ice' && this.thaws(k) ? [k, 'minecraft:water[level=0]'] : [k, to]; }); // яйца черепахи ломаются по одному (playerDestroy); лёд становится водой
    this.edit(cells); for (const [[x, y, z], s, own] of hives) { this.roused(this.hop.evict(x, y, z, s, own), smoky((a, b, c) => this.world.at(a, b, c), x, y, z)); this.enrage(x, y, z); } for (const b of bugs) this.infest(...b); for (const [x, y, z, it] of out) this.pop(x, y, z, it); for (const [k, n] of xp) if (n > 0) { const [x, y, z] = P3(k); this.xp.award(x + .5, y + .5, z + .5, n); } // Block.popExperience
  }
  /** IceBlock.playerDestroy: снизу что-то твёрдое или жидкость и не Незер */
  /** вода здесь испаряется: Незер или его биом в редакторе */ private arid = (x: number, y: number, z: number) => this.hell || NETHER.test(this.world.biomeAt(x, y, z));
  private thaws(k: string) { const [x, y, z] = P3(k), s = this.world.at(x, y - 1, z); return !this.arid(x, y, z) && !!s && (!DRY.has(nmOf(s)) || /^minecraft:(water|lava)\b/.test(s)); }
  /** табличка: предметом или текстом из окна — той стороне, что перед игроком; отменяется, как постановка */
  private sign(x: number, y: number, z: number, item: string, from: [number, number], lines?: string[]) {
    const s = this.world.at(x, y, z), k = K(x, y, z); if (!isSign(s)) return; const d = this.bes.get(k) as Sign | undefined, face = faceOf(s, x, z, ...from), p = lines ? null : press(s, d, item, face);
    if (p?.sound) this.snd(x + .5, y + .5, z + .5, p.sound); const to = lines ? write(d, face, lines) : p?.to; if (to === undefined) return;
    this.hand = true; this.apply([['b:' + k, d ? JSON.stringify(d) : null, to ? JSON.stringify(to) : null]]); this.hand = false; if (p) this.noise('block_change', [x + .5, y + .5, z + .5], this.hero(), s);
  }
  /** скрипун, который подходит */
  private creak(ok: (e: Mob) => boolean) { return (this.sim.find(e => e.kind === 'mob' && (e as Mob).type === 'creaking' && !e.removed && ok(e as Mob)) as Mob | undefined) ?? null; }
  // ─── СУНДУКИ для медного голема ───
  /** в порядке игры: по кускам 16×16 (сначала x). ponytail: внутри куска порядок свой — важно только при равном расстоянии */
  private chestsIn(a: number[], b: number[]) {
    const w = this.world, ids = new Set<number>(); w.pal.forEach((s, i) => { if (i && w.cnt[i] > 0 && /chest\[/.test(s) && CHESTS.test(nmOf(s))) ids.add(i); }); const l: number[][] = []; if (!ids.size) return l;
    for (let cz = a[2] >> 4; cz <= b[2] >> 4; cz++) for (let cx = a[0] >> 4; cx <= b[0] >> 4; cx++) for (let y = Math.max(0, a[1]); y <= b[1]; y++) for (let z = Math.max(a[2], cz * 16); z <= Math.min(b[2], cz * 16 + 15); z++) for (let x = Math.max(a[0], cx * 16); x <= Math.min(b[0], cx * 16 + 15); x++) if (ids.has(w.idAt(x, y, z))) l.push([x, y, z]);
    return l;
  }
  /** ChestBlock.isChestBlockedAt: сверху проводящий блок или сидит кошка */
  private lidStuck([x, y, z]: number[]) { return this.red.conductorAt(x, y + 1, z) || this.entitiesIn([x, y + 1, z, x + 1, y + 2, z + 1]).some(e => e.kind === 'mob' && (e as Mob).type === 'cat' && !!(e as Mob).sit); }
  private chestAt([x, y, z]: number[]): Chest | null {
    const c = this.hop.containerAt(x, y, z); if (!c || !CHESTS.test(c.parts[0].block) || c.parts.some(p => this.lidStuck([p.x, p.y, p.z]))) return null; const h = this.hop, own = c.parts.find(p => p.x === x && p.z === z)!;
    const set = (i: number, it: Item | null) => { const p = c.parts[i < c.parts[0].size ? 0 : 1]; h.set(p, i % 27, it); };
    return {
      cells: [own, ...c.parts.filter(p => p !== own)].map(p => [p.x, p.y, p.z]), empty: () => h.isEmpty(c), has: id => { for (let i = 0; i < c.size; i++) if (h.item(c, i)?.id === id) return true; return false; },
      take: n => { for (let i = 0; i < c.size; i++) { const it = h.item(c, i); if (!it) continue; const k = Math.min(n, it.count), { Slot: _, ...one } = it as Item & { Slot?: number }; set(i, it.count > k ? { ...it, count: it.count - k } : null); return { ...one, count: k }; } return null; },
      put: it => { // addItemsToContainer: в первый пустой слот или к такому же
        let n = it.count; for (let i = 0; i < c.size; i++) { const q = h.item(c, i); if (!q) { set(i, { ...it, count: n }); return null; } const max = Math.min(99, maxStack(q.id)); if (q.id !== it.id || JSON.stringify(q.components ?? null) !== JSON.stringify(it.components ?? null) || q.count >= max) continue; const k = Math.min(max - q.count, n); set(i, { ...q, count: q.count + k }); n -= k; if (n <= 0) return null; } return { ...it, count: n };
      },
      lid: open => { for (const p of c.parts) { const k = K(p.x, p.y, p.z), n = (this.hauls.get(k) ?? 0) + (open ? 1 : -1); if (n > 0) this.hauls.set(k, n); else this.hauls.delete(k); this.reopen(p.x, p.y, p.z); } for (const p of c.parts) this.fx.push(['lid', p.x, p.y, p.z, open ? 1 : 0]); const [p, q] = c.parts, o = open ? 'open' : 'close'; this.snd((p.x + (q ?? p).x) / 2 + .5, y + .5, (p.z + (q ?? p).z) / 2 + .5, /copper_chest$/.test(p.block) ? `block.copper_chest${/(weathered|oxidized)_/.exec(p.block)?.[1].replace(/^/, '_') ?? ''}.${o}` : 'block.chest.' + o, .5, .9 + (this.env.random || Math.random)() * .1); },
    };
  }
  // ─── ПЧЁЛЫ (BeehiveBlock) ──────────────────────────────────────────────
  /** гнездо на выросшем дереве — с двумя-тремя пчёлами (BeehiveDecorator) */
  private swarm() { const R = this.env.random || Math.random; return JSON.stringify({ bees: Array.from({ length: 2 + Math.floor(R() * 2) }, () => ({ entity_data: { id: 'minecraft:bee' }, ticks_in_hive: Math.floor(R() * 599), min_ticks_in_hive: 600 })) }); }
  /** angerNearbyBees: пчёлы рядом злятся на игрока, если он тоже рядом */
  private enrage(x: number, y: number, z: number) { const b = [x - 8, y - 6, z - 8, x + 9, y + 7, z + 9]; if (this.mobs.ghost || !this.hitsPlayer(b).length) return; for (const e of this.entitiesIn(b)) if (e.kind === 'mob' && (e as Mob).type === 'bee') { const q = this.mobs.brain(e as Mob); if (!q.enemy()) q.foe = -1; } }
  /** вылетевшие ближе 4 блоков злятся на того, кто потревожил; в дыму — нет, но 20 секунд не возвращаются */
  private roused(l: { id: number, x: number, y: number, z: number }[], calm: boolean) { const h = this.hero(); if (h) for (const o of l) if ((h.x - o.x) ** 2 + (h.y - o.y) ** 2 + (h.z - o.z) ** 2 <= 16) { const e = this.sim.find(e => e.id === o.id) as Mob; if (calm) memOf(e).out = 400; else this.mobs.brain(e).foe = -1; } }
  /** полный улей: ножницы — три куска сот, бутылка — мёд (её меняет клиент или раздатчик); без дыма пчёлы злятся. Ответ — был ли мёд */
  /** взмах кистью по подозрительному песку или гравию (BrushableBlockEntity.brush, brushingCompleted) */
  private brushAt(x: number, y: number, z: number, side: Dir) {
    const s = this.world.at(x, y, z), k = K(x, y, z), R = this.env.random || Math.random; if (!s || !brushable(s)) return; const d = this.bes.get(k) as Find | undefined, was = d?.hit_direction, from = DIRS[was ?? DIRS.indexOf(side)]; if (d && 'from' in d) this.feat('player_generates_container_loot', { name: String(d.from) });
    if (was === undefined) this.setBe(k, { ...d, hit_direction: DIRS.indexOf(side) });
    if (brush(this.red, x, y, z)) {
      const it = found(d), [a, b, c] = D[from]; if (it) { const n = it.count ?? 1; this.items.spawn(x + a + .5, y + b + .625, z + c + .5, { id: it.id, count: Math.min(n, 10 + Math.floor(R() * 21)), ...(it.components !== undefined ? { components: it.components } : {}) }, [0, 0, 0]); }
      const what = s.includes('gravel') ? 'gravel' : 'sand'; this.fx.push(['swept', x, y, z, s]); this.setBe(k, null); this.red.setBlockAndUpdate(x, y, z, 'minecraft:' + what); this.red.schedule(k, 2); this.send({ t: 'mobUsed', what: 'swept', id: -1 });
    }
    this.afterSim(this.red.take()); this.wake();
  }
  private setBe(k: string, v: unknown) { if (v) this.bes.set(k, v as any); else this.bes.delete(k); this.dataOut.set('b:' + k, v ? JSON.stringify(v) : null); }
  /** рассадник испытаний и хранилище (block/entity/trial.ts) */
  private trialEnv(): TrialEnv {
    const w = this.world, CLEAR = /(^|:|_)(glass|copper_grate)\b/; let eyes: Shots | undefined; // луч «на вид»: стекло и решётка насквозь (TransparentBlock.getVisualShape)
    const clip = (a: number[], b: number[]) => (eyes ??= Object.create(this.xp, { env: { value: { ...this.xp.env, get: (x: number, y: number, z: number) => { const s = w.at(x, y, z); return s && CLEAR.test(s) ? undefined : s; } } } }) as Shots).clip(a, b);
    const mob = (id: number) => this.sim.find(e => e.id === id && e.kind === 'mob' && !e.removed) as Mob | undefined, mid = (x: number, y: number, z: number) => [x + .5, y + .5, z + .5], fx = (...f: Fx) => { this.fx.push(f); this.wake(); };
    const sees = (from: number[], to: number[]) => { const h = clip(from, to); return !h || [4, 5, 6].every((i, j) => h[i] === Math.floor(to[j])); };
    const loot: TrialEnv['loot'] = (table, x, y, z, seed) => { const own = seed === undefined || this.mobs.replay ? this.lootRnd(x, y, z) : new GameRandom(BigInt.asIntN(64, seed)), t = tableOf(table); return t ? rollLoot(t, { name: '', props: {}, rnd: own, at: () => undefined, more: outfitted(own) }) : []; };
    return { clear: sees, loot, fit: (t, at, d) => HOSTILE.test(t) || allowed(t, { ...this.mobs.spot(at.map(Math.floor)), block: 15, raw: 15 }, d), // checkSpawnRules с причиной TRIAL_SPAWNER: темнота не нужна
      seed: () => this.wildSeed, calm: () => this.guard?.diff === 0 || !this.rule('spawner_blocks_work') || !this.rule('spawn_mobs'),
      dice: (x, y, z) => this.lootRnd(x, y, z, 'trial'),
      here: (x, y, z, r, seen, any) => { const p = this.hero(), g = this.guard; if (!p || !g || g.dead || !any && g.inv) return false; const c = [p.x, p.y, p.z].map(Math.floor); return (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2 < r * r && (!seen || sees([p.x, p.y + g.eye, p.z], mid(x, y, z))); },
      omen: () => { const g = this.guard!, p = this.hero()!, bad = g.omen?.[0] ?? 0; if (!bad && !g.fx?.includes('trial_omen')) return false; if (bad && !g.fx?.includes('trial_omen')) { this.send({ t: 'effect', id: 'bad_omen', ticks: 0 }); this.send({ t: 'effect', id: 'trial_omen', ticks: 18000 * bad, amp: 0 }); g.omen = [0, g.omen![1], g.omen![2]]; (g.fx ??= []).push('trial_omen'); } fx('trial', 3020, Math.floor(p.x), Math.floor(p.y + g.eye), Math.floor(p.z), 0); return true; },
      born: ({ entity: { id, Pos: _, ...tags }, equipment }, at, yaw) => {
        const e = this.mobs.hatch(bareId(id), at, yaw, !Object.keys(tags).length), k = MOBS[e.type]; e.keep = true; if (tags.IsBaby) this.mobs.setAge(e, -1); if (tags.Size !== undefined && /^(slime|magma_cube)$/.test(e.type)) setSize(e, Number(tags.Size) + 1, k, this.mobs.brain(e), this.mobs.replay ? 0 : (this.env.random || Math.random)() * 360);
        if (equipment) { const lent: number[] = []; for (const it of loot(equipment.loot_table, ...at.map(Math.floor) as [number, number, number])) { const s = placeOf(it.id); if (lent.includes(s)) continue; lent.push(s); if (s < 0) e.tool = it; else (e.worn ??= [null, null, null, null])[s] = it; } e.lent = lent; } // EquipmentUser.equip
        this.noise('entity_place', at, e); this.wake(); return e.id; },
      where: id => { const e = mob(id); return e ? e.hp > 0 ? [e.x, e.y, e.z] : null : this.waiting.some(q => q.id === id) ? [] : null; },
      banish: id => { const e = mob(id); if (!e) return; for (const s of e.sure ?? []) { const it = s < 0 ? e.tool : e.worn?.[s]; if (it) this.items.drop(e.x, e.y, e.z, it); } this.mobs.remove(e); },
      over: (at, r, ids, d) => { const g = this.guard, p = this.hero(), near = (e: { x: number, y: number, z: number }) => (e.x - at[0]) ** 2 + (e.y - at[1]) ** 2 + (e.z - at[2]) ** 2 <= r * r; if (!p || !g || g.inv || g.dead || !near(p)) return null; // без игрока рядом — ничего
        if (d().int(2) !== 1) return { at: [p.x, p.y, p.z], h: p.tall ?? 1.8 }; const l = ids.map(mob).filter(e => e && e.hp > 0 && near(e)) as Mob[]; if (!l.length) return null; const e = l.length > 1 ? l[d().int(l.length)] : l[0]; return { at: [e.x, e.y, e.z], h: e.tall! }; },
      up: (a, b) => { const h = clip(a, b); return h ? h.slice(4, 7) : b.map(Math.floor); },
      fall: (it, at) => { const id = bareId(it.id); if (/^(arrow|tipped_arrow|spectral_arrow|fire_charge|wind_charge|lingering_potion|splash_potion|snowball|egg|experience_bottle)$/.test(id)) { this.xp.dispense(0, 0, 0, [0, -1, 0], id === 'fire_charge' ? 'small_fireball' : id, it.components, at); if (/_charge$/.test(id)) this.snd(at[0], at[1], at[2], id === 'fire_charge' ? 'entity.blaze.shoot' : 'entity.wind_charge.throw', id === 'fire_charge' ? 2 : .5, 1); } else this.items.drop(at[0], at[1], at[2], it); this.noise('entity_place', at, null); this.wake(); },
      event: (e, x, y, z, n) => fx('trial', e, x, y, z, n), sound: (x, y, z, ev, vol, pitch) => this.snd(x, y, z, 'block.' + (ev.startsWith('vault.') ? ev : 'trial_spawner.' + ev), vol, pitch),
      hang: (at, it, n) => fx('hang', at[0], at[1], at[2], it, n), wait: (x, y, z, n) => fx('nestWait', x, y, z, n), show: (x, y, z, it, on) => fx('vault', x, y, z, it, on) };
  }
  /** нажал на компостер (слой — с шансом; готов — костная мука сверху) или собрал ягоды (ComposterBlock, SweetBerryBushBlock, CaveVines.use) */
  private touch(x: number, y: number, z: number, item: string, comps?: Record<string, unknown>) {
    const s = this.world.at(x, y, z), did = s && touch(s, item, comps, fluidOf(this.world.at(x, y + 1, z))?.t === 'water', this.bes.get(K(x, y, z))); if (!s || !did) return; const { name: n, props: p } = B.parse(s), R = this.env.random || Math.random;
    if (n === 'composter') {
      if (p.level === '8') this.unload(x, y, z);
      else if (p.level !== '7') { compost(this.hop, { x, y, z }, { id: 'minecraft:' + item, count: 1 }); this.filled(x, y, z, this.world.at(x, y, z) !== s); }
    } else if (n.endsWith('cauldron')) { if (did.sound) this.snd(x + .5, y + .5, z + .5, did.sound); if (did.to) this.red.setBlockAndUpdate(x, y, z, did.to); }
    else if (n === 'end_portal_frame') { // EnderEyeItem.useOn
      this.level.setBlock(x, y, z, this.level.id(s.replace('eye=false', 'eye=true')), 2); this.red.dataChanged(x, y, z); this.fx.push(['socket', x, y, z]); const gate = opened((a, b, c) => this.world.at(a, b, c), [x, y, z]);
      if (gate) { for (const q of gate) { this.level.destroyBlock(...q, true); this.level.setBlock(...q, this.level.id('minecraft:end_portal'), 2); }
        const h = this.hero() ?? { x: x + .5, y, z: z + .5 }, [a, b, c] = gate[4], d = [a + .5 - h.x, b - h.y, c + .5 - h.z], l = Math.hypot(...d) || 1; this.snd(h.x + d[0] / l * 2, h.y + 1 + d[1] / l * 2, h.z + d[2] / l * 2, 'block.end_portal.spawn'); } /* 1038: слышно всюду */ }
    else if (n === 'vault') this.hop.key(x, y, z, { id: 'minecraft:' + item, count: 64, ...(comps ? { components: comps } : {}) }); // хватает ли — уже проверил клиент
    else if (/campfire$/.test(n)) this.hop.roast(x, y, z, { id: 'minecraft:' + item, count: 1, ...(comps ? { components: comps } : {}) });
    else if (n === 'sweet_berry_bush') {
      if (p.age === '3') this.pop(x, y, z, { id: 'minecraft:sweet_berries', count: 1 }); this.pop(x, y, z, { id: 'minecraft:sweet_berries', count: 1 + this.lootRnd(x, y, z).int(2) });
      this.snd(x + .5, y + .5, z + .5, 'block.sweet_berry_bush.pick_berries', 1, .8 + R() * .4); this.red.setQuietAt(x, y, z, B.str(n, { ...p, age: '1' }));
    } else { this.pop(x, y, z, { id: 'minecraft:glow_berries', count: 1 }); this.snd(x + .5, y + .5, z + .5, 'block.cave_vines.pick_berries', 1, .8 + R() * .4); this.red.setQuietAt(x, y, z, B.str(n, { ...p, berries: 'false' })); }
    this.afterSim([K(x, y, z), ...this.red.take()]); this.wake();
  }
  /** FarmlandBlock.turnToBaseBlock: земля чуть выше грядки — кто стоял, поднимается */
  private trample(x: number, y: number, z: number) { for (const o of this.entitiesIn([x, y + .9375, z, x + 1, y + 1, z + 1])) if (o.y < y + 1) { o.y = o.yo = y + 1; o.xo = o.x; o.zo = o.z; o.path = []; } this.red.setBlockAndUpdate(x, y, z, 'minecraft:dirt'); this.wake(); }
  /** костная мука по клетке: выросло ли */
  private meal(x: number, y: number, z: number, own?: { int(n: number): number }) { const m = this.grow.bonemeal(x, y, z, own); if (!m) return false; this.snd(x + .5, y + .5, z + .5, 'item.bone_meal.use'); for (const [k, v] of m) { const [a, b, c] = P3(k); this.red.setBlockAndUpdate(a, b, c, v); } return true; }
  /** готовое из компостера — сверху (ComposterBlock.extractProduce) */
  private unload(x: number, y: number, z: number) { const R = this.env.random || Math.random, off = () => (R() - .5) * .7, { name, props } = B.parse(this.world.at(x, y, z)!); this.items.spawn(x + .5 + off(), y + 1.01, z + .5 + off(), { id: 'minecraft:bone_meal', count: 1 }, undefined, 10); this.red.setBlockAndUpdate(x, y, z, B.str(name, { ...props, level: '0' })); }
  /** засыпали в компостер: удача слышна от смены уровня */
  private filled(x: number, y: number, z: number, grew: boolean) { if (!grew) this.snd(x + .5, y + .5, z + .5, 'block.composter.fill'); this.fx.push(['bloom', x, y, z, Math.max(2, 1 + +B.parse(this.world.at(x, y, z)!).props.level * 2) / 16 + .03125]); }
  private harvest(x: number, y: number, z: number, item: string, hand: boolean) {
    if (!/^minecraft:(beehive|bee_nest)\[.*honey_level=5/.test(this.world.at(x, y, z) ?? '')) return false; const shears = item === 'shears', calm = hand && smoky((a, b, c) => this.world.at(a, b, c), x, y, z);
    if (shears) this.pop(x, y, z, { id: 'minecraft:honeycomb', count: 3 }); this.snd(x + .5, y + .5, z + .5, shears ? 'block.beehive.shear' : 'item.bottle.fill');
    if (hand && !calm && (this.hop.entry(K(x, y, z))?.own as { bees: unknown[] } | undefined)?.bees.length) this.enrage(x, y, z);
    const out = this.hop.drain(x, y, z, calm ? null : hand ? 'rush' : 'free'); if (hand && out) this.roused(out, false); this.wake(); return true;
  }
  /** урожай фермера выпадает и при выключенной добыче: иначе он губил бы посев — сажать нечего */
  private reaping = false;
  /** таблица добычи блока (взрыв силы explosion — с потерями) */
  private loot(x: number, y: number, z: number, s: string, get = (k: string) => this.world.get(k), explosion?: number, tool?: string, charms?: Levels): Item[] {
    if (!this.rules.drops && !this.reaping && tool === undefined) return [];
    const rnd = this.lootRnd(x, y, z), { name, props } = B.parse(s);
    const out = blockDrops({ name: name.replace(/^minecraft:/, ''), props, rnd, explosion, tool, charms, at: (a, b, c) => get(K(x + a, y + b, z + c)) });
    if (/shulker_box$/.test(name)) { const c = packItems((this.bes.get(K(x, y, z)) as Container | undefined)?.Items); if (c && out[0]) out[0] = { ...out[0], components: c }; } // copy_components: container
    if (charms?.silk_touch && isHive(s) && out[0]) { const o = this.hop.entry(K(x, y, z))?.own as Parameters<typeof packHive>[0] | undefined, d = o && packHive(o); out[0] = { ...out[0], components: { 'minecraft:block_state': { honey_level: props.honey_level ?? '0' }, ...(d?.bees ? { 'minecraft:bees': d.bees } : {}) } }; } // улей уносят с пчёлами и мёдом
    if (/_banner$/.test(name)) { const c = brokenBanner(this.bes.get(K(x, y, z)) as Banner | undefined); if (c && out[0]) out[0] = { ...out[0], components: c }; }
    return out;
  }
  /** тик сущностей по порядку (ServerLevel.tickNonPassenger: tickCount++, tick) */
  /** игрок «Прогулки» (коробка столкновения из клиента); null — нет */
  player: number[] | null = null;
  /** Entity.checkInsideBlocks для игрока: нить и плиты, которых коснулась коробка */
  /** decreaseEggs: одно яйцо черепахи разбилось */
  private crushEgg(x: number, y: number, z: number) {
    const s = this.world.at(x, y, z); if (!s || !EGGS.test(s)) return; this.snd(x + .5, y + .5, z + .5, 'entity.turtle.egg_break', .7, .9 + Math.random() * .2);
    const left = fewer(s); if (left) this.mobs.env.nibble(x, y, z, left); else { this.level.destroyBlock(x, y, z, false); this.wake(); }
  }
  /** игрок стоит на яйцах — 1 из 100 за тик, если не присел; спрыгнул на них — 1 из 3 */
  private stepPlayer() { const h = this.hero(), y = this.player![1]; if (!h || this.guard!.dead) return; this.hunted(); if (h.tall! > 1.6 && Math.abs(y - Math.round(y)) < 1e-6) this.graze(Math.floor(h.x), Math.round(y) - 1, Math.floor(h.z)); if (this.vibes.any && Math.abs(y - Math.floor(y) - .5) < 1e-3) this.stepOn(h, [h.x, y, h.z].map(Math.floor)); } // датчик и крикун — высотой в полблока
  private eggFrom = 0;
  private treadEggs() {
    const a = this.flesh; if (!a) return; const y = a[1], from = this.eggFrom; this.eggFrom = y; if (this.guard?.dead) return; const c = [Math.floor((a[0] + a[3]) / 2), Math.floor(y - .2), Math.floor((a[2] + a[5]) / 2)];
    if (Math.abs(y - c[1] - 7 / 16) > 1e-3 || !EGGS.test(this.world.at(c[0], c[1], c[2]) ?? '')) return; const R = this.env.random || Math.random;
    if (from > y + 1e-3 && R() < 1 / 3 || !((this.guard?.eye ?? 1.62) < 1.5) && R() < .01) this.crushEgg(c[0], c[1], c[2]);
  }
  private playerInside() {
    const a = this.flesh; if (!a || !this.rules.redstone) return;
    for (let x = Math.floor(a[0]); x <= Math.floor(a[3]); x++) for (let y = Math.floor(a[1]); y <= Math.floor(a[4]); y++) for (let z = Math.floor(a[2]); z <= Math.floor(a[5]); z++) {
      const s = this.world.get(K(x, y, z)); if (s?.startsWith('minecraft:big_dripleaf[')) { if (Math.abs(a[1] - (y + 15 / 16)) < 1e-4) this.red.entityInside(x, y, z, true); continue; } // стоит на листе (на земле — низ коробки на листе)
      if (!s || !/^minecraft:(tripwire\[|[a-z_]+_pressure_plate)/.test(s)) continue;
      if (s.startsWith('minecraft:tripwire[')) { const b = /attached=true/.test(s) ? [x, y + 1 / 16, z, x + 1, y + 2.5 / 16, z + 1] : [x, y, z, x + 1, y + .5, z + 1];
        if (!(a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2])) continue; }
      this.red.entityInside(x, y, z); }
  }
  /** Player.aiStep: всё в коробке игрока ±(1, 0.5, 1) — подбирает: предмет при pickupDelay 0 (творческий — просто исчезает), шар опыта — по одному раз в 2 тика */
  private xpDelay = 0;
  /** Player.causeExtraKnockback по неживому: толчок по взгляду и 0.1 вверх */
  /** булава с падения (MaceItem.hurtEnemy; падение гасит walk.ts): стоящих рядом отбрасывает — с 5 блоков вдвое; «Порыв ветра» подбрасывает бьющего */
  private smash(e: Mob, p: number[], fall: number, gusty = 0) {
    this.snd(p[0], p[1], p[2], e.onGround ? `item.mace.smash_ground${fall > 5 ? '_heavy' : ''}` : 'item.mace.smash_air');
    const b = box(e), R = 3.5; for (const o of this.entitiesIn([b[0] - R, b[1] - R, b[2] - R, b[3] + R, b[4] + R, b[5] + R])) { if (o === e || o.kind !== 'mob' || o.removed) continue; const d = [o.x - e.x, o.y - e.y, o.z - e.z], l = Math.hypot(d[0], d[1], d[2]); if (l > R) continue;
      const k = (R - l) * f32(.7) * (fall > 5 ? 2 : 1) * (1 - (MOBS[(o as Mob).type].heavy ?? 0)); if (k > 0) { const n = l < 1e-5 ? 0 : k / l; o.vx += d[0] * n; o.vy += f32(.7); o.vz += d[2] * n; } }
    this.fx.push(['slam', e.x, e.y, e.z]);
    if (gusty) { this.tnt.explode(p[0], p[1], p[2], 3.5, null, false, false, burst(gusty)); this.snd(p[0], p[1], p[2], 'entity.wind_charge.wind_burst', 4, (1 + (Math.random() - Math.random()) * .2) * .7); }
  }
  /** летит за трезубцем: задел моба — удар на 8 и отскок (checkAutoSpinAttack) */ private spin: { left: number, charge: number, charms?: Record<string, number> } | null = null; private swept: number[] | null = null;
  private whirl() {
    const s = this.spin, b = this.player, w = this.swept; this.swept = b; if (!s || !b) { this.spin = null; return; } if (--s.left < 0) { this.spin = null; return; } const q = w ?? b, h = this.hero()!;
    const e = this.entitiesIn([Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.min(b[2], q[2]), Math.max(b[3], q[3]), Math.max(b[4], q[4]), Math.max(b[5], q[5])]).find(o => o.kind === 'mob' && !o.removed && (o as Mob).hp > 0 && (o as Mob).rider === undefined); if (!e) return;
    this.spin = null; this.send({ t: 'spun' }); this.handle({ t: 'mobHit', id: e.id, dmg: 8 * (.2 + s.charge * s.charge * .8), pos: [h.x, h.y, h.z], yaw: this.guard?.look?.[0] ?? 0, how: 'strong', charge: s.charge, charms: s.charms });
  }
  /** «Ледоход» (LivingEntity.onChangedBlock → ReplaceDisk): сменил клетку, стоя на земле, — вода под ногами вокруг становится морозным льдом */ private trodden = '';
  private freeze() {
    const h = this.hero(), l = this.guard?.frost ?? 0; if (!h) return; const X = Math.floor(h.x), Y = Math.floor(h.y), Z = Math.floor(h.z), k = X + ',' + Y + ',' + Z + (l ? '' : '-'); if (k === this.trodden) return; this.trodden = k; if (!l) return; const r = 2 + l;
    for (let z = Z - r; z <= Z + r; z++) for (let x = X - r; x <= X + r; x++) if ((x + .5 - h.x) ** 2 + (z + .5 - h.z) ** 2 < r * r && this.world.at(x, Y - 1, z) === 'minecraft:water[level=0]' && !this.world.at(x, Y, z) && !this.entitiesIn([x, Y - 1, z, x + 1, Y, z + 1]).some(o => o.kind === 'mob' || o.kind === 'minecart' || o.kind === 'tnt' || o.kind === 'falling')) this.red.setBlockAndUpdate(x, Y - 1, z, 'minecraft:frosted_ice[age=0]');
    this.wake();
  }
  /** игрок в воде или под дождём (isInWaterOrRain) */ private soaked() { const b = this.player; if (!b) return false; if (this.damp) return true; for (let y = Math.floor(b[1] + .001); y < b[4]; y++) for (let x = Math.floor(b[0]); x < b[3]; x++) for (let z = Math.floor(b[2]); z < b[5]; z++) if (fluidOf(this.world.at(x, y, z) ?? undefined)?.t === 'water') return true; return false; }
  private damp = false; /** стоит ли игрок под дождём (isInRain) — «Тягуну» */ private drizzle() { const h = this.hero(), on = !!h && !!this.sky() && (this.rainsAt(Math.floor(h.x), Math.floor(h.y), Math.floor(h.z)) || this.rainsAt(Math.floor(h.x), Math.floor(this.player![4]), Math.floor(h.z))); if (on !== this.damp) this.send({ t: 'rained', on: this.damp = on }); }
  /** «Громовержец»: гроза, открытое небо над целью — молния */
  /** молния от трезубца игрока: о ней — channeled_lightning */ private called = new WeakSet<object>();
  private channel(e: Arrow, x: number, y: number, z: number) { if (!charmsOf(e.trident).channeling || this.sky() !== 'storm' || this.light.at(Math.floor(x), Math.floor(y), Math.floor(z)) >> 4 < 15) return; this.bolt(x, y, z); if (e.mine) this.called.add(this.bolts[this.bolts.length - 1].hit); this.snd(x, y, z, 'item.trident.thunder', 5); }
  /** igniteForTicks */
  private kindle(e: Mob, t: number) { if (!MOBS[e.type].fireproof) e.fire = Math.max(e.fire ?? 0, t); }
  private shove(e: SimEnt, yaw: number, k: number) { const r = f32(f32(yaw) * f32(Math.PI / 180)); k = f32(k); e.vx += f32(-msin(r) * k); e.vy += .1; e.vz += f32(mcos(r) * k); }
  private guard: Guard | null = null; /** обмен с пиглином; в сверке со сценой — из записи */ barter = () => barter(Math.random);
  /** игрок как сущность: ноги посередине коробки */
  /** игрок — наблюдатель (EntitySelector.NO_SPECTATORS) */ private ghost = false; /** коробка игрока, если его можно задеть */ private get flesh() { return this.ghost ? null : this.player; }
  private hero(): SimEnt | null { const p = this.player; return p && this.guard ? { id: -1, kind: 'player', x: (p[0] + p[3]) / 2, y: p[1], z: (p[2] + p[5]) / 2, tall: p[4] - p[1], vx: 0, vy: 0, vz: 0, xo: 0, yo: 0, zo: 0, tickCount: 0, removed: false, onGround: false, support: null, path: [] } : null; }
  private hitsPlayer(b: number[]) { const p = this.player, h = this.hero(); return h && p![0] < b[3] && p![3] > b[0] && p![1] < b[4] && p![4] > b[1] && p![2] < b[5] && p![5] > b[2] ? [h] : []; }
  /** удар по игроку (LivingEntity.hurtServer, applyItemBlocking): щит принимает всё, что пришло спереди (до 90° от взгляда по горизонтали). Ответ — ранило ли (нет — стрела отскочит) */
  private strike(src: 'lightningBolt' | 'thorns' | 'arrow' | 'trident' | 'explosion' | 'mob' | 'magic' | 'fallingAnvil' | 'fallingStalactite', dmg: number, at: { x: number, z: number }, o: { dir?: [number, number], push?: number[], fire?: number, by?: string, bane?: [string, number], ram?: number[], /** отшвырнул, если пробил */ shove?: number[] }) {
    if (src === 'explosion' && (at as Mob).kind === 'mob') o.by = (at as Mob).type;
    const g = this.guard!, h = this.hero()!; let blocked = false; if (!g.inv) this.unperch();
    if (g.inv) { if (o.push) this.send({ t: 'hit', src, dmg: 0, blocked, push: o.push }); return false; }
    if (g.shield !== undefined && src !== 'magic' && src !== 'lightningBolt' && !src.startsWith('falling')) { const r = f32(f32(-g.shield) * f32(Math.PI / 180)), dx = at.x - h.x, dz = at.z - h.z, l = Math.hypot(dx, dz); blocked = !(Math.acos(l < 1e-5 ? 0 : (dx * f32(msin(r)) + dz * f32(mcos(r))) / l) > f32(f32(Math.PI / 180) * 90)); } // точно в лоб косинус чуть больше 1 → NaN: игра тоже считает, что закрыт
    if (blocked && src === 'mob') { const m = at as Mob; this.mobs.knock(m, .5, h.x - at.x, h.z - at.z); if (!o.push) o.push = MOBS[m.type].parried?.(this.mobs, m, h, this.mobs.brain(m)); } // щит отталкивает
    if (blocked && o.ram) o.ram[2] *= .5; const real = blocked ? 0 : dmg, ok = real > (g.hot ?? 0); const { shove, ...say } = o; if (ok && shove) say.ram = shove; this.send({ t: 'hit', src, dmg, blocked, ...say, fire: ok ? o.fire : undefined, bane: ok ? o.bane : undefined }); if (ok || g.hot === undefined) g.hot = real; // до следующего тика — неуязвим
    return ok;
  }
  /** ветер задел блок (onExplosionHit): дверь, люк, калитка — открыть или закрыть, если их не держит сигнал; рычаг, кнопка — нажать; колокол — звонит; свеча — гаснет */
  private poke(x: number, y: number, z: number, s: string) {
    const { name: n, props: p } = B.parse(s), put = (y: number, s: string) => this.red.setBlockAndUpdate(x, y, z, s), flip = (s: string, k: string) => s.replace(RegExp(k + '=\\w+'), k + '=' + (p[k] !== 'true'));
    if (n === 'bell') this.bells.ring([x, y, z]); else if (/candle(_cake)?$/.test(n)) { if (p.lit === 'true') put(y, flip(s, 'lit')); }
    else if (n === 'lever' || /_button$/.test(n) && p.powered === 'false') { put(y, flip(s, 'powered')); if (n !== 'lever') this.red.scheduleAt(x, y, z, /^(stone|polished_blackstone)_/.test(n) ? 20 : 30); }
    else if (/_(door|trapdoor|fence_gate)$/.test(n) && !/^iron_/.test(n) && p.powered === 'false' && p.half !== 'upper' || /_trapdoor$/.test(n) && !/^iron_/.test(n) && p.powered === 'false') { put(y, flip(s, 'open')); const up = /_door$/.test(n) && this.world.at(x, y + 1, z); if (up && B.parse(up).name === n) put(y + 1, flip(up, 'open')); } else return; this.wake();
  }
  /** нотный блок звенит (NoteBlock.playNote): сверху пусто или голова моба */
  private ring(x: number, y: number, z: number) { if (this.graze(x, y, z)) this.afterSim(this.red.take()); if (/^minecraft:note_block\b/.test(this.world.at(x, y, z) ?? '') && !(this.world.at(x, y + 1, z) && !/_(head|skull)\b/.test(this.world.at(x, y + 1, z)!))) { this.noise('note_block_play', [x + .5, y + .5, z + .5], this.actor); this.wake(); } }
  // ─── гроза ───
  private bolts: Bolt[] = []; private boltEnv: BoltEnv; /** погода: меняется сама (turns) или стоит, как выбрали */ readonly skies: Skies = calm(); private skyTold: Sky | null = null; private dice = (n: number) => Math.floor((this.env.random || Math.random)() * n);
  private sky = (): Sky => this.dim !== 'overworld' ? false : this.rules.turns ? skyOf(this.skies) : this.rules.weather ? this.rules.storm ? 'storm' : true : false;
  /** Level.isRainingAt: идёт дождь (не снег), клетка под открытым небом, и над ней ни крыши, ни стекла */
  private rainsAt(x: number, y: number, z: number) {
    if (!this.sky() || this.light.at(x, y, z) >> 4 < 15) return false; const w = this.world; for (let h = w.endless ? this.topOf(x, z) : w.top(x, z); h >= y; h--) { const s = w.at(x, h, z); if (s && this.weather.stops(s)) return false; }
    return this.weather.falls(x, y, z) === 'rain';
  }
  /** молния в точку; seed — вид и число вспышек */
  bolt(x: number, y: number, z: number, seed = BigInt(Math.floor(Math.random() * 2 ** 48))) { this.bolts.push(newBolt(x, y, z, seed, this.boltEnv)); this.wake(); }
  /** thunderHit всем в коробке */
  private thunderHit(b: number[], hit: Set<number>) {
    for (const e of this.entitiesIn(b)) { if (e.removed) continue; const fresh = !hit.has(e.id); hit.add(e.id);
      if (e.kind === 'mob') { if ((e as Mob).hp > 0 || MOBS[(e as Mob).type].thing) this.mobs.thunder(e as Mob, fresh); } else if (e.kind === 'item') this.items.hurt(e as ItemEnt, 5); else if (e.kind === 'minecart') this.carts.hurt(e as Cart, 5); else if (e.kind === 'xp') { e.removed = true; this.wake(); } }
    if (this.called.has(hit)) this.feat('channeled_lightning', { victims: this.entitiesIn(b).filter(e => e.kind === 'mob').map(e => whoOf(e as Mob)) });
    for (const h of this.hitsPlayer(b)) this.strike('lightningBolt', 5, h, {}); // тоже не горит
  }
  /** tickThunder: раз в 100 000 тиков на каждый участок 16×16 — в громоотвод не дальше 128 блоков, в кого-нибудь под открытым небом рядом или в верхний блок. ponytail: лошадь-ловушка не появляется */
  private thunder() {
    const R = this.env.random || Math.random, w = this.world, l = w.endless ? [...this.awake] : [...w.chunks.keys()]; if (!l.length || R() * 100000 >= l.length * 16) return;
    const [cx, cz] = ckXZ(l[Math.floor(R() * l.length)]), x = cx * 64 + Math.floor(R() * 64), z = cz * 64 + Math.floor(R() * 64); if (this.afar(x, z)) return; let to = [x, w.top(x, z) + 1, z];
    const rod = this.nearRod(to); if (rod) to = [rod[0], rod[1] + 1, rod[2]]; else {
      const p = this.hero(), all = [...this.sim.filter(e => e.kind === 'mob' && !e.removed && (e as Mob).hp > 0 && !MOBS[(e as Mob).type].thing), ...p ? [p] : []].filter(e => Math.abs(e.x - x - .5) < 3.8 && Math.abs(e.z - z - .5) < 3.8 && e.y > to[1] - 4 && this.light.at(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)) >> 4 >= 15);
      if (all.length) { const e = all[Math.floor(R() * all.length)]; to = [e.x, e.y, e.z].map(Math.floor); } }
    const b = BIOMES.get(w.biomeAt(to[0], to[1], to[2]).replace('minecraft:', '')); if (!b || !(b.d > 0) || this.weather.cold(to[0], to[1], to[2]) || w.top(to[0], to[2]) >= to[1]) return; // isRainingAt: дождь, а не снег, и сверху ничего
    this.bolt(to[0] + .5, to[1], to[2] + .5);
  }
  /** ближайший громоотвод под открытым небом не дальше 128 блоков. Ищет по всем живым кускам, но только когда молния уже бьёт */
  private nearRod(c: number[]): number[] | null {
    const w = this.world, ids = new Set(w.pal.flatMap((s, i) => s && w.cnt[i] > 0 && /lightning_rod\b/.test(s) ? [i] : [])); if (!ids.size) return null; let best: number[] | null = null, far = 128 * 128;
    for (const q of w.chunks.values()) for (const [y, l] of q.layers) for (let i = 0; i < l.length; i++) if (ids.has(l[i])) { const x = q.x * 64 + (i & 63), z = q.z * 64 + (i >> 6), d = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2; if (d <= far && w.top(x, z) === y) { far = d; best = [x, y, z]; } }
    return best;
  }
  /** эффект от удара или стрелы этого вида: [какой, тиков] */
  private bane(type?: string, e?: Mob): [string, number] | undefined { const b = type && ((e && MOBS[type]?.baneOf?.(e)) ?? MOBS[type]?.bane), t = b ? b.ticks[this.guard?.diff ?? 2] : 0; return b && t ? [b.id, t] : undefined; }
  /** вид моба по номеру — кто стрелял */
  private kindOf(id?: number) { return id === undefined ? undefined : (this.sim.find(e => e.id === id && e.kind === 'mob') as Mob | undefined)?.type ?? 'skeleton'; }
  /** стрела ранила игрока: её эффекты — ему */
  private stung(p: Arrow, ok: boolean) { if (ok && p.kind === 'arrow') for (const [id, ticks, amp] of sting(p)) this.send({ t: 'effect', id, ticks, amp }); return ok; }
  private shotBy(p: Arrow) { if (p.own !== undefined) this.mobs.struck = { id: p.own, at: this.level.time }; }
  /** снаряд попал в моба: злится на того, кто стрелял */
  private shotMob(p: Arrow, to: Mob, dmg: number) {
    const [t, limb] = whole(to) as [Mob, number | undefined];
    const what = (p as { what?: string }).what, ball = what === 'small_fireball', was = t.fire; if (what === 'fireball' && p.mine && t.type === 'ghast') dmg = 1000; /* отбитый шар */ else if ((ball || what === 'fireball') && MOBS[t.type].fireproof) return false; if (ball || p.kind === 'arrow' && p.fire > 0) t.fire = Math.max(t.fire ?? 0, 100);
    const ok = this.mobs.hurt(t, dmg, { limb, shot: true, arrow: p.kind === 'arrow', bullet: what === 'shulker_bullet', what: p.trident ? 'trident' : what ?? (p.ammo?.id === 'minecraft:spectral_arrow' ? 'spectral_arrow' : 'arrow'), dir: [-p.vx, -p.vz], player: !!p.mine, by: p.mine ? -1 : p.own, loot: p.mine ? this.guard?.loot : undefined }); if (ok && p.kind === 'arrow' && p.punch) { const v = punched(p, 1 - (MOBS[t.type].heavy ?? 0)); if (v) { t.vx += v[0]; t.vy += v[1]; t.vz += v[2]; } } if (ball && !ok) t.fire = was; if (ok && what === 'shulker_bullet') this.mobs.afflict(t, 'levitation', 200);
    if (ok && p.cross && p.mine && t.hp <= 0) this.feat('killed_by_arrow', { item: { id: 'minecraft:crossbow', count: 1 }, victims: p.pierce ? (p.slain ??= []).push(whoOf(t)) && p.slain : [whoOf(t)] }); if (ok && p.trident) this.channel(p, t.x, t.y, t.z);
    if (ok && p.kind === 'arrow') { for (const q of sting(p)) this.mobs.afflict(t, ...q); const b = MOBS[p.from ?? '']?.bane; if (b) this.mobs.afflict(t, b.id, b.ticks[this.guard?.diff ?? 2]); } // и чужая стрела зимогора замедляет
    if (ok && what === 'wither_skull') { const o = t.hp <= 0 && this.sim.find(e => e.id === p.own) as Mob | undefined; if (o) o.hp = Math.min(300, o.hp + 5); const b = this.bane('wither'); if (b) this.mobs.afflict(t, ...b); } return ok;
  }
  /** моб ставит блок из рук (EndermanLeaveBlockGoal.canPlaceBlock): клетка пуста, под ней целый блок (не коренная порода) или пол сцены, блок там устоит, никто не стоит */
  private mobPlaces(e: Mob, x: number, y: number, z: number, carry: string) {
    const w = this.world, below = w.at(x, y - 1, z), cell = [x, y, z, x + 1, y + 1, z + 1];
    if (w.at(x, y, z) || y > w.min && (!below || /^minecraft:bedrock\b/.test(below) || !((info(below)?.flags ?? 0) & FLAG.collisionFull))) return false;
    const s = w.pal[this.level.updateFromNeighbourShapes(w.id(carry), x, y, z)];
    if (!s || !stands(s, (a, b, c) => w.at(x + a, y + b, z + c) ?? undefined, y - w.min, w.maxY() - w.min) || this.entitiesIn(cell).some(o => o !== e) || this.hitsPlayer(cell).length) return false;
    this.red.setBlockAndUpdate(x, y, z, s); this.wake(); return true;
  }
  /** Mob.doHurtTarget: зомби — 3, паук — 2; горящий зомби может поджечь (Zombie.doHurtTarget) */
  /** RamTarget: коза с разбега — урон и свой толчок (щит — вполовину) */
  private ram(e: Mob, t: SimEnt, dmg: number, power: number, dir: number[], angers = false) {
    if (t.kind === 'mob') { this.mobs.hurt(t as Mob, dmg, { dir: [e.x - t.x, e.z - t.z], by: e.id, mild: !angers }); this.mobs.knock(t as Mob, power, dir[0], dir[1]); }
    else this.strike('mob', dmg, e, { dir: [t.x - e.x, t.z - e.z], by: e.type, ram: [dir[0], dir[1], power] });
  }
  private mobStrike(e: Mob, t: SimEnt): boolean {
    const m = MOBS[e.type], dmg = Math.max(0, (m.power?.(e, this.mobs.brain(e)) ?? m.hit ?? 2) + (e.tool ? GEAR[e.tool.id.replace('minecraft:', '')]?.dm ?? 0 : 0) + (e.fx?.might ?? 0) + (e.tool ? bite(charmsOf(e.tool), t.kind === 'mob' ? (t as Mob).type : 'player') : 0)); if (m.swing) this.snd(e.x, e.y, e.z, 'entity.' + m.swing, 1, 1);
    const a = f32(e.rot * f32(Math.PI / 180)), shove = m.shove ? [msin(a), -mcos(a), m.shove / 2] : undefined;
    if (t.kind === 'mob') { const hit = this.mobs.hurt(t as Mob, dmg, { dir: [e.x - t.x, e.z - t.z], by: e.id }); if (hit) { if (shove) { this.mobs.knock(t as Mob, shove[2], shove[0], shove[1]); e.vx *= .6; e.vz *= .6; } const up = m.toss?.(e, t, this.mobs.brain(e), MOBS[(t as Mob).type].heavy); if (up) { t.vx += up[0]; t.vy += up[1]; t.vz += up[2]; } if (m.ignites && !e.tool && e.fire! > 0) { const k = (this.guard?.diff ?? 2) * .75; if (this.mobs.brain(e).rnd.float() < f32(k * f32(.3))) (t as Mob).fire = Math.max((t as Mob).fire ?? 0, 40 * Math.trunc(k)); } if (m.lift) t.vy += m.lift * Math.max(0, 1 - (MOBS[(t as Mob).type].heavy ?? 0)); if (m.bane?.id === 'wither' && (t as Mob).type !== e.type) this.mobs.afflict(t as Mob, 'wither', m.bane.ticks[0]); } return hit; }
    const hard = (this.guard?.diff ?? 2) * .75; this.mobs.struck = { id: e.id, at: this.level.time }; const ok = this.strike('mob', dmg, e, { shove, dir: [t.x - e.x, t.z - e.z], push: m.lift ? [0, m.lift, 0] : m.toss?.(e, t, this.mobs.brain(e)), by: e.type, bane: this.bane(e.type, e), fire: m.ignites && !e.tool && e.fire! > 0 && (this.env.random || Math.random)() < hard * .3 ? 2 * Math.trunc(hard) * 20 : undefined }); if (ok && shove && !this.mobs.ghost) { e.vx *= .6; e.vz *= .6; } return ok && !this.mobs.ghost; // болванчик записи неуязвим; ponytail: местная сложность — как в новом мире
  }
  private hook: Hook | null = null;
  private stabbed = new Map<number, number>(); private stabT = 0; // кого копьё уже задело (номер → тик): повторно — через 10 тиков; новое нажатие — заново
  /** копьё наперевес (KineticWeapon.damageEntities) или укол (PiercingWeapon.attack). ponytail: скорость цели — за последний тик, в игре — за предпоследний */
  private stab(a: Extract<Action, { t: 'stab' }>) {
    const s = SPEARS[a.item]; if (!s || a.ticks >= 0 && a.ticks < s.delay) { this.stabbed.clear(); return; } if (a.ticks >= 0) { if (a.ticks <= this.stabT) this.stabbed.clear(); this.stabT = a.ticks; }
    const mine = this.sim.find(e => e.kind === 'minecart' && (e as Cart).rider), mv = mine ? [mine.x - mine.xo, mine.y - mine.yo, mine.z - mine.zo] : a.move; // едет в вагонетке — скорость её
    const xr = f32(f32(a.pitch) * f32(Math.PI / 180)), yr = f32(f32(-a.yaw) * f32(Math.PI / 180)), look = [f32(msin(yr) * mcos(xr)), -msin(xr), f32(mcos(yr) * mcos(xr))], along = (v: number[]) => (v[0] * look[0] + v[1] * look[1] + v[2] * look[2]) * 20;
    let hit = false;
    for (const e of this.xp.alongLook([a.pos[0], a.pos[1] + f32(a.eye), a.pos[2]], look, a.creative ? 6.5 : 4.5, along(mv) / 20)) { if (e === mine) continue;
      if (a.ticks >= 0) { if (this.level.time - (this.stabbed.get(e.id) ?? -10) < 10) continue; this.stabbed.set(e.id, this.level.time); }
      const c = a.ticks < 0 ? { dmg: a.dmg ?? 1, push: true } : charge(s, a.ticks, along(mv), along([e.x - e.xo, e.y - e.yo, e.z - e.zo])); if (!c) continue;
      if (e.kind === 'mob') { const [host, limb] = whole(e), hp = (host as Mob).hp; if (c.dmg && this.mobs.hurt(host as Mob, c.dmg + bite(a.charms, (host as Mob).type), { loot: a.charms?.looting, smelt: !!a.charms?.fire_aspect, limb, dir: [a.pos[0] - e.x, a.pos[2] - e.z], player: true })) { hit = true; const t = host as Mob; this.feat('damage_dealt', { n: hp - Math.max(0, t.hp) }); if (a.charms?.fire_aspect && t.hp > 0) this.kindle(t, 80 * a.charms.fire_aspect); if (a.charms?.knockback) { const r = f32(f32(a.yaw) * f32(Math.PI / 180)); this.mobs.knock(t, a.charms.knockback / 2, msin(r), -mcos(r)); } } continue; }
      if (c.dmg && e.kind === 'minecart') { this.carts.playerHit(e as Cart, c.dmg, a.creative); hit = true; }
      if (c.push) { this.shove(e, a.yaw, .4); hit = true; } }
    if (hit) { this.wake(); if (a.ticks >= 0) { this.send({ t: 'stabbed' }); this.feat('spear_mobs', { n: this.stabbed.size }); } }
  }
  private picks = false; private asked = new Map<number, number>(); // спросили инвентарь игрока: сущность → до какого тика не спрашивать снова
  private playerPickup() {
    const h = this.hook, q = this.player; if (h && q) h.owner = [(q[0] + q[3]) / 2, q[1], (q[2] + q[5]) / 2]; if (h && h.removed) { this.hook = null; this.send({ t: 'hook', id: null }); }
    const a = this.flesh; if (!a || this.guard?.dead) return; if (this.xpDelay > 0) this.xpDelay--;
    const p = [a[0] - 1, a[1] - .5, a[2] - 1, a[3] + 1, a[4] + .5, a[5] + 1];
    for (const e of [...this.sim]) { if (e.removed || e.kind !== 'item' && e.kind !== 'xp' && !(e.kind === 'arrow' && ((e as any).inGround || (e as Arrow).home) && (e as Arrow).own === undefined && (!(e as Arrow).free || this.guard?.inv))) continue; // стрелы мобов не подобрать
      // стрела — воткнутая (ponytail: без shakeTime 7 тиков)
      const b = box(e); if (!(p[0] < b[3] && p[3] > b[0] && p[1] < b[4] && p[4] > b[1] && p[2] < b[5] && p[5] > b[2])) continue;
      if ((e as Arrow).free) { this.xp.remove(e); continue; } // творческий свою просто убирает
      if (this.picks && e.kind !== 'xp') { if (e.kind === 'item' && (e as ItemEnt).pickupDelay !== 0 || (this.asked.get(e.id) ?? 0) > this.level.time) continue; this.asked.set(e.id, this.level.time + 20);
        this.send({ t: 'pick', id: e.id, ...(e.kind === 'item' ? {} : { shot: true }), item: e.kind === 'item' ? (e as ItemEnt).item : (e as Arrow).trident ?? (e as Arrow).ammo ?? { id: 'minecraft:arrow', count: 1 } }); continue; }
      if (e.kind === 'arrow') this.xp.remove(e);
      else if (e.kind === 'item') { if ((e as ItemEnt).pickupDelay === 0) this.items.remove(e as ItemEnt); }
      else if (this.xpDelay === 0) { this.xpDelay = 2; const o = e as Orb; this.send({ t: 'took', id: o.id, xp: o.value }); if (--o.count <= 0) this.xp.remove(o); else this.xp.changed.add(o); } }
  }
  /** попугаи на плечах игрока (LandOnOwnersShoulderGoal, ServerPlayer.setEntityOnShoulder): в мире их нет, в сохранении — рядом с ним */
  private birds: Mob[] = []; private birdT = 0;
  private perch(e: Mob) { if (this.birds.length > 1 || !this.guard?.perch) return false; this.mobs.remove(e); this.birds.push(e); this.birdT = this.level.time; this.sayBirds(); return true; }
  private sayBirds() { this.send({ t: 'perch', birds: this.birds.map(b => b.skin ?? 'red_blue') }); }
  private landed(e: Mob) { const h = this.hero(); if (h) { e.x = h.x; e.y = h.y + f32(.7); e.z = h.z; } return Object.assign(e, { removed: false, vx: 0, vy: 0, vz: 0, xo: e.x, yo: e.y, zo: e.z, fall: 0, path: [], onGround: false }); }
  /** слетают: прыгнул, упал, в воде, ранили, вышел из прогулки; только сели — ещё секунду сидят */
  private unperch(now = false) { if (!this.birds.length || !now && this.birdT + 20 >= this.level.time) return; for (const e of this.birds) { this.landed(e); this.mobs.back(e); } this.birds = []; this.sayBirds(); this.wake(); }
  /** что клиент знает о поводках; где был игрок и на сколько сдвинулся за тик (getKnownMovement) */ private ropes = '[]'; private pace = [0, 0, 0]; private trod: number[] | null = null;
  /** здоровье скакуна — на экран (Hud.extractVehicleHealth) */ private steedHp = '0,0';
  private tellSteed() { const e = this.sim.find(e => e.kind === 'mob' && (e as Mob).rider && !e.removed) as Mob | undefined, m = e && MOBS[e.type], hp = e && !m!.boat ? Math.ceil(e.hp) : 0, max = e && !m!.boat ? m!.maxHp?.(e) ?? m!.hp : 0, k = hp + ',' + max; if (k !== this.steedHp) { this.steedHp = k; this.send({ t: 'steed', hp, max }); } }
  private tickEnts() {
    this.tellSteed();
    if (this.level.time % 20 === 0) this.passage.greet();
    MOVING.floor = !this.deep; MOVING.hulls = this.mobs.fleet.size ? e => hulls(this.mobs, e) : null;
    { const p = this.player, q = p && [(p[0] + p[3]) / 2, p[1], (p[2] + p[5]) / 2], o = this.trod; this.pace = q && o ? q.map((v, i) => v - o[i]) : [0, 0, 0]; this.trod = q; }
    for (const e of this.birds) { const h = this.hero(); if (h) { e.x = h.x; e.y = h.y + f32(.7); e.z = h.z; } if (Math.random() < 1 / 200) this.snd(e.x, e.y, e.z, 'entity.parrot.ambient', 1, 1 + (Math.random() - Math.random()) * .2); }
    const loud = this.vibes.any, all = [...this.sim], one = (e: SimEnt) => { if (this.passage.before(e)) return; const after = flung(e), sunk = () => { if (e.removed || e.y >= this.world.min - ABYSS) return false; (e.kind === 'minecart' ? this.carts : this.xp).remove(e as any); return true; }; if (after === false && sunk()) return; /* checkBelowWorld; мобы и предметы — у себя */ const was = [e.x, e.y, e.z]; e.tickCount++; const y = e.y; let late = false; if (loud && e.tickCount === 1) { const what = (e as Thrown).what; if (e.kind === 'hook' || what === 'llama_spit' || what === 'shulker_bullet') this.shot(e); else if (e.kind === 'tnt') this.noise('prime_fuse', [e.x, e.y, e.z]); else if (this.isShot(e)) late = true; }
      if (e.kind === 'falling') this.falling.tick(e as Falling); else if (e.kind === 'tnt') this.tnt.tick(e as Tnt); else if (e.kind === 'minecart') this.carts.tick(e as Cart); else if (e.kind === 'mob') { const K = this.perf.kinds; if (!K) this.mobs.tick(e as Mob); else { const t = performance.now(); this.mobs.tick(e as Mob); const q = K[(e as Mob).type] ??= [0, 0], d = performance.now() - t; q[0]++; q[1] += d; if (d > this.slow[1]) this.slow = [(e as Mob).type, d]; } } else if (e.kind === 'bottle' || e.kind === 'xp' || e.kind === 'arrow' || e.kind === 'hook') this.xp.tick(e); else this.items.tick(e as ItemEnt);
      if (after && sunk()) return; if (late) this.shot(e); if (loud && (e.kind === 'item' || e.kind === 'falling' || e.kind === 'tnt' || e.kind === 'minecart' || e.kind === 'xp')) { this.thud(e, y); if (e.onGround && !e.removed) this.stepOn(e, onPos(e, f32(.2), this.mobs.env.get)); }
      else if (e.onGround && !e.removed && e.kind !== 'mob' && (aroundOf(e, this.mobs.env.get, this.world.min)?.has ?? HAS.ore) & HAS.ore) this.graze(...onPos(e, f32(.2), this.mobs.env.get) as [number, number, number]);
      if (!e.removed) this.passage.after(e, was); if (!e.removed) secTouch(e); if (!e.removed && (e as Mob).crew?.length) { if (e.kind === 'minecart') rideCart(this.mobs, e as Cart, one); else if (!MOBS[(e as Mob).type].boat) this.mobs.ride(e as Mob, one); } };
    for (const e of all) { if (e.removed) continue; { const p = e as Mob, v = p.aboard === undefined ? undefined : this.sim.find(o => o.id === p.aboard) as Mob | undefined; if (v?.crew?.includes(p.id)) continue; /* седока ведёт тот, на ком он сидит */ if (p.aboard !== undefined) { p.aboard = undefined; this.mobs.brain(p).steed = null; this.mobs.brain(p).cart = null; } if ((e.kind === 'mob' || e.kind === 'item' || e.kind === 'minecart') && !(e as Mob).rider && this.afar(e.x, e.z)) { if (e.kind === 'mob' && (this.level.time + e.id) % 20 === 0) this.mobs.idle(p); continue; } } one(e); } // сдвинулась в другой участок — в его конец (EntitySectionStorage)
  }
  /** после изменений симуляции (сущности): соседи, опора, сигнал — как после тика редстоуна */
  private afterSim(rc: string[]) {
    const all = new Set(rc);
    for (let round = 0; rc.length && round < 4; round++) {
      const ch = this.settle(rc); for (const k of ch) all.add(k);
      if (!ch.length) break;
      this.red.touch(ch); rc = this.red.take(); for (const k of rc) all.add(k);
    }
    if (all.size) { this.fluids.touch([...all]); this.grow.touch(all); }
  }

  // ─── ТИКИ ──────────────────────────────────────────────────────────────
  // одни часы: тик мира (Level.tick) — тики блоков (пока редстоун), жидкостей (вода, лава, огонь), участков (рост, лёд, снег).
  // Часы идут, пока есть чем заняться; страница тормозит — пропущенные тики догоняем, до 20 за раз (1 с игры)
  /** кусок мира целиком подгрузился: блоки, данные блоков (предметы…), воронки и печи — в очередь тиков (как при загрузке) */
  private streamChunk(pal: string[], data: any, b: [string, unknown][], flow?: string[], area?: Area, mobs?: Folk[], zones?: [string, Zone][]) {
    if (this.world.endless) { const k = ck(data[0], data[1]); this.streamDrop(k); this.world.putChunk(pal, data, area); for (const [key, v] of b) this.bes.set(key, v as any); if (!this.naps.has(k)) this.fresh.set(k, { flow: flow ?? [], mobs: mobs ?? [] }); if (zones) { this.homes.set(k, zones.map(z => z[0])); for (const [n, z] of zones) this.world.zones.set(n, z); } if (pal.some(s => placeType(s))) this.mobs.places.stale = true; /* кровати, рабочие места, ульи пришли с куском */ this.border(k); return; }
    const k = ck(data[0], data[1]); this.streamDrop(k); this.world.putChunk(pal, data); for (const [key, v] of b) this.bes.set(key, v as any);
    const c = this.world.chunks.get(k); if (!c) return; const hk: [string, string][] = [];
    for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) { const s = this.world.pal[l[i]]; if (l[i] && ticking(s)) hk.push([K(c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6)), s!]); }
    hk.sort((p, q) => { const [ax, ay, az] = p[0].split(',').map(Number), [bx, by, bz] = q[0].split(',').map(Number); return ay - by || az - bz || ax - bx; });
    for (const [key, s] of hk) this.hop.sync(key, s);
    this.ripen([c]);
    const mine = this.waiting.filter(e => chunkOf(e) === k); if (mine.length) { this.waiting = this.waiting.filter(e => chunkOf(e) !== k); this.restoreEnts(mine); this.wake(); }
  }
  /** компостер на 7: в игре тик «созреть» сохранён вместе с миром — у нас при загрузке ставим заново (через 20 тиков — костная мука) */
  private ripen(chunks: Iterable<{ x: number, z: number, layers: Map<number, Uint16Array | number[]> }> = this.world.chunks.values()) {
    const c7 = new Set<number>(); this.world.pal.forEach((st, i) => { if (st === 'minecraft:composter[level=7]') c7.add(i); }); if (!c7.size) return;
    for (const c of chunks) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (c7.has(l[i])) this.red.scheduleAt(c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6), 20);
  }
  /** кусок выгружен: его данные блоков и тикающие блоки — тоже */
  // ─── бесконечный мир: кусок живёт, когда вокруг него загружены все восемь (в игре — так же у края); остальные спят: их тики, мобы и печи ждут ───
  private awake = new Set<number>(); private naps = new Map<number, Nap & { hop?: ReturnType<BlockEntities['cut']> }>(); private fresh = new Map<number, { flow: string[], mobs: Folk[] }>(); /** чьи зоны пришли с куском */ private homes = new Map<number, string[]>(); private early = new Map<number, Nap>();
  private around(k: number) { const [x, z] = ckXZ(k); return Array.from({ length: 9 }, (_, i) => ck(x - 1 + i % 3, z - 1 + Math.floor(i / 3))); }
  /** кусок появился или пропал: кому вокруг проснуться, кому уснуть */
  private border(k: number) { for (const q of this.around(k)) { const live = this.world.chunks.has(q) && this.around(q).every(n => this.world.chunks.has(n)); if (live && !this.awake.has(q)) this.rouse(q); else if (!live) this.lull(q); } this.wake(); }
  private lull(k: number) {
    const [cx, cz] = ckXZ(k), mine = (key: string) => inChunk(key, cx, cz), was = this.naps.get(k), red = this.red.cut(mine), ticks = this.level.cutTicks(cx, cz); // и то, что соседи успели запланировать в спящем
    if (this.awake.delete(k)) { this.naps.set(k, { red, ticks, hop: this.hop.cut(mine) }); this.fluids.forget(mine); this.grow.forget(mine); for (const e of this.sim.filter(e => !e.removed && chunkOf(e) === k && !this.aloft(e))) this.rest(e); }
    else { // спящему куску успели что-то запланировать соседи: добавить к его делам (новому — к первым)
      if (!Object.values(red).some(l => l.length) && !ticks.some(l => l.length)) return; const n = was ?? this.early.get(k) ?? {}; if (!was) this.early.set(k, n);
      if (!n.red) n.red = red; else for (const f of ['sched', 'toggles', 'out', 'moving', 'events'] as const) (n.red[f] as unknown[]).push(...red[f]); n.ticks = [[...n.ticks?.[0] ?? [], ...ticks[0]], [...n.ticks?.[1] ?? [], ...ticks[1]]];
    }
  }
  /** дракон боя залетает и за край: пока остров загружен, он не засыпает */ private aloft(e: SimEnt) { return chief(e) && this.ends.ready(); }
  /** сущность в спящем куске ждёт его, а не падает в пустоту */
  private rest(e: SimEnt) { if (e.kind !== 'hook') this.waiting.push(this.saveEnt(e)); this.goneEnt(e); this.sim.splice(this.sim.indexOf(e), 1); }
  /** чем занято состояние, по номеру палитры: 1 — лава, 2 — растёт или земля, 4 — тикает само, 8 — плотный блок (isRedstoneConductor). Палитра только растёт — дописываем */
  private sorts = new Uint8Array(0); private sortN = 0;
  private kinds() { const { pal } = this.world; if (this.sorts.length < pal.length) { const n = new Uint8Array(pal.length * 2); n.set(this.sorts); this.sorts = n; }
    for (; this.sortN < pal.length; this.sortN++) { const s = pal[this.sortN]; this.sorts[this.sortN] = !s ? 0 : (s.startsWith('minecraft:lava[') ? 1 : 0) | (growTicks(s) || earthy(s) ? 2 : 0) | (ticking(s) ? 4 : 0) | ((info(s)?.flags ?? 0) & FLAG.conductor ? 8 : 0); } return this.sorts; }
  /** кто слушает соседей, по номеру палитры (Redstone.ears) */ private heed = new Uint8Array(0); private heedN = 0;
  private hears() { const { pal } = this.world, n = pal.length; if (this.heedN !== n) { if (this.heed.length < n) { const a = new Uint8Array(n * 2); a.set(this.heed); this.heed = a; } for (; this.heedN < n; this.heedN++) this.heed[this.heedN] = this.red.ears(pal[this.heedN] ?? undefined); } return this.heed; }
  private rouse(k: number) {
    this.awake.add(k); const n = this.naps.get(k), c = this.world.chunks.get(k)!, first = this.fresh.get(k); this.fresh.delete(k); this.naps.set(k, {});
    if (!n) this.herds.push(k); // впервые — со стадами
    const kinds = this.kinds(), lava: string[] = [], hk: [string, string][] = [], fast = scanChunk(this.world.store, c, kinds, id => sortOf(this.world.pal[id] || undefined), this.sortN); let grow: number[] = [], near = 2000;
    if (fast) { const { lava: a, self: b } = fast; ({ grow, near } = fast); for (let i = 0; i < a.length; i += 3) lava.push(K(a[i], a[i + 1], a[i + 2])); for (let i = 0; i < b.length; i += 3) hk.push([K(b[i], b[i + 1], b[i + 2]), this.world.at(b[i], b[i + 1], b[i + 2])!]); } // перебор полумиллиона клеток — модулю (world/chunk.rs)
    else for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) { const f = kinds[l[i]] & 7; if (!f) continue; const x = c.x * 64 + (i & 63), z = c.z * 64 + (i >> 6); if (f & 1) lava.push(K(x, y, z)); if (f & 2) grow.push(x, y, z); if (f & 4) hk.push([K(x, y, z), this.world.pal[l[i]]!]); }
    this.fluids.seed(lava); this.grow.seed(grow, near);
    if (n?.hop) this.hop.paste(n.hop); for (const [key, s] of hk.sort((p, q) => { const a = P3(p[0]), b = P3(q[0]); return a[1] - b[1] || a[2] - b[2] || a[0] - b[0]; })) if (!this.hop.has(key)) this.hop.sync(key, s);
    for (const q of [n, this.early.get(k)]) { if (q?.red) this.red.restore(q.red); if (q?.ticks) this.level.loadTicks(q.ticks); } this.early.delete(k); if (!n) { this.ripen([c]); for (const key of first?.flow ?? []) { const [x, y, z] = P3(key), t = this.level.fluidType(this.world.idAt(x, y, z)); if (t) this.level.scheduleFluidTick(x, y, z, t, 1 + (x >> 4 & 3) + (z >> 4 & 3) * 4); } /* вода новой земли — по чанку 16×16 за тик: в игре они тоже становятся живыми по одному (LevelChunk.postProcessGeneration), а у нас в куске их шестнадцать, и все родники текли в один тик */ settle(this.mobs, this.carts, first?.mobs ?? []); }
    const mine = this.waiting.filter(e => chunkOf(e) === k); if (mine.length) { this.waiting = this.waiting.filter(e => chunkOf(e) !== k); this.restoreEnts(mine); }
  }
  // ─── мобы появляются сами (core/entity/natural.ts) ───
  /** дальность симуляции (simulationDistance): дальше сущности замирают (ServerLevel.tick, inEntityTickingRange) — на телефоне две сотни мобов занимали весь тик (замер пользователя 2026-12-25: 46–51 мс) */
  private range = 32;
  private afar(x: number, z: number) { if (this.range >= 32 || !this.world.endless) return false; const p = this.hero(); if (this.end && p && Math.abs(x >> 4) < 8 && Math.abs(z >> 4) < 8 && p.x ** 2 + (p.y - 128) ** 2 + p.z ** 2 < 36864) return false; /* пока игрок у дракона, весь остров живёт (TicketType.DRAGON) */ return !!p && Math.max(Math.abs((Math.floor(x) >> 4) - (Math.floor(p.x) >> 4)), Math.abs((Math.floor(z) >> 4) - (Math.floor(p.z) >> 4))) > this.range; }
  private wildSeed = 0n; private wildHome: number[] | null = null; private herds: number[] = [];
  /** что вокруг — правилам появления */
  /** жребий появления мобов: зерно — одно случайное на ядро */ private lot: Lot | null = null;
  wildEnv(): Wild {
    const lot = this.lot ??= new Lot(Math.floor((this.env.random || Math.random)() * 4294967296));
    const w = this.world, get = (x: number, y: number, z: number) => w.at(x, y, z), biome = (x: number, y: number, z: number) => w.biomeAt(x, y, z).replace('minecraft:', ''), inner = [...w.zones.values()].filter(q => hosts(q.id)), /** жильцы биомов, о которых в этот тик уже спросили */ folks = new Map<string, Dwellers | undefined>(), clash = (a: number[]) => boxesNear(get, w.min, a, [0, 0, 0]).some(b => [0, 1, 2].every(i => b[i] < a[i + 3] - 1e-7 && b[i + 3] > a[i] + 1e-7));
    return { get, ids: { at: (x, y, z) => w.idAt(x, y, z), pal: w.pal }, wall: (x, y, z) => { const id = w.idAt(x, y, z); return this.kinds()[id] >> 3 === 1; }, min: w.min, top: (x, z) => this.topOf(x, z), biome, folk: (x, y, z) => { const b = w.biomeAt(x, y, z); let f = folks.get(b); if (!f && !folks.has(b)) folks.set(b, f = BIOMES.get(b.replace('minecraft:', ''))?.mobs); return f && inner.length ? lodged(f, inner, x, y, z, w.at(x, y - 1, z)) : f; }, spot: c => this.mobs.spot(c), sea: DIMS[this.dim].sea, roof: this.hell, home: this.hell ? null : this.wildHome, seed: this.wildSeed, moon: () => MOON[moonPhase(this.day.t)],
      live: (cx, cz) => this.awake.has(ck(cx >> 2, cz >> 2)), far: (x, y, z) => { const p = this.hero(); return p ? (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 : null; }, room: (t, at) => !!MOBS[t] && !clash(this.mobRoom(t, at, ROOM[t] ?? 1)), fits: (t, at) => this.vacant(t, this.mobRoom(t, at, BORN[t])),
      make: (t, at, yaw, pack) => this.mobs.join(t, at, yaw, pack), dice: { int: lot.int, float: lot.next, double: lot.next }, ground: w.store ? { store: w.store, lot, dense: id => this.kinds()[id] >> 3 === 1, tops: (x, z) => { this.topOf(x * 64, z * 64); return this.tops.get(ck(x, z))?.p ?? 0; } } : undefined };
  }
  /** для стад нового чанка: пока мир создаётся, другие мобы не мешают (WorldGenRegion.getEntities — пусто) */
  herdEnv(): Wild { return { ...this.wildEnv(), fits: (t, at) => SWIMS.test(t) || !this.wetIn(this.mobRoom(t, at, BORN[t])) }; }
  /** набеги (core/entity/raid.ts) */
  readonly raids = new Raids({
    get: (x, y, z) => this.world.at(x, y, z), min: () => this.world.min, top: (x, z) => this.world.endless ? this.topOf(x, z) : this.world.top(x, z), live: (cx, cz) => { const k = ck(cx >> 2, cz >> 2); return this.world.endless ? this.awake.has(k) : this.world.chunks.has(k); }, diff: () => this.guard?.diff ?? 2, on: () => !!this.rule('raids'),
    village: c => this.mobs.places.village(c), taken: c => this.mobs.places.near(c, 64, t => t !== 'hive', 'taken').map(p => p.at), hero: () => this.guard?.dead ? null : this.hero(), here: e => !e.removed && this.sim.includes(e), idle: e => this.mobs.brain(e).noAction,
    born: (type, at) => { const e = this.mobs.hatch(type, at, 0, false); e.onGround = true; this.wake(); return e; }, crown: e => { crown(e); e.patrol!.on = true; }, mount: (e, v) => this.mobs.mount(e, v), horn: (x, y, z) => this.snd(x, y, z, 'event.raid.horn', 64, 1), bless: (id, ticks, amp) => (this.feat('hero_of_the_village', {}), 0) || this.send({ t: 'effect', id, ticks, amp }),
    arm: (e, wave, odds) => { // applyRaidBuffs
      if (!/^(vindicator|pillager)$/.test(e.type) || !(this.mobs.brain(e).rnd.float() <= odds)) return; const axe = e.type === 'vindicator', n = wave > 5 ? 2 : axe || wave > 3 ? 1 : 0; if (n) e.tool = { id: axe ? 'minecraft:iron_axe' : 'minecraft:crossbow', count: 1, components: { 'minecraft:enchantments': { [axe ? 'minecraft:sharpness' : 'minecraft:quick_charge']: n } } }; },
    dice: () => new GameRandom(BigInt(Math.floor((this.env.random || Math.random)() * 2 ** 48))) });
  /** колокола (core/world/block/entity/bell.ts) */
  readonly bells = new Bells({
    time: () => this.level.time, here: c => /^minecraft:bell\b/.test(this.world.at(c[0], c[1], c[2]) ?? ''), near: b => this.entitiesIn(b).filter(e => e.kind === 'mob'), sound: ([x, y, z], ev, vol) => this.snd(x + .5, y + .5, z + .5, ev, vol, 1),
    heard: e => mindOf(this.mobs.brain(e))?.set('heard', this.level.time), glow: e => { this.mobs.afflict(e, 'glowing', 60); this.mobs.sync(e); } });
  /** где дурной знак стал знаком набега (raidOmenPosition) */
  private omenAt: number[] | null = null; private told = false;
  /** BadOmenMobEffect, RaidOmenMobEffect: эффекты — у клиента, деревня — здесь */
  private omens() {
    const o = this.guard?.omen, p = this.hero(); if (!o || !p || this.guard?.dead) { this.told = false; return; } const c = [p.x, p.y, p.z].map(Math.floor), [bad, doom, left] = o;
    if (doom && left <= 1 && this.omenAt) { if (this.raids.call(this.omenAt, doom - 1)?.wave === 0) this.feat('raid_omen', {}); this.omenAt = null; this.wake(); }
    if (!bad) this.told = false; else if (!this.told && (this.guard?.diff ?? 2) > 0 && this.mobs.places.village(c)) { const r = this.raids.near(c); if (!r || r.omen < MOST) { this.told = true; this.omenAt = c; this.send({ t: 'effect', id: 'bad_omen', ticks: 0 }); this.send({ t: 'effect', id: 'raid_omen', ticks: 600, amp: bad - 1 }); } }
  }
  /** особые появления (core/entity/special.ts) */
  private odd = odd();
  strangeEnv(w = this.wildEnv()): Strange {
    const m = this.mobs, p3 = (c: number[]) => [c[0], c[1], c[2], c[0] + 1, c[1] + 1, c[2] + 1], diff = () => this.guard?.diff ?? 2;
    return { ...w, hero: () => { const p = this.hero(); return p && [p.x, p.y, p.z].map(Math.floor); }, diff, hard: () => effective(diff(), this.day.t, 0, MOON[moonPhase(this.day.t)]), clock: () => this.day.t, dim: () => this.dusk(),
      village: c => m.places.far(c), bell: c => m.places.near(c, 48, t => t === 'meeting')[0]?.at ?? null, free: a => !boxesNear(w.get, w.min, a, [0, 0, 0]).some(b => [0, 1, 2].every(i => b[i] < a[i + 3] - 1e-7 && b[i + 3] > a[i] + 1e-7)), beds: c => m.places.near(c, 48, t => t === 'home', 'taken').length, cats: (c, side) => { const a = p3(c).map((v, i) => v + (i % 3 === 1 ? 8 : side) * (i < 3 ? -1 : 1)); return this.entitiesIn(a).filter(e => (e as Mob).type === 'cat').length; },
      hut: ([x, y, z]) => [...this.world.zones.values()].some(q => q.id === 'swamp_hut' && q.boxes.some(b => x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5])),
      born: (type, at, yaw, o) => { const e = m.hatch(type, at, yaw, type !== 'pillager'); if (o?.keep) e.keep = true; if (o?.to) { llamas(m, e); e.mem = { stay: 48000, aim: o.to, home: o.to }; } if (type === 'pillager') { e.patrol = { on: true, ...(o?.chief ? { to: aim(m.brain(e)) } : {}) }; if (o?.chief) crown(e); } } };
  }
  /** верх столбца — запомненный: сошёлся ли, видно по двум клеткам. ponytail: навес, построенный высоко над старым верхом, заметит через минуту */
  private tops = new Map<number, { y: Int16Array, n: number, /** где лежит в памяти мира */ p: number }>();
  /** верхи куска больше не нужны — место в памяти мира вернуть */ private untop(k: number) { const c = this.tops.get(k); if (c) { if (c.p) this.world.store!.free.push(c.p); this.tops.delete(k); } }
  private topOf(x: number, z: number) {
    const w = this.world, k = ck(x >> 6, z >> 6); let c = this.tops.get(k); const at = w.chunks.get(k); if (!c) { if (!at) return w.min - 1; const t = w.topsOf(k), y = w.store?.tops(t) ?? t; this.tops.set(k, c = { y, n: at.n, p: y.byteOffset }); }
    const i = (z & 63) << 6 | x & 63, y = c.y[i]; if (at?.n === c.n) return y; /* в куске ничего не меняли */ return !w.idAt(x, y + 1, z) && (y < w.min || w.idAt(x, y, z)) ? y : c.y[i] = w.top(x, z);
  }
  /** checkSpawnObstruction: водным жидкость не мешает; мобы и вагонетки мешают всем */
  private vacant(t: string, a: number[]) { return (SWIMS.test(t) || !this.wetIn(a)) && !this.entitiesIn(a).some(e => /^(mob|minecart|tnt)$/.test(e.kind)) && !(this.hitsPlayer(a).length && !this.mobs.ghost); }
  private roamers() {
    const w0 = this.world, h = this.hero(); if (!h || !this.awake.size) return; if (this.level.time % 40 === 0) for (const [k, c] of this.tops) { if (w0.chunks.get(k)?.n === c.n) { this.tops.delete(k); this.tops.set(k, c); } else this.untop(k); break; } /* самый старый — заново; ничего не меняли — он и так верен, просто в конец очереди */ const w = this.wildEnv(), n = this.sim.length, mobs = !!this.rule('spawn_mobs'), foes = mobs && !!this.rule('spawn_monsters');
    const k = this.herds.shift(); if (mobs && k !== undefined && this.awake.has(k)) { const [x, z] = ckXZ(k), born = this.herdEnv(); for (let i = 0; i < 16; i++) { const cx = x * 4 + (i & 3), cz = z * 4 + (i >> 2); herd(born, cx, cz, this.world.max, herdDice(this.wildSeed, cx, cz)); } } // кусок 64×64 — шестнадцать чанков, по куску за тик
    if (this.guard?.dead) this.odd.rest = 0; else if (mobs && this.dim === 'overworld' /* фантомы, патрули, кошки, осада — только там */) strange({ ...this.strangeEnv(w), rule: id => foes && !!this.rule(id) }, this.odd, !!this.nap.bed); if (!this.guard?.dead && mobs) { const wild = this.sim.filter(e => e.kind === 'mob' && !e.removed && !(e as Mob).keep) as Mob[]; roam(w, h, this.level.time, this.guard?.diff === 0 || !foes, this.range < 8 ? wild.filter(e => !this.afar(e.x, e.z)) : wild, Math.min(8, this.range), this.range < 8 ? wild.filter(e => this.afar(e.x, e.z)) : []); } if (this.sim.length !== n) this.wake();
  }
  /** ушли из живого куска в спящий — тоже ждут */
  private strays() { if (this.world.endless) for (const e of [...this.sim]) if (!e.removed && !this.aloft(e) && !this.awake.has(chunkOf(e))) this.rest(e); }
  private saveNaps(): [number, Nap][] { return [...this.naps].map(([k, n]) => [k, this.awake.has(k) || !n.red ? {} : { ...(Object.values(n.red!).some((l: unknown[]) => l.length) ? { red: n.red } : {}), ...(n.ticks?.some(l => l.length) ? { ticks: n.ticks } : {}) }]); }
  private streamDrop(k: number) {
    if (this.world.endless) { if (!this.world.chunks.has(k)) return; const [cx, cz] = ckXZ(k); this.fresh.delete(k); for (const n of this.homes.get(k) ?? []) this.world.zones.delete(n); this.homes.delete(k); this.lull(k); this.world.dropChunk(k); for (const key of [...this.bes.keys()]) { const [x, , z] = P3(key); if (x >> 6 === cx && z >> 6 === cz) this.bes.delete(key); } this.border(k); return; }
    for (const e of this.sim.filter(e => !e.removed && e.kind !== 'hook' && chunkOf(e) === k)) { this.waiting.push(this.saveEnt(e)); this.goneEnt(e); this.sim.splice(this.sim.indexOf(e), 1); } // кусок выгружен — сущности ждут его, а не падают в пустоту
    const c = this.world.chunks.get(k);
    if (c) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (l[i]) { const key = K(c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6)); if (ticking(this.world.pal[l[i]])) this.hop.sync(key, null); }
    for (const key of [...this.bes.keys()]) { const [x, , z] = key.split(',').map(Number); if (ck(Math.floor(x / 64), Math.floor(z / 64)) === k) this.bes.delete(key); }
    this.world.dropChunk(k);
  }
  private busyAny() { return this.red.busy || this.fluids.busy || this.growBusy() || this.hop.busy || this.sim.length > 0 || this.bolts.length > 0 || this.raids.busy || this.bells.busy || this.sky() === 'storm' || !!this.rules.turns || !!this.world.endless && !!this.player; }
  /** темп: сколько мс на деле проходит между тиками (50 — успеваем). Клиент ведёт мобов и предметы в этом же темпе, иначе они доходят до места и ждут следующего шага — рывками */
  private gait = TICK; private paceTold = TICK; private paceAt = 0;
  private keepPace(t: number) {
    if (this.paceAt) this.gait += (Math.min(400, t - this.paceAt) - this.gait) / 12; this.paceAt = t; const ms = this.gait < TICK * 1.15 ? TICK : Math.min(200, Math.round(this.gait / 5) * 5);
    if (Math.abs(ms - this.paceTold) >= 10 || ms === TICK && this.paceTold !== TICK) { this.paceTold = ms; this.send({ t: 'pace', ms }); }
  }
  private wake() {
    if (this.halted || this.clock || !this.busyAny()) return;
    this.clockLast = Date.now();
    this.paceAt = 0;
    // следующий тик — ровно к своему времени. Отстали — догоняем по одному: между тиками ядро успевает принять нажатия, а на экран уходит каждый шаг. Раньше догоняло пачкой до 20 тиков: пока считало
    // пачку, отставало ещё сильнее — на слабом процессоре по полторы секунды не слышало игрока, а мобы прыгали (пользователь, 2026-12-26). Безнадёжное отставание прощаем, как сервер игры
    // («Can't keep up», MinecraftServer.runServer), только раньше: у него порог — две секунды
    const run = () => {
      const me = this.clock, now = Date.now(); if (now - this.clockLast + 1 >= TICK) { // +1: часы целые, таймер мог сработать на долю мс раньше
        const t0 = performance.now(); this.clockLast = Math.max(this.clockLast + TICK, now - LATE * TICK); const before = this.perf.kinds && { ...this.perf.by }; this.slow = ['', 0]; this.tick(1); const mid = performance.now();
        if (!this.busyAny()) { this.stop(); this.idleSince = Date.now(); } this.flush(false); const p = this.perf, d = performance.now(); p.n++; p.ms += d - t0; p.by['отправка'] = (p.by['отправка'] ?? 0) + d - mid; if (d - t0 > p.max) { p.max = d - t0; if (before) { p.worst = Object.fromEntries(Object.entries(p.by).map(([k, v]) => [k, v - (before[k] ?? 0)])); if (this.slow[1]) p.worst['моб:' + this.slow[0]] = this.slow[1]; } } if (this.tap) this.tapped(d - t0); this.keepPace(t0); }
      if (this.clock === me) this.clock = setTimeout(run, Math.max(0, this.clockLast + TICK - Date.now()));
    };
    this.clock = setTimeout(run, TICK);
  }
  /** n тиков мира (тесты и замер зовут напрямую) */
  /** Monster: при них не уснуть; зомбифицированный пиглин мешает, только если зол */
  private static readonly SCARY = /^(zombie|husk|drowned|zombie_villager|zombified_piglin|skeleton|stray|bogged|parched|wither_skeleton|creeper|spider|cave_spider|enderman|silverfish|endermite|blaze|witch|vex|evoker|vindicator|pillager|illusioner|ravager|breeze|guardian|elder_guardian|creaking|warden|piglin|piglin_brute|wither|zoglin|giant)$/;
  /** сон игрока и точка возрождения */
  readonly nap = new Sleep({
    get: (x, y, z) => this.world.at(x, y, z), min: () => this.world.min, biome: (x, y, z) => this.world.biomeAt(x, y, z), dark: () => this.gloom(), hero: () => this.hero(), creative: () => !!this.guard?.inv,
    set: (x, y, z, s) => { this.red.setBlockAndUpdate(x, y, z, s ?? 'minecraft:air'); },
    foe: b => this.entitiesIn(b).some(e => e.kind === 'mob' && !e.removed && Core.SCARY.test((e as Mob).type) && ((e as Mob).type !== 'zombified_piglin' || isAngry(this.mobs.brain(e as Mob)))),
    kick: c => { const e = this.sim.find(o => (o as Mob).bed?.join() === c.join()) as Mob | undefined; if (e) rise(this.mobs.brain(e)); return !!e; },
    boom: ([x, y, z], soft) => { this.send({ t: 'sleep', what: 'blast' }); this.tnt.explode(x + .5, y + .5, z + .5, 5, null, false, true, 0, soft); }, sound: ([x, y, z], ev) => this.snd(x + .5, y + .5, z + .5, ev), tell: e => this.send({ t: 'sleep', ...e }),
    able: () => +this.rule('players_sleeping_percentage') <= 100,
    skip: () => { if (this.day.run) { this.day.t = moveTo(this.day.t, 0); this.tellDay = true; } if (this.rules.turns && this.sky()) reset(this.skies); } });
  private yawOf() { return this.guard?.look?.[0] ?? 0; }
  private doze(a: Extract<Action, { t: 'sleep' }>) {
    if (a.do === 'up') this.nap.wake(a.yaw); else if (a.do === 'respawn') this.nap.respawn(a.k, a.yaw); else if (a.do === 'bed') this.nap.use(P3(a.k), a.yaw, a.home); else this.nap.anchor(P3(a.k), a.item, a.home);
    this.afterSim(this.red.take()); this.wake();
  }
  /** замер (render/deep.ts): тики с прошлого вопроса и из чего они */
  /** графики F3: копится по четыре тика, чтобы не слать каждый */ private tap: { ms: number[], land: number[], by: Record<string, number>, was: number } | null = null;
  private tapped(ms: number) {
    const q = this.tap!, p = this.perf, since = (now: number, was = 0) => now >= was ? now - was : now /* замер начали заново */; q.ms.push(ms); q.land.push(since(p.land.ms, q.was)); q.was = p.land.ms; if (q.ms.length < 4) return;
    this.send({ t: 'ticks', ms: q.ms, land: q.land, by: Object.fromEntries(Object.entries(p.by).map(([k, v]) => [k, since(v, q.by[k])])) }); this.tap = { ms: [], land: [], by: { ...p.by }, was: q.was };
  }
  private perf = blankPerf(); /** самый долгий моб тика */ private slow: [string, number] = ['', 0]; /** приход и уход земли — между тиками */ private timed(f: () => void) { const t = performance.now(); f(); const d = performance.now() - t, l = this.perf.land; l.n++; l.ms += d; l.max = Math.max(l.max, d); }
  private gauge() { { const l = this.light, f = l.settle.bind(l); l.settle = () => { const t = performance.now(), r = f(); this.perf.by['в том числе свет'] = (this.perf.by['в том числе свет'] ?? 0) + performance.now() - t; return r; }; } for (const [k, name] of [['onBlockTicks', 'редстоун'], ['onFluidTicks', 'вода'], ['onChunks', 'рост и появление мобов'], ['onEntities', 'мобы'], ['onBlockEntities', 'печи и сундуки']] as const) { const f = this.level[k]; if (f) this.level[k] = () => { const t = performance.now(); f(); this.perf.by[name] = (this.perf.by[name] ?? 0) + performance.now() - t; }; } }
  tick(n = 1) { for (let i = 0; i < n; i++) { if (this.nap.bed) this.nap.dawn(this.yawOf()); if (this.day.run && ++this.day.t % 200 === 0) this.tellDay = true; if (this.rules.turns) turn(this.skies, this.dice); this.level.tick(); if (this.nap.bed) { this.nap.tick(this.yawOf()); this.afterSim(this.red.take()); } if (this.charts.size) this.survey(); } }
  /** карты в руках (client/charts.ts) */ private charts = new Map<number, { m: Chart, step: number }>(); private inks: number[] = [];
  private survey() {
    const h = this.hero(), w = this.world; if (!h) return; if (this.level.time % 40 === 0 && !this.awake.size) for (const k of this.tops.keys()) { this.untop(k); break; } // верх столбцов — по памяти; самое старое — заново
    const land: Land = { min: w.min, top: (x, z) => w.endless && !w.chunks.has(ck(x >> 6, z >> 6)) ? null : this.topOf(x, z), id: (x, y, z) => w.idAt(x, y, z), ink: i => this.inks[i] ??= inkOf(w.pal[i]), roof: this.hell };
    for (const [id, c] of this.charts) {
      const { m } = c; if (m.lock) continue; const gone = new Set<Flag>(), at = draw(m, land, h.x, h.z, ++c.step, m.flags.length && !this.hell ? (x, z) => { for (const f of m.flags) { const p = P3(f.k); if (p[0] !== x || p[2] !== z) continue; const g = flagAt(f.k, w.get(f.k), this.bes.get(f.k)); if (g?.color !== f.color || g?.name !== f.name) gone.add(f); } } : undefined, 24 /* ponytail: новую карту игра рисует за один тик, у нас — за полсекунды: на телефоне это рывок */);
      if (gone.size) m.flags = m.flags.filter(f => !gone.has(f)); if (at.length || gone.size) this.send({ t: 'chart', id, at, v: at.map(i => m.c[i]), ...(gone.size ? { flags: m.flags } : {}) });
    }
  }
  /** часы мира (ServerClockManager): идут, пока идёт мир; стоял без дела — простой засчитан в catchUp */ readonly day: Clock = { t: MARKS.morning, run: true }; private tellDay = false;
  /** n тиков воды, лавы и огня (тесты зовут напрямую) */
  /** n тиков мира, пока течёт вода (тесты и замер) — вода идёт тиками мира, вместе с остальным */
  tickFluids(n = 1) { for (let i = 0; i < n && this.fluids.busy; i++) this.level.tick(); }
  /** после тиков жидкостей этого тика: лава поджигает (случайные тики), смытое — соседям */
  private fluidsAfter() {
    this.fluids.fireOn = this.rules.fire;
    if (!this.rules.flow && !this.rules.fire) this.fluids.clear(); else this.fluids.step();
    const fc = this.fluids.take(); if (fc.length) { this.grow.touch(fc); if (this.rules.gravity) this.fallTouch(fc); this.looseAfterFluids(fc); if (this.rules.redstone) { const lq = this.red.onLiquid; this.red.onLiquid = undefined; this.red.touch(fc); this.red.take(); this.red.onLiquid = lq; } } // жидкость соседей уже узнала сама (fluids.update); смыло провод — сигнал пропал
  }
  /** SnowyDirtBlock: трава, подзол, мицелий под снегом — «заснеженные» (снег, блок снега, рыхлый снег сверху) */
  private snowy(keys: Iterable<string>) {
    for (const k of keys) { const [x, y, z] = P(k), bk = K(x, y - 1, z), b = this.world.get(bk); if (!b || !b.includes('snowy=')) continue;
      const want = /^minecraft:(snow|snow_block|powder_snow)\b/.test(this.world.get(k) || '') ? 'true' : 'false', now = b.replace(/snowy=(true|false)/, 'snowy=' + want);
      if (now !== b) this.put(bk, now); }
  }
  /** участки 16×16 мира (для льда и снега) */
  private *areas(): Generator<[number, number]> { for (const c of this.world.chunks.values()) for (let i = 0; i < 16; i++) if (!this.afar(c.x * 64 + (i & 3) * 16, c.z * 64 + (i >> 2) * 16)) yield [c.x * 64 + (i & 3) * 16, c.z * 64 + (i >> 2) * 16]; }
  /** есть ли в мире холодный биом (тогда идут тики льда и снега) */
  private cold() {
    const ver = this.world.bioVer * 1024 + BIOMES.size; // данные биомов могли прийти позже
    if (this.coldVer !== ver) { this.coldVer = ver; const c = (b: string) => (BIOMES.get(b)?.t ?? 1) < .15; this.coldAny = this.world.areas.size > 0 || c(this.world.bioDef) || [...new Set(this.world.bio.values())].some(c); }
    return this.coldAny && (this.rules.grow ?? 3) > 0;
  }
  /** осадки и котёл под небом: столбцы — и в тёплых биомах */
  private pours() { if (!this.sky() || !((this.rules.grow ?? 3) > 0)) return false; const { pal, cnt } = this.world; for (let i = 1; i < pal.length; i++) if (cnt[i] > 0 && /^minecraft:(water_|powder_snow_)?cauldron\b/.test(pal[i] ?? '')) return true; return false; }
  private growBusy() { return this.grow.busy || this.cold() || this.pours(); }
  /** n тиков роста (тесты зовут напрямую): выросло — наблюдатели видят, вода и опора узнают */
  tickGrow(n = 1) {
    this.grow.speed = this.rules.grow ?? 3;
    this.weather.speed = this.rules.grow ?? 3; this.weather.snow = !!this.sky(); const cold = this.cold() || this.pours();
    for (let i = 0; i < n; i++) { if (this.grow.busy) this.grow.step(); if (cold) this.weather.step(); } // лёд и снег — теми же случайными тиками
    const wc = this.weather.take(); if (wc.length) this.grow.touch(wc); // новый лёд и снег — в список (тают от света)
    const gc = [...this.grow.take(), ...wc]; if (!gc.length) return; this.snowy(gc);
    this.looseAfterFluids(gc); this.fluids.touch(gc);
    if (this.rules.redstone) { this.red.touch(gc); this.red.take(); }
  }
  /** что поменяли события поршней и их опора внутри тика редстоуна (red.afterEvent) */
  private evCh: string[] = [];
  /** n тиков редстоуна (тесты зовут напрямую) */
  tickRedstone(n = 1) {
    for (let i = 0; i < n && this.red.busy; i++) this.red.tick();
    let rc = [...this.evCh.splice(0), ...this.red.take()]; const all = new Set(rc);
    // поршень сдвинул блоки: заборы и провод пересоединяются, без опоры ломается, песок падает — и снова сигнал (несколько кругов)
    for (let round = 0; rc.length && round < 4; round++) {
      const ch = this.settle(rc); for (const k of ch) all.add(k);
      if (!ch.length) break;
      this.red.touch(ch); rc = this.red.take(); for (const k of rc) all.add(k);
    }
    if (all.size) { this.fluids.touch([...all]); this.grow.touch(all); } // открылась дверь, люк — вода может потечь
  }
  /** после правок редстоуна и поршней: вид от соседей (заборы, провод), опора, падение; что поменялось */
  private settle(keys: string[]) {
    const w = this.world, ch: string[] = [], set = (k: string, s: string | null) => { if ((w.get(k) || null) === s) return; this.put(k, s); ch.push(k); };
    const g = (q: string) => this.red.viewAt(q) ?? w.get(q); // едущий поршнем блок соседи видят как moving_piston (провод к нему не тянется)
    const near = new Set<string>(); for (const k of keys) { near.add(k); const p = P(k); for (const d of Object.values(SIDES)) near.add(K(p[0] + d[0], p[1], p[2] + d[1])); }
    for (const k of near) {
      const s = w.get(k); if (!s || s.startsWith('minecraft:tripwire[')) continue; // нить соединяется сама — формой в редстоуне (как в игре, с её причудами)
      const p = P(k), nb: Record<string, string | undefined> = {}; for (const [n, d] of Object.entries(SIDES)) nb[n] = g(K(p[0] + d[0], p[1], p[2] + d[1]));
      nb.up = g(K(p[0], p[1] + 1, p[2]));
      let c = B.connect(s, nb); if (c.startsWith('minecraft:redstone_wire')) c = wireState(c, (a, b, d) => g(K(p[0] + a, p[1] + b, p[2] + d)), this.env.full, false);
      set(k, c);
    }
    this.loose([...keys, ...ch], k => w.get(k), (k, s) => set(k, s));
    if (this.rules.gravity) this.fallTouch([...keys, ...ch]); // песок, гравий рядом — через 2 тика падать
    return ch;
  }
}

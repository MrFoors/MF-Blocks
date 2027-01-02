// Моб (5е): что у него есть и чем виды отличаются. Каждый вид — в своём файле (animal/, monster/), список видов — kinds.ts,
// жизнь (тик, урон, добыча) — mobs.ts, движение тела — body.ts, ум — ai/brain.ts
import type { Facts, Who } from '../player/feats.ts';
import type { Effects, Fx } from '../player/effects.ts';
import type { Barred } from './bossBar.ts';
import type { Enlisted, Raids } from './raid.ts';
import { f32, type Ent, type Get } from './base.ts';
export type { Ent };
import { PT } from './ai/path.ts';
import type { Brain } from './ai/brain.ts';
import type { GameRandom } from '../random.ts';
import type { Item } from './items.ts';
import type { Leash } from './leash.ts';
import type { Mobs } from './mobs.ts';
import type { Folk } from './npc/job.ts';
import type { Places } from './ai/poi.ts';
import type { World } from '../world/world.ts';
import type { Hive } from '../world/block/entity/beehive.ts';
import type { Container, Stack } from '../world/containers.ts';
import type { Noise, Vibrations } from '../world/vibrations.ts';

export type Mob = Ent & {
  kind: 'mob', type: string, hp: number,
  /** поворот тела (yBodyRot), куда идёт (yRot), голова и её наклон (градусы) */
  yaw: number, rot: number, head: number, pitch: number,
  /** damageCooldownTime, lastHurt, hurtTime, deathTime */
  cd: number, last: number, hurt: number, dead: number,
  /** сколько падает; ambientSoundTime; глубина воды и лавы; воздух под водой */
  fall: number, voice: number, water: number, lava: number, air: number,
  /** пройдено (для звука шагов) и на скольких — следующий шаг */
  walk: number, next?: number,
  /** возраст: < 0 — детёныш (тиков до взрослого), > 0 — отдых после детёныша; любовь (600 тиков); добавка к возрасту от еды и блёстки */
  age: number, love: number, extra: number, glint: number,
  /** последним бил игрок (тик мира); сколько тиков гореть */
  byPlayer?: number, /** опыт забрал катализатор скалка (skipDropExperience) */ eaten?: boolean, fire?: number, /** эффекты (core/player/effects.ts) */ fx?: Effects, /** зомби-житель лечится: сколько тиков осталось; лечит игрок */ cure?: number, /** рыба фугу: раздута 0…2; лиса: что в пасти, пиглин: что в левой руке */ puff?: number, mouth?: string, /** панда: сколько в стопке, что в лапах; лама: сила 1…5 */ stack?: number, might?: number,
  /** приручён (хозяин — игрок), велено сидеть, сидит; окрас и голос */
  /** в руке (зомби, скелеты); поднимает ли вещи; что поднял — упадёт всегда: −1 — рука, 0…3 — место в worn */ tool?: { id: string, count: number, components?: unknown }, picks?: boolean, sure?: number[],
  /** зомби (handleAttributes): ломает ли двери; шанс позвать подмогу; прибавка к устойчивости; во сколько раз дальше видит */ rams?: boolean, calls?: number, stout?: number, keen?: number,
  /** крипер: заряжен молнией — взрыв вдвое сильнее */ charged?: boolean,
  /** курица под маленьким зомби: не несётся, пропадает вдали */ jockey?: boolean,
  /** не пропадает вдали от игрока (setPersistenceRequired) */ keep?: boolean,
  /** стойка для брони: ботинки, поножи, нагрудник, шлем */ worn?: ({ id: string, count: number, components?: unknown } | null)[],
  /** лодка: кто в ней (номера, без игрока), сколько накопила ударов, груз; моб: в какой лодке или на каком мобе сидит, через сколько тиков снова сядет */ crew?: number[], harm?: number, cont?: Container, aboard?: number, shy?: number,
  /** имя с бирки */ name?: string, tame?: boolean, sit?: boolean, pose?: boolean, skin?: string, voiced?: string,
  /** лошади: окрас отметин, нрав 0…100, здоровья всего, скорость, сила прыжка; седло, конская броня и её [очки, прочность]; кто верхом: кнопки, взгляд, заряд прыжка 0…100 */
  marks?: string, temper?: number, full?: number, speed?: number, leap?: number, saddle?: boolean, barding?: string, guard?: [number, number], rider?: { fwd: number, side: number, yaw: number, pitch: number, jump?: number, run?: boolean }, /** сундук осла и мула: что в нём (нет — сундука нет); что подобрали пиглин и житель */ pack?: Stack[],
  /** на поводке: у кого */ leash?: Leash,
  /** разбойники в патруле: главарь ли, идёт ли, куда (PatrollingMonster) */ patrol?: { chief?: boolean, on?: boolean, to?: number[] }, /** в набеге */ raid?: Enlisted, /** вещи испытания: с этих мест не выпадут (−1 — рука, 0…3 — в worn) */ lent?: number[], /** к набегам не присоединяется: ведьма появилась сама (canJoinRaid) */ loner?: boolean,
  /** пострижен; цвет (шерсть, ошейник, муумка) */
  shorn: boolean, color: string,
  /** шалкер: грань, к которой прицепился (0…5: вниз, вверх, север, юг, запад, восток), насколько хочет открыться (0…100), насколько открыт (0…1) */ shell?: { face: number, open: number, peek: number },
  /** скрипун: его сердце */ heart?: number[], /** нюхач копает — пригнулся */ low?: boolean, /** верблюд: лежит ли (или ложится), сколько тиков в этой позе */ kneel?: { down: boolean, t: number },
  /** броненосец: сворачивается, клубком, разворачивается */ curl?: 'rolling' | 'scared' | 'unrolling', /** притворился мёртвым — его не трогают (аксолотль) */ limp?: boolean, /** голема собрал игрок: его не тронет */ made?: boolean,
  /** слизень и лавовый куб: размер (1, 2, 4); коза в прыжке — 0.7 */ size?: number, /** рога козы: 1 — левый, 2 — правый; нет — оба */ horns?: number,
  /** своё у видов: курица — тиков до яйца; крипер — сколько уже шипит; эндермит — сколько прожил; эндермен — блок в руках, утопленник, пиглин — предмет */
  egg: number, fuse?: number, life?: number, carry?: string,
  /** хранитель в земле — вылезает или уходит: не толкают, не ранят, взрыв не задевает */ sunk?: boolean,
  /** медный голем: что держит (со всеми свойствами), окисление 0…3, мак на макушке */ grip?: Item, rust?: number, bloom?: boolean,
  /** ум с памятью (ai/mind.ts): что помнит после перезахода; житель: одежда и профессия; спит: кровать и куда она головой */
  mem?: Record<string, any>, vil?: Folk, bed?: number[], bedSide?: string,
};
/** эффект и на сколько тиков — по сложности (0…3) */
export type Bane = { id: string, ticks: number[] };
/** что падает: предмет («a|b» — один из), от, до; player — только если убил игрок, chance — с какой вероятностью */
export type Drop = { id: string, min: number, max: number, player?: boolean, chance?: number, /** вещь моба, а не таблица (в руке теперь другая — не выпадет): шанс от «Добычи» +1 % за уровень */ gear?: boolean };
export const drop = (id: string, min: number, max: number, o: Partial<Drop> = {}): Drop => ({ id, min, max, ...o }); // числа — из таблиц игры loot_table/entities/<вид>. ponytail: руками; выгрузить MF-GameDump, когда мобов станет много
/** удар: dir — откуда (сущность → бьющий), нет — без толчка */
export type Blow = {
  /** молния: броня считается */ bolt?: boolean, /** бездна (out_of_world) */ abyss?: boolean,
  /** часть дракона, в которую попали */ limb?: number,  dir?: number[], player?: boolean, /** упал, утонул — не пугается (PANIC_CAUSES) */ fall?: boolean, /** не злит и не пугает (MOB_ATTACK_NO_AGGRO: таран) */ mild?: boolean, /** не пугает: ягодный куст (нет в PANIC_CAUSES) */ calm?: boolean, /** снаряд */ shot?: boolean, /** какой: arrow, trident, fireball… */ what?: string, /** удар булавой с падения */ smash?: boolean, /** взрыв */ blast?: boolean, /** огонь: в нём стоит или горит сам */ fire?: 'in' | 'on', /** стрела; пуля шалкера */ arrow?: boolean, bullet?: boolean, /** магия: броня не спасает */ magic?: boolean, /** «Добыча» у того, кто бьёт */ loot?: number, /** «Пробитие»: какая доля брони не в счёт */ breach?: number, /** удар «Заговором огня»: мясо жарится сразу */ smelt?: boolean, /** кто: номер моба, −1 — игрок */ by?: number, /** откуда и куда смотрел: ноги, высота глаз, поворот, наклон */ from?: number[],
};
/** чем ответил моб, когда на него нажали: клиент тратит предмет */
export type Used = 'sit' | 'fed' | 'shear' | 'milk' | 'dye' | 'egg' | 'lit' | 'stew' | 'ride' | 'fish' | 'named' | 'gear';

/** окно лошади (HorseInventoryMenu): слот 0 — седло, 1 — конская броня, с 2 — сундук; что в нём сейчас */
export type Gear = { saddle: boolean, barding: string, /** сундука нет — null */ pack: Stack[] | null, /** сколько мест */ room: number };
/** что игрок делает в окне лошади: open — открыть или закрыть; slot — положил it (null — забрал) */
export type Stable = { open?: boolean, slot?: number, it?: { id: string, count: number, components?: unknown } | null };
/** что игрок делает в окне торговли: buy — купил сделку номер… (n — которая это покупка за окно); say — положил цену: сошлась ли; close — закрыл */
export type Bargain = { buy?: number, n?: number, say?: boolean, close?: boolean };

/** вид моба (EntityTypes, createAttributes, registerGoals): числа и своё поведение. w — все мобы, b — ум */
export type Kind = {
  /** лодка: сама себя двигает (вместо ума и ходьбы); открытый верх столба пузырьков под ней */ boat?: boolean, drives?: (w: Mobs, e: Mob, b: Brain) => void, over?: (e: Mob, b: Brain, down: boolean) => void,
  /** не живой, хоть и среди мобов (кристалл Края): его не замечают */ thing?: boolean, /** смертельный удар: может и не умереть (дракон) */ spared?: (e: Mob, b: Brain) => void,
  /** участвует в набегах (Raider) */ raids?: boolean,
  /** босс: полоска вверху экрана; null — сейчас не показывать (бой ещё не начался) */ bar?: (e: Mob) => Barred | null,
  // тело
  w: number, h: number, eye: number, /** детёныш: ширина, высота, глаза */ baby?: number[], /** размер в этой позе (верблюд лёг) */ posed?: (e: Mob) => [number, number, number] | undefined, /** сколько детёнышу расти (getBabyStartAge, обычно −24000) */ youth?: number, /** не растёт, а маленький — в полтора раза быстрее (Zombie.setBaby) */ ageless?: boolean | 'slow', /** …или своя прибавка: маленький пиглин — в 1.2 раза */ hasty?: number, /** на какую высоту поднимается без прыжка */ step?: number,
  hp: number, armor?: number, /** какая доля магии доходит (ведьма — 0.15, а своя — совсем нет) */ ward?: number, /** не ранится при падении */ noFall?: boolean, /** checkFallDamage пустой: что в воде, узнаёт только в начале тика */ aloof?: boolean, /** всплывает, только когда вода выше (getFluidJumpThreshold, обычно 0.4) */ dip?: number | ((e: Mob) => number), /** в воде и лаве — после движения (travelInFluid) */ bobs?: (e: Mob, b: Brain) => void, /** отлетает по-своему (knockback): true — уже */ kicked?: (b: Brain, power: number) => boolean, /** всплывает по-своему (jumpInLiquid) */ buoy?: number, /** ушла в улей, превратился — в этот тик ещё толкает соседей */ nudges?: boolean, /** дышит под водой */ gills?: boolean | ((e: Mob) => boolean), /** как тормозит в воде (getWaterSlowDown): нет — 0.8 */ wade?: number, /** горит на солнце */ undead?: boolean,
  // голос: громкость, пауза (getAmbientSoundInterval), молчит, чей голос (муумка — коровы), у детёныша свой; шаги — звук блока, а не свой
  vol?: number, quiet: number, mute?: boolean, voice?: string, babyVoice?: boolean, plainSteps?: boolean,
  // после смерти
  loot: Drop[], xp: 'animal' | number | ((e: Mob, b: Brain) => number),
  /** и детёныш даёт опыт (хоглин) */ pupXp?: boolean, /** твёрдый: на нём стоят, в него упираются (шалкер); стоит на месте и не двигается */ solid?: boolean,
  // удар: урон, чем отравит удар или стрела, горящий поджигает
  hit?: number, /** урон, если у каждого свой */ power?: (e: Mob, b: Brain) => number, /** подбрасывает; отшвыривает (ATTACK_KNOCKBACK); на столько дальше достаёт; звук удара */ lift?: number, shove?: number, reach?: number, swing?: string, bane?: Bane, ignites?: boolean,
  // ходьба: скорость, как далеко видит цель, штрафы клеток пути, всплывает ли (FloatGoal), лазает по стенам, тело поворачивается сразу за ходом (чешуйница, эндермит)
  speed: number, /** как далеко ищет путь, если дальше, чем видит; открывает двери */ trek?: number, doors?: boolean, range?: number, malus?: Record<number, number>, swims: boolean, climbs?: boolean, worm?: boolean,
  /** сила прыжка (JUMP_STRENGTH, обычно 0.42); не лазает по лестницам; ездят верхом: на какой высоте сидят и насколько сзади */ leap?: number, noClimb?: boolean, seat?: number, seatBack?: number, /** моб на нём сидит на такой высоте, а игроку нельзя (паук); сам верхом — насколько ниже седла (VEHICLE; обычно 0.7) */ carries?: number, perch?: number,
  /** плывёт со своей скоростью, как аксолотль, но не выныривает */ paces?: boolean, /** под всадником не всплывает (нет в CAN_FLOAT_WHILE_RIDDEN) */ sinksRidden?: boolean,
  /** сейчас его не сдвинуть: ни толчком, ни ударом (скрипун, на которого смотрят) */ rooted?: (b: Brain) => boolean, /** умирает по-своему, каждый тик: true — сам (tickDeath); стоя, не краснея */ dying?: (w: Mobs, e: Mob, b: Brain) => boolean, stands?: (b: Brain) => boolean,
  /** всадник слезает — куда (getDismountLocationForPassenger) */ exit?: (w: Mobs, e: Mob) => number[],
  /** любит темноту; любимый блок вместо дёрна; чем кормить; приручается (TamableAnimal) */
  monster?: boolean, /** сам светится: для него всегда светло */ shines?: boolean, likes?: string, food?: RegExp, tame?: boolean,

  /** во сколько раз больше обычного; огонь и лава не жгут; прыгает иначе: прибавка, а в лаве — своя скорость вверх; свой руль вместо MoveControl; громкость и высота голоса */
  scale?: (e: Mob) => number, fireproof?: boolean, /** ходит по лаве, как по полу (canStandOnFluid) */ wades?: boolean, /** перешагивает заборы (canWalkOverFences) */ fences?: boolean, hop?: (e: Mob, lava: boolean) => { set?: number, add?: number }, steer?: (b: Brain) => void, /** прыгает по-своему (кролик): вместо JumpControl; с какой скоростью идти (setWantedPosition); сила прыжка (getJumpPower); оттолкнулся (jumpFromGround) */ springs?: (b: Brain) => void, pace?: (b: Brain, speed: number) => number, spring?: (e: Mob, b: Brain) => number, sprung?: (e: Mob, b: Brain) => void,
  /** не толкается и его не толкают (летучая мышь); шагов не слышно (MovementEmission.EVENTS); течение не сносит (isPushedByFluid); двигается как есть, без тяжести и ввода (travel) */ airy?: boolean, /** летает, но падает как все (не FlyingAnimal) */ dense?: boolean, /** паутина и рыхлый снег не держат */ unstuck?: boolean, /** летит сквозь блоки (noPhysics) */ ghostly?: boolean, /** чем двигается, если не ногами (createNavigation) */ nav?: 'swim' | 'fly' | 'amphi', /** выныривает (дельфин); на сколько тиков хватает воздуха (обычно 300) */ breach?: boolean, lungs?: number, /** куда можно встать (isStableDestination) */ lands?: (b: Brain, x: number, y: number, z: number) => boolean | undefined, /** ввод в воде — с какой силой; тонет ли понемногу, когда спокоен */ stroke?: number, sinks?: (b: Brain) => boolean, /** плывёт ли сейчас, а не идёт по дну (утопленник) */ dives?: (b: Brain) => boolean, /** дом: дальше стольких блоков не гуляет (setHomeTo; где он — mem.home) */ area?: number | ((e: Mob) => number), /** насколько голова отходит от тела и наклоняется (75 и 40); свой LookControl */ neck?: number, nod?: number, gaze?: (b: Brain) => void, /** как быстро поворачивает голову (getHeadRotSpeed: 10) */ quick?: number, /** путь и кувшинки — по-лягушачьи */ frogs?: boolean, /** детёнышей не бывает, но отдых и любовь считает; вместо детёныша (spawnChildFromBreeding) */ adults?: boolean, bears?: (w: Mobs, e: Mob, b: Brain) => void, /** через сколько пройденного — следующий шаг (1) */ stride?: number, /** вырос */ grew?: (w: Mobs, e: Mob) => void, /** голова: still — не поворачивает, keep — наклон держит (LookControl) */ heads?: (b: Brain) => 'still' | 'keep' | undefined, /** на сколько блоков больше 3 падает без урона (SAFE_FALL_DISTANCE) */ soft?: number, /** на столько меньше урон от падения */ pads?: number, /** отрава от удара, если у каждого своя */ baneOf?: (e: Mob) => Bane, silent?: boolean, steady?: boolean, drifts?: boolean, /** двигается так же, но воздух тормозит; steered — и слушается руля (travelFlying) */ glides?: boolean | 'steered', /** и слушается ввода: сила толчка (travelFlying) */ thrust?: number, /** тело поворачивается по-своему (BodyRotationControl) */ turn?: (b: Brain) => void, loud?: (e: Mob) => number, tone?: (e: Mob, r: Brain['rnd']) => number,
  /** не отбрасывается (KNOCKBACK_RESISTANCE 0…1); кого не трогает (canAttack); бросает в цель (performRangedAttack); задел соседа (doPush), задели его (push) */
  heavy?: number, spares?: (e: Mob, id: number, o: Mob | null) => boolean, throws?: (w: Mobs, e: Mob, t: Ent, b: Brain) => void, bumps?: (w: Mobs, e: Mob, o: Mob, b: Brain) => void, bumped?: (w: Mobs, e: Mob, by: Ent, b: Brain) => void,
  /** задел живого, и игрока (doPush) — до толчка */ rubs?: (b: Brain, o: Ent) => void, /** путь: подъём не дороже */ flat?: boolean,
  /** откликается ли на зов соседа (alertOther) */ heeds?: (e: Mob) => boolean,
  /** registerGoals */ goals: (b: Brain) => void,
  /** удар приняли на щит (blockedByItem): куда отлетит закрывшийся */ parried?: (w: Mobs, e: Mob, t: Ent, b: Brain) => number[] | undefined,
  /** начало тика; true — моба больше нет */ begin?: (w: Mobs, e: Mob, b: Brain) => boolean | void,
  /** перед умом (начало aiStep); часть ума после пути (customServerAiStep) */ wake?: (w: Mobs, e: Mob, b: Brain) => void, think?: (b: Brain) => void,
  /** поводок потянул (onElasticLeashPull) */ pulled?: (w: Mobs, e: Mob, b: Brain) => void,
  /** не двигается сам (isImmobile вместо «умер»); правит всадник (travelRidden); шаг вместо обычного звука */ still?: (e: Mob, b: Brain) => boolean, ridden?: (w: Mobs, e: Mob, b: Brain) => void, tread?: (w: Mobs, e: Mob, b: Brain, s: string) => void,
  /** конец aiStep; конец тика */ live?: (w: Mobs, e: Mob, b: Brain) => void, tick?: (w: Mobs, e: Mob, b: Brain) => void,
  /** нажали предметом (mobInteract): null — ничего, undefined — дальше общее (корм) */ use?: (w: Mobs, e: Mob, item: string, b: Brain, it?: Item) => Used | null | undefined, /** проигрыватель играет (раз в секунду) или замолчал */ tune?: (e: Mob, b: Brain, at: number[], on: boolean) => void, /** торговля (MerchantMenu): купил сделку, положил в слоты цену, закрыл окно */ trade?: (w: Mobs, e: Mob, b: Brain, what: Bargain) => void, /** окно лошади */ stable?: (w: Mobs, e: Mob, b: Brain, what: Stable) => void, /** поел корм */ ate?: (w: Mobs, e: Mob) => void,
  /** подбросил ударом (HoglinBase.throwTarget): толчок; heavy — насколько тот не поддаётся */ toss?: (e: Mob, t: Ent, b: Brain, heavy?: number) => number[] | undefined,
  /** ударила молния (thunderHit); fresh — эта молния впервые; true — стал другим или ей всё равно: ни урона, ни огня */ zapped?: (w: Mobs, e: Mob, fresh: boolean) => boolean | void,
  /** убил моба (killedEntity) */ slew?: (w: Mobs, e: Mob, o: Mob, b: Brain) => void,
  /** какой детёныш у a и b (getBreedOffspring); каким появляется из яйца (finalizeSpawn) */ child?: (w: Mobs, a: Mob, b: Mob, r: Brain['rnd']) => Partial<Mob>, hatch?: (w: Mobs, e: Mob, x: number, y: number, z: number) => void,
  /** какой звук издаёт */ sound?: (e: Mob, b: Brain, what: 'ambient' | 'hurt' | 'death') => string,
  /** hurtServer: harm — обычный урон */ hurt?: (e: Mob, by: Blow, b: Brain, harm: (dmg?: number) => boolean, dmg: number) => boolean, /** чего пугается */ fears?: (by: Blow, e: Mob) => boolean, /** что ещё падает (dropCustomDeathLoot) */ dies?: (w: Mobs, e: Mob) => void, /** приземлился */ fell?: (e: Mob, w: Mobs) => void, /** моба убирают из мира */ gone?: (w: Mobs, e: Mob, b: Brain) => void,
  /** сменил цель (setTarget); вес клетки (getWalkTargetValue); больше здоровья у приручённого; насколько ниже 3 блоков спрыгнет за целью */ target?: (b: Brain, v: number | null, was: number | null) => void, value?: (b: Brain, x: number, y: number, z: number) => number | undefined, maxHp?: (e: Mob) => number, brave?: (e: Mob) => number,
  /** для показа: окрас (coat), что делает (act), сколько ещё жуёт траву — см. MobView */ coat?: (e: Mob, b?: Brain) => string, act?: (e: Mob, b: Brain) => number, eating?: (b: Brain) => number,
};
export const animal = { quiet: 120, xp: 'animal' as const, swims: true, malus: { [PT.NEAR_FIRE]: 16, [PT.FIRE]: -1 } as Record<number, number> };
/** монстры (Monster) — новый вид пиши сюда: их боятся кролик и лиса */
const MONSTERS = 'zombie|zombie_villager|husk|skeleton|stray|bogged|parched|creeper|spider|cave_spider|enderman|silverfish|endermite|wither_skeleton|zombified_piglin|blaze|vindicator|pillager|evoker|vex|witch|ravager|drowned|guardian|elder_guardian|zoglin|piglin|piglin_brute|breeze|warden|creaking|wither';
export const MONSTER = new RegExp(`^(${MONSTERS})$`);
/** враги (Enemy) — ещё и те, кто не Monster: на них нападают големы */
export const ENEMY = new RegExp(`^(${MONSTERS}|slime|magma_cube|phantom|ghast|hoglin|shulker)$`);
/** нежить: вред её лечит, яд не берёт */
export const UNDEAD = /^(zombie|zombie_villager|husk|drowned|zombified_piglin|skeleton|stray|bogged|parched|wither_skeleton|phantom|zoglin|camel_husk|skeleton_horse|zombie_horse|zombie_nautilus|wither)$/;
/** чей-то питомец: лиса и оцелот игроку только доверяют */
export const owned = (o: Mob) => !!o.tame && !/^(fox|ocelot)$/.test(o.type);
export const monster = { quiet: 80, xp: 5, monster: true };

/** для показа: номер, место, поворот тела, головы, наклон головы, вид, красный ли, тик смерти + 1 (0 — жив), на земле ли, сколько ещё жуёт траву, детёныш ли, шерсть (цвет; «-» — пострижена), что делает (1 — руки подняты, 2 — горит, 4 — натягивает лук, 8 — шипит, 16 — эндермен или волк зол, 32 — сидит, 64 — просит еду, 128 — отряхивается, 256 — мокрый, кошка: 512 — лежит, 1024 — крадётся, 2048 — бежит), сколько раз ударил */
export type MobView = [number, number, number, number, number, number, number, string, number, number, number, number, number, string, number, number, /** имя */ string?, /** броня и вещь в руке: ботинки, поножи, нагрудник, шлем, рука (JSON) */ string?];

/** что мобам нужно от мира — даёт ядро (server/core.ts) */
export type Bout = { at: number[], gems: number, fresh: boolean, killed: (e: Mob) => void, broke: (gem: Mob, byPlayer: boolean) => void };
/** ломают ли мобы мир, роняют ли добычу и остаются ли вещи от подушек, лодок, поводков (mob_griefing, mob_drops, entity_drops) */
export const griefs = (env: { on?: (rule: string) => boolean }) => env.on?.('mob_griefing') !== false, spills = (env: { on?: (rule: string) => boolean }) => env.on?.('mob_drops') !== false, remains = (env: { on?: (rule: string) => boolean }) => env.on?.('entity_drops') !== false;
export type MobEnv = {
  /** полная ли луна */ full?: () => boolean, /** событие для достижений игрока (core/player/feats.ts) */ feat?: (trigger: string, facts: Facts) => void,
  /** правило max_entity_cramming */ cram?: () => number, /** включено ли правило игры (rules.ts); нет — все по умолчанию */ on?: (rule: string) => boolean,
  /** порыв ветра */ gale: (e: Mob, x: number, y: number, z: number, r: number) => void,
  /** бой с драконом: центр, живых кристаллов на столбах, первый ли это дракон; умер, кристалл разрушен. Нет боя — null */ bout?: (e: Mob) => Bout | null,
  /** живые и игрок (не творческий) в коробке, кроме самого; ломает ли дракон блоки; искра взрыва; дохнул шаром: откуда и куда; облако дыхания; убрать облако; кристалл, что его лечил, разрушен */
  around: (b: number[], e: Mob) => Ent[], wreck: () => boolean, boomlet: (x: number, y: number, z: number) => void, breathe: (e: Mob, at: number[], d: number[]) => void, cloud: (e: Mob, at: number[], r: number, ticks: number, amp: number, grow: number) => Ent, clear: (o: Ent) => void, gemGone: (dragon: Mob, gem: Mob, byPlayer: boolean) => void,
  world: World, get: Get, minY: number, list: Ent[], nextId: () => number, random: () => number, time: () => number,
  // мир: свет 0…15, открытое небо, ночь, дождь, биом; луч упирается в блок
  /** одиночный мир: вдали от игрока пропадают */ fades?: () => boolean,
  /** Незер ли */ hell?: () => boolean, /** Край ли */ end?: () => boolean, light: (x: number, y: number, z: number) => number, /** свет днём: блоков, с небом (sky) — ярче из двух */ lit: (x: number, y: number, z: number, sky: boolean) => number, sky: (x: number, y: number, z: number) => boolean, /** темно снаружи (isDarkOutside) */ night: () => boolean, /** время суток, 0…23999 */ day: () => number, rain: () => boolean, /** дождь ли в этой клетке: под небом и не снег */ rainAt?: (x: number, y: number, z: number) => boolean, biome: (x: number, y: number, z: number) => string, blocked: (a: number[], b: number[]) => boolean,
  // игрок: глаза над ногами, что в руках, куда смотрит (в тыкве — null), в этой ли коробке; творческий или мирная сложность — не трогать; сложность 0…3
  player: () => Ent | null, eye: () => number, /** насколько ближе надо подойти, чтобы заметить невидимого (getVisibilityPercent); 1 — виден */ veil: () => number, /** завитки эффектов вокруг моба */ swirl: (e: Mob, l: [string, Fx][]) => void, hold: () => string[], gaze: () => number[] | null, touches: (b: number[]) => boolean, safe: () => boolean, /** игрок бежит или едет */ rushes: () => boolean, diff: () => number, /** надето ли на нём золото (PIGLIN_SAFE_ARMOR) */ gold: () => boolean,
  // менять мир: поставить блок с обновлением, сломать, поставить, если встанет (рука эндермена), съесть траву (below — дёрн), взорваться
  set: (x: number, y: number, z: number, s: string | null) => void, destroy: (x: number, y: number, z: number) => void, place: (e: Mob, x: number, y: number, z: number, s: string) => boolean, eat: (x: number, y: number, z: number, below: boolean) => void, explode: (e: Mob, r: number, y?: number) => void, /** сигнал редстоуна в клетке или рядом (getBestOwnOrNeighbourSignal) */ powered: (x: number, y: number, z: number) => boolean,
  /** нить и плиты (true — клетка пройдена) */ inside: (x: number, y: number, z: number, s: string, e: Ent, from: number[], to: number[]) => boolean,
  /** сердце скрипуна в клетке: держит ли этого; его ударили */ heart: (at: number[]) => { holds: (id: number) => boolean, struck: () => void } | null,
  /** сундуки в коробке клеток; сундук в клетке — обе половины, вещи, крышка (со звуком); null — заперт сверху блоком или кошкой; заперт ли он сам */ chests: (a: number[], b: number[]) => number[][], chest: (at: number[]) => Chest | null, lidStuck: (at: number[]) => boolean,
  /** улей в клетке: войти; подрастить посев (и искры) */ hive: (x: number, y: number, z: number) => { full: Hive['full'], fire: Hive['fire'], enter: (e: Mob) => void } | null, tend: (x: number, y: number, z: number, s: string) => void,
  /** костная мука по посеву — подействовала ли; в компостер: предмет (null — забрать готовое) — какой уровень стал; звук и искры после засыпки */ meal: (x: number, y: number, z: number, r: { int(n: number): number }) => boolean, /** собрал урожай */ reap: (x: number, y: number, z: number) => void, /** вытоптал грядку */ trample: (x: number, y: number, z: number) => void, compost: (c: number[], id: string | null) => number, filled: (c: number[], grew: boolean) => void,
  /** раздавил одно яйцо черепахи; есть ли они где-нибудь */ crush: (x: number, y: number, z: number) => void, eggs: () => boolean,
  /** трещины на блоке от моба: 0…9, −1 — убрать (destroyBlockProgress) */ crack: (e: Mob, at: number[], stage: number) => void, /** может ли в этой клетке появиться подмога зомби */ muster: (type: string, x: number, y: number, z: number) => boolean,
  /** звук в точке; на сколько сдвинулся игрок за тик; творческий режим или редактор — предметы не тратятся */ noiseAt: (x: number, y: number, z: number, ev: string) => void, pace: () => number[], rich: () => boolean,
  /** ударил (doHurtTarget) — ранил ли; выстрелил */ strike: (e: Mob, t: Ent) => boolean | void, shoot: (e: Mob, t: Ent) => void, /** протаранил: урон, сила толчка, откуда бежал (x, z) */ ram: (e: Mob, t: Ent, dmg: number, power: number, dir: number[], /** злит (обычный удар, не таран) */ angers?: boolean) => void, /** откусил от ростка: стало s */ nibble: (x: number, y: number, z: number, s: string) => void, /** крошки из-под лап: клетка и что роет */ dig: (x: number, y: number, z: number, s: string) => void, /** облако чернил в сторону d */ ink: (e: Mob, d: number[], glow: boolean) => void, /** бросил огненный шар: откуда и в какую сторону */ spit: (e: Mob, at: number[], d: number[], what?: 'fireball' | 'wither_skull' | 'blue_skull') => void, /** бросил трезубец; выстрелил из арбалета (bolt) */ hurl: (e: Mob, t: Ent, what?: 'trident' | 'bolt') => void, /** ранил издали (луч) или уколол (thorns) */ zap: (e: Mob, t: Ent, dmg: number, thorns?: boolean, push?: number[], /** без толчка */ still?: boolean) => void, /** первая свободная клетка над блоками (Heightmap) */ roof: (x: number, z: number) => number, /** бросил снежок; плюнул */ lob: (e: Mob, t: Ent, what?: 'llama_spit') => void,
  /** вихрь бросил заряд ветра: откуда и в какую сторону */ gust: (e: Mob, at: number[], d: number[]) => void, /** первая форма блока на пути (ClipContext.COLLIDER): точка, грань, клетка */ clip: (a: number[], b: number[]) => number[] | null,
  /** стоит на блоке: датчик и крикун скалка */ stepOn: (e: Mob, at: number[]) => void,
  /** кто слушает вибрации; что-то шумнуло: событие, где, кто, у какого блока */ vibes: Vibrations, noise: (ev: Noise, at: number[], who?: Ent | null, state?: string | null) => void, /** вибрация летит к мобу: откуда и сколько тиков */ ripple: (from: number[], e: Mob, ticks: number) => void,
  /** хранитель ударил звуком: откуда, куда, сколько клеток видно волну */ sonic: (e: Mob, t: Ent, at: number[], d: number[], steps: number) => void,
  /** пуля шалкера */ bullet: (e: Mob, t: Ent, axis: number) => void, /** переместился: откуда и куда — портальные искры */ blink: (from: number[], to: number[]) => void,
  /** клыки из земли: где, куда смотрят (радианы), через сколько тиков; бросил зелье; здоровье и эффекты цели; искры ведьмы */ fangs: (e: Mob, x: number, y: number, z: number, a: number, warm: number) => void, potion: (e: Mob, t: Ent, id: string) => void, vitals: (t: Ent) => { hp: number, fx: (id: string) => boolean }, spell: (e: Mob, what: 'witch') => void,
  /** сел игроку на плечо */ perch: (e: Mob) => boolean,
  /** предметы рядом, которые можно поднять (насколько шире и выше своей коробки); any — и только что брошенные; моб взял один (all — всю стопку, one или число — столько, а остальные лежат, где лежали), остальное — на землю */ loose: (e: Mob, w: number, h: number, any?: boolean) => Ent[], grab: (e: Mob, i: Ent, all?: boolean | 'one' | number) => string, /** обмен с пиглином: что даст за слиток */ barter: () => Item[], /** выпадают ли вещи из блоков (BLOCK_DROPS) */ spills: () => boolean, /** выбросил предмет (откуда, сколько тиков не поднять) */ toss: (id: string | Item, at: number[], wait?: number, v?: [number, number, number]) => void, /** игрок плывёт (isSwimming); дать ему эффект */ swims: () => boolean, bless: (id: string, ticks: number, amp?: number) => void,
  /** выпало, как из блока (Block.popResource) */ pop: (x: number, y: number, z: number, it: { id: string, count: number, components?: unknown }) => void,
  raids: Raids, /** повесить рамку с вещью (корабль Края) */ hang?: (f: { pos: number[], facing: string, item: string }) => void, /** зазвонил в колокол; запустил фейерверк */ chime: (c: number[]) => void, rocket: (e: Mob, components: unknown) => void, /** «Герой деревни» у игрока: уровень, 0 — нет */ heroic: () => number, /** насколько местность опасна: 0…1 (getSpecialMultiplier) */ harsh: () => number,
  /** предмет выпал из моба; опыт (one — одним шариком) */ drop: (e: Mob, dy: number, id: string, count: number) => Ent, xp: (e: Mob, n: number, one?: boolean) => void,
  // звук и искры: сердечки (или блёстки роста), дымок — не приручился, облачка вокруг (исчез), одно облачко, брызги, шаг, след переноса
  sound: (e: Mob, ev: string, vol: number, pitch: number) => void, hearts: (e: Mob, n: number, glint?: boolean | 'angry') => void, smoke: (e: Mob) => void, poof: (e: Mob) => void, puff: (x: number, y: number, z: number) => void, splash: (e: Mob, v: number[]) => void, step: (e: Mob, s: string) => void, trail: (e: Mob, from: number[]) => void,
  /** окно торговли: показать сделки, как сейчас (n — сколько покупок учтено); null — закрыть */ shop: (e: Mob, n: number | null) => void,
  /** окно лошади: что в нём; null — закрыть */ gear: (e: Mob, g: Gear | null) => void,
  /** всадник слез — вот куда; ушибся вместе с лошадью */ unride: (at: number[]) => void, riderFell: (dmg: number) => void,
};
export type Chest = { cells: number[][], empty: () => boolean, has: (id: string) => boolean, /** взять из первого занятого слота */ take: (n: number) => Item | null, /** положить; остаток */ put: (it: Item) => Item | null, lid: (open: boolean) => void };
export type Feud = { id: number, at: number } | null;
/** то же и другие мобы — для ума */
export type AiEnv = MobEnv & {
  /** сдвинуть на его скорость прямо сейчас (Entity.move) */ shift: (e: Mob) => void, /** бросить в цель (Kind.throws) */ throwAt: (e: Mob, t: Ent) => void,
  /** голос (playAmbientSound) */ murmur: (e: Mob) => void, eyeOf: (e: Mob) => number, /** живой моб по номеру */ find: (id: number) => Mob | null, /** мобы рядом (без type — того же вида): насколько шире и выше своей коробки */ kin: (e: Mob, w: number, h: number, type?: RegExp) => Mob[],
  /** убегает ли (PanicGoal) */ panics: (e: Mob) => boolean, /** родился детёныш */ /** ребёнок жителей: без любви и опыта */ heir: (a: Mob, b: Mob) => Mob, birth: (a: Mob, b: Mob) => void, /** появился сам (trySpawnMob) */ summon: (type: string, x: number, y: number, z: number, yaw: number) => void, /** призван (голова — случайно) */ born: (type: string, x: number, y: number, z: number) => Mob, /** превратился (Mob.convertTo) */ convert: (e: Mob, type: string) => void, /** шалкеры рядом — твёрдые */ shells: Set<Mob>, /** перекрасить */ dye: (e: Mob, color: string) => void, /** подрос на столько секунд */ ageUp: (e: Mob, sec: number) => void, /** зовёт соседей (alertOthers) */ alert: (e: Mob, foe: number, range: number, grown?: boolean) => void,
  /** кто последним ранил игрока и кого последним ударил он */ feud: () => { by: Feud, hit: Feud }, /** переместиться на пол под точкой (randomTeleport) */ warp: (e: Mob, x: number, y: number, z: number) => boolean, /** моба больше нет */ remove: (e: Mob) => void, /** сбросила всадника */ buck: (e: Mob) => void,
  /** живые рядом, и игрок */ living: (e: Mob, r: number) => Ent[], /** места деревни */ places: Places, /** случайное мира (level.random) */ luck: GameRandom, /** ум другого моба */ mind: (e: Mob) => Brain, /** сказать своим голосом */ say: (e: Mob, ev: string) => void,
  /** время суток, 0…23999; ночь или дождь: пчёлы сидят в улье */ clock: () => number, dusk: () => boolean, /** сверка с записью игры: случайное — от зёрен записи */ taped: () => boolean,
};
/** краски, которые смешиваются в крафте, — смесь, иначе — цвет одного из родителей (DyeColor.getMixedColor) */
const MIX: Record<string, string> = { 'red yellow': 'orange', 'blue white': 'light_blue', 'red white': 'pink', 'black white': 'gray', 'gray white': 'light_gray', 'blue green': 'cyan', 'blue red': 'purple', 'pink purple': 'magenta', 'green white': 'lime' };
export const mixed = (a: string, b: string, random: () => number) => a === b ? a : MIX[[a, b].sort().join(' ')] ?? (random() < .5 ? a : b);
/** цвет краски по названию предмета */
export const dyeOf = (item: string) => /^(\w+)_dye$/.exec(item)?.[1];
/** getVoicePitch: детёныш — выше */
export const tone = (e: Mob, r: Brain['rnd']) => f32(f32(f32(r.float() - r.float()) * f32(.2)) + (e.age < 0 ? 1.5 : 1));
/** случайная добавка к высоте звука: 1 ± k */
export const shaky = (r: Brain['rnd'], k = .2) => f32(f32(f32(r.float() - r.float()) * f32(k)) + 1);
/** что о мобе знают условия; away — где он */
export const whoOf = (e: Mob): Who => ({ type: e.type, baby: e.age < 0, variant: e.type === 'frog' ? e.skin ?? 'temperate' : e.skin || (e.type === 'wolf' ? 'pale' : undefined), captain: !!e.patrol?.chief, away: [e.x, e.y, e.z] });

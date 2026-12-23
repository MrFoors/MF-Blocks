// Мобы (5е): LivingEntity — ходит (поведение — ai.ts), падает, скользит, плавает, получает урон и толчок, умирает (20 тиков лежит). Горит, лазает, шипит (шаг 4).
// Порядок тика — как в игре: baseTick (течение, перезарядка урона, смерть, голос) → aiStep (малая скорость — в ноль, serverAiStep, прыжок,
// travel) → блоки, через которые прошёл → толкает соседей (pushEntities). Размеры, здоровье, звуки — EntityTypes и классы мобов.
import { bubble } from './tnt.ts';
import type { GameRandom } from '../random.ts';
import { Brain, type AiEnv, type Mind } from './ai.ts';
import { PT } from './path.ts';
import { info, FLAG } from '../world/game.ts';
import { fluidOf } from '../world/fluid.ts';
import { msin, mcos } from './xp.ts';
import { FOOD } from '../world/gen/items.ts';
import { box, boxesNear, eachInside, f32, fluidPush, friction, move, nm, onPos, secTouch, type Ent, type Get } from './base.ts';

export type Mob = Ent & { kind: 'mob', type: string, /** поворот тела (yBodyRot), куда идёт (yRot), голова и её наклон (градусы) */ yaw: number, rot: number, head: number, pitch: number, hp: number,
  /** damageCooldownTime, lastHurt, hurtTime, deathTime */ cd: number, last: number, hurt: number, dead: number, fall: number, /** ambientSoundTime */ voice: number, water: number, lava: number, /** воздух под водой */ air: number, /** пройдено (для звука шагов) и на скольких — следующий шаг */ walk: number, next?: number, /** возраст: < 0 — детёныш (тиков до взрослого), > 0 — отдых после детёныша; любовь (600 тиков); добавка к возрасту от еды и блёстки */ age: number, love: number, extra: number, glint: number, /** овца: пострижена, цвет; курица: тиков до яйца */ shorn: boolean, color: string, egg: number, /** последним бил игрок */ byPlayer?: number, /** сколько тиков гореть; крипер: сколько уже шипит (взрыв на 30) */ fire?: number, fuse?: number, /** эндермит: сколько прожил */ life?: number, /** эндермен: блок в руках */ carry?: string, /** приручён (хозяин — игрок), велено сидеть, сидит; окрас и голос волка */ tame?: boolean, sit?: boolean, pose?: boolean, skin?: string, voiced?: string };
/** эффект и на сколько тиков — по сложности (0…3) */
export type Bane = { id: string, ticks: number[] };
type Drop = { id: string, min: number, max: number, player?: boolean, chance?: number };
type Kind = { w: number, h: number, eye: number, hp: number, armor?: number, xp: 'animal' | number, /** громкость голоса */ vol?: number, /** getAmbientSoundInterval */ quiet: number, mute?: boolean, /** FloatGoal */ swims: boolean, noFall?: boolean, /** детёныш: ширина, высота, глаза */ baby?: number[], /** что падает: предмет, от, до; player — только если убил игрок, chance — с какой вероятностью */ loot: Drop[], /** дышит под водой (нежить) */ gills?: boolean, /** горит на солнце */ undead?: boolean, /** чей голос (муумка — коровы) */ voice?: string, /** урон удара */ hit?: number, /** чем отравит удар или стрела */ bane?: Bane, /** на какую высоту поднимается без прыжка */ step?: number } & Omit<Mind, 'float'>;
const drop = (id: string, min: number, max: number, o: Partial<Drop> = {}): Drop => ({ id, min, max, ...o }); // числа — из таблиц игры loot_table/entities/<вид>. ponytail: руками для восьми; для остальных мобов — выгрузить MF-GameDump
const animal = { quiet: 120, xp: 'animal' as const, swims: true, stroll: 1, look: 6, malus: { [PT.NEAR_FIRE]: 16, [PT.FIRE]: -1 } }, monster = { quiet: 80, xp: 5, monster: true, stroll: 1, look: 8 };
const CLAW = [drop('string', 0, 2), drop('spider_eye', -1, 1, { player: true })], bones = (tip?: string) => [drop('arrow', 0, 2), drop('bone', 0, 2), ...(tip ? [drop('tipped_arrow#' + tip, 0, 1, { player: true })] : [])];
/** родня: тот же ум, другие числа (Husk, Stray, Bogged, Parched, CaveSpider, Silverfish, Endermite, MushroomCow). ponytail: кадавр в воде не становится зомби */
const KIN = (): Record<string, Kind> => { const z = { ...monster, w: .6, h: 1.95, eye: 1.74, hp: 20, swims: false, gills: true }, bow = { ...z, hunt: 'bow' as const, h: 1.99, speed: .25 }, bug = { ...monster, w: .4, h: .3, eye: .13, hp: 8, swims: true, speed: .25, worm: true, loot: [] }; return {
  husk: { ...z, hunt: 'zombie', armor: 2, speed: f32(.23), range: 35, hit: 3, bane: { id: 'hunger', ticks: [0, 0, 140, 280] }, loot: [drop('rotten_flesh', 0, 2), drop('iron_ingot|carrot|potato', 1, 1, { player: true, chance: .025 })] },
  stray: { ...bow, undead: true, bane: { id: 'slowness', ticks: [600, 600, 600, 600] }, loot: bones('slowness') }, bogged: { ...bow, undead: true, hp: 16, slowBow: true, bane: { id: 'poison', ticks: [100, 100, 100, 100] }, loot: bones('poison') }, parched: { ...bow, hp: 16, slowBow: true, bane: { id: 'weakness', ticks: [600, 600, 600, 600] }, loot: bones('weakness') },
  cave_spider: { ...monster, hunt: 'spider', w: .7, h: .5, eye: .45, hp: 12, swims: true, speed: f32(.3), hit: 2, bane: { id: 'poison', ticks: [0, 0, 140, 300] }, loot: CLAW }, enderman: { ...monster, hunt: 'enderman', w: .6, h: 2.9, eye: 2.55, hp: 40, swims: true, speed: f32(.3), range: 64, step: 1, hit: 7, malus: { [PT.WATER]: -1 }, loot: [drop('ender_pearl', 0, 1)] }, cat: { ...animal, hunt: 'cat', tame: true, w: .6, h: .7, eye: .35, hp: 10, speed: f32(.3), panic: 1.5, stroll: .8, look: 10, hit: 3, noFall: true, baby: [.3, .35, .34375], food: /^(cod|salmon)$/, loot: [drop('string', 0, 2)] }, wolf: { ...animal, hunt: 'wolf', tame: true, w: .6, h: .85, eye: .68, hp: 8, vol: .4, speed: f32(.3), panic: 1.5, look: 8, hit: 4, baby: [.3, .425, .34375], food: /^((cooked_)?(beef|chicken|mutton|porkchop|rabbit|cod|salmon)|rotten_flesh|tropical_fish|pufferfish|rabbit_stew)$/, malus: { ...animal.malus, [PT.SNOW]: -1, [PT.ON_SNOW]: -1 }, loot: [] }, silverfish: { ...bug, hunt: 'silverfish', hit: 1 }, endermite: { ...bug, hunt: 'endermite', hit: 2, xp: 3 },
  mooshroom: { ...animal, w: .9, h: 1.4, eye: 1.3, hp: 10, vol: .4, voice: 'cow', speed: f32(.2), panic: 2, baby: [.45, .7, .69], food: /^wheat$/, tempt: 1.25, follow: 1.25, likes: 'mycelium', loot: [drop('leather', 0, 2), drop('beef', 1, 3)] } }; };
export const MOBS: Record<string, Kind> = {
  cow: { ...animal, w: .9, h: 1.4, eye: 1.3, hp: 10, vol: .4, speed: f32(.2), panic: 2, baby: [.45, .7, .69], food: /^wheat$/, tempt: 1.25, follow: 1.25, loot: [drop('leather', 0, 2), drop('beef', 1, 3)] }, pig: { ...animal, w: .9, h: .9, eye: .765, hp: 10, speed: .25, panic: 1.25, baby: [.45, .45, .40625], food: /^(carrot|potato|beetroot|carrot_on_a_stick)$/, tempt: 1.2, follow: 1.1, loot: [drop('porkchop', 1, 3)] }, sheep: { ...animal, w: .9, h: 1.3, eye: 1.235, hp: 8, speed: f32(.23), panic: 1.25, eats: true, baby: [.45, .65, .65625], food: /^wheat$/, tempt: 1.1, follow: 1.1, loot: [drop('mutton', 1, 2)] },
  chicken: { ...animal, w: .4, h: .7, eye: .644, hp: 4, noFall: true, speed: .25, panic: 1.4, baby: [.3, .4, .28125], food: /^(wheat|melon|pumpkin|beetroot|torchflower)_seeds$|^pitcher_pod$/, tempt: 1, follow: 1.1, loot: [drop('feather', 0, 2), drop('chicken', 1, 1)], malus: { ...animal.malus, [PT.WATER]: 0 } },
  zombie: { ...monster, hunt: 'zombie', undead: true, hit: 3, w: .6, h: 1.95, eye: 1.74, hp: 20, armor: 2, swims: false, gills: true, speed: f32(.23), range: 35, loot: [drop('rotten_flesh', 0, 2), drop('iron_ingot|carrot|potato', 1, 1, { player: true, chance: .025 })] }, skeleton: { ...monster, hunt: 'bow', undead: true, w: .6, h: 1.99, eye: 1.74, hp: 20, swims: false, gills: true, speed: .25, loot: [drop('arrow', 0, 2), drop('bone', 0, 2)] },
  ...KIN(),
  creeper: { ...monster, hunt: 'creeper', w: .6, h: 1.7, eye: 1.445, hp: 20, swims: true, mute: true, speed: .25, stroll: .8, loot: [drop('gunpowder', 0, 2)] }, spider: { ...monster, hunt: 'spider', w: 1.4, h: .9, eye: .65, hp: 16, swims: true, speed: f32(.3), stroll: .8, loot: [drop('string', 0, 2), drop('spider_eye', -1, 1, { player: true })] },
};
/** размер сейчас: у детёныша — свой */
export const bodyOf = (type: string, baby: boolean) => { const m = MOBS[type], b = baby && m.baby; return b ? { w: b[0], h: b[1], eye: b[2] } : { w: m.w, h: m.h, eye: m.eye }; };
const eyeH = (e: Mob) => f32(bodyOf(e.type, e.age < 0).eye);
/** цвета шерсти при появлении из яйца (SheepColorSpawnRules, умеренный климат): вес. ponytail: в тёплых и холодных биомах — свои */
const WOOL: [string, number][] = [['black', 5], ['gray', 5], ['light_gray', 5], ['brown', 3], ['white', 81.836], ['pink', .164]];
/** ягнёнок от двух цветов: краски, которые смешиваются в крафте, — смесь, иначе — цвет одного из родителей (DyeColor.getMixedColor) */
const MIX: Record<string, string> = { 'red yellow': 'orange', 'blue white': 'light_blue', 'red white': 'pink', 'black white': 'gray', 'gray white': 'light_gray', 'blue green': 'cyan', 'blue red': 'purple', 'pink purple': 'magenta', 'green white': 'lime' };
/** для показа: номер, место, поворот тела, головы, наклон головы, вид, красный ли, тик смерти + 1 (0 — жив), на земле ли, сколько ещё жуёт траву, детёныш ли, шерсть (цвет; «-» — пострижена), что делает (1 — руки подняты, 2 — горит, 4 — натягивает лук, 8 — шипит, 16 — эндермен или волк зол, 32 — сидит, 64 — просит еду, 128 — отряхивается, 256 — мокрый, кошка: 512 — лежит, 1024 — крадётся, 2048 — бежит), сколько раз ударил */
export type MobView = [number, number, number, number, number, number, number, string, number, number, number, number, number, string, number, number];
/** удар: dir — откуда (сущность → бьющий), нет — без толчка */
export type Blow = { dir?: number[], player?: boolean, /** упал — не пугается (PANIC_CAUSES) */ fall?: boolean, /** снаряд */ shot?: boolean, /** взрыв */ blast?: boolean, /** кто: номер моба, −1 — игрок */ by?: number };
export type MobEnv = Omit<AiEnv, 'eyeOf' | 'panics' | 'kin' | 'birth' | 'alert' | 'find' | 'warp' | 'stare' | 'feud' | 'shook'> & {
  /** биом в клетке */ biome: (x: number, y: number, z: number) => string, /** дымок — не приручился */ smoke: (e: Mob) => void,
  /** эндермен переместился: откуда */ warped: (e: Mob, from: number[]) => void,
  /** крипер взорвался */ boom: (e: Mob) => void, /** облачко взрыва (муумка стала коровой) */ burst: (x: number, y: number, z: number) => void, /** идёт дождь */ rain: () => boolean,
  random: () => number, list: Ent[], nextId: () => number,
  sound: (e: Mob, ev: string, vol: number, pitch: number) => void,
  /** исчез после смерти (событие 60 — облачка) */ poof: (e: Mob) => void,
  /** предмет выпал из моба */ drop: (e: Mob, dy: number, id: string, count: number) => Ent, /** сердечки (или блёстки роста) вокруг моба */ hearts: (e: Mob, n: number, glint?: boolean) => void,
  /** опыт за убитого игроком (dropExperience); one — одним шариком (детёныш) */ xp: (e: Mob, n: number, one?: boolean) => void,
  /** нить и плиты (true — клетка пройдена) */ inside: (x: number, y: number, z: number, s: string, e: Ent, from: number[], to: number[]) => boolean,
  /** вошёл в воду (doWaterSplashEffect) */ splash: (e: Mob, v: number[]) => void, /** шаг по блоку */ step: (e: Mob, s: string) => void,
};
const CLIMB = /^(ladder|vine|scaffolding|weeping_vines(_plant)?|twisting_vines(_plant)?|cave_vines(_plant)?)$/, COOKED: Record<string, string> = { beef: 'cooked_beef', porkchop: 'cooked_porkchop', mutton: 'cooked_mutton', chicken: 'cooked_chicken', potato: 'baked_potato' }; // furnace_smelt: умер горящим
/** окрасы кошек (CatVariants; полностью чёрная — у хижины ведьмы и в полнолуние) */
const CATS = ['tabby', 'black', 'red', 'siamese', 'british_shorthair', 'calico', 'persian', 'ragdoll', 'white', 'jellie'];
/** окрас волка по биому (WolfVariants), голоса (WolfSoundVariants) */
const PELT: [string, RegExp][] = [['spotted', /savanna/], ['snowy', /^grove$/], ['black', /^old_growth_pine_taiga$/], ['ashen', /^snowy_taiga$/], ['rusty', /jungle/], ['woods', /^forest$/], ['chestnut', /^old_growth_spruce_taiga$/], ['striped', /badlands/]], VOICES = ['', 'puglin', 'sad', 'angry', 'grumpy', 'big', 'cute'];
const GRAVITY = .08, D = f32(Math.PI / 180);

export class Mobs {
  env: MobEnv; changed = new Set<Mob>(); gone: number[] = []; private sent = new Map<number, string>(); private brains = new WeakMap<Mob, Brain>(); /** сцена из игры: номера мобов и их зёрна */ replay?: any[][];
  /** ум моба: после загрузки мира — новый */
  brain(e: Mob) { let b = this.brains.get(e); if (!b) { const m = MOBS[e.type]; e.rot ??= e.yaw; e.air ??= 300; e.walk ??= 0; e.step ??= m.step ?? .6; e.age ??= 0; e.love ??= 0; e.extra ??= 0; e.glint ??= 0; e.shorn ??= false; e.color ??= 'white'; this.brains.set(e, b = new Brain(e, this.ai, { ...m, float: m.swims, maxHp: m.hp }, () => eyeH(e), this.env.random() * 2 ** 48)); e.egg ??= b.rnd.int(6000) + 6000; } return b; }
  private ai: AiEnv;
  /** в клетке поменялась форма — кто через неё шёл, ищет путь заново */
  blockChanged(x: number, y: number, z: number) { for (const e of this.env.list) if (e.kind === 'mob') this.brains.get(e as Mob)?.blockChanged(x, y, z); }
  constructor(env: MobEnv) { this.env = env; this.ai = { ...env, eyeOf: eyeH, panics: e => this.brain(e).panics, eat: (e, x, y, z, below) => { env.eat(e, x, y, z, below); e.shorn = false; if (e.age < 0) this.ageUp(e, 60, false); this.changed.add(e); }, // Sheep.ate: шерсть отросла
    birth: (a, b) => this.birth(a, b), find: id => (env.list.find(o => o.id === id && o.kind === 'mob' && !o.removed && (o as Mob).hp > 0) as Mob | undefined) ?? null,
    alert: (e, foe, range) => { for (const o of this.ai.kin(e, range, 10)) { const b = this.brain(o); if (o !== e && b.foe === null && !o.tame === !e.tame && !(o.tame && foe === -1)) b.foe = foe; } },
    warp: (e, x, y, z) => this.warp(e, x, y, z), stare: e => env.sound(e, 'entity.enderman.stare', 2.5, 1),
    feud: () => { if (this.struck && env.time() - this.struck.at > 100) this.struck = null; return { by: this.struck, hit: this.hit }; }, shook: (e, pitch) => env.sound(e, 'entity.wolf.shake', .4, pitch),
    kin: (e, w, h, type) => { const a = box(e); return env.list.filter(o => { if (o.kind !== 'mob' || (type ? !type.test((o as Mob).type) : (o as Mob).type !== e.type) || o.removed) return false; const b = box(o); return b[0] < a[3] + w && b[3] > a[0] - w && b[1] < a[4] + h && b[4] > a[1] - h && b[2] < a[5] + w && b[5] > a[2] - w; }) as Mob[]; } }; }
  /** кто последним ранил игрока, кого последним ударил игрок */ struck: { id: number, at: number } | null = null; private hit: { id: number, at: number } | null = null;
  /** setAge: стал взрослым или детёнышем — другой размер */
  setAge(e: Mob, age: number) { const was = e.age < 0; e.age = age; if (was !== age < 0) { const b = bodyOf(e.type, age < 0); e.wide = f32(b.w) / 2; e.tall = f32(b.h); this.changed.add(e); } }
  /** AgeableMob.ageUp: на сколько секунд подрос; от еды (fed) — ещё и добавка к отдыху, блёстки */
  private ageUp(e: Mob, sec: number, fed: boolean) { const n = Math.min(0, e.age + sec * 20), d = n - e.age; this.setAge(e, n); if (fed) { e.extra += d; if (!e.glint) e.glint = 40; } if (e.age === 0) this.setAge(e, e.extra); }
  /** Animal.spawnChildFromBreeding */
  private birth(a: Mob, b: Mob) {
    const r = this.brain(a).rnd; let color = 'white'; if (a.type === 'sheep') color = MIX[[a.color, b.color].sort().join(' ')] ?? (this.env.random() < .5 ? a.color : b.color); else if (a.type === 'mooshroom') color = a.color === b.color && r.int(1024) === 0 ? a.color === 'brown' ? 'red' : 'brown' : r.int(2) ? a.color : b.color; else if (MOBS[a.type].tame) return this.pup(a, b, r); else r.int(2); // вид (тёплый, холодный) — от одного из родителей
    this.setAge(a, 6000); this.setAge(b, 6000); a.love = b.love = 0; this.env.hearts(a, 7); this.env.xp(a, r.int(7) + 1, true); this.child(a, color); // опыт — раньше детёныша
  }
  /** Wolf.getBreedOffspring: окрас — одного из родителей, ошейник — смесь цветов, хозяин — тот же */
  private pup(a: Mob, b: Mob, r: GameRandom) {
    const skin = (r.int(2) ? a : b).skin, voiced = a.type === 'wolf' ? VOICES[r.int(7)] : '', color = a.color === b.color ? a.color : MIX[[a.color, b.color].sort().join(' ')] ?? (this.env.random() < .5 ? a.color : b.color);
    if (a !== b) { this.setAge(a, 6000); this.setAge(b, 6000); a.love = b.love = 0; this.env.hearts(a, 7); this.env.xp(a, r.int(7) + 1, true); } const c = this.child(a, a.tame ? color : 'red'); Object.assign(c, { skin, voiced }); if (a.tame) { c.tame = true; if (a.type === 'wolf') c.hp = 40; }
  }
  private child(a: Mob, color: string) { const c = this.born(a.type, a.x, a.y, a.z); c.color = color; this.setAge(c, -24000); return c; }
  /** появился сам (детёныш, чешуйница из блока): голова — случайно (yHeadRot = random · 2π) */
  born(type: string, x: number, y: number, z: number) { const head = +(String(this.replay?.[0]?.[8]).split(':')[3] ?? NaN), c = this.spawn(type, x, y, z, 0)!; c.head = f32(head >= 0 ? head : Math.random() * Math.PI * 2); if (this.replay) this.brain(c).rnd.seed(0n); return c; }
  /** нажали предметом (Mob.interact, mobInteract): что вышло — ответ клиенту, он тратит предмет; null — ничего */
  use(e: Mob, item: string): 'sit' | 'fed' | 'shear' | 'milk' | 'dye' | 'egg' | 'lit' | 'stew' | null {
    if (e.hp <= 0 || e.removed) return null; const m = MOBS[e.type], b = this.brain(e), baby = e.age < 0; this.changed.add(e);
    if (item === e.type + '_spawn_egg') { if (!m.baby) return null; if (m.tame) { this.pup(e, e, b.rnd); return 'egg'; } if (e.type === 'mooshroom') { if (b.rnd.int(1024)) b.rnd.int(2); } else if (e.type !== 'sheep') b.rnd.int(2); this.child(e, e.color); return 'egg'; }
    if (e.type === 'creeper' && /^(flint_and_steel|fire_charge)$/.test(item)) { this.env.sound(e, item === 'fire_charge' ? 'item.firecharge.use' : 'item.flintandsteel.use', 1, f32(f32(b.rnd.float() * f32(.4)) + f32(.8))); b.lit = true; return 'lit'; }
    if (e.type === 'sheep' && item === 'shears') { if (e.shorn || baby) return null; const r = b.rnd; this.env.sound(e, 'entity.sheep.shear', 1, 1);
      for (let n = 1 + (this.counts?.shift() ?? Math.floor(this.env.random() * 3)); n > 0; n--) { const i = this.env.drop(e, 1, e.color + '_wool', 1), q = () => f32(f32(r.float() - r.float()) * f32(.1)); i.vx += q(); i.vy += f32(r.float() * f32(.05)); i.vz += q(); } e.shorn = true; return 'shear'; }
    if (e.type === 'bogged' && item === 'shears' && !e.shorn) { this.env.sound(e, 'entity.bogged.shear', 1, 1); for (let i = 0; i < 2; i++) this.env.drop(e, e.tall!, this.env.random() < .5 ? 'brown_mushroom' : 'red_mushroom', 1); e.shorn = true; return 'shear'; }
    if (e.type === 'mooshroom' && item === 'shears' && !baby) { this.env.sound(e, 'entity.mooshroom.shear', 1, 1); this.remove(e); // MushroomCow.shear → convertTo: стала коровой
      const c = this.born('cow', e.x, e.y, e.z); Object.assign(c, { yaw: e.yaw, rot: e.rot, pitch: e.pitch, hp: e.hp, vx: e.vx, vy: e.vy, vz: e.vz, onGround: e.onGround, love: e.love, age: e.age }); this.env.burst(e.x, e.y + e.tall! / 2, e.z); for (let i = 0; i < 5; i++) this.env.drop(c, c.tall!, e.color === 'brown' ? 'brown_mushroom' : 'red_mushroom', 1); return 'shear'; }
    if (e.type === 'mooshroom' && item === 'bowl' && !baby) { this.env.sound(e, 'entity.mooshroom.milk', 1, 1); return 'stew'; }
    if (/^(cow|mooshroom)$/.test(e.type) && item === 'bucket' && !baby) { this.env.sound(e, 'entity.cow.milk', 1, 1); return 'milk'; }
    if (e.type === 'cat') { const eat = () => this.env.sound(e, `entity.${this.voice(e)}.eat`, 1, 1), food = m.food!.test(item); // Cat.mobInteract
      if (!e.tame) { if (food) { if (b.rnd.int(3) === 0) { e.tame = e.sit = true; this.env.hearts(e, 7); } else this.env.smoke(e); eat(); return 'fed'; } }
      else { const c = /^(\w+)_dye$/.exec(item)?.[1]; if (c && c !== e.color) { e.color = c; return 'dye'; } if (food && e.hp < m.hp) { e.hp = Math.min(m.hp, e.hp + (FOOD[item]?.[0] ?? 1)); eat(); return 'fed'; }
        if (food && e.age === 0 && e.love <= 0 || food && baby) eat(); else { e.sit = !e.sit; return 'sit'; } } }
    if (e.type === 'wolf') { // Wolf.mobInteract. ponytail: волчьей брони ещё нет
      if (e.tame) { if (m.food!.test(item) && e.hp < 40) { e.hp = Math.min(40, e.hp + 2 * (FOOD[item]?.[0] ?? 1)); return 'fed'; }
        const c = /^(\w+)_dye$/.exec(item)?.[1]; if (c) { if (c !== e.color) { e.color = c; return 'dye'; } }
        if (!(m.food!.test(item) && (baby || e.age === 0 && e.love <= 0))) { e.sit = !e.sit; b.calm(); return 'sit'; } }
      else if (item === 'bone' && !b.mad) { if (b.rnd.int(3) === 0) { e.tame = e.sit = true; e.hp = 40; b.calm(); this.env.hearts(e, 7); } else this.env.smoke(e); return 'fed'; } }
    if (m.food?.test(item) && item !== 'carrot_on_a_stick') { const eat = () => { if (e.type === 'pig') { const r = b.rnd; this.env.sound(e, baby ? 'entity.baby_pig.eat' : 'entity.pig.eat', 1, this.pitch(e, r)); } };
      if (e.age === 0 && e.love <= 0) { e.love = 600; this.env.hearts(e, 7); eat(); return 'fed'; }
      if (baby) { this.ageUp(e, Math.trunc(f32(Math.trunc(-e.age / 20) * f32(.1))), true); eat(); return 'fed'; } return null; }
    const dye = /^(\w+)_dye$/.exec(item)?.[1]; if (dye && e.type === 'sheep' && !e.shorn && e.color !== dye) { e.color = dye; this.env.sound(e, 'item.dye.use', 1, 1); return 'dye'; }
    return null;
  }
  /** сцена из игры: сколько лишней шерсти выпало (LootTable — своё случайное) */ counts?: number[];
  /** AgeableMob.aiStep, Animal.aiStep: возраст, любовь, сердечки */
  private grow(e: Mob, r: GameRandom) {
    const spot = () => { r.double(); r.double(); r.double(); }; // getRandomX, getRandomY, getRandomZ
    if (e.glint > 0) { if (e.glint % 4 === 0) { spot(); this.env.hearts(e, 1, true); } e.glint--; }
    if (e.hp > 0) { if (e.age < 0) this.setAge(e, e.age + 1); else if (e.age > 0) this.setAge(e, e.age - 1); }
    if (e.age !== 0) e.love = 0; if (e.love > 0 && --e.love % 10 === 0) { r.gauss(); r.gauss(); r.gauss(); spot(); this.env.hearts(e, 1); }
  }
  spawn(type: string, x: number, y: number, z: number, yaw = 0) {
    const m = MOBS[type]; if (!m) return null;
    const e: Mob = { id: this.replay?.shift()?.[0] ?? this.env.nextId(), kind: 'mob', step: m.step ?? .6, age: 0, love: 0, extra: 0, glint: 0, shorn: false, color: 'white', egg: this.replay ? 1e6 : 6000 + Math.floor(this.env.random() * 6000), rot: yaw, air: 300, walk: 0, type, wide: f32(m.w) / 2, tall: f32(m.h), x, y, z, vx: 0, vy: 0, vz: 0, xo: x, yo: y, zo: z, tickCount: 0, removed: false, onGround: false, support: null, path: [],
      yaw, head: yaw, pitch: 0, hp: m.hp, cd: 0, last: 0, hurt: 0, dead: 0, fall: 0, voice: 0, water: 0, lava: 0 };
    this.env.list.push(e); secTouch(e); this.changed.add(e); return e;
  }
  /** SpawnEggItem.useOn: блок без формы — в его клетку, иначе — в соседнюю со стороны нажатия; на верх блока — встать на него (getYOffset) */
  egg(type: string, x: number, y: number, z: number, d: number[]) {
    const own = boxesNear(this.env.get, this.env.minY, [x, y, z, x + 1, y + 1, z + 1], [0, 0, 0]).some(b => b[6] === x && b[7] === y && b[8] === z);
    if (own) { x += d[0]; y += d[1]; z += d[2]; }
    let top = y; const m = MOBS[type]; if (!m) return null;
    if (own && d[1] > 0) { const w = m.w / 2, a = [x + .5 - w, y - 1, z + .5 - w, x + .5 + w, y + 1, z + .5 + w]; top = y - 1; // вниз не больше 2 — с высоты y + 1
      for (const b of boxesNear(this.env.get, this.env.minY, a, [0, 0, 0])) if (b[0] < a[3] && b[3] > a[0] && b[2] < a[5] && b[5] > a[2] && b[4] <= y + 1 + 1e-7 && b[4] > top) top = b[4]; }
    const e = this.spawn(type, x + .5, top, z + .5, this.env.random() * 360)!; let n = this.env.random() * 100; if (type === 'wolf') { e.skin = PELT.find(p => p[1].test(this.env.biome(x, y, z)))?.[0] ?? ''; e.voiced = VOICES[Math.floor(this.env.random() * 7)]; } if (type === 'cat') { e.skin = CATS[Math.floor(this.env.random() * CATS.length)]; e.voiced = this.env.random() < .5 ? '' : 'royal'; } e.color = type === 'mooshroom' || m.tame ? 'red' : WOOL.find(c => (n -= c[1]) < 0)?.[0] ?? 'white'; return e;
  }
  remove(e: Ent) { e.removed = true; const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.changed.delete(e as Mob); this.sent.delete(e.id); this.gone.push(e.id); }

  /** LivingEntity.isInWall: глаза в глухом блоке */
  private inWall(e: Mob) {
    const w = f32(f32(e.wide! * 2) * f32(.8)) / 2, y = e.y + eyeH(e);
    for (let x = Math.floor(e.x - w); x <= Math.floor(e.x + w); x++) for (let z = Math.floor(e.z - w); z <= Math.floor(e.z + w); z++) { const s = this.env.get(x, Math.floor(y), z), i = s ? info(s) : null; if (i && i.flags & FLAG.conductor && i.flags & FLAG.collisionFull) return true; }
    return false;
  }
  /** Entity.updateFluidInteraction: глубина, течение; вошёл — брызги (их случайное — по порядку игры) */
  private fluid(e: Mob, b: Brain) {
    const v = [e.vx, e.vy, e.vz], fl = fluidPush(e, this.env.get); e.water = fl.water; e.lava = fl.lava;
    if (fl.water > 0) { e.fall = 0; if (!b.wet && !b.first) { const r = b.rnd; r.float(); r.float(); for (let i = 0, n = Math.ceil(f32(1 + f32(f32(e.wide! * 2) * 20))) * 5; i < n; i++) r.double(); this.env.splash(e, v); } }
    b.wet = fl.water > 0; return fl;
  }
  tick(e: Mob) {
    const m = MOBS[e.type], b = this.brain(e), r = b.rnd, p = this.env.player(); e.xo = e.x; e.yo = e.y; e.zo = e.z; if (m.worm) e.yaw = e.rot; // Silverfish.tick
    if (e.type === 'creeper' && e.hp > 0) { const f = e.fuse ?? 0; if (b.lit) b.swell = 1; if (b.swell > 0 && !f) this.env.sound(e, 'entity.creeper.primed', 1, .5); e.fuse = Math.max(0, f + b.swell); if (e.fuse >= 30) { this.remove(e); this.env.boom(e); return; } } // Creeper.tick
    if (!p || (p.x - e.x) ** 2 + (p.y - e.y) ** 2 + (p.z - e.z) ** 2 < 1024) b.noAction = 0; // checkDespawn: дальше 32 блоков от игрока не гуляют; игрока нет (редактор) — гуляют все
    this.fluid(e, b); if (e.water > 0 || this.env.rain() && this.sunlit(e)) e.fire = 0; if (e.fire! > 0) { if (e.fire! % 20 === 0 && !(e.lava > 0)) this.hurt(e, 1); e.fire!--; } // baseTick: горит — урон раз в секунду
    if (e.lava > 0) { e.fall *= .5; this.hurt(e, 4); e.fire = Math.max(e.fire ?? 0, 300); } b.first = false; // lavaHurt
    if (e.y < this.env.minY - 64) { this.remove(e); return; }
    if (e.hp > 0) { if (this.inWall(e)) this.hurt(e, 1, { fall: true }); const h = e.y + eyeH(e), s = this.env.get(Math.floor(e.x), Math.floor(h), Math.floor(e.z)) ?? undefined, f = m.gills ? null : fluidOf(s); // тонет: воздуха на 15 секунд, потом 2 урона в секунду
      if (f?.t === 'water' && nm(s) !== 'bubble_column' && h < Math.floor(h) + (f.src ? 1 : f.a / 9)) { if (--e.air <= -20) { e.air = 0; this.hurt(e, 2, { fall: true }); } } else if (e.air < 300) e.air = Math.min(300, e.air + 4); }
    if (e.hurt > 0) e.hurt--; if (e.cd > 0) e.cd--;
    if (e.hp <= 0) { if (++e.dead >= 20) { this.env.poof(e); this.remove(e); return; } }
    else if (r.int(1000) < e.voice++) { e.voice = -m.quiet; if (!m.mute) this.say(e, 'ambient'); }
    if (b.hurtBy && (e.tickCount - b.hurtBy.at > 100 || !(b.hurtBy.id < 0 ? p : this.ai.find(b.hurtBy.id)))) b.hurtBy = null; if (b.pull >= 0) b.pull++;
    if (m.hunt === 'enderman') b.anger(); if (b.noJump > 0) b.noJump--; // aiStep
    if (Math.abs(e.vx) < .003) e.vx = 0; if (Math.abs(e.vy) < .003) e.vy = 0; if (Math.abs(e.vz) < .003) e.vz = 0;
    b.xxa = f32(b.xxa * f32(.98)); b.zza = f32(b.zza * f32(.98)); // applyInput
    if (e.hp <= 0) { b.jumping = false; b.xxa = b.zza = 0; } else b.step();
    if (b.jumping) { const water = e.water > 0, lava = e.lava > 0, h = lava ? e.lava : e.water, th = eyeH(e) < .4 ? 0 : .4, wet = water && h > 0;
      if (wet && !(e.onGround && !(h > th)) || lava && !(e.onGround && e.lava <= th)) e.vy += f32(.04); // jumpInLiquid
      else if ((e.onGround || wet && h <= th) && b.noJump === 0) { e.vy = Math.max(f32(f32(.42) * (nm(this.env.get(...onPos(e, f32(.500001), this.env.get))) === 'honey_block' ? .5 : 1)), e.vy); b.noJump = 10; if (b.runs) { const a = f32(e.rot * D); e.vx += -msin(a) * .2; e.vz += mcos(a) * .2; } } // jumpFromGround
    } else b.noJump = 0;
    this.travel(e, b, e.water > 0, e.lava > 0);
    this.effects(e); if (e.removed) return;
    if (e.hp > 0) this.pushOthers(e);
    if (m.hunt === 'enderman' && (e.water > 0 || this.env.rain() && this.sunlit(e))) this.hurt(e, 1, { fall: true }); // isSensitiveToWater
    if (m.baby) this.grow(e, r);
    if (m.undead && e.hp > 0 && !this.env.night()) { const br = b.magic(); if (br > .5 && f32(r.float() * 30) < f32(f32(br - f32(.4)) * 2) && !(e.water > 0) && !this.env.rain() && this.sunlit(e)) e.fire = Math.max(e.fire ?? 0, 160); } // burnUndead: 8 секунд
    if (e.type === 'chicken' && !e.onGround && e.vy < 0) e.vy *= .6; // Chicken.aiStep
    if (e.type === 'chicken' && e.hp > 0 && e.age >= 0 && --e.egg <= 0) { this.env.drop(e, 0, 'egg', 1); this.env.sound(e, 'entity.chicken.egg', 1, f32(f32(f32(r.float() - r.float()) * f32(.2)) + 1)); e.egg = r.int(6000) + 6000; }
    if (e.type === 'wolf') { b.turnBody(); b.dry(e.water > 0 || this.env.rain() && this.sunlit(e)); } else b.turnBody(); /* tickHeadTurn */ if (e.type === 'cat' && e.hp > 0) { if (b.lured && !e.tame && e.tickCount % 100 === 0) this.env.sound(e, `entity.${this.voice(e)}.beg_for_food`, 1, 1); if (b.lying && e.tickCount % 5 === 0) this.env.sound(e, `entity.${this.voice(e)}.purr`, f32(f32(.6) + f32(f32(.4) * f32(r.float() - r.float()))), 1); } /* Cat.tick */ if (m.hunt === 'spider') b.climbing = !!e.hcol; if (e.type === 'endermite') { e.life = (e.life ?? 0) + 1; if (e.life >= 2400) { this.remove(e); return; } } // живёт 2 минуты
    if (JSON.stringify(this.pack(e)) !== this.sent.get(e.id)) this.changed.add(e); // стоит — клиенту слать нечего
  }
  private sunlit(e: Mob) { return this.env.sky(Math.floor(e.x), Math.floor(e.y + eyeH(e)), Math.floor(e.z)); }
  /** что видит клиент */
  pack(e: Mob) { const b = this.brains.get(e), m = MOBS[e.type]; return [e.id, e.x, e.y, e.z, e.yaw, e.head, e.pitch, e.type, e.hurt > 0 || e.hp <= 0 ? 1 : 0, e.hp <= 0 ? e.dead + 1 : 0, e.onGround ? 1 : 0, this.brains.get(e)?.eating ?? 0, e.age < 0 ? 1 : 0, e.type === 'sheep' ? (e.shorn ? '-' : '') + e.color : e.type === 'mooshroom' ? e.color : m.tame ? `${e.skin ?? ''}:${e.tame ? e.color + ':' + Math.ceil(e.hp) : ''}` : e.type === 'enderman' ? e.carry ?? '' : e.shorn ? '-' : '', (b?.angry ? 1 : 0) | (e.fire! > 0 ? 2 : 0) | (b && b.pull >= 0 ? 4 : 0) | (b && b.swell > 0 ? 8 : 0) | (b?.creepy || e.type === 'wolf' && b?.mad ? 16 : 0) | (e.pose ? 32 : 0) | (b?.begs ? 64 : 0) | (b && b.shake >= 0 ? 128 : 0) | (b?.soaked ? 256 : 0) | (b?.lying ? 512 : 0) | (b?.sneaks ? 1024 : 0) | (b?.runs ? 2048 : 0), b?.swings ?? 0] as MobView; }
  take() { const set = [...this.changed].map(e => { const p = this.pack(e); this.sent.set(e.id, JSON.stringify(p)); return p; }), gone = this.gone; this.changed.clear(); this.gone = []; return { set, gone }; }

  /** LivingEntity.travel: ввод (zza — вперёд) → скорость; в воздухе — трение блока × 0.91, вниз 0.08, × 0.98; в воде — × 0.8, вниз 0.08 / 16; в лаве — × 0.5, вниз 0.08 / 4 */
  private travel(e: Mob, b: Brain, water: boolean, lava: boolean) {
    const get = this.env.get, falling = e.vy <= 0, y0 = e.y, x0 = e.x, z0 = e.z, deep = water ? e.water : e.lava; let fr = 1;
    if (!water && !lava && e.onGround) { const p = onPos(e, f32(.500001), get); fr = friction(get(p[0], p[1], p[2])); }
    { const sp = water || lava || !e.onGround ? f32(.02) : fr > f32(.6) ? f32(b.speed * f32(f32(.21600002) / f32(f32(fr * fr) * fr))) : b.speed, l = b.xxa * b.xxa + b.zza * b.zza; // moveRelative
      if (l >= 1e-7) { const k = l > 1 ? 1 / Math.sqrt(l) : 1, X = b.xxa * k * sp, Z = b.zza * k * sp, s = msin(f32(e.rot * D)), c = mcos(f32(e.rot * D)); e.vx += X * c - Z * s; e.vz += Z * c + X * s; } }
    const ladder = () => b.climbing || CLIMB.test(nm(get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)))), air = !water && !lava, L = f32(.15);
    if (air && ladder()) { e.fall = 0; e.vx = Math.max(-L, Math.min(L, e.vx)); e.vz = Math.max(-L, Math.min(L, e.vz)); e.vy = Math.max(e.vy, -L); } // handleOnClimbable
    e.path = []; move(e, get, this.env.minY, GRAVITY); if (air && (e.hcol || b.jumping) && ladder()) e.vy = .2;
    if (!(e.water > 0)) this.fluid(e, b); // checkFallDamage
    if (!(e.water > 0) && e.y < y0) e.fall += y0 - e.y; if (e.onGround) this.land(e);
    this.steps(e, b, f32(Math.hypot(e.x - x0, e.z - z0) * f32(.6)));
    if (water) { const k = f32(.8); e.vx *= k; e.vy *= k; e.vz *= k; e.vy = this.sink(e, falling); this.climbOut(e, y0); }
    else if (lava) { if (deep <= (eyeH(e) < .4 ? 0 : .4)) { e.vx *= .5; e.vy *= f32(.8); e.vz *= .5; e.vy = this.sink(e, falling); } else { e.vx *= .5; e.vy *= .5; e.vz *= .5; } e.vy -= GRAVITY / 4; this.climbOut(e, y0); }
    else { const k = f32(fr * f32(.91)); e.vx *= k; e.vy = (e.vy - GRAVITY) * f32(.98); e.vz *= k; }
  }
  /** getFluidFallingAdjustedMovement */
  private sink(e: Mob, falling: boolean) { return falling && Math.abs(e.vy - .005) >= .003 && Math.abs(e.vy - GRAVITY / 16) < .003 ? -.003 : e.vy - GRAVITY / 16; }
  /** jumpOutOfFluid: упёрся в берег, а выше свободно — выпрыгивает */
  private climbOut(e: Mob, y0: number) {
    if (!e.hcol) return; const d = [e.vx, e.vy + f32(.6) - e.y + y0, e.vz], a = box(e).map((v, i) => v + d[i % 3]), get = this.env.get;
    if (boxesNear(get, this.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] - 1e-7 && b[3] > a[0] + 1e-7 && b[1] < a[4] - 1e-7 && b[4] > a[1] + 1e-7 && b[2] < a[5] - 1e-7 && b[5] > a[2] + 1e-7)) return;
    for (let x = Math.floor(a[0]); x < Math.ceil(a[3]); x++) for (let y = Math.floor(a[1]); y < Math.ceil(a[4]); y++) for (let z = Math.floor(a[2]); z < Math.ceil(a[5]); z++) if (fluidOf(get(x, y, z) ?? undefined)) return;
    e.vy = f32(.3);
  }
  /** applyMovementEmissionAndPlaySound: шаг слышно раз в 1/0.6 блока; плывёт — всплеск (звука нет, но случайное тратится) */
  private steps(e: Mob, b: Brain, d: number) {
    if (MOBS[e.type].worm) return; // MovementEmission.EVENTS: шагов не слышно
    e.walk = f32(e.walk + d); if (!(e.walk > (e.next ?? 1))) return; const get = this.env.get, at = get(...onPos(e, f32(1e-5), get)), leg = get(...onPos(e, f32(.2), get));
    if (!at || !e.onGround && !(e.water > 0)) return; e.next = Math.trunc(e.walk) + 1; if (e.onGround) { if (leg) this.env.step(e, leg); } else { b.rnd.float(); b.rnd.float(); } // в воздухе шаг ждёт земли
  }
  /** causeFallDamage: дальше 3 блоков — по урону за блок; курица — нет. ponytail: сено, слизь и мёд не смягчают — шаг 2 */
  private land(e: Mob) {
    const n = Math.floor(e.fall + 1e-6 - 3); if (e.type === 'creeper' && e.fall > 0) e.fuse = Math.min(25, (e.fuse ?? 0) + Math.trunc(e.fall * 1.5)); e.fall = 0; if (n <= 0 || MOBS[e.type].noFall || e.hp <= 0) return;
    this.env.sound(e, MOBS[e.type].monster ? n > 4 ? 'entity.hostile.big_fall' : 'entity.hostile.small_fall' : n > 4 ? 'entity.generic.big_fall' : 'entity.generic.small_fall', 1, 1); this.hurt(e, n, { fall: true });
  }
  private voice(e: Mob) { return e.age < 0 ? 'baby_' + e.type : e.type + (e.voiced ? '_' + e.voiced : ''); }
  private say(e: Mob, what: 'ambient' | 'hurt' | 'death') {
    if (e.type === 'cat') { const r = this.brain(e).rnd, w = what !== 'ambient' ? what : !e.tame ? 'stray_ambient' : e.love > 0 ? 'purr' : r.int(4) === 0 ? 'purreow' : 'ambient'; this.env.sound(e, `entity.${this.voice(e)}.${w}`, 1, this.pitch(e, r)); return; }
    if (e.type === 'wolf') { const b = this.brain(e), r = b.rnd, w = what !== 'ambient' ? what : b.mad ? 'growl' : r.int(3) === 0 ? e.tame && e.hp < 20 ? 'whine' : 'pant' : 'ambient'; this.env.sound(e, `entity.${this.voice(e)}.${w}`, .4, this.pitch(e, r)); return; } // getAmbientSound
    this.env.sound(e, `entity.${e.age < 0 && /^(pig|chicken)$/.test(e.type) ? 'baby_' : ''}${MOBS[e.type].voice ?? e.type}.${what === 'ambient' && this.brain(e).creepy ? 'scream' : what}`, MOBS[e.type].vol ?? 1, this.pitch(e, this.brain(e).rnd)); }
  /** getVoicePitch: детёныш — выше */
  private pitch(e: Mob, r: GameRandom) { return f32(f32(f32(r.float() - r.float()) * f32(.2)) + (e.age < 0 ? 1.5 : 1)); }

  /** hurtServer: 10 тиков после удара — только если сильнее прошлого (на разницу); броня; толчок 0.4 от бьющего. Ответ — ранило ли */
  hurt(e: Mob, dmg: number, by: Blow = {}): boolean {
    if (by.player) this.hit = { id: e.id, at: this.env.time() }; if (e.type === 'wolf') e.sit = false; if (e.type !== 'enderman') return this.harm(e, dmg, by); const b = this.brain(e); // Enderman.hurtServer: от снаряда уходит, от всего, кроме чужого удара, — чаще всего тоже
    if (by.shot) { for (let i = 0; i < 64 && !b.teleport(); i++); return false; } const ok = this.harm(e, dmg, by); if (!by.player && by.by === undefined && b.rnd.int(10) !== 0) b.teleport(); return ok;
  }
  private harm(e: Mob, dmg: number, by: Blow) {
    if (e.hp <= 0 || e.removed) return false; if (e.type === 'silverfish' && (by.player || by.by !== undefined) && !this.brain(e).friends) this.brain(e).friends = 10; dmg = Math.max(0, dmg); const b = this.brain(e); b.noAction = 0; let full = true, d = dmg;
    if (e.cd > 10) { if (dmg <= e.last) return false; d = dmg - e.last; full = false; } else { e.cd = 20; e.hurt = 10; }
    e.last = dmg; const ar = MOBS[e.type].armor ?? 0; if (ar && (by.dir || by.player)) d *= 1 - Math.min(20, Math.max(ar * .2, ar - d / 2)) / 25; // CombatRules.getDamageAfterAbsorb
    e.hp = f32(e.hp - d); if (by.player) e.byPlayer = this.env.time(); const who = by.by ?? (by.player ? -1 : null); if (who !== null) b.hurtBy = { id: who, at: e.tickCount }; e.love = 0; /* Animal.actuallyHurt */ if (!by.fall && !(e.type === 'wolf' && (by.dir || by.blast || who !== null))) b.scared = this.env.time(); /* волк пугается только огня, лавы и кактуса */
    if (full && by.dir) this.knock(e, f32(.4), by.dir[0], by.dir[1]);
    if (e.hp <= 0) { if (full) this.say(e, 'death'); e.dead = 0; this.loot(e); } else if (full) { e.voice = -MOBS[e.type].quiet; this.say(e, 'hurt'); }
    this.changed.add(e); return true;
  }
  /** dropAllDeathLoot: добыча и опыт (детёныш — ничего); «убил игрок» — бил не позже 5 секунд назад */
  private loot(e: Mob) {
    if (e.age < 0) return; const m = MOBS[e.type], R = this.env.random, mine = this.env.time() - (e.byPlayer ?? -1e9) < 100;
    for (const d of m.loot) { if (d.player && !mine || d.chance && R() >= d.chance) continue; const n = d.min + Math.floor(R() * (d.max - d.min + 1)), ids = d.id.split('|'); const id = ids[Math.floor(R() * ids.length)]; if (n > 0) this.env.drop(e, 0, e.fire! > 0 && COOKED[id] || id, n); }
    if (e.type === 'sheep' && !e.shorn) this.env.drop(e, 0, e.color + '_wool', 1);
    if (e.carry) this.env.drop(e, 0, nm(e.carry), 1); // dropCustomDeathLoot: блок из рук — целым (как «Шёлковым касанием»)
    if (mine) this.env.xp(e, m.xp === 'animal' ? 1 + Math.floor(R() * 3) : m.xp);
  }
  /** LivingEntity.randomTeleport: вниз до первого твёрдого блока; там должно быть свободно, сухо и безопасно */
  private warp(e: Mob, x: number, y: number, z: number) {
    const { get, minY } = this.env, X = Math.floor(x), Z = Math.floor(z); let q = Math.floor(y), s: string | undefined; const bad = (s: string | null | undefined) => /^(bedrock|fire|soul_fire|lava_cauldron|campfire|soul_campfire|cactus|magma_block|sweet_berry_bush|wither_rose|pointed_dripstone|powder_snow)$/.test(nm(s ?? undefined));
    if (q < minY) return false; for (;; y--) { if (q <= minY) { if (this.ghost) return false; s = undefined; break; } /* пол сцены — тоже опора; в записях игры под постройкой пусто */ s = get(X, --q, Z) ?? undefined; if (s && (info(s)?.flags ?? 0) & FLAG.solid && !/^(cobweb|bamboo_sapling)$/.test(nm(s))) break; } if (bad(s)) return false;
    const w = e.wide!, a = [x - w, y, z - w, x + w, y + e.tall!, z + w]; if (boxesNear(get, minY, a, [0, 0, 0]).some(b => b[0] < a[3] - 1e-7 && b[3] > a[0] + 1e-7 && b[1] < a[4] - 1e-7 && b[4] > a[1] + 1e-7 && b[2] < a[5] - 1e-7 && b[5] > a[2] + 1e-7)) return false;
    for (let i = Math.floor(a[0]); i < Math.ceil(a[3]); i++) for (let j = Math.floor(a[1]); j < Math.ceil(a[4]); j++) for (let k = Math.floor(a[2]); k < Math.ceil(a[5]); k++) { const c = get(i, j, k) ?? undefined; if (c && (fluidOf(c) || bad(c))) return false; }
    if (fluidOf(get(X, Math.floor(y) - 1, Z) ?? undefined)?.t === 'water') return false;
    const from = [e.x, e.y, e.z]; e.x = e.xo = x; e.y = e.yo = y; e.z = e.zo = z; e.path = []; secTouch(e); this.env.warped(e, from); this.changed.add(e); return true;
  }
  /** LivingEntity.knockback: (x, z) — откуда ударили */
  knock(e: Mob, power: number, x: number, z: number) {
    while (x * x + z * z < f32(1e-5)) { x = (Math.random() - Math.random()) * .01; z = (Math.random() - Math.random()) * .01; } const l = Math.hypot(x, z);
    e.vx = e.vx / 2 - x / l * power; e.vz = e.vz / 2 - z / l * power; if (e.onGround) e.vy = Math.min(.4, e.vy / 2 + power);
  }
  /** сцены: болванчик записи — не сущность, толкаться не может */ ghost = false;
  /** pushEntities → Entity.push: живые расталкивают друг друга (0.05); игрок — тоже */
  private pushOthers(e: Mob) {
    const a = box(e), hit = (o: Ent) => { const b = box(o); return a[0] < b[3] && a[3] > b[0] && a[1] < b[4] && a[4] > b[1] && a[2] < b[5] && a[5] > b[2]; }, p = this.ghost ? null : this.env.player();
    for (const o of p ? [...this.env.list, p] : this.env.list) {
      if (o === e || o.removed || o.kind !== 'mob' && o.kind !== 'player' || o.kind === 'mob' && (o as Mob).hp <= 0 || !hit(o)) continue;
      let xa = o.x - e.x, za = o.z - e.z, dd = Math.max(Math.abs(xa), Math.abs(za)); if (dd < f32(.01)) continue;
      dd = Math.sqrt(dd); xa /= dd; za /= dd; const k = Math.min(1, 1 / dd) * f32(.05); xa *= k; za *= k;
      e.vx -= xa; e.vz -= za; if (o.kind === 'mob') { o.vx += xa; o.vz += za; } else { e.vx -= xa; e.vz -= za; } // игрок толкает сам в свой тик (второй раз); его самого мобы пока не двигают
    }
  }
  /** applyEffectsFromBlocks: паутина, рыхлый снег, пузырьки, кактус, плиты и нить */
  private effects(e: Mob) {
    if (!e.path.length) e.path = [[e.xo, e.yo, e.zo, e.x, e.y, e.z]];
    eachInside(e, e.path, (x, y, z, _it, precise, from, to) => {
      const s = this.env.get(x, y, z); if (!s) return false; const n = nm(s);
      if ((n === 'fire' || n === 'soul_fire') && !(e.water > 0)) { e.fire = Math.max(e.fire ?? 0, 160); this.hurt(e, n === 'fire' ? 1 : 2); } else if (n === 'cobweb') { if (MOBS[e.type].hunt === 'spider') return true; e.stuck = [.25, .05, .25]; e.fall = 0; } else if (n === 'powder_snow') e.stuck = [f32(.9), 1.5, f32(.9)];
      else if (n === 'bubble_column') { if (precise) bubble(e, s, this.env.get, x, y, z); } else if (n === 'cactus') this.hurt(e, 1);
      else return this.env.inside(x, y, z, s, e, from, to);
      return true;
    });
    e.path = [];
  }
}

// Лошадь, осёл, мул (AbstractHorse, Horse, AbstractChestedHorse, Donkey, Mule): корм и нрав, приручение верхом, наследование, езда, прыжок с зарядом;
// окно (HorseInventoryMenu): седло, броня, сундук осла и мула — инвентарь игрока и сами слоты у клиента (client/ui/stable.ts), что на лошади — здесь
import { box, boxesNear, f32, nm, onPos } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { animal, drop, shaky, type Kind, type Mob, type MobEnv, type Stable } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import type { ItemEnt } from '../items.ts';
import { info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { SOUND_OF, SOUND_TYPES } from '../../world/gen/sounds.ts';
import { MOVE, state, type Brain } from '../ai/brain.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, stroll } from '../ai/goal/move.ts';

export const S = state(() => ({ /** ест траву (сколько уже), на дыбах (сколько ещё), рот открыт */ eats: false, eatT: 0, stand: 0, mouth: 0, /** прыжок: заряд, на дыбах можно ехать; шагов вскачь */ leap: 0, slide: false, gallops: 0, /** окно открыто */ open: false }));
type State = ReturnType<typeof S>;
export const COATS = ['white', 'creamy', 'chestnut', 'brown', 'black', 'gray', 'darkbrown'], MARKS = ['', 'white', 'whitefield', 'whitedots', 'blackdots'];
/** корм (handleEating): здоровье, на сколько секунд подрастёт, нрав; золотое — ещё и любовь */
const GOLD: number[] = [10, 240, 10], FEED: Record<string, number[]> = { wheat: [2, 20, 3], sugar: [1, 30, 3], hay_block: [20, 180, 0], apple: [3, 60, 3], carrot: [3, 60, 3], golden_carrot: [4, 60, 5], golden_apple: GOLD, enchanted_golden_apple: GOLD };
const LURE = /^(golden_carrot|(enchanted_)?golden_apple)$/, EQUINE = /^((skeleton_|zombie_)?horse|donkey|mule)$/, /** носят конскую броню (CAN_WEAR_HORSE_ARMOR) */ ARMORED = /^(zombie_)?horse$/, UNDEAD_HORSE = /^(skeleton|zombie)_horse$/, WOODEN = /^block\.((nether_|cherry_|bamboo_)?wood|stem)\./;
/** броня: очки и прочность (ArmorMaterials, BODY) */
export const ARMOR: Record<string, [number, number]> = { leather: [3, 0], copper: [4, 0], iron: [5, 0], golden: [7, 0], diamond: [11, 2], netherite: [19, 3] };

/** верблюда приручать не надо */ const CAMEL = /^camel/, owns = (e: Mob) => !!e.tame || CAMEL.test(e.type), SEA = /nautilus$/;
const LIFE: Record<string, number> = { camel: 32, camel_husk: 32, skeleton_horse: 15, zombie_horse: 25 };
export const full = (e: Mob) => f32(e.full ?? LIFE[e.type] ?? 53);
export const heal = (e: Mob, n: number) => { e.hp = Math.min(full(e), f32(e.hp + n)); };
/** setStanding(20): на дыбы */
const rear = (s: State) => { s.eats = false; s.stand = 20; };
/** makeMad */
export const mad = (w: Mobs, e: Mob, b: Brain) => { const s = S(b); if (s.stand > 0) return; if (EQUINE.test(e.type)) rear(s); w.env.sound(e, `entity.${voice(e)}.angry`, f32(.8), w.pitch(e)); };
const voice = (e: Mob) => (e.age < 0 && e.type === 'horse' ? 'baby_' : '') + e.type.replace('trader_', '');

export function feed(w: Mobs, e: Mob, b: Brain, item: string, food = FEED, lure = LURE, calm = 100) {
  const [hp, sec, temper] = food[item], r = b.rnd; let ate = false;
  if (lure.test(item) && owns(e) && e.age === 0 && e.love <= 0) { ate = true; e.love = 600; w.env.hearts(e, 7); }
  if (e.hp < full(e)) { heal(e, hp); ate = true; }
  if (e.age < 0 && sec) { r.double(); r.double(); r.double(); w.env.hearts(e, 1, true); w.ageUp(e, sec, false); ate = true; }
  if (temper && (ate || !owns(e)) && (e.temper ?? 0) < calm) { e.temper = Math.min(calm, (e.temper ?? 0) + temper); ate = true; }
  if (ate) { S(b).mouth = 1; w.env.sound(e, `entity.${voice(e)}.eat`, 1, shaky(r)); }
  return ate;
}

/** RunAroundLikeCrazyGoal: не приручён, а на нём сидят — носится; чем лучше нрав, тем скорее смирится, иначе сбросит */
export function crazy(b: Brain, prio: number, speed: number, /** getMaxTemper */ calm = 100) {
  const { e, rnd: r } = b; let to: number[] | null = null;
  b.goal(prio, MOVE, {
    can: () => !e.tame && !!e.rider && !!(to = b.anywhere(5, 4)), go: () => !e.tame && !b.done() && !!e.rider, start: () => { b.moveTo(to!, speed); },
    tick: () => {
      if (e.tame || r.int(25) !== 0 || !e.rider) return;
      if (r.int(calm) < (e.temper ?? 0)) { e.tame = true; b.env.hearts(e, 7); return; }
      e.temper = Math.min(calm, (e.temper ?? 0) + 5); b.env.buck(e);
    },
  });
}
/** RandomStandGoal: изредка сама встаёт на дыбы */
function prance(b: Brain, prio: number) {
  const { e, env, rnd: r } = b; let next = -400;
  b.goal(prio, 0, { can: () => { if (++next <= 0 || r.int(1000) >= next) return false; next = -400; return r.int(10) === 0; }, go: () => false, start: () => { rear(S(b)); env.sound(e, `entity.${voice(e)}.ambient`, 1, 1); } });
}
/** canParent */
export const parent = (e: Mob) => !e.rider && !!e.tame && e.age >= 0 && e.hp >= full(e) && e.love > 0;

// ─── какие бывают: здоровье 15…30, скорость, сила прыжка ───
export const genHp = (int: (n: number) => number) => 15 + int(8) + int(9), genLeap = (d: () => number) => f32(.4) + d() * .2 + d() * .2 + d() * .2, genSpeed = (d: () => number) => (f32(.45) + d() * .3 + d() * .3 + d() * .3) * .25;
const LIMITS = [[15, 30], [0, 1].map(v => f32(genLeap(() => v))), [0, 1].map(v => f32(genSpeed(() => v)))];
/** createOffspringAttribute: среднее родителей и разброс; вышло за край — отражается внутрь */
export function inherit(a: number, b: number, [lo, hi]: number[], d: () => number) {
  const fit = (v: number) => Math.max(lo, Math.min(hi, v)); a = fit(a); b = fit(b);
  const v = (a + b) / 2 + (Math.abs(a - b) + .15 * (hi - lo) * 2) * ((d() + d() + d()) / 3 - .5); return v > hi ? hi - (v - hi) : v < lo ? lo + (lo - v) : v;
}
export const traits = (a: Mob, b: Mob, r: Brain['rnd']) => {
  const d = () => r.double(), own = (e: Mob) => { const k = e.type === 'horse' ? horse : donkey; /* у ламы — как у осла */ return [e.full ?? 53, e.leap ?? k.leap!, e.speed ?? k.speed]; }, p = own(a), q = own(b);
  const [life, leap, speed] = LIMITS.map((l, i) => inherit(p[i], q[i], l, d)); return { full: life, leap, speed };
};

/** getDismountLocationForPassenger: справа, потом слева — стоя, присев, ползком; некуда — на месте */
export function dismountAt(e: Mob, { get, minY }: Pick<MobEnv, 'get' | 'minY'>): number[] {
  const w = e.wide! * 2, far = (w + f32(.6) + f32(1e-5)) / 2, high = e.y + e.tall! + .75;
  const top = (x: number, y: number, z: number) => { if (y < minY) return 1; const s = get(x, y, z), c = s ? info(s)?.collision : null; return c?.length ? Math.max(...c.map(b => b[4] + .5)) : -Infinity; };
  for (const side of [90, -90]) {
    const a = f32(f32(e.rot + side) * f32(Math.PI / 180)), dx = -msin(a), dz = mcos(a), k = Math.max(Math.abs(dx), Math.abs(dz)), x = e.x + dx * far / k, z = e.z + dz * far / k;
    for (const tall of [1.8, 1.5, .6]) for (let y = Math.floor(e.y); y < high; y++) {
      const X = Math.floor(x), Z = Math.floor(z); if (e.type === 'strider' && fluidOf(get(X, y, Z) ?? undefined)?.t === 'lava') continue; const own = top(X, y, Z), under = top(X, y - 1, Z), h = own > -Infinity ? own : under >= 1 ? under - 1 : -Infinity; if (y + h > high) break; if (h === -Infinity || h >= 1) continue;
      const c = [x - .3, y + h, z - .3, x + .3, y + h + tall, z + .3]; if (!boxesNear(get, minY, c, [0, 0, 0]).some(b => b[0] < c[3] - 1e-7 && b[3] > c[0] + 1e-7 && b[1] < c[4] - 1e-7 && b[4] > c[1] + 1e-7 && b[2] < c[5] - 1e-7 && b[5] > c[2] + 1e-7)) return [x, y + h, z];
    }
  }
  return [e.x, e.type === 'strider' ? e.y + e.tall! : e.y, e.z];
}
/** LocalPlayer.modifyInput: × 0.98, наискосок — не медленнее */
export function push(fwd: number, side: number) {
  const n = Math.hypot(fwd, side); if (!n) return [0, 0]; const l = Math.min(1, n) * f32(.98), x = Math.abs(side / n), y = Math.abs(fwd / n), k = Math.min(1, l * Math.sqrt(1 + (Math.min(x, y) / Math.max(x, y)) ** 2)); return [f32(fwd / n * k), f32(side / n * k)];
}
/** travelRidden: в седле — правит всадник (без седла идёт сама) */
function ridden(w: Mobs, e: Mob, b: Brain) {
  const r = e.rider, s = S(b); b.air = f32(.02); if (!r) return;
  if (r.jump !== undefined) { if (e.saddle) { rear(s); s.slide = true; s.leap = r.jump >= 90 ? 1 : f32(f32(.4) + f32(f32(f32(.4) * r.jump) / 90)); w.env.sound(e, `entity.${UNDEAD_HORSE.test(e.type) ? e.type === 'skeleton_horse' && e.water > 0 ? 'skeleton_horse' : 'horse' : e.type}.jump${e.type === 'skeleton_horse' && e.water > 0 ? '_water' : ''}`, f32(.4), 1); } r.jump = undefined; } // onPlayerJump
  if (!e.saddle || e.hp <= 0) return; const [fwd, side] = push(r.fwd, r.side), stuck = e.onGround && !s.leap && s.stand > 0 && !s.slide;
  b.jumping = false; b.path = null; b.zza = stuck ? 0 : fwd <= 0 ? f32(fwd * .25) : fwd; b.xxa = stuck ? 0 : f32(side * .5);
  e.rot = e.yaw = e.head = f32(r.yaw % 360); e.pitch = f32(r.pitch * .5); if (b.zza <= 0) s.gallops = 0;
  if (e.onGround) {
    if (s.leap) { // executeRidersJump
      e.vy = f32(f32(f32(e.leap ?? horse.leap!) * s.leap) * (nm(w.env.get(...onPos(e, f32(.500001), w.env.get))) === 'honey_block' ? .5 : 1));
      if (b.zza > 0) { const a = f32(e.rot * f32(Math.PI / 180)); e.vx += f32(f32(f32(-.4) * msin(a)) * s.leap); e.vz += f32(f32(f32(.4) * mcos(a)) * s.leap); }
    }
    s.leap = 0;
  }
  b.speed = f32(e.speed ?? horse.speed); b.air = f32(b.speed * f32(.1));
}
/** шаг: по дереву — стук, под всадником — вскачь (только лошадь) */
function tread(w: Mobs, e: Mob, b: Brain, leg: string) {
  const s = S(b), over = w.env.get(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)), T = SOUND_TYPES[SOUND_OF[nm(nm(over ?? undefined) === 'snow' ? over! : leg)] ?? 0], say = (ev: string, k = f32(.15)) => w.env.sound(e, 'entity.' + ev, f32(T[0] * k), T[1]);
  if (e.rider && /horse$/.test(e.type)) { if (++s.gallops <= 5) say('horse.step_wood'); else if (s.gallops % 3 === 0) { say('horse.gallop'); if (e.type === 'horse' && b.rnd.int(10) === 0) say(voice(e) + '.breathe', f32(.6)); } }
  else say(WOODEN.test(T[3]) ? 'horse.step_wood' : e.age < 0 ? 'baby_horse.step' : 'horse.step');
}
/** onEquipItem: звук — только когда надели; его зерно — из случайного моба (nextLong) */
export const worn = (w: Mobs, e: Mob, b: Brain, what: string) => { w.env.sound(e, SEA.test(e.type) ? what === 'saddle' ? `item.nautilus_saddle${w.dunked(e) ? '_underwater' : ''}_equip` : 'item.armor.equip_nautilus' : `entity.${CAMEL.test(e.type) ? e.type : 'horse'}.${what}`, 1, 1); b.rnd.double(); };
/** окно: открыть (openCustomInventoryScreen: приручена), положить или забрать; закрывается само — погибла или игрок дальше 7 блоков (stillValid) */
const CHESTED = /^(donkey|mule)$/; /** мест в сундуке: у ламы — 3 за каждую силу */
export const packOf = (e: Mob) => e.type.endsWith('llama') ? 3 * (e.might ?? 3) : 15;
export const shut = (w: Mobs, e: Mob, b: Brain) => { const s = S(b); if (s.open) { s.open = false; w.env.gear(e, null); } };
/** ушёл дальше 7 блоков (stillValid) — окно закрылось */
export function leaves(w: Mobs, e: Mob, b: Brain) { if (S(b).open) { const p = w.env.player(), a = box(e), y = p ? p.y + w.env.eye() : 0, d = (v: number, i: number) => Math.max(a[i] - v, 0, v - a[i + 3]); if (e.hp <= 0 || !p || d(p.x, 0) ** 2 + d(y, 1) ** 2 + d(p.z, 2) ** 2 >= 49) shut(w, e, b); } }
export function stable(w: Mobs, e: Mob, b: Brain, a: Stable) {
  const s = S(b); if (a.open === false) { s.open = false; return; }
  if (a.open) { if (owns(e) && e.age >= 0 && e.hp > 0) { s.open = true; w.env.gear(e, { saddle: !!e.saddle, barding: e.barding ?? '', pack: e.pack ?? null, room: packOf(e) }); } return; }
  if (!s.open || e.hp <= 0 || a.slot === undefined) return; const it = a.it && a.it.count > 0 ? a.it : null, id = it?.id.replace('minecraft:', '') ?? '';
  const lama = e.type.endsWith('llama');
  if (a.slot === 0) { if (lama || it && id !== 'saddle') return; e.saddle = !!it; if (it) worn(w, e, b, 'saddle'); }
  else if (a.slot === 1 && lama) { const c = /^(\w+)_carpet$/.exec(id)?.[1]; if (it && !c) return; e.barding = c; if (it) { w.env.sound(e, 'entity.llama.swag', 1, 1); b.rnd.double(); } }
  else if (a.slot === 1) { const m = (SEA.test(e.type) ? /^(\w+)_nautilus_armor$/ : /^(\w+)_horse_armor$/).exec(id)?.[1]; if (!ARMORED.test(e.type) && !SEA.test(e.type) || it && !ARMOR[m!]) return; e.barding = it ? m : undefined; e.guard = it ? ARMOR[m!] : undefined; if (it) worn(w, e, b, 'armor'); }
  else if (e.pack && a.slot < 2 + packOf(e)) { const n = a.slot - 2; e.pack = [...e.pack.filter(i => i.Slot !== n), ...(it ? [{ Slot: n, id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) }] : [])].sort((p, q) => p.Slot - q.Slot); }
}
const seat = (e: Mob) => e.y + (e.type === 'horse' ? horse : e.type === 'mule' ? mule : e.type === 'donkey' ? donkey : { seat: CAMEL.test(e.type) ? 2 : UNDEAD_HORSE.test(e.type) ? 1.31875 : 1.37 }).seat! - .6;

/** AbstractHorse.registerGoals без addBehaviourGoals */
export const ordinary = (b: Brain) => { crazy(b, 1, 1.2); breed(b, 2, 1, o => b.e.type !== 'mule' && o.type !== 'mule' && parent(b.e) && parent(o), undefined, EQUINE); followParent(b, 4, 1); stroll(b, 6, .7); watch(b, 7, 6); idle(b, 8); prance(b, 9); };
/** общее у всех, на ком ездят (AbstractHorse) */
export const steed: Omit<Kind, 'w' | 'h' | 'eye'> = {
  ...animal, hp: 53, step: 1, vol: .8, quiet: 400, noFall: true, noClimb: true, speed: f32(.225), leap: .7, loot: [drop('leather', 0, 2)],
  goals: b => { ordinary(b); float(b); panic(b, 1.2); tempt(b, 3, 1.25, LURE); },
  pulled: (_w, _e, b) => { S(b).eats = false; }, maxHp: full, still: (e, b) => { const s = S(b); return s.eats || s.stand > 0; }, ridden, tread,
  use: (w, e, item, b) => { // Mob.interact, mobInteract
    if (e.rider) return null; const s = S(b), armor = /^(\w+)_horse_armor$/.exec(item)?.[1];
    if (item === 'shears' && (e.barding || e.saddle)) { // attemptToShearEquipment: сперва броня
      const dy = seat(e) + .6 - e.y; if (e.barding) { w.env.drop(e, dy, e.barding + '_horse_armor', 1); e.barding = undefined; e.guard = undefined; w.env.sound(e, 'item.horse_armor.unequip', 1, 1); } else { w.env.drop(e, dy, 'saddle', 1); e.saddle = false; w.env.sound(e, 'item.saddle.unequip', 1, 1); } return 'shear';
    }
    if (FEED[item]) return feed(w, e, b, item) ? 'fed' : null; if (item && !e.tame) { mad(w, e, b); return 'sit'; }
    if (item === 'chest' && CHESTED.test(e.type) && !e.pack) { e.pack = []; w.env.sound(e, `entity.${e.type}.chest`, 1, f32(f32(f32(b.rnd.float() - b.rnd.float()) * f32(.2)) + 1)); return 'fed'; } // equipChest
    if (e.age < 0) return null;
    if (item === 'saddle' && !e.saddle) { e.saddle = true; worn(w, e, b, 'saddle'); return 'fed'; }
    if (armor && ARMOR[armor] && ARMORED.test(e.type) && !e.barding) { e.barding = armor; e.guard = ARMOR[armor]; worn(w, e, b, 'armor'); return 'fed'; }
    s.eats = false; s.stand = 0; return 'ride'; // doPlayerRide
  },
  wake: (_w, _e, b) => { b.rnd.int(200); }, // хвост — его машет отрисовка
  live: (w, e, b) => { // AbstractHorse.aiStep
    if (e.hp <= 0) return; const s = S(b), r = b.rnd; if (r.int(900) === 0) heal(e, 1);
    if (!s.eats && !e.rider && r.int(300) === 0 && nm(b.block(-1)) === 'grass_block') s.eats = true; if (s.eats && ++s.eatT > 50) { s.eatT = 0; s.eats = false; }
  },
  stable, gone: shut,
  tick: (w, e, b) => {
    leaves(w, e, b);
    if (e.hp > full(e)) e.hp = full(e); /* родился с 53 — в первый же тик станет своё */ const s = S(b); if (s.mouth > 0 && ++s.mouth > 30) s.mouth = 0; if (s.stand > 0) s.stand--; if (!s.stand) s.slide = false;
    if (e.rider && !/^(skeleton_horse|camel_husk)$/.test(e.type)) { const y = seat(e) + w.env.eye(), f = fluidOf(w.env.get(Math.floor(e.x), Math.floor(y), Math.floor(e.z)) ?? undefined); if (f?.t === 'water' && y < Math.floor(y) + (f.src ? 1 : f.a / 9)) w.unride(e); } // DISMOUNTS_UNDERWATER
  },
  fell: (e, w) => { // causeFallDamage: дальше 6 блоков, вполовину; седоку — как от своего падения
    if (e.fall > 1) w.env.sound(e, `entity.${e.age < 0 ? 'baby_' : ''}horse.land`, f32(.4), 1);
    const n = Math.floor((e.fall + 1e-6 - 6) * .5); if (n <= 0 || e.hp <= 0) return; if (e.rider) w.env.riderFell(Math.floor(e.fall + 1e-6 - 3)); w.hurt(e, n, { fall: true });
  },
  hurt: (_e, _by, b, harm) => { const ok = harm(); if (ok && b.rnd.int(3) === 0) rear(S(b)); return ok; },
  dies: (w, e) => { // dropEquipment: броня, седло, что в сундуке, сам сундук
    if (e.barding) w.env.drop(e, 0, e.barding + '_horse_armor', 1); if (e.saddle) w.env.drop(e, 0, 'saddle', 1); e.barding = undefined; e.saddle = false;
    for (const { Slot: _, ...it } of e.pack ?? []) (w.env.drop(e, 0, it.id.replace('minecraft:', ''), it.count) as ItemEnt).item = it; if (e.pack) w.env.drop(e, 0, 'chest', 1); e.pack = undefined;
  },
  /** «окрас:отметины:приручена:седло:броня:сундук» */ coat: e => [e.skin ?? 'white', e.marks ?? '', e.tame ? 1 : '', e.saddle ? 1 : '', e.barding ?? '', e.pack ? 1 : ''].join(':'),
  act: (e, b) => { const s = S(b); return (s.eats ? 16 : 0) | (s.stand > 0 ? 64 : 0) | (s.mouth ? 128 : 0) | (e.rider ? 256 : 0) | (e.water > 0 ? 512 : 0); },
};
const W = f32(1.3964844); export const size = (h: number, eye: number, k: number) => ({ w: W, h, eye, baby: [f32(W * f32(k)), f32(f32(h) * f32(k)), f32(f32(eye) * f32(k))] });
export const horse: Kind = {
  ...steed, ...size(1.6, 1.52, .7), babyVoice: true, seat: 1.44375,
  hatch: (w, e) => { const R = w.env.random, int = (n: number) => Math.floor(R() * n); e.skin = COATS[int(7)]; e.marks = MARKS[int(5)]; e.full = e.hp = genHp(int); e.speed = genSpeed(R); e.leap = genLeap(R); },
  child: (_w, a, b, r) => {
    if (b.type === 'donkey') return { type: 'mule', ...traits(a, b, r) }; const n = r.int(9), skin = n < 4 ? a.skin : n < 8 ? b.skin : COATS[r.int(7)], m = r.int(5), marks = m < 2 ? a.marks : m < 4 ? b.marks : MARKS[r.int(5)];
    return { skin, marks, ...traits(a, b, r) };
  },
};
const chested = { ...steed, speed: f32(.175), leap: .5, hatch: (w: Mobs, e: Mob) => { e.full = e.hp = genHp(n => Math.floor(w.env.random() * n)); } };
export const donkey: Kind = { ...chested, ...size(1.5, 1.425, .5), seat: 1.1125, child: (_w, a, b, r) => ({ type: b.type === 'horse' ? 'mule' : 'donkey', ...traits(a, b, r) }) };
export const mule: Kind = { ...chested, ...size(1.6, 1.52, .5), seat: 1.2125, child: () => ({}) };

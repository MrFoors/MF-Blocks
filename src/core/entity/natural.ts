// Мобы появляются сами (NaturalSpawner, ServerChunkCache.tickChunks, SpawnPlacements): каждый тик в каждом чанке 16×16 не дальше 128 блоков от игрока — по попытке на группу видов, пока их не слишком много.
// Кто где живёт — из данных биомов игры (biomes.ts, поле mobs). Исчезают вдали — Mobs.fade (checkDespawn). Без браузера; что вокруг — Wild, даёт ядро
import { f32, type Get } from './base.ts';
import { fluidOf } from '../world/fluid.ts';
import { BIOMES } from '../world/biomes.ts';
import { FLAG, info } from '../world/game.ts';
import { KIN, SOIL } from '../world/gen/items.ts';
import { burns, sour } from '../world/bed.ts';
import { GameRandom } from '../random.ts';
import { fastRoam, type Ground } from './spawnFast.ts';
import { HOSTILE, SWIMS, allowed, bright, canopy, dark, likes, type Dice, type Spot } from './spawnRules.ts';

/** кто живёт в биоме: группа → [вид, вес, от, до]; chance — часто ли у нового чанка стада; cost — в Незере: насколько тесно [заряд, предел] */
export type Folk = { by: Record<string, [string, number, number, number][]>, chance?: number, cost?: Record<string, [number, number]> };
/** группа: сколько самое большее, как далеко исчезает (MobCategory, порядок игры) */
export const GROUPS: [string, number, number][] = [['monster', 70, 128], ['creature', 10, 128], ['ambient', 15, 128], ['axolotls', 5, 128], ['underground_water_creature', 5, 128], ['water_creature', 5, 128], ['water_ambient', 20, 64]];
const REACH = Object.fromEntries(GROUPS.map(g => [g[0], g[2]]));
/** с какого расстояния моб пропадает сразу */
export const reachOf = (type: string) => REACH[KIN[type]] ?? 128;
/** в постройке — свои жильцы (spawn_overrides): в хижине ведьмы — ведьмы и кошки, у аванпоста — разбойники, в подводной крепости — стражи, в крепости Незера — ифриты и скелеты-иссушители, в древнем городе и камерах испытаний — никого */
const LODGERS: Record<string, Folk['by']> = { swamp_hut: { monster: [['witch', 1, 1, 1]], creature: [['cat', 1, 1, 1]] }, pillager_outpost: { monster: [['pillager', 1, 1, 1]] }, fortress: { monster: [['blaze', 10, 2, 3], ['zombified_piglin', 5, 4, 4], ['wither_skeleton', 8, 5, 5], ['skeleton', 2, 5, 5], ['magma_cube', 3, 4, 4]] }, monument: { monster: [['guardian', 1, 2, 4]], axolotls: [], underground_water_creature: [] }, ...Object.fromEntries(['ancient_city', 'trial_chambers'].map(k => [k, Object.fromEntries(GROUPS.map(g => [g[0], []]))])) }, INNER = new Map<Folk, Map<string, Folk>>();
/** вся крепость Незера одной коробкой: на её кирпиче свои мобы появляются и между частями (isInNetherFortressBounds) */ const HULL = new WeakMap<number[][], number[][]>(), whole = (l: number[][]) => { let v = HULL.get(l); if (!v) HULL.set(l, v = [l.reduce((a, b) => a.map((n, i) => i < 3 ? Math.min(n, b[i]) : Math.max(n, b[i])))]); return v; };
/** есть ли у постройки свои жильцы */ export const hosts = (id: string) => !!LODGERS[id];
export function lodged(f: Folk, zones: Iterable<{ id: string, boxes: number[][] }>, x: number, y: number, z: number, /** что под ногами */ under?: string): Folk {
  for (const q of zones) if (LODGERS[q.id] && (q.id === 'fortress' && under?.startsWith('minecraft:nether_bricks') ? whole(q.boxes) : q.boxes).some(b => x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5])) { let m = INNER.get(f); if (!m) INNER.set(f, m = new Map()); if (!m.has(q.id)) m.set(q.id, { ...f, by: { ...f.by, ...LODGERS[q.id] } }); return m.get(q.id)!; } return f;
}
/** из одной стаи: первый и сколько уже есть */
export type Pack = { n: number, first?: unknown, gang?: { baby?: boolean, camel?: boolean } };
export type Wild = {
  get: Get, /** то же номером состояния: правила опоры считаются по одному разу на вид и состояние */ ids?: { at: (x: number, y: number, z: number) => number, pal: string[] }, /** плотный ли блок (FLAG.conductor) — сразу по номеру, без строк */ wall?: (x: number, y: number, z: number) => boolean, min: number, /** самый верхний блок столбца */ top: (x: number, z: number) => number, folk: (x: number, y: number, z: number) => Folk | undefined, biome: (x: number, y: number, z: number) => string, spot: (c: number[]) => Spot, sea: number, /** мир с крышей (Незер) */ roof?: boolean, /** точка появления мира */ home: number[] | null,
  /** зерно мира — слизневые чанки */ seed: bigint, /** доля луны: слизни на болоте */ moon: () => number, /** участок живой */ live: (cx: number, cz: number) => boolean, /** квадрат расстояния до игрока; null — игрока нет */ far: (x: number, y: number, z: number) => number | null,
  /** место от блоков (getSpawnAABB) */ room: (type: string, at: number[]) => boolean, /** не мешают вода и другие мобы (checkSpawnObstruction) */ fits: (type: string, at: number[]) => boolean, /** поставить; true — больше в стаю не надо (рыба-одиночка) */ make: (type: string, at: number[], yaw: number, pack: Pack) => boolean | void, dice: Dice, /** память мира — перебор мест считает модуль на Rust (far — расстояние до того же hero, dice — тот же lot) */ ground?: Ground };

const nm = (s: string | null | undefined) => (s ?? 'air').replace(/^minecraft:/, '').replace(/\[.*/, ''), flags = (s: string | null | undefined) => s ? info(s)?.flags ?? 0 : 0;
const wet = (s: string | null | undefined) => fluidOf(s ?? undefined)?.t === 'water', pure = (s: string | null | undefined) => nm(s) === 'water';
const FREE = /^(fox|panda|evoker|illusioner|phantom|shulker|trader_llama|vex|vindicator|warden)$/, WATER = /^(axolotl|cod|dolphin|drowned|guardian|elder_guardian|pufferfish|salmon|squid|glow_squid|tropical_fish|nautilus)$/;
const FIREPROOF = /^(blaze|ghast|magma_cube|shulker|strider|vex|warden|wither|wither_skeleton|zoglin|zombified_piglin|ender_dragon|happy_ghast)$/, IMMUNE: Record<string, string> = { fox: 'sweet_berry_bush', polar_bear: 'powder_snow', snow_golem: 'powder_snow', stray: 'powder_snow', wither: 'wither_rose', wither_skeleton: 'wither_rose' };
/** isValidSpawn: на этом блоке можно появиться */
export function soil(type: string, s: string | null | undefined) {
  if (!s) return false; const n = nm(s), own = SOIL[type === 'parrot' ? 'ocelot' : FIREPROOF.test(type) ? 'blaze' : type in SOIL ? type : 'zombie'][n]; if (own !== undefined) return own; const i = info(s); return !!i && !!(i.sturdy & 2) && (i.light & 15) < 14;
}
const risky = (type: string, s: string) => IMMUNE[type] !== nm(s) && (!FIREPROOF.test(type) && burns(s) || sour(s));
/** isValidEmptySpawnBlock */
export const empty = (type: string, s: string | null | undefined) => !s || !(flags(s) & (FLAG.collisionFull | FLAG.signal)) && !fluidOf(s) && !/^(\w+_)?rail$/.test(nm(s)) && !risky(type, s);
/** SpawnPlacementTypes: в воде, в лаве, на опоре */
export function placed(type: string, get: Get, x: number, y: number, z: number) {
  if (FREE.test(type)) return true; const s = get(x, y, z); if (WATER.test(type)) return wet(s) && !(flags(get(x, y + 1, z)) & FLAG.conductor); if (type === 'strider') return fluidOf(s ?? undefined)?.t === 'lava';
  return soil(type, get(x, y - 1, z)) && empty(type, s) && empty(type, get(x, y + 1, z));
}
/** placed по номерам: 1 — считали, 2 — опора, 4 — можно быть внутри, 8 — вода, 16 — лава, 32 — плотный. Палитра только растёт */
const TRAITS = new WeakMap<string[], Map<string, { how: number, t: Uint8Array }>>();
function traits(type: string, pal: string[]) {
  let m = TRAITS.get(pal); if (!m) TRAITS.set(pal, m = new Map()); let k = m.get(type); if (!k) m.set(type, k = { how: FREE.test(type) ? 0 : WATER.test(type) ? 1 : type === 'strider' ? 2 : 3, t: new Uint8Array(0) });
  if (k.t.length < pal.length) { const n = new Uint8Array(pal.length * 2); n.set(k.t); k.t = n; } return k;
}
const trait = (type: string, t: Uint8Array, pal: string[], id: number) => t[id] || (t[id] = 1 | (soil(type, pal[id]) ? 2 : 0) | (empty(type, pal[id]) ? 4 : 0) | (wet(pal[id]) ? 8 : 0) | (fluidOf(pal[id] || undefined)?.t === 'lava' ? 16 : 0) | (flags(pal[id]) & FLAG.conductor ? 32 : 0));
/** placed по номерам блоков; номеров нет — по строкам */
export function rests(type: string, w: Wild, x: number, y: number, z: number) {
  if (!w.ids) return placed(type, w.get, x, y, z); const { at, pal } = w.ids, { how, t } = traits(type, pal), q = (h: number) => trait(type, t, pal, at(x, h, z));
  return how === 0 || (how === 1 ? !!(q(y) & 8) && !(q(y + 1) & 32) : how === 2 ? !!(q(y) & 16) : !!(q(y - 1) & 2) && !!(q(y) & 4) && !!(q(y + 1) & 4));
}
/** слизневый чанк (WorldgenRandom.seedSlimeChunk): в скобках — 32 бита, как int в игре */
export const slimy = (cx: number, cz: number, seed: bigint) => { const i = Math.imul; return new GameRandom(BigInt.asIntN(64, seed + BigInt(i(i(cx, cx), 4987142)) + BigInt(i(cx, 5947611)) + BigInt(i(cz, cz)) * 4392871n + BigInt(i(cz, 389711))) ^ 987234911n).int(10) === 0; };
const SURFACE = /^(cod|salmon|pufferfish|squid|dolphin)$/;
/** SpawnPlacements.checkSpawnRules с причиной NATURAL */
export function may(type: string, w: Wild, x: number, y: number, z: number, r: Dice, /** подмога зомби (REINFORCEMENT) */ help = false): boolean {
  const q = w.spot([x, y, z]); if (HOSTILE.test(type) && q.diff === 0) return false; const under = w.get(x, y - 1, z), on = () => soil(type, under), sea = w.sea, fishy = () => wet(under) && pure(w.get(x, y + 1, z)), high = () => y >= sea - 13 && y <= sea && fishy();
  if (SURFACE.test(type)) return high();
  switch (type) {
    case 'husk': case 'parched': case 'camel_husk': return dark(q, r) && on() && q.sky >= 15;
    case 'stray': { if (!dark(q, r) || !on()) return false; let h = y; while (nm(w.get(x, h + 1, z)) === 'powder_snow') h++; return (h === y ? q : w.spot([x, h, z])).sky >= 15; }
    case 'slime': {
      if (/^(mangrove_)?swamp$/.test(w.biome(x, y, z)) && y > 50 && y < 70 && r.float() < f32(w.moon() * .5) && q.raw <= r.int(8)) return on();
      return r.int(10) === 0 && slimy(x >> 4, z >> 4, w.seed) && y < 40 && on(); }
    case 'magma_cube': case 'sulfur_cube': return true;
    case 'drowned': { if (!wet(under)) return false; const ok = dark(q, r) && wet(w.get(x, y, z)); if (help && ok) return true; return /^(frozen_)?river$/.test(w.biome(x, y, z)) ? r.int(15) === 0 && ok : r.int(40) === 0 && y < sea - 5 && ok; }
    case 'tropical_fish': return fishy() && (w.biome(x, y, z) === 'lush_caves' || high());
    case 'nautilus': return y >= sea - 25 && y <= sea - 5 && fishy();
    case 'glow_squid': return y <= sea - 33 && Math.max(q.sky, q.block) === 0 && pure(w.get(x, y, z));
    case 'turtle': return y < sea + 4 && allowed(type, q, r);
    case 'ghast': return r.int(20) === 0 && on();
    case 'bat': return y < w.top(x, z) + 1 && !r.int(2) && !(q.raw > r.int(4)) && canopy.test(under ?? '') && on();
    case 'blaze': case 'breeze': case 'zoglin': case 'silverfish': case 'endermite': return on();
    case 'pillager': return !(q.block > 8) && on();
    case 'skeleton_horse': return nm(under) === 'grass_block' && bright(q);
  }
  return allowed(type, q, r) && (KIN[type] !== 'monster' || /^(ocelot|hoglin|piglin|zombified_piglin|(elder_)?guardian)$/.test(type) || on()); // у животных — своя опора, стражам нужна вода под собой, а не дно
}
/** checkSpawnObstruction: оцелоту нужны ещё высота и трава или листва */
const obstructed = (type: string, w: Wild, at: number[]) => !w.fits(type, at) || type === 'ocelot' && !(at[1] >= w.sea && /^(grass_block|\w+_leaves|(flowering_)?azalea_leaves)$/.test(nm(w.get(Math.floor(at[0]), Math.floor(at[1]) - 1, Math.floor(at[2])))));
/** не пропадает вдали (removeWhenFarAway) */
export const stays = (type: string) => KIN[type] === 'creature' && !/^(hoglin|zombie_horse|camel_husk)$/.test(type) || /^(warden|allay|villager|wandering_trader|iron_golem|snow_golem|copper_golem|shulker_bullet)$/.test(type) || !KIN[type];
const crowdMax = (type: string) => /^(horse|donkey|mule|llama|skeleton_horse|zombie_horse|camel|camel_husk)$/.test(type) ? 6 : type === 'salmon' ? 5 : /^(wolf|cod|pufferfish|tropical_fish)$/.test(type) ? 8 : /^(happy_)?ghast$/.test(type) ? 1 : 4;
type Entry = [string, number, number, number];
const pick = (l: Entry[] | undefined, r: Dice): Entry | null => { if (!l?.length) return null; let n = r.int(l.reduce((s, e) => s + e[1], 0)); return l.find(e => (n -= e[1]) < 0)!; };
const count = (e: Entry, r: Dice) => e[2] === e[3] ? e[2] : e[2] + r.int(e[3] - e[2] + 1);

/** spawnCategoryForPosition: от клетки start — до трёх стай рядом; test — не тесно ли (Незер), done — появился */
/** место для моба стаи: кого и можно ли здесь. g: 2 — новое место, 1 — новая стая. Ответ: 1 — стаю бросить, 2 — место бросить, иначе размер стаи << 2 (0 — прежний). Перебор мест — spread и spawn.rs */
function prober(group: string, w: Wild, test?: (type: string, x: number, y: number, z: number) => boolean, done?: (type: string, x: number, y: number, z: number) => void) {
  const r = w.dice; let all = 0, who: Entry | null = null, /** чей список: в том же биоме искать вид незачем */ from: Entry[] | undefined, pack: Pack = { n: 0 };
  return (g: number, x: number, y: number, z: number, far: number): number => {
    const here = w.folk(x, y, z)?.by[group]; let max = 0; if (g & 2) all = 0;
    if (g & 1) { pack = { n: 0 }; if (group === 'water_ambient' && /^(frozen_)?river$/.test(w.biome(x, y, z)) && r.float() < f32(.98)) return 1; who = pick(here, r); from = here; if (!who) return 1; max = count(who, r) << 2; }
    const type = who![0], lim = reachOf(type) ** 2, at = [x + .5, y, z + .5]; if (far > lim && !/^(pillager|shulker)$/.test(type) || here !== from && !here?.some(e => e === who || e.every((v, k) => v === who![k] || k === 1))) return max; // тот же вид бывает и здесь
    if (!rests(type, w, x, y, z) || !may(type, w, x, y, z, r) || !w.room(type, at) || test && !test(type, x, y, z)) return max;
    const yaw = f32(r.float() * 360); if (far > lim && !stays(type) || !likes(type, w.spot([x, y, z])) || obstructed(type, w, at)) return max;
    const lone = w.make(type, at, yaw, pack); pack.n++; all++; done?.(type, x, y, z); return all >= crowdMax(type) ? 2 : lone ? 1 : max;
  };
}
export function spread(group: string, w: Wild, [sx, y, sz]: number[], test?: (type: string, x: number, y: number, z: number) => boolean, done?: (type: string, x: number, y: number, z: number) => void) {
  const r = w.dice; if (w.wall ? w.wall(sx, y, sz) : flags(w.get(sx, y, sz)) & FLAG.conductor) return; const probe = prober(group, w, test, done); let fresh = 3;
  for (let g = 0; g < 3; g++) {
    let x = sx, z = sz, max = Math.ceil(f32(r.float() * 4)); fresh |= 1;
    for (let i = 0; i < max; i++) {
      x += r.int(6) - r.int(6); z += r.int(6) - r.int(6); const far = w.far(x + .5, y, z + .5); if (far === null || far <= 576) continue;
      if (w.home && (w.home[0] - x) ** 2 + (w.home[1] + .5 - y) ** 2 + (w.home[2] - z) ** 2 < 576 || (x >> 4 !== sx >> 4 || z >> 4 !== sz >> 4) && !w.live(x >> 4, z >> 4)) continue;
      const q = probe(fresh, x, y, z, far); fresh = 0; if (q === 2) return; if (q === 1) break; if (q) max = q >> 2;
    }
  }
}

/** неполные блоки, в которые можно встать (isPathfindable: ил, песок душ, плиты, заборы — нет) */ const LOW = /^minecraft:(snow\[layers=[1-4]\]|(powder_snow|turtle_egg|honey_block|big_dripleaf)\b)/;
/** верхний плотный блок или жидкость, листва не в счёт (MOTION_BLOCKING_NO_LEAVES) */
export function leafless(w: Pick<Wild, 'get' | 'min' | 'top'>, x: number, z: number, leafy = false) { let y = w.top(x, z); for (; y >= w.min; y--) { const s = w.get(x, y, z); if (s && (leafy || !/_leaves\b/.test(s)) && (fluidOf(s) || flags(s) & FLAG.solid)) break; } return y; }
/** первый свободный сверху: оцелоту и попугаю листва — в счёт */
function ground(type: string, w: Wild, x: number, z: number) {
  let y = leafless(w, x, z, type === 'ocelot' || type === 'parrot'); if (w.roof) { y++; do y--; while (y >= w.min && w.get(x, y, z)); do y--; while (!w.get(x, y, z) && y > w.min); if (!WATER.test(type) && type !== 'strider') return LOW.test(w.get(x, y - 1, z) ?? '') ? y - 1 : y; return y; } // под крышей: сквозь неё до воздуха и по воздуху до дна (getTopNonCollidingPos)
  const s = w.get(x, y, z); return s && !WATER.test(type) && LOW.test(s) ? y : y + 1; // adjustSpawnPosition
}
/** случайное стад чанка (setDecorationSeed): от числа мира и места — в одном и том же мире стада всегда одни и те же */
export function herdDice(seed: bigint, cx: number, cz: number): Dice { const r = new GameRandom(seed), a = r.long() | 1n, b = r.long() | 1n; return new GameRandom(BigInt.asIntN(64, BigInt(cx * 16) * a + BigInt(cz * 16) * b ^ seed)); }
/** spawnMobsForChunkGeneration: стада нового чанка; gen — случайное чанка (herdDice) */
export function herd(w: Wild, cx: number, cz: number, high: number, gen: Dice) {
  const x0 = cx * 16, z0 = cz * 16, f = w.folk(x0, high, z0), l = f?.by.creature; if (!l?.length) return;
  while (gen.float() < f32(f!.chance ?? .1)) {
    const who = pick(l, gen)!, type = who[0], n = count(who, gen), pack: Pack = { n: 0 }; let x = x0 + gen.int(16), z = z0 + gen.int(16); const sx = x, sz = z;
    for (let i = 0; i < n; i++) for (let ok = false, a = 0; !ok && a < 4; a++) {
      const y = ground(type, w, x, z);
      if (placed(type, w.get, x, y, z)) {
        const half = w.spot && widthOf(type), fx = Math.min(Math.max(x, x0 + half), x0 + 16 - half), fz = Math.min(Math.max(z, z0 + half), z0 + 16 - half), at = [fx, y, fz], X = Math.floor(fx), Z = Math.floor(fz);
        if (!w.room(type, at) || !may(type, w, X, y, Z, w.dice)) continue; const yaw = f32(gen.float() * 360);
        if (likes(type, w.spot([X, y, Z])) && !obstructed(type, w, at)) { w.make(type, at, yaw, pack); pack.n++; ok = true; }
      }
      x += gen.int(5) - gen.int(5); for (z += gen.int(5) - gen.int(5); x < x0 || x >= x0 + 16 || z < z0 || z >= z0 + 16; z = sz + gen.int(5) - gen.int(5)) x = sx + gen.int(5) - gen.int(5);
    }
  }
}
let widthOf = (_t: string) => 0; /** ширина вида — из kinds.ts (без кольца импортов) */ export const setWidth = (f: (t: string) => number) => { widthOf = f; };

/** виды, которым где-нибудь (в Незере) бывает тесно по цене: остальных о биоме не спрашиваем */ let pricey = new Set<string>(), pricedAt = -1; const dear = () => { if (pricedAt !== BIOMES.size) { pricedAt = BIOMES.size; pricey = new Set([...BIOMES.values()].flatMap(b => Object.keys(b.mobs?.cost ?? {}))); } return pricey; };
/** чанки вокруг игрока, парами */ const LIST = new Int32Array(2 * 17 * 17);
/** один тик: какие группы ещё не полны, все чанки вокруг игрока — вперемешку (ServerChunkCache.tickChunks) */
export function roam(w: Wild, hero: { x: number, y: number, z: number }, time: number, peace: boolean, mobs: { type: string, x: number, y: number, z: number }[], /** дальность симуляции, чанков; меньше 8 — и пределы меньше, по площади (в игре остаются прежними: мобы жили бы втрое гуще, а телефону их столько не потянуть) */ range = 8, /** кто замер за дальностью симуляции: в счёт идут и они (createState), но по полному пределу — иначе за краем копились бы без конца */ still: { type: string }[] = []) {
  const r = w.dice, all: Record<string, number> = {}, near: Record<string, number> = {}, close = (cx: number, cz: number) => (cx * 16 + 8 - hero.x) ** 2 + (cz * 16 + 8 - hero.z) ** 2 < 16384, load: [number[], number][] = [];
  const add = (type: string, x: number, y: number, z: number) => { const g = KIN[type]; if (!g) return; all[g] = (all[g] ?? 0) + 1; if (close(x >> 4, z >> 4)) near[g] = (near[g] ?? 0) + 1; const c = dear().has(type) && w.folk(x, y, z)?.cost?.[type]; if (c) load.push([[x, y, z], c[0]]); };
  for (const e of mobs) add(e.type, Math.floor(e.x), Math.floor(e.y), Math.floor(e.z));
  const share = Math.min(1, ((range * 2 + 1) / 17) ** 2), caps = GROUPS.map(([g, max, d]): [string, number, number] => [g, Math.ceil(max * share), d]), now = caps.filter(([g, max]) => (g !== 'monster' || !peace) && (g !== 'creature' || time % 400 === 0) && (all[g] ?? 0) < max && (!still.length || (all[g] ?? 0) + still.filter(e => KIN[e.type] === g).length < GROUPS.find(q => q[0] === g)![1])); if (!now.length) return; // 17×17 чанков вокруг игрока — пределы как есть
  const test = (type: string, x: number, y: number, z: number) => { const c = w.folk(x, y, z)?.cost?.[type]; if (!c) return true; let e = 0; for (const [p, q] of load) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; e += d ? q / Math.sqrt(d) : Infinity; } return e * c[0] <= c[1]; };
  if (w.ground) { const probes = now.map(([g]) => prober(g, w, test, add)); if (fastRoam(w.ground, hero, range, w.min, w.home, w.live, w.top, now.length, i => now[i][1] - (near[now[i][0]] ?? 0), (k, x, y, z, far) => probes[k >> 2](k & 3, x, y, z, far))) return; } // модуль spawn.rs; не взялся — дальше прежний код
  const hx = Math.floor(hero.x) >> 4, hz = Math.floor(hero.z) >> 4; let len = 0; for (let cx = hx - range; cx <= hx + range; cx++) for (let cz = hz - range; cz <= hz + range; cz++) if (close(cx, cz) && w.live(cx, cz)) { LIST[len++] = cx; LIST[len++] = cz; } len >>= 1;
  for (let i = len; i > 1; i--) { const a = i * 2 - 2, b = r.int(i) * 2, x = LIST[a], z = LIST[a + 1]; LIST[a] = LIST[b]; LIST[a + 1] = LIST[b + 1]; LIST[b] = x; LIST[b + 1] = z; } // Util.shuffle
  for (let i = 0; i < len; i++) for (const [g, max] of now) {
    if (near[g]! >= max) continue; const x = LIST[i * 2] * 16 + r.int(16), z = LIST[i * 2 + 1] * 16 + r.int(16), y = w.min + r.int(w.top(x, z) + 1 - w.min + 1); if (y >= w.min + 1 && !(w.wall?.(x, y, z))) spread(g, w, [x, y, z], test, add); // в стене — сразу мимо: таких почти все
  }
}

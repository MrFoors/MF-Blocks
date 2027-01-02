// Поплавок удочки (FishingHook) и улов
import { enchant } from '../npc/trade.ts';
import type { Levels } from '../../player/charms.ts';
import { TRADES } from '../../world/gen/trades.ts';
import { GEAR } from '../../world/gen/items.ts';
import { fluidOf } from '../../world/fluid.ts';
import { mcos, msin } from '../../mth.ts';
import { GameRandom } from '../../random.ts';
import { dims, f32, fluidHeight, fluidPush, move, type Ent } from '../base.ts';
import { oneOrb } from '../experienceOrb.ts';
import type { Shot, Shots } from './projectile.ts';

/** поплавок удочки (FishingHook): летит → качается на воде или держит сущность; случайное — от зерна (rnd — своё, sync — от UUID и времени мира) */
export type Hook = Ent & { kind: 'hook', fire: number, wet: boolean, first: boolean, state: 0 | 1 | 2, hooked: Ent | null, life: number, biting: boolean, dry: number, nibble: number, lured: number, hookedT: number, angle: number, open: boolean, /** «Морская удача»; «Приманка» — на сколько тиков раньше */ luck?: number, lure?: number,
  rnd: GameRandom, sync: GameRandom, uuid: bigint, time: bigint, /** ноги хозяина */ owner: number[] };
/** таблица добычи fishing (LootTable): что — [вес, предмет, доля износа до]. ponytail: бамбук (только в джунглях) не ловится */
const FISH: [number, string, number?][] = [[60, 'cod'], [25, 'salmon'], [2, 'tropical_fish'], [13, 'pufferfish']],
  JUNK: [number, string, number?][] = [[17, 'lily_pad'], [10, 'leather_boots', .9], [10, 'leather'], [10, 'bone'], [10, 'potion'], [5, 'string'], [2, 'fishing_rod', .9], [10, 'bowl'], [5, 'stick'], [1, 'ink_sac'], [10, 'tripwire_hook'], [10, 'rotten_flesh']],
  TREASURE: [number, string, number?][] = [[1, 'name_tag'], [1, 'saddle'], [1, 'bow', .25], [1, 'fishing_rod', .25], [1, 'book'], [1, 'nautilus_shell']];
const pick = <T extends [number, ...unknown[]]>(l: T[], r: number) => { let n = r * l.reduce((a, e) => a + e[0], 0); return l.find(e => (n -= e[0]) < 0) ?? l[0]; };
/** что поймалось; open — открытая вода (только в ней — сокровища), r — случайное, luck — «Морская удача»: сокровищ больше, хлама меньше (quality: −2, 2, −1) */
export function fishLoot(open: boolean, r: () => number, luck = 0): { id: string, count: number, components?: any } {
  const [, table] = pick<[number, typeof FISH]>([[Math.max(0, 10 - 2 * luck), JUNK], ...(open ? [[5 + 2 * luck, TREASURE] as [number, typeof FISH]] : []), [85 - luck, FISH]], r()), [, id, wear] = pick(table, r()), d = wear && GEAR[id]?.d ? Math.floor((1 - r() * wear) * GEAR[id].d!) : 0; // setDamage: доля — сколько прочности осталось
  if (table === TREASURE && /^(bow|fishing_rod|book)$/.test(id)) { const book = id === 'book', l = enchant({ int: n => Math.floor(r() * n), float: r }, id, 30, TRADES.tags['enchantment/tradeable']); // enchantWithLevels(30)
    return { id: 'minecraft:' + (book ? 'enchanted_book' : id), count: 1, components: { ...(d ? { 'minecraft:damage': d } : {}), [book ? 'minecraft:stored_enchantments' : 'minecraft:enchantments']: Object.fromEntries(l.map(([e, n]) => ['minecraft:' + e, n])) } }; }
  return { id: 'minecraft:' + id, count: id === 'ink_sac' ? 10 : 1, ...(d ? { components: { 'minecraft:damage': d } } : id === 'potion' ? { components: { 'minecraft:potion_contents': { potion: 'minecraft:water' } } } : {}) };
}

/** FishingHook: заброс из глаз (на 0.3 вперёд) по взгляду, скорость ≈ 1.1 */
export function cast(w: Shots, x: number, y: number, z: number, eye: number, yaw: number, pitch: number, /** чары удочки */ charms: Levels = {}) {
  const R = w.env.random, rad = f32(Math.PI / 180), a = f32(f32(-f32(yaw) * rad) - f32(Math.PI)), yc = mcos(a), ys = msin(a), xc = -mcos(f32(-f32(pitch) * rad)), xs = msin(f32(-f32(pitch) * rad));
  const m = [-ys, Math.max(-5, Math.min(5, f32(-f32(xs / xc)))), -yc], d = Math.hypot(...m); let v = m.map(q => q * (.6 / d + .5 + .0103365 * (R() - R()))), p = [x - ys * .3, y + f32(eye), z - yc * .3], id = 0, uuid = BigInt(Math.floor(R() * 2 ** 48)), time = 0n, seed = BigInt(Math.floor(R() * 2 ** 48));
  const s = w.taped('fishing_bobber'); if (s) { id = s[0]; p = [s[2], s[3], s[4]]; v = [s[5], s[6], s[7]]; [uuid, time] = s[8]!.split(':').map(BigInt); seed = 0n; }
  return w.add<Hook>({ ...w.base(id, p[0], p[1], p[2], v), kind: 'hook', fire: 0, wet: false, first: true, state: 0, hooked: null, life: 0, biting: false, dry: 0, nibble: 0, lured: 0, hookedT: 0, angle: 0, open: true, rnd: new GameRandom(seed), sync: new GameRandom(0n), uuid, time, owner: [x, y, z], luck: charms.luck_of_the_sea, lure: 100 * (charms.lure ?? 0) });
}
function bite(w: Shots, e: Hook, on: boolean) { if (e.biting === on) return; e.biting = on; if (on) e.vy = f32(f32(-.4) * f32(f32(e.sync.float() * f32(f32(1) - f32(.6))) + f32(.6))); }
/** FishingHook.tick */
export function tickHook(w: Shots, e: Hook) {
  const get = w.env.get, R = e.rnd; e.sync.seed(e.uuid ^ ++e.time); e.xo = e.x; e.yo = e.y; e.zo = e.z; w.changed.add(e);
  const v0 = [e.vx, e.vy, e.vz], was = e.wet; e.wet = fluidPush(e, get).water > 0; // baseTick: течение толкает; вошёл в воду — брызги (случайное тратится и на сервере)
  if (e.wet && !was && !e.first) { R.float(); R.float(); for (let i = 0; i < 30; i++) R.double(); w.env.fx?.(['splash', e.x, e.y, e.z, ...v0]); } e.first = false;
  if (e.fire > 0) e.fire--;
  if ((e.x - e.owner[0]) ** 2 + (e.y - e.owner[1]) ** 2 + (e.z - e.owner[2]) ** 2 > 1024) { w.remove(e); return; } // дальше 32 блоков — обрыв
  if (e.onGround) { if (++e.life >= 1200) { w.remove(e); return; } } else e.life = 0;
  const X = Math.floor(e.x), Y = Math.floor(e.y), Z = Math.floor(e.z), fl = fluidOf(get(X, Y, Z) ?? undefined), water = fl?.t === 'water', h = water ? fluidHeight(get, X, Y, Z, fl!) : 0;
  if (e.state === 0) {
    if (e.hooked) { e.vx = e.vy = e.vz = 0; e.state = 1; return; }
    if (h > 0) { e.vx *= .3; e.vy *= .2; e.vz *= .3; e.state = 2; return; }
    const from = [e.x, e.y, e.z], to = [e.x + e.vx, e.y + e.vy, e.z + e.vz], hit = w.clip(from, to), ent = w.nearestTarget(e, from, hit ? hit.slice(0, 3) : to); // checkCollision
    if (ent) e.hooked = ent.t;
    else if (hit) { w.env.hit?.(hit[4], hit[5], hit[6], hit[3], hit, e); const l = Math.hypot(e.vx, e.vy, e.vz), k = l < 1e-5 ? 0 : ((hit[0] - e.x) ** 2 + (hit[1] - e.y) ** 2 + (hit[2] - e.z) ** 2) / l; e.vx *= k; e.vy *= k; e.vz *= k; }
  } else if (e.state === 1) { const t = e.hooked!; if (t.removed) { e.hooked = null; e.state = 0; } else { e.x = t.x; e.y = t.y + dims(t)[1] * .8; e.z = t.z; } return; }
  else {
    let force = e.y + e.vy - Y - h; if (Math.abs(force) < .01) force += Math.sign(force) * .1;
    e.vx *= .9; e.vy -= force * R.float() * .2; e.vz *= .9;
    e.open = e.nibble <= 0 && e.hookedT <= 0 || e.open && e.dry < 10 && openWater(w, X, Y, Z);
    if (h > 0) { e.dry = Math.max(0, e.dry - 1); if (e.biting) e.vy += -.1 * e.sync.float() * e.sync.float(); fishing(w, e, X, Y, Z); } else e.dry = Math.min(10, e.dry + 1);
  }
  if (!water && !e.onGround && !e.hooked) e.vy -= f32(.03);
  const from = [e.x, e.y, e.z]; e.path = []; move(e, get, w.env.minY, f32(.03)); w.effects(e, from, [e.x, e.y, e.z]);
  if (e.state === 0 && (e.onGround || e.hcol)) e.vx = e.vy = e.vz = 0;
  e.vx *= .92; e.vy *= .92; e.vz *= .92;
}
/** FishingHook.catchingFish: ждёт 5–30 с, рыба плывёт 1–4 с (дорожка пузырей), клюёт 1–2 с; дождь ускоряет, без неба — медленнее */
export function fishing(w: Shots, e: Hook, X: number, Y: number, Z: number) {
  const R = e.rnd, F = f32, water = (x: number, z: number) => /^minecraft:water\b/.test(w.env.get(Math.floor(x), Math.floor(e.y), Math.floor(z)) ?? ''), top = Math.floor(e.y) + 1; let sp = 1;
  if (R.float() < .25 && w.env.rain?.(X, Y + 1, Z)) sp++; if (R.float() < .5 && !(w.env.sky?.(X, Y + 1, Z) ?? true)) sp--;
  if (e.nibble > 0) { if (--e.nibble <= 0) { e.lured = e.hookedT = 0; bite(w, e, false); } }
  else if (e.hookedT > 0) {
    e.hookedT -= sp;
    if (e.hookedT > 0) { e.angle = F(e.angle + F(R.tri(0, 9.188))); const a = F(e.angle * F(Math.PI / 180)), s = msin(a), c = mcos(a), x = e.x + F(F(s * e.hookedT) * F(.1)), z = e.z + F(F(c * e.hookedT) * F(.1));
      if (water(x, z)) { if (R.float() < F(.15)) w.env.fx?.(['bubble', x, top - .1, z, s * .1, .1, c * .1]); w.env.fx?.(['wake', x, top, z, c * .04, .01, -s * .04]); w.env.fx?.(['wake', x, top, z, -c * .04, .01, s * .04]); } }
    else { R.float(); R.float(); w.env.sound?.(e, 'entity.fishing_bobber.splash', .25, 1 + (Math.random() - Math.random()) * .4); for (let i = 0; i < 6; i++) { const q = () => (Math.random() - .5) * .5; w.env.fx?.(['bubble', e.x + q(), e.y + .5, e.z + q(), 0, .1, 0]); w.env.fx?.(['wake', e.x + q(), e.y + .5, e.z + q(), q() * .4, .05, q() * .4]); }
      e.nibble = 20 + R.int(21); bite(w, e, true); }
  } else if (e.lured > 0) {
    e.lured -= sp; let ch = F(.15); if (e.lured < 20) ch = F(ch + F((20 - e.lured) * F(.05))); else if (e.lured < 40) ch = F(ch + F((40 - e.lured) * F(.02))); else if (e.lured < 60) ch = F(ch + F((60 - e.lured) * F(.01)));
    if (R.float() < ch) { const a = F(F(R.float() * 360) * F(Math.PI / 180)), d = F(F(R.float() * 35) + 25), x = e.x + F(msin(a) * d) * .1, z = e.z + F(mcos(a) * d) * .1;
      if (water(x, z)) for (let i = 2 + R.int(2); i > 0; i--) w.env.fx?.(['splash', x, top, z]); }
    if (e.lured <= 0) { e.angle = F(R.float() * 360); e.hookedT = 20 + R.int(61); }
  } else e.lured = 100 + R.int(501) - (e.lure ?? 0);
}
/** calculateOpenWater: 5×5, слои −1…2 — вода-источник, выше воздух (или кувшинки) */
function openWater(w: Shots, X: number, Y: number, Z: number) {
  let prev = 0; // 0 — не годится, 1 — вода, 2 — воздух
  for (let y = -1; y <= 2; y++) { let l = -1; for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { const s = w.env.get(X + x, Y + y, Z + z), t = !s || /^minecraft:(air|cave_air|void_air|lily_pad)\b/.test(s) ? 2 : fluidOf(s)?.t === 'water' && /^minecraft:(water\[level=0\]|bubble_column|kelp|seagrass|tall_seagrass)/.test(s) ? 1 : 0; if (l >= 0 && l !== t) return false; l = t; }
    if (l === 0 || l === 2 && prev === 0 || l === 1 && prev === 2) return false; prev = l; }
  return true;
}
/** FishingHook.retrieve: подтянуть зацепленное или вытащить улов; ответ — износ удочки */
export function reel(w: Shots, e: Hook) {
  let dmg = 0; const [x, y, z] = e.owner, d = [x - e.x, y - e.y, z - e.z];
  if (e.hooked) { const t = e.hooked; t.vx += d[0] * .1; t.vy += d[1] * .1; t.vz += d[2] * .1; dmg = t.kind === 'item' ? 3 : 5; }
  else if (e.nibble > 0) { const R = w.env.random; dmg = 1;
    const got = w.caught?.shift() ?? fishLoot(e.open, R, e.luck); w.env.feat?.('fishing_rod_hooked', { item: got, n: 1 });
    w.env.fish?.(e.x, e.y, e.z, got, [d[0] * .1, d[1] * .1 + Math.sqrt(Math.sqrt(d[0] ** 2 + d[1] ** 2 + d[2] ** 2)) * .08, d[2] * .1]);
    oneOrb(w, x, y + .5, z + .5, 1 + Math.floor(R() * 6)); } // шарик опыта у игрока
  if (e.onGround) dmg = 2; w.remove(e); return dmg;
}

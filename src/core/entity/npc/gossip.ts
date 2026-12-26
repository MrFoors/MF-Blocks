// Сплетни жителей (GossipContainer, GossipType): кто что сделал — от них цены и гнев железного голема; встретились двое — пересказали, а если многие из
// соседей недавно спали и голема не видели — зовут голема (Villager.spawnGolemIfNeeded, SpawnUtil)
// ponytail: вылеченного зомби-жителя (minor_positive, major_positive) пока нет — появится, начислить add(); «Героя деревни» нет
import { f32, box } from '../base.ts';
import type { Mob } from '../mob.ts';
import { FLAG, info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { state, type Brain } from '../ai/brain.ts';
import { mindOf, type Mind } from '../ai/mind.ts';
import { folk, tradeOf } from '../ai/behavior/trade.ts';

/** вид: [вес, самое большее, сколько забывается за день, сколько теряется при пересказе] */
const KINDS = { major_negative: [-5, 100, 10, 10], minor_negative: [-1, 200, 20, 20], minor_positive: [1, 25, 1, 5], major_positive: [5, 20, 0, 20], trading: [1, 25, 2, 20] } as const;
type Topic = keyof typeof KINDS;
/** о ком (номер моба, −1 — игрок) → что */
export type Gossips = Record<string, Partial<Record<Topic, number>>>;
/** когда последний раз сплетничал */
const S = state(() => ({ told: null as number | null }));

const book = (e: Mob) => folk(e).gossip ??= {};
/** onReputationEventFrom */
export function add(e: Mob, who: number, what: Topic, n: number) { const g = book(e)[who] ??= {}, max = KINDS[what][1], old = g[what] ?? 0; g[what] = Math.min(max, old + n > max ? Math.max(max, old) : old + n); }
/** что житель думает об игроке (getPlayerReputation) */
export const opinion = (e: Mob) => Object.entries(e.vil?.gossip?.[-1] ?? {}).reduce((s, [k, n]) => s + n * KINDS[k as Topic][0], 0);
/** maybeDecayGossip: раз в день забывается. Время мира после загрузки идёт с нуля — отсчёт заново */
export function fade(b: Brain) {
  const v = b.e.vil, t = b.env.time(); if (!v?.gossip) return; if (v.faded === undefined || t < v.faded) { v.faded = t; return; } if (t < v.faded + 24000) return; v.faded = t;
  for (const [who, g] of Object.entries(v.gossip)) { for (const k of Object.keys(g) as Topic[]) { g[k]! -= KINDS[k][2]; if (g[k]! < 2) delete g[k]; } if (!Object.keys(g).length) delete v.gossip[who]; }
}
/** transferFrom: до 10 сплетен, чем громче — тем вероятнее */
function hear(b: Brain, o: Mob) {
  const l = Object.entries(book(o)).flatMap(([who, g]) => Object.entries(g).map(([k, n]) => ({ who, k: k as Topic, n }))), all = l.reduce((s, q) => s + q.n * Math.abs(KINDS[q.k][0]), 0), got = new Set<typeof l[0]>(); if (!all) return;
  for (let i = 0; i < 10; i++) { let c = b.rnd.int(all); got.add(l.find(q => (c -= q.n * Math.abs(KINDS[q.k][0])) < 0)!); }
  for (const { who, k, n } of got) { const v = n - KINDS[k][3]; if (v >= 2) { const g = book(b.e)[who] ??= {}; g[k] = Math.max(g[k] ?? 0, v); } }
}
/** updateSpecialPrices: скидка или наценка — когда открыл торговлю и пока торгует; закрыл — остаётся */
export function reprice(b: Brain) { const n = opinion(b.e), h = b.env.heroic(), k = h ? f32(.3) + .0625 * (h - 1) : 0; for (const d of folk(b.e).deals ?? []) d.cut = (n ? -Math.floor(f32(n * d.k)) : 0) - (k ? Math.max(Math.floor(k * d.a.count), 1) : 0); } // герою деревни — скидка от 30 %
/** Villager.gossip: не чаще раза в минуту у обоих */
export function tell(b: Brain, o: Mob, t: number) {
  const a = S(b), c = S(b.env.mind(o)), busy = (s: { told: number | null }) => s.told !== null && t >= s.told && t < s.told + 1200; if (busy(a) || busy(c)) return;
  hear(b, o); a.told = c.told = t; callGolem(b, t, 5); if (tradeOf(b).open) { reprice(b); b.env.shop(b.e, tradeOf(b).n); }
}

// ─── железный голем ───
/** golemDetected: полминуты помнит, что голем рядом */
export const sawGolem = (m: Mind | null, t: number) => m?.set('golem', t + 599);
/** wantsToSpawnGolem: спал за последний день и голема не видел */
export function wantsGolem(b: Brain) { const m = mindOf(b), t = b.env.time(), s = m?.get('slept'); return s !== undefined && t - s < 24000 && !((m.get('golem') ?? -1) >= t); }
/** spawnGolemIfNeeded: хотят need жителей вокруг — 10 попыток найти место в 8 блоках */
export function callGolem(b: Brain, t: number, need: number) {
  if (!wantsGolem(b)) return; const near = b.env.kin(b.e, 10, 10), r = mindOf(b).lvl, [X, Y, Z] = b.cell(); if (near.filter(o => wantsGolem(b.env.mind(o))).length < need) return;
  for (let i = 0; i < 10; i++) {
    const x = X + r.int(17) - 8, z = Z + r.int(17) - 8, y = floor(b, x, Y + 6, z); if (y === null) continue;
    const yaw = f32(f32(r.float() * 360) % 360), turn = yaw >= 180 ? f32(yaw - 360) : yaw; r.double(); r.double(); r.float(); // finalizeSpawn: дальность зрения и левша — от этого числа голема не меняются
    if (!room(b, x, y, z)) continue; b.env.summon('iron_golem', x + .5, y, z + .5, turn); for (const o of near) sawGolem(mindOf(b.env.mind(o)), t); return;
  }
}
/** на чём голем не появляется (LEGACY_IRON_GOLEM) */
const NOT = /^minecraft:(cobweb|cactus|(\w+_)?glass|glass_pane|\w+_stained_glass_pane|\w+_leaves|conduit|ice|frosted_ice|tnt|glowstone|beacon|sea_lantern)\b/;
const flags = (s: string | null | undefined) => s ? info(s)?.flags ?? 0 : 0;
/** moveToPossibleSpawnPosition: сверху вниз — первый твёрдый блок под воздухом или водой */
function floor(b: Brain, x: number, top: number, z: number) {
  let above = b.env.get(x, top, z);
  for (let y = top - 1; y >= top - 13; y--) { const s = b.env.get(x, y, z); if (s && !NOT.test(s) && (!above || /^minecraft:(water|lava)\b/.test(above)) && (flags(s) & FLAG.solid || s.startsWith('minecraft:powder_snow'))) return y + 1; above = s; }
  return null;
}
/** IronGolem.checkSpawnObstruction: под ногами — целая грань, три блока вверх пусто, никто не стоит */
function room(b: Brain, x: number, y: number, z: number) {
  const free = (h: number) => { const s = b.env.get(x, h, z), f = flags(s); return !s || !(f & (FLAG.collisionFull | FLAG.signal)) && (h === y || !fluidOf(s)) && !/rail\b|wither_rose|sweet_berry_bush|cactus|powder_snow|fire\b|lava|magma_block|campfire\[.*lit=true/.test(s); };
  const under = b.env.get(x, y - 1, z), top = under && info(under)?.collision.some(c => c[0] <= -.5 && c[2] <= -.5 && c[3] >= .5 && c[5] >= .5 && c[4] >= .5); if (!top || ![0, 1, 2].every(i => free(y + i))) return false;
  const w = f32(1.4) / 2, a = [x + .5 - w, y, z + .5 - w, x + .5 + w, y + f32(2.7), z + .5 + w];
  return !b.env.touches(a) && !b.env.list.some(e => { if (e.removed || !/^(mob|minecart|tnt)$/.test(e.kind)) return false; const c = box(e); return c[0] < a[3] && c[3] > a[0] && c[1] < a[4] && c[4] > a[1] && c[2] < a[5] && c[5] > a[2]; });
}

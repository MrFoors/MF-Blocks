// Чем ставят и где можно ставить украшения: условия на клетку (BlockPredicate) и выбор состояния (BlockStateProvider) — по файлам игры.
import { GameRandom } from '../random.ts';
import { hash } from './random.ts';
import { fluidOf } from '../world/fluid.ts';
import { FLAG, info } from '../world/game.ts';
import { faceFull } from '../world/shapes.ts';
import { LITTER, SPIKE, lies, opaque, spikeHolds, survives } from '../world/support.ts';
import { state } from '../structure/site.ts';
import type { Region } from './chunk.ts';
import { at, normalNoise } from './density.ts';

const f = Math.fround, bare = (s: string) => s.replace('minecraft:', '').replace(/\[.*/, '');
export type Tags = Record<string, Set<string>>;
/** состояние из файла: имя или {id, properties} — со всеми свойствами */
export const block = (s: any): string => typeof s === 'string' ? state(bare(s)) : state(bare(s.id), s.properties);
/** имя блока в клетке; пусто — air, «воздух пещеры» — cave_air */
/** откуда читать и куда ставить: окно создания мира или живой мир (скалк растёт и там, и там) */ export type Spot = { get(x: number, y: number, z: number): string | undefined, set(x: number, y: number, z: number, s: string | null): unknown, name(x: number, y: number, z: number): string };
export const name = (w: { name(x: number, y: number, z: number): string }, x: number, y: number, z: number) => w.name(x, y, z);
/** имя без «minecraft:» и свойств */ export const nameOf = (s: string) => { let n = NAMES.get(s); if (!n) NAMES.set(s, n = bare(s)); return n; };
const NAMES = new Map<string, string>();
/** список блоков или «#тег» */
export const oneOf = (v: string | string[], tags: Tags): Set<string> => { const l = typeof v === 'string' ? [v] : v, out = new Set<string>(); for (const s of l) if (s[0] === '#') { const t = tags[bare(s.slice(1))]; if (!t) throw new Error('нет тега ' + s); for (const b of t) out.add(b); } else out.add(bare(s)); return out; };

/** земля для большого и малого листа (supports_*_dripleaf); малый в воде — на любой почве */
const EARTH = /^(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|mycelium|moss_block|pale_moss_block|mud|muddy_mangrove_roots|farmland)$/, SMALL = /^(clay|moss_block)$/, BIG = /^(big_dripleaf(_stem)?|clay|moss_block|dirt|grass_block|podzol|coarse_dirt|mycelium|rooted_dirt|mud|muddy_mangrove_roots|farmland)$/;
/** удержится ли блок в клетке. Пока мир создаётся, свет в игре всюду полный: гриб встаёт только там, где свет ему не важен */
export function holds(w: Region, s: string, x: number, y: number, z: number) {
  const n = nameOf(s); if (LITTER.has(n)) return lies(n, w.get(x, y - 1, z));
  const drip = /^minecraft:(small|big)_dripleaf(_stem)?\b/.exec(s); if (drip) { const n = name(w, x, y - 1, z); return /half=upper/.test(s) ? n === 'small_dripleaf' : drip[1] === 'big' ? BIG.test(n) : SMALL.test(n) || EARTH.test(n) && w.get(x, y, z) === 'minecraft:water[level=0]'; }
  if (/^minecraft:(red|brown)_mushroom\b/.test(s)) return /^(mycelium|podzol|crimson_nylium|warped_nylium)$/.test(name(w, x, y - 1, z)) || w.dark && opaque(w.get(x, y - 1, z));
  const nb = (a: number, b: number, c: number) => w.get(x + a, y + b, z + c);
  const low = 1 + y - w.chunk(w.cx * 16, w.cz * 16)!.min; if (SPIKE.test(n)) return spikeHolds(n, /direction=(\w+)/.exec(s)![1], nb, low);
  return survives(s, nb, low); // счёт от дна: нулевая высота у survives — пол редактора
}
/** BlockState.canBeReplaced */ export const soft = (s: string | undefined) => !s || !!((info(s)?.flags ?? 0) & FLAG.replaceable);
/** isSolid */ export const solid = (s: string | undefined) => !!s && !!((info(s)?.flags ?? 0) & FLAG.solid);

export type Test = (w: Region, x: number, y: number, z: number) => boolean;
export function test(p: any, tags: Tags): Test {
  const [a, b, c] = p.offset ?? [0, 0, 0], here = (ok: (w: Region, x: number, y: number, z: number) => boolean): Test => (w, x, y, z) => ok(w, x + a, y + b, z + c), kids = () => (p.predicates as any[]).map(q => test(q, tags));
  switch (bare(p.type)) {
    case 'true': return () => true;
    case 'all_of': { const l = kids(); return (w, x, y, z) => l.every(q => q(w, x, y, z)); }
    case 'any_of': { const l = kids(); return (w, x, y, z) => l.some(q => q(w, x, y, z)); }
    case 'not': { const q = test(p.predicate, tags); return (w, x, y, z) => !q(w, x, y, z); }
    case 'matching_blocks': { const l = oneOf(p.blocks, tags); return here((w, x, y, z) => l.has(name(w, x, y, z))); }
    case 'matching_block_tag': { const l = oneOf('#' + bare(p.tag), tags); return here((w, x, y, z) => l.has(name(w, x, y, z))); }
    case 'matching_fluids': { const l = oneOf(p.fluids, tags); return here((w, x, y, z) => { const q = fluidOf(w.get(x, y, z)); return l.has(!q ? 'empty' : (q.a >= 8 ? '' : 'flowing_') + q.t); }); }
    case 'inside_world_bounds': return here((w, x, y, z) => { const c = w.chunk(w.cx * 16, w.cz * 16)!; return y >= c.min && y < c.min + c.height; });
    case 'height_range': { const at = (a: any, c: { min: number, deep: number }) => a.absolute ?? (a.above_bottom !== undefined ? c.min + a.above_bottom : a.below_top !== undefined ? c.min + c.deep - 1 - a.below_top : 32 + a.relative_to_sea_level); return here((w, _x, y) => { const c = w.around[4]; return y >= at(p.min_inclusive, c) && y <= at(p.max_inclusive, c); }); } // от моря считают только в Незере, оно на 32
    case 'solid': return here((w, x, y, z) => solid(w.get(x, y, z)));
    case 'replaceable': return here((w, x, y, z) => soft(w.get(x, y, z)));
    case 'has_sturdy_face': return here((w, x, y, z) => faceFull(w.get(x, y, z), p.direction));
    case 'would_survive': { const s = block(p.state); return here((w, x, y, z) => holds(w, s, x, y, z)); }
    case 'volume_match': { const q = test(p.match, tags); return (w, x, y, z) => { for (let i = p.min[0]; i <= p.max[0]; i++) for (let k = p.min[2]; k <= p.max[2]; k++) for (let j = p.min[1]; j <= p.max[1]; j++) if (!q(w, x + i, y + j, z + k)) return false; return true; }; }
  }
  throw new Error('условие ' + p.type);
}

/** список с весами: один бросок на сумму весов */
export function weighted<T>(l: { data: T, weight: number }[]): (r: GameRandom) => T { const sum = l.reduce((n, q) => n + q.weight, 0); return r => { let n = r.int(sum); for (const q of l) if ((n -= q.weight) < 0) return q.data; return l[0].data; }; }
const between = (r: GameRandom, a: number, b: number) => r.int(b - a + 1) + a;
/** IntProvider */
export function int(v: any, r: GameRandom): number {
  if (typeof v === 'number') return v; const a = v.min_inclusive ?? v.min, b = v.max_inclusive ?? v.max;
  switch (nameOf(v.type)) {
    case 'constant': return v.value; case 'uniform': return between(r, a, b);
    case 'biased_to_bottom': return a + r.int(r.int(b - a + 1) + 1); case 'very_biased_to_bottom': return a + r.int(r.int(r.int(b - a + 1) + 1) + 1);
    case 'clamped': return Math.max(a, Math.min(b, int(v.source, r)));
    case 'clamped_normal': return Math.trunc(Math.max(a, Math.min(b, f(f(v.mean) + f(f(r.gauss()) * f(v.deviation))))));
    case 'weighted_list': { let p = LISTS.get(v); if (!p) LISTS.set(v, p = weighted(v.distribution)); return int(p(r), r); }
    case 'trapezoid': { const flat = v.plateau ?? 0; if (!flat && b === -a) return r.int(b + 1) - r.int(b + 1); if (flat === b - a) return between(r, a, b); const s = Math.trunc((b - a - flat) / 2), n = between(r, 0, b - a - s); return a + n + between(r, 0, s); }
  }
  throw new Error('число ' + v.type);
}
/** FloatProvider */
export function num(v: any, r: GameRandom): number {
  if (typeof v === 'number') return f(v); switch (nameOf(v.type)) {
    case 'uniform': return f(f(r.float() * f(f(v.max_exclusive) - f(v.min_inclusive))) + f(v.min_inclusive));
    case 'clamped_normal': return Math.max(f(v.min), Math.min(f(v.max), f(f(v.mean) + f(f(r.gauss()) * f(v.deviation)))));
  }
  throw new Error('число ' + v.type);
}
const LISTS = new WeakMap<object, (r: GameRandom) => any>();

/** шум цветов: зерно своё, от числа мира не зависит */
function flowers(seed: number, p: any) { const r = new GameRandom(BigInt(seed)), a = r.long(), b = r.long(); return normalNoise(p, null!, o => [new GameRandom(hash(o) ^ a), new GameRandom(hash(o) ^ b)]); }
const from = (l: string[], v: number) => l[Math.trunc(f(Math.max(0, Math.min(f(.9999), f(f(1 + v) / 2))) * l.length))];

const SIX = ['down', 'up', 'north', 'south', 'west', 'east'];
/** состояние для клетки; null — не ставить ничего */
export type Pick = (w: Region, r: GameRandom, x: number, y: number, z: number) => string | null;
export function pick(o: any, tags: Tags): Pick {
  if (typeof o === 'string' || !o.type) { const s = block(o); return () => s; }
  switch (bare(o.type)) {
    case 'simple': { const s = block(o.state); return () => s; }
    case 'weighted': { const l = weighted((o.entries as any[]).map(e => ({ data: block(e.data), weight: e.weight }))); return (_w, r) => l(r); }
    case 'randomized_int': { const q = pick(o.source, tags); return (w, r, x, y, z) => { const s = q(w, r, x, y, z)!, re = RegExp(`([[,]${o.property}=)\\w+`); return re.test(s) ? s.replace(re, (_, k) => k + int(o.values, r)) : s; }; }
    case 'random_block': { const l = [...oneOf(o.blocks, tags)].map(block); return (_w, r) => l[r.int(l.length)]; }
    case 'rotated': { const q = pick(o.state, tags); return (w, r, x, y, z) => { const d = o.direction ?? SIX[r.int(6)], s = q(w, r, x, y, z); return s && s.replace(/facing=\w+/, m => /[ud]/.test(d[0]) ? m : 'facing=' + d).replace(/axis=\w/, 'axis=' + (/^[ud]/.test(d) ? 'y' : /^[ns]/.test(d) ? 'z' : 'x')); }; }
    case 'rule_based': { const l = (o.rules as any[]).map(q => [test(q.if_true, tags), pick(q.then, tags)] as const), rest = o.fallback === undefined ? null : pick(o.fallback, tags); return (w, r, x, y, z) => { for (const [ok, q] of l) if (ok(w, x, y, z)) { const s = q(w, r, x, y, z); if (s) return s; } return rest?.(w, r, x, y, z) ?? null; }; }
    case 'noise': { const n = flowers(o.seed, o.noise), l = (o.states as any[]).map(block), k = f(o.scale); return (_w, _r, x, y, z) => from(l, at(n, x * k, y * k, z * k)); }
    case 'dual_noise': { const n = flowers(o.seed, o.noise), slow = flowers(o.seed, o.slow_noise), l = (o.states as any[]).map(block), k = f(o.scale), K = f(o.slow_scale), [a, b] = Array.isArray(o.variety) ? o.variety : typeof o.variety === 'number' ? [o.variety, o.variety] : [o.variety.min_inclusive, o.variety.max_inclusive], v = (x: number, y: number, z: number) => at(slow, f(x * K), f(y * K), f(z * K));
      return (_w, _r, x, y, z) => { const t = (v(x, y, z) + 1) / 2, m = Math.trunc(a + Math.max(0, Math.min(1, t)) * (b + 1 - a)), some: string[] = []; for (let i = 0; i < m; i++) some.push(from(l, v(x + i * 54545, y, z + i * 34234))); return from(some, at(n, x * k, y * k, z * k)); }; }
    case 'noise_threshold': { const n = flowers(o.seed, o.noise), lo = (o.low_states as any[]).map(block), hi = (o.high_states as any[]).map(block), d = block(o.default_state), k = f(o.scale), t = f(o.threshold), c = f(o.high_chance); return (_w, r, x, y, z) => at(n, x * k, y * k, z * k) < t ? lo[r.int(lo.length)] : r.float() < c ? hi[r.int(hi.length)] : d; }
  }
  throw new Error('блок ' + o.type);
}

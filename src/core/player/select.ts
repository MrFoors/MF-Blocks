// На кого команда: имя игрока или «@a @e @n @p @r @s» с условиями в скобках (EntitySelectorParser, EntitySelectorOptions, 26.3). Без браузера.
// Разобранное — простые данные: клиент отдаёт их ядру. ponytail: теги, команды, счёт, достижения и nbt — таких условий нет, их у нас нечему проверять
import { Err, Reader, type Arg } from './brigadier.ts';
import { MOBS } from '../entity/kinds.ts';

type Range = [number | null, number | null];
type Test = { key: 'name' | 'type' | 'gamemode', not: boolean, v: string };
export type Selector = { max: number, /** не только игроки */ mobs: boolean, /** «@s» */ self?: boolean, /** имя игрока */ name?: string, tests: Test[], at: (number | null)[], box: (number | null)[], dist?: Range, level?: Range, xrot?: Range, yrot?: Range, sort: 'nearest' | 'furthest' | 'random' | 'arbitrary' };
/** кого можно выбрать: x, y, z — ноги, по игре */
export type Who = { id: number, type: string, name?: string, x: number, y: number, z: number, wide: number, tall: number, yaw: number, pitch: number, level?: number, mode?: string };

/** сущности, что бывают не мобами */
export const THINGS = ['arrow', 'area_effect_cloud', 'egg', 'ender_pearl', 'experience_bottle', 'experience_orb', 'falling_block', 'firework_rocket', 'fishing_bobber', 'item', 'lightning_bolt', 'snowball', 'spectral_arrow', 'splash_potion', 'tnt', 'trident', 'wind_charge', 'minecart', 'chest_minecart', 'furnace_minecart', 'hopper_minecart', 'tnt_minecart'];
export const TYPES = () => [...new Set([...Object.keys(MOBS), ...THINGS, 'player'])];
const SORTS = ['nearest', 'furthest', 'random', 'arbitrary'], MODES = ['survival', 'creative', 'adventure', 'spectator'];
const KEYS = ['name', 'distance', 'level', 'x', 'y', 'z', 'dx', 'dy', 'dz', 'x_rotation', 'y_rotation', 'limit', 'sort', 'gamemode', 'type'];
const E = (k: string, d: string, ...v: unknown[]) => new Err('argument.entity.' + k, d, ...v);

/** «5», «..5», «1..», «1..5» (MinMaxBounds) */
function range(r: Reader, whole: boolean): Range {
  const from = r.at; let s = ''; while (r.can() && /[\d.-]/.test(r.peek)) { s += r.peek; r.at++; } const bad = (k: string, d: string) => { r.at = from; throw new Err('argument.range.' + k, d).on(r); };
  const m = /^(-?\d*\.?\d+)?(\.\.)?(-?\d*\.?\d+)?$/.exec(s.replace(/^(-?\d+)\.(?=\.\.)/, '$1')); if (!s || !m || !m[1] && !m[3]) return bad('empty', 'Expected value or range of values');
  const a = m[1] ? +m[1] : null, b = m[2] ? m[3] ? +m[3] : null : a; if (whole && [a, b].some(v => v !== null && !Number.isInteger(v))) return bad('ints', 'Only whole numbers allowed, not decimals'); if (a !== null && b !== null && a > b) return bad('swapped', 'Min cannot be bigger than max'); return [a, b];
}
type Tip = { from: number, list: string[] };
/** разобрать; tip.now — что подсказать, где остановились (setSuggestions) */
function scan(r: Reader, tip: { now?: Tip } = {}): Selector {
  const start = r.at, say = (list: string[], from = r.at) => { tip.now = { from, list }; }, back = (at: number, e: Err) => { r.at = at; return e.on(r); }, s: Selector = { max: 1, mobs: false, tests: [], at: [null, null, null], box: [null, null, null], sort: 'arbitrary' };
  say(['@a', '@e', '@n', '@p', '@r', '@s']);
  if (!r.sees('@')) { const name = r.string(); if (!name || name.length > 16) throw back(start, E('invalid', 'Invalid name or UUID')); s.name = name; return s; } r.at++;
  if (!r.can()) throw E('selector.missing', 'Missing selector type').on(r); const c = r.peek; if (!'aenprs'.includes(c)) throw E('selector.unknown', 'Unknown selector type \'%s\'', '@' + c).on(r); r.at++;
  if (c === 'a' || c === 'e') s.max = 2147483647; s.mobs = 'ens'.includes(c); if (c === 'n' || c === 'p') s.sort = 'nearest'; if (c === 'r') s.sort = 'random'; if (c === 's') s.self = true;
  say(['[']); if (!r.sees('[')) return s; r.at++; const used = new Set<string>(), skip = () => { while (r.sees(' ')) r.at++; };
  /** годится ли условие ещё раз: «не такой» можно много раз, «такой» — один */
  const free = (k: string) => k === 'limit' || k === 'sort' ? !s.self && !used.has(k) : !used.has(k), keys = () => KEYS.filter(free).map(k => k + '='); skip(); say([']', ...keys()]);
  while (r.can() && !r.sees(']')) {
    skip(); const at = r.at, key = r.string(); if (!KEYS.includes(key)) throw back(at, E('options.unknown', "Unknown option '%s'", key)); if (!free(key)) throw back(at, E('options.inapplicable', "Option '%s' isn't applicable here", key));
    skip(); if (!r.sees('=')) throw back(at, E('options.valueless', "Expected value for option '%s'", key)); r.at++; skip(); say([]); const from = r.at, i = 'xyz'.indexOf(key.at(-1)!), once = () => used.add(key);
    if (/^d?[xyz]$/.test(key)) { (key[0] === 'd' ? s.box : s.at)[i] = r.number('double'); once(); }
    else if (key === 'distance') { s.dist = range(r, false); if (s.dist.some(v => v !== null && v < 0)) throw back(from, E('options.distance.negative', 'Distance cannot be negative')); once(); }
    else if (key === 'level') { s.level = range(r, true); if (s.level.some(v => v !== null && v < 0)) throw back(from, E('options.level.negative', "Level shouldn't be negative")); s.mobs = false; once(); }
    else if (key === 'x_rotation') { s.xrot = range(r, false); once(); } else if (key === 'y_rotation') { s.yrot = range(r, false); once(); }
    else if (key === 'limit') { s.max = r.number('int'); if (s.max < 1) throw back(from, E('options.limit.toosmall', 'Limit must be at least 1')); once(); }
    else if (key === 'sort') { say(SORTS); const v = r.word(); if (!SORTS.includes(v)) throw back(from, E('options.sort.irreversible', "Invalid or unknown sort type '%s'", v)); s.sort = v as Selector['sort']; once(); }
    else {
      const k = key as Test['key'], had = s.tests.some(t => t.key === k), list = k === 'type' ? TYPES().map(t => 'minecraft:' + t) : k === 'gamemode' ? MODES : []; say([...list.map(v => '!' + v), ...had ? [] : list]);
      const not = r.sees('!'); if (not) { r.at++; skip(); } if (!not && had) throw back(from, E('options.inapplicable', "Option '%s' isn't applicable here", key)); const v = k === 'type' ? r.id() : k === 'name' ? r.string() : r.word();
      if (k === 'type' && !TYPES().includes(v)) throw back(from, E('options.type.invalid', "Invalid or unknown entity type '%s'", 'minecraft:' + v)); if (k === 'gamemode' && !MODES.includes(v)) throw back(from, E('options.mode.invalid', "Invalid or unknown game mode '%s'", v));
      s.tests.push({ key: k, not, v }); if (!not) used.add(k); if (k === 'gamemode' || k === 'type' && v === 'player' && !not) s.mobs = false;
    }
    skip(); say([',', ']']); if (!r.can() || r.sees(']')) break; if (!r.sees(',')) throw E('options.unterminated', 'Expected end of options').on(r); r.at++; say(keys());
  }
  if (!r.can()) throw E('options.unterminated', 'Expected end of options').on(r); r.at++; say([]); return s;
}
/** one — только один; players — только игроки (EntityArgument) */
export const who = (one: boolean, players: boolean): Arg => ({
  read(r) { const s = scan(r); const bad = s.max > 1 && one ? players ? new Err('argument.player.toomany', 'Only one player is allowed, but the provided selector allows more than one') : E('toomany', 'Only one entity is allowed, but the provided selector allows more than one') : s.mobs && players && !s.self ? new Err('argument.player.entities', 'Only players may be affected by this command, but the provided selector includes entities') : null; if (bad) { r.at = 0; throw bad.on(r); } return s; },
  hint(rest, src) {
    const r = new Reader(rest), tip: { now?: Tip } = {}; try { scan(r, tip); } catch (e) { if (!(e instanceof Err)) throw e; } const { from, list } = tip.now!, part = rest.slice(from), names = rest[0] !== '@' && src.name && /^\w{1,16}$/.test(src.name) ? [src.name] : [];
    const like = (v: string) => { const p = part.replace('!', ''), w = v.replace('!', ''); return v[0] === '!' ? (part[0] === '!' || !part) && (w.startsWith(p) || w.startsWith('minecraft:' + p)) : part[0] !== '!' && (w.toLowerCase().startsWith(p.toLowerCase()) || w.startsWith('minecraft:' + p)); }; return { from, list: [...list, ...names].filter(like) };
  } });

const turn = (v: number) => { v = ((v % 360) + 360) % 360; return v >= 180 ? v - 360 : v; }, within = ([a, b]: Range, v: number) => (a === null || v >= a) && (b === null || v <= b);
const facing = ([a, b]: Range, v: number) => { const lo = turn(a ?? 0), hi = turn(b ?? 359); v = turn(v); return lo > hi ? v >= lo || v <= hi : v >= lo && v <= hi; };
/** кто подошёл (EntitySelector.findEntities); me — кто пишет, all — все, и он тоже */
export function select(s: Selector, all: Who[], me: Who, random: () => number = Math.random): Who[] {
  if (s.name !== undefined) return all.filter(e => e.type === 'player' && e.name?.toLowerCase() === s.name!.toLowerCase());
  const o = [me.x, me.y, me.z].map((v, i) => s.at[i] ?? v), far = (e: Who) => (e.x - o[0]) ** 2 + (e.y - o[1]) ** 2 + (e.z - o[2]) ** 2, box = s.box.some(v => v !== null) ? s.box.map((v, i) => [o[i] + Math.min(v ?? 0, 0), o[i] + Math.max(v ?? 0, 0) + 1]) : null;
  const ok = (e: Who) => (s.mobs || e.type === 'player') && (!s.dist || within(s.dist.map(v => v === null ? null : v * v) as Range, far(e))) && (!s.level || e.level !== undefined && within(s.level, e.level)) && (!s.xrot || facing(s.xrot, e.pitch)) && (!s.yrot || facing(s.yrot, e.yaw))
    && (!box || e.x + e.wide / 2 > box[0][0] && e.x - e.wide / 2 < box[0][1] && e.y + e.tall > box[1][0] && e.y < box[1][1] && e.z + e.wide / 2 > box[2][0] && e.z - e.wide / 2 < box[2][1])
    && s.tests.every(t => t.key === 'gamemode' ? e.type === 'player' && (e.mode === t.v) !== t.not : ((t.key === 'type' ? e.type : e.name ?? '') === t.v) !== t.not);
  const l = (s.self ? [me] : all).filter(ok); if (s.sort === 'nearest') l.sort((a, b) => far(a) - far(b)); else if (s.sort === 'furthest') l.sort((a, b) => far(b) - far(a)); else if (s.sort === 'random') for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l.slice(0, s.max);
}

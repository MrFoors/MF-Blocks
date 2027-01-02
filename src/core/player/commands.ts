// Какие команды есть и что в них пишут — деревья из пакета server/commands игры (26.3). Без браузера; выполняет их client/commands.ts по имени действия
import { GAME_RULES, LIVE } from '../world/rules.ts';
import { PALETTE } from '../world/blocks.ts';
import { BLOCKS } from '../world/gen/states.ts';
import { EFFECT_COLORS, STACK } from '../world/gen/items.ts';
import { TRADES } from '../world/gen/trades.ts';
import { MOBS } from '../entity/kinds.ts';
import { arg, Err, lit, Reader, type Arg, type Node } from './brigadier.ts';
import type { BlockIn, Coords } from './coords.ts';
import { ALL } from './recipes.ts';
import { who } from './select.ts';
import { climateTable } from '../worldgen/climateTable.ts';
import { KINDS } from '../structure/list.ts';

/** подходит ли подсказка к набранному: с начала или после «_», «.», «/» (matchesSubStr) */
export const fits = (part: string, name: string) => { for (let i = 0; ; i++) { if (name.startsWith(part, i)) return true; const n = name.slice(i).search(/[._/]/); if (n < 0) return false; i += n; } };
const pick = (list: string[]) => (rest: string) => ({ list: list.filter(v => fits(rest.toLowerCase(), v)) });
/** имена игры: подсказываются целиком, а искать можно и без «minecraft:» (suggestResource) */
export const ids = (rest: string, list: Iterable<string>) => ({ list: [...list].filter(v => rest.includes(':') ? fits(rest, 'minecraft:' + v) : fits(rest, 'minecraft') || fits(rest, v)).map(v => 'minecraft:' + v) });

const UNIT: Record<string, number> = { '': 1, t: 1, s: 20, d: 24000 };
/** «100», «100t», «5s», «1d» (TimeArgument) */
export const time = (min = 0): Arg => ({
  read(r) { const v = r.number('float'), f = UNIT[r.word()]; if (!f) throw new Err('argument.time.invalid_unit', 'Invalid unit').on(r); const n = Math.round(v * f); if (n < min) throw new Err('argument.time.tick_count_too_low', 'The tick count must not be less than %s: found %s', min, n).on(r); return n; },
  hint(rest) { const r = new Reader(rest); try { r.number('float'); } catch { return { list: [] }; } return { from: r.at, list: ['d', 's', 't'].filter(u => u.startsWith(r.rest)) }; } });
const bool: Arg = { read: r => r.bool(), hint: rest => ({ list: ['true', 'false'].filter(v => v.startsWith(rest.toLowerCase())) }) };
const int = (min = -2147483648, max = 2147483647): Arg => ({ read(r) { const at = r.at, n = r.number('int'); if (n < min || n > max) { r.at = at; throw (n < min ? new Err('argument.integer.low', 'Integer must not be less than %s, found %s', min, n) : new Err('argument.integer.big', 'Integer must not be more than %s, found %s', max, n)).on(r); } return n; } });
const id: Arg = { read: r => r.id() };

export { point, type Coords } from './coords.ts';
const coords = (whole: boolean): Arg => { const a: Arg = {
  read(r): Coords {
    const start = r.at, local = r.sees('^'), v: Coords['v'] = [];
    for (let i = 0; i < 3; i++) {
      if (i) { if (!r.can() || !r.sees(' ')) { r.at = start; throw new Err('argument.pos3d.incomplete', 'Incomplete (expected 3 coordinates)').on(r); } r.at++; }
      if (!r.can()) throw new Err('argument.pos.missing.' + (whole ? 'int' : 'double'), whole ? 'Expected a block position' : 'Expected a coordinate').on(r); if ((r.sees('^')) !== local) { if (local) r.at = start; throw new Err('argument.pos.mixed', 'Cannot mix world & local coordinates (everything must either use ^ or not)').on(r); }
      const rel = /[~^]/.test(r.peek); if (rel) r.at++; const from = r.at, n = r.can() && !r.sees(' ') ? r.number(whole && !rel ? 'int' : 'double') : 0; v.push({ rel, n: rel || whole || i === 1 || r.text.slice(from, r.at).includes('.') ? n : n + .5 }); // целое x и z — середина блока
    }
    return { local, v };
  },
  hint(rest, src) {
    const p = rest[0] === '^' ? ['^', '^', '^'] : (whole ? src.block?.()?.map(String) : src.look?.()?.map(n => n.toFixed(2))) ?? ['~', '~', '~'], f = rest.split(' '); while (f.length && !f.at(-1)) f.pop();
    const ok = (s: string) => { const r = new Reader(s); try { a.read(r); return !r.can(); } catch { return false; } }, line = [...f, ...p.slice(f.length)].slice(0, 3); if (f.length > 2 || !ok(line.join(' '))) return { list: [] };
    const list: string[] = []; for (let n = Math.max(f.length + 1, 1); n <= 3; n++) list.push(line.slice(0, n).join(' ')); return { list: list.filter(s => s.startsWith(rest)) };
  } }; return a; };
export const vec3 = coords(false);
/** клетка: целые числа (BlockPosArgument) */ export const cell = coords(true);
/** поворот и наклон: число или «~» (RotationArgument) */
const rotation: Arg = { read(r): Coords['v'] {
  const start = r.at, v: Coords['v'] = []; for (let i = 0; i < 2; i++) { if (i) { if (!r.sees(' ')) { r.at = start; throw new Err('argument.rotation.incomplete', 'Incomplete (expected 2 coordinates)').on(r); } r.at++; } if (!r.can()) throw new Err('argument.pos.missing.double', 'Expected a coordinate').on(r);
    if (r.sees('^')) { r.at = start; throw new Err('argument.pos.mixed', 'Cannot mix world & local coordinates (everything must either use ^ or not)').on(r); } const rel = r.sees('~'); if (rel) r.at++; v.push({ rel, n: r.can() && !r.sees(' ') ? r.number('double') : 0 }); } return v; } };

/** имя из списка игры (ResourceArgument, ItemArgument) */
const one = (list: () => Iterable<string>, miss: (v: string) => Err): Arg => { let set: Set<string>; const all = () => set ??= new Set(list()); return { read(r) { const from = r.at, v = r.id(); if (!all().has(v)) { r.at = from; throw miss('minecraft:' + v).on(r); } return v; }, hint: rest => ids(rest, all()) }; };
const kind = (type: string, list: () => Iterable<string>) => one(list, v => new Err('argument.resource.not_found', "Can't find element '%s' of type '%s'", v, 'minecraft:' + type));
/** ponytail: свойства предметов в «[…]» не разбираем */ const item = one(() => PALETTE.length ? PALETTE : Object.keys(STACK).filter(i => i !== 'air') /* таблица предметов есть только в браузере */, v => new Err('argument.item.id.invalid', "Unknown item '%s'", v));
/** кого можно призвать: мобы и те немногие не мобы, что умеем ставить (server/order.ts) */
export const SUMMON = () => [...Object.keys(MOBS), 'tnt', 'lightning_bolt', 'experience_orb', 'minecart', 'chest_minecart', 'furnace_minecart', 'hopper_minecart', 'tnt_minecart'];
/** семьи построек (теги worldgen/structure): «#village» — любая деревня */ const FAMILY = ['village', 'mineshaft', 'ocean_ruin', 'ruined_portal', 'shipwreck'];
/** какие постройки — по имени или по «#…» */ export const family = (v: string) => v[0] === '#' ? Object.keys(KINDS).filter(k => k.startsWith(v.slice(1))) : [v];
const structure: Arg = { read(r) { const tag = r.sees('#'), from = r.at; if (tag) r.at++; const v = r.id(); if (!(tag ? FAMILY : Object.keys(KINDS)).includes(v)) { r.at = from; throw new Err('commands.locate.structure.invalid', 'There is no structure with type "%s"', (tag ? '#' : '') + 'minecraft:' + v).on(r); } return (tag ? '#' : '') + v; },
  hint: rest => rest[0] === '#' ? { list: ids(rest.slice(1), FAMILY).list.map(v => '#' + v) } : { list: [...ids(rest, Object.keys(KINDS)).list, ...rest ? [] : FAMILY.map(v => '#minecraft:' + v)] } };
export const EFFECTS = Object.keys(EFFECT_COLORS);

/** разобрать блок и его свойства (BlockStateParser). ponytail: данные блока «{…}» и метки «#…» не разбираем */
function readBlock(r: Reader, tip: { now?: { from: number, list: string[] } } = {}): BlockIn {
  const start = r.at, B = (k: string, d: string, ...v: unknown[]) => new Err('argument.block.' + k, d, ...v), back = (at: number, e: Err) => { r.at = at; return e.on(r); }, say = (list: string[]) => { tip.now = { from: r.at, list }; };
  const name = r.id(), full = 'minecraft:' + name, table = BLOCKS[name]; if (!table) throw back(start, B('id.invalid', "Unknown block type '%s'", full)); const props: BlockIn['props'] = {}, all = table[0], skip = () => { while (r.sees(' ')) r.at++; };
  say(all.length ? ['['] : []); if (!r.sees('[')) return { name, props }; r.at++; const keys = () => all.map(p => p[0]).filter(k => !(k in props)).map(k => k + '='); skip(); say([']', ...keys()]);
  while (r.can() && !r.sees(']')) {
    skip(); const at = r.at, k = r.string(), p = all.find(q => q[0] === k); if (!p) throw back(at, B('property.unknown', "Block %s does not have property '%s'", full, k)); if (k in props) throw back(at, B('property.duplicate', "Property '%s' can only be set once for block %s", k, full));
    skip(); if (!r.sees('=')) { say(['=']); throw B('property.novalue', "Expected value for property '%s' on block %s", k, full).on(r); } r.at++; skip(); say(p.slice(1)); const from = r.at, v = r.string(); if (!p.includes(v, 1)) throw back(from, B('property.invalid', "Block %s does not accept '%s' for %s property", full, v, k)); props[k] = v;
    skip(); say([',', ']']); if (!r.can() || r.sees(']')) break; if (!r.sees(',')) throw B('property.unclosed', 'Expected closing ] for block state properties').on(r); r.at++; say(keys());
  }
  if (!r.can()) throw B('property.unclosed', 'Expected closing ] for block state properties').on(r); r.at++; say([]); return { name, props };
}
const block: Arg = { read: r => readBlock(r), hint(rest) {
  const r = new Reader(rest), tip: { now?: { from: number, list: string[] } } = {}; try { readBlock(r, tip); } catch (e) { if (!(e instanceof Err)) throw e; } if (!tip.now) return ids(rest, Object.keys(BLOCKS));
  const { from, list } = tip.now, more = from === rest.length && !rest.includes('[') ? ids(rest, Object.keys(BLOCKS)).list.map(v => rest.includes(':') ? v : v.slice(10)).filter(v => v.startsWith(rest) && v !== rest).map(v => v.slice(from)) : []; return { from, list: [...list.filter(v => v.startsWith(rest.slice(from).toLowerCase())), ...more] };
} };
const text: Arg = { read(r) { const s = r.rest; r.at = r.text.length; return s; } };
/** дальше этого не пускаем: номер куска — 16 бит (world.ts, ck), в игре — 30 000 000 */
export const EDGE = 2000000;

const MODES = ['survival', 'creative', 'adventure', 'spectator'], MARKS = ['day', 'noon', 'night', 'midnight'];
const mode: Arg = { read(r) { const from = r.at, s = r.word(); if (!MODES.includes(s)) { r.at = from; throw new Err('argument.gamemode.invalid', 'Unknown game mode: %s', s).on(r); } return s; }, hint: pick(MODES.filter(m => m !== 'adventure')) }; // приключение и наблюдатель — потом
/** дерево: solo — одиночный мир (в редакторе — только перенос), cheats — «Разрешить команды» */
export function tree(solo: boolean, cheats: boolean): Node {
  const ent = who(false, false), folk = who(false, true), one1 = who(true, true), num = (name: string, min?: number, max?: number, run?: string, ...kids: Node[]) => arg(name, int(min, max), run, ...kids);
  const go = [arg('location', vec3, 'tp'), ...solo ? [arg('destination', who(true, false), 'tpTo'), arg('targets', ent, undefined, arg('location', vec3, 'tp', arg('rotation', rotation, 'tp')), arg('destination', who(true, false), 'tpTo'))] : []], all: Node[] = cheats ? [lit('teleport', undefined, ...go), { ...lit('tp', undefined, ...go), same: 'teleport' }] : [];
  if (solo) all.push(lit('seed', 'seed'), lit('help', 'help', arg('command', text, 'help')));
  if (solo && cheats) {
    const xpWhat = (run: string) => ['points', 'levels'].map(w => lit(w, run)), xp = () => [lit('add', undefined, arg('target', folk, undefined, num('amount', undefined, undefined, 'xpAdd', ...xpWhat('xpAdd')))), lit('set', undefined, arg('target', folk, undefined, num('amount', 0, undefined, 'xpSet', ...xpWhat('xpSet')))), lit('query', undefined, arg('target', one1, undefined, ...xpWhat('xpQuery')))];
    const amp = () => num('amplifier', 0, 255, 'fxGive', arg('hideParticles', bool, 'fxGive')), effect = () => arg('effect', kind('mob_effect', () => EFFECTS), 'fxClear'), modes = (l: string[]) => l.map(w => lit(w, 'fill')), way = ['outline', 'hollow', 'destroy', 'strict'];
    all.push(
      lit('clear', 'clear', arg('targets', folk, 'clear', arg('item', item, 'clear', num('maxCount', 0, undefined, 'clear')))),
      lit('difficulty', 'difficulty', ...['peaceful', 'easy', 'normal', 'hard'].map(d => lit(d, 'difficulty'))),
      lit('effect', undefined, lit('clear', 'fxClear', arg('targets', ent, 'fxClear', effect())), lit('give', undefined, arg('targets', ent, undefined, arg('effect', kind('mob_effect', () => EFFECTS), 'fxGive', num('seconds', 1, 1000000, 'fxGive', amp()), lit('infinite', 'fxGive', amp()))))),
      lit('enchant', undefined, arg('targets', ent, undefined, arg('enchantment', kind('enchantment', () => Object.keys(TRADES.enchants)), 'enchant', num('level', 0, undefined, 'enchant')))),
      lit('experience', undefined, ...xp()), { ...lit('xp', undefined, ...xp()), same: 'experience' },
      lit('fill', undefined, arg('from', cell, undefined, arg('to', cell, undefined, arg('block', block, 'fill', ...modes(way), lit('keep', 'fill'), lit('replace', 'fill', arg('filter', block, 'fill', ...modes(way))))))),
      lit('gamemode', undefined, arg('gamemode', mode, 'gamemode')),
      lit('gamerule', undefined, ...GAME_RULES.map(([n, , d, min, max]): Node => ({ ...lit(n, 'gamerule', arg('value', typeof d === 'boolean' ? bool : int(min ?? 0, max), 'gamerule')), quiet: !LIVE.has(n) }))),
      lit('give', undefined, arg('targets', folk, undefined, arg('item', item, 'give', num('count', 1, undefined, 'give')))),
      lit('kill', 'kill', arg('targets', ent, 'kill')),
      lit('locate', undefined, lit('structure', undefined, arg('structure', structure, 'locate')), lit('biome', undefined, arg('biome', kind('worldgen/biome', () => climateTable().biomes), 'locate'))),
      lit('recipe', undefined, ...['give', 'take'].map(w => lit(w, undefined, arg('targets', folk, undefined, lit('*', 'recipe'), arg('recipe', one(() => ALL.keys(), v => new Err('recipe.notFound', 'Unknown recipe: %s', v)), 'recipe'))))),
      lit('setblock', undefined, arg('pos', cell, undefined, arg('block', block, 'setblock', ...['destroy', 'keep', 'replace', 'strict'].map(w => lit(w, 'setblock'))))),
      lit('setworldspawn', 'worldspawn', arg('pos', cell, 'worldspawn', arg('rotation', rotation, 'worldspawn'))),
      lit('spawnpoint', 'spawnpoint', arg('targets', folk, 'spawnpoint', arg('pos', cell, 'spawnpoint', arg('rotation', rotation, 'spawnpoint')))),
      lit('spectate', 'spectate', arg('target', who(true, false), 'spectate', arg('player', who(true, true), 'spectate'))),
      lit('summon', undefined, arg('entity', kind('entity_type', SUMMON), 'summon', arg('pos', vec3, 'summon'))),
      lit('time', undefined, lit('set', undefined, arg('time', time(), 'timeSet'), arg('timemarker', { ...id, hint: rest => ids(rest, MARKS) }, 'timeMark')), lit('add', undefined, arg('time', time(-2147483648), 'timeAdd')), lit('query', undefined, lit('time', 'timeQuery'))),
      lit('weather', undefined, ...['clear', 'rain', 'thunder'].map(w => lit(w, 'weather'))));
  }
  return { name: '', kids: all.sort((a, b) => a.name < b.name ? -1 : 1) };
}

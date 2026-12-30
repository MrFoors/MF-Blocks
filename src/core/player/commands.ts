// Какие команды есть и что в них пишут — деревья из пакета server/commands игры (26.3). Без браузера; выполняет их client/commands.ts по имени действия
import { GAME_RULES, LIVE } from '../world/rules.ts';
import { arg, Err, lit, Reader, type Arg, type Node } from './brigadier.ts';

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
const id: Arg = { read(r) { const from = r.at; while (r.can() && /[a-z0-9_:/.-]/.test(r.peek)) r.at++; const s = r.text.slice(from, r.at); if (!/^([a-z0-9_.-]*:)?[a-z0-9_/.-]+$/.test(s)) { r.at = from; throw new Err('argument.id.invalid', 'Invalid ID').on(r); } return s.replace(/^minecraft:/, ''); } };

/** координаты: число, «~» — от себя, «^» — по взгляду (Vec3Argument, LocalCoordinates) */
export type Coords = { local: boolean, v: { rel: boolean, n: number }[] };
export const vec3: Arg = {
  read(r): Coords {
    const start = r.at, local = r.peek === '^', v: Coords['v'] = [];
    for (let i = 0; i < 3; i++) {
      if (i) { if (!r.can() || r.peek !== ' ') { r.at = start; throw new Err('argument.pos3d.incomplete', 'Incomplete (expected 3 coordinates)').on(r); } r.at++; }
      if (!r.can()) throw new Err('argument.pos.missing.double', 'Expected a coordinate').on(r); if (r.peek === '^' !== local) { if (local) r.at = start; throw new Err('argument.pos.mixed', 'Cannot mix world & local coordinates (everything must either use ^ or not)').on(r); }
      const rel = /[~^]/.test(r.peek); if (rel) r.at++; const from = r.at, n = r.can() && r.peek !== ' ' ? r.number('double') : 0; v.push({ rel, n: rel || i === 1 || r.text.slice(from, r.at).includes('.') ? n : n + .5 }); // целое x и z — середина блока
    }
    return { local, v };
  },
  hint(rest, src) {
    const p = rest[0] === '^' ? ['^', '^', '^'] : src.look?.()?.map(n => n.toFixed(2)) ?? ['~', '~', '~'], f = rest.split(' '); while (f.length && !f.at(-1)) f.pop();
    const ok = (s: string) => { const r = new Reader(s); try { vec3.read(r); return !r.can(); } catch { return false; } }, whole = [...f, ...p.slice(f.length)].slice(0, 3); if (f.length > 2 || !ok(whole.join(' '))) return { list: [] };
    const list: string[] = []; for (let n = Math.max(f.length + 1, 1); n <= 3; n++) list.push(whole.slice(0, n).join(' ')); return { list: list.filter(s => s.startsWith(rest)) };
  } };
/** где это: at — ноги, look — поворот и наклон в градусах, как в игре (WorldCoordinates, LocalCoordinates) */
export function point(c: Coords, at: number[], [yaw, pitch]: number[]): [number, number, number] {
  if (!c.local) return c.v.map((q, i) => q.rel ? at[i] + q.n : q.n) as [number, number, number];
  const R = Math.PI / 180, a = (yaw + 90) * R, b = -pitch * R, u = (-pitch + 90) * R, f = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)], up = [Math.cos(a) * Math.cos(u), Math.sin(u), Math.sin(a) * Math.cos(u)], left = [-(f[1] * up[2] - f[2] * up[1]), -(f[2] * up[0] - f[0] * up[2]), -(f[0] * up[1] - f[1] * up[0])], [l, h, w] = c.v.map(q => q.n);
  return [0, 1, 2].map(i => at[i] + f[i] * w + up[i] * h + left[i] * l) as [number, number, number];
}
/** дальше этого не пускаем: номер куска — 16 бит (world.ts, ck), в игре — 30 000 000 */
export const EDGE = 2000000;

const MODES = ['survival', 'creative', 'adventure', 'spectator'], MARKS = ['day', 'noon', 'night', 'midnight'];
const mode: Arg = { read(r) { const from = r.at, s = r.word(); if (!MODES.includes(s)) { r.at = from; throw new Err('argument.gamemode.invalid', 'Unknown game mode: %s', s).on(r); } return s; }, hint: pick(MODES.slice(0, 2)) }; // приключение и наблюдатель — потом
/** дерево: solo — одиночный мир (в редакторе — только перенос), cheats — «Разрешить команды» */
export function tree(solo: boolean, cheats: boolean): Node {
  const go = [arg('location', vec3, 'tp')], all: Node[] = cheats ? [lit('teleport', undefined, ...go), lit('tp', undefined, ...go)] : [];
  if (solo) all.push(lit('seed', 'seed')); if (solo && cheats) all.push(
    lit('difficulty', 'difficulty', ...['peaceful', 'easy', 'normal', 'hard'].map(d => lit(d, 'difficulty'))),
    lit('gamemode', undefined, arg('gamemode', mode, 'gamemode')),
    lit('gamerule', undefined, ...GAME_RULES.map(([n, , d, min, max]): Node => ({ ...lit(n, 'gamerule', arg('value', typeof d === 'boolean' ? bool : int(min ?? 0, max), 'gamerule')), quiet: !LIVE.has(n) }))),
    lit('time', undefined, lit('set', undefined, arg('time', time(), 'timeSet'), arg('timemarker', { ...id, hint: rest => ids(rest, MARKS) }, 'timeMark')), lit('add', undefined, arg('time', time(-2147483648), 'timeAdd')), lit('query', undefined, lit('time', 'timeQuery'))),
    lit('weather', undefined, ...['clear', 'rain', 'thunder'].map(w => lit(w, 'weather'))));
  return { name: '', kids: all.sort((a, b) => a.name < b.name ? -1 : 1) };
}

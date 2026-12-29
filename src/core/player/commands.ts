// Команды чата: что за чем пишут и подсказки (CommandSuggestions, Brigadier). Без браузера; выполняет их client/commands.ts
import { GAME_RULES, LIVE } from '../world/rules.ts';

/** слово → что дальше; null — своё (число, координаты) или ничего */
type Next = { [word: string]: Next } | null;
const words = (...l: string[]): Next => Object.fromEntries(l.map(w => [w, null]));
/** команды, которым нужно разрешение («Разрешить команды») */
export const CHEATS: Record<string, Next> = {
  difficulty: words('peaceful', 'easy', 'normal', 'hard'), gamemode: words('survival', 'creative'),
  gamerule: Object.fromEntries(GAME_RULES.filter(r => LIVE.has(r[0])).map(r => [r[0], typeof r[2] === 'boolean' ? words('true', 'false') : null])),
  time: { set: words('day', 'noon', 'night', 'midnight'), add: null, query: null }, tp: null, weather: words('clear', 'rain', 'thunder'),
};
/** подсказки: строки целиком, какими они станут. free — можно ли команды с разрешением */
export function suggest(text: string, free: boolean): string[] {
  if (text[0] !== '/') return []; const parts = text.slice(1).split(/\s+/), last = parts.pop()!, done = text.slice(0, text.length - last.length); let at: Next = { seed: null, ...(free ? CHEATS : {}) };
  for (const p of parts) { if (!at || !(p in at)) return []; at = at[p]; } if (!at) return [];
  return Object.keys(at).filter(w => (w.startsWith(last) || last.length > 1 && parts.length && w.includes(last)) && w !== last).map(w => done + w + ((at as Record<string, Next>)[w] || w === 'tp' || w === 'add' || parts[0] === 'gamerule' && parts.length === 1 ? ' ' : ''));
}
/** TimeArgument: «100», «100t», «5s», «1d» → тиков; не время — null */
export function ticks(text: string): number | null { const m = /^(\d+(?:\.\d+)?)([tsd]?)$/.exec(text); return m ? Math.round(+m[1] * ({ s: 20, d: 24000 }[m[2]] ?? 1)) : null; }

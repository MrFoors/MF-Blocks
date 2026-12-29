// Команды одиночного мира: /gamemode, /difficulty, /time, /weather, /gamerule (GameModeCommand, DifficultyCommand, TimeCommand, WeatherCommand, GameRuleCommand, 26.3).
// Меняют то, что хранится у мира (state.ts, SoloWorld), а не общие настройки. Слова команд и подсказки — core/player/commands.ts
import { sendClock, sendSky, sendTime, turning } from '../editor/edit.ts';
import { gfx, rule, saveGfx, setRule } from '../render/gfx.ts';
import { GAME_RULES, LIVE, parseRule } from '../core/world/rules.ts';
import { ticks } from '../core/player/commands.ts';
import { dayTime } from './day.ts';
import { skyNow } from './weather.ts';
import { soloPatch } from './state.ts';
import { t } from './text.ts';
import { me } from './item/item.ts';
import { setMode } from './walk.ts';

type Say = (text: string, bad?: boolean) => void; type Word = (k: string, d: string, ...v: unknown[]) => string;
const LEVELS = ['peaceful', 'easy', 'normal', 'hard'], CLOCK = 'minecraft:overworld', MARK = { day: 'morning', noon: 'noon', night: 'night', midnight: 'midnight' } as const;
/** выполнить; false — такой команды здесь нет */
export function command(cmd: string, w: string[], tell: Say, N: Word): boolean {
  const wrong = () => tell(N('command.unknown.argument', 'Incorrect argument for command'), true), few = () => tell(N('command.unknown.command', 'Unknown or incomplete command').split('. ')[0], true);
  switch (cmd) {
    case 'gamemode': {
      if (!w[0]) return few(), true; if (/^(adventure|spectator)$/.test(w[0])) return tell(t('cmdLater'), true), true; if (!/^(survival|creative)$/.test(w[0])) return tell(N('argument.gamemode.invalid', 'Unknown game mode: %s', w[0]), true), true;
      if (w[0] !== (me.w!.life ? 'survival' : 'creative')) { setMode(w[0] as 'survival' | 'creative', false); tell(N('commands.gamemode.success.self', 'Set own game mode to %s', N('gameMode.' + w[0], w[0]))); } return true; }
    case 'difficulty': {
      const name = (d: number) => N('options.difficulty.' + LEVELS[d], LEVELS[d]); if (!w[0]) return tell(N('commands.difficulty.query', 'The difficulty is %s', name(gfx.diff))), true;
      const d = LEVELS.indexOf(w[0]); if (d < 0) return wrong(), true; if (d === gfx.diff) return tell(N('commands.difficulty.failure', 'The difficulty did not change; it is already set to %s', name(d)), true), true;
      gfx.diff = d; saveGfx(); if (me.w?.life) me.w.life.diff = d as 0 | 1 | 2 | 3; tell(N('commands.difficulty.success', 'The difficulty has been set to %s', name(d))); return true; }
    case 'time': {
      const now = Math.floor(dayTime()), set = (n: number) => { sendClock(n); tell(N('commands.time.set.absolute', 'Set %s to %s tick(s)', CLOCK, n)); };
      if (w[0] === 'query') return tell(N('commands.time.query.absolute', '%s is at %s tick(s)', CLOCK, now)), true; if (!/^(set|add)$/.test(w[0] ?? '') || !w[1]) return few(), true;
      if (w[0] === 'set' && w[1] in MARK) { sendTime(MARK[w[1] as keyof typeof MARK]); tell(N('commands.time.set.time_marker', '%s is now at time marker %s', CLOCK, 'minecraft:' + w[1])); return true; }
      const n = ticks(w[1]); if (n === null) return wrong(), true; set(w[0] === 'set' ? n : now + n); return true; }
    case 'weather': {
      const to = ({ clear: ['clear', false, 'clear'], rain: ['rain', true, 'rain'], thunder: ['storm', 'storm', 'thunder'] } as const)[w[0] as 'clear']; if (!w[0]) return few(), true; if (!to) return wrong(), true;
      if (turning()) sendSky(to[1]); else soloPatch({ sky: to[0] }); tell(N('commands.weather.set.' + to[2], 'Set the weather to ' + to[2])); return true; }
    case 'gamerule': {
      const id = (w[0] ?? '').replace(/^minecraft:/, ''); if (!id) return few(), true; if (!GAME_RULES.some(r => r[0] === id)) return wrong(), true; if (!LIVE.has(id)) return tell(t('cmdLater'), true), true;
      if (w[1] === undefined) return tell(N('commands.gamerule.query', 'Gamerule %s is currently set to: %s', id, rule(id))), true; const v = parseRule(id, w[1]); if (v === null) return wrong(), true;
      if (v === rule(id)) return tell(N('commands.gamerule.not_set', 'Gamerule %s is already set to: %s', id, v), true), true;
      if (id === 'advance_weather' && !v) { const s = skyNow(); soloPatch({ sky: s === 'storm' ? 'storm' : s ? 'rain' : 'clear' }); } // погода замирает такой, какая есть
      setRule(id, v); tell(N('commands.gamerule.set', 'Gamerule %s is now set to: %s', id, v)); return true; }
  }
  return false;
}

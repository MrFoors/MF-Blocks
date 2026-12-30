// Действия команд (пакет server/commands, 26.3): имя действия — у узла дерева (core/player/commands.ts), слова и ответы — игры.
// Меняют то, что хранится у мира (state.ts, SoloWorld), а не общие настройки. Не вышло — Err: чат напишет его красным
import { coreHooks, sendClock, sendSky, sendTime, turning, world } from '../editor/edit.ts';
import { gfx, rule, saveGfx, setRule } from '../render/gfx.ts';
import { LIVE, type Rule } from '../core/world/rules.ts';
import { ck } from '../core/world/world.ts';
import { EDGE, point, type Coords } from '../core/player/commands.ts';
import { Err } from '../core/player/brigadier.ts';
import { dayTime } from './day.ts';
import { skyNow } from './weather.ts';
import { SOLO, soloPatch } from './state.ts';
import { t } from './text.ts';
import { me } from './item/item.ts';
import { setMode } from './walk.ts';

type Say = (text: string, bad?: boolean) => void; type Word = (k: string, d: string, ...v: unknown[]) => string;
const LEVELS = ['peaceful', 'easy', 'normal', 'hard'], CLOCK = 'minecraft:overworld', MARK = { day: 'morning', noon: 'noon', night: 'night', midnight: 'midnight' } as const;
/** args — аргументы по именам, path — слова команды по порядку */
export function command(run: string, args: Record<string, any>, path: string[], tell: Say, N: Word) {
  const later = () => tell(t('cmdLater'), true), clock = (n: number) => { sendClock(n); tell(N('commands.time.set.absolute', 'Set %s to %s tick(s)', CLOCK, n)); }, now = Math.floor(dayTime());
  switch (run) {
    case 'seed': return tell(N('commands.seed.success', 'Seed: %s', '[' + SOLO!.seed + ']'));
    case 'tp': return teleport(args.location, tell, N);
    case 'gamemode': { const m = args.gamemode as string; if (/^(adventure|spectator)$/.test(m)) return later();
      if (m !== (me.w!.life ? 'survival' : 'creative')) { setMode(m as 'survival' | 'creative', false); tell(N('commands.gamemode.success.self', 'Set own game mode to %s', N('gameMode.' + m, m))); } return; }
    case 'difficulty': { const name = (d: number) => N('options.difficulty.' + LEVELS[d], LEVELS[d]), d = LEVELS.indexOf(path[1]); if (d < 0) return tell(N('commands.difficulty.query', 'The difficulty is %s', name(gfx.diff)));
      if (d === gfx.diff) throw new Err('commands.difficulty.failure', 'The difficulty did not change; it is already set to %s', name(d)); gfx.diff = d; saveGfx(); if (me.w?.life) me.w.life.diff = d as 0 | 1 | 2 | 3; return tell(N('commands.difficulty.success', 'The difficulty has been set to %s', name(d))); }
    case 'timeQuery': return tell(N('commands.time.query.absolute', '%s is at %s tick(s)', CLOCK, now));
    case 'timeSet': return clock(args.time); case 'timeAdd': return clock(Math.max(0, now + args.time));
    case 'timeMark': { const m = args.timemarker as keyof typeof MARK; if (!MARK[m]) throw new Err('commands.time.set.time_marker.not_found', '%s has no time marker %s', CLOCK, 'minecraft:' + m); sendTime(MARK[m]); return tell(N('commands.time.set.time_marker', '%s is now at time marker %s', CLOCK, 'minecraft:' + m)); }
    case 'weather': { const w = path[1], [sky, turn] = ({ clear: ['clear', false], rain: ['rain', true], thunder: ['storm', 'storm'] } as const)[w as 'clear']; if (turning()) sendSky(turn); else soloPatch({ sky }); return tell(N('commands.weather.set.' + w, 'Set the weather to ' + w)); }
    case 'gamerule': { const id = path[1], v = args.value as Rule | undefined; if (!LIVE.has(id)) return later(); if (v === undefined) return tell(N('commands.gamerule.query', 'Gamerule %s is currently set to: %s', id, rule(id)));
      if (v === rule(id)) throw new Err('commands.gamerule.not_set', 'Gamerule %s is already set to: %s', id, v);
      if (id === 'advance_weather' && !v) { const s = skyNow(); soloPatch({ sky: s === 'storm' ? 'storm' : s ? 'rain' : 'clear' }); } // погода замирает такой, какая есть
      setRule(id, v); return tell(N('commands.gamerule.set', 'Gamerule %s is now set to: %s', id, v)); }
  }
}
function teleport(to: Coords, tell: Say, N: Word) {
  const w = me.w!, p = point(to, [w.x + .5, w.y + .5, w.z + .5], [w.yaw, w.pitch]); if (Math.abs(p[0]) > EDGE || Math.abs(p[2]) > EDGE || Math.abs(p[1]) >= 2e7) throw new Err('commands.teleport.invalidPosition', 'Invalid position for teleport');
  const go = () => { if (me.w !== w) return; coreHooks.teleport!(p); w.vy = 0; if (world.endless && !world.chunks.has(ck(Math.floor(p[0]) >> 6, Math.floor(p[2]) >> 6))) tell(t('tpWait')); };
  if (me.riding()) { me.alight(); setTimeout(go, 300); } else go(); // слез — ядро ставит рядом с тем, на чём ехал: ждём, иначе вернёт назад
  tell(N('commands.teleport.success.location.single', 'Teleported %s to %s, %s, %s', t('chatMe'), ...p.map(v => v.toFixed(6))));
}

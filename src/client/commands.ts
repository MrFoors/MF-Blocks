// Действия команд (пакет server/commands, 26.3): имя действия — у узла дерева (core/player/commands.ts), слова и ответы — игры.
// Меняют то, что хранится у мира (state.ts, SoloWorld), а не общие настройки. Не вышло — Err: чат напишет его красным
import { coreHooks, sendClock, sendOrder, sendSky, sendTime, turning, world } from '../editor/edit.ts';
import { gfx, rule, saveGfx, setRule } from '../render/gfx.ts';
import { LIVE, type Rule } from '../core/world/rules.ts';
import { ck } from '../core/world/world.ts';
import { EDGE, family, point, tree, type Coords } from '../core/player/commands.ts';
import { Err, parse, smart } from '../core/player/brigadier.ts';
import { select, type Selector, type Who } from '../core/player/select.ts';
import { STACK, ANVIL } from '../core/world/gen/items.ts';
import { TRADES } from '../core/world/gen/trades.ts';
import { bare, type It } from '../core/player/inventory.ts';
import type { Done, Named } from '../server/order.ts';
import { nameOf as wordOf } from '../core/assets/mc.ts';
import { give, pinv, toBar } from './inv.ts';
import { teach } from './recipes.ts';
import { ALL } from '../core/player/recipes.ts';
import { sound } from './sound.ts';
import { setHome } from './bed.ts';
import { seek } from './tiles.ts';
import { dayTime } from './day.ts';
import { skyNow } from './weather.ts';
import { SOLO, soloPatch, store } from './state.ts';
import { t } from './text.ts';
import { me } from './item/item.ts';
import { st } from './state.ts';
import { watch } from './spectate.ts';
import { modeNow, setMode, type Mode } from './walk.ts';

type Say = (text: string | [string, string?][], bad?: boolean) => void; type Word = (k: string, d: string, ...v: unknown[]) => string;
const LEVELS = ['peaceful', 'easy', 'normal', 'hard'], CLOCK = 'minecraft:overworld', MARK = { day: 'morning', noon: 'noon', night: 'night', midnight: 'midnight' } as const;
const ME = () => t('chatMe');
/** игрок глазами селектора */
const self = (): Who => { const w = me.w!; return { id: -1, type: 'player', name: ME(), x: w.x + .5, y: w.y + .5, z: w.z + .5, wide: .6, tall: w.height(), yaw: w.yaw, pitch: w.pitch, level: w.life?.lvl ?? 0, mode: modeNow() }; };
/** команде нужны только игроки, а он у нас один: подошёл или нет */
function folk(s: Selector) { const w = self(); if (!select(s, [w], w).length) throw new Err('argument.entity.notfound.player', 'No player was found'); }
/** args — аргументы по именам, path — слова команды по порядку */
export function command(run: string, args: Record<string, any>, path: string[], tell: Say, N: Word) {
  const later = () => tell(t('cmdLater'), true), clock = (n: number) => { sendClock(n); tell(N('commands.time.set.absolute', 'Set %s to %s tick(s)', CLOCK, n)); }, now = Math.floor(dayTime());
  switch (run) {
    case 'seed': return tell(N('commands.seed.success', 'Seed: %s', '[' + SOLO!.seed + ']'));
    case 'tp': if (!args.targets) return teleport(args.location, tell, N); case 'tpTo': case 'kill': case 'summon': case 'setblock': case 'fill': case 'fxGive': case 'fxClear': // eslint-disable-line no-fallthrough
      return sendOrder({ run, args, path, me: self(), limit: +rule('max_block_modifications') });
    case 'spectate': { if (!me.w!.ghost) throw new Err('commands.spectate.not_spectator', '%s is not in spectator mode', ME()); if (args.player) folk(args.player); if (args.target) return sendOrder({ run, args, path, me: self(), limit: 0 }); watch(null); return tell(N('commands.spectate.success.stopped', 'No longer spectating an entity')); }
    case 'help': { const all = tree(!!SOLO, SOLO?.cmds !== false); if (args.command === undefined) { for (const k of all.kids) tell('/' + smart(k)); return; }
      const p = parse(all, args.command, 0), last = p.steps.at(-1); if (!last) throw new Err('commands.help.failed', 'Unknown command or insufficient permissions'); for (const k of last.node.same ? [last.node] : last.node.kids) tell(`/${args.command}${last.node.same ? '' : ' ' + smart(k, !!last.node.run)}${last.node.same ? ' -> ' + last.node.same : ''}`); return; }
    case 'give': { folk(args.targets); const it: It = { id: 'minecraft:' + args.item, count: 1 }, n = args.count ?? 1, m = STACK[args.item] ?? 64, name = `[${wordOf(args.item)}]`; if (n > m * 100) throw new Err('commands.give.failed.toomanyitems', "Can't give more than %s of %s", m * 100, name);
      for (let left = n; left > 0; left -= m) give({ ...it, count: Math.min(m, left) }); sound('entity.item.pickup', .2, ((Math.random() - Math.random()) * .7 + 1) * 2); return tell(N('commands.give.success.single', 'Gave %s %s to %s', n, name, ME())); }
    case 'clear': { if (args.targets) folk(args.targets); const cap = args.maxCount as number | undefined; let n = 0; pinv.items.forEach((it, i) => { if (!it || args.item && bare(it.id) !== args.item) return; const k = cap ? Math.min(it.count, cap - n) : it.count; n += k; if (cap !== 0 && k) pinv.shrink(i, k); });
      if (!n) throw new Err('clear.failed.single', 'No items were found on player %s', ME()); toBar(); return tell(cap === 0 ? N('commands.clear.test.single', 'Found %s matching item(s) on player %s', n, ME()) : N('commands.clear.success.single', 'Removed %s item(s) from player %s', n, ME())); }
    case 'xpAdd': case 'xpSet': case 'xpQuery': { folk(args.target); const L = me.w!.life, lv = path.at(-1) === 'levels', w = lv ? 'levels' : 'points', n = args.amount as number; if (!L) return later();
      if (run === 'xpQuery') return tell(N('commands.experience.query.' + w, `%s has %s experience ${w}`, ME(), lv ? L.lvl : Math.floor(L.xp * L.need)));
      if (run === 'xpAdd') { if (lv) L.giveLevels(n); else if (n < 0) L.takeXp(n); else L.giveXp(n); return tell(N(`commands.experience.add.${w}.success.single`, `Gave %s experience ${w} to %s`, n, ME())); }
      if (lv) L.lvl = n; else { if (n >= L.need) throw new Err('commands.experience.set.points.invalid', "Cannot set experience points above the maximum points for the player's current level"); L.xp = Math.fround(n / L.need); } return tell(N(`commands.experience.set.${w}.success.single`, `Set %s experience ${w} on %s`, n, ME())); }
    case 'recipe': { folk(args.targets); const give = path.includes('give'), n = teach(args.recipe ? [args.recipe] : ALL.keys(), give); if (!n) throw give ? new Err('commands.recipe.give.failed', 'No new recipes were learned') : new Err('commands.recipe.take.failed', 'No recipes could be forgotten');
      return tell(give ? N('commands.recipe.give.success.single', 'Unlocked %s recipe(s) for %s', n, ME()) : N('commands.recipe.take.success.single', 'Took %s recipe(s) from %s', n, ME())); }
    case 'enchant': { const who = args.targets as Selector, id = args.enchantment as string, q = TRADES.enchants[id], lvl = args.level ?? 1; if (lvl > q.max) throw new Err('commands.enchant.failed.level', '%s is higher than the maximum level of %s supported by that enchantment', lvl, q.max);
      if (!who.self) folk({ ...who, mobs: false }); // ponytail: у мобов вещи в руках не зачаровываем — только у игрока
      const it = pinv.items[st.slot]; if (!it) throw new Err('commands.enchant.failed.itemless', '%s is not holding any item', ME()); const M = 'minecraft:', KEY = M + 'enchantments', c = (it.components ?? {}) as Record<string, any>, had = (c[KEY]?.levels ?? c[KEY] ?? {}) as Record<string, number>;
      if (!ANVIL.sets[ANVIL.on[id]]?.includes(bare(it.id)) || Object.keys(had).some(o => bare(o) === id || q.not?.includes(bare(o)) || TRADES.enchants[bare(o)]?.not?.includes(id))) throw new Err('commands.enchant.failed.incompatible', '%s cannot support that enchantment', wordOf(st.cur));
      if (lvl) { pinv.items[st.slot] = { ...it, components: { ...c, [KEY]: { ...had, [M + id]: lvl } } }; toBar(); } return tell(N('commands.enchant.success.single', "Applied enchantment %s to %s's item", N('enchantment.minecraft.' + id, id) + (q.max > 1 ? ' ' + N('enchantment.level.' + lvl, String(lvl)) : ''), ME())); }
    case 'locate': { const s = self(), at = [s.x, s.y, s.z].map(Math.floor), what = path[1] as 'structure' | 'biome', v = args[what] as string, name = v.replace(/^(#?)/, '$1minecraft:'), gone = () => tell(N(`commands.locate.${what}.not_found`, what === 'biome' ? 'Could not find a biome of type "%s" within reasonable distance' : 'Could not find a structure of type "%s" nearby', name), true);
      seek({ at, ...what === 'biome' ? { biome: v } : { kinds: family(v) } }).then(f => { if (!f) return gone(); const y = what === 'biome' ? f.at[1] : '~', [x, z] = [f.at[0], f.at.at(-1)!], d = Math.floor(Math.hypot(x - at[0], z - at[2], what === 'biome' ? f.at[1] - at[1] : 0));
        tell([[N(`commands.locate.${what}.success`, 'The nearest %s is at %s (%s blocks away)', v[0] === '#' ? `${name} (minecraft:${f.kind})` : name, '\x01', d)]].flatMap(([s]) => { const [a, b] = s.split('\x01'); return [[a], [`[${x}, ${y}, ${z}]`, 'goto'], [b]] as [string, string?][]; })); }).catch(gone); return; }
    case 'spawnpoint': case 'worldspawn': {
      if (args.targets) folk(args.targets); const s = self(), at = (args.pos ? point(args.pos, [s.x, s.y, s.z], [s.yaw, s.pitch]) : [s.x, s.y, s.z]).map(Math.floor), r = args.rotation as Coords['v'] | undefined, turn = r ? r.map((q, i) => q.n + (q.rel ? [s.yaw, s.pitch][i] : 0)) : [0, 0];
      if (at[1] < world.min || at[1] > world.max || Math.max(Math.abs(at[0]), Math.abs(at[2])) > EDGE) throw new Err('argument.pos.outofbounds', 'That position is outside the allowed boundaries.');
      const yaw = ((turn[0] + 180) % 360 + 360) % 360 - 180; if (run === 'spawnpoint') setHome(at, yaw); else { store.set('mfb-spawn', JSON.stringify([at[0], at[2], at[1] - .5])); me.setSpawn([at[0], at[1] - .5, at[2], yaw]); }
      const key = `commands.${run === 'spawnpoint' ? 'spawnpoint.success.single' : 'setworldspawn.success'}`, old = N(key, '', '%s', '%s', '%s', '%s', '%s').split('[')[1]?.includes(',') === false; // в русском переводе игры место только под поворот — без наклона
      const words = [...at, yaw.toFixed(1), ...old ? [] : [Math.max(-90, Math.min(90, turn[1])).toFixed(1)], CLOCK]; return tell(run === 'spawnpoint' ? N('commands.spawnpoint.success.single', 'Set spawn point to %s, %s, %s [%s, %s] in %s for %s', ...words, ME()) : N('commands.setworldspawn.success', 'Set the world spawn point to %s, %s, %s [%s, %s] in %s', ...words)); }
    case 'gamemode': { const m = args.gamemode as string; if (m === 'adventure') return later();
      if (m !== modeNow()) { setMode(m as Mode, false); tell(N('commands.gamemode.success.self', 'Set own game mode to %s', N('gameMode.' + m, m))); } return; }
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
  move(p, tell);
  tell(N('commands.teleport.success.location.single', 'Teleported %s to %s, %s, %s', t('chatMe'), ...p.map(v => v.toFixed(6))));
}

const calls = (e: Named, N: Word) => e.type === 'player' ? ME() : e.name || N('entity.minecraft.' + e.type, e.type);
/** ядро выполнило: сделать то же с игроком, если он среди выбранных, и ответить (CommandResponseTracker) */
export function done(e: Done, tell: Say, N: Word) {
  const w = me.w; if (!w) return; if (e.wrong) return tell(N(e.wrong[0], e.wrong[1], ...e.wrong.slice(2)), true); const { args, run } = e, list = [...e.done], L = w.life;
  if (run === 'setblock') { const p = point(args.pos, [w.x + .5, w.y + .5, w.z + .5], [w.yaw, w.pitch]).map(Math.floor); return tell(N('commands.setblock.success', 'Changed the block at %s, %s, %s', ...p)); }
  if (run === 'fill') return tell(N('commands.fill.success', 'Successfully filled %s block(s)', e.n)); if (run === 'summon') return tell(N('commands.summon.success', 'Summoned new %s', calls(list[0], N)));
  if (run === 'spectate') { watch(e.id!); return tell(N('commands.spectate.success.started', 'Now spectating %s', calls(list[0], N))); }
  const id = args.effect as string, fx = () => N('effect.minecraft.' + id, id); let secs = 0;
  if (e.self) { let ok = true;
    if (run === 'kill') { if (L) L.slay(); else ok = false; } // ponytail: в творческом у нас не умирают — здоровья нет
    else if (run === 'fxClear') { ok = id ? w.fx.has(id) : w.fx.list.length > 0; w.fx.clear(id || undefined); }
    else if (run === 'fxGive') { const amp = args.amplifier ?? 0, now = /^instant_|^saturation$/.test(id), n = e.path.includes('infinite') ? 2 ** 30 : now ? args.seconds ?? 1 : (args.seconds ?? 30) * 20;
      if (id === 'instant_health') L?.heal(4 << amp); else if (id === 'instant_damage') L?.hurt('magic', 6 << amp); else { const had = w.fx.left(id) + ':' + w.fx.level(id); w.affect(id, n, amp); ok = had !== w.fx.left(id) + ':' + w.fx.level(id); } }
    else if (run === 'tp' || run === 'tpTo') move(e.to!, tell, e.turn);
    if (ok) list.unshift({ type: 'player' }); }
  if (run === 'fxGive') secs = e.path.includes('infinite') ? 0 : args.seconds ?? 30;
  const n = list.length, one = n === 1, who = one ? calls(list[0], N) : n, say = (key: string, single: string, many: string, ...v: unknown[]) => tell(N(`commands.${key}.success.${one ? 'single' : 'multiple'}`, one ? single : many, ...v));
  if (!n) { const [k, d] = run === 'fxGive' ? ['give.failed', 'Unable to apply this effect (target is either immune to effects, or has something stronger)'] : id ? ['clear.specific.failed', "Target doesn't have the requested effect"] : ['clear.everything.failed', 'Target has no effects to remove']; return tell(run === 'kill' ? t('cmdLater') : N('commands.effect.' + k, d), true); }
  if (run === 'kill') return say('kill', 'Killed %s', 'Killed %s entities', who); if (run === 'fxGive') return say('effect.give', 'Applied effect %s to %s', 'Applied effect %s to %s targets', fx(), who, secs);
  if (run === 'fxClear') return id ? say('effect.clear.specific', 'Removed effect %s from %s', 'Removed effect %s from %s targets', fx(), who) : say('effect.clear.everything', 'Removed every effect from %s', 'Removed every effect from %s targets', who);
  const how = one ? 'single' : 'multiple', what = `Teleported %s${one ? '' : ' entities'} to `;
  tell(e.dest ? N('commands.teleport.success.entity.' + how, what + '%s', who, calls(e.dest, N)) : N('commands.teleport.success.location.' + how, what + '%s, %s, %s', who, ...e.to!.map(v => v.toFixed(6))));
}
/** перенести игрока */
function move(p: number[], tell: Say, turn?: number[]) {
  const w = me.w!;
  const go = () => { if (me.w !== w) return; coreHooks.teleport!(p); w.vy = 0; if (turn) [w.yaw, w.pitch] = turn; if (world.endless && !world.chunks.has(ck(Math.floor(p[0]) >> 6, Math.floor(p[2]) >> 6))) tell(t('tpWait')); };
  if (me.riding()) { me.alight(); setTimeout(go, 300); } else go(); // слез — ядро ставит рядом с тем, на чём ехал: ждём, иначе вернёт назад
}

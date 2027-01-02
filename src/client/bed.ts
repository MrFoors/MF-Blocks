// Кровать и якорь возрождения в «Прогулке»: лёг — экран темнеет, кнопка «Встать», ночь проходит; точка возрождения — своя у каждого мира. Правила — в ядре (core/player/sleep.ts)
import * as mc from '../core/assets/mc.ts';
import type { Event } from '../server/protocol.ts';
import { ck } from '../core/world/world.ts';
import { FLAG, info } from '../core/world/game.ts';
import { charges, isAnchor, isBed, SIDE } from '../core/world/bed.ts';
import { coreHooks, sendSleep, world } from '../editor/edit.ts';
import { toast } from '../editor/tools.ts';
import { gfx } from '../render/scene.ts';
import { pinv, spend, toBar } from './inv.ts';
import { me } from './item/item.ts';
import { sound } from './sound.ts';
import { DIM, SOLO, st, store, type Dim } from './state.ts';
import { G } from './ui/hotbar.ts';
import { L } from './ui/slots.ts';

type Home = { k: string, yaw: number, /** поставлена командой: кровать не нужна */ forced?: boolean, /** измерение; нет — обычный мир */ dim?: Dim };
const home = (): Home | null => { try { return JSON.parse(store.get('mfb-bed') || 'null'); } catch { return null; } };
/** лежит: куда головой и где; n — сколько тиков (sleepTimer: 0…100 темнеет, 100…110 светлеет) */
export const nap = { side: null as string | null, at: [0, 0, 0], n: 0, /** слезть с езды, мышь отпустить; встал — мышь обратно */ lie: (_bed: string) => { }, up: () => { }, /** возродился: место и поворот; null — кровати нет */ born: (_p: number[] | null, _yaw: number) => { }, /** взорвалась кровать или якорь — от него и смерть */ blast: -1e9 };
const EN: Record<string, string> = { 'sleep.not_possible': 'No amount of rest can pass this night', 'block.minecraft.bed.no_sleep': 'You can sleep only at night or during thunderstorms', 'block.minecraft.bed.too_far_away': 'You may not rest now; the bed is too far away', 'block.minecraft.bed.obstructed': 'This bed is obstructed', 'block.minecraft.bed.not_safe': 'You may not rest now; there are monsters nearby', 'block.minecraft.set_spawn': 'Respawn point set', 'block.minecraft.spawn.not_valid': 'You have no home bed or charged respawn anchor, or it was obstructed' };
let said = 0, line = ''; // точка возрождения и отказ приходят разом: в игре это чат и строка над хотбаром, у нас — одно сообщение
const say = (k: string) => { const now = performance.now(), s = L(k, EN[k] ?? k); line = now - said < 150 ? line + '. ' + s : s; said = now; toast(line); };

/** нажал на кровать или якорь; false — нажатие не для них (якорь без заряда) */
export function bedUse(k: string, s: string): boolean {
  if (isBed(s)) { sendSleep({ do: 'bed', k, yaw: me.w!.yaw, home: home()?.k }); return true; } if (!isAnchor(s)) return false;
  const main = mc.baseOf(st.cur ?? ''), off = main !== 'glowstone' && pinv.items[40]?.id === 'minecraft:glowstone' && charges(s) < 4, item = off ? 'glowstone' : main, feeds = item === 'glowstone' && charges(s) < 4; if (!feeds && !charges(s)) return false;
  sendSleep({ do: 'anchor', k, item, home: home()?.k }); if (feeds) { if (!off) spend(undefined, 1, undefined, true); else if (me.w?.life) { pinv.shrink(40, 1); toBar(); } } return true;
}
/** точка возрождения командой (/spawnpoint) */
export const setHome = (at: number[], yaw: number) => store.set('mfb-bed', JSON.stringify({ k: at.join(), yaw, forced: true, dim: DIM }));
/** где возродится: измерение и клетка; точки нет — обычный мир, место появления */
export const homeAt = (): { dim: Dim, at: number[] | null } => { const h = home(); return { dim: h?.dim ?? 'overworld', at: h && h.k.split(',').map(Number) }; };
/** вернуться к кровати или якорю; false — точки нет, на обычное место */
export function goHome(): boolean {
  const h = home(), w = me.w; if (!h || !w) return false; const [x, y, z] = h.k.split(',').map(Number), here = () => !world.endless || world.chunks.has(ck(x >> 6, z >> 6));
  const go = () => { if (me.w !== w) return; if (!here()) return void setTimeout(go, 200); const s = world.at(x, y, z) ?? '', open = (y: number) => { const s = world.at(x, y, z); return !s || !/^minecraft:(water|lava)\b/.test(s) && !((info(s)?.flags ?? 0) & FLAG.solid); };
    if (!h.forced || isBed(s) || isAnchor(s)) return sendSleep({ do: 'respawn', k: h.k, yaw: h.yaw }); if (open(y) && open(y + 1)) return nap.born([x, y - .4, z], h.yaw); store.set('mfb-bed', ''); say('block.minecraft.spawn.not_valid'); nap.born(null, 0); }; if (!here()) w.place(x, y + 1, z); go(); return true; // мир без краёв: кровать далеко — сперва туда, пусть кусок загрузится
}
export const getUp = () => { if (nap.side) sendSleep({ do: 'up', yaw: me.w?.yaw ?? 0 }); };

const el = document.createElement('div'); el.id = 'napOv'; el.hidden = true; el.innerHTML = '<div></div><button></button>'; document.body.append(el);
const shade = el.firstElementChild as HTMLElement, btn = el.lastElementChild as HTMLButtonElement;
for (const n of ['pointerdown', 'pointermove', 'pointerup'] as const) el.addEventListener(n, e => e.stopPropagation()); // лёжа не осмотреться и не нажать
btn.addEventListener('click', () => { sound('ui.button.click', .25); getUp(); });
/** тик и кадр: затемнение (Hud.extractSleepOverlay) */
export const napTick = () => { if (nap.side) nap.n = Math.min(100, nap.n + 1); else if (nap.n > 0 && ++nap.n >= 110) nap.n = 0; };
export function napFrame(scale: number) {
  const on = nap.n > 0 || !!nap.side; if (el.hidden === on) el.hidden = !on; if (!on) return; const a = nap.n > 100 ? 1 - (nap.n - 100) / 10 : nap.n / 100;
  shade.style.background = `rgba(16,16,32,${(a * 220 / 255).toFixed(3)})`; btn.hidden = !nap.side; if (nap.side && !btn.textContent) { btn.textContent = L('multiplayer.stopSleeping', 'Leave Bed'); btn.style.setProperty('--b', `url("${G('sprites/widget/button')}")`); btn.style.setProperty('--h', `url("${G('sprites/widget/button_highlighted')}")`); } btn.style.setProperty('--s', String(scale));
}
/** куда смотрит лёжа: из-под подушки к изножью (Camera: bedOrientation.toYRot() − 180) */
export const napYaw = () => { const [x, z] = SIDE[nap.side!]; return Math.atan2(-x, z) * 180 / Math.PI - 180; };
export const napEnd = () => { nap.side = null; nap.n = 0; el.hidden = true; };
coreHooks.sleep = (e: Extract<Event, { t: 'sleep' }>) => {
  if (e.what === 'blast') { nap.blast = performance.now(); return; } if (e.what === 'home') { store.set('mfb-bed', JSON.stringify({ k: e.k, yaw: e.yaw, dim: DIM })); say('block.minecraft.set_spawn'); return; }
  const w = me.w; if (!w) return; if (e.what === 'say') return say(e.key);
  if (e.what === 'born') { if (!e.pos) { store.set('mfb-bed', ''); say('block.minecraft.spawn.not_valid'); } nap.born(e.pos && e.pos.map(v => v - .5), e.yaw); return; }
  if (e.what === 'lie') { nap.lie(/straw_bed/.test(world.get(home()?.k ?? '') ?? '') ? 'straw_bed' : ''); nap.side = e.side; nap.at = e.pos.map(v => v - .5); nap.n = 0; w.place(nap.at[0], nap.at[1], nap.at[2]); w.flying = false; return; }
  nap.side = null; nap.n = 100; if (e.pos && !w.life?.dead) { w.place(e.pos[0] - .5, e.pos[1] - .5, e.pos[2] - .5); w.yaw = e.yaw; w.pitch = 0; } w.fallDist = 0; if (e.skip && gfx.weather && !SOLO) { gfx.weather = false; store.set('mfb-gfx', JSON.stringify(gfx)); } nap.up(); // ночь прошла — и осадки (resetWeatherCycle)
};

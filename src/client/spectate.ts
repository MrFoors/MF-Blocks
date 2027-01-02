// Наблюдатель (GameType.SPECTATOR, 26.3): смотрит глазами мобов, заглядывает в окна, ходит сквозь порталы, меню переноса (SpectatorMenu). Полёт сквозь блоки — core/player/physics.ts (ghost)
import * as mc from '../core/assets/mc.ts';
import { MOBS, eyeH } from '../core/entity/kinds.ts';
import type { Mob } from '../core/entity/mob.ts';
import type { Walker } from '../core/player/physics.ts';
import { toast } from '../editor/tools.ts';
import { getBe } from '../core/world/bes.ts';
import { cartView, world } from '../editor/edit.ts';
import { eyes, type Gaze } from '../render/eyes.ts';
import { mobView, part, through } from '../render/mobs.ts';
import { lerp, wrap } from '../render/mob/view.ts';
import { clickGate } from './gate.ts';
import { potUse } from './input.ts';
import { me } from './item/item.ts';
import { $ } from './text.ts';
import { jammed, openCart } from './ui/container.ts';
import { G } from './ui/hotbar.ts';

const N = (k: string, d: string) => (mc.NAMES as Record<string, string>)[k] || d;
/** чьими глазами смотрит (ServerPlayer.camera); null — своими */ export const spy = { id: null as number | null };
/** высота глаз: меняется плавно, по половине за тик (Camera.tick) */ let eye = 1.62, eyeO = 1.62;
type Seen = { /** ноги, координаты сцены */ x: number, y: number, z: number, yaw: number, pitch: number, tall: number, far: number, type: string };
function seen(id: number): Seen | null {
  const c = cartView(id); if (c) return { ...c, tall: .7 * .85, far: 4, type: 'minecart' };
  const v = mobView(id); if (!v || v.dead) return null; const p = v.obj.position, type = v.type, body = { type, age: v.baby ? -1 : 0, bed: undefined, act: v.act, coat: v.coat } as unknown as Mob; let tall = MOBS[type].eye; try { tall = eyeH(body); } catch { /* поза зависит от ума, а он в ядре */ }
  return { x: p.x, y: p.y, z: p.z, yaw: v.headO + wrap(v.head - v.headO) * part, pitch: lerp(part, v.pitchO, v.pitch), tall, far: type === 'ender_dragon' ? 16 : type === 'happy_ghast' ? 8 : 4, type }; // CAMERA_DISTANCE
}
const GAZE: Record<string, Gaze> = { creeper: 'creeper', spider: 'spider', cave_spider: 'spider', enderman: 'invert' };
/** смотреть глазами (ServerPlayer.setCamera); null — снова своими */
export function watch(id: number | null) {
  const w = me.w, s = spy.id !== null ? seen(spy.id) : null; if (id === spy.id) return; if (w && s) { w.place(s.x, s.y, s.z); w.yaw = s.yaw; w.pitch = s.pitch; }
  spy.id = id; if (w) w.eye = w.oEye = 1.62; eye = eyeO = w ? w.eye : 1.62; if (id === null) { eyes.now = null; through.id = null; }
}
/** тик вместо своего шага: стоим там же, где моб; присел или моба не стало — обратно к себе */
export function spyTick(w: Walker, leave: boolean) {
  const s = spy.id === null ? null : seen(spy.id); if (!s || leave) return watch(null);
  w.place(s.x, s.y, s.z); w.yaw = s.yaw; w.pitch = s.pitch; eyeO = eye; eye += (s.tall - eye) * .5; w.eye = w.oEye = eye; w.flying = true;
}
/** откуда и куда смотрит камера в этом кадре; first — от первого лица: самого моба не видно, а у крипера, паука и эндермена мир другой (GameRenderer.checkEntityPostEffect) */
export function spyView(a: number, first: boolean) {
  const s = spy.id === null ? null : seen(spy.id); through.id = s && first ? spy.id : null; eyes.now = s && first ? GAZE[s.type] ?? null : null;
  return s && { x: s.x, y: s.y + lerp(a, eyeO, eye), z: s.z, yaw: s.yaw, pitch: s.pitch, far: s.far };
}

// ─── ЧТО МОЖНО НАЖАТЬ (showAsInteractableInSpectatorMode) ────────────────
const WINDOW = /^minecraft:((\w+_)?chest|barrel|(\w+_)?shulker_box|furnace|blast_furnace|smoker|hopper|dispenser|dropper|brewing_stand|crafter|beacon|crafting_table|stonecutter|cartography_table|((chipped|damaged)_)?anvil|enchanting_table|grindstone|loom|smithing_table)\b/, GATE = /^minecraft:(nether_portal|end_portal|end_gateway)\b/;
/** окно блока; у сундука Края его нет, сундук под блоком закрыт, кафедра — только с книгой */
const opens = (k: string, s: string) => s.startsWith('minecraft:lectern') ? /has_book=true/.test(s) : WINDOW.test(s) && !s.startsWith('minecraft:ender_chest') && !jammed(k);
const loads = (type: string) => /^(chest|hopper)_minecart$|_chest_(boat|raft)$/.test(type);
type Aim = { mob: { id: number, type: string } | null, key?: string };
/** прицел виден и блок нажимается */
export const inviting = ({ mob, key }: Aim) => { if (mob) return loads(mob.type); const s = key && world.get(key); return !!s && (GATE.test(s) || opens(key, s)); };
/** правая кнопка: заглянуть, пройти в портал. Сами вещи — ни тронуть, ни взять (client/ui, guarded ниже) */
export function peek({ mob, key }: Aim) {
  if (mob) { if (loads(mob.type)) openCart(mob.id, mob.type); return; } const s = key && world.get(key); if (!s) return; if (GATE.test(s)) { watch(null); if (!clickGate(me.w!, key.split(',').map(Number) as [number, number, number], s)) no('spectator.cannot_teleport', 'Unable to teleport'); return; }
  if (!opens(key, s)) return; if ((getBe(key) as { from?: string } | null | undefined)?.from) return no('container.spectatorCantOpen', 'Unable to open. Loot not generated yet.'); potUse(key);
}
const no = (k: string, d: string) => toast(N(k, d));
/** открытые окна — только смотреть (сервер не слушает ни щелчков по слотам, ни кнопок): нажатия до них не доходят; мимо окна — закрыть, на слоте — подсказка */
{ const boxes = '#cont, #own'; let tip = false;
  const hover = (e: PointerEvent, x: number, y: number) => (e.target as HTMLElement).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y }));
  for (const n of ['pointerdown', 'pointerup', 'click', 'dblclick', 'input', 'change', 'keydown', 'wheel'] as const) document.addEventListener(n, e => {
    if (!me.w?.ghost || !(e.target as HTMLElement).closest?.(boxes) || n === 'keydown' && /^(Escape|KeyE)$/.test((e as KeyboardEvent).code)) return; e.stopImmediatePropagation(); if (n !== 'wheel') e.preventDefault(); const p = e as PointerEvent;
    if (n === 'pointerdown') { if (!(e.target as HTMLElement).closest('.win,[data-m],[data-act],button,input,textarea,canvas')) dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' })); else if (p.pointerType === 'touch') { tip = true; hover(p, p.clientX, p.clientY); } } else if (n === 'pointerup' && tip) { tip = false; hover(p, -1, -1); }
  }, { capture: true, passive: false }); }

// ─── МЕНЮ НА МЕСТЕ ХОТБАРА (SpectatorGui): цифра или средняя кнопка ──────
// Переноситься в нём можно только к другим игрокам и к команде. В своём мире их нет — как и в игре, оба пункта серые
const ITEMS: Record<number, [icon: string, key: string, text: string, on: boolean]> = { 0: ['teleport_to_player', 'spectatorMenu.teleport', 'Teleport to Player', false], 1: ['teleport_to_team', 'spectatorMenu.team_teleport', 'Teleport to Team Member', false], 7: ['scroll_right', 'spectatorMenu.next_page', 'Next Page', false], 8: ['close', 'spectatorMenu.close', 'Close Menu', true] };
const el = document.createElement('div'); el.id = 'spyM'; el.hidden = true; $('hudW').append(el); let pick = -1, at = -1e9, drawn = '';
export const menuOn = () => !el.hidden;
/** slot — цифра; −1 — средняя кнопка: выбрать то, что уже отмечено */
export function menuKey(slot: number) {
  const now = performance.now(), was = menuOn() && now - at < 7000; at = now; if (!was) { pick = -1; return; } if (slot < 0) slot = pick; if (!ITEMS[slot]) return; if (pick === slot && ITEMS[slot][3]) { at = -1e9; return; } pick = slot;
}
export function menuWheel(d: number) { let s = pick + d; while (s >= 0 && s <= 8 && !ITEMS[s]?.[3]) s += d; if (s >= 0 && s <= 8) { pick = s; at = performance.now(); } }
/** кадр: пять секунд видно, потом две уезжает вниз и гаснет */
export function menuFrame(on: boolean) {
  const k = on ? Math.max(0, Math.min(1, (at - performance.now() + 5000) / 2000)) : 0; if (el.hidden === k > 0) el.hidden = !(k > 0); if (!k) return; const spr = (n: string) => G('sprites/' + n);
  if (drawn !== String(pick)) { drawn = String(pick); const it = ITEMS[pick];
    el.innerHTML = `<div class="in"><img class="px" src="${spr('hud/hotbar')}" alt="" style="width:182px;height:22px">${pick >= 0 ? `<img class="px" src="${spr('hud/hotbar_selection')}" alt="" style="left:${20 * pick - 1}px;top:-1px;width:24px;height:23px">` : ''}${Object.entries(ITEMS).map(([i, [icon, , , live]]) => `<img class="px" src="${spr('spectator/' + icon)}" alt="" style="left:${3 + 20 * +i}px;top:3px;width:16px;height:16px;${live ? '' : 'filter:brightness(.25)'}">${live ? `<b style="left:${3 + 20 * +i}px">${+i + 1}</b>` : ''}`).join('')}</div><p></p>`;
    el.querySelector('p')!.textContent = it ? N(it[1], it[2]) : N('spectatorMenu.root.prompt', 'Press a key to select a command, and again to use it.'); }
  el.style.transform = $('hud').style.transform; el.style.opacity = String(k); (el.firstChild as HTMLElement).style.top = Math.floor(22 - 22 * k) + 'px';
}
$('hud').addEventListener('pointerdown', e => { if (!me.w?.ghost) return; const r = $('hud').getBoundingClientRect(); menuKey(Math.max(0, Math.min(8, Math.floor(((e.clientX - r.left) / r.width * 182 - 1) / 20)))); });

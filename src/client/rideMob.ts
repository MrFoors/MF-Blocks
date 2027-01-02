// Верхом на мобе (AbstractHorse, LocalPlayer.aiStep): где сидит всадник, кнопки и взгляд — ядру, прыжок с зарядом и его полоска вместо опыта.
// Сели и слезли — как в вагонетке (walk.ts, riding); едет лошадь в ядре (core/entity/animal/horse.ts)
import * as mc from '../core/assets/mc.ts';
import { MOBS } from '../core/entity/kinds.ts';
import { seatShift } from '../core/entity/vehicle/boat.ts';
import { STICKS } from '../core/entity/steering.ts';
import type { Input, Walker } from '../core/player/physics.ts';
import { sendRideInput, sendStable, world } from '../editor/edit.ts';
import { featRide } from './feats.ts';
import { camelSeat, lazy, tired } from '../render/mob/animal/camel.ts';
import { horseCoat, rearing } from '../render/mob/animal/horse.ts';
import { held, offHeld } from './item/item.ts';
import { mobView, part } from '../render/mobs.ts';

let sent = '', charge = 0, ticks = 0, was = false;
const isGhast = (v: { type: string }) => v.type === 'happy_ghast';
const isCamel = (v: { type: string }) => v.type.startsWith('camel');
const isSeat = (v: { type: string }) => v.type === 'cushion'; // подушка: только сидят
const isSea = (v: { type: string }) => v.type.endsWith('nautilus');
const isBoat = (v: { type: string }) => !!MOBS[v.type]?.boat;
let shown: number | null = null; /** как был повёрнут взгляд в прошлом кадре, когда сел в лодку */
const seatOf = (type: string) => MOBS[type]?.seat;
/** на этого моба садятся или кормят его — нажатие уходит ядру */
export const steedUse = (id: number) => { const v = mobView(id); return !!v && !!seatOf(v.type); };
/** присел и нажал на приручённую взрослую — окно (AbstractHorse.mobInteract), что бы ни было в руке */
export function stableUse(id: number) { const v = mobView(id); if (!v || !seatOf(v.type) || v.baby || !horseCoat(v).tame) return false; sendStable(id, { open: true }); return true; }
/** в седле; страйдером и свиньёй — ещё и с удочкой в руке */
const onStick = (type: string) => [held(), offHeld()].some(n => n === STICKS[type]), leads = (v: { type: string, coat: string }) => isGhast(v) ? !!v.coat : horseCoat(v).saddle && (!STICKS[v.type] || onStick(v.type));
/** сидит на страйдере или свинье с удочкой — может рвануть */
export const dashes = () => !!rides && !!STICKS[rides.type] && leads(rides);
let rides: ReturnType<typeof mobView>;
/** ядро ответило «сел»: взгляд — как у лошади (doPlayerRide) */
export function mounted(id: number, w: Walker) { sent = ''; charge = ticks = 0; was = false; shown = null; const v = mobView(id); if (v && !isGhast(v) && !isSeat(v) && !isBoat(v)) { w.yaw = v.yaw; w.pitch = v.pitch; } }
/** как повёрнут моб под седоком на экране */
export const steedYaw = (id: number) => { const v = mobView(id); return v && v.yawO + ((v.yaw - v.yawO) % 360 + 540) % 360 * part - 180 * part; };
/** где сидит (координаты сцены, ноги игрока): точка посадки, на дыбах — выше и назад (getPassengerAttachmentPoint) */
export function mobSeat(id: number) {
  const v = mobView(id), s = v && (isCamel(v) ? camelSeat(v, part) : seatOf(v.type)); if (!v || !s) return null; const p = v.obj.position, up = rearing(v, part), back = isBoat(v) ? -seatShift(v.type, 0, v.act & 16 && !/_chest_/.test(v.type) ? 2 : 1) : .7 * up + (MOBS[v.type].seatBack ?? 0), a = (isBoat(v) ? steedYaw(id)! : v.yaw) * Math.PI / 180;
  return { x: p.x + Math.sin(a) * back, y: p.y + s - .6 + .15 * up, z: p.z - Math.cos(a) * back };
}
/** тик верхом: press — прыжок зажат. false — это не моб */
export function mobRide(id: number, w: Walker, i: Input, press: boolean) {
  const v = rides = mobView(id); if (!v || !seatOf(v.type)) return false; if (isBoat(v)) press = was = false; else if (!leads(v)) return true; const up = isGhast(v) && press; if (STICKS[v.type] || isBoat(v) || isGhast(v) || isCamel(v) && lazy(v) || (isCamel(v) || isSea(v)) && tired(v)) { press = was = false; charge = 0; } // без седла не управляешь; страйдер и свинья не прыгают, верблюд — лёжа и пока не отдохнул, наутилус — пока не отдохнул
  { const p = v.obj.position, hot = (d: number) => /^minecraft:lava\b/.test(world.at(Math.round(p.x), Math.floor(p.y + .5 - d), Math.round(p.z)) ?? ''); featRide([p.x, p.y, p.z], hot(0) || hot(.2)); }
  let jump: number | undefined; // LocalPlayer.aiStep: зажал — заряд растёт 10 тиков до полного, передержал — чуть меньше; отпустил — прыжок
  if (ticks < 0 && ++ticks === 0) charge = 0;
  if (was && !press) { ticks = -10; jump = Math.floor(charge * 100); } else if (!was && press) ticks = charge = 0; else if (was) charge = ++ticks < 10 ? ticks * .1 : .8 + 2 / (ticks - 9) * .1;
  was = press; const r = (n: number) => Math.round(n * 20) / 20, a = { fwd: r(i.fwd), side: r(i.side), yaw: Math.round(w.yaw * 10) / 10, pitch: Math.round(w.pitch * 10) / 10, run: up || isCamel(v) && i.sprint && i.fwd >= .8 }, k = JSON.stringify(a);
  if (k !== sent || jump !== undefined) { sent = k; sendRideInput(a.fwd, a.side, a.yaw, a.pitch, jump, a.run); }
  return true;
}
/** каждый кадр: лошадь под всадником повёрнута, как он, — без задержки; полоска прыжка (JumpableVehicleBar) */
const bar = document.createElement('div'); bar.id = 'jumpBar'; bar.hidden = true; document.getElementById('hudW')!.append(bar);
export function mobRideFrame(id: number | null, w: Walker | null) {
  const v = id === null ? undefined : mobView(id);
  if (v && w && isBoat(v)) { const y = steedYaw(id!)!, turn = (d: number) => ((d % 360) + 540) % 360 - 180; if (shown !== null) w.yaw += turn(y - shown); shown = y; const d = turn(w.yaw - y); w.yaw += Math.max(-105, Math.min(105, d)) - d; if (!bar.hidden) bar.hidden = true; return; } // AbstractBoat.clampRotation: взгляд поворачивает вместе с лодкой, назад не обернуться
  const _ = v ?? (rides = undefined), on = !!v && !!w && !!seatOf(v.type) && leads(v) && !isGhast(v) && !(isCamel(v) && lazy(v)), hop = on && !STICKS[v.type]; if (bar.hidden === hop) bar.hidden = !hop; if (!on) return;
  const yaw = v.yaw + ((w.yaw - v.yaw) % 360 + 540) % 360 - 180; v.yaw = v.yawO = v.head = v.headO = yaw; v.pitch = v.pitchO = w.pitch * .5; v.want = v.turn = [yaw, yaw, v.pitch]; v.steps = 0; for (const q of v.q) q[2] = v.want; v.obj.rotation.y = (180 - yaw) * Math.PI / 180;
  if (!bar.innerHTML) bar.innerHTML = ['background', 'progress', 'cooldown'].map(n => `<i style="background-image:url(${mc.texUrl('gui/sprites/hud/jump_bar_' + n)})"></i>`).join('');
  bar.style.transform = document.getElementById('hud')!.style.transform; const [, full, rest] = bar.children as unknown as HTMLElement[]; full.style.width = Math.floor(charge * 183) + 'px'; rest.hidden = !((isCamel(v) || isSea(v)) && tired(v));
}

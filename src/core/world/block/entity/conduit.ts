// Морской источник (ConduitBlockEntity): раз в 40 тиков проверяет воду вокруг и рамку из призмарина; от 16 блоков — работает и даёт силу источника, от 42 — ранит врагов рядом
import { fluidOf } from '../../fluid.ts';
import type { Box } from './box.ts';

const FRAME = /^minecraft:(prismarine|prismarine_bricks|sea_lantern|dark_prismarine)$/; // conduit_effect_block
export const isConduit = (s: string | null | undefined) => /^minecraft:conduit(\[|$)/.test(s ?? '');
/** 42 клетки рамки: три кольца 5×5 */
const RINGS: number[][] = []; for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) { const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); if (Math.max(a, b, c) > 1 && (!x && (b === 2 || c === 2) || !y && (a === 2 || c === 2) || !z && (a === 2 || b === 2))) RINGS.push([x, y, z]); }
type Get = (x: number, y: number, z: number) => string | null | undefined;
/** блоки рамки (от источника); вода не со всех сторон — null (updateShape) */
export function frame(get: Get, x: number, y: number, z: number): number[][] | null {
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (fluidOf(get(x + a, y + b, z + c) ?? undefined)?.t !== 'water') return null;
  return RINGS.filter(([a, b, c]) => FRAME.test(get(x + a, y + b, z + c) ?? ''));
}
/** что даёт ядро: звук, сила источника игроку в range блоках, враг в воде (was — прежний, пока жив и рядом) — его номер, ранить, показать */
export type SeaEnv = { sound: (x: number, y: number, z: number, ev: string) => void, bless: (x: number, y: number, z: number, range: number) => void, prey: (x: number, y: number, z: number, was: number | null) => number | null, hurt: (id: number) => void, show: (x: number, y: number, z: number, on: boolean, hunts: boolean, target: number | null) => void };
export type Sea = { on: boolean, size: number, target: number | null, next: number, sent: string };
export const conduit: Box = {
  load: (): Sea => ({ on: false, size: 0, target: null, next: 0, sent: '' }), busy: () => true,
  gone: (r, p, own) => { if ((own as Sea).sent) r.env.sea?.show(p.x, p.y, p.z, false, false, null); },
  tick: (r, p, _s, h) => {
    const env = r.env.sea, o = h.own as Sea, t = r.env.time(); if (!env) return;
    if (t % 40 === 0) {
      const n = frame(r.env.get, p.x, p.y, p.z)?.length ?? 0, on = n >= 16; if (on !== o.on) env.sound(p.x, p.y, p.z, on ? 'activate' : 'deactivate'); o.on = on; o.size = n;
      if (on) { env.bless(p.x, p.y, p.z, Math.trunc(n / 7) * 16); o.target = n >= 42 ? env.prey(p.x, p.y, p.z, o.target) : null; if (o.target !== null) env.hurt(o.target); }
      const k = on ? `${n >= 42} ${o.target}` : ''; if (k !== o.sent) { o.sent = k; env.show(p.x, p.y, p.z, on, n >= 42, o.target); }
    }
    if (o.on) { if (t % 80 === 0) env.sound(p.x, p.y, p.z, 'ambient'); if (t > o.next) { o.next = t + 60 + Math.floor(Math.random() * 40); env.sound(p.x, p.y, p.z, 'ambient.short'); } }
    return true;
  },
};
/** как записыватель сцен: «active|блоков рамки|охотится|цель есть» */
export const seaKey = (o: Sea | undefined) => o?.on ? `active|${o.size}|${o.size >= 42}|${o.target !== null}` : '';

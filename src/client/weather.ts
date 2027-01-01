// Погода на экране: ядро присылает, что идёт, а сила осадков и грозы меняется здесь — по 0,01 за тик, как в игре
import { DIM, gameNow } from './state.ts';
import { coreHooks } from '../editor/edit.ts';
import type { Sky } from '../core/world/day.ts';

let sky: Sky = false, wet = 0, storm = 0, last = 0; const seen = new Set<() => void>();
/** что идёт или начинается */ export const skyNow = () => sky;
/** погода сменилась */ export const onSky = (f: () => void) => { seen.add(f); };
/** сила осадков и грозы, 0…1 */
export function levels(): [number, number] {
  const now = gameNow(); if (DIM !== 'overworld') return last = now, [0, 0]; // в Незере и в Крае ни дождя, ни грозы
  const k = Math.max(0, now - last) / 5000; last = now; if (!sky && !wet) return [0, 0];
  wet = Math.max(0, Math.min(1, wet + (sky ? k : -k))); storm = Math.max(0, Math.min(wet, storm + (sky === 'storm' ? k : -k))); return [wet, storm];
}
coreHooks.sky = (to, now) => { levels(); sky = to; if (now) { wet = to ? 1 : 0; storm = to === 'storm' ? 1 : 0; } for (const f of seen) f(); };

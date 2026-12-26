// Созданный кусок ↔ текст для хранения на устройстве. Считает поток генерации (tileWorker.ts): на телефоне это 10–20 мс, и страница на них замирала
import { runs } from '../core/world/mend.ts';
import type { Tile } from '../core/worldgen/endless.ts';

export const pack = (t: Tile) => JSON.stringify({ ...t, data: [t.data[0], t.data[1], (t.data[2] as unknown as [number, ArrayLike<number>][]).map(([y, l]) => [y, Array.from(l)])], ...t.area && { area: { names: t.area.names, ids: Array.from(runs(Uint16Array.from(t.area.ids))) } } });
export const unpack = (s: string): Tile => { const t = JSON.parse(s); if (t.area) { const r: number[] = t.area.ids; let n = 0; for (let j = 0; j < r.length; j += 2) n += r[j]; const ids = new Uint8Array(n); for (let i = 0, j = 0; j < r.length; j += 2) { ids.fill(r[j + 1], i, i + r[j]); i += r[j]; } t.area.ids = ids; } t.data[2] = t.data[2].map(([y, l]: [number, number[]]) => [y, Uint16Array.from(l)]); return t; }; // биомы — тоже подряд идущими

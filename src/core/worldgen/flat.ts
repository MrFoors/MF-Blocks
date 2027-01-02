// Суперплоский мир (FlatLevelSource): земля — слои от дна мира, без формул, туннелей и подгонки под постройки
import { state } from '../structure/site.ts';
import type { Flat, WorldOpts } from '../world/opts.ts';
import { AIR, LAVA, STONE, WATER } from './aquifer.ts';
import { Chunk, Palette, solid, type Region } from './chunk.ts';
import type { Dim } from './dims.ts';
import type { Density, Files } from './density.ts';
import { Lands, type LandSource } from './endless.ts';
import { planOf } from './plan.ts';
import type { Terrain } from './terrain.ts';
import { Zoom } from './zoom.ts';

/** состояния слоёв подряд снизу; воздух — null. Тонкое (снег, ковёр: не мешает ходить) игра кладёт уже после украшений — оно в thin */
function stack(f: Flat, last: boolean): (string | null)[] {
  return f.layers.flatMap(([n, k]) => { const s = n === 'air' ? null : state(n), heavy = s && (solid(s) || /^(water|lava)$/.test(n)); return Array<string | null>(k).fill(heavy !== last ? s : null); }).slice(0, 384);
}
export const thin = (f: Flat): [number, string][] => stack(f, true).flatMap((s, h) => s ? [[h, s] as [number, string]] : []);
/** то, что постройки спрашивают у земли: столбик и высота — одни на весь мир */
export class FlatTerrain {
  readonly stone = 'minecraft:stone'; /** формулы нет */ readonly density = { reset() { } } as unknown as Density; private col: Uint8Array;
  constructor(f: Flat) { this.col = Uint8Array.from(stack(f, false), s => !s ? AIR : s.startsWith('minecraft:water') ? WATER : s.startsWith('minecraft:lava') ? LAVA : STONE); }
  column(_x: number, _z: number, _min: number, height: number) { const o = new Uint8Array(height).fill(AIR); o.set(this.col); return o; }
  top(_x: number, _z: number, min: number, _height: number, floor = false) { let h = this.col.length; while (h && (floor ? this.col[h - 1] !== STONE : this.col[h - 1] === AIR)) h--; return min + h; }
}
/** VoidStartPlatformFeature: площадка 33×33 в «Пустоте» */
export class Plate { place(w: Region, _r: unknown, x: number, y: number, z: number) { if (Math.max(Math.abs(x >> 4), Math.abs(z >> 4)) > 1) return true; for (let b = z; b < z + 16; b++) for (let a = x; a < x + 16; a++) if (Math.max(Math.abs(a - 8), Math.abs(b - 8)) <= 16) w.set(a, y + 3, b, a === 8 && b === 8 ? 'minecraft:cobblestone' : 'minecraft:stone'); return true; } }
export type Ground = Pick<Terrain, 'column' | 'top' | 'stone' | 'density'>;
class FlatLands implements LandSource {
  readonly pal: Palette; private ids: Uint16Array; private zoom: Zoom; private biome: string;
  constructor(seed: bigint, f: Flat, pal: Palette) { this.pal = pal; this.zoom = new Zoom(seed); this.biome = f.biome; this.ids = new Uint16Array(384 * 256); stack(f, false).forEach((s, h) => { if (s) this.ids.fill(pal.id(s), h << 8, h + 1 << 8); }); }
  chunk = (cx: number, cz: number) => { const c = new Chunk(cx, cz, this.pal); c.ids.set(this.ids); c.zones = { ids: new Uint8Array(36 * 96), names: [this.biome], zoom: this.zoom }; c.freeze(); return c; };
  /** ChunkGenerator.getOrigin */ spawn = (): [number, number] => [8, 8];
}
/** толща мира: по формуле или слоями */
export async function landFor(seed: bigint, get: Files, gen?: number, dim?: Dim, opts?: WorldOpts): Promise<Lands | FlatLands> { const { flat } = planOf(opts, dim); return flat ? new FlatLands(seed, flat, new Palette()) : Lands.load(seed, get, gen, undefined, dim, opts); }

// Биомы и их цвета — как в Minecraft Java 26.3 (Biome.getGrassColor / getFoliageColor / getDryFoliageColor, GrassColor, FoliageColor,
// DryFoliageColor, BiomeSpecialEffects.GrassColorModifier, BiomeColors: среднее по 5×5 вокруг блока — «смешивание биомов» по умолчанию).
// Данные биомов (температура, осадки, цвета) — из данных игры (worldgen/biome); карты цветов — текстуры colormap/*.png.
// Без браузера: и ядро, и картинка.

import { patch } from './cold.ts';
import type { Folk } from '../entity/natural.ts';

/** фоновые звуки биома (AmbientSounds): гул по кругу, редкие добавки [звук, шанс за тик] и «настроение» — чем дольше в темноте, тем ближе */
export type Hum = { loop?: string, more: [string, number][], mood?: { ev: string, wait: number, span: number, off: number } };
export type BiomeInfo = { /** кто здесь появляется сам */ mobs?: Folk, t: number, d: number, water: number, grass?: number, foliage?: number, dry?: number, /** что летает в воздухе: частица и шанс на клетку */ air?: [string, number][], /** фоновые звуки */ hum?: Hum, /** музыка: обычная, в творческом, под водой; нет — как во всём измерении. quiet — громкость */ tunes?: { [k in 'default' | 'creative' | 'underwater']?: [string, number, number, boolean?] }, quiet?: number, /** цвет неба и дымки */ sky?: number, fog?: number, mod?: 'swamp' | 'dark_forest', snow?: boolean, /** тёплые пятна замёрзшего океана */ patches?: boolean };
export const BIOMES = new Map<string, BiomeInfo>();
export const DEFAULT_BIOME = 'plains';
const hex = (s?: string) => s == null ? undefined : parseInt(s.replace('#', ''), 16) & 0xffffff;
const short = (s: string) => s.replace('minecraft:', '');
/** gameplay/natural_mob_spawns → кто появляется */
function folkOf(a: Record<string, any>): Folk | undefined {
  const m = a['minecraft:gameplay/natural_mob_spawns'], q = m?.argument ?? m; if (!q?.spawns_by_category) return; const c = Object.entries(q.spawn_costs ?? {}) as [string, any][];
  const by = Object.fromEntries(Object.entries(q.spawns_by_category as Record<string, any[]>).map(([g, l]) => [g, l.map(e => [short(e.type), e.weight, e.count?.min_inclusive ?? e.count, e.count?.max_inclusive ?? e.count] as [string, number, number, number])]));
  return { by, chance: a['minecraft:gameplay/creature_world_gen_spawn_probability'], ...(c.length ? { cost: Object.fromEntries(c.map(([t, v]) => [short(t), [v.charge, v.energy_budget] as [number, number]])) } : {}) };
}
const list = (v: any) => v == null ? [] : Array.isArray(v) ? v : [v];
/** visual/ambient_particles, audio/ambient_sounds */
function airOf(a: Record<string, any>): { air?: [string, number][], hum?: Hum } {
  const P = a['minecraft:visual/ambient_particles'], air = list(P?.argument ?? P).map((p: any) => [short(p.particle?.type ?? p.particle), p.probability] as [string, number]), S = a['minecraft:audio/ambient_sounds'], s = S?.argument ?? S, ev = (v: any) => short(typeof v === 'string' ? v : v.sound_id);
  return { ...air.length ? { air } : {}, ...s ? { hum: { ...s.loop ? { loop: ev(s.loop) } : {}, more: list(s.additions).map((q: any) => [ev(q.sound), q.tick_chance] as [string, number]), ...s.mood ? { mood: { ev: ev(s.mood.sound), wait: s.mood.tick_delay, span: s.mood.block_search_extent, off: s.mood.offset } } : {} } } : {} };
}
/** данные биомов из игры (summary: worldgen/biome/data.min.json) */
export function setBiomeData(json: Record<string, any>) {
  BIOMES.clear();
  for (const [id, b] of Object.entries(json)) {
    const e = b.effects || {}, a = b.attributes || {}, c = (k: string) => { const v = a['minecraft:visual/' + k] ?? e[k]; return typeof v === 'string' ? hex(v) : typeof v === 'number' ? v & 0xffffff : undefined; };
    const m = a['minecraft:audio/background_music']; // BackgroundMusic; пустая — биом молчит
    BIOMES.set(id, { ...airOf(a), ...m ? { tunes: Object.fromEntries(Object.entries<any>(m).map(([k, q]) => [k, [String(q.sound).replace('minecraft:', ''), q.min_delay, q.max_delay, !!q.replace_current_music]])) } : {}, ...a['minecraft:audio/music_volume'] !== undefined ? { quiet: a['minecraft:audio/music_volume'] } : {}, mobs: folkOf(a), t: b.temperature, d: b.downfall, water: hex(e.water_color) ?? 0x3f76e4, grass: hex(e.grass_color), foliage: hex(e.foliage_color), dry: hex(e.dry_foliage_color), sky: c('sky_color'), fog: c('fog_color'),
      mod: e.grass_color_modifier === 'swamp' || e.grass_color_modifier === 'dark_forest' ? e.grass_color_modifier : undefined, snow: b.temperature_modifier === 'frozen' || b.temperature < .15 });
  }
}
// карты цветов 256×256 (RGBA): трава, листва, сухая листва
const MAPS: Record<'grass' | 'foliage' | 'dry', Uint8ClampedArray | null> = { grass: null, foliage: null, dry: null };
export function setColormap(k: 'grass' | 'foliage' | 'dry', px: Uint8ClampedArray) { MAPS[k] = px; }
/** цвета биомов и карты — для потока, где данных игры нет (render/meshPort.ts) */
export type Colors = { biomes: [string, BiomeInfo][], maps: typeof MAPS };
export const colors = (): Colors => ({ biomes: [...BIOMES].map(([k, { mobs, ...b }]) => [k, b]), maps: MAPS });
export function setColors(c: Colors) { BIOMES.clear(); for (const [k, b] of c.biomes) BIOMES.set(k, b); Object.assign(MAPS, c.maps); }
const DEF = { grass: 0x48b518, foliage: 0x48b518, dry: 0x8f6a46 }; // ColorMapColorUtil: вне карты — запасной цвет (как в игре)
/** ColorMapColorUtil.get: температура и осадки (0…1) → точка на карте */
function fromMap(k: 'grass' | 'foliage' | 'dry', temp: number, rain: number) {
  const m = MAPS[k]; if (!m) return DEF[k];
  rain *= temp; const x = Math.trunc((1 - temp) * 255), y = Math.trunc((1 - rain) * 255), i = y << 8 | x;
  if (i < 0 || i >= 65536) return DEF[k];
  return m[i * 4] << 16 | m[i * 4 + 1] << 8 | m[i * 4 + 2];
}
const cl = (v: number) => Math.min(1, Math.max(0, v));
export type Tint = 'grass' | 'foliage' | 'dry' | 'water';
/** цвет биома b в точке (x, z) для вида окраски */
export function biomeColor(kind: Tint, b: string, x: number, z: number) {
  const i = BIOMES.get(b) || BIOMES.get(DEFAULT_BIOME); if (!i) return kind === 'water' ? 0x3f76e4 : kind === 'grass' ? 0x91bd59 : kind === 'foliage' ? 0x77ab2f : 0x8f6a46;
  if (kind === 'water') return i.water;
  if (kind === 'foliage') return i.foliage ?? fromMap('foliage', cl(i.t), cl(i.d));
  if (kind === 'dry') return i.dry ?? fromMap('dry', cl(i.t), cl(i.d));
  let c = i.grass ?? fromMap('grass', cl(i.t), cl(i.d));
  if (i.mod === 'dark_forest') c = ((c & 0xfefefe) + 0x28340a) >> 1;
  else if (i.mod === 'swamp') c = patch(x * .0225, z * .0225) < -.1 ? 0x4c763c : 0x6a7039;
  return c;
}
/** BiomeColors.getAverage…: среднее по квадрату 5×5 вокруг блока (на той же высоте) */
export function blendColor(kind: Tint, biomeAt: (x: number, y: number, z: number) => string, x: number, y: number, z: number, /** граница биомов внутри клетки 4×4 (soft.ts): тогда каждый блок — отдельно */ mixed?: (x: number, y: number, z: number) => boolean, r = 2) {
  // биом хранится клетками 4×4: в квадрате 5×5 их от одной до четырёх, а не 25. Спрашиваем каждую раз и считаем столько раз, сколько в ней блоков, — сумма та же до единицы. Только на болоте цвет свой у каждого блока.
  // Клетка листвы 16×16×8, собранная на странице впервые, стоила до 14 мс, и почти всё — здесь (замер 2026-12-27)
  let R = 0, G = 0, B = 0; const n = (2 * r + 1) ** 2;
  for (let x0 = x - r; x0 <= x + r;) { const x1 = Math.min(x + r, x0 | 3); for (let z0 = z - r; z0 <= z + r;) { const z1 = Math.min(z + r, z0 | 3), b = biomeAt(x0, y, z0);
      if (mixed?.(x0, y, z0)) for (let X = x0, was = '', c = 0; X <= x1; X++) for (let Z = z0; Z <= z1; Z++) { const q = biomeAt(X, y, Z); if (q !== was || kind === 'grass' && BIOMES.get(q)?.mod) c = biomeColor(kind, was = q, X, Z); R += c >> 16 & 255; G += c >> 8 & 255; B += c & 255; }
      else if (kind === 'grass' && BIOMES.get(b)?.mod === 'swamp') for (let X = x0; X <= x1; X++) for (let Z = z0; Z <= z1; Z++) { const c = biomeColor(kind, b, X, Z); R += c >> 16 & 255; G += c >> 8 & 255; B += c & 255; }
      else { const c = biomeColor(kind, b, x0, z0), w = (x1 - x0 + 1) * (z1 - z0 + 1); R += (c >> 16 & 255) * w; G += (c >> 8 & 255) * w; B += (c & 255) * w; }
      z0 = z1 + 1; } x0 = x1 + 1; }
  return Math.trunc(R / n) << 16 | Math.trunc(G / n) << 8 | Math.trunc(B / n);
}
/** клетка биома (4×4×4, как в игре) */
export const quart = (x: number, y: number, z: number) => (x >> 2) + ',' + (y >> 2) + ',' + (z >> 2);

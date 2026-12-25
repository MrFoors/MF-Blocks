// Биомы и их цвета — как в Minecraft Java 26.3 (Biome.getGrassColor / getFoliageColor / getDryFoliageColor, GrassColor, FoliageColor,
// DryFoliageColor, BiomeSpecialEffects.GrassColorModifier, BiomeColors: среднее по 5×5 вокруг блока — «смешивание биомов» по умолчанию).
// Данные биомов (температура, осадки, цвета) — из данных игры (worldgen/biome); карты цветов — текстуры colormap/*.png.
// Без браузера: и ядро, и картинка.

export type BiomeInfo = { t: number, d: number, water: number, grass?: number, foliage?: number, dry?: number, /** цвет неба и дымки */ sky?: number, fog?: number, mod?: 'swamp' | 'dark_forest', snow?: boolean };
export const BIOMES = new Map<string, BiomeInfo>();
export const DEFAULT_BIOME = 'plains';
const hex = (s?: string) => s == null ? undefined : parseInt(s.replace('#', ''), 16) & 0xffffff;
/** данные биомов из игры (summary: worldgen/biome/data.min.json) */
export function setBiomeData(json: Record<string, any>) {
  BIOMES.clear();
  for (const [id, b] of Object.entries(json)) {
    const e = b.effects || {}, a = b.attributes || {}, c = (k: string) => { const v = a['minecraft:visual/' + k] ?? e[k]; return typeof v === 'string' ? hex(v) : typeof v === 'number' ? v & 0xffffff : undefined; };
    BIOMES.set(id, { t: b.temperature, d: b.downfall, water: hex(e.water_color) ?? 0x3f76e4, grass: hex(e.grass_color), foliage: hex(e.foliage_color), dry: hex(e.dry_foliage_color), sky: c('sky_color'), fog: c('fog_color'),
      mod: e.grass_color_modifier === 'swamp' || e.grass_color_modifier === 'dark_forest' ? e.grass_color_modifier : undefined, snow: b.temperature_modifier === 'frozen' || b.temperature < .15 });
  }
}
// карты цветов 256×256 (RGBA): трава, листва, сухая листва
const MAPS: Record<'grass' | 'foliage' | 'dry', Uint8ClampedArray | null> = { grass: null, foliage: null, dry: null };
export function setColormap(k: 'grass' | 'foliage' | 'dry', px: Uint8ClampedArray) { MAPS[k] = px; }
const DEF = { grass: 0x48b518, foliage: 0x48b518, dry: 0x8f6a46 }; // ColorMapColorUtil: вне карты — запасной цвет (как в игре)
/** ColorMapColorUtil.get: температура и осадки (0…1) → точка на карте */
function fromMap(k: 'grass' | 'foliage' | 'dry', temp: number, rain: number) {
  const m = MAPS[k]; if (!m) return DEF[k];
  rain *= temp; const x = Math.trunc((1 - temp) * 255), y = Math.trunc((1 - rain) * 255), i = y << 8 | x;
  if (i < 0 || i >= 65536) return DEF[k];
  return m[i * 4] << 16 | m[i * 4 + 1] << 8 | m[i * 4 + 2];
}
const cl = (v: number) => Math.min(1, Math.max(0, v));
// шум пятен болота (Biome.BIOME_INFO_NOISE): пятна светлой и тёмной травы; здесь — свой гладкий шум с теми же масштабом и порогом
function swampNoise(x: number, z: number) {
  const h = (i: number, j: number) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + 2345; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295 * 2 - 1; };
  const fx = Math.floor(x), fz = Math.floor(z), u = x - fx, v = z - fz, s = (t: number) => t * t * (3 - 2 * t);
  const a = h(fx, fz) + (h(fx + 1, fz) - h(fx, fz)) * s(u), b = h(fx, fz + 1) + (h(fx + 1, fz + 1) - h(fx, fz + 1)) * s(u);
  return a + (b - a) * s(v);
}
export type Tint = 'grass' | 'foliage' | 'dry' | 'water';
/** цвет биома b в точке (x, z) для вида окраски */
export function biomeColor(kind: Tint, b: string, x: number, z: number) {
  const i = BIOMES.get(b) || BIOMES.get(DEFAULT_BIOME); if (!i) return kind === 'water' ? 0x3f76e4 : kind === 'grass' ? 0x91bd59 : kind === 'foliage' ? 0x77ab2f : 0x8f6a46;
  if (kind === 'water') return i.water;
  if (kind === 'foliage') return i.foliage ?? fromMap('foliage', cl(i.t), cl(i.d));
  if (kind === 'dry') return i.dry ?? fromMap('dry', cl(i.t), cl(i.d));
  let c = i.grass ?? fromMap('grass', cl(i.t), cl(i.d));
  if (i.mod === 'dark_forest') c = ((c & 0xfefefe) + 0x28340a) >> 1;
  else if (i.mod === 'swamp') c = swampNoise(x * .0225, z * .0225) < -.1 ? 0x4c763c : 0x6a7039;
  return c;
}
/** BiomeColors.getAverage…: среднее по квадрату 5×5 вокруг блока (на той же высоте) */
export function blendColor(kind: Tint, biomeAt: (x: number, y: number, z: number) => string, x: number, y: number, z: number, r = 2) {
  let R = 0, G = 0, B = 0, n = 0;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) { const c = biomeColor(kind, biomeAt(x + dx, y, z + dz), x + dx, z + dz); R += c >> 16 & 255; G += c >> 8 & 255; B += c & 255; n++; }
  return Math.round(R / n) << 16 | Math.round(G / n) << 8 | Math.round(B / n);
}
/** клетка биома (4×4×4, как в игре) */
export const quart = (x: number, y: number, z: number) => (x >> 2) + ',' + (y >> 2) + ',' + (z >> 2);

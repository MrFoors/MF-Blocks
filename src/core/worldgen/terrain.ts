// Толща мира (шаги А1 и А2, docs/worldgen.md): формула плотности → камень или пусто, в пустом — вода, лава или воздух; потом бедрок и глубинный сланец.
// Жилы (четвёртый) встают между бедроком и сланцем, туннели — после, их клетки решает тот же aquifer с плотностью 0
import type { Chunk } from './chunk.ts';
import { Aquifer, AquiferWorld, AIR, LAVA, STONE, WATER } from './aquifer.ts';
import type { Mask } from './carver.ts';
import { Density, volume, type Files } from './density.ts';

const M = 'minecraft:', LIQUID = { [WATER]: M + 'water[level=0]', [LAVA]: M + 'lava[level=0]' };
/** слой с рваным краем (vertical_gradient): до lo — везде, с hi — нигде, между ними шанс падает */
type Edge = { random: ReturnType<ReturnType<Density['named']>['positional']>, lo: number, hi: number };
export class Terrain {
  readonly density: Density; private water: AquiferWorld; private s: any; private stone: string; private bedrock: Edge; private slate: Edge;
  private constructor(density: Density, settings: any) {
    this.density = density; this.s = settings; this.stone = settings.default_block; this.water = new AquiferWorld(density, settings.aquifers, settings.sea_level); const min = settings.noise.min_y, edge = (name: string, lo: number, hi: number): Edge => ({ random: density.named(name).positional(), lo, hi });
    this.bedrock = edge('bedrock_floor', min, min + 5); this.slate = edge('deepslate', 0, 8); // ponytail: числа правил material_rule/bedrock_floor и overworld/underground; разбор правил целиком — вместе с поверхностью
  }
  /** files — файлы игры из папки worldgen; extra — какие части формулы ещё понадобятся (жилы) */
  static async load(seed: bigint, files: Files, extra: any[] = []) {
    const s = await files('noise_settings/overworld.json'); return new Terrain(await Density.load(seed, [s.noise_router.final_density, ...Object.values(s.aquifers), ...extra], files), s);
  }
  /** примерная высота земли */ surface(x: number, z: number) { return this.water.surface(x, z); }
  /** А1: заполнить чанк. Возвращает расчёт воды — он же решает, чем заполнить туннели */
  fill(c: Chunk) {
    const { density: d } = this; d.reset(); const X = c.cx * 16, Z = c.cz * 16, p = d.sample(this.s.noise_router.final_density, volume(16, c.height, 16, X, c.min, Z)), a = new Aquifer(this.water, c.cx, c.cz, c.min, c.height), id = [c.pal.id(this.stone), 0, c.pal.id(LIQUID[WATER]), c.pal.id(LIQUID[LAVA])];
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { const col = (z * 16 + x) * c.height; for (let h = c.height - 1; h >= 0; h--) { const q = p[col + h], r = q > 0 ? STONE : a.cell(X + x, c.min + h, Z + z, q); if (r === AIR) continue; c.ids[h << 8 | z << 4 | x] = id[r]; if (r !== STONE && a.flows) c.marks.push([X + x, c.min + h, Z + z]); } }
    return a;
  }
  /** А3: туннели и каньоны. Клетку карты решает расчёт воды с плотностью 0: воздух, вода, лава, а у границы водоёмов камень остаётся */
  carve(c: Chunk, m: Mask, a: Aquifer) {
    if (!m.count) return; const X = c.cx * 16, Z = c.cz * 16, water = c.pal.id(LIQUID[WATER]), lava = c.pal.id(LIQUID[LAVA]), keep = c.pal.id(M + 'bedrock');
    for (let q = 0; q < 256; q++) for (let h = c.height - 1; h >= 0; h--) { const i = h << 8 | q; if (!m.cells[i] || c.ids[i] === keep) continue; const x = X + (q & 15), y = c.min + h, z = Z + (q >> 4), r = a.cell(x, y, z, 0); if (r === STONE) continue; c.ids[i] = r === WATER ? water : r === LAVA ? lava : 0; if (r !== AIR && a.flows) c.marks.push([x, y, z]); }
  }
  /** числа части формулы («overworld/ore_vein/richness») в клетках чанка: (z · 16 + x) · высота + (y − min). Годятся до следующего fill() */
  field(part: string, c: Chunk) { return this.density.sample(part, volume(16, c.height, 16, c.cx * 16, c.min, c.cz * 16)); }
  /** А2: материал — только вместо камня. vein — жила в этой клетке или ничего */
  material(c: Chunk, vein?: (x: number, y: number, z: number) => string | undefined) {
    const X = c.cx * 16, Z = c.cz * 16, stone = c.pal.id(this.stone), bed = c.pal.id(M + 'bedrock'), slate = c.pal.id(M + 'deepslate[axis=y]'), hit = (e: Edge, x: number, y: number, z: number) => y <= e.lo || y < e.hi && e.random.at(x, y, z).float() < 1 - (y - e.lo) / (e.hi - e.lo);
    for (let i = 0; i < c.ids.length; i++) { if (c.ids[i] !== stone) continue; const y = (i >> 8) + c.min, x = X + (i & 15), z = Z + (i >> 4 & 15); if (!vein && y >= this.slate.hi) break;
      if (hit(this.bedrock, x, y, z)) c.ids[i] = bed; else { const v = vein?.(x, y, z); if (v) c.ids[i] = c.pal.id(v); else if (hit(this.slate, x, y, z)) c.ids[i] = slate; } }
  }
}

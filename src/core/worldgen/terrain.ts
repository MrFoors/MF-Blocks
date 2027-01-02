// Толща мира (шаги А1 и А3, docs/worldgen.md): формула плотности → камень или пусто, в пустом — вода, лава или воздух.
// Материал (бедрок, жилы, поверхность, сланец) — surface.ts, туннели — после него, их клетки решает тот же aquifer с плотностью 0
import type { Chunk } from './chunk.ts';
import { Aquifer, AquiferWorld, still, AIR, LAVA, STONE, WATER } from './aquifer.ts';
import { beardFast, beardify, KERNEL, REACH, type Beard } from './beard.ts';
import { owner, R, startRust } from './rust.ts';
import type { Mask } from './carver.ts';
import type { Look } from './surface.ts';
import { Density, Rims, volume, type Files } from './density.ts';

const M = 'minecraft:', LIQUID = { [WATER]: M + 'water[level=0]', [LAVA]: M + 'lava[level=0]' };
type Water = Pick<Aquifer, 'cell' | 'flows'>;
/** окно поиска верха: кратно клетке плотности по высоте (8), иначе числа выйдут другими */ const STEP = 64;
export class Terrain {
  readonly density: Density; readonly settings: any; /** нет — мир без водоёмов: Незер */ private water: AquiferWorld | null; readonly stone: string; private slope: any; private rims = new Rims();
  /** выше этого земли не бывает: формула сходит на нет; в расширенном мире — только у самого верха */ private lid: number;
  private constructor(density: Density, settings: any, slope: any, lid: number) { this.lid = lid; startRust(KERNEL); this.slope = slope; this.density = density; this.settings = settings; this.stone = settings.default_block; this.water = settings.aquifers ? new AquiferWorld(density, settings.aquifers, settings.sea_level) : null; }
  /** files — файлы игры из папки worldgen; extra — какие части формулы ещё понадобятся (жилы, климат), noises — какие шумы (поверхность) */
  static async load(seed: bigint, files: Files, extra: any[] = [], noises: string[] = [], /** имя настроек мира */ name = 'overworld') {
    const s = await files(`noise_settings/${name}.json`), slope = s.aquifers && (await files(`density_function/overworld${name === 'overworld' ? '' : '_' + name}/sloped_cheese.json`)).input.left.left.input; return new Terrain(await Density.load(seed, [s.noise_router.final_density, s.noise_router.chunk_surface_level, ...Object.values(s.aquifers ?? {}), ...Object.keys(Object.assign({}, ...s.spawn_target)), ...extra], files, noises, s.legacy_random_source), s, slope, name === 'amplified' ? 320 : 256);
  }
  private wet(cx: number, cz: number, min: number, height: number) { return this.water ? new Aquifer(this.water, cx, cz, min, height) : still(this.settings.sea_level, LAVA); }
  /** столбик земли до поверхности и туннелей (getBaseColumn): что в каждой клетке снизу вверх — STONE, AIR, WATER, LAVA */
  column(x: number, z: number, min: number, height: number) {
    const { density: d } = this; d.reset(); const p = d.sample(this.settings.noise_router.final_density, volume(1, height, 1, x, min, z)), a = this.wet(x >> 4, z >> 4, min, height), out = new Uint8Array(height); for (let h = height - 1; h >= 0; h--) out[h] = p[h] > 0 ? STONE : a.cell(x, min + h, z, p[h]); return out;
  }
  private waters = new Map<string, Aquifer>();
  /** первый сверху свободный y столбика (getBaseHeight); floor — сквозь воду и лаву, до камня. То же, что искать в column(), но сверху и окнами:
   *  выше roof камня нет, а под найденным верхом считать незачем. Деревня спрашивает две сотни высот подряд */
  top(x: number, z: number, min: number, height: number, floor = false): number {
    if (!this.water) { const l = this.column(x, z, min, height); let h = height; while (h && (floor ? l[h - 1] !== STONE : l[h - 1] === AIR)) h--; return min + h; }
    const { density: d, slope: s } = this, cx = x >> 4, cz = z >> 4, key = cx + ',' + cz; let a = this.waters.get(key); d.reset(); if (!a) { if (this.waters.size > 256) this.waters.clear(); this.waters.set(key, a = new Aquifer(this.water, cx, cz, min, height)); }
    const v = volume(2, 1, 2, x & ~3, 0, z & ~3, 4, 1, 4), l = d.sample(s.left, v), k = d.sample(s.right, v); let up = 0; for (let i = 0; i < 4; i++) up = Math.max(up, k[i] > 0 ? 128 * (l[i] + 2 / k[i]) : Infinity); // та же граница, что в roof, — по углам своей клетки 4×4
    let hi = Math.min(height, Math.ceil((Math.max(Math.min(up, this.lid) + 9, a.high + 1, this.settings.sea_level) - min) / 8) * 8);
    for (; hi > 0; hi -= STEP) { const lo = Math.max(0, hi - STEP), p = d.sample(this.settings.noise_router.final_density, volume(1, hi - lo, 1, x, min + lo, z)); for (let h = hi - 1; h >= lo; h--) { const c = p[h - lo] > 0 ? STONE : a.cell(x, min + h, z, p[h - lo]); if (floor ? c === STONE : c !== AIR) return min + h + 1; } }
    return min;
  }
  /** примерная высота земли */ surface(x: number, z: number) { return this.water!.surface(x, z); }
  /** Выше этого y камня точно нет — там формулу не считаем (в игре считают весь столб; у нас это была половина работы). Плотность в узлах сетки —
   *  не больше (1 − y / 128 + рельеф) · крутизна + шум земли, а шум по модулю меньше 2: углы клетки дают до 2, доли октав в сумме — 1. */
  private roof(c: Chunk, beard?: Beard) {
    const { density: d, slope: s } = this, get = (part: any) => this.rims.fill(c.cx, c.cz, part === s.left ? 'a' : 'b', 5, 1, 1, () => new Float32Array(25), (x, z, nx, nz) => d.sample(part, volume(nx, 1, nz, c.cx * 16 + x * 4, 0, c.cz * 16 + z * 4, 4, 1, 4)));
    const a = get(s.left), k = get(s.right); let y = 0; for (let i = 0; i < 25; i++) y = Math.max(y, k[i] > 0 ? 128 * (a[i] + 2 / k[i]) : Infinity); y = Math.min(y, this.lid) + 9; // узлы — через 8, до следующего вверх плотность тянется
    if (beard) { for (const [q, floor] of beard.boxes) y = Math.max(y, q[4] + REACH + 1, q[1] + floor + REACH + 1); for (const j of beard.joints) y = Math.max(y, j[1] + REACH + 1); } return y;
  }
  /** А1: заполнить чанк; beard — постройки рядом, под которые подстроить землю. Возвращает расчёт воды — он же решает, чем заполнить туннели */
  fill(c: Chunk, beard?: Beard) {
    const { density: d } = this; d.reset(); const X = c.cx * 16, Z = c.cz * 16, a = this.wet(c.cx, c.cz, c.min, c.height), id = [c.pal.id(this.stone), 0, c.pal.id(LIQUID[WATER]), c.pal.id(LIQUID[LAVA])];
    const H = !(a instanceof Aquifer) ? c.deep : Math.min(c.height, Math.ceil((Math.max(this.roof(c, beard), a.high + 1, this.settings.sea_level) - c.min) / 32) * 32); // по 32 — чтобы у соседей чаще совпадало: общий край не считается дважды
    const p = d.sample(this.settings.noise_router.final_density, volume(16, H, 16, X, c.min, Z));
    if (R && a instanceof Aquifer) { // то же, что ниже, но на Rust (land.rs)
      R.P.set(p); R.begin(X, c.min, Z, H); if (beard) beardFast(R, beard); a.fast(R); const n = R.fill(id[STONE], id[WATER], id[LAVA]); c.ids.set(R.IDS.subarray(0, H << 8)); for (let i = 0; i < n; i++) { const m = R.MARKS[i]; c.marks.push([X + (m & 15), c.min + (m >> 8), Z + (m >> 4 & 15)]); } return a; }
    if (beard) beardify(p, beard, X, c.min, Z, H); // последнее слагаемое формулы
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { const col = (z * 16 + x) * H; for (let h = H - 1; h >= 0; h--) { const q = p[col + h], r = q > 0 ? STONE : a.cell(X + x, c.min + h, Z + z, q); if (r === AIR) continue; c.ids[h << 8 | z << 4 | x] = id[r]; if (r !== STONE && a.flows) c.marks.push([X + x, c.min + h, Z + z]); } }
    return a;
  }
  /** А3: туннели и каньоны. Клетку карты решает расчёт воды с плотностью 0: воздух, вода, лава, а у границы водоёмов камень остаётся.
   *  top — какой верх в этой клетке (Surface.build): срезали траву — земля под ходом становится травой. Порядок столбиков и отрезков — как в игре: от него зависит уклон */
  carve(c: Chunk, m: Mask, a: Water, top?: Look) {
    if (!m.count) return; const X = c.cx * 16, Z = c.cz * 16, water = c.pal.id(LIQUID[WATER]), lava = c.pal.id(LIQUID[LAVA]), keep = c.pal.id(M + 'bedrock'), dirt = c.pal.id(M + 'dirt'), grass = [c.pal.id(M + 'grass_block[snowy=false]'), c.pal.id(M + 'mycelium[snowy=false]')], { ids } = c;
    if (R && top?.module && owner() === (a as unknown) && c.height === 384) { // то же на Rust (surface.rs): чанк уже там
      R.T[8].set(m.cells); const n = R.carve(keep, dirt, grass[0], grass[1]); c.land(R.IDS); for (let i = 0; i < n; i++) { const m = R.MARKS[i]; c.marks.push([X + (m & 15), c.min + (m >> 8), Z + (m >> 4 & 15)]); } return; }
    for (let x = X; x < X + 16; x++) for (let z = Z; z < Z + 16; z++) { const q = (z & 15) << 4 | x & 15;
      for (let lo = 0; lo < c.height; lo++) { if (!m.cells[lo << 8 | q]) continue; let hi = lo; while (hi + 1 < c.height && m.cells[hi + 1 << 8 | q]) hi++; let green = false;
        for (let h = hi; h >= lo; h--) { const i = h << 8 | q, v = ids[i]; if (v === keep) continue; if (grass.includes(v)) green = true; const y = c.min + h, r = a.cell(x, y, z, 0); if (r === STONE) continue;
          const id = r === WATER ? water : r === LAVA ? lava : 0; c.dig(i, id); if (r !== AIR && a.flows) c.marks.push([x, y, z]); if (green && top && h && ids[i - 256] === dirt) { const s = top(x, y - 1, z, id > 0); if (s >= 0) c.paint(i - 256, s, x, y - 1, z); } }
        lo = hi; } }
  }
  /** числа части формулы («overworld/ore_vein/richness») в клетках чанка: (z · 16 + x) · высота + (y − min). Годятся до следующего fill() */
  field(part: string, c: Chunk) { return this.density.sample(part, volume(16, c.height, 16, c.cx * 16, c.min, c.cz * 16)); }
}

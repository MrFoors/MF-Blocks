// Лёд и снег по биому — как в Minecraft Java 26.3 (ServerLevel.tickChunk → tickPrecipitation; Biome.shouldFreeze, shouldSnow,
// coldEnoughToSnow). Таяние льда и снега от света (IceBlock, SnowLayerBlock.randomTick) — в grow.ts (случайные тики блоков).
// Каждый тик на каждый участок 16×16 — speed бросков с шансом 1/48: случайный столбец. Верх столбца (как карта высот MOTION_BLOCKING):
//  · вода-источник под ним в холодном биоме (< 0,15), свет блоков < 10, не со всех четырёх сторон вода — становится льдом (и без осадков);
//  · при осадках в холодном биоме — снег слоем (до «наибольшей высоты снега», по умолчанию 1 слой).
// Дождь гасит огонь — fluid.ts, мочит пашню — grow.ts. Когда идёт и когда кончается — skies.ts. Котёл наполняется дождём и снегом (handlePrecipitation).
import { parse, str } from './blocks.ts';
import { BIOMES } from './biomes.ts';
import { cold } from './cold.ts';
import { rained } from './cauldron.ts';
import { bright, survives } from './support.ts';

type Get = (x: number, y: number, z: number) => string | undefined;
const nameOf = (s?: string) => s ? parse(s).name : '';
const isWater = (s?: string) => !!s && (/^minecraft:(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b/.test(s) || s.includes('waterlogged=true'));

/** осадки биома: дождь, снег или ничего (пустыня, Край). Биом неизвестен — дождь */
export function fallsIn(biome: string, min: number, x: number, y: number, z: number): 'rain' | 'snow' | null {
  const id = biome.replace('minecraft:', ''), b = BIOMES.get(id) ?? BIOMES.get('minecraft:' + id); if (!((b?.d ?? 1) > 0) || /^(the_void|the_end|(small_)?end_\w+)$/.test(id)) return null;
  return b && (min < 0 ? cold(b.t, !!b.patches, x, y, z) : b.t < .15) ? 'snow' : 'rain'; // с высотой холодает только в мире, где море на 63
}
export class Weather {
  /** низ мира */ min = 0;
  speed = 3; snow = false; maxSnow = 1; // правила: randomTickSpeed, идут ли осадки, MAX_SNOW_ACCUMULATION_HEIGHT
  private changed = new Set<string>();
  private get: Get; private put: (x: number, y: number, z: number, s: string | null) => void; private rnd: () => number;
  private biomeAt: (x: number, y: number, z: number) => string; private areas: () => Iterable<[number, number]>; private top: (x: number, z: number) => number;
  private moves: (s: string) => boolean; private maxY: () => number;
  constructor(o: { get: Get, put: (x: number, y: number, z: number, s: string | null) => void, rnd: () => number, biomeAt: (x: number, y: number, z: number) => string,
    areas: () => Iterable<[number, number]>, top: (x: number, z: number) => number, blocksMotion: (s: string) => boolean, maxY: () => number, /** свет от блоков в клетке (world/light.ts); нет — ищем сами */ lit?: (x: number, y: number, z: number) => number }) { this.lit = o.lit;
    this.get = o.get; this.put = o.put; this.rnd = o.rnd; this.biomeAt = o.biomeAt; this.areas = o.areas; this.top = o.top; this.moves = o.blocksMotion; this.maxY = o.maxY;
  }
  take() { const c = [...this.changed]; this.changed.clear(); return c; }
  private set(x: number, y: number, z: number, s: string | null) { this.put(x, y, z, s); this.changed.add(x + ',' + y + ',' + z); }
  /** холодно для снега и льда (Biome.coldEnoughToSnow: температура < 0,15) */
  cold(x: number, y: number, z: number) { const b = BIOMES.get(this.biomeAt(x, y, z)); return !!b && (this.min < 0 ? cold(b.t, !!b.patches, x, y, z) : b.t < .15); } // с высотой холодает только в мире, где море на 63
  /** что падает с неба в этой клетке, если идут осадки (Biome.getPrecipitationAt) */
  falls(x: number, y: number, z: number) { return fallsIn(this.biomeAt(x, y, z), this.min, x, y, z); }
  /** над этим блоком кончается столбец осадков (MOTION_BLOCKING) */
  stops(s: string) { return this.moves(s) || isWater(s) || /^minecraft:lava\b/.test(s); }
  private lit?: (x: number, y: number, z: number) => number;
  private blockLight(x: number, y: number, z: number, need: number) { return this.lit ? this.lit(x, y, z) >= need : bright((a, b, c) => this.get(x + a, y + b, z + c), y - this.min, this.maxY() + 1 - this.min, need, false); }
  /** один тик игры: броски по участкам 16×16 */
  step() {
    if (this.speed <= 0) return;
    const ch = this.speed / 48, whole = Math.floor(ch), part = ch - whole; // speed бросков с шансом 1/48 — в среднем speed/48 столбцов (не крутим цикл speed раз: ×100 — это 300)
    for (const [ax, az] of this.areas()) for (let n = whole + (this.rnd() < part ? 1 : 0); n > 0; n--)
      this.column(ax + Math.floor(this.rnd() * 16), az + Math.floor(this.rnd() * 16));
  }
  /** верх столбца (MOTION_BLOCKING): первый сверху блок, который мешает движению или с жидкостью; topY — клетка над ним */
  private surface(x: number, z: number) {
    for (let y = this.top(x, z); y >= this.min; y--) { const s = this.get(x, y, z); if (s && this.stops(s)) return y + 1; }
    return this.min;
  }
  /** осадки в котёл: дождь — шанс 5 %, снег — 10 % */
  private fill(x: number, y: number, z: number) {
    const s = this.get(x, y, z); if (!s || !/cauldron\b/.test(s)) return; const f = this.falls(x, y, z), cold = f === 'snow'; if (!f) return; const to = this.rnd() < (cold ? .1 : .05) ? rained(s, cold) : null; if (to) this.set(x, y, z, to);
  }
  column(x: number, z: number) {
    const top = this.surface(x, z), below = top - 1;
    // лёд: вода-источник (ровно вода, не затопленный блок), свет блоков < 10, хотя бы с одной стороны не вода
    if (below >= this.min && this.cold(x, top, z)) {
      const s = this.get(x, below, z);
      if (s && /^minecraft:water\[level=0\]$/.test(s) && !this.blockLight(x, below, z, 10)
        && !(isWater(this.get(x - 1, below, z)) && isWater(this.get(x + 1, below, z)) && isWater(this.get(x, below, z - 1)) && isWater(this.get(x, below, z + 1)))) this.set(x, below, z, 'minecraft:ice');
    }
    if (this.snow && below >= 0) this.fill(x, below, z);
    // снег: только при осадках; пусто или снег, свет блоков < 10, снег там держится
    if (!this.snow || this.maxSnow <= 0 || !this.cold(x, top, z) || this.blockLight(x, top, z, 10)) return;
    const cur = this.get(x, top, z);
    if (cur && nameOf(cur) !== 'snow') return;
    if (cur) { const n = +parse(cur).props.layers || 1; if (n < Math.min(this.maxSnow, 8)) this.set(x, top, z, str('snow', { layers: String(n + 1) })); return; }
    const sn = 'minecraft:snow[layers=1]', bl = this.get(x, top - 1, z);
    if (/^minecraft:(ice|packed_ice|barrier)$/.test(bl || '')) return; // SnowLayerBlock.canSurvive: на льду не лежит
    if (survives(sn, (a, b, c) => this.get(x + a, top + b, z + c), top - this.min, this.maxY() - this.min)) this.set(x, top, z, sn);
  }
}

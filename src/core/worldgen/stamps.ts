// Украшения из шаблонов: колодец в пустыне, серный родник (TemplateFeature) и окаменелости (FossilFeature). Шаблоны — файлы игры .nbt, их читает хозяин.
// Случайное — у украшения одно на всё: им же решается, какой блок окаменелости выпал.
import type { GameRandom } from '../random.ts';
import type { Box } from '../structure/site.ts';
import { boxOf, stamp, type Template } from '../structure/template.ts';
import { legacyAt } from '../structure/random.ts';
import { settle } from '../world/support.ts';
import { oneOf, weighted, type Tags } from './blocks.ts';
import { Ground } from './built.ts';
import type { Region } from './chunk.ts';
import type { Feature } from './features.ts';

type V = [number, number, number]; type Json = any;
const WATER = 'minecraft:water[level=0]', ZERO: V = [0, 0, 0], bare = (s: string) => s.replace('minecraft:', ''), name = (s: string | undefined | null) => (s ?? 'air').replace(/^minecraft:|\[.*$/g, '');
/** обработчик шаблона: во что превратился блок; undefined — не ставить */
type Rule = (s: string | null, w: Region, r: GameRandom, p: V) => string | null | undefined;
/** обработчики из файла: блок уцелел (block_rot), чужое не трогать (protected_blocks), замена (rule). loot — таблица раскопок, если замена её кладёт */
export function rules(l: Json[], tags: Tags): { all: Rule[], loot: { block: string, table: string } | null } {
  let loot: { block: string, table: string } | null = null;
  const all = l.map((o): Rule => { switch (bare(o.processor_type)) {
    case 'block_rot': { const part = Math.fround(o.integrity); return (s, _w, r) => r.float() <= part ? s : undefined; }
    case 'protected_blocks': { const keep = oneOf(o.value, tags); return (s, w, _r, p) => keep.has(name(w.get(...p))) ? undefined : s; }
    case 'rule': { const to = o.rules.map((q: Json) => { const m = q.block_entity_modifier, from = bare(q.input_predicate.block), out = typeof q.output_state === 'string' ? q.output_state : q.output_state.id; if (bare(q.input_predicate.predicate_type) !== 'block_match') throw new Error('правило шаблона ' + q.input_predicate.predicate_type);
      if (m) loot = { block: from, table: bare(m.loot_table) }; return { from, out: bare(out) }; }); return s => { const n = name(s), q = to.find((q: Json) => q.from === n); return !q || q.out === n ? s : 'minecraft:' + q.out; }; } }
    throw new Error('обработчик шаблона ' + o.processor_type); });
  return { all, loot };
}
/** placeInWorld: поставить шаблон в точке at с поворотом r */
function put(w: Region, t: Template, at: V, r: number, rnd: GameRandom, { all, loot }: ReturnType<typeof rules>) {
  rnd.int(t.pals.length); const g = new Ground(w, new Map()), c: Box = [(w.cx - 1) * 16, -Infinity, (w.cz - 1) * 16, w.cx * 16 + 31, Infinity, w.cz * 16 + 31]; // ponytail: палитра у этих шаблонов одна, выбирать нечего
  stamp(g, t, at, r, ZERO, c, rnd, { still: true, turn: (s, x, y, z) => { for (const f of all) { const v = f(s, w, rnd, [x, y, z]); if (v === undefined) return undefined; s = v; } return s; } });
  for (const [k, d] of g.data) { const p = k.split(',').map(Number) as V, q = loot && name(w.get(...p)) === loot.block ? { ...d, LootTable: loot.table, LootTableSeed: String(legacyAt(0n, ...p).long()) } : d; w.chunk(p[0], p[2])!.data.set(k, q); }
  if (!t.pals[0].some(q => q.s?.startsWith('minecraft:water'))) return; const [x0, y0, z0, x1, y1, z1] = boxOf(t, at, r, ZERO);
  // в шаблоне все серные шипы — кончики: под кончиком становится толще. Больше ничего в этих шаблонах на соседей не смотрит
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const s = w.get(x, y, z); if (!s?.startsWith('minecraft:sulfur_spike')) continue; const n = settle(s, (a, b, c) => w.get(x + a, y + b, z + c), y - w.chunk(x, z)!.min); if (n && n !== s) w.set(x, y, z, n); }
  // родник прорезала пещера — вода потечёт
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (w.get(x, y, z) === WATER && (!w.get(x, y - 1, z) || !w.get(x - 1, y, z) || !w.get(x + 1, y, z) || !w.get(x, y, z - 1) || !w.get(x, y, z + 1))) w.chunk(x, z)?.marks.push([x, y, z]);
}
/** TemplateFeature: один из шаблонов по весу, повёрнут как попало, серединой в точке */
export class Stamp implements Feature {
  private pick: (r: GameRandom) => { t: Template, turns: number[] }; private how: ReturnType<typeof rules>;
  constructor(o: Json, tags: Tags, stock: Record<string, Template>) {
    const TURN = ['none', 'clockwise_90', '180', 'counterclockwise_90']; this.how = rules(o.processors?.processors ?? [], tags);
    this.pick = weighted(o.templates.map((e: Json) => ({ weight: e.weight, data: { t: stock[bare(e.data.id)], turns: e.data.rotations?.map((q: string) => TURN.indexOf(q)) ?? [0, 1, 2, 3] } })));
  }
  place(w: Region, rnd: GameRandom, x: number, y: number, z: number) {
    const { t, turns } = this.pick(rnd), r = turns[rnd.int(turns.length)], a = t.size[0] >> 1, b = t.size[2] >> 1; // к середине: на половину влево и на половину назад, считая от повёрнутого
    const [dx, dz] = [[-a, -b], [b, -a], [a, b], [-b, a]][r]; put(w, t, [x + dx, y, z + dz], r, rnd, this.how); return true;
  }
}
/** FossilFeature: кости и поверх них руда, на 15–24 блока ниже самой низкой земли над собой; на виду (много углов в пустоте) — нет */
export class Fossil implements Feature {
  private bones: Template[]; private ores: Template[]; private rot: ReturnType<typeof rules>; private ore: ReturnType<typeof rules>; private max: number;
  constructor(o: Json, tags: Tags, stock: Record<string, Template>) { const l = (q: string[]) => q.map(n => stock[bare(n)]); this.bones = l(o.fossil_structures); this.ores = l(o.overlay_structures); this.rot = rules(o.fossil_processors.processors, tags); this.ore = rules(o.overlay_processors.processors, tags); this.max = o.max_empty_corners_allowed; }
  place(w: Region, rnd: GameRandom, x: number, y: number, z: number) {
    const r = rnd.int(4), i = rnd.int(this.bones.length), t = this.bones[i], [sx, sz] = r % 2 ? [t.size[2], t.size[0]] : [t.size[0], t.size[2]], X = x - (sx >> 1), Z = z - (sz >> 1); let low = y;
    for (let a = 0; a < sx; a++) for (let b = 0; b < sz; b++) low = Math.min(low, w.top('OCEAN_FLOOR_WG', X + a, Z + b));
    const Y = Math.max(low - 15 - rnd.int(10), w.chunk(x, z)!.min + 10), at: V = [X + (r === 1 || r === 2 ? sx - 1 : 0), Y, Z + (r === 2 || r === 3 ? sz - 1 : 0)], c = boxOf(t, at, r, ZERO); let open = 0;
    for (const a of [c[0], c[3]]) for (const b of [c[1], c[4]]) for (const d of [c[2], c[5]]) if (/^(air|water|lava)$/.test(name(w.get(a, b, d)))) open++;
    if (open > this.max) return false; put(w, t, at, r, rnd, this.rot); put(w, this.ores[i], at, r, rnd, this.ore); return true;
  }
}

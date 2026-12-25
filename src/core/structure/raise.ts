// Постройка в мире редактора: собрать, узнать высоту, подровнять землю, поставить. Мир не трогает — отдаёт клетки одной правкой.
import type { World, Zone } from '../world/world.ts';
import { KINDS, NONE, assemble, hull, place } from './list.ts';
import { landOf, level } from './land.ts';
import { chest, type Treasure } from './chest.ts';
import { slotsOf } from '../world/containers.ts';
import { beOf } from '../../formats/nbt.ts';
import { Site, type Box, type Mob } from './site.ts';

export type Raised = { /** [клетка | «b:клетка», состояние | данные | null] */ cells: [string, string | null][], zone: Zone & { mobs: Mob[] }, /** части — для коробки-призрака */ boxes: Box[], /** низ ушёл под дно мира */ lost: boolean };

/** клад, на который покажет карта из корабля: ближайший в мире (findNearestMapStructure) */
function treasure(w: World, cell: string, ox: number, oz: number): Treasure | undefined {
  const [x, , z] = cell.split(',').map(Number); let best: Treasure | undefined, far = Infinity;
  for (const [n, { id, boxes: [b] }] of w.zones) { if (id !== 'buried_treasure') continue; const d = Math.hypot(b[0] - x - ox, b[2] - z - oz); if (d < far) { far = d; best = { x: b[0], z: b[2], map: +n }; } }
  return best;
}
/** x, z — середина постройки (куда нажали). Сборка всегда в чанке 0,0: одно число — одна и та же постройка в любом месте, до трещины.
 *  Каждый шаг — чанк: вызывающий может отдать кадр */
export function* raise(w: World, kind: string, seed: bigint, x: number, z: number, even: boolean, files = NONE): Generator<void, Raised> {
  const k = KINDS[kind], main = k.main(assemble(kind, seed, 0, 0, files)).box, ox = x - (main[0] + main[3] >> 1), oz = z - (main[2] + main[5] >> 1);
  let land = landOf(w, ox, oz), parts = assemble(kind, seed, 0, 0, files, land), site = new Site(land, true); yield* place(kind, seed, parts, site);
  const all = new Map<string, string | null>();
  if (even && k.ground) { // высота известна — подровнять и поставить заново на ровное
    const l = level(land, [k.main(parts).box], k.ground(parts), (a, b) => w.top(a + ox, b + oz));
    if (l.cells.size) { for (const [c, s] of l.cells) all.set(c, s); land = l.land; parts = assemble(kind, seed, 0, 0, files, land); site = new Site(land, true); yield* place(kind, seed, parts, site); }
  }
  for (const [c, s] of site.cells) all.set(c, s);
  const cells: [string, string | null][] = [];
  const at = (c: string) => { const [a, b, d] = c.split(',').map(Number); return `${a + ox},${b},${d + oz}`; };
  for (const [c, s] of all) { const q = at(c); if ((w.get(q) ?? null) !== s) cells.push([q, s]); }
  for (const [c, d] of site.data) { if (+c.split(',')[1] < 0) continue; // сундук — вещи по таблице и числу; остальное — как в схемах
    const t = d.LootTable && files.loot[d.LootTable]; if (d.LootTable && !t) continue;
    const l = t && chest(t, BigInt(d.LootTableSeed!), treasure(w, c, ox, oz), slotsOf(site.cells.get(c)) || 27), b = l ? d.id === 'minecraft:brushable_block' ? beOf({ item: l[0] }) : { Items: l } : beOf(d); if (b) cells.push(['b:' + at(c), JSON.stringify(b)]); }
  const move = (b: Box): Box => [b[0] + ox, b[1], b[2] + oz, b[3] + ox, b[4], b[5] + oz], boxes = parts.map(p => move(p.box));
  return { cells, boxes, lost: site.cut || parts.some(p => p.box[1] < land.min), zone: { id: kind, seed: String(seed), boxes: k.zone === 'full' ? [move(hull(parts)).map((v, i) => v + (k.wide ?? 0) * (i < 3 ? -1 : 1)) as Box] : boxes, ...(k.zone === 'full' ? { full: true } : {}), mobs: site.mobs.filter(m => m.y >= 0).map(({ loot, ...m }) => ({ ...m, ...(loot ? { items: chest(files.loot[loot.table], BigInt(loot.seed)) } : {}), x: m.x + ox, z: m.z + oz })) } };
}

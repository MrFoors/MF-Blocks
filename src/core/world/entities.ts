// Сущности (как в игре — entity): пока рамки, светящиеся рамки и картины. Слой данных отдельно от блоков —
// тип, клетка, сторона, свойства — тот же вид, в каком сервер Minecraft шлёт сущности клиенту (потом их сможет двигать сервер).
// Без интерфейса и без three.js — проверка: npm test (tests/entities.test.ts).

export type Ent = {
  id: number,
  type: string,                 // 'item_frame' | 'glow_item_frame' | 'painting'
  pos: number[],                // клетка (у картины — нижняя, с которой она тянется по R и вверх)
  facing: string,               // куда смотрит лицом (от стены): north…down
  item?: string,                // рамка: что в ней (имя предмета/блока)
  comps?: Record<string, unknown>, // …и свойства предмета (чары, износ)
  rot?: number,                 // рамка: поворот предмета 0…7 (по 45°)
  variant?: string,             // картина: 'kebab', 'skeleton'…
};
export type Variant = { id: string, w: number, h: number, asset: string };

export const ENT_ITEMS = ['item_frame', 'glow_item_frame', 'painting'];
export const isEntItem = (n: string) => ENT_ITEMS.includes(n);
export const DIR: Record<string, number[]> = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const CW: Record<string, string> = { north: 'east', east: 'south', south: 'west', west: 'north' };
const K = (c: number[]) => c.join(',');
// поворот модели под сторону (как y/x в blockstates): модель рамки/картины смотрит на север
export const ROT: Record<string, { x?: number, y?: number }> = { north: {}, east: { y: 90 }, south: { y: 180 }, west: { y: 270 }, up: { x: 270 }, down: { x: 90 } };
// картина тянется вправо по R (для лица на север — на восток) и вверх
export const along = (f: string) => DIR[CW[f]];

// клетки, которые сущность занимает, и клетки-опоры (стена за ней)
export function cells(e: Ent, vs?: Map<string, Variant>) {
  if (e.type !== 'painting') return [e.pos];
  const v = vs?.get(e.variant!) || { w: 1, h: 1 }, r = along(e.facing), out: number[][] = [];
  for (let i = 0; i < v.w; i++) for (let j = 0; j < v.h; j++) out.push([e.pos[0] + r[0] * i, e.pos[1] + j, e.pos[2] + r[2] * i]);
  return out;
}
export const supports = (e: Ent, vs?: Map<string, Variant>) => { const d = DIR[e.facing]; return cells(e, vs).map(c => [c[0] - d[0], c[1] - d[1], c[2] - d[2]]); };

/** что падает из рамки и картины и откуда (ItemFrame.dropItem): all — снесли целиком, нет — вынули предмет */
export function spill(e: Ent, all: boolean) {
  const d = DIR[e.facing], id = e.item?.split('#')[0].replace('minecraft:', '');
  return { at: e.pos.map((v, i) => v + .5 - d[i] * .46875), items: [...all ? [{ id: 'minecraft:' + e.type, count: 1 }] : [], ...id ? [{ id: 'minecraft:' + id, count: 1, ...(e.comps ? { components: e.comps } : {}) }] : []] };
}

// стоит ли (как HangingEntity.survives): за ней везде блок, в её клетках — пусто
export function survives(e: Ent, solid: (c: number[]) => boolean, empty: (c: number[]) => boolean, vs?: Map<string, Variant>, min = 0) {
  return supports(e, vs).every(solid) && cells(e, vs).every(c => c[1] >= min && empty(c));
}

// картина на стену: как в игре — самая большая по площади из тех, что влезают (среди равных — случайная); клетка нажатия — её якорь (anchor)
export function fitPainting(cell: number[], facing: string, vs: Variant[], ok: (e: Ent) => boolean, rnd = Math.random) {
  if (!CW[facing]) return null; // на пол и потолок картину не повесить
  const r = along(facing); let best: Ent[] = [], area = 0;
  for (const v of vs) {
    if (v.w * v.h < area) continue;
    const i = v.w - 1 - Math.floor((v.w - 1) / 2), j = Math.floor((v.h - 1) / 2);
    const e: Ent = { id: 0, type: 'painting', facing, variant: v.id, pos: [cell[0] - r[0] * i, cell[1] - j, cell[2] - r[2] * i] };
    if (!ok(e)) continue;
    if (v.w * v.h > area) { area = v.w * v.h; best = []; }
    best.push(e);
  }
  return best.length ? best[Math.floor(rnd() * best.length)] : null;
}

// ─── .schem: сущности как в NBT игры ─────────────────────────────────────
// Facing рамки — номер 3D-стороны (вниз 0, вверх 1, север 2, юг 3, запад 4, восток 5), facing картины — 2D (юг 0, запад 1, север 2, восток 3).
// Клетка — TileX/Y/Z и block_pos (новые версии), Pos — центр сущности, как считает игра (у картины чётной ширины/высоты — со сдвигом на полблока)
const F3 = ['down', 'up', 'north', 'south', 'west', 'east'], F2 = ['south', 'west', 'north', 'east'];
const CCW: Record<string, string> = { north: 'west', west: 'south', south: 'east', east: 'north' };
export function anchor(e: Ent, vs: Map<string, Variant>) { // клетка, которую игра считает местом картины (Painting.calculateBoundingBox)
  if (e.type !== 'painting') return e.pos;
  const v = vs.get(e.variant!) || { w: 1, h: 1 }, r = along(e.facing), i = v.w - 1 - Math.floor((v.w - 1) / 2), j = Math.floor((v.h - 1) / 2);
  return [e.pos[0] + r[0] * i, e.pos[1] + j, e.pos[2] + r[2] * i];
}
// JSON компонентов предмета (как их выгрузил MF-GameDump) → NBT: строки, числа, списки, вложенные
export const tag = (j: any): any[] => typeof j === 'string' ? [8, j] : typeof j === 'boolean' ? [1, +j] : typeof j === 'number' ? (Number.isInteger(j) ? [3, j] : [6, j])
  : Array.isArray(j) ? (j.length ? [9, [tag(j[0])[0], j.map(x => tag(x)[1])]] : [9, [1, []]]) : [10, Object.fromEntries(Object.entries(j).map(([k, v]) => [k, tag(v)]))];
// предмет в рамке: «potion#swiftness» → id + компоненты (comp — по имени варианта, из MF-GameDump); обратно — unComp
export function toNBT(e: Ent, vs: Map<string, Variant>, o: number[], comp: (n: string) => any = () => null) { // o — угол схемы (координаты в ней — от него)
  const a = anchor(e, vs), t = [a[0] - o[0], a[1] - o[1], a[2] - o[2]], d = DIR[e.facing];
  const p = [t[0] + .5 - d[0] * .46875, t[1] + .5 - d[1] * .46875, t[2] + .5 - d[2] * .46875];
  if (e.type === 'painting') { const v = vs.get(e.variant!) || { w: 1, h: 1 }, c = DIR[CCW[e.facing]], ow = v.w % 2 ? 0 : .5, oh = v.h % 2 ? 0 : .5; p[0] += c[0] * ow; p[2] += c[2] * ow; p[1] += oh; }
  const nbt: any = { Id: [8, 'minecraft:' + e.type], id: [8, 'minecraft:' + e.type], Pos: [9, [6, p]], TileX: [3, t[0]], TileY: [3, t[1]], TileZ: [3, t[2]], block_pos: [11, t] };
  if (e.type === 'painting') { nbt.facing = [1, F2.indexOf(e.facing)]; nbt.variant = [8, 'minecraft:' + e.variant]; }
  else { nbt.Facing = [1, F3.indexOf(e.facing)]; nbt.ItemRotation = [1, e.rot || 0]; if (e.item) { const c = comp(e.item); nbt.Item = [10, { id: [8, 'minecraft:' + e.item.split('#')[0]], count: [3, 1], ...(c ? { components: tag(c) } : {}) }]; } }
  return nbt;
}
// из NBT схемы (v2 — поля прямо в сущности, v3 — в Data) → Ent; o — куда класть угол схемы. Чужие сущности — null
export function fromNBT(n: any, vs: Map<string, Variant>, o: number[], unComp: (id: string, c: any) => string = id => id): Ent | null {
  const d = n.Data || n, type = String(n.Id || n.id || d.id || '').replace('minecraft:', '');
  if (!isEntItem(type)) return null;
  const bp = d.block_pos || (d.TileX != null ? [d.TileX, d.TileY, d.TileZ] : null) || (n.Pos || d.Pos)?.map(Math.floor); if (!bp) return null;
  const a = [bp[0] + o[0], bp[1] + o[1], bp[2] + o[2]];
  if (type === 'painting') {
    const facing = F2[d.facing ?? d.Facing ?? 2] || 'north', variant = String(d.variant || d.Motive || 'kebab').replace('minecraft:', '').toLowerCase();
    const v = vs.get(variant) || { w: 1, h: 1 }, r = along(facing), i = v.w - 1 - Math.floor((v.w - 1) / 2), j = Math.floor((v.h - 1) / 2);
    return { id: 0, type, facing, variant, pos: [a[0] - r[0] * i, a[1] - j, a[2] - r[2] * i] };
  }
  const id = d.Item?.id ? String(d.Item.id).replace('minecraft:', '') : undefined, item = id && d.Item.components ? unComp(id, d.Item.components) : id;
  return { id: 0, type, facing: F3[d.Facing ?? 2] || 'north', pos: a, item, rot: (d.ItemRotation || 0) & 7 };
}
export { K as cellKey };

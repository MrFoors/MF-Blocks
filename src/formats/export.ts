// Экспорт постройки во все ходовые форматы схем Minecraft (Java). Без зависимостей; сжатие gzip — снаружи (браузер).
// blocks — [x, y, z, "minecraft:имя[свойства]"] (координаты любые — сдвигаем к углу); воздух не передаётся.
//  · schem3 — Sponge v3: WorldEdit 7.3+, FAWE (1.20.4+);      · schem2 — Sponge v2: WorldEdit 7.0–7.2, FAWE, Amulet;
//  · litematic — Litematica (и Forgematica, Litematica-Fabric); · nbt — блок структур игры, Create, датапаки (structure);
//  · schematic — MCEdit / Schematica / старый WorldEdit (до 1.13: номера блоков, без поворотов);
//  · mcfunction — команды /setblock от того места, где стоишь (датапак, командный блок)
import { writeNBT, buildSchem, legacyName } from './nbt.ts';

// пятое — данные блока (блок-сущность игры) в виде NBT-полей без id: содержимое горшка ({ item: … })
export type B = [number, number, number, string, Record<string, any>?];
export const FORMATS = ['schem3', 'schem2', 'litematic', 'nbt', 'schematic', 'mcfunction'] as const;
export type Fmt = typeof FORMATS[number];
export const EXT: Record<Fmt, string> = { schem3: '.schem', schem2: '.schem', litematic: '.litematic', nbt: '.nbt', schematic: '.schematic', mcfunction: '.mcfunction' };
export const GZ: Record<Fmt, boolean> = { schem3: true, schem2: true, litematic: true, nbt: true, schematic: true, mcfunction: false };

/** сдвиг к углу (0,0,0), размеры */
export function norm(blocks: B[]) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const b of blocks) for (let i = 0; i < 3; i++) { const v = b[i] as number; if (v < mn[i]) mn[i] = v; if (v > mx[i]) mx[i] = v; }
  if (!blocks.length) return { W: 0, H: 0, L: 0, list: [] as B[], mn: [0, 0, 0] };
  return { W: mx[0] - mn[0] + 1, H: mx[1] - mn[1] + 1, L: mx[2] - mn[2] + 1, list: blocks.map(([x, y, z, s, d]) => [x - mn[0], y - mn[1], z - mn[2], s, d] as B), mn };
}
const split = (s: string) => { const i = s.indexOf('['); const name = i < 0 ? s : s.slice(0, i), props: Record<string, string> = {};
  if (i >= 0) for (const kv of s.slice(i + 1, -1).split(',')) { const [k, v] = kv.split('='); if (k) props[k] = v; } return { name, props }; };
const stateTag = (s: string) => { const { name, props } = split(s), ks = Object.keys(props);
  return ks.length ? { Name: [8, name], Properties: [10, Object.fromEntries(ks.map(k => [k, [8, props[k]]]))] } : { Name: [8, name] }; };
// id блок-сущности — как имя блока (minecraft:decorated_pot)
const beId = (s: string): any[] => [8, split(s).name.includes(':') ? split(s).name : 'minecraft:' + split(s).name];
// NBT → SNBT для команд: {item:{id:"minecraft:dirt",count:3}}
const snbt = ([t, v]: any[]): string => t === 10 ? '{' + Object.entries(v).map(([k, x]) => k + ':' + snbt(x as any[])).join(',') + '}' : t === 9 ? '[' + v[1].map((x: any) => snbt([v[0], x])).join(',') + ']'
  : t === 8 ? JSON.stringify(v) : t === 1 ? v + 'b' : t === 2 ? v + 's' : t === 4 ? v + 'L' : t === 5 ? v + 'f' : t === 6 ? v + 'd' : t === 11 ? '[I;' + v.join(',') + ']' : String(v);
/** биом в точке мира (без minecraft:) — для записи биомов */
export type BioAt = (x: number, y: number, z: number) => string;
const ns = (b: string) => b.includes(':') ? b : 'minecraft:' + b;
/** наше дополнение MFBlocks для форматов без биомов (.litematic, .nbt): по точке на клетку 4×4×4; другие программы его пропускают */
function mfBiomes(bio: BioAt | undefined, W: number, H: number, L: number, mn: number[]) {
  if (!bio) return {};
  const pal: string[] = [], at = new Map<string, number>(), cells: number[] = [];
  for (let y = 0; y < H; y += 4) for (let z = 0; z < L; z += 4) for (let x = 0; x < W; x += 4) {
    const px = Math.min(W - 1, x + 2), py = Math.min(H - 1, y + 2), pz = Math.min(L - 1, z + 2), b = bio(mn[0] + px, mn[1] + py, mn[2] + pz);
    let i = at.get(b); if (i === undefined) { at.set(b, i = pal.length); pal.push(b); } cells.push(px, py, pz, i);
  }
  return { MFBlocks: [10, { Biomes: [10, { Palette: [9, [8, pal]], Cells: [11, cells] }] }] };
}
const varint = (idx: Int32Array) => { const out: number[] = []; for (let v of idx) { while (v & ~127) { out.push((v & 127) | 128); v >>>= 7; } out.push(v); } return out; };

/** Sponge v3: { Schematic: { Version 3, Blocks: { Palette, Data, BlockEntities } } } */
export function schem3(blocks: B[], dataVersion: number, bio?: BioAt) {
  const { W, H, L, list, mn } = norm(blocks), pal: Record<string, number> = { 'minecraft:air': 0 }; let n = 1;
  const idx = new Int32Array(W * H * L); for (const [x, y, z, s] of list) idx[x + z * W + y * W * L] = pal[s] ??= n++;
  const bes = list.filter(b => b[4]).map(([x, y, z, s, d]) => ({ Pos: [11, [x, y, z]], Id: beId(s), Data: [10, { ...d, id: beId(s) }] })); // Sponge v3: данные — в Data
  return writeNBT('', { Schematic: [10, {
    Version: [3, 3], DataVersion: [3, dataVersion], Width: [2, W], Height: [2, H], Length: [2, L], Offset: [11, [0, 0, 0]],
    Blocks: [10, { Palette: [10, Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, [3, v]]))], Data: [7, varint(idx)], BlockEntities: [9, [10, bes]] }],
    ...(bio ? { Biomes: [10, biomes3(bio, W, H, L, mn)] } : {}),
    Entities: [9, [10, []]] }] });
}
/** Sponge v3: биом у каждого блока коробки (палитра + номера, как у блоков) */
function biomes3(bio: BioAt, W: number, H: number, L: number, mn: number[]) {
  const pal: Record<string, number> = {}; let n = 0; const idx = new Int32Array(W * H * L);
  for (let y = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) { const b = ns(bio(mn[0] + x, mn[1] + y, mn[2] + z)); idx[x + z * W + y * W * L] = pal[b] ??= n++; }
  return { Palette: [10, Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, [3, v]]))], Data: [7, varint(idx)] };
}
/** Litematica: один регион; номера палитры плотно в long[] (число может переходить через границу long), 0 — воздух */
export function litematic(blocks: B[], dataVersion: number, name = 'MF-Blocks', bio?: BioAt) {
  const { W, H, L, list, mn } = norm(blocks), pal = ['minecraft:air'], at = new Map<string, number>([['minecraft:air', 0]]);
  const vol = W * H * L, idx = new Int32Array(vol);
  for (const [x, y, z, s] of list) { let v = at.get(s); if (v === undefined) { v = pal.length; pal.push(s); at.set(s, v); } idx[x + z * W + y * W * L] = v; } // x, потом z, потом y
  const bits = Math.max(2, 32 - Math.clz32(pal.length - 1)), words = new Uint32Array(Math.ceil(vol * bits / 64) * 2);
  for (let i = 0; i < vol; i++) { const v = idx[i]; if (!v) continue; for (let b = 0, bit = i * bits; b < bits; b++, bit++) if (v >> b & 1) words[bit >>> 5] |= 1 << (bit & 31); }
  const longs: bigint[] = []; for (let i = 0; i < words.length; i += 2) longs.push(BigInt.asIntN(64, BigInt(words[i]) | BigInt(words[i + 1]) << 32n));
  const now = BigInt(Date.now()), xyz = (x: number, y: number, z: number) => [10, { x: [3, x], y: [3, y], z: [3, z] }];
  return writeNBT('', {
    Version: [3, 6], SubVersion: [3, 1], MinecraftDataVersion: [3, dataVersion],
    Metadata: [10, { Name: [8, name], Author: [8, 'MF-Blocks'], Description: [8, ''], RegionCount: [3, 1], TotalBlocks: [3, list.length], TotalVolume: [3, vol],
      EnclosingSize: xyz(W, H, L), TimeCreated: [4, now], TimeModified: [4, now] }],
    Regions: [10, { [name]: [10, { Position: xyz(0, 0, 0), Size: xyz(W, H, L), BlockStatePalette: [9, [10, pal.map(stateTag)]], BlockStates: [12, longs],
      TileEntities: [9, [10, list.filter(b => b[4]).map(([x, y, z, s, d]) => ({ x: [3, x], y: [3, y], z: [3, z], id: beId(s), ...d }))]], Entities: [9, [10, []]], PendingBlockTicks: [9, [10, []]], PendingFluidTicks: [9, [10, []]] }] }],
    ...mfBiomes(bio, W, H, L, mn),
  });
}
/** структура игры (.nbt из блока структур): палитра + все клетки коробки (воздух тоже — при загрузке он заменяет, как в игре) */
export function structure(blocks: B[], dataVersion: number, bio?: BioAt) {
  const { W, H, L, list, mn } = norm(blocks), pal = ['minecraft:air'], at = new Map<string, number>([['minecraft:air', 0]]), grid = new Int32Array(W * H * L), data = new Map<number, any>();
  for (const [x, y, z, s, d] of list) { let v = at.get(s); if (v === undefined) { v = pal.length; pal.push(s); at.set(s, v); } grid[x + z * W + y * W * L] = v; if (d) data.set(x + z * W + y * W * L, { ...d, id: beId(s) }); }
  const cells: any[] = [];
  for (let y = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) { const i = x + z * W + y * W * L, d = data.get(i); cells.push({ pos: [9, [3, [x, y, z]]], state: [3, grid[i]], ...(d ? { nbt: [10, d] } : {}) }); }
  return writeNBT('', { DataVersion: [3, dataVersion], size: [9, [3, [W, H, L]]], palette: [9, [10, pal.map(stateTag)]], blocks: [9, [10, cells]], entities: [9, [10, []]], ...mfBiomes(bio, W, H, L, mn) });
}
// имя (без свойств) → [номер, данные] старых версий; чего до 1.13 не было — пропускаем
let LEGACY: Map<string, number[]> | null = null;
const legacyOf = (name: string) => {
  if (!LEGACY) { LEGACY = new Map(); for (let id = 1; id < 256; id++) for (let d = 0; d < 16; d++) { const n = legacyName(id, d); if (n && !LEGACY.has(n)) LEGACY.set(n, [id, d]); } }
  return LEGACY.get(name) || LEGACY.get(name.replace(/^minecraft:short_grass$/, 'minecraft:grass'));
};
/** MCEdit / Schematica .schematic (Materials: Alpha): номер и данные блока; повороты, половинки — по умолчанию. Ответ: NBT и сколько блоков не нашлось */
export function legacySchematic(blocks: B[]) {
  const { W, H, L, list } = norm(blocks), ids = new Uint8Array(W * H * L), data = new Uint8Array(W * H * L); let missing = 0;
  for (const [x, y, z, s] of list) { const m = legacyOf(split(s).name); if (!m) { missing++; continue; } const i = x + z * W + y * W * L; ids[i] = m[0]; data[i] = m[1]; }
  return { nbt: writeNBT('Schematic', { Width: [2, W], Height: [2, H], Length: [2, L], Materials: [8, 'Alpha'], Blocks: [7, ids], Data: [7, data], Entities: [9, [10, []]], TileEntities: [9, [10, []]] }), missing };
}
/** команды: /setblock от точки, где стоит игрок (~ ~ ~ — нижний северо-западный угол постройки) */
export function mcfunction(blocks: B[]) {
  const { list } = norm(blocks);
  return '# MF-Blocks: постройка командами (запусти, стоя там, где будет её нижний северо-западный угол)\n' + list.map(([x, y, z, s, d]) => `setblock ~${x} ~${y} ~${z} ${s}${d ? snbt([10, d]) : ''}`).join('\n') + '\n';
}
/** любой формат → байты (без gzip) и предупреждение, если что-то потерялось */
export function exportAs(fmt: Fmt, blocks: B[], dataVersion: number, ents?: (o: number[]) => any[], cellsExtra?: number[][], bio?: BioAt): { bytes: Uint8Array, lost?: number } {
  switch (fmt) {
    case 'schem3': return { bytes: schem3(blocks, dataVersion, bio) };
    case 'schem2': return { bytes: buildSchem(blocks, dataVersion, ents, cellsExtra, bio) }; // v2 — с рамками и картинами
    case 'litematic': return { bytes: litematic(blocks, dataVersion, 'MF-Blocks', bio) };
    case 'nbt': return { bytes: structure(blocks, dataVersion, bio) };
    case 'schematic': { const r = legacySchematic(blocks); return { bytes: r.nbt, lost: r.missing }; }
    case 'mcfunction': return { bytes: new TextEncoder().encode(mcfunction(blocks)) };
  }
}

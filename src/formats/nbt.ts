// NBT + схемы Minecraft: Sponge .schem (v2 запись, v2/v3 чтение), Litematica .litematic, структуры .nbt, старые MCEdit .schematic. Без зависимостей.
import { readNest } from '../core/world/block/entity/spawner.ts';
import { readTrial } from '../core/world/block/entity/trial.ts';
import { readBanner } from '../core/world/banner.ts';
import { readSign } from '../core/world/sign.ts';

export function writeNBT(name, obj) {
  const o = [];
  const u8 = v => o.push(v & 255);
  const i16 = v => { u8(v >> 8); u8(v); };
  const i32 = v => { u8(v >> 24); u8(v >> 16); u8(v >> 8); u8(v); };
  const enc = new TextEncoder();
  const str = s => { const b = enc.encode(s); i16(b.length); for (const x of b) o.push(x); };
  const pay = (t, v) => {
    switch (t) {
      case 1: u8(v); break;
      case 2: i16(v); break;
      case 3: i32(v); break;
      case 4: { const x = BigInt(v); i32(Number(BigInt.asIntN(32, x >> 32n))); i32(Number(BigInt.asIntN(32, x))); break; }
      case 5: { const d = new DataView(new ArrayBuffer(4)); d.setFloat32(0, v); for (let i = 0; i < 4; i++) u8(d.getUint8(i)); break; }
      case 6: { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, v); for (let i = 0; i < 8; i++) u8(d.getUint8(i)); break; }
      case 7: i32(v.length); for (const x of v) u8(x); break;
      case 8: str(v); break;
      case 9: { const [et, arr] = v; u8(et); i32(arr.length); for (const x of arr) pay(et, x); break; }
      case 10: for (const k in v) { u8(v[k][0]); str(k); pay(v[k][0], v[k][1]); } u8(0); break;
      case 11: i32(v.length); v.forEach(i32); break;
      case 12: i32(v.length); for (const x of v) { i32(Number(BigInt.asIntN(32, x >> 32n))); i32(Number(BigInt.asIntN(32, x))); } break;
      default: throw new Error('nbt type ' + t);
    }
  };
  u8(10); str(name); pay(10, obj);
  return Uint8Array.from(o);
}

export function readNBT(buf) {
  const d = new DataView(buf), td = new TextDecoder();
  let p = 0;
  const str = () => { const n = d.getUint16(p); p += 2; const s = td.decode(new Uint8Array(buf, p, n)); p += n; return s; };
  const n32 = () => { const n = d.getInt32(p); p += 4; return n; };
  const pay = t => {
    switch (t) {
      case 1: return d.getInt8(p++);
      case 2: { const v = d.getInt16(p); p += 2; return v; }
      case 3: return n32();
      case 4: { const v = d.getBigInt64(p); p += 8; return v; }
      case 5: { const v = d.getFloat32(p); p += 4; return v; }
      case 6: { const v = d.getFloat64(p); p += 8; return v; }
      case 7: { const n = n32(); const v = new Uint8Array(buf, p, n); p += n; return v; }
      case 8: return str();
      case 9: { const et = d.getUint8(p++), n = n32(), a = []; for (let i = 0; i < n; i++) a.push(pay(et)); return a; }
      case 10: { const o = {}; for (;;) { const tt = d.getUint8(p++); if (!tt) return o; const k = str(); o[k] = pay(tt); } }
      case 11: { const n = n32(), a = []; for (let i = 0; i < n; i++) a.push(n32()); return a; }
      case 12: { const n = n32(), a = []; for (let i = 0; i < n; i++) { a.push(d.getBigInt64(p)); p += 8; } return a; }
      default: throw new Error('nbt type ' + t);
    }
  };
  const t = d.getUint8(p++); str();
  return pay(t);
}

// blocks: [[x,y,z,"minecraft:stone"], ...] -> несжатый NBT (Sponge v2, читает WorldEdit/FAWE)
// ents(угол) → сущности в NBT (core/world/entities.ts toNBT); cellsExtra — их клетки: схема должна их вместить
export function buildSchem(blocks, dataVersion = 3955, ents?: (o: number[]) => any[], cellsExtra: number[][] = [], bio?: (x: number, y: number, z: number) => string) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const b of [...blocks, ...cellsExtra]) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], b[i]); mx[i] = Math.max(mx[i], b[i]); }
  const W = mx[0] - mn[0] + 1, H = mx[1] - mn[1] + 1, L = mx[2] - mn[2] + 1;
  const pal = { 'minecraft:air': 0 };
  let n = 1;
  const idx = new Int32Array(W * H * L);
  for (const [x, y, z, s] of blocks) idx[(x - mn[0]) + (z - mn[2]) * W + (y - mn[1]) * W * L] = pal[s] ??= n++;
  const id = (s: string) => [8, s.replace(/\[.*$/, '')], bes = blocks.filter(b => b[4]).map(([x, y, z, s, d]) => ({ Pos: [11, [x - mn[0], y - mn[1], z - mn[2]]], Id: id(s), id: id(s), ...d })); // Sponge v2: поля — прямо в записи
  const data = [];
  for (let v of idx) { while (v & ~127) { data.push((v & 127) | 128); v >>>= 7; } data.push(v); }
  const palC = {};
  for (const s in pal) palC[s] = [3, pal[s]];
  return writeNBT('Schematic', {
    Version: [3, 2], DataVersion: [3, dataVersion],
    Width: [2, W], Height: [2, H], Length: [2, L],
    Offset: [11, [0, 0, 0]], PaletteMax: [3, n], Palette: [10, palC],
    BlockData: [7, data], BlockEntities: [9, [10, bes]], Entities: [9, [10, ents ? ents(mn) : []]],
    ...(bio ? biomes2(bio, W, H, L, mn) : {}),
  });
}
/** Sponge v2: биом у столбца (x, z) — берём середину высоты */
function biomes2(bio: (x: number, y: number, z: number) => string, W: number, H: number, L: number, mn: number[]) {
  const pal: Record<string, number> = {}; let n = 0; const data: number[] = [];
  for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) { let v = pal['minecraft:' + bio(mn[0] + x, mn[1] + (H >> 1), mn[2] + z)] ??= n++; while (v & ~127) { data.push((v & 127) | 128); v >>>= 7; } data.push(v); }
  return { BiomePaletteMax: [3, n], BiomePalette: [10, Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, [3, v]]))], BiomeData: [7, data] };
}

// разобранный NBT -> {W,H,L,blocks} (без воздуха)
export function parseSchem(root) {
  const s = root.Schematic || root;
  const W = s.Width & 65535, H = s.Height & 65535, L = s.Length & 65535;
  const pal = s.Palette || s.Blocks?.Palette, data = s.BlockData || s.Blocks?.Data;
  if (!pal || !data) throw new Error('not a sponge schematic');
  const rev = [];
  for (const k in pal) rev[pal[k]] = k;
  const blocks = [];
  let i = 0, p = 0;
  while (p < data.length) {
    let v = 0, sh = 0, b;
    do { b = data[p++]; v |= (b & 127) << sh; sh += 7; } while (b & 128);
    const st = rev[v];
    if (st && !/^minecraft:(cave_|void_)?air$/.test(st)) {
      const r = i % (W * L);
      blocks.push([r % W, Math.floor(i / (W * L)), Math.floor(r / W), st]);
    }
    i++;
  }
  // блок-сущности: v3 — Blocks.BlockEntities (поля в Data), v2 — BlockEntities, v1 — TileEntities (поля прямо в записи); Pos — от угла
  const bes: Be = []; for (const t of s.Blocks?.BlockEntities || s.BlockEntities || s.TileEntities || []) { const p = t?.Pos; if (!p || p.length < 3) continue; const d = beOf(t.Data || t); if (d) bes.push([p[0], p[1], p[2], d]); }
  return { W, H, L, blocks, entities: s.Entities || [], bio: schemBiomes(s, W, H, L) ?? extBiomes(root), bes };
}
const varints = (d: ArrayLike<number>) => { const out: number[] = []; for (let p = 0; p < d.length;) { let v = 0, sh = 0, b; do { b = d[p++] & 255; v |= (b & 127) << sh; sh += 7; } while (b & 128); out.push(v); } return out; };
const bname = (n: string) => n.replace(/^minecraft:/, '');
/** биомы Sponge: v3 — у каждого блока (Biomes: Palette + Data), v2 — у столбца (BiomePalette + BiomeData). Ответ — по точке на клетку 4×4×4 */
function schemBiomes(s: any, W: number, H: number, L: number): Bio | undefined {
  const v3 = s.Biomes?.Palette && s.Biomes?.Data, pal = v3 ? s.Biomes.Palette : s.BiomePalette, data = v3 ? s.Biomes.Data : s.BiomeData;
  if (!pal || !data) return;
  const rev: string[] = []; for (const k in pal) rev[pal[k]] = bname(k);
  const ids = varints(data), out: Bio = [];
  for (const [x, y, z] of quarts(W, H, L)) { const b = rev[ids[v3 ? x + z * W + y * W * L : x + z * W]]; if (b) out.push([x, y, z, b]); }
  return out;
}
/** точки — середины клеток 4×4×4 коробки W×H×L (у края — последний блок) */
function* quarts(W: number, H: number, L: number) { for (let y = 0; y < H; y += 4) for (let z = 0; z < L; z += 4) for (let x = 0; x < W; x += 4) yield [Math.min(W - 1, x + 2), Math.min(H - 1, y + 2), Math.min(L - 1, z + 2)]; }
/** наше дополнение MFBlocks (в .litematic и .nbt биомов нет — другие программы его пропускают): палитра и [x, y, z, номер]… */
export function extBiomes(root: any): Bio | undefined {
  const b = root?.MFBlocks?.Biomes; if (!b?.Palette || !b.Cells) return;
  const out: Bio = [], c = b.Cells; for (let i = 0; i + 3 < c.length; i += 4) out.push([c[i], c[i + 1], c[i + 2], b.Palette[c[i + 3]]]);
  return out;
}
export type Bio = [number, number, number, string][];

// ─── ДРУГИЕ ФОРМАТЫ ──────────────────────────────────────────────────────
export const AIR = /^minecraft:(cave_|void_)?air$|^minecraft:structure_void$/;
/** состояние из палитры: до 26.x — { Name, Properties }; с 26.x (DataVersion 5000+) — строка «minecraft:камень» или { id, properties };
 *  в списке разных типов игра заворачивает строку в { "": строка } */
export const stateOf = (e: any): string => {
  if (typeof e === 'string') return e; if (e && typeof e[''] === 'string') return e[''];
  const p = e?.Properties || e?.properties || {}, ks = Object.keys(p); return (e?.Name ?? e?.id) + (ks.length ? '[' + ks.map(k => k + '=' + p[k]).join(',') + ']' : '');
};
type Out = { W: number, H: number, L: number, blocks: [number, number, number, string][], bio?: Bio, bes?: Be }; // bio — биом в точках (по одной на клетку 4×4×4)
/** данные блоков (блок-сущности): предметы контейнеров ({ Items }) и горшка ({ pot }) — в координатах блоков */
export type Be = [number, number, number, any][];
/** NBT → числа без bigint (JSON) */
const plain = (v: any): any => typeof v === 'bigint' ? Number(v) : Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v as any, plain) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v;
const rid = (id: any) => typeof id === 'string' && id ? (id.includes(':') ? id : 'minecraft:' + id) : null;
/** поля блок-сущности → данные клетки: предметы (Items: слот, id, count — у старых схем Count) и предмет горшка; иначе null */
/** предмет из NBT (id, count, components) или null */
const itemOf = (i: any) => i && rid(i.id) && !/:air$/.test(i.id) ? { id: rid(i.id), count: Number(i.count ?? i.Count ?? 1), ...(i.components ? { components: plain(i.components) } : {}) } : null;
/** числа блок-сущностей, что храним: резная полка, кафедра, варочная стойка, проигрыватель */
export const BE_NUMS = ['last_interacted_slot', 'Page', 'BrewTime', 'Fuel', 'total_fuel', 'total_brew_time', 'speed_multiplier', 'ticks_since_song_started'];
export function beOf(raw: any): any | null {
  if (!raw || typeof raw !== 'object') return null;
  const o: any = {};
  if (Array.isArray(raw.Items)) {
    const Items = raw.Items.map((i: any) => ({ Slot: Number(i?.Slot ?? 0) & 255, id: rid(i?.id), count: Number(i?.count ?? i?.Count ?? 1), ...(i?.components ? { components: plain(i.components) } : {}) }))
      .filter((i: any) => i.id && i.count > 0 && !/:air$/.test(i.id));
    const dis = Array.isArray(raw.disabled_slots) || ArrayBuffer.isView(raw.disabled_slots) ? Array.from(raw.disabled_slots as ArrayLike<number>).map(Number) : [];
    if (Items.length) o.Items = Items; if (dis.length) o.disabled_slots = dis;
  }
  for (const f of ['Book', 'RecordItem']) { const it = itemOf(raw[f]); if (it) o[f] = it; } // книга на кафедре, пластинка
  for (const f of BE_NUMS) if (raw[f] !== undefined && raw[f] !== null && !isNaN(Number(raw[f]))) o[f] = Number(raw[f]);
  if (Array.isArray(raw.bees) && raw.bees.length) o.bees = plain(raw.bees); if (raw.flower_pos && (o.bees || /beehive|bee_nest/.test(String(raw.id ?? raw.Id)))) o.flower_pos = plain(raw.flower_pos); // улей
  if (/beacon$/i.test(String(raw.id ?? raw.Id))) for (const f of ['primary_effect', 'secondary_effect']) if (typeof raw[f] === 'string') o[f] = rid(raw[f]); // маяк (до 1.20.2 — номера: старые построят заново)
  Object.assign(o, readTrial(raw, plain) ?? readNest(raw, plain)); // рассадник испытаний, хранилище, рассадник
  Object.assign(o, readSign(raw)); // табличка
  Object.assign(o, plain(readBanner(raw))); // флаг
  if (Object.keys(o).length) return o;
  const it = itemOf(raw.item); if (it) return { pot: it };
  return null;
}
const box = (blocks: Out['blocks'], bio?: Bio, bes?: Be): Out => { // сдвиг к (0,0,0) и размеры (биомы и данные блоков — тем же сдвигом)
  if (!blocks.length) return { W: 0, H: 0, L: 0, blocks };
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; // циклом: в больших схемах миллионы блоков
  for (const b of blocks) for (let i = 0; i < 3; i++) { const v = b[i] as number; if (v < mn[i]) mn[i] = v; if (v > mx[i]) mx[i] = v; }
  return { W: mx[0] - mn[0] + 1, H: mx[1] - mn[1] + 1, L: mx[2] - mn[2] + 1, blocks: blocks.map(([x, y, z, st]) => [x - mn[0], y - mn[1], z - mn[2], st]), bio: bio?.map(([x, y, z, b]) => [x - mn[0], y - mn[1], z - mn[2], b]), bes: bes?.map(([x, y, z, d]) => [x - mn[0], y - mn[1], z - mn[2], d]) };
};
// Litematica: регионы; номера в палитре плотно упакованы в long[] (число может переходить через границу long)
export function parseLitematic(root): Out {
  const out: Out['blocks'] = [], bes: Be = [];
  for (const r of Object.values(root.Regions) as any[]) {
    const pal = r.BlockStatePalette.map(stateOf), bits = Math.max(2, Math.ceil(Math.log2(pal.length))), sz = [r.Size.x, r.Size.y, r.Size.z];
    const [sx, sy, sz_] = sz.map(Math.abs), o = [r.Position.x, r.Position.y, r.Position.z].map((p, i) => p + (sz[i] < 0 ? sz[i] + 1 : 0));
    const w = new Uint32Array(r.BlockStates.length * 2); // long → два 32-битных слова, младшее первым
    r.BlockStates.forEach((v: bigint, i: number) => { w[i * 2] = Number(BigInt.asUintN(32, v)); w[i * 2 + 1] = Number(BigInt.asUintN(32, v >> 32n)); });
    for (let i = 0, n = sx * sy * sz_; i < n; i++) {
      let v = 0; for (let b = 0, bit = i * bits; b < bits; b++, bit++) v |= ((w[bit >>> 5] >>> (bit & 31)) & 1) << b;
      const st = pal[v]; if (!st || AIR.test(st)) continue;
      const x = i % sx, z = Math.floor(i / sx) % sz_, y = Math.floor(i / (sx * sz_));
      out.push([o[0] + x, o[1] + y, o[2] + z, st]);
    }
    for (const t of r.TileEntities || []) { const d = beOf(t); if (d) bes.push([o[0] + t.x, o[1] + t.y, o[2] + t.z, d]); } // от угла области, как блоки
  }
  return box(out, extBiomes(root), bes);
}
// структура игры (.nbt из блока структур): палитра + список блоков с координатами
export function parseStructure(root): Out {
  const pal = (root.palette || root.palettes[0]).map(stateOf), out: Out['blocks'] = [];
  const bes: Be = [];
  for (const b of root.blocks) { const st = pal[b.state]; if (st && !AIR.test(st)) { out.push([b.pos[0], b.pos[1], b.pos[2], st]); const d = beOf(b.nbt); if (d) bes.push([b.pos[0], b.pos[1], b.pos[2], d]); } }
  return box(out, extBiomes(root), bes);
}
// старый MCEdit / WorldEdit .schematic (до 1.13): номера блоков → имена (без поворотов и половинок плит)
const C16 = 'white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ');
const WOOD = 'oak spruce birch jungle acacia dark_oak'.split(' ');
const LEG = 'air stone grass_block dirt cobblestone ~ ~ bedrock water water lava lava ~ gravel gold_ore iron_ore coal_ore ~ ~ sponge glass lapis_ore lapis_block dispenser ~ note_block red_bed powered_rail detector_rail sticky_piston cobweb ~ dead_bush piston air ~ air dandelion ~ brown_mushroom red_mushroom gold_block iron_block ~ ~ bricks tnt bookshelf mossy_cobblestone obsidian torch air spawner oak_stairs chest redstone_wire diamond_ore diamond_block crafting_table wheat farmland furnace furnace oak_sign oak_door ladder rail cobblestone_stairs oak_wall_sign lever stone_pressure_plate iron_door oak_pressure_plate redstone_ore redstone_ore redstone_torch redstone_torch stone_button snow ice snow_block cactus clay sugar_cane jukebox oak_fence carved_pumpkin netherrack soul_sand glowstone air jack_o_lantern cake repeater repeater ~ oak_trapdoor infested_stone ~ brown_mushroom_block red_mushroom_block iron_bars glass_pane melon pumpkin_stem melon_stem vine oak_fence_gate brick_stairs stone_brick_stairs mycelium lily_pad nether_bricks nether_brick_fence nether_brick_stairs nether_wart enchanting_table brewing_stand cauldron air end_portal_frame end_stone dragon_egg redstone_lamp redstone_lamp ~ ~ cocoa sandstone_stairs emerald_ore ender_chest tripwire_hook tripwire emerald_block spruce_stairs birch_stairs jungle_stairs command_block beacon cobblestone_wall flower_pot carrots potatoes oak_button skeleton_skull anvil trapped_chest light_weighted_pressure_plate heavy_weighted_pressure_plate comparator comparator daylight_detector redstone_block nether_quartz_ore hopper quartz_block quartz_stairs activator_rail dropper ~ ~ ~ ~ acacia_stairs dark_oak_stairs slime_block barrier iron_trapdoor ~ sea_lantern hay_block ~ terracotta coal_block packed_ice ~ white_banner white_wall_banner daylight_detector ~ red_sandstone_stairs red_sandstone red_sandstone_slab spruce_fence_gate birch_fence_gate jungle_fence_gate dark_oak_fence_gate acacia_fence_gate spruce_fence birch_fence jungle_fence dark_oak_fence acacia_fence spruce_door birch_door jungle_door acacia_door dark_oak_door end_rod chorus_plant chorus_flower purpur_block purpur_pillar purpur_stairs purpur_block purpur_slab end_stone_bricks beetroots dirt_path air repeating_command_block chain_command_block frosted_ice magma_block nether_wart_block red_nether_bricks bone_block structure_void observer'.split(' ');
const VAR: Record<number, (d: number) => string> = { // блоки, где «данные» — разновидность
  1: d => ['stone', 'granite', 'polished_granite', 'diorite', 'polished_diorite', 'andesite', 'polished_andesite'][d] || 'stone',
  3: d => ['dirt', 'coarse_dirt', 'podzol'][d] || 'dirt', 5: d => WOOD[d & 7] + '_planks', 6: d => WOOD[d & 7] + '_sapling', 12: d => d & 1 ? 'red_sand' : 'sand',
  17: d => WOOD[d & 3] + '_log', 18: d => WOOD[d & 3] + '_leaves', 161: d => WOOD[4 + (d & 1)] + '_leaves', 162: d => WOOD[4 + (d & 1)] + '_log',
  24: d => ['sandstone', 'chiseled_sandstone', 'cut_sandstone'][d] || 'sandstone', 179: d => ['red_sandstone', 'chiseled_red_sandstone', 'cut_red_sandstone'][d] || 'red_sandstone',
  31: d => ['dead_bush', 'short_grass', 'fern'][d] || 'short_grass', 38: d => ['poppy', 'blue_orchid', 'allium', 'azure_bluet', 'red_tulip', 'orange_tulip', 'white_tulip', 'pink_tulip', 'oxeye_daisy'][d] || 'poppy',
  43: d => ['smooth_stone', 'sandstone', 'oak_planks', 'cobblestone', 'bricks', 'stone_bricks', 'nether_bricks', 'quartz_block'][d & 7],
  44: d => ['smooth_stone', 'sandstone', 'oak', 'cobblestone', 'brick', 'stone_brick', 'nether_brick', 'quartz'][d & 7] + '_slab',
  98: d => ['stone_bricks', 'mossy_stone_bricks', 'cracked_stone_bricks', 'chiseled_stone_bricks'][d] || 'stone_bricks', 125: d => WOOD[d & 7] + '_planks', 126: d => WOOD[d & 7] + '_slab',
  168: d => ['prismarine', 'prismarine_bricks', 'dark_prismarine'][d] || 'prismarine', 175: d => d & 8 ? 'air' : ['sunflower', 'lilac', 'tall_grass', 'large_fern', 'rose_bush', 'peony'][d & 7] || 'sunflower',
  35: d => C16[d] + '_wool', 95: d => C16[d] + '_stained_glass', 159: d => C16[d] + '_terracotta', 160: d => C16[d] + '_stained_glass_pane', 171: d => C16[d] + '_carpet', 251: d => C16[d] + '_concrete', 252: d => C16[d] + '_concrete_powder',
};
for (let i = 0; i < 16; i++) { const c = C16[i]; VAR[219 + i] = () => c + '_shulker_box'; VAR[235 + i] = () => (c === 'light_gray' ? 'light_gray' : c) + '_glazed_terracotta'; }
export function legacyName(id: number, d: number) { const n = VAR[id] ? VAR[id](d) : LEG[id]; return n && n !== '~' && n !== 'air' ? 'minecraft:' + n : null; }
export function parseLegacy(root): Out {
  const s = root.Schematic || root, W = s.Width & 65535, H = s.Height & 65535, L = s.Length & 65535, out: Out['blocks'] = [];
  for (let y = 0, i = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++, i++) { const n = legacyName(s.Blocks[i] & 255, s.Data[i] & 15); if (n) out.push([x, y, z, n]); }
  const bes: Be = []; for (const t of s.TileEntities || []) { const d = beOf(t); if (d) bes.push([t.x, t.y, t.z, d]); }
  return { W, H, L, blocks: out, bes };
}
// любой из форматов — по содержимому, а не по расширению
export function parseAny(root): Out {
  if (root.Regions) return parseLitematic(root);
  if (root.blocks && (root.palette || root.palettes)) return parseStructure(root);
  const s = root.Schematic || root;
  if (s.Blocks instanceof Uint8Array && !s.Palette) return parseLegacy(root);
  return parseSchem(root);
}

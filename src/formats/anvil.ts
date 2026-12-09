// Мир Minecraft (Java): файлы регионов .mca → блоки выбранного участка. Без DOM — работает и в потоке (mapWorker.ts).
// Форматы чанков: 1.18+ (sections/block_states), 1.13–1.17 (Level.Sections/Palette), до 1.13 (номера блоков).
import * as fflate from 'three/addons/libs/fflate.module.js'; // распаковка zlib/gzip — уже есть в three
import { AIR, beOf, legacyName, readNBT, stateOf } from './nbt.ts';
import { unzip } from '../core/assets/zip.ts';
import { World } from '../core/world/world.ts';
const { unzlibSync, gunzipSync } = fflate as any;

const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
// чанк (lx, lz — 0…31 внутри региона) → разобранный NBT или null, если его нет
export function readChunk(region: Uint8Array, lx: number, lz: number) {
  const i = 4 * (lx + lz * 32), off = (region[i] << 16 | region[i + 1] << 8 | region[i + 2]) * 4096;
  if (!off || off + 5 > region.length) return null;
  const len = new DataView(region.buffer, region.byteOffset).getUint32(off), type = region[off + 4], data = region.subarray(off + 5, off + 4 + len);
  const raw = type === 1 ? gunzipSync(data) : type === 2 ? unzlibSync(data) : type === 3 ? data : null;
  if (!raw) throw new Error('chunk compression ' + type); // 4 — LZ4, бывает только по особой настройке сервера
  return readNBT(buf(raw)) as any;
}
export type Area = { x0: number, z0: number, x1: number, z1: number, y0: number, abs?: boolean }; // мировые координаты, включительно; y0 — нижняя граница; abs — x/z как в игре (без сдвига к 0)
/** данные блоков участка (предметы в сундуках, книга на кафедре…): «x,y,z» в координатах редактора → данные, как из схем (beOf) */
export type Bes = Map<string, any>;
// блоки чанка в мир редактора: (x - x0, y - y0, z - z0); bes — сюда же данные блоков (block_entities, до 1.18 — Level.TileEntities)
export function chunkInto(w: World, root: any, a: Area, bes?: Bes) {
  const dv = root.DataVersion ?? 0, lvl = root.Level ?? root, secs = root.sections ?? lvl.Sections ?? [];
  const cx = (root.xPos ?? lvl.xPos) * 16, cz = (root.zPos ?? lvl.zPos) * 16;
  if (bes) for (const e of root.block_entities ?? lvl.TileEntities ?? []) {
    const x = Number(e?.x), y = Number(e?.y), z = Number(e?.z); if (y < a.y0 || x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1) continue;
    const d = beOf(e); if (d) bes.set(`${a.abs ? x : x - a.x0},${y - a.y0},${a.abs ? z : z - a.z0}`, d);
  }
  for (const sec of secs) {
    const base = sec.Y * 16; if (base + 15 < a.y0) continue;
    const put = (i: number, id: number) => {
      const x = cx + (i & 15), z = cz + (i >> 4 & 15), y = base + (i >> 8);
      if (id && y >= a.y0 && x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) w.setId(a.abs ? x : x - a.x0, y - a.y0, a.abs ? z : z - a.z0, id);
    };
    if (sec.Blocks instanceof Uint8Array) { // до 1.13: номер блока + 4 бита «данных»
      for (let i = 0; i < 4096; i++) { const n = legacyName(sec.Blocks[i], sec.Data ? sec.Data[i >> 1] >> ((i & 1) * 4) & 15 : 0); if (n) put(i, w.id(n)); }
      continue;
    }
    biomesInto(w, sec, cx, base, cz, a);
    const pal = sec.block_states?.palette ?? sec.Palette, data = sec.block_states?.data ?? sec.BlockStates;
    if (!pal) continue;
    const ids = pal.map((e: any) => { const s = stateOf(e); return AIR.test(s) ? 0 : w.id(s); });
    if (!data?.length) { if (ids[0]) for (let i = 0; i < 4096; i++) put(i, ids[0]); continue; } // весь отрезок — один блок
    const bits = Math.max(4, Math.ceil(Math.log2(pal.length))), mask = (1 << bits) - 1, per = Math.floor(64 / bits);
    const wd = new Uint32Array(data.length * 2); // long → два 32-битных слова, младшее первым
    data.forEach((v: bigint, j: number) => { wd[j * 2] = Number(BigInt.asUintN(32, v)); wd[j * 2 + 1] = Number(BigInt.asUintN(32, v >> 32n)); });
    const span = !root.sections && dv < 2529; // до 1.16 числа шли сплошным потоком через границы long
    for (let i = 0; i < 4096; i++) {
      let v: number;
      if (span) { v = 0; for (let b = 0, bit = i * bits; b < bits; b++, bit++) v |= ((wd[bit >>> 5] >>> (bit & 31)) & 1) << b; }
      else {
        const li = Math.floor(i / per) * 2, off = (i % per) * bits, lo = wd[li], hi = wd[li + 1];
        v = (off + bits <= 32 ? lo >>> off : off >= 32 ? hi >>> (off - 32) : (lo >>> off) | (hi << (32 - off))) & mask;
      }
      put(i, ids[v]);
    }
  }
}

/** биомы отрезка 16×16×16 (с 1.18: палитра имён и номера клеток 4×4×4 в long[], по x, потом z, потом y) → биомы мира редактора */
function biomesInto(w: World, sec: any, cx: number, base: number, cz: number, a: Area) {
  const pal: string[] | undefined = sec.biomes?.palette; if (!pal?.length) return;
  const data: bigint[] | undefined = sec.biomes.data, bits = pal.length > 1 ? Math.ceil(Math.log2(pal.length)) : 0, per = bits ? Math.floor(64 / bits) : 1;
  for (let i = 0; i < 64; i++) {
    const v = bits && data?.length ? Number(BigInt.asUintN(bits, data[Math.floor(i / per)] >> BigInt((i % per) * bits))) : 0;
    const x = cx + (i & 3) * 4 + 2, z = cz + (i >> 2 & 3) * 4 + 2, y = base + (i >> 4) * 4 + 2; // середина клетки
    if (y < a.y0 || x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1) continue;
    const tx = a.abs ? x : x - a.x0, ty = y - a.y0, tz = a.abs ? z : z - a.z0;
    w.setBiome((tx >> 2) + ',' + (ty >> 2) + ',' + (tz >> 2), (pal[v] || 'minecraft:plains').replace(/^minecraft:/, ''));
  }
}

// ─── ФАЙЛЫ МИРА ──────────────────────────────────────────────────────────
// .zip с папкой мира, вся папка мира (файлы с путями) или отдельные .mca → регионы обычного мира + level.dat.
// По пути отсекаем Нижний мир и Энд (DIM-1, DIM1) и папки entities/ и poi/ — там файлы с теми же именами r.x.z.mca
export type Src = { regions: Map<string, () => Promise<Uint8Array>>, level: (() => Promise<Uint8Array>) | null };
// с 26.1 обычный мир лежит в dimensions/minecraft/overworld/region (а Нижний мир и Энд — в dimensions/minecraft/the_nether, the_end)
const REG = /(^|\/)region\/r\.(-?\d+)\.(-?\d+)\.mca$/i, OTHER = /DIM-?1\/|dimensions\/(?!minecraft\/overworld\/)/i;
// paths — пути файлов из папки: в поток (Worker) File приходит без webkitRelativePath, поэтому пути передаём отдельно
export const pathsOf = (files: File[]) => files.map(f => (f as any).webkitRelativePath || f.name);
export async function openWorld(files: File[], paths = pathsOf(files)): Promise<Src> {
  // все файлы — путь + чтение (из папки, из .zip или отдельные)
  const ents: [string, () => Promise<Uint8Array>][] = [];
  for (const [i, f] of files.entries()) {
    const path = paths[i]; // из папки — с путём «Мир/region/r.0.0.mca»
    if (/\.zip$/i.test(path)) { for (const [n, get] of await unzip(f)) ents.push([n, async () => new Uint8Array(await (await get()).arrayBuffer())]); }
    else ents.push([path, async () => new Uint8Array(await f.arrayBuffer())]);
  }
  // корень мира — папка самого верхнего level.dat: выбрал папку saves или экземпляр Prism с несколькими мирами — берём один, не смешивая
  const lv = ents.filter(e => /(^|\/)level\.dat$/i.test(e[0])).sort((a, b) => a[0].split('/').length - b[0].split('/').length)[0];
  const root = lv ? lv[0].slice(0, -'level.dat'.length) : '', regions = new Map<string, () => Promise<Uint8Array>>();
  for (const [p, get] of ents) {
    if (!/\.mca$/i.test(p)) continue;
    const m = !p.includes('/') ? /r\.(-?\d+)\.(-?\d+)\.mca$/i.exec(p) // отдельный файл региона
      : p.startsWith(root) && !OTHER.test(p.slice(root.length)) ? REG.exec(p.slice(root.length)) : null;
    if (m) regions.set(m[m.length - 2] + ',' + m[m.length - 1], get);
  }
  return { regions, level: lv?.[1] ?? null };
}
// название и точка появления из level.dat (сжат gzip)
export async function worldInfo(src: Src) {
  const out = { name: '', x: 0, y: 64, z: 0 };
  try {
    const raw = await src.level?.(); if (!raw) return out;
    const d = (readNBT(buf(raw[0] === 0x1f ? gunzipSync(raw) : raw)) as any).Data || {}, sp = d.spawn; // 1.21.5+: spawn { pos: [x,y,z] }
    out.name = d.LevelName || ''; const p = sp?.pos || [d.SpawnX, d.SpawnY, d.SpawnZ];
    if (p[0] != null) { out.x = p[0]; out.y = p[1] ?? 64; out.z = p[2]; }
  } catch {}
  return out;
}
// участок мира → World редактора
// cache — регионы, уже прочитанные (при подгрузке по кускам — общий, держим несколько последних)
export async function loadArea(src: Src, a: Area, cache = new Map<string, Uint8Array | null>(), w = new World(), bes?: Bes) {
  for (let cx = Math.floor(a.x0 / 16); cx <= Math.floor(a.x1 / 16); cx++) for (let cz = Math.floor(a.z0 / 16); cz <= Math.floor(a.z1 / 16); cz++) {
    const rk = Math.floor(cx / 32) + ',' + Math.floor(cz / 32);
    if (!cache.has(rk)) { cache.set(rk, src.regions.has(rk) ? await src.regions.get(rk)() : null); while (cache.size > 6) cache.delete(cache.keys().next().value); }
    const r = cache.get(rk); if (!r) continue;
    const root = readChunk(r, ((cx % 32) + 32) % 32, ((cz % 32) + 32) % 32); if (root) chunkInto(w, root, a, bes);
  }
  return w;
}

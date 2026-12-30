// Файлы игры пачками. Источник (misode/mcmeta) хранит те же описания собранными в большие файлы: вместо девяти тысяч запросов — три десятка, меньше мегабайта, и ещё одна картинка на 2 МБ вместо 2900.
// Раньше каждый файл качался отдельно, источник отвечал «слишком много запросов» (429): первый вход срывался, а земля у нового игрока ждала интернета (заметил пользователь 2026-12-29). Содержимое сверено: 1210 описаний и 51 картинка — точно те же
import { decodePNG } from './png.ts';

const HOST = 'https://raw.githubusercontent.com/misode/mcmeta/';
/** начало адреса файла → пачка (ветка summary) */
const PACKS: [RegExp, string][] = [[/^assets\/blockstates\//, 'assets/block_definition'], [/^assets\/models\//, 'assets/model'], [/^assets\/items\//, 'assets/item_definition'], [/^assets\/equipment\//, 'assets/equipment'], [/^assets\/font\//, 'assets/font'],
  [/^data\/worldgen\/([a-z_]+)\//, 'data/worldgen/$1'], [/^data\/loot_table\//, 'data/loot_table'], [/^data\/tags\/block\//, 'data/tag/block'], [/^data\/tags\/worldgen\/([a-z_]+)\//, 'data/tag/worldgen/$1'], [/^data\/tags\/painting_variant\//, 'data/tag/painting_variant'], [/^data\/painting_variant\//, 'data/painting_variant'], [/^data\/trial_spawner\//, 'data/trial_spawner']];
const WORLDGEN = ['biome', 'structure', 'template_pool', 'density_function', 'noise', 'feature', 'placed_feature', 'material_rule', 'material_condition', 'processor_list', 'structure_set', 'noise_settings', 'carver', 'block_state_provider'], ATLAS = /^assets\/textures\/((?:block|item|entity)\/.+)\.png$/;
/** все пачки — чтобы скачать заранее (client/offline.ts) */
export const bundles = (version: string) => [...['assets/block_definition', 'assets/model', 'assets/item_definition', 'assets/equipment', 'assets/font', 'data/loot_table', 'data/tag/block', 'data/tag/worldgen/biome', 'data/tag/painting_variant', 'data/painting_variant', 'data/trial_spawner', ...WORLDGEN.map(k => 'data/worldgen/' + k)].map(p => `${HOST}${version}-summary/${p}/data.min.json`), `${HOST}${version}-atlas/all/data.min.json`, `${HOST}${version}-atlas/all/atlas.png`];
type Get = (url: string) => Promise<Response>;
const open = new Map<string, Promise<any>>(); // не скачалась — в следующий раз снова; нет такой — null
const once = (url: string, f: () => Promise<any>) => { let p = open.get(url); if (!p) { open.set(url, p = f()); p.catch(() => open.delete(url)); } return p; };
const pack = (url: string, get: Get) => once(url, async () => { const r = await get(url); if (r.ok) return r.json(); if (r.status === 404) return null; throw Error(r.status + ' ' + url); });
type Sheet = { at: Record<string, [number, number, number, number]>, w: number, data: Uint8Array | Uint8ClampedArray };
/** Общая картинка остаётся в памяти, 17 МБ: разбирается один раз, под экраном загрузки. Забывать её нельзя: встретился в игре новый моб — и она разбиралась заново посреди полёта, на компьютере полсекунды, на телефоне — фриз (замер 2026-12-29) */
const sheet = (base: string, get: Get): Promise<Sheet | null> => once(base, async () => { const at = await pack(base + 'data.min.json', get); if (!at) return null; const r = await get(base + 'atlas.png'); if (!r.ok) throw Error('atlas ' + r.status); const im = await decodePNG(await r.arrayBuffer()); return { at, w: im.w, data: im.data }; });
/** файл из пачки: undefined — не в пачках (качать отдельно), null — такого файла в игре нет; объект — общий, не менять */
export async function packed(url: string, get: Get): Promise<object | ArrayBuffer | null | undefined> {
  const m = url.startsWith(HOST) && /^([^/]+)-(assets|data)\/(?:assets|data)\/minecraft\/(.+)$/.exec(url.slice(HOST.length)); if (!m) return; const [, version, kind] = m, path = kind + '/' + m[3];
  try {
    const pic = ATLAS.exec(path); if (pic) { const s = await sheet(`${HOST}${version}-atlas/all/`, get), b = s?.at[pic[1]]; return b ? encode(s!, b) : undefined; }
    if (path.endsWith('.json')) for (const [re, to] of PACKS) { const q = re.exec(path); if (!q) continue; const o = await pack(`${HOST}${version}-summary/${to.replace('$1', q[1])}/data.min.json`, get); return o ? o[path.slice(q[0].length, -5)] ?? null : undefined; }
  } catch { } // пачка не скачалась — пробуем сам файл
}
const CRC = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; CRC[i] = c; }
/** кусок общей картинки — отдельным PNG без сжатия: дальше он идёт теми же путями, что и обычный файл */
export function encode(s: Sheet, [x, y, w, h]: number[]): ArrayBuffer {
  const row = w * 4 + 1, raw = new Uint8Array(row * h); for (let j = 0; j < h; j++) raw.set(s.data.subarray(((y + j) * s.w + x) * 4, ((y + j) * s.w + x + w) * 4), j * row + 1);
  const parts = Math.ceil(raw.length / 65535), z = new Uint8Array(raw.length + parts * 5 + 6), out = new Uint8Array(57 + z.length), v = new DataView(out.buffer); z[0] = 0x78; z[1] = 1; let o = 2, a = 1, b = 0;
  for (let i = 0; i < raw.length; i += 65535) { const n = Math.min(65535, raw.length - i); z[o] = i + n >= raw.length ? 1 : 0; z[o + 1] = n & 255; z[o + 2] = n >> 8; z[o + 3] = ~n & 255; z[o + 4] = ~n >> 8 & 255; z.set(raw.subarray(i, i + n), o + 5); o += n + 5; }
  for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; } new DataView(z.buffer).setUint32(o, (b * 65536 + a) >>> 0);
  const chunk = (at: number, name: string, d: Uint8Array) => { v.setUint32(at, d.length); for (let i = 0; i < 4; i++) out[at + 4 + i] = name.charCodeAt(i); out.set(d, at + 8); let c = ~0; for (let i = at + 4; i < at + 8 + d.length; i++) c = CRC[(c ^ out[i]) & 255] ^ c >>> 8; v.setUint32(at + 8 + d.length, ~c >>> 0); return at + 12 + d.length; };
  out.set([137, 80, 78, 71, 13, 10, 26, 10]); const head = new Uint8Array(13), hv = new DataView(head.buffer); hv.setUint32(0, w); hv.setUint32(4, h); head[8] = 8; head[9] = 6; chunk(chunk(chunk(8, 'IHDR', head), 'IDAT', z), 'IEND', new Uint8Array(0)); return out.buffer;
}

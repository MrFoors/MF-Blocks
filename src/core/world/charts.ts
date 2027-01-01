// Карта (MapItem, MapItemSavedData): картинка 128×128, метки, увеличение и запирание. Без браузера. Кто хранит и рисует — client/charts.ts, render/item/chart.ts
import { info, sturdy } from './game.ts';

export type Flag = { /** «x,y,z» */ k: string, color: string, name?: string, /** поворот, если поставлен в Незере */ rot?: number };
/** x, z — середина; k — масштаб 0…4 (точка — 2^k блоков); lock — заперта; far — видно метку игрока с любого расстояния (карты сокровищ); world — в каком мире начата */
export type Chart = { x: number, z: number, k: number, lock?: boolean, far?: boolean, world?: string, c: Uint8Array, flags: Flag[], /** цели с карты сокровищ (map_decorations) */ aims?: Record<string, { type: string, x: number, z: number, rotation: number }> };
/** метка: вид, место −128…127 (полточки), поворот 0…15, имя флага */
export type Mark = { type: string, x: number, y: number, rot: number, name?: string };
export const SIZE = 128, MAX = 4;
/** основные цвета (MapColor); яркость — нижние два бита номера точки */
const INK = [0, 0x7fb238, 0xf7e9a3, 0xc7c7c7, 0xff0000, 0xa0a0ff, 0xa7a7a7, 0x007c00, 0xffffff, 0xa4a8b8, 0x976d4d, 0x707070, 0x4040ff, 0x8f7748, 0xfffcf5, 0xd87f33, 0xb24cd8, 0x6699d8, 0xe5e533, 0x7fcc19, 0xf27fa5, 0x4c4c4c, 0x999999, 0x4c7f99, 0x7f3fb2, 0x334cb2,
  0x664c33, 0x667f33, 0x993333, 0x191919, 0xfaee4d, 0x5cdbd5, 0x4a80ff, 0x00d93a, 0x815631, 0x700200, 0xd1b1a1, 0x9f5224, 0x95576c, 0x706c8a, 0xba8524, 0x677535, 0xa04d4e, 0x392923, 0x876b62, 0x575c5c, 0x7a4958, 0x4c3e5c, 0x4c3223, 0x4c522a, 0x8e3c2e, 0x251610, 0xbd3031, 0x943f61, 0x5c191d, 0x167e86, 0x3a8e8c, 0x562c3e, 0x14b485, 0x646464, 0xd8af93, 0x7fa796];
/** номер точки → цвет 0xAABBGGRR (как пиксель картинки в памяти); номер 0…3 — прозрачно */
export const RGBA = Uint32Array.from({ length: 256 }, (_, i) => { const c = INK[i >> 2]; if (!c) return 0; const m = [180, 220, 255, 135][i & 3], f = (s: number) => Math.floor((c >> s & 255) * m / 255); return (255 << 24 | f(0) << 16 | f(8) << 8 | f(16)) >>> 0; });
const DIRT = 10, STONE = 11, WATER = 12;

/** новая карта вокруг точки (createFresh): середина — по сетке, соседние карты стыкуются */
export function fresh(x: number, z: number, k = 0, more: Partial<Chart> = {}): Chart {
  const s = SIZE << k, mid = (v: number) => Math.floor((v + 64) / s) * s + s / 2 - 64; return { x: mid(x), z: mid(z), k, c: new Uint8Array(SIZE * SIZE), flags: [], ...more };
}
export const scaled = (m: Chart) => fresh(m.x, m.z, Math.min(MAX, m.k + 1), { far: m.far, world: m.world, aims: m.aims });
export const locked = (m: Chart): Chart => ({ ...m, lock: true, c: m.c.slice(), flags: [...m.flags] });

/** земля для карты: верхний занятый слой столба (null — кусок не загружен), номер состояния и что оно на карте */
export type Land = { min: number, top: (x: number, z: number) => number | null, id: (x: number, y: number, z: number) => number, ink: (id: number) => number, /** мир с крышей (Незер): вместо земли — рябь, и видно вдвое ближе */ roof?: boolean };
const WET = 64, HOT = 128, FLAT = 256;
/** что состояние на карте: цвет | вода внутри | лава | верх целый (жидкость под ним не видна) */
export function inkOf(s: string | undefined): number {
  if (!s) return 0; const i = info(s); if (!i) return STONE; // чужой блок — камнем
  return i.color | (/^minecraft:(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b|waterlogged=true/.test(s) ? WET : 0) | (/^minecraft:lava\b/.test(s) ? HOT : 0) | (sturdy(i, 'up') ? FLAT : 0);
}
const tally = new Uint16Array(64), kinds: number[] = [];
/** карта в руке, один тик (MapItem.update): px, pz — игрок, step — который это тик; обновляются столбцы с номером step по модулю 16 и следующие за изменившимися.
 *  Возвращает поменявшиеся точки (номера); seen — над какими клетками прошли (проверить флаги) */
export function draw(m: Chart, w: Land, px: number, pz: number, step: number, seen?: (x: number, z: number) => void, /** не больше столбцов за раз */ cap = Infinity): number[] {
  const out: number[] = [], s = 1 << m.k, cx = Math.trunc(m.x / s), cz = Math.trunc(m.z / s), ux = Math.trunc(Math.floor(px - m.x) / s) + 64, uz = Math.trunc(Math.floor(pz - m.z) / s) + 64, r = w.roof ? Math.trunc(64 / s) : 128 / s; let go = false;
  for (let ix = ux - r + 1; ix < ux + r; ix++) {
    if ((ix & 15) !== (step & 15) && !go) continue; go = false; if (ix < 0 || ix >= SIZE || cap-- <= 0) continue; let was = 0;
    for (let iz = Math.max(-1, uz - r - 1), to = Math.min(SIZE, uz + r); iz < to; iz++) {
      const d = (ix - ux) ** 2 + (iz - uz) ** 2, x0 = (cx + ix - 64) * s, z0 = (cz + iz - 64) * s; let deep = 0, high = 0, gone = false; kinds.length = 0;
      if (w.roof) { if (w.top(x0, z0) === null) gone = true; else { let n = x0 + Math.imul(z0, 231871) | 0; n = Math.imul(Math.imul(n, n), 31287121) + Math.imul(n, 11) | 0; kinds.push(n >> 20 & 1 ? STONE : DIRT); tally[kinds[0]] = 1; high = 100; } }
      else for (let x = x0; x < x0 + s && !gone; x++) for (let z = z0; z < z0 + s; z++) {
        const top = w.top(x, z); if (top === null) { gone = true; break; } let y = top, c = STONE; // пустой столб — бедрок
        if (y < w.min) y = w.min; else {
          let i = w.ink(w.id(x, y, z)); while (!(i & 63) && y > w.min) i = w.ink(w.id(x, --y, z)); c = i & 63;
          if (y > w.min && i & (WET | HOT)) { let q = y - 1, b; do { b = w.ink(w.id(x, q--, z)); deep++; } while (q > w.min && b & (WET | HOT)); if (!(i & FLAT)) c = i & HOT ? 4 : WATER; } }
        seen?.(x, z); high += y / (s * s); if (!tally[c]++) kinds.push(c);
      }
      let best = 0, n = 0; for (const c of kinds) { if (tally[c] > n) { n = tally[c]; best = c; } tally[c] = 0; } // чаще всех, при равенстве — кто раньше
      if (gone) continue; // кусок ещё не создан — точки остаются прежними. ponytail: в игре карта сама создаёт землю до 128 блоков вокруг
      deep = Math.trunc(deep / (s * s)); const odd = ix + iz & 1; let b = 1;
      if (best === WATER) { const q = deep * .1 + odd * .2; b = q < .5 ? 2 : q > .9 ? 0 : 1; } else { const q = (high - was) * 4 / (s + 4) + (odd - .5) * .4; b = q > .6 ? 2 : q < -.6 ? 0 : 1; }
      was = high; if (iz < 0 || d >= r * r || d > (r - 2) ** 2 && !odd) continue;
      const v = best << 2 | b, at = iz * SIZE + ix; if (m.c[at] !== v) { m.c[at] = v; out.push(at); go = cap > 0; }
    }
  }
  return out;
}

const near = (v: number) => v >= -63 && v <= 63, byte = (v: number) => v <= -63 ? -128 : v >= 63 ? 127 : Math.trunc(v * 2 + .5), f32 = Math.fround;
const spin = (yaw: number) => Math.trunc((yaw < 0 ? yaw - 8 : yaw + 8) * 16 / 360) & 15;
const FACE: Record<string, number> = { south: 0, west: 90, north: 180, east: 270, up: -90, down: -90 };
/** метка в точке x, z мира; null — за краем карты */
function mark(m: Chart, type: string, x: number, z: number, yaw: number, name?: string): Mark | null {
  const s = 1 << m.k, dx = f32(f32(x - m.x) / s), dz = f32(f32(z - m.z) / s);
  if (!near(dx) || !near(dz)) { if (type === 'player') { if (Math.abs(dx) < 320 && Math.abs(dz) < 320) type = 'player_off_map'; else if (m.far) type = 'player_off_limits'; else return null; } else if (!m.far) return null; }
  return { type, x: byte(dx), y: byte(dz), rot: spin(yaw), ...(name ? { name } : {}) };
}
/** все метки карты: игрок (если она у него), цели с предмета (map_decorations), рамки с этой же картой, флаги */
export function marks(m: Chart, who: { x: number, z: number, yaw: number } | null, aims: Chart['aims'] = {}, frames: { pos: number[], facing: string }[] = [], /** карта Незера — время мира: метки вертятся (calculateRotation) */ time?: number): Mark[] {
  const i = Math.imul, t = Math.trunc((time ?? 0) / 10), turn = time === undefined ? null : i(i(t, t), 34187121) + i(t, 121) >> 15 & 15, still = m.flags.length;
  const l = [who && mark(m, 'player', who.x, who.z, who.yaw), ...Object.values(aims).map(a => mark(m, a.type.replace('minecraft:', ''), a.x, a.z, a.rotation)), ...frames.map(f => mark(m, 'frame', f.pos[0], f.pos[2], FACE[f.facing] ?? 0)),
    ...m.flags.map(f => { const [x, , z] = f.k.split(',').map(Number); return mark(m, f.color + '_banner', x + .5, z + .5, 180, f.name); })];
  l.forEach((v, n) => { const f = m.flags[n - l.length + still]; if (v) v.rot = (f ? f.rot : turn) ?? v.rot; }); return l.filter(v => !!v);
}
/** флаг в клетке: цвет и имя */
export function flagAt(k: string, s: string | undefined, be: any): Flag | null {
  const c = /^minecraft:(\w+?)(?:_wall)?_banner\b/.exec(s ?? '')?.[1]; if (!c) return null; let name = be?.CustomName; if (typeof name === 'string' && /^["{]/.test(name)) try { name = JSON.parse(name); } catch { } if (name && typeof name === 'object') name = name.text;
  return { k, color: c, ...(name ? { name: String(name) } : {}) };
}
/** нажал картой по флагу (toggleBanner): отметить, уже отмечен — снять; false — флаг за краем или меток уже 256 */
export function toggle(m: Chart, f: Flag): boolean {
  const [x, , z] = f.k.split(',').map(Number), s = 1 << m.k; if (!near((x + .5 - m.x) / s) || !near((z + .5 - m.z) / s)) return false;
  const i = m.flags.findIndex(q => q.k === f.k); if (i >= 0 && m.flags[i].color === f.color && m.flags[i].name === f.name) { m.flags = m.flags.filter((_, j) => j !== i); return true; }
  if (m.flags.length > 256) return false; m.flags = [...m.flags.filter(q => q.k !== f.k), f]; return true;
}

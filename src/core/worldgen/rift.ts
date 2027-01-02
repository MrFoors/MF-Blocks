// Врата главного острова Края: куда ведут (TheEndGatewayBlockEntity.findOrCreateValidTeleportPos) — дальний остров в 1024 блоках по той же прямой, а нет его — новый малый. Сверка — tests/worldgen-end.test.ts
import { GameRandom } from '../random.ts';
import { FLAG, info } from '../world/game.ts';
import { Islet } from './end.ts';
import type { Region } from './chunk.ts';
import type { Tile } from './endless.ts';

type Pos = [number, number, number]; export type Rift = { /** где встанут вторые врата */ exit: Pos, /** малый остров под ними, если земли не нашлось */ cells: [number, number, number, string][] };
const full = (s: string | null | undefined) => !!s && ((info(s)?.flags ?? 0) & FLAG.collisionFull) !== 0;
/** самый высокий полный блок вокруг (findTallestBlock); нет такого — сама точка */
export function tallest(get: (x: number, y: number, z: number) => string | null | undefined, at: Pos, r: number, /** и по бедроку, и в самом столбце */ any: boolean, max = 255): Pos {
  let best: Pos | null = null; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (a || b || any) for (let y = max; y > (best ? best[1] : 0); y--) { const s = get(at[0] + a, y, at[2] + b); if (full(s) && (any || !s!.startsWith('minecraft:bedrock'))) { best = [at[0] + a, y, at[2] + b]; break; } }
  return best ?? at;
}
/** tile — созданная земля, кусок 64×64. ponytail: постройки игрока на дальнем острове не учитываются, в игре — учитываются */
export async function rift(gate: number[], tile: (x: number, z: number) => Promise<Pick<Tile, 'pal' | 'data'>>): Promise<Rift> {
  const land = new Map<string, { pal: string[], rows: Map<number, Uint16Array> }>(), fresh = new Map<string, string>();
  const open = async (x: number, z: number) => { const k = (x >> 6) + ',' + (z >> 6); if (land.has(k)) return; const t = await tile(x >> 6, z >> 6), rows = new Map<number, Uint16Array>(); for (const [y, r] of t.data[2] as unknown as [number, number[]][]) { const l = new Uint16Array(4096); for (let j = 0, i = 0; j < r.length; j += 2) { l.fill(r[j + 1], i, i + r[j]); i += r[j]; } rows.set(y, l); } land.set(k, { pal: t.pal, rows }); };
  const get = (x: number, y: number, z: number) => { const f = fresh.get(`${x},${y},${z}`); if (f) return f; const q = land.get((x >> 6) + ',' + (z >> 6))!, l = q.rows.get(y); return l && q.pal[l[(z & 63) << 6 | x & 63]] || null; };
  const chunk = async (x: number, z: number) => { const cx = Math.floor(x / 16) * 16, cz = Math.floor(z / 16) * 16; await open(cx, cz); let top = -1; for (const [y, l] of land.get((cx >> 6) + ',' + (cz >> 6))!.rows) if (y > top) scan: for (let b = 0; b < 16; b++) for (let a = 0; a < 16; a++) if (l[(cz + b & 63) << 6 | cx + a & 63]) { top = y; break scan; } return { cx, cz, top }; };
  const d = Math.sqrt(gate[0] ** 2 + gate[2] ** 2), ux = gate[0] / d, uz = gate[2] / d; let x = ux * 1024, z = uz * 1024, c = await chunk(x, z);
  for (let n = 16; c.top >= 0 && n-- > 0; c = await chunk(x, z)) { x += ux * -16; z += uz * -16; } for (let n = 16; c.top < 0 && n-- > 0; c = await chunk(x, z)) { x += ux * 16; z += uz * 16; }
  // игра ищет камень Края, над которым два блока пусто, ближний к началу координат, но запоминает не его, а сам указатель перебора — и тот доезжает до последней клетки чанка. Поэтому дальше важно лишь, есть ли такой камень
  let at: Pos | null = null; const cells: Rift['cells'] = []; seek: for (let y = 30; y <= c.top; y++) for (let b = c.cz; b < c.cz + 16; b++) for (let a = c.cx; a < c.cx + 16; a++) if (get(a, y, b) === 'minecraft:end_stone' && !full(get(a, y + 1, b)) && !full(get(a, y + 2, b))) { at = [c.cx + 15, c.top | 15, c.cz + 15]; break seek; }
  if (!at) { at = [Math.floor(x + .5), 75, Math.floor(z + .5)]; const big = (v: number) => BigInt(v) & 0x3ffffffn; new Islet().place({ set: (a: number, b: number, e: number, s: string) => { cells.push([a, b, e, s]); fresh.set(`${a},${b},${e}`, s); } } as unknown as Region, new GameRandom(BigInt.asIntN(64, big(at[0]) << 38n | big(at[2]) << 12n | 75n)), ...at); }
  for (const a of [-16, 16]) for (const b of [-16, 16]) await open(at[0] + a, at[2] + b); const t = tallest(get, at, 16, true); return { exit: [t[0], t[1] + 10, t[2]], cells };
}

// Главный остров Края: земля (endTerrain.ts), десять столбов с кристаллами (EndSpikeFeature), портал выхода (EndPodiumFeature), площадка прибытия, врата
// (EndGatewayFeature). Мест без мира нет: всё — от центра боя (0, 0, 0 в игре), высоты — от дна острова
import { GameRandom } from '../random.ts';
import { EndTerrain } from './endTerrain.ts';

export type Put = (x: number, y: number, z: number, s: string) => void;
export type Pillar = { x: number, z: number, r: number, top: number, cage: boolean };
const shuffled = (n: number, r: GameRandom) => { const l = Array.from({ length: n }, (_, i) => i); for (let i = n; i > 1; i--) { const j = r.int(i); [l[i - 1], l[j]] = [l[j], l[i - 1]]; } return l; };
/** столбы: места всегда те же, высоты — от числа мира */
export function pillars(seed: bigint): Pillar[] {
  const size = shuffled(10, new GameRandom(new GameRandom(seed).long() & 65535n));
  return size.map((s, i) => { const a = 2 * (-Math.PI + Math.PI / 10 * i); return { x: Math.floor(42 * Math.cos(a)), z: Math.floor(42 * Math.sin(a)), r: 2 + Math.floor(s / 3), top: 76 + s * 3, cage: s === 1 || s === 2 }; });
}
/** врата: в каком порядке откроются (берутся с конца) */
export const gateOrder = (seed: bigint) => shuffled(20, new GameRandom(seed));
export const gateAt = (n: number) => { const a = 2 * (-Math.PI + Math.PI / 20 * n); return [Math.floor(96 * Math.cos(a)), 75, Math.floor(96 * Math.sin(a))]; };

const OBSIDIAN = 'minecraft:obsidian', BEDROCK = 'minecraft:bedrock', STONE = 'minecraft:end_stone', PORTAL = 'minecraft:end_portal';
export const FIRE = 'minecraft:fire[age=0,east=false,north=false,south=false,up=false,west=false]';
/** столб; '' — воздух: над землёй вокруг столба чисто на 10 блоков выше верха. Порядок клеток — как у игры (x, потом y, потом z) */
export function pillar({ x, z, r, top, cage }: Pillar, put: Put) {
  for (let c = z - r; c <= z + r; c++) for (let y = 0; y <= top + 10; y++) for (let a = x - r; a <= x + r; a++) { if ((a - x) ** 2 + (c - z) ** 2 <= r * r + 1 && y < top) put(a, y, c, OBSIDIAN); else if (y > 65) put(a, y, c, ''); }
  if (cage) for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) for (let y = 0; y <= 3; y++) { const lid = y === 3, ew = Math.abs(a) === 2, ns = Math.abs(c) === 2; if (!lid && !ew && !ns) continue; const v = ew || lid, h = ns || lid;
    put(x + a, top + y, z + c, `minecraft:iron_bars[east=${h && a !== 2},north=${v && c !== -2},south=${v && c !== 2},waterlogged=false,west=${h && a !== -2}]`); }
  put(x, top, z, BEDROCK); put(x, top + 1, z, FIRE);
}
/** портал выхода у (0, y, 0): открыт — с порталом. drop — при открытии старое ломается и выпадает (факелы) */
export function podium(y: number, open: boolean, put: Put, drop: Put = put) {
  for (let c = -4; c <= 4; c++) for (let b = -1; b <= 32; b++) for (let a = -4; a <= 4; a++) {
    const d = a * a + b * b + c * c, inner = d < 6.25; if (d >= 12.25) continue;
    const set = open ? drop : put; if (b < 0) inner ? put(a, y + b, c, BEDROCK) : set(a, y + b, c, STONE); else if (b > 0) set(a, y + b, c, ''); else if (!inner) put(a, y, c, BEDROCK); else set(a, y, c, open ? PORTAL : '');
  }
  for (let b = 0; b < 4; b++) put(0, y + b, 0, BEDROCK);
  for (const [f, a, c] of [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]] as const) put(a, y + 2, c, `minecraft:wall_torch[facing=${f}]`);
}
export const gate = (n: number, put: Put) => portal(gateAt(n), put);
/** врата в клетке */
export function portal([x, y, z]: number[], put: Put) {
  for (let c = -1; c <= 1; c++) for (let b = -2; b <= 2; b++) for (let a = -1; a <= 1; a++) { const end = Math.abs(b) === 2, axis = !a || !c, mid = !a && !c; put(x + a, y + b, z + c, mid && !b ? 'minecraft:end_gateway' : !b || !(end ? mid : axis) ? '' : BEDROCK); }
}
/** площадка, куда попадают из обычного мира */
export const platform = (put: Put) => { for (let c = -2; c <= 2; c++) for (let b = -1; b < 3; b++) for (let a = 98; a <= 102; a++) put(a, 49 + b, c, b < 0 ? OBSIDIAN : ''); };

/** остров целиком — по кускам: шаг — полоса земли 8 блоков; portal — высота портала выхода (getHeightmapPos под центром) */
export const REACH = 184;
export function* island(seed: bigint, put: Put): Generator<number, number> {
  const t = new EndTerrain(seed); let top = 0;
  for (let x = -REACH; x < REACH; x += 8) { for (let z = -REACH; z < REACH; z += 8) t.cell(x, z, (a, y, c) => { if (!a && !c && y > top) top = y; put(a, y, c, STONE); }); yield (x + REACH) / (REACH * 2); }
  for (const p of pillars(seed)) pillar(p, put); platform(put); podium(top, false, put); return top;
}
export const gems = (seed: bigint) => pillars(seed).map(p => [p.x + .5, p.top + 1, p.z + .5]);

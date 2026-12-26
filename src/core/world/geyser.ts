// Активная сера (PotentSulfurBlock, PotentSulfurBlockEntity): что над ней — столб воды (до 4 блоков) и место, где из воды выходит газ. Одно и то же нужно ядру (мобы, предметы),
// игроку «Прогулки» (его двигает клиент) и частицам.
import { parse, str } from './blocks.ts';
import { fluidOf } from './fluid.ts';
import { info } from './game.ts';

type Get = (x: number, y: number, z: number) => string | null | undefined;
export const GEYSER = /^minecraft:potent_sulfur\[/, f32 = Math.fround, WET = /^minecraft:water\b/;
const source = (s: string | null | undefined) => { const f = fluidOf(s ?? undefined); return !!f && f.t === 'water' && f.src; }, free = (s: string | null | undefined) => !s || WET.test(s) || !info(s)?.collision.length;
/** клетка над водой, откуда идёт газ и бьёт струя (findNoxiousGasSourceBlock); null — воды больше четырёх блоков или сверху закрыто */
export function vent(get: Get, x: number, y: number, z: number): number | null { for (let i = 1; i <= 5; i++) { const s = get(x, y + i, z); if (!source(s) || !WET.test(s!) && !free(s)) return free(s) ? y + i : null; } return null; }
/** куда достаёт струя и до какой скорости разгоняет; каждый тик — +0,2 вверх */
export function jet(get: Get, x: number, y: number, z: number): { box: number[], max: number } | null {
  const top = vent(get, x, y, z); if (top === null) return null; const deep = top - y - 1; let n = 0; while (n < 6 * deep && free(get(x, y + 1 + n, z))) n++;
  return { box: [x, y + 1 + Math.min(0, n - 1), z, x + 1, y + 2 + Math.max(0, n - 1), z + 1], max: f32(.3) + deep * .1 };
}
/** подбросить: скорость вверх после тика (LAUNCH_ENTITY_TICKER) */
export const thrown = (vy: number, max: number) => vy < max ? vy + f32(.2) : vy;
/** дотягивается ли газ из клетки (x, top, z) до глаз p: не дальше 3 блоков, на блок ниже глаз — вода, и до неё ничего не мешает; clear — свободен ли отрезок */
export function reeks(get: Get, x: number, top: number, z: number, p: number[], clear: (a: number[], b: number[]) => boolean) {
  const at = (q: number[]) => get(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2])); if (!free(at(p)) || (p[0] - x - .5) ** 2 + (p[1] - top - .5) ** 2 + (p[2] - z - .5) ** 2 > 9) return false;
  const low = [p[0], p[1] - 1, p[2]]; return source(at(low)) && clear([x + .5, top - .5, z + .5], low);
}
/** состояние по соседям (validBlockState): под водой — мокрая; снизу магма — гейзер с перерывами, источник лавы — бьёт всегда */
export function brew(s: string, above: string | null | undefined, below: string | null | undefined): string {
  const { name, props } = parse(s), was = props.potent_sulfur_state, now = !source(above) ? 'dry' : /^minecraft:lava\b/.test(below ?? '') && fluidOf(below!)?.src ? 'continuous' : below?.startsWith('minecraft:magma_block') ? was === 'erupting' ? was : 'dormant' : 'wet';
  return now === was ? s : str(name, { ...props, potent_sulfur_state: now });
}

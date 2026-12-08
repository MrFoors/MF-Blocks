// Сыпучие блоки как в Minecraft (FallingBlock): песок, красный песок, гравий, сухой бетон, наковальни, яйцо дракона.
// Падают, пока под ними «свободно»: воздух, вода, лава, огонь и то, что заменяется (трава, цветы-однодневки, лозы…) — заменяемое
// при этом пропадает. На полублок, факел, забор — не падают (стоят, как в игре). Пол сцены — y = 0.
// Сухой бетон в воде или рядом с водой (кроме воды снизу) — застывает в бетон; падая в воду, останавливается в ней.
// Без интерфейса — проверка: npm test (tests/gravity.test.ts).

const NM = new Map<string, string>();
const nm = (s: string | undefined) => { if (!s) return ''; let n = NM.get(s); if (n === undefined) { n = s.replace('minecraft:', '').split('[')[0]; if (NM.size > 100000) NM.clear(); NM.set(s, n); } return n; }; // один раз на строку
export const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|[a-z_]+_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg)$/;
const FREE = /^(air|cave_air|void_air|water|lava|fire|soul_fire|bubble_column|short_grass|grass|tall_grass|fern|large_fern|dead_bush|bush|short_dry_grass|tall_dry_grass|seagrass|tall_seagrass|vine|glow_lichen|crimson_roots|warped_roots|nether_sprouts|hanging_roots|structure_void|light)$/;
const FA = new Map<string, boolean>(), FR = new Map<string, boolean>(); // один раз на строку состояния
export const falls = (s: string | undefined) => { if (!s) return false; let v = FA.get(s); if (v === undefined) { v = FALLS.test(nm(s)); FA.set(s, v); } return v; };
export const free = (s: string | undefined) => { if (!s) return true; let v = FR.get(s); if (v === undefined) { v = FREE.test(nm(s)) || (nm(s) === 'snow' && /layers=1\b/.test(s)); FR.set(s, v); } return v; };
const water = (s: string | undefined) => nm(s) === 'water' || /waterlogged=true/.test(s || '');
const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z;
import { P3, pack } from './world.ts';

export type Move = { from: number[], to: number[], state: string };
// get — состояние клетки (мир с уже сделанной правкой); keys — клетки, которые поменялись.
// Ответ: что поменять ещё (клетка → состояние или null) и какие блоки упали (для анимации)
export function settle(get: (x: number, y: number, z: number) => string | undefined, keys: string[], limit = 200000) {
  const set = new Map<string, string | null>(), moves: Move[] = [], ns = new Map<number, string | null>(); // ns — то же, что set, по числу клетки (без строк)
  const g = (x: number, y: number, z: number) => { if (!ns.size) return get(x, y, z); const v = ns.get(pack(x, y, z)); return v !== undefined ? v || undefined : get(x, y, z); };
  const touches = (x: number, y: number, z: number) => [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].some(([dx, dy, dz]) => water(g(x + dx, y + dy, z + dz)));
  const harden = (s: string) => s.replace(/_concrete_powder\b/, '_concrete');
  const work: number[][] = [];
  for (const k of keys) { const [x, y, z] = P3(k); if (!falls(get(x, y, z)) && !falls(get(x, y + 1, z))) continue; work.push([x, y, z], [x, y + 1, z]); } // не сыпучее и над ним не сыпучее — падать нечему
  let n = 0;
  while (work.length && n++ < limit) {
    const [x, y, z] = work.pop()!, s = g(x, y, z);
    if (!s || !falls(s)) continue;
    const powder = /_concrete_powder$/.test(nm(s));
    let ty = y;
    if (!(powder && water(s))) while (ty - 1 >= 0 && free(g(x, ty - 1, z))) { ty--; if (powder && water(g(x, ty, z))) break; } // сухой бетон в воде — стоп
    let to = s;
    if (powder && touches(x, ty, z) || powder && water(g(x, ty, z))) to = harden(s); // застыл
    if (ty === y && to === s) continue;
    set.set(K(x, y, z), null); set.set(K(x, ty, z), to); ns.set(pack(x, y, z), null); ns.set(pack(x, ty, z), to);
    if (ty !== y) { moves.push({ from: [x, y, z], to: [x, ty, z], state: to }); work.push([x, y + 1, z]); } // над ним — тоже может падать
  }
  return { set, moves };
}

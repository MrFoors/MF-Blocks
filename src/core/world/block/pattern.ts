// Заготовка фигуры без головы (BlockPattern.find с canSpawnGolem и WitherSkullBlock.canSpawnMob): раздатчик ставит тыкву или череп блоком, если рядом такая есть.
// Ищет, как игра, с запасом: любая из клеток на 1–2 блока дальше может быть углом фигуры, поэтому блок встаёт и там, где голем потом не соберётся
type At = (x: number, y: number, z: number) => string | null | undefined;
const DIR = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]], bare = (s: string | null | undefined) => s ? s.replace(/^minecraft:/, '').replace(/\[.*/, '') : 'air';
const AIR = /^(cave_|void_)?air$/, SNOW = /^snow_block$/, IRON = /^iron_block$/, COPPER = /^(waxed_)?(copper_block|(exposed|weathered|oxidized)_copper)$/, SOUL = /^soul_(sand|soil)$/;
/** строки сверху вниз, клетки слева направо; null — всё равно что */
function near(at: At, x: number, y: number, z: number, rows: (RegExp | null)[][]) {
  const n = Math.max(rows.length, rows[0].length);
  for (let i = 0; i < n ** 3; i++) for (const d of DIR) for (const r of DIR) {
    if (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) continue; const c = [x + i % n, y + Math.floor(i / n) % n, z + Math.floor(i / n / n)];
    if (rows.every((l, h) => l.every((q, w) => !q || q.test(bare(at(c[0] + d[0] * h + r[0] * w, c[1] + d[1] * h + r[1] * w, c[2] + d[2] * h + r[2] * w)))))) return true;
  }
  return false;
}
/** ждёт тыкву: снежный, железный, медный голем */
export const golemReady = (at: At, x: number, y: number, z: number) => near(at, x, y, z, [[null], [SNOW], [SNOW]]) || near(at, x, y, z, [[AIR, null, AIR], [IRON, IRON, IRON], [AIR, IRON, AIR]]) || near(at, x, y, z, [[null], [COPPER]]);
/** ждёт череп: иссушитель */
export const witherReady = (at: At, x: number, y: number, z: number) => near(at, x, y, z, [[null, null, null], [SOUL, SOUL, SOUL], [AIR, SOUL, AIR]]);

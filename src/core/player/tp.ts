// Координаты команды /tp (Vec3Argument, WorldCoordinate, TeleportCommand). ponytail: ^ (по взгляду), цели и поворот — когда понадобятся
export type Tp = [x: number, y: number, z: number] | /** не три числа */ 'args' | /** дальше края мира */ 'far';
/** игра пускает до 30 000 000, у нас номер куска — 16 бит (world.ts, ck): до 2 097 152 */
export const EDGE = 2000000;
/** at — где стоит сейчас, координаты игры (ноги). Целое x и z — середина блока, ~ — от себя */
export function tpTo(words: string[], at: number[]): Tp {
  if (words.length !== 3) return 'args'; const p: number[] = [];
  for (let i = 0; i < 3; i++) { const m = /^(~?)([+-]?(?:\d+\.?\d*|\.\d+))?$/.exec(words[i].replace(',', '.')); if (!m || !m[1] && !m[2]) return 'args'; const n = +(m[2] ?? 0); p.push(m[1] ? at[i] + n : i !== 1 && !m[2].includes('.') ? n + .5 : n); }
  return Math.abs(p[0]) > EDGE || Math.abs(p[2]) > EDGE || Math.abs(p[1]) >= 2e7 ? 'far' : p as [number, number, number];
}

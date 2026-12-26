// Данные игры о каждом состоянии блока (Э1, docs/core-plan.md): форма столкновения, опорная форма, какие грани держат
// (SupportType FULL / CENTER / RIGID), флаги (проводит ли сигнал, целая ли коробка…), свет. Выгружено самой игрой
// (MF-GameDump на сервере в GitHub Actions) → tools/gamedata.ts → gen/states.ts. Без браузера и three.js.
import { BLOCKS, SHAPES } from './gen/states.ts';

export const FLAG = { air: 1, randomTick: 2, signal: 4, analog: 8, replaceable: 16, skylight: 32, occlude: 64, collisionFull: 128, conductor: 256, blockEntity: 512, tool: 1024, lava: 2048, solid: 4096, lightShape: 8192 };
// биты граней — как Direction.ordinal() в игре
export const DIR_BIT: Record<string, number> = { down: 1, up: 2, north: 4, south: 8, west: 16, east: 32 };
/** outline — контур (getShape): по нему луч выбирает блок, как в игре; light: испускает (0…15) | гасит << 4 (getLightDampening); occlusion — форма, которой блок закрывает свет по граням (getOcclusionShape) */
export type Info = { collision: number[][], support: number[][], sturdy: number, center: number, rigid: number, flags: number, light: number, occlusion: number[][], outline: number[][], /** вид клетки для пути мобов (PathType) */ path: number, /** цвет на карте (MapColor.id) */ color: number };

// коробки игры (пиксели 0…16) → координаты MF-Blocks (центр блока — 0, от −0,5 до 0,5); каждая форма — один раз
const boxes: number[][][] = [];
const shape = (i: number) => boxes[i] ??= Array.from({ length: SHAPES[i].length / 6 }, (_, j) => SHAPES[i].slice(j * 6, j * 6 + 6).map(v => v / 16 - .5));

const cache = new Map<string, Info | null>();
/** что игра знает о состоянии «minecraft:имя[k=v,…]»; null — такого состояния в игре нет (чужой блок, опечатка) */
export function info(state: string): Info | null {
  let r = cache.get(state); if (r !== undefined) return r;
  r = null;
  const m = /^(?:minecraft:)?([^\[]+)(?:\[(.*)\])?$/.exec(state), b = m && BLOCKS[m[1]];
  if (b) {
    const [props, tup, idx, def] = b, kv: Record<string, string> = {};
    for (const p of (m![2] || '').split(',')) { const i = p.indexOf('='); if (i > 0) kv[p.slice(0, i)] = p.slice(i + 1); }
    const dv: number[] = []; for (let i = props.length - 1, d = def; i >= 0; i--) { const k = props[i].length - 1; dv[i] = d % k; d = Math.floor(d / k); } // значения состояния по умолчанию
    let n = 0, ok = true;
    props.forEach(([name, ...vals], i) => { const v = kv[name] === undefined ? dv[i] : vals.indexOf(kv[name]); if (v < 0) ok = false; n = n * vals.length + v; }); // не указано — как по умолчанию
    if (ok) { const t = tup[idx ? idx.charCodeAt(n) - 48 : 0];
      if (t) r = { collision: shape(t[0]), support: shape(t[1]), sturdy: t[2], center: t[3], rigid: t[4], flags: t[5], light: t[6], occlusion: shape(t[7]), outline: shape(t[8]), path: t[9], color: t[10] }; }
  }
  cache.set(state, r); return r;
}
/** грань dir держит (Block.isFaceSturdy): FULL — целая, CENTER — середина (факел, фонарь), RIGID — жёсткая (колокол) */
export const sturdy = (i: Info, dir: string, type: 'full' | 'center' | 'rigid' = 'full') => !!((type === 'full' ? i.sturdy : type === 'center' ? i.center : i.rigid) & DIR_BIT[dir]);

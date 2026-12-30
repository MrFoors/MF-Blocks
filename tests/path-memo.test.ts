// Память о клетках на один ход (Memo): поиск с ней находит тот же путь, что и без неё, — в случайных мирах, для ходящих и земноводных
import test from 'node:test'; import assert from 'node:assert/strict';
import { PT, findPath, memo } from '../src/core/entity/ai/path.ts';

const BLOCKS = ['stone', 'stone', 'stone', 'stone', 'water[level=0]', 'water[level=0]', 'oak_fence[east=false,north=false,south=false,waterlogged=false,west=false]', 'stone_slab[type=bottom,waterlogged=false]', 'rail[shape=north_south,waterlogged=false]', 'oak_door[facing=north,half=lower,hinge=left,open=false,powered=false]', 'lily_pad', 'magma_block', 'honey_block', 'cactus[age=0]', 'fire[age=0,east=false,north=false,south=false,up=false,west=false]', 'lava[level=0]', 'oak_leaves[distance=1,persistent=false,waterlogged=false]', 'oak_trapdoor[facing=north,half=bottom,open=false,powered=false,waterlogged=false]'].map(s => 'minecraft:' + s);
let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, int = (n: number) => Math.floor(rnd() * n);
const line = (p: any) => JSON.stringify([p.ok, p.target, p.nodes.map((n: any) => [n.x, n.y, n.z, n.type, n.malus, n.g, n.walked])]);
/** сверка с другим поиском — для ручной проверки против прежнего кода */ export function check(worlds: number, other = findPath) {
  let n = 0, ok = 0; for (let q = 0; q < worlds; q++) {
    const map = new Map<string, string>(), fill = .05 + rnd() * .2; for (let x = -12; x < 12; x++) for (let z = -12; z < 12; z++) { const top = int(3); for (let y = 0; y <= top; y++) map.set(x + ',' + y + ',' + z, BLOCKS[int(4)]); for (let y = top; y < 7; y++) if (rnd() < fill) map.set(x + ',' + y + ',' + z, BLOCKS[int(BLOCKS.length)]); }
    const get = (x: number, y: number, z: number) => map.get(x + ',' + y + ',' + z), wide = [.2, .25, .45, .7][int(4)], amphi = rnd() < .5, e: any = { kind: 'mob', x: rnd() * 4 - 2, y: 3 + int(2), z: rnd() * 4 - 2, wide, tall: wide * 2, onGround: rnd() < .8 };
    const w: any = { get, minY: 0, e, inFluid: rnd() < .3, float: rnd() < .6, range: 256, drop: 3, frogs: amphi && rnd() < .7, nav: amphi ? 'amphi' : undefined, malus: rnd() < .5 ? { [PT.WATER]: 4, [PT.TRAPDOOR]: -1 } : undefined, doors: rnd() < .3 }, m = memo(get as any, 0, [Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)]);
    for (let i = 0; i < 25; i++) { const to = [int(11) - 5, int(6), int(11) - 5], len = 5 + int(8); if (i === 12) w.malus = { [PT.WATER]: 0 }; // сменились цены посреди хода
      const a = other(w, [to], 0, len), b = findPath({ ...w, memo: m }, [to], 0, len); assert.equal(line(b), line(a), `мир ${q}, цель ${to}`); n++; if (a.ok) ok++; } }
  return [n, ok]; }
test('поиск пути с памятью о клетках — тот же путь', () => { const [n, ok] = check(120); assert.ok(ok > n / 20, `дошёл ${ok} из ${n}`); });

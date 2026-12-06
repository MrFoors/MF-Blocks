// Проверка: npm test — сущности: рамки и картины (клетки, опора, подбор картины, NBT для .schem)
import { cells, supports, survives, fitPainting, toNBT, fromNBT, anchor, type Ent, type Variant } from '../src/core/world/entities.ts';
import { writeNBT, readNBT, buildSchem, parseSchem } from '../src/formats/nbt.ts';

const fail = (...m) => { console.error('FAIL', ...m); process.exit(1); };
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(what, JSON.stringify(a), '≠', JSON.stringify(b)); };
const V: Variant[] = [{ id: 'kebab', w: 1, h: 1, asset: 'kebab' }, { id: 'pool', w: 2, h: 1, asset: 'pool' }, { id: 'skeleton', w: 4, h: 3, asset: 'skeleton' }];
const vs = new Map(V.map(v => [v.id, v]));

// рамка на стене (лицом на север, стена южнее)
const fr: Ent = { id: 1, type: 'item_frame', pos: [0, 1, 0], facing: 'north', item: 'stone', rot: 3 };
eq(cells(fr), [[0, 1, 0]], 'рамка: клетка'); eq(supports(fr), [[0, 1, 1]], 'рамка: опора — сзади');
// картина 4×3 лицом на север тянется на восток и вверх
const sk: Ent = { id: 2, type: 'painting', pos: [0, 0, 0], facing: 'north', variant: 'skeleton' };
eq(cells(sk, vs).length, 12, 'картина: 12 клеток'); eq(cells(sk, vs)[11], [3, 2, 0], 'картина: дальний угол');
// стена 5×3 — влезает самая большая; стена 2×1 — средняя
const wall = (w: number, h: number) => (c: number[]) => c[2] === 1 && c[0] >= -2 && c[0] < w - 2 && c[1] >= 0 && c[1] < h;
const ok = (w: number, h: number) => (e: Ent) => survives(e, wall(w, h), () => true, vs);
eq(fitPainting([0, 1, 0], 'north', V, ok(5, 3))?.variant, 'skeleton', 'подбор: большая');
eq(fitPainting([0, 0, 0], 'north', V, ok(3, 1))?.variant, 'pool', 'подбор: 2×1');
eq(fitPainting([0, 0, 0], 'up', V, ok(5, 3)), null, 'на пол — нельзя');
// якорь, как в игре: у ширины 4 — вторая клетка с конца по «против часовой» (на запад): x=2
eq(anchor(sk, vs), [2, 1, 0], 'якорь картины');
// NBT туда-обратно (с углом схемы)
for (const e of [fr, sk, { ...fr, type: 'glow_item_frame', facing: 'up', item: undefined, rot: 0 }]) {
  const back = fromNBT(readNBT(writeNBT('', toNBT(e, vs, [-5, 0, -5])).buffer), vs, [-5, 0, -5]);
  const { id, ...want } = e; const { id: _, ...got } = back!;
  if (e.type === 'painting') eq([got.pos, got.facing, got.variant], [want.pos, want.facing, want.variant], 'NBT картины');
  else eq([got.pos, got.facing, got.item, got.rot || 0], [want.pos, want.facing, want.item, want.rot || 0], 'NBT рамки ' + e.facing);
}
// .schem: блок + рамка — сущность внутри схемы
const schem = parseSchem(readNBT(buildSchem([[0, 1, 1, 'minecraft:stone']], 4000, o => [toNBT(fr, vs, o)], cells(fr)).buffer));
eq(schem.entities.length, 1, '.schem: сущность записана');
eq(fromNBT(schem.entities[0], vs, [0, 1, 0])?.pos, [0, 1, 0], '.schem: рамка на месте');
console.log('entities ok');

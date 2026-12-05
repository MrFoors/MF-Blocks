// Проверка: npm test — «Подгонка» (как Tinker в Axiom)
import { tinker, family, mask, fromMask, parts, type Blocks } from '../src/engine/tinker.ts';

const fail = (...m) => { console.error('FAIL', ...m); process.exit(1); };
const eq = (a, b, what) => { if (a !== b) fail(what, a, '≠', b); };
const B = ['true', 'false'], H = ['north', 'south', 'west', 'east'];
const blocks: Blocks = {
  oak_planks: { props: {}, def: {} },
  oak_stairs: { props: { facing: H, half: ['top', 'bottom'], shape: ['straight', 'inner_left', 'inner_right', 'outer_left', 'outer_right'], waterlogged: B }, def: { facing: 'north', half: 'bottom', shape: 'straight', waterlogged: 'false' } },
  oak_slab: { props: { type: ['top', 'bottom', 'double'], waterlogged: B }, def: { type: 'bottom', waterlogged: 'false' } },
  bamboo: { props: { age: ['0', '1'] }, def: { age: '0' } }, bamboo_planks: { props: {}, def: {} }, bamboo_stairs: { props: {}, def: {} },
  oak_fence: { props: { north: B, south: B, east: B, west: B, waterlogged: B }, def: { north: 'false', south: 'false', east: 'false', west: 'false', waterlogged: 'false' } },
  stone_wall: { props: { north: ['none', 'low', 'tall'], south: ['none', 'low', 'tall'], east: ['none', 'low', 'tall'], west: ['none', 'low', 'tall'], up: B }, def: { north: 'none', south: 'none', east: 'none', west: 'none', up: 'true' } },
  furnace: { props: { facing: H, lit: B }, def: { facing: 'north', lit: 'false' } },
  observer: { props: { facing: [...H, 'up', 'down'], powered: B }, def: { facing: 'south', powered: 'false' } },
  oak_log: { props: { axis: ['x', 'y', 'z'] }, def: { axis: 'y' } },
  oak_trapdoor: { props: { facing: H, half: ['top', 'bottom'], open: B }, def: { facing: 'north', half: 'bottom', open: 'false' } },
  red_bed: { props: { facing: H, part: ['head', 'foot'] }, def: { facing: 'north', part: 'foot' } },
  candle: { props: { candles: ['1', '2', '3', '4'], lit: B }, def: { candles: '1', lit: 'false' } },
  stone: { props: {}, def: {} },
};
const s = (n: string, p = '') => 'minecraft:' + n + (p ? '[' + p + ']' : '');

// семьи: доски ↔ ступеньки ↔ плита; бамбук — доски, а не растение
eq(family(blocks, 'oak_planks')?.stairs, 'oak_stairs', 'семья дуба');
eq(family(blocks, 'bamboo_stairs')?.base, 'bamboo_planks', 'бамбук');
eq(family(blocks, 'stone'), null, 'камень без ступенек');

// маски ступенек сходятся с моделями игры: лицо — высокая сторона; внешний «левый» — лицо ∩ против часовой
const f = family(blocks, 'oak_stairs');
eq(mask(f, 'oak_stairs', { facing: 'north', half: 'bottom', shape: 'straight' }), 0x3f, 'прямая на север');
eq(mask(f, 'oak_stairs', { facing: 'north', half: 'bottom', shape: 'outer_left' }), 0x1f, 'внешний левый: северо-запад');
eq(mask(f, 'oak_stairs', { facing: 'north', half: 'bottom', shape: 'inner_left' }), 0x7f, 'внутренний левый: север + запад');
for (const half of ['top', 'bottom']) for (const facing of H) for (const shape of blocks.oak_stairs.props.shape) { // туда и обратно
  const m = mask(f, 'oak_stairs', { facing, half, shape }), back = fromMask(f, m, { waterlogged: 'false' });
  if (mask(f, 'oak_stairs', Object.fromEntries(/\[(.*)\]/.exec(back)[1].split(',').map(kv => kv.split('=')))) !== m) fail('маска туда-обратно', facing, half, shape, back);
}
eq(fromMask(f, 0x0f | 0x90, {}), null, 'диагональ — нет такого блока');

// полный блок: нажал на верх в северо-западной четверти — кубик убран → внутренний угол
eq(tinker(blocks, s('oak_planks'), { face: 'up', p: [-.25, .5, -.25] }), s('oak_stairs', 'facing=east,half=bottom,shape=inner_right,waterlogged=false'), 'полный → угол');
// прямая ступенька на север: верх нижней ступени (юг) — кубик появляется над ней → полный блок не сразу: сперва внутренний угол
eq(tinker(blocks, s('oak_stairs', 'facing=north,half=bottom,shape=straight'), { face: 'up', p: [.25, 0, .25] }), s('oak_stairs', 'facing=north,half=bottom,shape=inner_right,waterlogged=false'), 'ступенька + кубик');
// ступенька: верх высокой части сверху — кубик убран → внешний угол; ещё раз — плита
const o = tinker(blocks, s('oak_stairs', 'facing=north,half=bottom,shape=straight'), { face: 'up', p: [.25, .5, -.25] });
eq(o, s('oak_stairs', 'facing=north,half=bottom,shape=outer_left,waterlogged=false'), 'ступенька → внешний угол');
eq(tinker(blocks, o, { face: 'up', p: [-.25, .5, -.25] }), s('oak_slab', 'type=bottom,waterlogged=false'), 'угол → плита');
// плита: на верх — кубик сверху → внешний угол; бок плиты — убрать нельзя (3 кубика внизу — не блок)
eq(tinker(blocks, s('oak_slab', 'type=bottom'), { face: 'up', p: [.25, 0, .25] }), s('oak_stairs', 'facing=east,half=bottom,shape=outer_right,waterlogged=false'), 'плита → угол');
eq(tinker(blocks, s('oak_slab', 'type=bottom'), { face: 'east', p: [.5, -.25, .25] }), s('oak_stairs', 'facing=east,half=bottom,shape=outer_right,waterlogged=false'), 'бок плиты — кубик сверху');
// внешний угол (как на скрине): бок нижнего кубика — сверху ставится кубик, а не «нельзя»
eq(tinker(blocks, s('oak_stairs', 'facing=north,half=bottom,shape=outer_left'), { face: 'south', p: [-.25, -.25, .5] }), s('oak_stairs', 'facing=west,half=bottom,shape=straight,waterlogged=false'), 'бок нижнего — кубик сверху');
eq(parts(blocks, s('oak_stairs', 'facing=north,half=bottom,shape=outer_left'), { face: 'east', p: [.5, -.25, -.25] }).add?.join(), '0,0,-0.5,0.5,0.5,0', 'обводка: зелёный кубик сверху');
// вода сохраняется
eq(tinker(blocks, s('oak_slab', 'type=bottom,waterlogged=true'), { face: 'up', p: [.25, 0, .25] })?.includes('waterlogged=true'), true, 'вода');

// забор: нажал на столб с востока — ветка на восток; по ветке сверху — убрать её
const fence = tinker(blocks, s('oak_fence'), { face: 'east', p: [.125, .3, 0] });
eq(fence, s('oak_fence', 'east=true,north=false,south=false,waterlogged=false,west=false'), 'забор: ветка');
eq(tinker(blocks, fence, { face: 'up', p: [.4, .45, 0] }), s('oak_fence', 'east=false,north=false,south=false,waterlogged=false,west=false'), 'забор: убрать ветку');
// стена: нет → низкая → высокая → нет; столб сверху — столбик
let w = s('stone_wall');
for (const want of ['low', 'tall', 'none']) { w = tinker(blocks, w, { face: 'north', p: [0, 0, -.25] }); if (!w.includes('north=' + want)) fail('стена', want, w); }
eq(tinker(blocks, s('stone_wall'), { face: 'up', p: [0, .5, 0] })?.includes('up=false'), true, 'стена: столбик');

// печка: нажатая сторона — лицо; сверху — поворот по часовой
eq(tinker(blocks, s('furnace'), { face: 'west', p: [-.5, 0, 0] }), s('furnace', 'facing=west,lit=false'), 'печка: лицо');
eq(tinker(blocks, s('furnace'), { face: 'up', p: [0, .5, 0] }), s('furnace', 'facing=east,lit=false'), 'печка: поворот');
eq(tinker(blocks, s('observer'), { face: 'up', p: [0, .5, 0] }), s('observer', 'facing=up,powered=false'), 'наблюдатель вверх');
eq(tinker(blocks, s('oak_log'), { face: 'east', p: [.5, 0, 0] }), s('oak_log', 'axis=x'), 'бревно: ось');
eq(tinker(blocks, s('oak_trapdoor'), { face: 'up', p: [0, -.3, 0] }), s('oak_trapdoor', 'facing=north,half=top,open=false'), 'люк: верх');
eq(tinker(blocks, s('red_bed'), { face: 'east', p: [.5, 0, 0] }), null, 'кровать не крутим');
eq(tinker(blocks, s('candle', 'candles=4'), { face: 'up', p: [0, 0, 0] }), s('candle', 'candles=1,lit=false'), 'свечи по кругу');
eq(tinker(blocks, s('stone'), { face: 'up', p: [0, .5, 0] }), null, 'камень не меняется');
// обводка: у ступеньки 6 кубиков; тап сверху по высокой части — красным тот кубик, по нижней ступени — зелёным кубик над ней
const ps = parts(blocks, s('oak_stairs', 'facing=north,half=bottom,shape=straight'), { face: 'up', p: [.25, .5, -.25] });
eq(ps.on.length, 6, 'обводка: 6 кубиков'); eq(ps.del?.join(), '0,0,-0.5,0.5,0.5,0', 'обводка: убрать');
eq(parts(blocks, s('oak_stairs', 'facing=north,half=bottom,shape=straight'), { face: 'up', p: [.25, 0, .25] }).add?.join(), '0,0,0,0.5,0.5,0.5', 'обводка: добавить');

// забор: столб + ветка на восток; нажал на запад — зелёная ветка на запад
const pf = parts(blocks, s('oak_fence', 'east=true'), { face: 'west', p: [-.125, 0, 0] });
eq(pf.on.length, 2, 'забор: столб и ветка'); eq(pf.add?.join(), '-0.5,-0.5,-0.125,-0.125,0.5,0.125', 'забор: ветка на запад');
eq(parts(blocks, s('furnace'), { face: 'west', p: [-.5, 0, 0] }).add?.join(), '-0.5,-0.5,-0.5,-0.44,0.5,0.5', 'печь: новое лицо');
eq(parts(blocks, s('stone'), null), null, 'камень: без частей');
// внешний угол (верх — северо-запад): бок нижнего юго-восточного по диагонали — сверху два кубика → внутренний угол; на восточный бок — к северу ближе
eq(tinker(blocks, s('oak_stairs', 'facing=north,half=bottom,shape=outer_left'), { face: 'east', p: [.5, -.25, .05] }), s('oak_stairs', 'facing=north,half=bottom,shape=inner_right,waterlogged=false'), 'диагональ → внутренний угол');
eq(parts(blocks, s('oak_stairs', 'facing=north,half=bottom,shape=outer_left'), { face: 'east', p: [.5, -.25, .05] }).add?.join(), '0,0,-0.5,0.5,0.5,0.5', 'обводка: два кубика');
console.log('tinker ok');

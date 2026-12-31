// Блоки как данные: состояния, предмет ↔ блок, установка, соединение, поворот, «нажать». Без браузера и three.js —
// этим пользуются и редактор, и будущий встроенный сервер (src/server). Данные блоков игры загружает core/assets/mc.ts (setBlocks).
import { modelOf } from './shapes.ts';
import { FLAG, info, sturdy } from './game.ts';
import { FENCE, WOODEN, WALL, BARS, GATE, EXCEPTION, POST_OVERRIDE } from './gen/connect.ts';

export let BLOCKS: Record<string, { props: Record<string, string[]>, def: Record<string, string> }> = {};   // name -> {props:{k:[v]}, def:{k:v}}
export let PALETTE = [];  // блоки, у которых есть предмет (как в творческом)
export let DATA_VERSION = 0;
/** данные блоков версии игры (summary/blocks), список предметов и номер данных — при загрузке версии */
export function setBlocks(b: typeof BLOCKS, palette: string[], dataVersion: number) { BLOCKS = b; PALETTE = palette; DATA_VERSION = dataVersion; PARSED.clear(); }
const D = Math.PI / 180;

// предмет, который ставит блок под другим именем (как BlockItem в игре): пыль → провод, семена → росток, ведро → жидкость
export const ITEM_BLOCK: Record<string, string> = { redstone: 'redstone_wire', string: 'tripwire', wheat_seeds: 'wheat', carrot: 'carrots', potato: 'potatoes', beetroot_seeds: 'beetroots',
  pumpkin_seeds: 'pumpkin_stem', melon_seeds: 'melon_stem', sweet_berries: 'sweet_berry_bush', glow_berries: 'cave_vines', cocoa_beans: 'cocoa', torchflower_seeds: 'torchflower_crop',
  pitcher_pod: 'pitcher_crop', water_bucket: 'water', lava_bucket: 'lava', powder_snow_bucket: 'powder_snow' };
const BLOCK_ITEM = Object.fromEntries(Object.entries(ITEM_BLOCK).map(([i, b]) => [b, i]));
// варианты предмета — как в игре, один предмет с разным содержимым: «light#15» (свет уровня 15), «test_block#log», «painting#earth»
export const baseOf = (n: string) => n && n.split('#')[0];
export const varOf = (n: string) => n?.split('#')[1];
export const VAR_PROP: Record<string, string> = { light: 'level', test_block: 'mode' }; // вариант — свойство блока
export const varProps = (n: string) => { const b = baseOf(n), v = varOf(n); return v != null && VAR_PROP[b] ? { [VAR_PROP[b]]: v } : null; };
export const vary = (n: string, s: string) => { const o = varProps(n); if (!o || !s) return s; const { name, props } = parse(s); return str(name, { ...props, ...o }); }; // состояние блока с вариантом предмета
export const blockOf = (n: string) => { n = baseOf(n); const b = n && (ITEM_BLOCK[n] || n); return b && BLOCKS[b] ? b : null; }; // что ставит предмет (null — не блок: меч, яблоко…)
export const itemOf = (b: string) => BLOCK_ITEM[b] || b; // блок в мире → предмет (пипетка)

// ─── СОСТОЯНИЯ ──────────────────────────────────────────────────────────
// разбор строки состояния — один раз на строку (строки состояний в мире одни и те же: палитра); наружу — копия свойств
const PARSED = new Map<string, { name: string, props: Record<string, string> }>();
/** то же без копии — только читать: опору спрашивают тысячи раз на чанк, и каждая копия свойств уходила в мусор */
export function peek(state: string): { readonly name: string, readonly props: Readonly<Record<string, string>> } {
  let r = PARSED.get(state);
  if (!r) {
    const m = /^(?:minecraft:)?([^\[]+)(?:\[(.*)\])?$/.exec(state);
    const name = m[1], props = { ...(BLOCKS[name]?.def || {}) };
    if (m[2]) for (const kv of m[2].split(',')) { const [k, v] = kv.split('='); props[k] = v; }
    r = { name, props }; if (PARSED.size > 200000) PARSED.clear(); PARSED.set(state, r);
  }
  return r;
}
export function parse(state) { const r = peek(state); return { name: r.name, props: { ...r.props } }; }
export function str(name, props) {
  const ks = Object.keys(props).sort();
  return 'minecraft:' + name + (ks.length ? '[' + ks.map(k => k + '=' + props[k]).join(',') + ']' : '');
}

export const defaultState = n => str(n, BLOCKS[n]?.def || {});
/** стопка из одинаковых (canBeReplaced + getStateForPlacement): нажал тем же предметом — на один больше: свечи (CandleBlock), морские огурцы (SeaPickleBlock),
 *  черепашьи яйца (TurtleEggBlock), лепестки и полевые цветы (FlowerBedBlock), опавшие листья (LeafLitterBlock) — до 4; снег слоями (SnowLayerBlock) — до 8,
 *  а нажатием по самому снегу — только сверху. clicked — нажали по этой клетке (иначе она — та, куда ставишь); face — грань нажатия. null — не стопка */
const STACK: [RegExp, string, number][] = [[/^([a-z_]+_)?candle$/, 'candles', 4], [/^sea_pickle$/, 'pickles', 4], [/^turtle_egg$/, 'eggs', 4], [/^(pink_petals|wildflowers)$/, 'flower_amount', 4], [/^leaf_litter$/, 'segment_amount', 4], [/^snow$/, 'layers', 8]];
export function stackOnto(cur: string | null | undefined, block: string | null, clicked: boolean, face: string) {
  if (!cur || !block) return null; const { name, props } = parse(cur); if (name !== block.replace(/^minecraft:/, '')) return null;
  const r = STACK.find(([re]) => re.test(name)), n = r ? +props[r[1]] : NaN; if (!r || !(n < r[2])) return null;
  if (name === 'snow' && clicked && face !== 'up') return null;
  return str(name, { ...props, [r[1]]: String(n + 1) });
}

const MULTI = /^(glow_lichen|sculk_vein|resin_clump)$/;
/** блок уступает место тому, что ставят (BlockBehaviour.canBeReplaced): трава, папоротник, сухой куст, лозы, огонь, вода, один слой снега… — но не цветы. Тем же предметом — нет (стопки — stackOnto) */
export function yields(cur: string | null | undefined, block: string) {
  if (!cur) return true; const { name, props } = parse(cur), faces = Object.values(props).filter(v => v === 'true').length - (props.waterlogged === 'true' ? 1 : 0);
  if (name === 'vine' && block === name) return faces < 5; if (MULTI.test(name)) return block !== name || faces < 6; // VineBlock, MultifaceBlock: в ту же клетку — ещё на одну сторону
  if (name === 'snow') return props.layers === '1' && block !== 'snow';
  return !!((info(cur)?.flags ?? 0) & (FLAG.air | FLAG.replaceable)) && (block !== name || /^(water|lava|bubble_column)$/.test(name));
}

export const CW = { north: 'east', east: 'south', south: 'west', west: 'north' }, CCW = { east: 'north', south: 'east', west: 'south', north: 'west' };
// сундук рядом с одиночным сундуком так же повёрнутым — соединяются; без пары — снова одиночный
export function chestPair(state, nb) { // nb: dir -> состояние соседа
  const { name, props } = parse(state);
  if (!BLOCKS[name]?.props.type?.includes('left')) return state;
  const f = props.facing, ok = (d, want) => { const o = nb[d] && parse(nb[d]); return o && o.name === name && o.props.facing === f && (o.props.type === want || o.props.type === 'single'); };
  let type = props.type;
  if (type === 'left' && !ok(CW[f], 'right')) type = 'single';
  if (type === 'right' && !ok(CCW[f], 'left')) type = 'single';
  if (type === 'single') type = ok(CW[f], 'single') ? 'left' : ok(CCW[f], 'single') ? 'right' : 'single';
  return str(name, { ...props, type });
}

// ─── УСТАНОВКА КАК В ИГРЕ ────────────────────────────────────────────────
export const DIR = { north: [0,0,-1], south: [0,0,1], west: [-1,0,0], east: [1,0,0], up: [0,1,0], down: [0,-1,0] };
export const OPP = { north: 'south', south: 'north', west: 'east', east: 'west', up: 'down', down: 'up' };
export const dirOf = v => {
  const a = v.map(Math.abs), i = a.indexOf(Math.max(...a));
  return [['west','east'], ['down','up'], ['north','south']][i][v[i] > 0 ? 1 : 0];
};
const wallOf = n => n === 'torch' ? 'wall_torch' : n.replace(/_(hanging_sign|torch|sign|banner|skull|head|fan)$/, '_wall_$1');

// c: {normal:[x,y,z], look:[x,y,z], hitY:0..1} → [[dx,dy,dz,state], ...]
export function place(name, c) {
  const n = dirOf(c.normal), side = n !== 'up' && n !== 'down';
  if (side && BLOCKS[wallOf(name)] && wallOf(name) !== name) name = wallOf(name);
  const b = BLOCKS[name]; if (!b) return [[0, 0, 0, 'minecraft:' + name]];
  const V = b.props, p = { ...b.def };
  const look = dirOf([c.look[0], 0, c.look[2]]), look3 = dirOf(c.look);
  if (V.facing) {
    if (V.facing.includes('up')) p.facing = /piston|dispenser|dropper|crafter|barrel|command_block/.test(name) ? OPP[look3] : /observer/.test(name) ? look3 : n;
    else if (name === 'hopper') p.facing = side ? OPP[n] : 'down'; // HopperBlock: носик — в блок, по которому нажали; сверху или снизу — вниз
    else if (/wall|ladder|tripwire_hook|trapdoor/.test(name)) p.facing = side ? n : OPP[look]; // люк на стене — от стены, открывается к ней
    else if (/stairs|door|fence_gate|_bed$/.test(name)) p.facing = look; // повторитель и компаратор — как печь (DiodeBlock): развёрнуто, сигнал выходит туда, куда смотрит игрок
    else p.facing = OPP[look];
  }
  if (V.persistent) p.persistent = 'true'; // LeavesBlock: поставленная рукой не опадает
  if (V.orientation) { // CrafterBlock: лицом к игроку, верх — вверх (лежит — по взгляду); JigsawBlock: лицом от нажатой грани
    const front = name === 'jigsaw' ? n : OPP[look3]; p.orientation = front + '_' + (front === 'up' ? name === 'jigsaw' ? OPP[look] : look : front === 'down' ? OPP[look] : 'up'); }
  if (V.axis) p.axis = side ? (n === 'east' || n === 'west' ? 'x' : 'z') : 'y';
  if (V.face) { p.face = n === 'up' ? 'floor' : n === 'down' ? 'ceiling' : 'wall'; p.facing = p.face === 'wall' ? n : look; }
  const upper = n === 'down' || (side && c.hitY > .5);
  if (V.half?.includes('top')) p.half = upper ? 'top' : 'bottom';
  if (V.type?.includes('double')) p.type = upper ? 'top' : 'bottom';
  if (V.rotation) p.rotation = String(Math.round((Math.atan2(c.look[0], -c.look[2]) / D + 360) * 16 / 360) % 16);
  if (V.hanging) p.hanging = String(n === 'down');
  if (VINE_TIP.test(name)) p.age = String(Math.floor(Math.random() * 25)); // GrowingPlantHeadBlock.getStateForPlacement: докуда дорастёт — случайно
  if (/(^|_)rail$/.test(name)) p.shape = look === 'east' || look === 'west' ? 'east_west' : 'north_south'; // BaseRailBlock.getStateForPlacement: вдоль взгляда
  if (name === 'tripwire') { const ew = look === 'east' || look === 'west'; p.east = p.west = String(ew); p.north = p.south = String(!ew); } // нить — вдоль взгляда (у соседей — соединится с ними)
  for (const k in p) if (!V[k].includes(p[k])) p[k] = b.def[k];
  if (V.half?.includes('upper')) return [[0, 0, 0, str(name, { ...p, half: 'lower' })], [0, 1, 0, str(name, { ...p, half: 'upper' })]];
  if (V.part?.includes('head')) { const d = DIR[p.facing]; return [[0, 0, 0, str(name, { ...p, part: 'foot' })], [d[0], 0, d[2], str(name, { ...p, part: 'head' })]]; }
  return [[0, 0, 0, str(name, p)]];
}

// заборы, стены, панели соединяются с соседями
export const CONNECTS = /attached_|fence|_wall$|pane$|_bars$|redstone_wire|chain|stairs|_door$|chest$|tripwire|vine|glow_lichen|sculk_vein|grass_block|podzol|mycelium/; // вид зависит от соседей
const short = (n: string) => n.replace(/^minecraft:/, '');
const fam = (n: string) => { n = short(n); return WALL.has(n) ? 'wall' : FENCE.has(n) ? 'fence' : BARS.has(n) ? 'pane' : null; };
const OPPD = { north: 'south', south: 'north', east: 'west', west: 'east' }, CWD = { north: 'east', east: 'south', south: 'west', west: 'north' };
const AXIS = (d: string) => d === 'east' || d === 'west' ? 'x' : 'z';
/** грань соседа к нам целая (BlockState.isFaceSturdy, FULL) — по данным игры; чужой блок — по модели */
function faceSolid(o: string, face: string) { const i = info(o); return i ? sturdy(i, face) : !!modelOf(o)?.full; }
/** калитка цепляется, если повёрнута поперёк (FenceGateBlock.connectsToDirection: ось facing = ось direction.getClockWise()) */
const gateTo = (o: { name: string, props: any }, dir: string) => GATE.has(short(o.name)) && AXIS(o.props.facing) === AXIS(CWD[dir]);
/** цепляется ли блок name к соседу o со стороны d (o смотрит на нас гранью OPP[d]) — FenceBlock / WallBlock / IronBarsBlock.connectsTo */
function connectsTo(name: string, f: string, o: string, d: string) {
  const q = parse(o), n = short(q.name), dir = OPPD[d], solid = !EXCEPTION.has(n) && faceSolid(o, dir);
  if (f === 'fence') return solid || (FENCE.has(n) && WOODEN.has(n) === WOODEN.has(short(name))) || gateTo(q, dir);
  if (f === 'pane') return solid || BARS.has(n) || WALL.has(n);
  return WALL.has(n) || solid || BARS.has(n) || gateTo(q, dir);
}
// стена: высокая сторона и столбик — по форме блока сверху (WallBlock.updateShape: нижняя грань его столкновения накрывает пробную форму)
const POST = [7, 7, 9, 9], SIDE = { north: [7, 0, 9, 9], south: [7, 7, 9, 16], west: [0, 7, 9, 9], east: [7, 7, 16, 9] }; // x0, z0, x1, z1 в пикселях
function covered(above: string | undefined, r: number[]) {
  if (!above) return false; const i = info(above); if (!i) return !!modelOf(above)?.full;
  const face = i.collision.filter(b => b[1] <= -0.5 + 1e-6).map(b => b.map(v => (v + .5) * 16)); // коробки, касающиеся низа
  for (let x = r[0]; x < r[2]; x++) for (let z = r[1]; z < r[3]; z++) if (!face.some(b => b[0] <= x + .5 && x + .5 <= b[3] && b[2] <= z + .5 && z + .5 <= b[5])) return false;
  return true;
}
// угол ступенек — как StairBlock.getStairsShape в игре: ступенька спереди повёрнута боком — внешний угол, сзади — внутренний
// (если сбоку не стоит такая же ступенька, смотрящая туда же: тогда это прямой ряд)
function stairShape(p, nb) {
  const st = (d: string) => { const o = nb[d] && parse(nb[d]); return o && /stairs$/.test(o.name) && o.props.half === p.half ? o.props : null; };
  const free = (d: string) => { const o = st(d); return !o || o.facing !== p.facing; };
  const f = st(p.facing);
  if (f && f.facing !== p.facing && f.facing !== OPP[p.facing] && free(OPP[f.facing])) return f.facing === CCW[p.facing] ? 'outer_left' : 'outer_right';
  const b = st(OPP[p.facing]);
  if (b && b.facing !== p.facing && b.facing !== OPP[p.facing] && free(b.facing)) return b.facing === CCW[p.facing] ? 'inner_left' : 'inner_right';
  return 'straight';
}
export function connect(state, nb) { // nb: dir -> state соседа или undefined (up — сверху, для стен)
  const { name, props } = parse(state), V = BLOCKS[name]?.props, f = fam(name);
  { const m = /^attached_(melon|pumpkin)_stem$/.exec(name); // AttachedStemBlock.updateShape: плода сбоку нет — снова прямой стебель (возраст 7)
    if (m) { const f = nb[props.facing]; return f && parse(f).name === m[1] ? state : `minecraft:${m[1]}_stem[age=7]`; } }
  if (/stairs$/.test(name) && props.facing in CW) return str(name, { ...props, shape: stairShape(props, nb) });
  if (short(name) === 'tripwire') { // TripWireBlock.shouldConnectTo: к нити и к крюку, который смотрит на неё
    const c: Record<string, string> = {};
    for (const d of ['north', 'south', 'east', 'west']) { const o = nb[d] && parse(nb[d]), n = o && short(o.name);
      c[d] = String(n === 'tripwire' || (n === 'tripwire_hook' && o.props.facing === OPPD[d])); }
    if (Object.values(c).some(v => v === 'true')) Object.assign(props, c); // соединиться не с кем — как поставили (вдоль взгляда)
    return str(name, props);
  }
  if (GATE.has(short(name)) && props.facing in CWD) { // FenceGateBlock.updateShape: в стене, если по бокам (поперёк facing) стена
    const a = CWD[props.facing], b = OPPD[a], isWall = (o?: string) => !!o && WALL.has(short(parse(o).name));
    return str(name, { ...props, in_wall: String(isWall(nb[a]) || isWall(nb[b])) });
  }
  if (!f || !V?.north) return state;
  const on: Record<string, boolean> = {};
  for (const d of ['north', 'south', 'east', 'west']) on[d] = !!nb[d] && connectsTo(name, f, nb[d], d);
  if (f !== 'wall') { for (const d in on) props[d] = String(on[d]); return str(name, props); }
  // стена: сторона высокая, если блок сверху накрывает её пробную форму; столбик (up) — WallBlock.shouldRaisePost
  const up = nb.up;
  for (const d in on) props[d] = !on[d] ? 'none' : covered(up, SIDE[d]) ? 'tall' : 'low';
  const upQ = up && parse(up), none = (d: string) => props[d] === 'none';
  if (upQ && WALL.has(short(upQ.name)) && upQ.props.up === 'true') props.up = 'true';
  else if ((none('north') && none('south') && none('east') && none('west')) || none('north') !== none('south') || none('east') !== none('west')) props.up = 'true';
  else if ((props.north === 'tall' && props.south === 'tall') || (props.east === 'tall' && props.west === 'tall')) props.up = 'false';
  else props.up = String(!!upQ && (POST_OVERRIDE.has(short(upQ.name)) || covered(up, POST)));
  return str(name, props);
}

// поворот состояния на k четвертей против часовой (вид сверху) — для вставки повёрнутой голограммы
const CCWD = { east: 'north', north: 'west', west: 'south', south: 'east' };
export function rotate(state, k) {
  if (!k) return state;
  const { name, props } = parse(state), p = { ...props };
  for (let i = 0; i < k; i++) {
    if (p.facing in CCWD) p.facing = CCWD[p.facing];
    if (p.axis === 'x') p.axis = 'z'; else if (p.axis === 'z') p.axis = 'x';
    if (p.rotation != null) p.rotation = String((+p.rotation + 12) % 16);
    if (/rail$/.test(name) && p.shape) { const t = p.shape.split('_').map(d => CCWD[d] ?? d); p.shape = t[0] === 'ascending' ? t.join('_') : t.includes('north') && t.includes('south') ? 'north_south' : t.sort((a, b) => +/east|west/.test(a) - +/east|west/.test(b)).join('_').replace('west_east', 'east_west'); }
    if ('north' in p && 'east' in p) { const o = { ...p }; for (const d in CCWD) p[CCWD[d]] = o[d]; }
  }
  return str(name, p);
}

// «нажать» как правой кнопкой в игре; null — блок не реагирует
// real — как на настоящем сервере (прогулка): железные двери и люки рукой не открыть, печь и свеча от клика не зажигаются
export function use(state, real = false) {
  const { name, props } = parse(state), p = { ...props }, V = BLOCKS[name]?.props || {};
  const flip = k => { p[k] = String(p[k] !== 'true'); };
  if ('open' in p && !/iron_(door|trapdoor)/.test(name)) flip('open');
  else if (/lever|_button$/.test(name)) flip('powered');
  else if (name === 'redstone_wire') { // точка ↔ крест (RedstoneWireBlock.useWithoutItem); линии к соседям — не переключаются
    const v = ['north', 'east', 'south', 'west'].map(d => p[d] || 'none');
    if (v.every(x => x === 'none')) for (const d of ['north', 'east', 'south', 'west']) p[d] = 'side';
    else if (v.every(x => x === 'side')) for (const d of ['north', 'east', 'south', 'west']) p[d] = 'none';
    else return null;
  }
  else if (name === 'repeater') p.delay = String(+p.delay % 4 + 1);
  else if (name === 'comparator') p.mode = p.mode === 'compare' ? 'subtract' : 'compare';
  else if (name === 'daylight_detector') flip('inverted');
  else if (name === 'note_block') p.note = String((+p.note + 1) % 25);
  else if ('copper_golem_pose' in p) { const l = ['standing', 'sitting', 'running', 'star']; p.copper_golem_pose = l[(l.indexOf(p.copper_golem_pose) + 1) % 4]; } // CopperGolemStatueBlock.updatePose
  else if ('lit' in p && !real) flip('lit');
  else if ('open' in p && !real) flip('open'); // железные двери/люки — в игре от редстоуна, в редакторе можно и рукой
  else return null;
  for (const k in p) if (V[k] && !V[k].includes(p[k])) return null;
  return str(name, p);
}

// ─── МОТЫГА, ЛОПАТА, ТОПОР (BlockTransformers, CampfireBlock: как в игре 26.3) ─────────────
const STRIP = /^((oak|dark_oak|pale_oak|poplar|acacia|cherry|birch|jungle|spruce|mangrove)_(log|wood)|(warped|crimson)_(stem|hyphae)|bamboo_block)$/;
/** блок (x, y, z) стал to: вторая половина двери и медного сундука — такая же (DoorBlock, CopperChestBlock.updateShape) */
export function bothHalves(get: (x: number, y: number, z: number) => string | null | undefined, x: number, y: number, z: number, to: string): [string, string][] {
  const { name, props } = parse(to), out: [string, string][] = [[`${x},${y},${z}`, to]], up = props.half === 'lower' ? 1 : -1;
  if (/_door$/.test(name) && /_door\[/.test(get(x, y + up, z) ?? '')) out.push([`${x},${y + up},${z}`, str(name, { ...props, half: up > 0 ? 'upper' : 'lower' })]);
  if (/copper_chest$/.test(name) && props.type !== 'single') { const d = DIR[(props.type === 'left' ? CW : CCW)[props.facing]], a = [x + d[0], z + d[2]], s = get(a[0], y, a[1]); if (/copper_chest\[/.test(s ?? '')) out.push([`${a[0]},${y},${a[1]}`, str(name, parse(s!).props)]); }
  return out;
}
/** растущие верхушки (GrowingPlantHeadBlock) */
const VINE_TIP = /^(kelp|weeping_vines|twisting_vines|cave_vines)$/;
/** нажали инструментом item по блоку state (грань face — куда смотрит нажатая сторона; above — блок сверху): во что он превратится; null — ничего */
export function toolUse(item: string, state: string | undefined, above: string | undefined, face: string) {
  if (!state) return null; const { name: n, props: p } = parse(state), up = !above, kind = /_(hoe|shovel|axe)$/.exec(item)?.[1];
  if (item === 'honeycomb') return BLOCKS['waxed_' + n] ? str('waxed_' + n, p) : null; // HoneycombItem.WAXABLES: вся медь, у которой есть вощёная пара
  if (item === 'shears') return VINE_TIP.test(n) && p.age !== '25' ? str(n, { ...p, age: '25' }) : null; // ShearsItem.useOn: верхушка больше не растёт
  if (kind === 'shovel') {
    if (/campfire$/.test(n) && p.lit === 'true') return str(n, { ...p, lit: 'false' }); // лопата гасит костёр
    if (face !== 'down' && up && /^(grass_block|dirt|podzol|coarse_dirt|mycelium|rooted_dirt)$/.test(n)) return 'minecraft:dirt_path';
  }
  if (kind === 'hoe') {
    if (face !== 'down' && up && /^(grass_block|dirt_path|dirt)$/.test(n)) return 'minecraft:farmland[moisture=0]';
    if (face !== 'down' && up && n === 'coarse_dirt') return 'minecraft:dirt';
    if (n === 'rooted_dirt') return 'minecraft:dirt';
  }
  if (kind === 'axe') {
    if (STRIP.test(n)) return str('stripped_' + n, p); // кора — снять
    const m = /^(waxed_)?(exposed|weathered|oxidized)_(.+)$/.exec(n);
    if (m && !m[1]) { const prev = { exposed: '', weathered: 'exposed_', oxidized: 'weathered_' }[m[2]]!; const to = prev + m[3]; return str(to === 'copper' ? 'copper_block' : to, p); } // соскоблить окисление
    if (n.startsWith('waxed_')) return str(n.slice(6), p); // снять воск
  }
  return null;
}

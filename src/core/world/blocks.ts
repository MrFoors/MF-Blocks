// Блоки как данные: состояния, предмет ↔ блок, установка, соединение, поворот, «нажать». Без браузера и three.js —
// этим пользуются и редактор, и будущий встроенный сервер (src/server). Данные блоков игры загружает core/assets/mc.ts (setBlocks).
import { modelOf } from './shapes.ts';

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
export function parse(state) {
  let r = PARSED.get(state);
  if (!r) {
    const m = /^(?:minecraft:)?([^\[]+)(?:\[(.*)\])?$/.exec(state);
    const name = m[1], props = { ...(BLOCKS[name]?.def || {}) };
    if (m[2]) for (const kv of m[2].split(',')) { const [k, v] = kv.split('='); props[k] = v; }
    r = { name, props }; if (PARSED.size > 200000) PARSED.clear(); PARSED.set(state, r);
  }
  return { name: r.name, props: { ...r.props } };
}
export function str(name, props) {
  const ks = Object.keys(props).sort();
  return 'minecraft:' + name + (ks.length ? '[' + ks.map(k => k + '=' + props[k]).join(',') + ']' : '');
}

export const defaultState = n => str(n, BLOCKS[n]?.def || {});

const CW = { north: 'east', east: 'south', south: 'west', west: 'north' }, CCW = { east: 'north', south: 'east', west: 'south', north: 'west' };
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
  if (V.axis) p.axis = side ? (n === 'east' || n === 'west' ? 'x' : 'z') : 'y';
  if (V.face) { p.face = n === 'up' ? 'floor' : n === 'down' ? 'ceiling' : 'wall'; p.facing = p.face === 'wall' ? n : look; }
  const upper = n === 'down' || (side && c.hitY > .5);
  if (V.half?.includes('top')) p.half = upper ? 'top' : 'bottom';
  if (V.type?.includes('double')) p.type = upper ? 'top' : 'bottom';
  if (V.rotation) p.rotation = String(Math.round((Math.atan2(c.look[0], -c.look[2]) / D + 360) * 16 / 360) % 16);
  if (V.hanging) p.hanging = String(n === 'down');
  for (const k in p) if (!V[k].includes(p[k])) p[k] = b.def[k];
  if (V.half?.includes('upper')) return [[0, 0, 0, str(name, { ...p, half: 'lower' })], [0, 1, 0, str(name, { ...p, half: 'upper' })]];
  if (V.part?.includes('head')) { const d = DIR[p.facing]; return [[0, 0, 0, str(name, { ...p, part: 'foot' })], [d[0], 0, d[2], str(name, { ...p, part: 'head' })]]; }
  return [[0, 0, 0, str(name, p)]];
}

// заборы, стены, панели соединяются с соседями
export const CONNECTS = /attached_|fence|_wall$|pane$|iron_bars|redstone_wire|chain|stairs|_door$|chest$|tripwire|vine|glow_lichen|sculk_vein|grass_block|podzol|mycelium/; // вид зависит от соседей
const fam = n => /_wall$/.test(n) ? 'wall' : /fence/.test(n) ? 'fence' : /pane$|iron_bars/.test(n) ? 'pane' : null;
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
export function connect(state, nb) { // nb: dir -> state соседа или undefined
  const { name, props } = parse(state), V = BLOCKS[name]?.props, f = fam(name);
  { const m = /^attached_(melon|pumpkin)_stem$/.exec(name); // AttachedStemBlock.updateShape: плода сбоку нет — снова прямой стебель (возраст 7)
    if (m) { const f = nb[props.facing]; return f && parse(f).name === m[1] ? state : `minecraft:${m[1]}_stem[age=7]`; } }
  if (/stairs$/.test(name) && props.facing in CW) return str(name, { ...props, shape: stairShape(props, nb) });
  if (!f || !V?.north) return state;
  for (const d of ['north', 'south', 'east', 'west']) {
    const o = nb[d], on = o && (fam(parse(o).name) === f || modelOf(o)?.full);
    props[d] = V[d].includes('true') ? String(!!on) : on ? 'low' : 'none';
  }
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
    if ('north' in p && 'east' in p) { const o = { ...p }; for (const d in CCWD) p[CCWD[d]] = o[d]; }
  }
  return str(name, p); // ponytail: рельсы (shape north_south…) не поворачиваются — добавить, если понадобится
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
  else if ('lit' in p && !real) flip('lit');
  else if ('open' in p && !real) flip('open'); // железные двери/люки — в игре от редстоуна, в редакторе можно и рукой
  else return null;
  for (const k in p) if (V[k] && !V[k].includes(p[k])) return null;
  return str(name, p);
}

// ─── МОТЫГА, ЛОПАТА, ТОПОР (BlockTransformers, CampfireBlock: как в игре 26.3) ─────────────
const STRIP = /^((oak|dark_oak|pale_oak|poplar|acacia|cherry|birch|jungle|spruce|mangrove)_(log|wood)|(warped|crimson)_(stem|hyphae)|bamboo_block)$/;
/** нажали инструментом item по блоку state (грань face — куда смотрит нажатая сторона; above — блок сверху): во что он превратится; null — ничего */
export function toolUse(item: string, state: string | undefined, above: string | undefined, face: string) {
  if (!state) return null; const { name: n, props: p } = parse(state), up = !above, kind = /_(hoe|shovel|axe)$/.exec(item)?.[1];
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

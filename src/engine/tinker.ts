// «Подгонка» — как Tinker в Axiom: тап по блоку меняет его по тому, КУДА нажал.
// - заборы, стены, панели, решётки: сторона, на которую нажал, — соединение появляется / пропадает (у стены: нет → низкая → высокая);
// - ступеньки, плиты и их полные блоки — блок из 8 кубиков-половинок (2×2×2): нажал на наружную грань кубика — он убирается,
//   на грань, за которой внутри блока пусто (верх нижней ступени) — кубик там появляется. Полный → ступенька → угол → плита и обратно;
// - печки, наблюдатели, поршни…: нажатая сторона становится лицом (уже лицо или сторона не подходит — поворот по часовой);
//   брёвна и столбы — ось по нажатой грани; люк — сверху/снизу — верх/низ;
// - остальное — как в Axiom: возраст, слои, свечи… по кругу, потом «горит», «висит», «запитан».
// Без интерфейса и без three.js — проверка: npm test (tests/tinker.test.ts).

export type Blocks = Record<string, { props: Record<string, string[]>, def: Record<string, string> }>;
export type Hit = { face: string, p: number[] }; // грань, по которой нажали (north…down), и точка на ней относительно центра блока (−0.5…0.5)

const parse = (blocks: Blocks, state: string) => {
  const m = /^(?:minecraft:)?([^\[]+)(?:\[(.*)\])?$/.exec(state), name = m[1], props: Record<string, string> = { ...(blocks[name]?.def || {}) };
  if (m[2]) for (const kv of m[2].split(',')) { const [k, v] = kv.split('='); props[k] = v; }
  return { name, props };
};
const str = (name: string, props: Record<string, string>) => { const ks = Object.keys(props).sort(); return 'minecraft:' + name + (ks.length ? '[' + ks.map(k => k + '=' + props[k]).join(',') + ']' : ''); };
const H4 = ['north', 'east', 'south', 'west'];
export const CW = { north: 'east', east: 'south', south: 'west', west: 'north' }, CCW = { north: 'west', west: 'south', south: 'east', east: 'north' };
const N = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };

// ─── СЕМЬИ: ПОЛНЫЙ БЛОК / СТУПЕНЬКИ / ПЛИТА ─────────────────────────────
type Fam = { base?: string, stairs?: string, slab?: string };
const fams = new WeakMap<Blocks, Map<string, Fam>>();
export function family(blocks: Blocks, name: string): Fam | null {
  let m = fams.get(blocks);
  if (!m) {
    fams.set(blocks, m = new Map());
    const by = new Map<string, Fam>();
    for (const n in blocks) { const r = /^(.+)_(stairs|slab)$/.exec(n); if (!r) continue; const f = by.get(r[1]) || {}; f[r[2]] = n; by.set(r[1], f); }
    for (const [stem, f] of by) {
      f.base = [stem + '_planks', stem + 's', stem + '_block', stem].find(b => blocks[b] && !/_(stairs|slab|wall|fence)$/.test(b)); // бамбук: bamboo_planks, а не растение
      for (const n of [f.base, f.stairs, f.slab]) if (n) m.set(n, f);
    }
  }
  return m.get(name) || null;
}

// кубик: бит (y<<2)|(z<<1)|x, где x=1 — восток, z=1 — юг, y=1 — верх
const SIDE = { north: 0b0011, south: 0b1100, west: 0b0101, east: 0b1010 }; // половина слоя (биты (z<<1)|x)
function partial(facing: string, shape: string) {
  const f = SIDE[facing];
  return shape === 'outer_left' ? f & SIDE[CCW[facing]] : shape === 'outer_right' ? f & SIDE[CW[facing]]
    : shape === 'inner_left' ? f | SIDE[CCW[facing]] : shape === 'inner_right' ? f | SIDE[CW[facing]] : f;
}
export function mask(fam: Fam, name: string, props: Record<string, string>): number {
  if (name === fam.base) return 0xff;
  if (name === fam.slab) return props.type === 'double' ? 0xff : props.type === 'top' ? 0xf0 : 0x0f;
  const p = partial(props.facing, props.shape || 'straight');
  return props.half === 'top' ? 0xf0 | p : 0x0f | p << 4;
}
const SHAPES = ['straight', 'outer_left', 'outer_right', 'inner_left', 'inner_right'];
export function fromMask(fam: Fam, m: number, keep: Record<string, string>): string | null {
  const wl = keep.waterlogged != null ? { waterlogged: keep.waterlogged } : {};
  if (m === 0xff) return fam.base ? str(fam.base, {}) : fam.slab ? str(fam.slab, { ...wl, type: 'double' }) : null;
  const lo = m & 15, hi = m >> 4;
  if (fam.slab && (m === 0x0f || m === 0xf0)) return str(fam.slab, { ...wl, type: m === 0x0f ? 'bottom' : 'top' });
  if (!fam.stairs || (lo !== 15 && hi !== 15)) return null;
  const half = lo === 15 ? 'bottom' : 'top', part = half === 'bottom' ? hi : lo;
  for (const facing of H4) for (const shape of SHAPES) if (partial(facing, shape) === part) return str(fam.stairs, { ...wl, facing, half, shape });
  return null; // два кубика по диагонали — такого блока в игре нет
}
// куда нажали и что будет: по порядку первое, из чего выходит настоящий блок —
// 1) за гранью внутри блока пусто — кубик туда (верх нижней ступени);
// 2) убрать кубик, в который нажали;
// 3) нельзя (из плиты/ступеньки так не выйдет) — кубик над / под ним (тап по боку нижней ступени ставит сверху)
function octAct(fam: Fam, m: number, hit: Hit, props: Record<string, string>) {
  const n = N[hit.face], q = hit.p.map((v, i) => v - n[i] * .02), b = q.map(v => v > 0 ? 1 : 0); // кубик, в который нажали (чуть внутрь от грани)
  if (!(m & obit(b))) return null; // мимо (неточность на краю)
  const a = n.findIndex(v => v), nb = [...b]; nb[a] += n[a]; // кубик за гранью
  const col = [b[0], 1 - b[1], b[2]], tries: { add: boolean, c: number[][] }[] = [];
  if ((nb[a] === 0 || nb[a] === 1) && !(m & obit(nb))) tries.push({ add: true, c: [nb] });
  tries.push({ add: false, c: [b] }, { add: !(m & obit(col)), c: [col] });
  // 4) над нажатым по диагонали от верхнего кубика — одним не выйти: ещё и соседний, ближе к пальцу (получится внутренний угол)
  if (!(m & obit(col))) for (const sd of [[1 - col[0], col[1], col[2]], [col[0], col[1], 1 - col[2]]].sort((u, v) => dist(u, hit.p) - dist(v, hit.p)))
    if (!(m & obit(sd))) tries.push({ add: true, c: [col, sd] });
  return tries.find(t => fromMask(fam, apply(m, t), props)) || null;
}
const dist = (c: number[], p: number[]) => Math.hypot((c[0] ? .25 : -.25) - p[0], (c[2] ? .25 : -.25) - p[2]); // от центра кубика (по горизонтали) до точки нажатия
const apply = (m: number, t: { add: boolean, c: number[][] }) => t.c.reduce((r, c) => t.add ? r | obit(c) : r & ~obit(c), m);
// коробка вокруг кубиков (один или два соседних)
const octsBox = (cs: number[][]): Box => { const bs = cs.map(octBox); return [0, 1, 2].map(i => Math.min(...bs.map(b => b[i]))).concat([3, 4, 5].map(i => Math.max(...bs.map(b => b[i])))); };
const obit = (c: number[]) => 1 << (c[1] << 2 | c[2] << 1 | c[0]);
function octants(blocks: Blocks, fam: Fam, name: string, props: Record<string, string>, hit: Hit): string | null {
  const m = mask(fam, name, props), a = octAct(fam, m, hit, props); if (!a) return null;
  const r = fromMask(fam, apply(m, a), props);
  if (!r) return null;
  const o = parse(blocks, r); return str(o.name, o.props); // недостающие свойства — по умолчанию (из досок в ступеньки — без воды)
}

// ─── СОЕДИНЕНИЯ: ЗАБОРЫ, СТЕНЫ, ПАНЕЛИ ───────────────────────────────────
function side(hit: Hit) { // какую сторону имели в виду: ветку (далеко от центра) — по точке, столб — по грани
  const [x, , z] = hit.p;
  if (Math.max(Math.abs(x), Math.abs(z)) > .22) return Math.abs(x) > Math.abs(z) ? (x > 0 ? 'east' : 'west') : (z > 0 ? 'south' : 'north');
  return H4.includes(hit.face) ? hit.face : null;
}
const nextOf = (vs: string[], v: string) => vs[(vs.indexOf(v) + 1) % vs.length];

// ─── ГЛАВНОЕ ─────────────────────────────────────────────────────────────
// новое состояние или null — этот блок так не меняется
export function tinker(blocks: Blocks, state: string, hit: Hit): string | null {
  const { name, props } = parse(blocks, state), V = blocks[name]?.props || {}, p = { ...props };
  // соединения: забор, стена, панель, решётка
  if (V.north && V.east && !V.facing) {
    const s = side(hit);
    if (!s) { if (V.up) { p.up = String(p.up !== 'true'); return str(name, p); } return null; } // столб стены сверху — столбик
    p[s] = V[s].includes('true') ? String(p[s] !== 'true') : nextOf(['none', 'low', 'tall'].filter(v => V[s].includes(v)), p[s]);
    return str(name, p);
  }
  const fam = family(blocks, name);
  if (fam) return octants(blocks, fam, name, props, hit);
  if (V.facing && !V.part) { // кровать (part) повернуть нельзя — вторая половина уехала бы
    if ((hit.face === 'up' || hit.face === 'down') && V.half?.includes('top') && !V.facing.includes('up')) { p.half = p.half === 'top' ? 'bottom' : 'top'; return str(name, p); } // люк
    if (V.facing.includes(hit.face) && hit.face !== p.facing) p.facing = hit.face;
    else { const hs = H4.filter(d => V.facing.includes(d)); if (!hs.length) return null; let d = p.facing; do d = CW[d] || hs[0]; while (!hs.includes(d)); p.facing = d; }
    if (p.type === 'left' || p.type === 'right') p.type = 'single'; // сундук: пару соберёт заново edit()
    return str(name, p);
  }
  if (V.axis) { const ax = { east: 'x', west: 'x', up: 'y', down: 'y', north: 'z', south: 'z' }[hit.face]; p.axis = V.axis.includes(ax) && ax !== p.axis ? ax : nextOf(V.axis, p.axis); return str(name, p); }
  for (const k of ['rotation', 'layers', 'candles', 'pickles', 'eggs', 'bites', 'flower_amount', 'segment_amount', 'charges', 'honey_level', 'level', 'age', 'moisture', 'stage', 'note', 'hatch'])
    if (V[k]?.length > 1) { p[k] = nextOf(V[k], p[k]); return str(name, p); }
  for (const k of ['lit', 'hanging', 'powered', 'berries', 'eye', 'has_book', 'bottom', 'signal_fire'])
    if (V[k]) { p[k] = String(p[k] !== 'true'); return str(name, p); }
  return null;
}

// ─── ОБВОДКА ─────────────────────────────────────────────────────────────
// что обвести у блока (коробки в блоке, −0.5…0.5): on — части, которые есть; add / del — что сделает тап в это место.
// null — у блока нет частей (обычная обводка всего блока)
export type Box = number[];
export type Parts = { on: Box[], add?: Box, del?: Box };
const octBox = (c: number[]): Box => [c[0] ? 0 : -.5, c[1] ? 0 : -.5, c[2] ? 0 : -.5, c[0] ? .5 : 0, c[1] ? .5 : 0, c[2] ? .5 : 0];
const faceBox = (f: string): Box => { const n = N[f], b = [-.5, -.5, -.5, .5, .5, .5], a = n.findIndex(v => v); if (n[a] > 0) b[a] = .44; else b[a + 3] = -.44; return b; };
export function parts(blocks: Blocks, state: string, hit: Hit | null): Parts | null {
  const { name, props } = parse(blocks, state), V = blocks[name]?.props || {};
  if (V.north && V.east && !V.facing) { // столб и ветки
    const w = /_wall$/.test(name) ? .25 : /fence/.test(name) ? .125 : .0625, top = (v: string) => v === 'low' ? .375 : .5;
    const arm = (d: string, h = .5): Box => { const b = [-w, -.5, -w, w, h, w], n = N[d], a = n.findIndex(v => v); if (n[a] > 0) { b[a] = w; b[a + 3] = .5; } else { b[a] = -.5; b[a + 3] = -w; } return b; };
    const has = (d: string) => props[d] === 'true' || props[d] === 'low' || props[d] === 'tall';
    const r: Parts = { on: [] }; if (!V.up || props.up === 'true') r.on.push([-w, -.5, -w, w, .5, w]);
    for (const d of H4) if (has(d)) r.on.push(arm(d, top(props[d])));
    if (hit) { const s = side(hit); if (s) r[has(s) ? 'del' : 'add'] = arm(s, has(s) ? top(props[s]) : .5); else if (V.up) r[props.up === 'true' ? 'del' : 'add'] = [-w, -.5, -w, w, .5, w]; }
    return r;
  }
  const fam = family(blocks, name);
  if (fam) {
    const m = mask(fam, name, props), r: Parts = { on: [] };
    for (let i = 0; i < 8; i++) if (m & 1 << i) r.on.push(octBox([i & 1, i >> 2 & 1, i >> 1 & 1]));
    const a = hit && octAct(fam, m, hit, props);
    if (a) r[a.add ? 'add' : 'del'] = octsBox(a.c); // невозможное не подсвечиваем
    return r;
  }
  if (V.facing && !V.part && props.facing) { // лицо — тонкой пластиной; куда повернётся — зелёным
    const r: Parts = { on: [faceBox(props.facing)] }, ns = hit && tinker(blocks, state, hit), nf = ns && parse(blocks, ns).props.facing;
    if (nf && nf !== props.facing) r.add = faceBox(nf);
    return r;
  }
  return null;
}

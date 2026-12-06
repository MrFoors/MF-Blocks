// «Подгонка» — как Tinker в Axiom: тап по блоку меняет его по тому, КУДА нажал.
// - заборы, стены, панели, решётки: сторона, на которую нажал, — соединение появляется / пропадает (у стены: нет → низкая → высокая);
// - ступеньки, плиты и их полные блоки — блок из 8 кубиков-половинок (2×2×2): нажал на наружную грань кубика — он убирается,
//   нажал на верх нижней ступени — кубик над ней появляется; бок кубика (и стенка ступени) — кубик убирается. Полный → ступенька → угол → плита и обратно;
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
// 1) нажал на верх нижней ступени (горизонтальная грань), а над ней пусто — кубик туда;
// 2) иначе — убрать кубик, в который нажали (любая боковая грань, в том числе стенка ступени внутри блока);
// 3) нажал сверху на нижний кубик, а над ним одному не встать (по диагонали от верхнего) — два кубика: над ним и соседний,
//    ближе к пальцу (внутренний угол). С боку сверху ничего не ставится
function octAct(fam: Fam, m: number, hit: Hit, props: Record<string, string>) {
  const n = N[hit.face], q = hit.p.map((v, i) => v - n[i] * .02), b = q.map(v => v > 0 ? 1 : 0); // кубик, в который нажали (чуть внутрь от грани)
  if (!(m & obit(b))) return null; // мимо (неточность на краю)
  const a = n.findIndex(v => v), nb = [...b]; nb[a] += n[a]; // кубик за гранью
  const col = [b[0], 1 - b[1], b[2]], tries: { add: boolean, c: number[][] }[] = [];
  if (a === 1 && (nb[a] === 0 || nb[a] === 1) && !(m & obit(nb))) tries.push({ add: true, c: [nb] }); // добавить — только по верху (низу) ступени, бок — всегда убрать
  else tries.push({ add: false, c: [b] });
  if (a === 1 && !(m & obit(col))) for (const sd of [[1 - col[0], col[1], col[2]], [col[0], col[1], 1 - col[2]]].sort((u, v) => dist(u, hit.p) - dist(v, hit.p)))
    if (!(m & obit(sd))) tries.push({ add: true, c: [col, sd] });
  return tries.find(t => fromMask(fam, apply(m, t), props)) || null;
}
const dist = (c: number[], p: number[]) => Math.hypot((c[0] ? .25 : -.25) - p[0], (c[2] ? .25 : -.25) - p[2]); // от центра кубика (по горизонтали) до точки нажатия
const apply = (m: number, t: { add: boolean, c: number[][] }) => t.c.reduce((r, c) => t.add ? r | obit(c) : r & ~obit(c), m);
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

// Поиск пути мобов — тот же счёт, что findPath в path.ts, до бита (и «видит ли моб цель», sight, — как blind в base.ts); прежний код — запасной. Правишь там — правь и здесь: разницу покажет tests/path-fast.test.ts
// Клетки мира берутся участками 8×8×8 и помнятся между поисками: участок берётся у JS заново, только если в нём что-то менялось (счётчики правок — World.revs, приходят разом).
// Моб дальше 56 клеток от начала (по высоте — 24) не ищет: ответ −1, считает прежний код. Так же, когда летучему нужно случайное.
// Сборка: bash tools/path-wasm.sh
#[link(wasm_import_module = "env")] extern "C" { /** вид клетки, жидкость и коробки этого номера — в KIND, BOX_OF */ fn learn(id: u32); }
const BLOCKED: u8 = 0; const OPEN: u8 = 1; const WALKABLE: u8 = 2; const DOOR: u8 = 3; const TRAPDOOR: u8 = 4; const SNOW: u8 = 5; const ON_SNOW: u8 = 6; const FENCE: u8 = 7; const LAVA: u8 = 8; const WATER: u8 = 9; const WATER_BORDER: u8 = 10; const RAIL: u8 = 11; const NO_RAIL: u8 = 12;
const NEAR_FIRE: u8 = 13; const FIRE: u8 = 14; const NEAR_DAMAGE: u8 = 15; const DAMAGE: u8 = 16; const DOOR_WOOD: u8 = 18; const DOOR_IRON: u8 = 19; const BREACH: u8 = 20; const LEAVES: u8 = 21; const COCOA: u8 = 23; const HONEY: u8 = 22; const CAUTIOUS: u8 = 24; const ON_TRAPDOOR: u8 = 25; const NEAR_DANGER_BIG: u8 = 26; const NONE: u8 = 255;
const KINDS: usize = 27; const SLOTS: usize = 2048; const PAGES: usize = 512; const NODES: usize = 8192; const GOALS: usize = 256; const BOXES: usize = 8192; const PATH: usize = 1024;
/// свойства номера: вид | жидкость << 8 (1 вода, 2 лава) | кувшинка << 10 | известен << 11 | сам блок воды << 12
static mut KIND: [u16; 65536] = [0; 65536]; /// начало коробок << 8 | сколько
static mut BOX_OF: [u32; 65536] = [0; 65536]; static mut BOX: [[f64; 6]; BOXES] = [[0.0; 6]; BOXES];
#[derive(Clone, Copy)] struct Sec { ids: [u16; 512], raw: [u8; 512], /** вид клетки (path_type) там, где он зависит только от этого участка */ own: [u8; 512], /** есть ли опасное или вода */ bad: bool, /** посчитаны ли raw и own: взгляду они не нужны */ typed: bool, /** есть ли блоки; при каком числе правок взяты */ have: bool, rev: u32, bulk: u32, /** когда сверяли с правками и какой это участок: место одно на участки через 128 блоков */ seen: u32, at: (i32, i32, i32) }
static mut SECS: [Sec; SLOTS] = [Sec { ids: [0; 512], raw: [0; 512], own: [0; 512], bad: false, typed: false, have: false, rev: 0, bulk: 0, seen: 0, at: (0, 0, 0) }; SLOTS];
/// клетка одного поиска: n — номер поиска, в котором она заполнялась
#[derive(Clone, Copy)] struct Cell { n: u32, node: u16, cell: u8, mob: u8, level: f64 }
static mut CELLS: [[Cell; 512]; PAGES] = [[Cell { n: 0, node: 0, cell: 0, mob: 0, level: 0.0 }; 512]; PAGES]; static mut PAGE: [(u32, u32); SLOTS] = [(0, 0); SLOTS];
#[derive(Clone, Copy)] struct Node { x: i32, y: i32, z: i32, i: i32, from: i32, g: f64, h: f64, f: f64, walked: f64, malus: f64, kind: u8, closed: bool }
static mut NODE: [Node; NODES] = [Node { x: 0, y: 0, z: 0, i: 0, from: 0, g: 0.0, h: 0.0, f: 0.0, walked: 0.0, malus: 0.0, kind: 0, closed: false }; NODES]; static mut HEAP: [u16; NODES] = [0; NODES];
static mut INP: [f64; 64 + GOALS * 3] = [0.0; 64 + GOALS * 3]; static mut OUT: [f64; 8 + PATH * 8] = [0.0; 8 + PATH * 8];
static mut SEARCH: u32 = 0; static mut USED: usize = 0; static mut EPOCH: u32 = 1; static mut BULK: u32 = 0;
#[no_mangle] pub extern "C" fn ids() -> *const u16 { &raw const SECS as *const u16 }
#[no_mangle] pub extern "C" fn step() -> usize { core::mem::size_of::<Sec>() }
#[no_mangle] pub extern "C" fn kinds() -> *const u16 { &raw const KIND as *const u16 }
#[no_mangle] pub extern "C" fn box_of() -> *const u32 { &raw const BOX_OF as *const u32 }
#[no_mangle] pub extern "C" fn boxes() -> *const f64 { &raw const BOX as *const f64 }
#[no_mangle] pub extern "C" fn inp() -> *const f64 { &raw const INP as *const f64 }
#[no_mangle] pub extern "C" fn out() -> *const f64 { &raw const OUT as *const f64 }
/// в мире что-то менялось: новые счётчики уже в REVS
#[no_mangle] pub extern "C" fn moved(bulk: u32) { unsafe { EPOCH += 1; BULK = bulk; } }



const NEXT: usize = 26; const fn b(l: &[u32]) -> u32 { let mut m = 0; let mut i = 0; while i < l.len() { m |= 1 << l[i]; i += 1; } m }
/// соседи летучего (FlyNodeEvaluator.getNeighbors): сдвиг и кто ещё должен быть свободен — номера раньше в списке, битами
const FLY: [(i32, i32, i32, u32); 26] = { const S: u32 = 0; const W: u32 = 1; const E: u32 = 2; const N: u32 = 3; const U: u32 = 4; const D: u32 = 5; [(0, 0, 1, 0), (-1, 0, 0, 0), (1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, -1, 0, 0),
  (0, 1, 1, b(&[S, U])), (-1, 1, 0, b(&[W, U])), (1, 1, 0, b(&[E, U])), (0, 1, -1, b(&[N, U])), (0, -1, 1, b(&[S, D])), (-1, -1, 0, b(&[W, D])), (1, -1, 0, b(&[E, D])), (0, -1, -1, b(&[N, D])),
  (1, 0, -1, b(&[N, E])), (1, 0, 1, b(&[S, E])), (-1, 0, -1, b(&[N, W])), (-1, 0, 1, b(&[S, W])),
  (1, 1, -1, b(&[14, N, E, U, 9, 8])), (1, 1, 1, b(&[15, S, E, U, 6, 8])), (-1, 1, -1, b(&[16, N, W, U, 9, 7])), (-1, 1, 1, b(&[17, S, W, U, 6, 7])),
  (1, -1, -1, b(&[14, N, E, D, 13, 12])), (1, -1, 1, b(&[15, S, E, D, 10, 12])), (-1, -1, -1, b(&[16, N, W, D, 13, 11])), (-1, -1, 1, b(&[17, S, W, D, 10, 11]))] };
const SHAPED: [f64; KINDS] = [-1., 0., 0., 0., 0., -1., 0., -1., -1., 8., 8., 0., -1., 8., 16., 8., -1., 0., -1., -1., 4., -1., 8., 0., 0., 0., 4.];
const H: [(i32, i32); 4] = [(0, -1), (1, 0), (0, 1), (-1, 0)];
#[inline(always)] fn f32r(v: f64) -> f64 { v as f32 as f64 }
fn partial(t: u8) -> bool { t == FENCE || t == DOOR_WOOD || t == DOOR_IRON }
struct Goal { x: f64, y: f64, z: f64, best: usize, h: f64 }
struct S { mine: u32, epoch: u32, pages: usize, n: usize, bail: bool, ox: i32, oy: i32, oz: i32, min: i32, cost: [f64; KINDS], ex: f64, ey: f64, ez: f64, hw: f64, ht: f64, width: f64, w: i32, tall: i32, up: f64, drop: i32,
  ground: bool, in_fluid: bool, float: bool, doors: bool, fences: bool, amphi: bool, fly: bool, swim: bool, breach: bool, frogs: bool, wades: bool, on_rail: bool, tied: Option<(f64, f64, f64, f64)> }
impl S {
  fn new(i: &[f64]) -> S { let f = i[12] as u32; let b = |n: u32| f >> n & 1 == 1; let (hw, ht) = (i[3], i[4]); let width = f32r(hw * 2.0);
    let mut c = [0.0; KINDS]; c.copy_from_slice(&i[20..20 + KINDS]); let (ox, oy, oz) = (i[0].floor() as i32, i[1].floor() as i32, i[2].floor() as i32);
    let far = |x: i32, y: i32, z: i32| (i[13] - x as f64).powi(2) + (i[14] - y as f64).powi(2) + (i[15] - z as f64).powi(2);
    unsafe { if !b(10) { SEARCH += 1; USED = 0; } S { mine: SEARCH, epoch: EPOCH, pages: USED, n: 0, bail: false, ox, oy, oz, min: i[6] as i32, cost: c, ex: i[0], ey: i[1], ez: i[2], hw, ht, width, w: f32r(width + 1.0).floor() as i32, tall: f32r(f32r(ht) + 1.0).floor() as i32, up: i[5], drop: i[10] as i32,
      ground: b(0), in_fluid: b(1), float: b(2), doors: b(3), fences: b(4), amphi: b(5), fly: b(11), swim: b(12), breach: b(13), frogs: b(6), wades: b(7), on_rail: false, tied: if b(9) { Some((i[13], i[14], i[15], far(ox, oy, oz))) } else { None } } } }
  /// участок этой клетки и место в нём
  #[inline(always)] fn slot(&mut self, x: i32, y: i32, z: i32) -> Option<(usize, usize)> {
    let (sx, sy, sz) = (x >> 3, y >> 3, z >> 3); if ((sx - (self.ox >> 3) + 8) | (sz - (self.oz >> 3) + 8)) & !15 != 0 || (sy - (self.oy >> 3) + 4) & !7 != 0 { self.bail = true; return None; }
    Some((((sy & 7) << 8 | (sx & 15) << 4 | sz & 15) as usize, ((y & 7) << 6 | (z & 7) << 3 | x & 7) as usize)) }
  #[inline(always)] fn sec(&mut self, x: i32, y: i32, z: i32) -> Option<(&'static mut Sec, usize)> { let (s, i) = self.slot(x, y, z)?; let q = part(s, x, y, z, self.epoch); if !q.typed { types(q); } Some((q, i)) }
  #[inline(always)] fn id(&mut self, x: i32, y: i32, z: i32) -> u16 { if y < self.min { return 0; } match self.sec(x, y, z) { Some((q, i)) => q.ids[i], None => 0 } }
  #[inline(always)] fn raw(&mut self, x: i32, y: i32, z: i32) -> u8 { if y < self.min { return BLOCKED; } match self.sec(x, y, z) { Some((q, i)) => q.raw[i], None => OPEN } }
  fn fluid(&mut self, x: i32, y: i32, z: i32) -> u16 { let i = self.id(x, y, z); if i == 0 { 0 } else { kind(i) >> 8 & 3 } }
  fn path_type(&mut self, x: i32, y: i32, z: i32) -> u8 {
    if y < self.min { return BLOCKED; } let Some((q, i)) = self.sec(x, y, z) else { return OPEN }; let t = q.raw[i]; if t != OPEN { return t; }
    let inner = |v: i32| (v & 7) != 0 && (v & 7) != 7; if inner(x) && inner(y) && inner(z) && y - 1 > self.min { if q.own[i] == NONE { q.own[i] = self.over(x, y, z, !q.bad); } return q.own[i]; }
    self.over(x, y, z, false) }
  /// пустая клетка: по тому, что под ней и вокруг; calm — вокруг точно ничего опасного
  fn over(&mut self, x: i32, y: i32, z: i32, calm: bool) -> u8 {
    match self.raw(x, y - 1, z) { OPEN | WATER | LAVA | WALKABLE => OPEN, b @ (FIRE | DAMAGE | HONEY | CAUTIOUS) => b, SNOW => ON_SNOW, TRAPDOOR => ON_TRAPDOOR, _ => if calm { WALKABLE } else { self.around(x, y, z, WALKABLE) } } }
  /// checkNeighbourBlocks: рядом огонь, вода, колючее
  fn around(&mut self, x: i32, y: i32, z: i32, t: u8) -> u8 { for dx in -1..=1 { for dy in -1..=1 { for dz in -1..=1 { if dx == 0 && dz == 0 { continue; } match self.raw(x + dx, y + dy, z + dz) { DAMAGE => return NEAR_DAMAGE, FIRE | LAVA => return NEAR_FIRE, WATER => return WATER_BORDER, CAUTIOUS => return CAUTIOUS, _ => {} } } } } t }
  /// FlyNodeEvaluator.getPathType: воздух — везде можно, над полом — «ходьба»
  fn fly_type(&mut self, x: i32, y: i32, z: i32) -> u8 { let mut t = self.raw(x, y, z); if t != OPEN && t != WALKABLE { return t; }
    if t == OPEN { match self.raw(x, y - 1, z) { FIRE | LAVA => return FIRE, b @ (DAMAGE | COCOA) => return b, FENCE => if (x, y - 1, z) != (self.ox, self.oy, self.oz) { return FENCE; }, WALKABLE | OPEN | WATER => {}, _ => t = WALKABLE } } self.around(x, y, z, t) }
  /// SwimNodeEvaluator: клетка годится, если моб в ней весь в воде
  fn wet(&mut self, x: i32, y: i32, z: i32) -> usize { for a in 0..self.w { for b in 0..self.tall { for c in 0..self.w { let (p, q, r) = (x + a, y + b, z + c);
      if self.breach && q >= self.min && self.id(p, q, r) == 0 && self.fluid(p, q - 1, r) == 1 { let n = self.upd(x, y, z, BREACH); if self.fluid(x, y, z) == 0 { nd(n).malus += 8.0; } return n; } if self.fluid(p, q, r) != 1 { return 0; } } } } self.upd(x, y, z, WATER) }
  fn near_swim(&mut self, i: usize, out: &mut [usize; NEXT]) -> usize { const D: [(i32, i32, i32); 6] = [(0, -1, 0), (0, 1, 0), (0, 0, -1), (0, 0, 1), (-1, 0, 0), (1, 0, 0)]; let c = *nd(i); let l = D.map(|d| self.wet(c.x + d.0, c.y + d.1, c.z + d.2)); let mut k = 0;
    for n in l { if n != 0 && !nd(n).closed { out[k] = n; k += 1; } } for (a, b) in [(2, 5), (5, 3), (3, 4), (4, 2)] { if l[a] != 0 && l[b] != 0 { let n = self.wet(c.x + D[a].0 + D[b].0, c.y, c.z + D[a].2 + D[b].2); if n != 0 && !nd(n).closed { out[k] = n; k += 1; } } } k }
  fn near_fly(&mut self, i: usize, out: &mut [usize; NEXT]) -> usize { let c = *nd(i); let mut l = 0u32; let mut k = 0; for (j, f) in FLY.iter().enumerate() { let (x, y, z) = (c.x + f.0, c.y + f.1, c.z + f.2); let t = self.mob(x, y, z); if !(self.cost(t) >= 0.0) { continue; }
      let n = self.upd(x, y, z, t); if t == WALKABLE { nd(n).malus += 1.0; } l |= 1 << j; if !nd(n).closed && l & f.3 == f.3 { out[k] = n; k += 1; } } k }
  fn start_fly(&mut self) -> usize { let mut y = (self.ey + 0.5).floor() as i32; let (x, z) = (self.ox, self.oz); if self.float && self.in_fluid { y = self.oy; loop { let i = self.id(x, y, z); if self.bail || i == 0 || kind(i) >> 12 & 1 == 0 { break; } y += 1; } }
    let t = self.mob(x, y, z); if self.cost(t) < 0.0 { self.bail = true; return 0; } self.mk(x, y, z) }

  /// клетка этого поиска
  #[inline(always)] fn cell(&mut self, x: i32, y: i32, z: i32) -> Option<&'static mut Cell> { let (s, i) = self.slot(x, y, z)?; unsafe { let p = &mut (*(&raw mut PAGE))[s];
    if p.0 != self.mine { if self.pages == PAGES { self.bail = true; return None; } *p = (self.mine, self.pages as u32); self.pages += 1; USED = self.pages; }
    let c = &mut (*(&raw mut CELLS))[p.1 as usize][i]; if c.n != self.mine { *c = Cell { n: self.mine, node: 0, cell: NONE, mob: NONE, level: f64::NAN }; } Some(c) } }
  fn at(&mut self, x: i32, y: i32, z: i32) -> u8 { let Some(c) = self.cell(x, y, z) else { return BLOCKED }; if c.cell == NONE { c.cell = self.kind_of(x, y, z); } c.cell }
  fn kind_of(&mut self, x: i32, y: i32, z: i32) -> u8 {
    if let Some((tx, ty, tz, own)) = self.tied { let d = (tx - x as f64).powi(2) + (ty - y as f64).powi(2) + (tz - z as f64).powi(2); if d > 1024.0 && d >= own { return BLOCKED; } }
    if self.fly { return self.fly_type(x, y, z); }
    if self.frogs { let i = self.id(x, y - 1, z); if i != 0 && kind(i) >> 10 & 1 == 1 { return OPEN; } }
    if self.amphi && self.raw(x, y, z) == WATER { for (a, b, c) in [(0, -1, 0), (0, 1, 0), (0, 0, -1), (0, 0, 1), (-1, 0, 0), (1, 0, 0)] { if self.raw(x + a, y + b, z + c) == BLOCKED { return WATER_BORDER; } } return WATER; }
    self.path_type(x, y, z) }
  #[inline(always)] fn cost(&self, t: u8) -> f64 { self.cost[t as usize] }
  /// всё, что заденет коробка моба
  fn mob(&mut self, x: i32, y: i32, z: i32) -> u8 { let Some(c) = self.cell(x, y, z) else { return BLOCKED }; if c.mob == NONE { c.mob = self.of_mob(x, y, z); } c.mob }
  fn of_mob(&mut self, x: i32, y: i32, z: i32) -> u8 {
    let mut set = 0u32; for a in 0..self.w { for b in 0..self.tall { for c in 0..self.w { let mut t = self.at(x + a, y + b, z + c); if t == RAIL && !self.on_rail { t = NO_RAIL; } if t == DOOR_WOOD && self.doors { t = DOOR; } set |= 1 << t; } } }
    if set & set.wrapping_sub(1) == 0 { return (31 - set.leading_zeros()) as u8; } if set >> FENCE & 1 == 1 { return FENCE; } if set >> NO_RAIL & 1 == 1 { return NO_RAIL; }
    let (mut hi, mut m) = (BLOCKED, self.cost(BLOCKED)); for t in 0..KINDS as u8 { if set >> t & 1 == 0 { continue; } let v = self.cost(t); if v < 0.0 { return t; } if v >= m { m = v; hi = t; } }
    let cur = self.at(x, y, z); if self.w > 1 { return if self.cost(cur) < m && self.cost(NEAR_DANGER_BIG) < m { NEAR_DANGER_BIG } else { hi }; }
    if cur == OPEN && hi != OPEN && m == 0.0 { OPEN } else { hi } }
  fn level(&mut self, x: i32, y: i32, z: i32) -> f64 { let Some(c) = self.cell(x, y, z) else { return 0.0 }; if c.level.is_nan() { c.level = self.stand(x, y, z); } c.level }
  fn stand(&mut self, x: i32, y: i32, z: i32) -> f64 {
    if (self.float || self.amphi) && y >= self.min && self.fluid(x, y, z) != 0 { return y as f64 + 0.5; } if y - 1 < self.min { return y as f64; }
    let mut top = 0f64; for b in boxes_of(self.id(x, y - 1, z)) { top = top.max(b[4] + 0.5); } (y - 1) as f64 + top }
  /// коробка задевает блоки; форма бывает шире клетки — смотрим и соседние
  fn hits(&mut self, a: &[f64; 6]) -> bool { const E: f64 = 1e-7; let f = |v: f64| v.floor() as i32;
    for x in f(a[0]) - 1..=f(a[3]) + 1 { for y in f(a[1]) - 1..=f(a[4]) + 1 { for z in f(a[2]) - 1..=f(a[5]) + 1 { let (u, v, w) = (x as f64, y as f64, z as f64);
      let t = |b: [f64; 6]| b[0] < a[3] - E && b[3] > a[0] + E && b[1] < a[4] - E && b[4] > a[1] + E && b[2] < a[5] - E && b[5] > a[2] + E;
      if y < self.min { if t([u, v, w, u + 1.0, v + 1.0, w + 1.0]) { return true; } continue; }
      for b in boxes_of(self.id(x, y, z)) { if t([u + 0.5 + b[0], v + 0.5 + b[1], w + 0.5 + b[2], u + 0.5 + b[3], v + 0.5 + b[4], w + 0.5 + b[5]]) { return true; } } } } } false }
  fn node(&mut self, x: i32, y: i32, z: i32) -> usize { let Some(c) = self.cell(x, y, z) else { return 0 }; let k = c.node as usize; if k == 0 || k > self.n || (nd(k).x, nd(k).y, nd(k).z) != (x, y, z) { /* номер мог остаться от прошлого поиска того же хода */ if self.n + 1 >= NODES { self.bail = true; return 0; } self.n += 1; c.node = self.n as u16; *nd(self.n) = Node { x, y, z, i: -1, from: 0, g: 0.0, h: 0.0, f: 0.0, walked: 0.0, malus: 0.0, kind: BLOCKED, closed: false }; } c.node as usize }
  fn upd(&mut self, x: i32, y: i32, z: i32, t: u8) -> usize { let c = self.cost(t); let i = self.node(x, y, z); let n = nd(i); n.kind = t; n.malus = n.malus.max(c); i }
  fn blocked(&mut self, x: i32, y: i32, z: i32) -> usize { let i = self.node(x, y, z); let n = nd(i); n.kind = BLOCKED; n.malus = -1.0; i }
  /// canReachWithoutCollision
  fn reachable(&mut self, to: usize) -> bool { let n = nd(to); let d = [n.x as f64 - self.ex + self.hw, n.y as f64 - self.ey + self.ht / 2.0, n.z as f64 - self.ez + self.hw]; let k = (hypot(d) / ((self.hw * 4.0 + self.ht) / 3.0)).ceil() as i32;
    let mut a = [self.ex - self.hw, self.ey, self.ez - self.hw, self.ex + self.hw, self.ey + self.ht, self.ez + self.hw]; let s = f32r(1.0 / k as f64); for _ in 0..k { for j in 0..6 { a[j] += d[j % 3] * s; } if self.hits(&a) { return false; } } true }
  /// findAcceptedNode; 0 — нельзя
  fn accept(&mut self, x: i32, y: i32, z: i32, jump: i32, h: f64, dir: (i32, i32), cur: u8) -> usize {
    if self.bail || self.level(x, y, z) - h > self.up { return 0; } let t = self.mob(x, y, z); let mut best = if self.cost(t) >= 0.0 { self.upd(x, y, z, t) } else { 0 };
    if partial(cur) && best != 0 && nd(best).malus >= 0.0 && !self.reachable(best) { best = 0; }
    if t == WALKABLE || self.amphi && t == WATER { return best; }
    if (best == 0 || nd(best).malus < 0.0) && jump > 0 && (t != FENCE || self.fences) && t != NO_RAIL && t != TRAPDOOR && t != SNOW {
      let up = self.accept(x, y + 1, z, jump - 1, h, dir, cur); if up == 0 || self.width >= 1.0 || nd(up).kind != OPEN && nd(up).kind != WALKABLE { return up; }
      let (cx, cz, w) = ((x - dir.0) as f64 + 0.5, (z - dir.1) as f64 + 0.5, self.width / 2.0); let u = *nd(up);
      let a = [cx - w, self.level(cx.floor() as i32, y + 1, cz.floor() as i32) + 0.001, cz - w, cx + w, self.ht + self.level(u.x, u.y, u.z) - 0.002, cz + w]; return if self.hits(&a) { 0 } else { up }; }
    if t == WATER && !self.float && !self.amphi { let mut q = y - 1; while q > self.min && !self.bail { let l = self.mob(x, q, z); if l != WATER { return best; } best = self.upd(x, q, z, l); q -= 1; } return best; }
    if t == OPEN { let mut q = y - 1; while q >= self.min && !self.bail { if y - q > self.drop { return self.blocked(x, q, z); } let l = self.mob(x, q, z); if l != OPEN { return if self.cost(l) >= 0.0 { self.upd(x, q, z, l) } else { self.blocked(x, q, z) }; } q -= 1; } return self.blocked(x, y, z); }
    if partial(t) && best == 0 { best = self.node(x, y, z); let n = nd(best); n.closed = true; n.kind = t; n.malus = SHAPED[t as usize]; } best }
  fn mk(&mut self, x: i32, y: i32, z: i32) -> usize { let i = self.node(x, y, z); let t = self.mob(x, y, z); let n = nd(i); n.kind = t; n.malus = self.cost(t); i }
  fn can(&mut self, x: i32, y: i32, z: i32) -> bool { let t = self.mob(x, y, z); t != OPEN && self.cost(t) >= 0.0 }
  fn start(&mut self) -> usize { let f = |v: f64| v.floor() as i32; let (bx, by, bz, ex, ey, ez, hw) = (self.ox, self.oy, self.oz, self.ex, self.ey, self.ez, self.hw);
    if self.amphi && self.in_fluid { return self.mk(f(ex - hw), f(ey + if self.frogs { 0.0 } else { 0.5 }), f(ez - hw)); }
    let mut sy = by;
    if self.wades && self.fluid(bx, by, bz) == 2 { while self.fluid(bx, sy, bz) == 2 && !self.bail { sy += 1; } sy -= 1; }
    else if self.float && self.in_fluid { while self.fluid(bx, sy, bz) != 0 && !self.bail { sy += 1; } if sy > by || self.fluid(bx, by, bz) == 0 { sy -= 1; } }
    else if self.ground { sy = f(ey + 0.5); }
    else { let mut q = f(ey + 1.0); while q > self.min && !self.bail { sy = q; q -= 1; let t = self.raw(bx, q, bz); if self.id(bx, q, bz) != 0 && (t == BLOCKED || t == LEAVES || partial(t)) { break; } } }
    if !self.can(bx, sy, bz) { for (dx, dz) in [(-hw, -hw), (-hw, hw), (hw, -hw), (hw, hw)] { let (x, z) = (f(ex + dx), f(ez + dz)); if self.can(x, sy, z) { return self.mk(x, sy, z); } } }
    self.mk(bx, sy, bz) }
  fn near(&mut self, i: usize, out: &mut [usize; NEXT]) -> usize { let c = *nd(i); let mut k = 0; let above = self.mob(c.x, c.y + 1, c.z); let here = self.mob(c.x, c.y, c.z); let jump = (self.cost(above) >= 0.0 && here != HONEY) as i32; let h = self.level(c.x, c.y, c.z); let mut side = [0usize; 4];
    for j in 0..4 { let d = H[j]; let n = self.accept(c.x + d.0, c.y, c.z + d.1, jump, h, d, here); if n != 0 && !nd(n).closed && (nd(n).malus >= 0.0 || c.malus < 0.0) { out[k] = n; k += 1; } side[j] = n; }
    for j in 0..4 { let q = (j + 1) % 4; if side[j] == 0 || side[q] == 0 { continue; } let (ew, ns) = (*nd(side[j]), *nd(side[q]));
      if ns.y > c.y || ew.y > c.y || ew.kind == DOOR || ns.kind == DOOR || self.width > 1.0 && (ew.malus > 0.0 || ns.malus > 0.0) { continue; }
      let posts = ns.kind == FENCE && ew.kind == FENCE && self.width < 0.5; if !((ns.y < c.y || ns.malus >= 0.0 || posts) && (ew.y < c.y || ew.malus >= 0.0 || posts)) { continue; }
      let n = self.accept(c.x + H[j].0 + H[q].0, c.y, c.z + H[j].1 + H[q].1, jump, h, H[j], here); if n != 0 && !nd(n).closed && nd(n).kind != DOOR && nd(n).malus >= 0.0 { out[k] = n; k += 1; } }
    if self.amphi { let up = self.accept(c.x, c.y + 1, c.z, (jump - 1).max(0), h, (0, 0), here); let down = self.accept(c.x, c.y - 1, c.z, jump, h, (0, 0), here);
      for n in [up, if here == TRAPDOOR { 0 } else { down }] { if n != 0 && !nd(n).closed && (nd(n).malus >= 0.0 || c.malus < 0.0) && nd(n).kind == WATER { out[k] = n; k += 1; } } }
    k }
}
/// участок 8×8×8 с этой клеткой, уже свежий
#[inline(always)] fn part(s: usize, x: i32, y: i32, z: i32, epoch: u32) -> &'static mut Sec { let q = unsafe { &mut (*(&raw mut SECS))[s] }; let at = (x >> 3, y >> 3, z >> 3); if q.seen != epoch || q.at != at { fill(q, at.0, at.1, at.2); q.seen = epoch; q.at = at; } q }
/// упрётся ли взгляд из a в b в блок — как blind в base.ts: клетки вдоль луча, форма выходит из своей не дальше 1/4, вверх — 1/2
#[no_mangle] pub extern "C" fn sight(ax: f64, ay: f64, az: f64, bx: f64, by: f64, bz: f64, min: i32) -> i32 {
  let a = [ax, ay, az]; let d = [bx - ax, by - ay, bz - az]; let p = [ax + d[0] * 0.001, ay + d[1] * 0.001, az + d[2] * 0.001]; const E: f64 = 0.26; let f = |v: f64| v.floor() as i32;
  let lo = |i: usize, s: f64, t: f64| (a[i] + d[i] * s).min(a[i] + d[i] * t); let hi = |i: usize, s: f64, t: f64| (a[i] + d[i] * s).max(a[i] + d[i] * t);
  let cut = |i: usize, c: i32, s: f64, t: f64| { if d[i].abs() < 1e-9 { return (s, t); } let c = c as f64; let (u, v) = ((c - E - a[i]) / d[i], (c + 1.0 + E - a[i]) / d[i]); (s.max(u.min(v)), t.min(u.max(v))) };
  let wall = |c: [f64; 6]| crosses(&c, &a, &d) || (0..3).all(|i| c[i] <= p[i] && p[i] < c[i + 3]);
  for x in f(lo(0, 0.0, 1.0) - E)..=f(hi(0, 0.0, 1.0) + E) { let (s, t) = cut(0, x, 0.0, 1.0); if s > t { continue; }
    for z in f(lo(2, s, t) - E)..=f(hi(2, s, t) + E) { let (q, r) = cut(2, z, s, t); if q > r { continue; } let t0 = toc(x >> 6, z >> 6);
      for y in f(lo(1, q, r) - 0.51)..=f(hi(1, q, r) + E) { let (u, v, w) = (x as f64, y as f64, z as f64); if y < min { if wall([u, v, w, u + 1.0, v + 1.0, w + 1.0]) { return 1; } continue; }
        let id = block(t0, x, y, z); if id == 0 { continue; }
        for o in boxes_of(id) { if wall([u + 0.5 + o[0], v + 0.5 + o[1], w + 0.5 + o[2], u + 0.5 + o[3], v + 0.5 + o[4], w + 0.5 + o[5]]) { return 1; } } } } } 0 }
/// AABB.clip: отрезок a…b входит в коробку
fn crosses(c: &[f64; 6], f: &[f64; 3], d: &[f64; 3]) -> bool { for i in 0..3 { let point = if d[i] > 1e-7 { c[i] } else if d[i] < -1e-7 { c[i + 3] } else { continue }; let s = (point - f[i]) / d[i]; if !(0.0 < s && s < 1.0) { continue; }
  let (j, k) = ((i + 1) % 3, (i + 2) % 3); let (q, r) = (f[j] + s * d[j], f[k] + s * d[k]); if c[j] - 1e-7 < q && q < c[j + 3] + 1e-7 && c[k] - 1e-7 < r && r < c[k + 3] + 1e-7 { return true; } } false }
#[inline(always)] fn nd(i: usize) -> &'static mut Node { unsafe { &mut (*(&raw mut NODE))[i & (NODES - 1)] } }
#[inline(always)] fn kind(id: u16) -> u16 { unsafe { let k = (*(&raw const KIND))[id as usize]; if k == 0 { learn(id as u32); (&raw const KIND as *const u16).add(id as usize).read_volatile() } else { k } } }
fn boxes_of(id: u16) -> &'static [[f64; 6]] { if id == 0 { return &[]; } kind(id); unsafe { let b = (&raw const BOX_OF as *const u32).add(id as usize).read_volatile() as usize; &(&*(&raw const BOX))[b >> 8..(b >> 8) + (b & 255)] } }
/// мир ядра в той же памяти (world/store.ts): DIR — кусок по координатам, у куска — оглавление слоёв, слой — номера блоков
const DIR: usize = 16 << 20;
#[inline(always)] fn peek(at: u32, i: i32) -> u32 { unsafe { ((at + (i as u32) * 4) as *const u32).read_volatile() } }
/// оглавление куска; 0 — нет такого
#[inline(always)] fn toc(cx: i32, cz: i32) -> u32 { let d = DIR as u32 + (((cx & 63) << 6 | cz & 63) as u32) * 16; if peek(d, 0) as i32 == cx && peek(d, 1) as i32 == cz { peek(d, 2) } else { 0 } }
#[inline(always)] fn layer(t: u32, y: i32) -> u32 { if t == 0 || y < -64 || y > 1983 { 0 } else { peek(t, y + 64) } }
#[inline(always)] fn block(t: u32, x: i32, y: i32, z: i32) -> u16 { let l = layer(t, y); if l == 0 { 0 } else { unsafe { ((l + (((z & 63) << 6 | x & 63) as u32) * 2) as *const u16).read_volatile() } } }
fn copy(q: &mut Sec, x: i32, y: i32, z: i32) { let t = toc(x >> 3, z >> 3); for h in 0..8 { let l = layer(t, (y << 3) + h); let o = (h * 64) as usize; if l == 0 { q.ids[o..o + 64].fill(0); continue; }
  for r in 0..8 { let from = l + ((((z & 7) << 3 | r) << 6 | (x & 7) << 3) as u32) * 2; for i in 0..8 { q.ids[o + (r * 8 + i) as usize] = unsafe { ((from + (i as u32) * 2) as *const u16).read_volatile() }; } } } }
#[inline(never)] fn fill(q: &mut Sec, x: i32, y: i32, z: i32) { let r = unsafe { peek((DIR + 65536) as u32, (y & 15) << 10 | (z & 31) << 5 | x & 31) }; let b = unsafe { BULK };
  if q.have && q.at == (x, y, z) && q.rev == r && q.bulk == b { return; } copy(q, x, y, z); q.typed = false; q.have = true; q.rev = r; q.bulk = b; }
#[inline(never)] fn types(q: &mut Sec) { q.typed = true; q.bad = false; q.own = [NONE; 512];
  for i in 0..512 { let id = unsafe { (&raw const q.ids as *const u16).add(i).read_volatile() }; let t = if id == 0 { OPEN } else { kind(id) as u8 }; q.raw[i] = t; q.bad |= t == DAMAGE || t == FIRE || t == LAVA || t == WATER || t == CAUTIOUS; } }
/// Math.hypot, как его считает V8: с делением на наибольшее и поправкой
fn hypot(d: [f64; 3]) -> f64 { let m = d[0].abs().max(d[1].abs()).max(d[2].abs()); if m == 0.0 { return 0.0; } let (mut s, mut c) = (0.0, 0.0); for v in d { let n = v.abs() / m; let a = n * n - c; let p = s + a; c = (p - s) - a; s = p; } s.sqrt() * m }
fn gap(x: f64, y: f64, z: f64) -> f64 { let (x, y, z) = (x as f32, y as f32, z as f32); (x * x + y * y + z * z).sqrt() as f64 }
fn est(goals: &mut [Goal], i: usize) -> f64 { let n = nd(i); let mut r = f64::INFINITY; for t in goals { let h = gap(t.x - n.x as f64, t.y - n.y as f64, t.z - n.z as f64); if h < t.h { t.h = h; t.best = i; } r = r.min(h); } r }
fn far(i: usize, t: &Goal) -> f64 { let n = nd(i); (t.x - n.x as f64).abs() + (t.y - n.y as f64).abs() + (t.z - n.z as f64).abs() }
// BinaryHeap игры: порядок равных — от неё
fn rise(h: &mut [u16], mut i: usize) { let n = h[i]; let f = nd(n as usize).f; while i > 0 { let p = (i - 1) >> 1; if !(f < nd(h[p] as usize).f) { break; } h[i] = h[p]; nd(h[i] as usize).i = i as i32; i = p; } h[i] = n; nd(n as usize).i = i as i32; }
fn sink(h: &mut [u16], mut i: usize) { let n = h[i]; let f = nd(n as usize).f; loop { let l = 1 + (i << 1); if l >= h.len() { break; } let lf = nd(h[l] as usize).f; let rf = if l + 1 < h.len() { nd(h[l + 1] as usize).f } else { f64::INFINITY }; let c = if lf < rf { l } else { l + 1 }; if !(lf.min(rf) < f) { break; } h[i] = h[c]; nd(h[i] as usize).i = i as i32; i = c; } h[i] = n; nd(n as usize).i = i as i32; }
/// сколько клеток в пути (в OUT: дошёл ли, номер цели, потом клетки с конца); −1 — считать прежним кодом
#[no_mangle] pub extern "C" fn find() -> i32 {
  let inp = unsafe { &*(&raw const INP) }; let heap = unsafe { &mut *(&raw mut HEAP) }; let out = unsafe { &mut *(&raw mut OUT) }; let mut s = S::new(inp); let (range, max, reach, flat, ng) = (inp[7], inp[8], inp[9], inp[12] as u32 >> 8 & 1 == 1, inp[11] as usize);
  let mut goals: [Goal; GOALS] = core::array::from_fn(|i| Goal { x: inp[64 + i * 3], y: inp[65 + i * 3], z: inp[66 + i * 3], best: 0, h: f64::INFINITY }); let goals = &mut goals[..ng];
  s.on_rail = { let (x, y, z) = (s.ox, s.oy, s.oz); s.at(x, y, z) == RAIL || s.at(x, y - 1, z) == RAIL };
  let from = if s.swim { let n = s.node((s.ex - s.hw).floor() as i32, (s.ey + 0.5).floor() as i32, (s.ez - s.hw).floor() as i32); n } else if s.fly { s.start_fly() } else { s.start() }; if s.bail { return -1; } let f0 = *nd(from); let h = est(goals, from); { let n = nd(from); n.h = h; n.f = h; n.i = 0; } heap[0] = from as u16; let mut len = 1; let mut ok = false; let mut count = 1.0; let mut next = [0usize; NEXT];
  while len > 0 && count < range { if s.bail { return -1; } let cur = heap[0] as usize; len -= 1; if len > 0 { heap[0] = heap[len]; sink(&mut heap[..len], 0); } { let c = nd(cur); c.i = -1; c.closed = true; }
    ok = goals.iter().any(|t| far(cur, t) <= reach); if ok { for t in goals.iter_mut() { if !(far(cur, t) <= reach) { t.best = 0; } } break; } count += 1.0;
    let c = *nd(cur); if gap((f0.x - c.x) as f64, (f0.y - c.y) as f64, (f0.z - c.z) as f64) >= max { continue; }
    let k = if s.swim { s.near_swim(cur, &mut next) } else if s.fly { s.near_fly(cur, &mut next) } else { s.near(cur, &mut next) }; if s.bail { return -1; }
    for &i in &next[..k] { let c = *nd(cur); let n = nd(i); let d = gap((n.x - c.x) as f64, if flat { 0.0 } else { (n.y - c.y) as f64 }, (n.z - c.z) as f64); let g = f32r(f32r(c.g + d) + n.malus); n.walked = f32r(c.walked + d);
      if n.walked < max && (n.i < 0 || g < n.g) { n.from = cur as i32; n.g = g; n.h = f32r(est(goals, i) * 1.5); let f = f32r(n.g + n.h);
        if n.i >= 0 { let old = n.f; n.f = f; let at = n.i as usize; if f < old { rise(&mut heap[..len], at); } else { sink(&mut heap[..len], at); } } else { n.f = f; heap[len] = i as u16; len += 1; rise(&mut heap[..len], len - 1); } } } }
  if s.bail { return -1; }
  let mut pick = (usize::MAX, 0.0, 0usize); for (q, t) in goals.iter().enumerate() { if t.best == 0 { continue; } let d = if ok { 0.0 } else { far(t.best, t) }; let mut l = 0; let mut i = t.best; while i != 0 { l += 1; i = nd(i).from as usize; } if pick.0 == usize::MAX || d < pick.1 || d == pick.1 && l < pick.2 { pick = (q, d, l); } }
  if pick.0 == usize::MAX || pick.2 > PATH { return -1; } out[0] = ok as i32 as f64; out[1] = pick.0 as f64; out[2] = count; let mut i = goals[pick.0].best; let mut p = 8;
  while i != 0 { let n = nd(i); out[p..p + 8].copy_from_slice(&[n.x as f64, n.y as f64, n.z as f64, n.kind as f64, n.malus, n.g, n.walked, n.f]); p += 8; i = n.from as usize; } pick.2 as i32 }
// ─── ШАГ (move в base.ts): столкновения, подъём на ступеньку, опора — одним вызовом, до бита как там. Правишь там — правь и здесь: разницу покажет tests/stride.test.ts ───
const PILE: usize = 2048; static mut PILES: [[f64; 6]; PILE] = [[0.0; 6]; PILE]; static mut WENT: [f64; 6] = [0.0; 6]; const SNOWY: u16 = 8192;
/** сдвиг и клетка опоры */ #[no_mangle] pub extern "C" fn went() -> *const f64 { &raw const WENT as *const f64 }
/// коробки клеток, что могут задеть коробку z, по порядку x, y, z; f(клетка, коробки от её середины). Клетка вплотную за краем — только если её форма торчит наружу (забор, рука поршня: OUTER).
/// false — рыхлый снег или слишком высоко: считает прежний код
const OUTER: u16 = 16384; const TALL: usize = 24;
#[inline(always)] fn cells(z: &[f64; 6], min: i32, mut f: impl FnMut([f64; 3], &[[f64; 6]])) -> bool { let g = |v: f64| v.floor() as i32; const E: f64 = 1e-6; let full = [[-0.5, -0.5, -0.5, 0.5, 0.5, 0.5]];
  let (x0, x1, y0, y1, z0, z1) = (g(z[0] - E), g(z[3] + E), g(z[1] - E), g(z[4] + E), g(z[2] - E), g(z[5] + E)); let low = y0 - 1; let n = (y1 - y0 + 3) as usize; if n > TALL { return false; }
  let mut lay = [[0u32; TALL]; 2]; let mut cx = i32::MIN; let (ca, cb) = ((z0 - 1) >> 6, (z1 + 1) >> 6);
  for x in x0 - 1..=x1 + 1 { if x >> 6 != cx { cx = x >> 6; let (ta, tb) = (toc(cx, ca), if cb != ca { toc(cx, cb) } else { 0 }); for i in 0..n { lay[0][i] = layer(ta, low + i as i32); lay[1][i] = if cb != ca { layer(tb, low + i as i32) } else { 0 }; } } let xe = x < x0 || x > x1;
    for i in 0..n { let y = low + i as i32; let edge = xe || y < y0 || y > y1; if y < min { if !edge { for w in z0..=z1 { f([x as f64, y as f64, w as f64], &full); } } continue; }
      let l = [lay[0][i], lay[1][i]]; if l[0] | l[1] == 0 { continue; }
      for w in z0 - 1..=z1 + 1 { let l = l[(w >> 6 != ca) as usize]; if l == 0 { continue; } let id = unsafe { *((l + (((w & 63) << 6 | x & 63) as u32) * 2) as *const u16) }; if id == 0 { continue; }
        let k = kind(id); if k & (OUTER | SNOWY) != OUTER { if edge || w < z0 || w > z1 { continue; } if k & SNOWY != 0 { return false; } } let l = boxes_of(id); if !l.is_empty() { f([x as f64, y as f64, w as f64], l); } } } } true }
#[inline(always)] fn put(c: &[f64; 3], o: &[f64; 6]) -> [f64; 6] { [c[0] + 0.5 + o[0], c[1] + 0.5 + o[1], c[2] + 0.5 + o[2], c[0] + 0.5 + o[3], c[1] + 0.5 + o[4], c[2] + 0.5 + o[5]] }
/// Shapes.collide по одной оси
fn clip(l: &[[f64; 6]], a: &[f64; 6], ax: usize, mut d: f64) -> f64 { if d.abs() < 1e-7 { return 0.0; } let (p, q) = ((ax + 1) % 3, (ax + 2) % 3);
  for b in l { if b[p + 3] <= a[p] + 1e-7 || b[p] >= a[p + 3] - 1e-7 || b[q + 3] <= a[q] + 1e-7 || b[q] >= a[q + 3] - 1e-7 { continue; }
    if d > 0.0 && b[ax] >= a[ax + 3] - 1e-7 { d = d.min(b[ax] - a[ax + 3]); } else if d < 0.0 && b[ax + 3] <= a[ax] + 1e-7 { d = d.max(b[ax + 3] - a[ax]); } } d }
/// вертикаль, потом бока: сперва тот, где сдвиг больше
#[inline(always)] fn slide(l: &[[f64; 6]], a: &mut [f64; 6], m: &[f64; 3], order: &[f64; 3]) -> [f64; 3] { let mut r = [0.0; 3]; let mut go = |i: usize| { r[i] = clip(l, a, i, m[i]); a[i] += r[i]; a[i + 3] += r[i]; };
  go(1); if order[0].abs() < order[2].abs() { go(2); go(0); } else { go(0); go(2); } r }
/// findSupportingBlock: блок под коробкой, ближайший центром к e
fn under(q: &[f64; 6], e: &[f64; 3], min: i32) -> Option<[f64; 3]> { let t = [q[0], q[1] - 1e-6, q[2], q[3], q[1], q[5]]; let mut best: Option<[f64; 3]> = None; let mut far = f64::INFINITY;
  cells(&t, min, |c, l| for o in l { let b = put(&c, o); if !(b[0] < t[3] && b[3] > t[0] && b[1] < t[4] && b[4] > t[1] && b[2] < t[5] && b[5] > t[2]) { continue; }
    let (dx, dy, dz) = (c[0] + 0.5 - e[0], c[1] + 0.5 - e[1], c[2] + 0.5 - e[2]); let d = dx * dx + dy * dy + dz * dz;
    if d < far || d == far && best.is_some_and(|k| c[1] < k[1] || c[1] == k[1] && (c[0] < k[0] || c[0] == k[0] && c[2] < k[2])) { far = d; best = Some(c); } }); best }
/// flags: 1 — может подняться (step > 0 и не толчок), 2 — стоял на земле, 4 — уже сходил с края. Ответ: 1 — есть опора; −1 — считать прежним кодом. Сдвиг и опора — в WENT
#[no_mangle] pub extern "C" fn stride(x: f64, y: f64, z: f64, hw: f64, ht: f64, mx: f64, my: f64, mz: f64, step: f64, flags: u32, min: i32) -> i32 {
  let pile = unsafe { &mut *(&raw mut PILES) }; let out = unsafe { &mut *(&raw mut WENT) }; let m = [mx, my, mz]; let a = [x - hw, y, z - hw, x + hw, y + ht, z + hw]; let mut n = 0; let mut hit = false;
  let s = [a[0] + mx.min(0.0), a[1] + my.min(0.0), a[2] + mz.min(0.0), a[3] + mx.max(0.0), a[4] + my.max(0.0), a[5] + mz.max(0.0)]; const E: f64 = 1e-6;
  if !cells(&s, min, |c, l| for o in l { let b = put(&c, o); // дальше растянутой коробки — ни на что не влияет
    if b[0] < s[3] + E && b[3] > s[0] - E && b[1] < s[4] + E && b[4] > s[1] - E && b[2] < s[5] + E && b[5] > s[2] - E { hit |= b[0] < s[3] && b[3] > s[0] && b[1] < s[4] && b[4] > s[1] && b[2] < s[5] && b[5] > s[2]; if n < PILE { pile[n] = b; } n += 1; } }) || n > PILE { return -1; }
  let mut r = m; if hit { let mut c = a; r = slide(&pile[..n], &mut c, &m, &m); }
  if flags & 1 != 0 && (r[1] != my && my < 0.0 || flags & 2 != 0) && (r[0] != mx || r[2] != mz) { match climb(&a, &m, &r, step, min) { Some(u) => if let Some(u) = u { r = u; }, None => return -1 } }
  let len = r[0] * r[0] + r[1] * r[1] + r[2] * r[2]; let dl = mx * mx + my * my + mz * mz; let mut e = [x, y, z]; if len > 1e-7 || dl - len < 1e-7 { for i in 0..3 { e[i] += r[i]; } }
  out[..3].copy_from_slice(&r); if !(my != r[1] && my < 0.0) { return 0; }
  let q = [e[0] - hw, e[1], e[2] - hw, e[0] + hw, e[1] + ht, e[2] + hw]; let mut k = under(&q, &e, min); if k.is_none() && flags & 4 == 0 { k = under(&[q[0] - r[0], q[1], q[2] - r[2], q[3] - r[0], q[4], q[5] - r[2]], &e, min); }
  match k { Some(k) => { out[3..].copy_from_slice(&k); 1 } None => 0 } }
/// Entity.collide, ступенька — stepUp в base.ts. None — считать прежним кодом
fn climb(a: &[f64; 6], m: &[f64; 3], r: &[f64; 3], step: f64, min: i32) -> Option<Option<[f64; 3]>> {
  let pile = unsafe { &mut *(&raw mut PILES) }; let land = r[1] != m[1] && m[1] < 0.0; let mut g = *a; if land { g[1] += r[1]; g[4] += r[1]; } let st = f32r(step); let mut n = 0; let mut hs = [0.0f64; 64]; let mut k = 0;
  let z = [g[0] + m[0].min(0.0), g[1] - if land { 0.0 } else { f32r(1e-5) }, g[2] + m[2].min(0.0), g[3] + m[0].max(0.0), g[4] + st, g[5] + m[2].max(0.0)]; let own = f32r(r[1]);
  if !cells(&z, min, |c, l| { let near = |b: &[f64; 6]| b[0] < z[3] - 1e-7 && b[3] > z[0] + 1e-7 && b[1] < z[4] - 1e-7 && b[4] > z[1] + 1e-7 && b[2] < z[5] - 1e-7 && b[5] > z[2] + 1e-7; if !l.iter().any(|o| near(&put(&c, o))) { return; }
    for o in l { let b = put(&c, o); if n < PILE { pile[n] = b; } n += 1; for v in [b[1], b[4]] { let h = f32r(v - g[1]); if h >= 0.0 && h != own && h <= st && !hs[..k.min(64)].contains(&h) { if k < 64 { hs[k] = h; } k += 1; } } } }) || n > PILE || k > 64 { return None; }
  let hs = &mut hs[..k]; for i in 1..hs.len() { let mut j = i; while j > 0 && hs[j - 1] > hs[j] { hs.swap(j - 1, j); j -= 1; } }
  for &h in hs.iter() { let mut c = g; let o = slide(&pile[..n], &mut c, &[m[0], h, m[2]], m); if o[0] * o[0] + o[2] * o[2] > r[0] * r[0] + r[2] * r[2] { return Some(Some([o[0], o[1] - (a[1] - g[1]), o[2]])); } } Some(None) }

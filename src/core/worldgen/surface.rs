// Поверхность на Rust: правила материала (surface.ts) — программой из коротких команд, весь чанк за один вызов. Действия и округления — те же, клетка в клетку.
// Программу собирает surface.ts (compile): одна на набор биомов чанка. Рудную жилу и холод спрашиваем у JS: редко. Бедленд со столбами и айсберги считает прежний код
use super::{cell, dot, eight, A, CELLS, IDS, MARKS};

#[link(wasm_import_module = "env")]
extern "C" { fn vein(k: i32, x: i32, y: i32, z: i32) -> i32; fn cold(biome: i32, x: i32, y: i32, z: i32) -> i32; }

/** команда: проверка (не прошла — на jump; neg — наоборот) или ответ */
#[repr(C)] #[derive(Clone, Copy)] struct Op { op: i32, neg: i32, jump: i32, a: i32, b: i32, c: i32, u: f64, v: f64 }
const RET: i32 = 0; const BIOME: i32 = 1; const FLOOR: i32 = 2; const HOLE: i32 = 3; const STEEP: i32 = 4; const COLD: i32 = 5; const DEPTH: i32 = 6; const WATER: i32 = 7; const ABOVE: i32 = 8; const NOISE: i32 = 9; const NOISE3: i32 = 10; const FADE: i32 = 11; const VEIN: i32 = 12; const BANDS: i32 = 13;
/** шум: слои в памяти модуля и последнее число — на столбик или на клетку */
#[repr(C)] #[derive(Clone, Copy)] struct Slot { first: i32, n: i32, at: i32, v: f32 }

const ZERO: Op = Op { op: 0, neg: 0, jump: 0, a: 0, b: 0, c: 0, u: 0., v: 0. };
static mut CODE: [Op; 2048] = [ZERO; 2048];
static mut MASKS: [u8; 128 * 128] = [0; 128 * 128]; // какие биомы подходят проверке
static mut SEEDS: [u64; 32] = [0; 32]; // зёрна случайного: 0 — глубина, дальше — полосы (FADE); по два числа
static mut SLOTS: [Slot; 64] = [Slot { first: 0, n: 0, at: 0, v: 0. }; 64];
static mut BANDED: [i32; 192] = [0; 192];
static mut FLOORS: [i32; 256] = [0; 256];
static mut VEINS: [i32; 24] = [0; 24]; // коробки жил: x, y, z — от и до
/** узлов биомов: 6 × 6 столбиков, по высоте — 128 */ const NODES: usize = 36 * 128;
static mut ZONES: [u8; NODES] = [0; NODES];
static mut KNOWN: [u8; NODES] = [0; NODES];
static mut NEAR: [[f64; 3]; NODES] = [[0.; 3]; NODES];
static mut MASK: [u8; CELLS] = [0; CELLS]; // вырезанное туннелями
static mut TOPS: [i32; 256] = [0; 256];
#[no_mangle] pub extern "C" fn table(i: i32) -> *const u8 { unsafe { match i { 0 => CODE.as_ptr() as _, 1 => MASKS.as_ptr() as _, 2 => SEEDS.as_ptr() as _, 3 => SLOTS.as_ptr() as _, 4 => BANDED.as_ptr() as _, 5 => FLOORS.as_ptr() as _, 6 => VEINS.as_ptr() as _, 8 => MASK.as_ptr() as _, _ => ZONES.as_ptr() as _ } } }

struct Here { ox: i32, min: i32, oz: i32, height: i32, water: i32, lava: i32, rows: i32, zoom: u64, x: i32, y: i32, z: i32, above: i32, wet: f64, depth: i32, gx: i32, gz: i32, bed: i32, solo: bool, column: i32, cell: i32, who: i32 }
static mut S: Here = Here { ox: 0, min: 0, oz: 0, height: 0, water: 0, lava: 0, rows: 0, zoom: 0, x: 0, y: 0, z: 0, above: 0, wet: 0., depth: 0, gx: 0, gz: 0, bed: 0, solo: false, column: 0, cell: 0, who: -1 };
const DRY: f64 = f64::NEG_INFINITY;

// ─── СЛУЧАЙНОЕ КЛЕТКИ (random.ts, Spot) ───
/** первое число Xoroshiro128++ клетки */
#[inline(always)] unsafe fn first(k: usize, x: i32, y: i32, z: i32) -> u64 {
    let s = x.wrapping_mul(3129871) as i64 ^ (z as i64).wrapping_mul(116129781) ^ y as i64; let l = s.wrapping_mul(s).wrapping_mul(42317861).wrapping_add(s.wrapping_mul(11)) >> 16;
    let (a, b) = (l as u64 ^ SEEDS[k * 2], SEEDS[k * 2 + 1]); a.wrapping_add(b).rotate_left(17).wrapping_add(a)
}
// ─── БИОМ КЛЕТКИ (zoom.ts, Chunk.biome) ───
#[inline(always)] fn next(r: u64, c: u64) -> u64 { r.wrapping_mul(r.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407)).wrapping_add(c) }
#[inline(always)] fn fiddle(r: u64) -> f64 { ((r >> 24 & 1023) as f64 / 1024. - 0.5) * 0.9 }
#[inline(always)] unsafe fn shift(i: usize, x: i32, y: i32, z: i32) -> [f64; 3] {
    if KNOWN[i] == 0 { KNOWN[i] = 1; let c = S.zoom; let (a, b, d) = (x as i64 as u64, y as i64 as u64, z as i64 as u64); let mut r = c; r = next(r, a); r = next(r, b); r = next(r, d); r = next(r, a); r = next(r, b); r = next(r, d); let p = fiddle(r); r = next(r, c); let q = fiddle(r); r = next(r, c); NEAR[i] = [p, q, fiddle(r)]; }
    NEAR[i]
}
unsafe fn biome() -> i32 {
    if S.who >= 0 { return S.who; } let n = S.rows; let (x, y, z) = (S.x - 2, S.y - 2, S.z - 2); let (px, py, pz) = (x >> 2, y >> 2, z >> 2); let (qx, qz, b) = (px - ((S.ox >> 2) - 1), pz - ((S.oz >> 2) - 1), py - (S.min >> 2)); let col = (qz * 6 + qx) * n;
    let id = |a: i32, h: i32, c: i32| *ZONES.get_unchecked((col + (c * 6 + a) * n + (b + h).max(0).min(n - 1)) as usize) as i32;
    let v = id(0, 0, 0); if id(0, 1, 0) == v && id(1, 0, 0) == v && id(1, 1, 0) == v && id(0, 0, 1) == v && id(0, 1, 1) == v && id(1, 0, 1) == v && id(1, 1, 1) == v { S.who = v; return v; } // все восемь узлов — один биом
    let (fx, fy, fz) = ((x & 3) as f64 / 4., (y & 3) as f64 / 4., (z & 3) as f64 / 4.); let mut best = f64::INFINITY; let mut r = 0;
    for a in 0..2 { for h in 0..2 { for c in 0..2 { let o = shift((((qz + c) * 6 + qx + a) * 128 + b + h + 1) as usize, px + a, py + h, pz + c); let (p, q, w) = (fz - c as f64 + o[2], fy - h as f64 + o[1], fx - a as f64 + o[0]); let d = p * p + q * q + w * w; if d < best { best = d; r = id(a, h, c); } } } }
    S.who = r; r
}

#[inline(always)] unsafe fn noise(k: i32) -> f32 { let s = SLOTS.get_unchecked_mut(k as usize); if s.at != S.column { s.at = S.column; s.v = dot(s.first, s.n, S.x as f64, 0., S.z as f64); } s.v }
/** шум по клеткам — по восемь подряд: спрашивают столбиком */ static mut LINES: [[f32; 8]; 64] = [[0.; 8]; 64]; static mut LINE_AT: [(i32, i32); 64] = [(-1, 0); 64];
#[inline(always)] unsafe fn solid(k: i32) -> f32 { let k = k as usize; let at = (S.column, S.y >> 3); if LINE_AT[k] != at { LINE_AT[k] = at; let s = &SLOTS[k]; eight(s.first, s.n, S.x as f64, S.y & !7, S.z as f64, &mut LINES[k]); } LINES[k][(S.y & 7) as usize] }
#[inline(always)] unsafe fn block(h: i32) -> i32 { *IDS.get_unchecked((h << 8 | (S.z & 15) << 4 | S.x & 15) as usize) as i32 }
#[inline(always)] unsafe fn stone(v: i32) -> bool { v >= 2 && v != S.water && v != S.lava }
/** сколько камня под клеткой, с ней самой; bed — низ этого камня, помнится на столбик */
unsafe fn below() -> i32 { if S.solo { return 1; } let h = S.y - S.min; if S.bed > h { let mut k = h - 1; while k >= 0 && stone(block(k)) { k -= 1; } S.bed = k + 1; } h - S.bed + 1 }

/** первое подошедшее правило; −1 — ни одного. 1 << 16 — жидкость */
unsafe fn run(mut pc: usize) -> i32 {
    loop { let o = CODE.get_unchecked(pc); pc += 1;
        let ok = match o.op {
            RET => return o.a,
            BIOME => *MASKS.get_unchecked((o.a * 128 + biome()) as usize) != 0,
            FLOOR => S.y >= *FLOORS.get_unchecked(((S.z & 15) << 4 | S.x & 15) as usize) + S.depth - 8,
            HOLE => S.depth <= 0,
            STEEP => S.gx <= -4 || S.gz >= 4,
            COLD => cold(biome(), S.x, S.y, S.z) != 0,
            DEPTH => { let more = if o.c >= 0 { ((noise(o.c) as f64 + 1.) / 2. * o.u) as i32 } else { 0 }; (if o.a & 1 != 0 { below() } else { S.above }) <= 1 + o.b + (if o.a & 2 != 0 { S.depth } else { 0 }) + more }
            WATER => S.wet == DRY || (S.y + if o.a != 0 { S.above } else { 0 }) as f64 >= S.wet + o.u + S.depth as f64 * o.v,
            ABOVE => (S.y + if o.a != 0 { S.above } else { 0 }) as f64 >= o.u + S.depth as f64 * o.v,
            NOISE => { let q = noise(o.a) as f64; q >= o.u && q <= o.v }
            NOISE3 => { let q = solid(o.a) as f64; q >= o.u && q <= o.v }
            FADE => S.y <= o.b || S.y < o.c && (((first(o.a as usize, S.x, S.y, S.z) >> 40) as f32 * 5.9604644775390625e-8) as f64) < 1. - (S.y - o.b) as f64 / (o.c - o.b) as f64,
            VEIN => { let q = &VEINS[o.a as usize * 6..o.a as usize * 6 + 6]; if S.y >= q[2] && S.y < q[3] && S.x >= q[0] && S.x < q[1] && S.z >= q[4] && S.z < q[5] { let r = vein(o.a, S.x, S.y, S.z); if r >= 0 { return r; } } continue; }
            BANDS => { let q = (noise(o.a) * 4.) as f64 + 0.5; let mut i = q as i32; if i as f64 > q { i -= 1; } return BANDED[((S.y + i + 192) % 192) as usize]; }
            _ => return -1,
        };
        if ok == (o.neg != 0) { pc = o.jump as usize; }
    }
}
unsafe fn go(x: i32, z: i32) { S.x = x; S.z = z; S.column += 1; S.cell += 1; S.bed = i32::MAX; S.depth = (noise(0) as f64 * 2.75 + 3. + (first(0, x, 0, z) >> 11) as f64 * 1.1102230246251565e-16 * 0.25) as i32; }
#[inline(always)] unsafe fn at(y: i32, above: i32, wet: f64) { S.y = y; S.above = above; S.wet = wet; S.cell += 1; S.who = -1; }
/** первый сверху пустой слой столбика */
unsafe fn top(x: i32, z: i32) -> i32 { let c = (z << 4 | x) as usize; if TOPS[c] < 0 { let mut h = S.height; while h > 0 && *IDS.get_unchecked((h - 1) as usize * 256 + c) < 2 { h -= 1; } TOPS[c] = h; } TOPS[c] }

/** ответ программы на этой высоте, если он один на весь слой: −1 — молчит, −2 — спрашивать каждую клетку */
unsafe fn sure(mut pc: usize, y: i32) -> i32 {
    loop { let o = &CODE[pc]; pc += 1;
        let ok = match o.op { RET => return o.a, FADE => if y <= o.b { true } else if y >= o.c { false } else { return -2 },
            VEIN => { let q = &VEINS[o.a as usize * 6..o.a as usize * 6 + 6]; if y >= q[2] && y < q[3] { return -2; } continue; }
            BIOME => { let (n, b) = (S.rows, (y - 2 >> 2) - (S.min >> 2)); let (mut some, mut every) = (false, true); for c in 0..36 { for h in 0..2 { let k = MASKS[o.a as usize * 128 + ZONES[(c * n + (b + h).max(0).min(n - 1)) as usize] as usize] != 0; some |= k; every &= k; } } if some && !every { return -2; } some }
            HOLE | STEEP | COLD | DEPTH | WATER | ABOVE | NOISE | NOISE3 | FLOOR | BANDS => return -2, _ => return -1 };
        if ok == (o.neg != 0) { pc = o.jump as usize; }
    }
}
/** чанк: в IDS — земля, в таблицах — его биомы, полы и жилы; deep — программа толщи (−1 — нет). Ответ: сколько жидкости потечёт (MARKS) */
#[no_mangle] pub unsafe extern "C" fn surface(ox: i32, min: i32, oz: i32, water: i32, lava: i32, rows: i32, zoom: i64, deep: i32) -> i32 {
    S.ox = ox; S.min = min; S.oz = oz; S.water = water; S.lava = lava; S.rows = rows; S.zoom = zoom as u64; S.solo = false; KNOWN.fill(0); let mut full = CELLS; while full > 0 && IDS[full - 1] < 2 { full -= 1; } let high = (full as i32 + 255) >> 8; S.height = high; TOPS.fill(-1); let mut n = 0; let mut known = [-2i32; 384]; if deep >= 0 { for h in 0..high.min(384) { known[h as usize] = sure(deep as usize, h + min); } }
    for x in 0..16 { for z in 0..16 { let q = z << 4 | x; let up = top(x, z); // порядок столбиков важен: правило может убрать блок — и уклон у следующего другой
        S.gx = top((x + 1).min(15), z) - top((x - 1).max(0), z); S.gz = top(x, (z + 1).min(15)) - top(x, (z - 1).max(0)); go(ox + x, oz + z);
        let stop = if deep >= 0 { (FLOORS[q as usize] + S.depth - 8 - min).min(up + 1).max(0) } else { 0 }; let (mut above, mut wet) = (0, DRY);
        for h in (0..up).rev() { let i = (h << 8 | q) as usize; let v = *IDS.get_unchecked(i) as i32; let low = h < stop;
            if v < 2 { above = 0; wet = DRY; continue; } if v == water || v == lava { if wet == DRY { wet = (h + min + 1) as f64; } continue; }
            let r = if low { let k = known[h as usize]; if k == -1 { continue; } if k >= 0 { k } else { at(h + min, 0, DRY); run(deep as usize) } } else { above += 1; at(h + min, above, wet); run(0) }; if r < 0 { continue; }
            let id = r & 65535; if id < 2 { TOPS[q as usize] = -1; } *IDS.get_unchecked_mut(i) = id as u16; if r >> 16 != 0 { MARKS[n] = i as u32; n += 1; } }
    } }
    n as i32
}
/** какой верх был бы в одной клетке — туннелям; gx, gz — уклон */
#[no_mangle] pub unsafe extern "C" fn solo(x: i32, y: i32, z: i32, under: i32, gx: i32, gz: i32) -> i32 { S.solo = true; S.gx = gx; S.gz = gz; go(x, z); at(y, 1, if under != 0 { (y + 1) as f64 } else { DRY }); let r = run(0); if r < 0 { r } else { r & 65535 } }
/** туннели (Terrain.carve): что вырезано в карте MASK, решает вода; срезали траву — земля под ходом становится травой. Чанк — тот же, что был у surface(). Ответ: сколько жидкости потечёт */
#[no_mangle] pub unsafe extern "C" fn carve(keep: i32, dirt: i32, grass: i32, mycelium: i32) -> i32 {
    let mut n = 0; let rows = 384.min(CELLS / 256) as i32;
    for x in 0..16 { for z in 0..16 { let q = z << 4 | x; let mut lo = 0; while lo < rows { if MASK[(lo << 8 | q) as usize] == 0 { lo += 1; continue; } let mut hi = lo; while hi + 1 < rows && MASK[(hi + 1 << 8 | q) as usize] != 0 { hi += 1; } let mut green = false;
        for h in (lo..=hi).rev() { let i = (h << 8 | q) as usize; let v = IDS[i] as i32; if v == keep { continue; } if v == grass || v == mycelium { green = true; } let y = S.min + h; let r = cell(S.ox + x, y, S.oz + z, 0.); if r == 0 { continue; } let flows = A.flows;
            let id = if r == 2 { S.water } else if r == 3 { S.lava } else { 0 }; IDS[i] = id as u16; TOPS[q as usize] = -1; if id != 0 { S.height = S.height.max(h + 1); } if r != 1 && flows { MARKS[n] = i as u32; n += 1; }
            if green && h > 0 && IDS[i - 256] as i32 == dirt { let gx = top((x + 1).min(15), z) - top((x - 1).max(0), z); let gz = top(x, (z + 1).min(15)) - top(x, (z - 1).max(0));
                S.solo = true; S.gx = gx; S.gz = gz; go(S.ox + x, S.oz + z); at(y - 1, 1, if id > 0 { y as f64 } else { DRY }); let s = run(0); if s >= 0 { let b = s & 65535; if b < 2 { TOPS[q as usize] = -1; } IDS[i - 256] = b as u16; if s >> 16 != 0 { MARKS[n] = i as u32 - 256; n += 1; } } } }
        lo = hi + 1; } } }
    n as i32
}

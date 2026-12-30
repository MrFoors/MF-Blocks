// Создание земли на Rust: насыпи под постройками (beard.ts) и вода под землёй (aquifer.ts) — те же действия и округления, что там, клетка в клетку.
// Без сборки игры не нужен: готовый модуль лежит в land.wasm.ts. Поменял — собери заново: bash tools/land-wasm.sh. Сверка: tests/worldgen-fast.test.ts, bench/land.ts
// Числа чанка JS кладёт в P, ответ забирает из IDS и MARKS. Что считается редко и требует формул мира (уровень водоёма, перегородка), спрашиваем у JS
#![no_std]
#![allow(static_mut_refs)]
mod surface;
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

/** клеток в чанке: 16 × 16 × 384 */ const CELLS: usize = 98304;
/** ячеек водоёмов: 3 × 3 по горизонтали, с запасом по высоте */ const PONDS: usize = 1024;
static mut P: [f32; CELLS] = [0.; CELLS]; // плотность: (z · 16 + x) · высота + h
static mut SUM: [f32; CELLS] = [0.; CELLS]; // добавка от построек
pub static mut IDS: [u16; CELLS] = [0; CELLS]; // блоки: h << 8 | z << 4 | x
pub static mut MARKS: [u32; CELLS] = [0; CELLS]; // жидкость, что потечёт
static mut KERNEL: [f32; 13824] = [0.; 13824];
static mut AT: [i32; PONDS * 3] = [0; PONDS * 3]; // центры ячеек
static mut KNOWN: [u8; PONDS] = [0; PONDS]; // 1 — центр известен, 2 — и уровень
static mut LEVEL: [i32; PONDS] = [0; PONDS];
static mut KIND: [i32; PONDS] = [0; PONDS];

#[link(wasm_import_module = "env")]
extern "C" { fn place(i: i32, gx: i32, gy: i32, gz: i32); fn decide(i: i32); fn wall(x: i32, y: i32, z: i32) -> f64; }

#[no_mangle] pub extern "C" fn p() -> *const f32 { unsafe { P.as_ptr() } }
#[no_mangle] pub extern "C" fn ids() -> *const u16 { unsafe { IDS.as_ptr() } }
#[no_mangle] pub extern "C" fn marks() -> *const u32 { unsafe { MARKS.as_ptr() } }
#[no_mangle] pub extern "C" fn kernel() -> *const f32 { unsafe { KERNEL.as_ptr() } }
#[no_mangle] pub extern "C" fn at() -> *const i32 { unsafe { AT.as_ptr() } }
#[no_mangle] pub extern "C" fn level() -> *const i32 { unsafe { LEVEL.as_ptr() } }
#[no_mangle] pub extern "C" fn kind() -> *const i32 { unsafe { KIND.as_ptr() } }

// ─── НАСЫПИ (beardify) ───
struct Land { x: i32, min: i32, z: i32, h: i32 }
static mut L: Land = Land { x: 0, min: 0, z: 0, h: 0 };
/** чей чанк; добавка — с нуля */
#[no_mangle] pub unsafe extern "C" fn begin(x: i32, min: i32, z: i32, h: i32) { L = Land { x, min, z, h }; SUM[..(h * 256) as usize].fill(0.); }
#[inline(always)] fn sqrt(v: f32) -> f32 { core::arch::wasm32::f32x4_extract_lane::<0>(core::arch::wasm32::f32x4_sqrt(core::arch::wasm32::f32x4_splat(v))) }
/** Mth.fastInvSqrt */
#[inline(always)] fn inv(x: f64) -> f64 { let v = f64::from_bits(0x5fe6eb50c7b537aa_u64.wrapping_sub(x.to_bits() >> 1)); v * (1.5 - 0.5 * x * v * v) }
#[inline(always)] unsafe fn push(dx: i32, dy: i32, dz: i32, up: i32) -> f32 {
    let y = up as f64 + 0.5; let q = ((dx * dx) as f64 + y * y + (dz * dz) as f64) as f32 / 2.; let v = (-y * (inv(q as f64) as f32) as f64) as f32 / 2.;
    v * *KERNEL.get_unchecked((((dz + 12) * 24 + dx + 12) * 24 + dy + 12) as usize)
}
#[inline(always)] unsafe fn add(i: i32, v: f32) { *SUM.get_unchecked_mut(i as usize) += v; }
#[no_mangle] pub unsafe extern "C" fn each(x0: i32, z0: i32, x1: i32, z1: i32, floor: i32, k: f32, solid: i32) {
    let Land { x: ox, min, z: oz, h } = L;
    for z in 0.max(z0 - 12 - oz)..=15.min(z1 + 11 - oz) { for x in 0.max(x0 - 12 - ox)..=15.min(x1 + 11 - ox) {
        let (dx, dz) = if solid != 0 { (0.max(x0 - ox - x).max(ox + x - x1), 0.max(z0 - oz - z).max(oz + z - z1)) } else { (ox + x - x0, oz + z - z0) };
        if dx >= 12 || dz >= 12 { continue; } let col = (z * 16 + x) * h;
        for y in 0.max(floor - 12 - min)..=(h - 1).min(floor + 11 - min) { let dy = min + y - floor; add(col + y, push(dx, dy, dz, dy) * k); }
    } }
}
#[inline(always)] fn off(a: i32, b: i32, v: i32) -> i32 { 0.max(a - v).max(v - b) }
#[inline(always)] unsafe fn soft(i: i32, dx: f64, dy: f64, dz: f64, k: f32) { let far = (dx * dx + dy * dy + dz * dz) as f32; if far < 36. { add(i, (1. - sqrt(far) / 6.) * k); } }
#[no_mangle] pub unsafe extern "C" fn bury(x0: i32, z0: i32, x1: i32, z1: i32, floor: i32) {
    let Land { x: ox, min, z: oz, h } = L;
    for z in 0.max(z0 - 5 - oz)..=15.min(z1 + 5 - oz) { for x in 0.max(x0 - 5 - ox)..=15.min(x1 + 5 - ox) { let (dx, dz, col) = (off(x0, x1, ox + x), off(z0, z1, oz + z), (z * 16 + x) * h);
        for y in 0.max(floor - 11 - min)..=(h - 1).min(floor + 11 - min) { soft(col + y, dx as f64, (min + y - floor) as f64 / 2., dz as f64, 1.); } } }
}
#[no_mangle] pub unsafe extern "C" fn cave(x0: i32, z0: i32, x1: i32, z1: i32, floor: i32, top: i32, k: f32) {
    let Land { x: ox, min, z: oz, h } = L;
    for z in 0.max(z0 - 11 - oz)..=15.min(z1 + 11 - oz) { for x in 0.max(x0 - 11 - ox)..=15.min(x1 + 11 - ox) { let (dx, dz, col) = (off(x0, x1, ox + x), off(z0, z1, oz + z), (z * 16 + x) * h);
        for y in 0.max(floor - 11 - min)..=(h - 1).min(top + 11 - min) { let v = min + y; add(col + y, push(dx, off(floor, top, v), dz, v - floor) * k); } } }
}
#[no_mangle] pub unsafe extern "C" fn wrap(x0: i32, y0: i32, z0: i32, x1: i32, y1: i32, z1: i32, k: f32) {
    let Land { x: ox, min, z: oz, h } = L;
    for z in 0.max(z0 - 11 - oz)..=15.min(z1 + 11 - oz) { for x in 0.max(x0 - 11 - ox)..=15.min(x1 + 11 - ox) { let (dx, dz, col) = (off(x0, x1, ox + x) as f64 / 2., off(z0, z1, oz + z) as f64 / 2., (z * 16 + x) * h);
        for y in 0.max(y0 - 11 - min)..=(h - 1).min(y1 + 11 - min) { soft(col + y, dx, off(y0, y1, min + y) as f64 / 2., dz, k); } } }
}
/** добавку — к плотности: одним разом в конце, от порядка зависит последний знак */
#[no_mangle] pub unsafe extern "C" fn end() { for i in 0..(L.h * 256) as usize { if SUM[i] != 0. { P[i] += SUM[i]; } } }

use core::arch::wasm32::*;
// ─── ВОДА (Aquifer) ───
const STONE: i32 = 0; const AIR: i32 = 1; const WATER: i32 = 2; const LAVA: i32 = 3; const DEEP: i32 = -54; const FLOW: f64 = 1. - 44. / 25.; const FAR: i32 = i32::MAX;
#[derive(Clone, Copy, PartialEq)] pub struct Fluid { level: i32, kind: i32 }
impl Fluid { #[inline(always)] fn at(self, y: i32) -> i32 { if y < self.level { self.kind } else { AIR } } }
#[inline(always)] fn near(a: i32, b: i32) -> f64 { 1. - (b as f64 - a as f64) / 25. }
pub struct Aquifer { gx: i32, gy: i32, gz: i32, high: i32, sea: i32, group: i32, cx: i32, cz: i32, near: [i32; 12], flat: [i32; 12], up: [i32; 12], wall: f64, pub flows: bool, /** у всех двенадцати ячеек вокруг одна жидкость */ one: bool, all: Fluid }
pub static mut A: Aquifer = Aquifer { gx: 0, gy: 0, gz: 0, high: 0, sea: 0, group: -1, cx: 0, cz: 0, near: [0; 12], flat: [0; 12], up: [0; 12], wall: f64::NAN, flows: false, one: false, all: Fluid { level: 0, kind: 0 } };
/** новый чанк: gx, gy, gz — первая ячейка, high — выше только воздух и море */
#[no_mangle] pub unsafe extern "C" fn water(gx: i32, gy: i32, gz: i32, high: i32, sea: i32) { A.gx = gx; A.gy = gy; A.gz = gz; A.high = high; A.sea = sea; A.group = -1; KNOWN.fill(0); }
/** перегородка — шум: слои в памяти модуля и шаг; слоёв нет — спрашиваем у JS */ static mut WALL: (i32, i32, f64, f64) = (0, 0, 0., 0.);
#[no_mangle] pub unsafe extern "C" fn barrier(first: i32, n: i32, xz: f64, yy: f64) { WALL = (first, n, xz, yy); }
#[inline(always)] unsafe fn global(y: i32) -> Fluid { if y < DEEP { Fluid { level: DEEP, kind: LAVA } } else { Fluid { level: A.sea, kind: WATER } } }
#[inline(always)] unsafe fn fluid(i: i32) -> Fluid { let i = i as usize; if KNOWN[i] < 2 { decide(i as i32); KNOWN[i] = 2; } Fluid { level: LEVEL[i], kind: KIND[i] } }
/** сколько камня между двумя водоёмами: больше всего — посередине между уровнями */
unsafe fn pressure(x: i32, y: i32, z: i32, a: Fluid, b: Fluid) -> f64 {
    let (p, q) = (a.at(y), b.at(y)); if p == LAVA && q == WATER || p == WATER && q == LAVA { return 2.; } let gap = (a.level as f64 - b.level as f64).abs(); if gap == 0. { return 0.; }
    let above = y as f64 + 0.5 - 0.5 * (a.level as f64 + b.level as f64); let inside = gap / 2. - above.abs(); let c = if above > 0. { inside } else { 3. + inside };
    let g = if above > 0. { if c > 0. { c / 1.5 } else { c / 2.5 } } else if c > 0. { c / 3. } else { c / 10. };
    if g < -2. || g > 2. { return 2. * g; } if A.wall.is_nan() { A.wall = if WALL.1 > 0 { dot(WALL.0, WALL.1, x as f64 * WALL.2, y as f64 * WALL.3, z as f64 * WALL.2) as f64 } else { wall(x, y, z) }; } 2. * (A.wall + g)
}
/** соседние ячейки — одни и те же у клеток столбика подряд, расстояние по горизонтали — тоже */
#[cold] unsafe fn gather(g: i32, gx: i32, gy: i32, gz: i32, x: i32, z: i32) {
    if g != A.group { let mut n = 0; for a in 0..=1 { for b in -1..=1 { for c in 0..=1 { let i = ((gy + b) * 3 + gz + c) * 3 + gx + a; if KNOWN[i as usize] == 0 { place(i, gx + a + A.gx, gy + b + A.gy, gz + c + A.gz); KNOWN[i as usize] = 1; } A.near[n] = i; n += 1; } } } A.group = g; }
    A.cx = x; A.cz = z; for n in 0..12 { let o = A.near[n] as usize * 3; let (dx, dz) = (AT[o] - x, AT[o + 2] - z); A.flat[n] = dx * dx + dz * dz; A.up[n] = AT[o + 1]; }
    A.one = A.near.iter().all(|&i| KNOWN[i as usize] == 2); if A.one { let i = A.near[0] as usize; A.all = Fluid { level: LEVEL[i], kind: KIND[i] }; A.one = A.near.iter().all(|&i| LEVEL[i as usize] == A.all.level && KIND[i as usize] == A.all.kind); }
}
/** наименьшее из двенадцати */
#[inline(always)] fn least(v: [v128; 3]) -> i32 { let m = i32x4_min(i32x4_min(v[0], v[1]), v[2]); let m = i32x4_min(m, i32x4_shuffle::<2, 3, 0, 1>(m, m)); i32x4_extract_lane::<0>(i32x4_min(m, i32x4_shuffle::<1, 0, 3, 2>(m, m))) }
#[inline(always)] fn without(v: [v128; 3], k: i32) -> [v128; 3] { let (k, far) = (i32x4_splat(k), i32x4_splat(FAR)); v.map(|a| v128_bitselect(far, a, i32x4_eq(a, k))) }
pub unsafe fn cell(x: i32, y: i32, z: i32, density: f64) -> i32 {
    A.flows = false; if density > 0. { return STONE; } let all = global(y); if y > A.high { return all.at(y); } if all.at(y) == LAVA { return LAVA; }
    let (gx, gy, gz) = ((x - 5 >> 4) - A.gx, (y + 1).div_euclid(12) - A.gy, (z - 5 >> 4) - A.gz); let g = (gy * 3 + gz) * 3 + gx; if g != A.group || x != A.cx || z != A.cz { gather(g, gx, gy, gz, x, z); }
    if A.one { let here = A.all.at(y); if !(here == WATER && y - 1 < DEEP) { return here; } } // границ рядом нет: ни перегородок, ни течения
    // ближайшие ячейки: расстояние и номер — одним числом; при равном расстоянии ближе та, что позже
    let (vy, tag) = (i32x4_splat(y), i32x4(15, 14, 13, 12)); let ups = A.up.as_ptr() as *const v128; let flats = A.flat.as_ptr() as *const v128; let mut far = [tag; 3];
    for n in 0..3 { let dy = i32x4_sub(v128_load(ups.add(n)), vy); far[n] = v128_or(i32x4_shl(i32x4_add(v128_load(flats.add(n)), i32x4_mul(dy, dy)), 4), i32x4_sub(tag, i32x4_splat(n as i32 * 4))); }
    let who = |k: i32| A.near[(15 - (k & 15)) as usize]; let k1 = least(far); far = without(far, k1); let k2 = least(far); let (d1, d2) = (k1 >> 4, k2 >> 4); let (i1, i2) = (who(k1), who(k2));
    let s1 = fluid(i1); let n12 = near(d1, d2); let here = s1.at(y);
    if n12 <= 0. { A.flows = n12 >= FLOW && s1 != fluid(i2); return here; }
    if here == WATER && global(y - 1).at(y - 1) == LAVA { A.flows = true; return here; }
    A.wall = f64::NAN; let s2 = fluid(i2); if density + n12 * pressure(x, y, z, s1, s2) > 0. { return STONE; }
    far = without(far, k2); let k3 = least(far); let d3 = k3 >> 4; let s3 = fluid(who(k3)); let (n13, n23) = (near(d1, d3), near(d2, d3)); if n13 > 0. && density + n12 * n13 * pressure(x, y, z, s1, s3) > 0. { return STONE; } if n23 > 0. && density + n12 * n23 * pressure(x, y, z, s2, s3) > 0. { return STONE; }
    A.flows = s1 != s2 || n23 >= FLOW && s2 != s3 || n13 >= FLOW && s1 != s3 || n13 >= FLOW && { let k4 = least(without(far, k3)); near(d1, k4 >> 4) >= FLOW && s1 != fluid(who(k4)) }; here
}
/** одна клетка: что в ней, +4 — потечёт */
#[no_mangle] pub unsafe extern "C" fn one(x: i32, y: i32, z: i32, density: f64) -> i32 { let r = cell(x, y, z, density); r | (A.flows as i32) << 2 }
/** весь чанк: блоки — в IDS, номера клеток, где жидкость потечёт, — в MARKS; сколько их */
#[no_mangle] pub unsafe extern "C" fn fill(stone: i32, sea: i32, lava: i32) -> i32 {
    let Land { x: ox, min, z: oz, h } = L; let id = [stone as u16, 0, sea as u16, lava as u16]; let mut n = 0;
    for z in 0..16 { for x in 0..16 { let col = (z * 16 + x) * h; for y in (0..h).rev() {
        let d = *P.get_unchecked((col + y) as usize); let i = y << 8 | z << 4 | x; let r = if d > 0. { STONE } else { cell(ox + x, min + y, oz + z, d as f64) }; *IDS.get_unchecked_mut(i as usize) = id[r as usize & 3];
        if r != STONE && r != AIR && A.flows { MARKS[n] = i as u32; n += 1; } } } }
    n as i32
}

// ─── ШУМ В ОДНОЙ ТОЧКЕ (density.ts, at) ───
// правило серных пещер спрашивает его на каждую клетку толщи — тысячи раз на чанк, и обвязка вокруг каждого слоя стоила дороже счёта
#[repr(C)] #[derive(Clone, Copy)] struct Octave { x: f64, y: f64, z: f64, freq: f64, amp: f32, pad: i32, p: [u8; 256] }
/** слоёв всего */ const LAYERS: usize = 512;
static mut O: [Octave; LAYERS] = [Octave { x: 0., y: 0., z: 0., freq: 0., amp: 0., pad: 0, p: [0; 256] }; LAYERS];
#[no_mangle] pub extern "C" fn octaves() -> *const u8 { unsafe { O.as_ptr() as *const u8 } }
static GX: [f32; 16] = [1., -1., 1., -1., 1., -1., 1., -1., 0., 0., 0., 0., 1., 0., -1., 0.]; static GY: [f32; 16] = [1., 1., -1., -1., 0., 0., 0., 0., 1., -1., 1., -1., 1., -1., 1., -1.]; static GZ: [f32; 16] = [0., 0., 0., 0., 1., 1., -1., -1., 1., 1., -1., -1., 0., 1., 0., -1.];
#[inline(always)] fn floor(v: f64) -> f64 { core::arch::wasm32::f64x2_extract_lane::<0>(core::arch::wasm32::f64x2_floor(core::arch::wasm32::f64x2_splat(v))) }
#[inline(always)] fn turn(v: f64) -> f64 { if v >= -16777216. && v < 16777216. { v } else { v - floor(v / 33554432. + 0.5) * 33554432. } }
#[inline(always)] fn smooth(x: f32) -> f32 { ((x * x) * x) * ((x * ((x * 6.) - 15.)) + 10.) }
#[inline(always)] unsafe fn four(t: &[f32; 16], i: [i32; 4]) -> v128 { let g = |k: usize| *t.get_unchecked((i[k] & 15) as usize); f32x4(g(0), g(1), g(2), g(3)) }
/** то же, что dot(), для восьми клеток подряд вверх от y: клетка шума у них обычно одна, и углы её считаются один раз */
pub unsafe fn eight(first: i32, n: i32, x: f64, y: i32, z: f64, out: &mut [f32; 8]) {
    *out = [0.; 8];
    for o in O.get_unchecked(first as usize..(first + n) as usize) {
        let (x, z) = (turn(x * o.freq) + o.x, turn(z * o.freq) + o.z); let (fx, fz) = (floor(x), floor(z)); let (rx, rz) = ((x - fx) as f32, (z - fz) as f32); let (fx, fz) = (fx as i64 as i32, fz as i64 as i32); let (kx, kz) = (f32x4_splat(smooth(rx)), smooth(rz));
        let p = |v: i32| *o.p.get_unchecked((v & 255) as usize) as i32; let (x0, x1) = (p(fx), p(fx + 1)); let zz = f32x4(rz, rz, rz - 1., rz - 1.); let (r0, r1) = (f32x4_splat(rx), f32x4_splat(rx - 1.)); let none = f32x4_splat(0.); let (mut a, mut ga, mut b, mut gb, mut was) = (none, none, none, none, i32::MIN);
        for h in 0..8 { let v = turn((y + h as i32) as f64 * o.freq) + o.y; let fy = floor(v); let u = (v - fy) as f32; let fy = fy as i64 as i32;
            if fy != was { was = fy; let (q0, q1, q2, q3) = (p(x0 + fy) + fz, p(x0 + fy + 1) + fz, p(x1 + fy) + fz, p(x1 + fy + 1) + fz); let (g, j) = ([p(q0), p(q1), p(q0 + 1), p(q1 + 1)], [p(q2), p(q3), p(q2 + 1), p(q3 + 1)]);
                a = f32x4_add(f32x4_mul(four(&GX, g), r0), f32x4_mul(four(&GZ, g), zz)); ga = four(&GY, g); b = f32x4_add(f32x4_mul(four(&GX, j), r1), f32x4_mul(four(&GZ, j), zz)); gb = four(&GY, j); }
            let w = u - 1.; let ky = smooth(u); let yy = f32x4(u, w, u, w); let s = f32x4_add(a, f32x4_mul(ga, yy)); let t = f32x4_add(b, f32x4_mul(gb, yy)); let m = f32x4_add(s, f32x4_mul(kx, f32x4_sub(t, s)));
            let mix = |k: f32, a: f32, b: f32| a + k * (b - a); let d0 = mix(ky, f32x4_extract_lane::<0>(m), f32x4_extract_lane::<1>(m)); let d1 = mix(ky, f32x4_extract_lane::<2>(m), f32x4_extract_lane::<3>(m)); out[h] += o.amp * mix(kz, d0, d1); }
    }
}
/** слои с first-го, n штук */
#[no_mangle] pub unsafe extern "C" fn dot(first: i32, n: i32, x: f64, y: f64, z: f64) -> f32 {
    let mut out = 0f32;
    for o in O.get_unchecked(first as usize..(first + n) as usize) {
        let (x, y, z) = (turn(x * o.freq) + o.x, turn(y * o.freq) + o.y, turn(z * o.freq) + o.z); let (fx, fy, fz) = (floor(x), floor(y), floor(z)); let (rx, u, rz) = ((x - fx) as f32, (y - fy) as f32, (z - fz) as f32);
        let (fx, fy, fz) = (fx as i64 as i32, fy as i64 as i32, fz as i64 as i32); let (rx1, w, rz1, kx, ky, kz) = (rx - 1., u - 1., rz - 1., smooth(rx), smooth(u), smooth(rz));
        let p = |v: i32| *o.p.get_unchecked((v & 255) as usize) as i32; let (x0, x1) = (p(fx), p(fx + 1)); let (q0, q1, q2, q3) = (p(x0 + fy) + fz, p(x0 + fy + 1) + fz, p(x1 + fy) + fz, p(x1 + fy + 1) + fz);
        let (yy, zz) = (f32x4(u, w, u, w), f32x4(rz, rz, rz1, rz1)); // четыре угла клетки разом, x — от двух сторон
        let side = |i: [i32; 4], r: f32| f32x4_add(f32x4_add(f32x4_mul(four(&GX, i), f32x4_splat(r)), f32x4_mul(four(&GZ, i), zz)), f32x4_mul(four(&GY, i), yy)); let a = side([p(q0), p(q1), p(q0 + 1), p(q1 + 1)], rx); let b = side([p(q2), p(q3), p(q2 + 1), p(q3 + 1)], rx1);
        let m = f32x4_add(a, f32x4_mul(f32x4_splat(kx), f32x4_sub(b, a))); let mix = |k: f32, a: f32, b: f32| a + k * (b - a); let d0 = mix(ky, f32x4_extract_lane::<0>(m), f32x4_extract_lane::<1>(m)); let d1 = mix(ky, f32x4_extract_lane::<2>(m), f32x4_extract_lane::<3>(m));
        out += o.amp * mix(kz, d0, d1);
    }
    out
}

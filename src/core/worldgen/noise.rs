// Формула плотности на Rust: шум и действия над числами — те же действия и округления, что в density.ts, по четыре числа сразу.
// Без сборки игры не нужен: готовый модуль лежит в noise.wasm.ts. Поменял — собери заново: bash tools/noise-wasm.sh. Сверка: tests/worldgen-fast.test.ts, bench/land.ts
// Память — чужая (fast.ts): числа лежат в ней, сюда приходят только адреса
#![no_std]
#![allow(clippy::missing_safety_doc, clippy::too_many_arguments)]
use core::arch::wasm32::*;
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { unreachable() }

// слои по высоте лежат сразу за программой, а не в ней: иначе модуль тащил бы 24 КБ нулей
extern "C" { static __heap_base: u8; }
#[inline(always)] unsafe fn heap(o: usize) -> *mut u8 { (core::ptr::addr_of!(__heap_base) as *mut u8).add(o) }
#[no_mangle] pub unsafe extern "C" fn base() -> *const u8 { heap(24576) }

static GX: [f32; 16] = [1., -1., 1., -1., 1., -1., 1., -1., 0., 0., 0., 0., 1., 0., -1., 0.];
static GY: [f32; 16] = [1., 1., -1., -1., 0., 0., 0., 0., 1., -1., 1., -1., 1., -1., 1., -1.];
static GZ: [f32; 16] = [0., 0., 0., 0., 1., 1., -1., -1., 1., 1., -1., -1., 0., 1., 0., -1.];
#[repr(C)] pub struct Octave { x: f64, y: f64, z: f64, freq: f64, fudge: f64, amp: f32, smear: i32, p: [u8; 256] }
#[inline(always)] fn floor(v: f64) -> f64 { f64x2_extract_lane::<0>(f64x2_floor(f64x2_splat(v))) }
#[inline(always)] fn wrap(v: f64) -> f64 { if v >= -16777216. && v < 16777216. { v } else { v - floor(v / 33554432. + 0.5) * 33554432. } }
#[inline(always)] fn smooth(x: f32) -> f32 { ((x * x) * x) * ((x * ((x * 6.) - 15.)) + 10.) }
#[inline(always)] unsafe fn four(t: &[f32; 16], i: [i32; 4]) -> v128 { let g = |k: usize| *t.get_unchecked((i[k] & 15) as usize); f32x4(g(0), g(1), g(2), g(3)) }

/** прибавить октаву ко всем клеткам объёма; need — где число понадобится (0 — везде) */
#[no_mangle] pub unsafe extern "C" fn add(o: &Octave, out: *mut f32, nx: i32, ny: i32, nz: i32, vx: f64, vy: f64, vz: f64, sx: f64, sy: f64, sz: f64, xz: f64, yy: f64, need: *const u8) {
    let (xz, yy) = (xz * o.freq, yy * o.freq); let (fys, kys, us) = (heap(0) as *mut i32, heap(8192) as *mut f32, heap(16384) as *mut f32); let ny = ny as usize; let all = need.is_null();
    for h in 0..ny { let v = (vy + h as f64 * sy) * yy; let y = wrap(v) + o.y; let fy = floor(y); let dy = y - fy; *fys.add(h) = fy as i64 as i32; *kys.add(h) = smooth(dy as f32);
        *us.add(h) = if o.smear != 0 { dy - floor((if v >= 0. && v < dy { v } else { dy }) / o.fudge + 1.0000000116860974e-7) * o.fudge } else { dy } as f32; }
    let p = |v: i32| *o.p.get_unchecked((v & 255) as usize) as i32; let mut i = 0usize;
    for c in 0..nz { let z = wrap((vz + c as f64 * sz) * xz) + o.z; let fz = floor(z); let rz = (z - fz) as f32; let fz = fz as i64 as i32; let kz = smooth(rz); let zz = f32x4(rz, rz, rz - 1., rz - 1.);
        for b in 0..nx { let x = wrap((vx + b as f64 * sx) * xz) + o.x; let fx = floor(x); let rx = (x - fx) as f32; let fx = fx as i64 as i32; let kx = f32x4_splat(smooth(rx)); let (x0, x1) = (p(fx), p(fx + 1)); let (r0, r1) = (f32x4_splat(rx), f32x4_splat(rx - 1.));
            let mut h = 0usize; while h < ny { if !all && *need.add(i) == 0 { h += 1; i += 1; continue; }
                let fy = *fys.add(h); let (q0, q1, q2, q3) = (p(x0 + fy) + fz, p(x0 + fy + 1) + fz, p(x1 + fy) + fz, p(x1 + fy + 1) + fz);
                let g = [p(q0), p(q1), p(q0 + 1), p(q1 + 1)]; let j = [p(q2), p(q3), p(q2 + 1), p(q3 + 1)];
                let a = f32x4_add(f32x4_mul(four(&GX, g), r0), f32x4_mul(four(&GZ, g), zz)); let ga = four(&GY, g); let b = f32x4_add(f32x4_mul(four(&GX, j), r1), f32x4_mul(four(&GZ, j), zz)); let gb = four(&GY, j);
                loop { let u = *us.add(h); let w = u - 1.; let ky = *kys.add(h); let y = f32x4(u, w, u, w); let s = f32x4_add(a, f32x4_mul(ga, y)); let t = f32x4_add(b, f32x4_mul(gb, y)); let m = f32x4_add(s, f32x4_mul(kx, f32x4_sub(t, s)));
                    let (c0, c1, c2, c3) = (f32x4_extract_lane::<0>(m), f32x4_extract_lane::<1>(m), f32x4_extract_lane::<2>(m), f32x4_extract_lane::<3>(m)); let d0 = c0 + ky * (c1 - c0); let d1 = c2 + ky * (c3 - c2);
                    *out.add(i) += o.amp * (d0 + kz * (d1 - d0)); i += 1; h += 1; if !(h < ny && *fys.add(h) == fy && (all || *need.add(i) != 0)) { break; } } } } }
}

/** сердцевина blend(): p — узлы сетки, wall — место под стенку */
#[no_mangle] pub unsafe extern "C" fn blend(p: *const f32, wall: *mut f32, out: *mut f32, nx: i32, ny: i32, nz: i32, cells: i32, cx: i32, cy: i32, cz: i32, w: i32, hh: i32, vx: i32, vy: i32, vz: i32, vnx: i32, vny: i32, vnz: i32) {
    let kw = (1. / w as f64) as f32; let kh = (1. / hh as f64) as f32; let n = nx * ny;
    for z in 0..vnz { let t = vz + z - cz * w; let qz = t / w; let kz = ((t - qz * w) as f64 * kw as f64) as f32; let r0 = p.add((qz.min(nz - 1) * n) as usize); let r1 = p.add(((qz + 1).min(nz - 1) * n) as usize);
        for i in 0..n as usize { let a = *r0.add(i); *wall.add(i) = a + kz * (*r1.add(i) - a); }
        let side = |x: i32| { let s = vx + x - cx * w; let q = s / w; (q, ((s - q * w) as f64 * kw as f64) as f32) }; let mut x = 0;
        while x + 4 <= vnx && w == 4 && (vx + x) & 3 == 0 { // четыре столбика одной клетки сетки — разом
            let (qx, k) = (side(x).0, f32x4(side(x).1, side(x + 1).1, side(x + 2).1, side(x + 3).1)); let c0 = wall.add((qx.min(nx - 1) * ny) as usize); let c1 = wall.add(((qx + 1).min(nx - 1) * ny) as usize); let o = [0, 1, 2, 3].map(|i| out.add(((x + i + z * vnx) * vny) as usize));
            let knot = |e: usize| { let g = *c0.add(e); f32x4_add(f32x4_splat(g), f32x4_mul(k, f32x4_splat(*c1.add(e) - g))) }; let mut a = knot(0);
            for q in 0..cells { let b = knot((q + 1).min(ny - 1) as usize); let step = f32x4_mul(f32x4_sub(b, a), f32x4_splat(kh)); let at = (cy + q) * hh - vy; let from = 0.max(-at); let to = hh.min(vny - at); let mut v = f32x4_add(a, f32x4_mul(step, f32x4_splat(from as f32)));
                for y in from..to { let i = (at + y) as usize; v128_store32_lane::<0>(v, o[0].add(i) as *mut u32); v128_store32_lane::<1>(v, o[1].add(i) as *mut u32); v128_store32_lane::<2>(v, o[2].add(i) as *mut u32); v128_store32_lane::<3>(v, o[3].add(i) as *mut u32); v = f32x4_add(v, step); } a = b; }
            x += 4;
        }
        for x in x..vnx { let s = vx + x - cx * w; let qx = s / w; let kx = ((s - qx * w) as f64 * kw as f64) as f32; let c0 = wall.add((qx.min(nx - 1) * ny) as usize); let c1 = wall.add(((qx + 1).min(nx - 1) * ny) as usize); let o = out.add(((x + z * vnx) * vny) as usize); let mut a = *c0 + kx * (*c1 - *c0);
            for q in 0..cells { let e = (q + 1).min(ny - 1) as usize; let g = *c0.add(e); let b = g + kx * (*c1.add(e) - g); let step = (b - a) * kh; let at = (cy + q) * hh - vy; let from = 0.max(-at); let to = hh.min(vny - at); let mut v = a + step * from as f32;
                for y in from..to { *o.add((at + y) as usize) = v; v += step; } a = b; } } }
}

// ─── ДЕЙСТВИЯ ───
#[inline(always)] unsafe fn at(p: *const f32, i: usize) -> v128 { v128_load(p.add(i) as *const v128) }
#[inline(always)] unsafe fn put(p: *mut f32, i: usize, v: v128) { v128_store(p.add(i) as *mut v128, v) }
/** a, где маска, иначе b */ #[inline(always)] fn sel(m: v128, a: v128, b: v128) -> v128 { v128_bitselect(a, b, m) }
#[inline(always)] fn all(v: f32) -> v128 { f32x4_splat(v) }
macro_rules! un { ($($name:ident |$a:ident| $vec:expr, $one:expr;)*) => { $(#[no_mangle] pub unsafe extern "C" fn $name(p: *const f32, o: *mut f32, n: usize) { let mut i = 0; while i + 4 <= n { let $a = at(p, i); put(o, i, $vec); i += 4; } while i < n { let $a = *p.add(i); *o.add(i) = $one; i += 1; } })* } }
macro_rules! bi { ($($name:ident |$a:ident, $b:ident| $vec:expr, $one:expr;)*) => { $(#[no_mangle] pub unsafe extern "C" fn $name(p: *const f32, q: *const f32, o: *mut f32, n: usize) { let mut i = 0; while i + 4 <= n { let $a = at(p, i); let $b = at(q, i); put(o, i, $vec); i += 4; } while i < n { let $a = *p.add(i); let $b = *q.add(i); *o.add(i) = $one; i += 1; } })* } }
#[inline(always)] fn squeeze4(a: v128) -> v128 { let v = sel(f32x4_lt(a, all(-1.)), all(-1.), sel(f32x4_gt(a, all(1.)), all(1.), a)); f32x4_sub(f32x4_div(v, all(2.)), f32x4_div(f32x4_mul(f32x4_mul(v, v), v), all(24.))) }
#[inline(always)] fn squeeze(q: f32) -> f32 { let v = if q < -1. { -1. } else if q > 1. { 1. } else { q }; v / 2. - ((v * v) * v) / 24. }
un! {
    u_abs |a| f32x4_abs(a), a.abs();
    u_square |a| f32x4_mul(a, a), a * a;
    u_cube |a| f32x4_mul(f32x4_mul(a, a), a), (a * a) * a;
    u_half_negative |a| sel(f32x4_gt(a, all(0.)), a, f32x4_mul(a, all(0.5))), if a > 0. { a } else { a * 0.5 };
    u_quarter_negative |a| sel(f32x4_gt(a, all(0.)), a, f32x4_mul(a, all(0.25))), if a > 0. { a } else { a * 0.25 };
    u_squeeze |a| squeeze4(a), squeeze(a);
}
bi! {
    b_add |a, b| f32x4_add(a, b), a + b;
    b_sub |a, b| f32x4_sub(a, b), a - b;
    b_mul |a, b| f32x4_mul(a, b), a * b;
    b_min |a, b| f32x4_pmin(a, b), if b < a { b } else { a };
    b_max |a, b| f32x4_pmax(a, b), if a < b { b } else { a };
}
#[no_mangle] pub unsafe extern "C" fn k_add(p: *const f32, k: f32, o: *mut f32, n: usize) { for i in 0..n { *o.add(i) = *p.add(i) + k; } }
#[no_mangle] pub unsafe extern "C" fn k_mul(p: *const f32, k: f32, o: *mut f32, n: usize) { for i in 0..n { *o.add(i) = *p.add(i) * k; } }
#[no_mangle] pub unsafe extern "C" fn clamp(p: *const f32, lo: f32, hi: f32, o: *mut f32, n: usize) { for i in 0..n { let q = *p.add(i); *o.add(i) = if q < lo { lo } else if q > hi { hi } else { q }; } }
/** смесь: 0 — a, 1 — b (ровно, без счёта) */
#[no_mangle] pub unsafe extern "C" fn mix(k: *const f32, a: *const f32, b: *const f32, o: *mut f32, n: usize) {
    let mut i = 0; while i + 4 <= n { let (q, x, y) = (at(k, i), at(a, i), at(b, i)); put(o, i, sel(f32x4_eq(q, all(0.)), x, sel(f32x4_eq(q, all(1.)), y, f32x4_add(x, f32x4_mul(q, f32x4_sub(y, x)))))); i += 4; }
    while i < n { let (q, x, y) = (*k.add(i), *a.add(i), *b.add(i)); *o.add(i) = if q == 0. { x } else if q == 1. { y } else { x + q * (y - x) }; i += 1; }
}
/** слой — на весь столбик: каждое из n чисел повторить ny раз */
#[no_mangle] pub unsafe extern "C" fn tall(flat: *const f32, o: *mut f32, n: usize, ny: usize) { for i in 0..n { let v = *flat.add(i); let c = o.add(i * ny); let w = all(v); let mut h = 0; while h + 4 <= ny { put(c, h, w); h += 4; } while h < ny { *c.add(h) = v; h += 1; } } }

// ─── ВЫБОР ВЕТКИ (choose) ───
/** 1 — число от lo до hi (hi — уже нет), иначе 0; ответ — какие номера встретились, битами */
#[no_mangle] pub unsafe extern "C" fn within(by: *const f32, lo: f32, hi: f32, which: *mut i32, n: usize) -> i32 {
    let (l, r) = (all(lo), all(hi)); let mut some = i32x4_splat(0); let mut every = i32x4_splat(-1); let mut i = 0; let mut used = 0;
    while i + 4 <= n { let v = at(by, i); let m = v128_and(f32x4_ge(v, l), f32x4_lt(v, r)); some = v128_or(some, m); every = v128_and(every, m); v128_store(which.add(i) as *mut v128, u32x4_shr(m, 31)); i += 4; }
    if i > 0 { if v128_any_true(some) { used |= 2; } if !i32x4_all_true(every) { used |= 1; } }
    while i < n { let q = *by.add(i); let k = (q >= lo && q < hi) as i32; *which.add(i) = k; used |= 1 << k; i += 1; } used
}
/** сколько порогов t пройдено */
#[no_mangle] pub unsafe extern "C" fn steps(by: *const f32, t: *const f32, tn: usize, which: *mut i32, n: usize) -> i32 { let mut used = 0; for i in 0..n { let q = *by.add(i); let mut k = 0; while k < tn && !(q < *t.add(k)) { k += 1; } *which.add(i) = k as i32; used |= 1 << k; } used }
/** числа ветки k — туда, где выбрана она */
#[no_mangle] pub unsafe extern "C" fn merge(p: *const f32, which: *const i32, k: i32, o: *mut f32, n: usize) {
    let w = i32x4_splat(k); let mut i = 0; while i + 4 <= n { put(o, i, sel(i32x4_eq(v128_load(which.add(i) as *const v128), w), at(p, i), at(o, i))); i += 4; } while i < n { if *which.add(i) == k { *o.add(i) = *p.add(i); } i += 1; }
}
/** шум земли: доля второго набора октав — k + ½ в пределах 0…1; low и high — где какой набор понадобится. Ответ: 1 — первый хоть где-то, 2 — второй */
#[no_mangle] pub unsafe extern "C" fn share(k: *mut f32, low: *mut u8, high: *mut u8, n: usize) -> i32 { let mut u = 0; for i in 0..n { let q = *k.add(i) + 0.5; let q = if q < 0. { 0. } else if q > 1. { 1. } else { q }; *k.add(i) = q; let (a, b) = ((q < 1.) as u8, (q > 0.) as u8); *low.add(i) = a; *high.add(i) = b; u |= a | b << 1; } u as i32 }

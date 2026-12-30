// Украшение земли на Rust: рудные жилы (ore.ts) — те же действия и округления, что там, клетка в клетку, и столько же случайных чисел.
// Без сборки игры не нужен: готовый модуль лежит в decor.wasm.ts. Поменял — собери заново: bash tools/decor-wasm.sh. Сверка: tests/worldgen-fast.test.ts, bench/land.ts
// Девять чанков окна лежат здесь копией (IDS); правки не отсюда JS дописывает сам, правки отсюда забирает из LOG. Мост — decorFast.ts.
#![no_std]
#![allow(static_mut_refs)]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

/** клеток в чанке: 16 × 16 × 384 */ const CELLS: usize = 98304;
const MIN_Y: i32 = -64;
const HEIGHT: i32 = 384;
/** сколько видов руды */ const KINDS: usize = 64;
/** сколько видов блоков */ const IDS_MAX: usize = 8192;
/** клеток в коробке самой большой жилы */ const BOX: usize = 32768;

static mut IDS: [u16; CELLS * 9] = [0; CELLS * 9]; // чанки окна рядами: (z · 3 + x), в чанке — h << 8 | z << 4 | x
static mut CAN: [u8; KINDS * IDS_MAX] = [0; KINDS * IDS_MAX]; // вид руды × блок → по два бита на каждую замену: 0 — нет, 1 — да, 2 — смотря по высоте
static mut OUT: [u16; KINDS * 4] = [0; KINDS * 4]; // чем заменять
static mut RND: [u64; 2] = [0; 2]; // случайное чанка (xoroshiro128++)
static mut LOG: [u32; BOX * 2] = [0; BOX * 2]; // что поставлено: клетка окна, блок
static mut SEEN: [u8; BOX] = [0; BOX];
static mut SIN: [f32; 65536] = [0.; 65536]; // таблица Mth.sin
static mut BALL: [[f64; 4]; 256] = [[0.; 4]; 256]; // шары жилы: x, y, z, радиус

#[link(wasm_import_module = "env")]
extern "C" { fn high(kind: i32, t: i32, id: i32, y: i32) -> i32; }

#[no_mangle] pub extern "C" fn ids() -> *const u16 { unsafe { IDS.as_ptr() } }
#[no_mangle] pub extern "C" fn can() -> *const u8 { unsafe { CAN.as_ptr() } }
#[no_mangle] pub extern "C" fn out() -> *const u16 { unsafe { OUT.as_ptr() } }
#[no_mangle] pub extern "C" fn rnd() -> *const u64 { unsafe { RND.as_ptr() } }
#[no_mangle] pub extern "C" fn log() -> *const u32 { unsafe { LOG.as_ptr() } }
#[no_mangle] pub extern "C" fn sin() -> *const f32 { unsafe { SIN.as_ptr() } }

/** старшие bits бит следующего числа (WorldRandom.next) */
unsafe fn next(bits: u32) -> u32 { let [a, b] = RND; let r = a.wrapping_add(b).rotate_left(17).wrapping_add(a); let x = a ^ b; RND = [a.rotate_left(49) ^ x ^ (x << 21), x.rotate_left(28)]; (r >> (64 - bits)) as u32 }
unsafe fn float() -> f32 { (next(24) as f64 * 5.9604645e-8f32 as f64) as f32 }
unsafe fn double() -> f64 { let a = next(26); (a as f64 * 134217728. + next(27) as f64) * 1.110223e-16f32 as f64 }
/** клетка окна: чанк и место в нём; None — за окном */
#[inline(always)] fn spot(x: i32, z: i32, x0: i32, z0: i32) -> Option<usize> { let (a, b) = ((x - x0) as u32, (z - z0) as u32); if a >= 48 || b >= 48 { None } else { Some(((b >> 4) * 3 + (a >> 4)) as usize * CELLS + ((b & 15) << 4 | a & 15) as usize) } }
/** воздух ли; за окном — да, выше и ниже мира — тоже */
#[inline(always)] unsafe fn air(x: i32, y: i32, z: i32, x0: i32, z0: i32) -> bool { let h = y - MIN_Y; if h < 0 || h >= HEIGHT { return true; } match spot(x, z, x0, z0) { None => true, Some(c) => *IDS.get_unchecked(c + ((h as usize) << 8)) < 2 } }
#[inline(always)] fn floor(v: f64) -> i32 { let i = v as i32; if (i as f64) > v { i - 1 } else { i } }

/** Ore.fill: шары вдоль отрезка и камень внутри них. (x0, z0) — угол окна, (bx, by, bz) и sx, sy — коробка жилы; ответ — сколько клеток в LOG */
#[no_mangle] pub unsafe extern "C" fn vein(kind: i32, targets: i32, n: i32, lose: f32, ax: f64, ex: f64, ay: f64, ey: f64, az: f64, ez: f64, bx: i32, by: i32, bz: i32, sx: i32, sy: i32, x0: i32, z0: i32) -> i32 {
    let n = n as usize; let balls = &mut BALL;
    for i in 0..n {
        let t = (i as f64 / n as f64) as f32 as f64; let s = double() * n as f64 / 16.;
        let a = (core::f32::consts::PI as f64 * t) as f32 as f64; let q = SIN[(a * 10430.378350470453) as usize & 65535];
        balls[i] = [ax + t * (ex - ax), ay + t * (ey - ay), az + t * (ez - az), (((q as f64 + 1.) as f32) as f64 * s + 1.) / 2.];
    }
    for i in 0..n.saturating_sub(1) { if balls[i][3] > 0. { for j in i + 1..n { if balls[j][3] > 0. {
        let (a, b) = (balls[i], balls[j]); let (dx, dy, dz, dr) = (a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]);
        if dr * dr > dx * dx + dy * dy + dz * dz { if dr > 0. { balls[j][3] = -1.; } else { balls[i][3] = -1.; } }
    } } } }
    let size = ((sx + 2) * (sy + 2) * (sx + 2)) as usize; SEEN[..size].fill(0);
    let can = &CAN[kind as usize * IDS_MAX..(kind as usize + 1) * IDS_MAX]; let mut count = 0usize;
    for i in 0..n {
        let [xx, yy, zz, r] = balls[i]; if r < 0. { continue; }
        let (fx, fy, fz) = (floor(xx - r).max(bx), floor(yy - r).max(by), floor(zz - r).max(bz)); let (tx, ty, tz) = (floor(xx + r).max(fx), floor(yy + r).max(fy), floor(zz + r).max(fz));
        for x in fx..=tx { let dx = (x as f64 + 0.5 - xx) / r; let qx = dx * dx; if !(qx < 1.) { continue; }
            for y in fy..=ty { let dy = (y as f64 + 0.5 - yy) / r; let qy = qx + dy * dy; if !(qy < 1.) { continue; } let h = y - MIN_Y; if h < 0 || h >= HEIGHT { continue; }
                for z in fz..=tz { let dz = (z as f64 + 0.5 - zz) / r; if !(qy + dz * dz < 1.) { continue; }
                    let k = SEEN.get_unchecked_mut((x - bx + (y - by) * sx + (z - bz) * sx * sy) as usize); if *k != 0 { continue; } *k = 1;
                    let Some(c) = spot(x, z, x0, z0) else { continue }; let at = c + ((h as usize) << 8); let id = *IDS.get_unchecked(at); let mut v = *can.get_unchecked(id as usize & (IDS_MAX - 1)); if v == 0 || id < 2 { continue; }
                    for t in 0..targets { let q = v & 3; v >>= 2; if q == 0 || q == 2 && high(kind, t, id as i32, y) == 0 { continue; }
                        if lose > 0. && (lose >= 1. || float() < lose) && (air(x, y - 1, z, x0, z0) || air(x, y + 1, z, x0, z0) || air(x, y, z - 1, x0, z0) || air(x, y, z + 1, x0, z0) || air(x - 1, y, z, x0, z0) || air(x + 1, y, z, x0, z0)) { continue; }
                        let o = OUT[kind as usize * 4 + t as usize]; IDS[at] = o; LOG[count * 2] = at as u32; LOG[count * 2 + 1] = o as u32; count += 1; break; }
                } } }
    }
    count as i32
}

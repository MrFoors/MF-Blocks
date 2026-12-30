// Кто из мобов рядом — для толчков (LivingEntity.pushEntities) и поиска своих: вопрос «каждый с каждым», на ферме это десятки тысяч пар за тик. Прежний код — close() в body.ts, он же запасной.
// Пробовал перенести и сам шаг моба (столкновения, ступенька, опора): результат тот же до бита, но не быстрее — время уходит на обмен с JS (2026-12-30).
// Сборка: bash tools/body-wasm.sh
/// все мобы подряд: x, z; полширины
const MOBS: usize = 4096;
static mut SPOTS: [[f64; 2]; MOBS] = [[0.0; 2]; MOBS]; static mut WIDE: [f64; MOBS] = [0.0; MOBS]; static mut OUT: [u16; MOBS] = [0; MOBS];
#[no_mangle] pub extern "C" fn spots() -> *const f64 { &raw const SPOTS as *const f64 }
#[no_mangle] pub extern "C" fn wide() -> *const f64 { &raw const WIDE as *const f64 }
#[no_mangle] pub extern "C" fn out() -> *const u16 { &raw const OUT as *const u16 }
/// номера тех, до кого по x и по z не больше far (own = 0) или far и его полширины (own = 1), по порядку
#[no_mangle] pub extern "C" fn near(x: f64, z: f64, far: f64, own: f64, n: usize) -> usize {
    let (s, w, o) = unsafe { (&*(&raw const SPOTS), &*(&raw const WIDE), &mut *(&raw mut OUT)) }; let mut k = 0;
    for i in 0..n.min(MOBS) { let f = far + w[i] * own; o[k & (MOBS - 1)] = i as u16; k += ((s[i][0] - x).abs() <= f && (s[i][1] - z).abs() <= f) as usize; } k
}

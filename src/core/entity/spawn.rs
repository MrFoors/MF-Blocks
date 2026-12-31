// Появление мобов: перебор мест (NaturalSpawner.spawnForChunk) — тот же счёт, что в roam и spread (natural.ts), до бита: чанки вразброс, высота, стена, шаги стаи.
// Блоки читает прямо из мира (world/store.ts), случайное — своё. Кого и можно ли здесь — решает JS (probe): туда доходит одна попытка из пятнадцати.
// Правишь там — правь и здесь: разницу покажет tests/natural.test.ts. Сборка: bash tools/spawn-wasm.sh
#[link(wasm_import_module = "env")] extern "C" { /** верх столбца, когда запомненный не сошёлся */ fn top(x: i32, z: i32) -> i32; /** плотный ли номер */ fn wall(id: u32) -> u32; /** место стаи: g << 2 | новое место << 1 | новая стая; ответ: 1 — стаю бросить, 2 — место бросить, иначе размер стаи << 2 (0 — прежний) */ fn probe(g: i32, x: i32, y: i32, z: i32, d: f64) -> i32; }
/** живые куски 64×64 вокруг игрока, 32×32 */ static mut LIVE: [u8; 1024] = [0; 1024];
/** где лежат верхи столбцов этих кусков; 0 — спросить */ static mut TOPS: [u32; 1024] = [0; 1024]; /** сколько мобов группы ещё можно */ static mut NOW: [i32; 16] = [0; 16]; static mut LIST: [(i32, i32); 289] = [(0, 0); 289];
/** номер — плотный ли: 0 — не спрашивали, 1 — нет, 2 — да */ static mut WALL: [u8; 65536] = [0; 65536]; static mut SEED: u32 = 1;
#[no_mangle] pub extern "C" fn live() -> *const u8 { &raw const LIVE as *const u8 }
#[no_mangle] pub extern "C" fn tops() -> *const u32 { &raw const TOPS as *const u32 }
#[no_mangle] pub extern "C" fn now() -> *const i32 { &raw const NOW as *const i32 }
#[no_mangle] pub extern "C" fn seed() -> *const u32 { &raw const SEED }
/// xorshift32 — как wildDice в natural.ts
fn rnd() -> f64 { unsafe { let p = &raw mut SEED; let mut s = p.read_volatile(); s ^= s << 13; s ^= s >> 17; s ^= s << 5; p.write_volatile(s); s as f64 / 4294967296.0 } }
fn int(n: i32) -> i32 { (rnd() * n as f64).floor() as i32 }
const DIR: u32 = 16 << 20;
#[inline(always)] fn peek(at: u32, i: i32) -> u32 { unsafe { ((at + (i as u32) * 4) as *const u32).read_volatile() } }
#[inline(always)] fn toc(cx: i32, cz: i32) -> u32 { let d = DIR + (((cx & 63) << 6 | cz & 63) as u32) * 16; if peek(d, 0) as i32 == cx && peek(d, 1) as i32 == cz { peek(d, 2) } else { 0 } }
#[inline(always)] fn block(t: u32, x: i32, y: i32, z: i32) -> u16 { if t == 0 || y < -64 { return 0; } let l = peek(t, y + 64); if l == 0 { 0 } else { unsafe { ((l + (((z & 63) << 6 | x & 63) as u32) * 2) as *const u16).read_volatile() } } }
fn cell(cx: i32, cz: i32, ox: i32, oz: i32) -> usize { let (a, b) = ((cx >> 2) - ox, (cz >> 2) - oz); if a >= 0 && b >= 0 && a < 32 && b < 32 { (a * 32 + b) as usize } else { 1023 } }
fn lives(cx: i32, cz: i32, ox: i32, oz: i32) -> bool { unsafe { LIVE[cell(cx, cz, ox, oz)] != 0 } }
fn start(x: i32, z: i32, min: i32, ox: i32, oz: i32) -> i32 { unsafe { let t = toc(x >> 6, z >> 6); let p = TOPS[cell(x >> 4, z >> 4, ox, oz)]; let mut h = if p == 0 { top(x, z) } else { ((p + (((z & 63) << 6 | x & 63) as u32) * 2) as *const i16).read_volatile() as i32 };
  if p != 0 && !(block(t, x, h + 1, z) == 0 && (h < min || block(t, x, h, z) != 0)) { h = top(x, z); }
  let y = min + int(h + 1 - min + 1); if y < min + 1 { return -9999; } let id = block(t, x, y, z) as usize; let mut w = WALL[id]; if w == 0 { w = 1 + wall(id as u32) as u8; WALL[id] = w; } if w == 2 { -9999 } else { y } } }
#[no_mangle] pub extern "C" fn roam(px: f64, py: f64, pz: f64, range: i32, groups: i32, ox: i32, oz: i32, min: i32, home: i32, ax: f64, ay: f64, az: f64) { unsafe {
  let list = &mut *(&raw mut LIST); let (hx, hz) = (px.floor() as i32 >> 4, pz.floor() as i32 >> 4); let mut n = 0;
  for cx in hx - range..=hx + range { for cz in hz - range..=hz + range { let (a, b) = ((cx * 16 + 8) as f64 - px, (cz * 16 + 8) as f64 - pz); if a * a + b * b < 16384.0 && lives(cx, cz, ox, oz) { list[n] = (cx, cz); n += 1; } } }
  for i in (2..=n).rev() { list.swap(i - 1, int(i as i32) as usize); }
  for &(cx, cz) in &list[..n] { 'g: for g in 0..groups { if (&raw const NOW as *const i32).add(g as usize).read_volatile() <= 0 { continue; } let sx = cx * 16 + int(16); let sz = cz * 16 + int(16); let y = start(sx, sz, min, ox, oz); if y == -9999 { continue; } let mut fresh = 3;
    for _ in 0..3 { let (mut x, mut z) = (sx, sz); let mut max = ((rnd() * 4.0) as f32).ceil() as i32; let mut i = 0; let mut first = fresh;
      while i < max { i += 1; x += int(6); x -= int(6); z += int(6); z -= int(6); let (a, b, c) = (px - (x as f64 + 0.5), py - y as f64, pz - (z as f64 + 0.5)); let d = a * a + b * b + c * c; if d <= 576.0 { continue; }
        if home != 0 { let (a, b, c) = (ax - x as f64, ay + 0.5 - y as f64, az - z as f64); if a * a + b * b + c * c < 576.0 { continue; } } if (x >> 4 != sx >> 4 || z >> 4 != sz >> 4) && !lives(x >> 4, z >> 4, ox, oz) { continue; }
        let r = probe(g << 2 | first, x, y, z, d); first = 0; fresh = 1; if r & 3 == 2 { continue 'g; } if r & 3 == 1 { break; } if r > 3 { max = r >> 2; } } } } } } }

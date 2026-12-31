// Приход куска 64×64: распаковка слоёв (World.decode) и перебор клеток проснувшегося куска (Core.rouse) — там, где JS обходил полмиллиона клеток.
// Слои — в памяти мира (store.ts). Правишь там — правь и здесь: разницу покажет tests/chunk-fast.test.ts. Сборка: bash tools/chunk-wasm.sh
#![allow(static_mut_refs)]
/** слой отрезками: длина, номер в палитре куска… */ static mut RUNS: [u16; 8192] = [0; 8192];
/** палитра куска → палитра мира; тикает ли случайно */ static mut MAP: [u16; 65536] = [0; 65536]; static mut RT: [u8; 65536] = [0; 65536];
/** сколько клеток каждого номера палитры куска */ static mut NUM: [i32; 65536] = [0; 65536];
/** тикающих в слое по столбцам 16×16 */ static mut COLS: [i32; 16] = [0; 16];
/** чем занято состояние, по номеру палитры мира: младший байт — Core.kinds, старший — sortOf (grow.ts) */ static mut KIND: [u16; 65536] = [0; 65536];
const OUTS: usize = 1 << 17; /** найденное: 0…21 бит — место в куске и слой по порядку */ static mut OUT: [u32; OUTS] = [0; OUTS]; static mut SIZES: [u32; 4] = [0; 4]; /** слои в порядке куска */ static mut YS: [i32; 1024] = [0; 1024];
#[no_mangle] pub extern "C" fn at(i: i32) -> *const u8 { unsafe { match i { 0 => RUNS.as_ptr() as *const u8, 1 => MAP.as_ptr() as *const u8, 2 => RT.as_ptr(), 3 => NUM.as_ptr() as *const u8, 4 => COLS.as_ptr() as *const u8, 5 => KIND.as_ptr() as *const u8, 6 => OUT.as_ptr() as *const u8, 7 => SIZES.as_ptr() as *const u8, _ => YS.as_ptr() as *const u8 } } }
#[no_mangle] pub extern "C" fn blank(n: usize) { unsafe { NUM[..n].fill(0); } }
/// разложить слой в out (он пуст); ответ — сколько в нём блоков
#[no_mangle] pub extern "C" fn decode(len: usize, out: *mut u16) -> i32 { unsafe {
  let l = core::slice::from_raw_parts_mut(out, 4096); COLS = [0; 16]; let (mut i, mut n) = (0usize, 0i32);
  for r in RUNS[..len].chunks_exact(2) { let (k, q) = (r[0] as usize, r[1] as usize); let v = MAP[q]; let e = (i + k).min(4096);
    if v != 0 { l[i..e].fill(v); n += k as i32; NUM[q] += k as i32; if RT[q] != 0 { for c in i..e { COLS[c >> 10 << 2 | c >> 4 & 3] += 1; } } } i = e; }
  n } }
/// сколько в куске клеток каждого номера палитры мира (World.dropChunk: правленый кусок уходит — вычесть из счёта)
#[no_mangle] pub extern "C" fn tally(toc: *const u32, layers: usize) { unsafe { for k in 0..layers { let p = *toc.add((YS[k] + 64) as usize) as *const u16; if p.is_null() { continue; } for i in 0..4096 { NUM[*p.add(i) as usize] += 1; } } } }
#[inline(always)] fn apt(s: u32, o: u32) -> bool { s & 2 != 0 && (s & 64 != 0 || (s & 4 != 0) == (o & 16 != 0 && (s & 4 == 0 || o & 32 == 0))) }
/// клетки куска, которым есть что делать: лава, растения и земля, тикающие сами. toc — оглавление, first — скольким первым растениям смотреть вокруг (Grow.seed).
/// Списки лежат подряд: лава, растения «первые», остальные растения, тикающие; ответ — не поместилось ли
#[no_mangle] pub extern "C" fn scan(toc: *const u32, layers: usize, first: u32) -> i32 { unsafe {
  let mut at = 0usize; let zero = [0u16; 4096]; let get = |y: i32| -> *const u16 { if y < -64 || y > 1900 { return zero.as_ptr(); } let p = *toc.add((y + 64) as usize); if p == 0 { zero.as_ptr() } else { p as *const u16 } };
  // за три прохода — каждый список подряд; слои, где такого нет, второй раз не смотрим
  let mut has = [0u8; 1024];
  for k in 0..layers { let l = get(YS[k]); let mut a = 0u16; for i in 0..4096 { a |= KIND[*l.add(i) as usize]; } has[k] = a as u8; }
  for k in 0..layers { if has[k] & 1 == 0 { continue; } let l = get(YS[k]); for i in 0..4096 { if KIND[*l.add(i) as usize] & 1 != 0 { if at == OUTS { return 1; } OUT[at] = (k as u32) << 12 | i as u32; at += 1; } } } SIZES[0] = at as u32;
  let (mut seen, mut early) = (0u32, at);
  for k in 0..layers { if has[k] & 2 == 0 { continue; } let (l, u, d) = (get(YS[k]), get(YS[k] + 1), get(YS[k] - 1));
    for i in 0..4096 { let f = KIND[*l.add(i) as usize]; if f & 2 == 0 { continue; } let near = seen < first; seen += 1; let a = (f >> 8) as u32; let up = (KIND[*u.add(i) as usize] >> 8) as u32; let dn = (KIND[*d.add(i) as usize] >> 8) as u32;
      if a & 1 != 0 || apt(a, up) || apt(dn, a) || near && a & 8 != 0 { if at == OUTS { return 1; } OUT[at] = (k as u32) << 12 | i as u32; at += 1; } if near { early = at; } } }
  SIZES[1] = early as u32; SIZES[2] = at as u32;
  for k in 0..layers { if has[k] & 4 == 0 { continue; } let l = get(YS[k]); for i in 0..4096 { if KIND[*l.add(i) as usize] & 4 != 0 { if at == OUTS { return 1; } OUT[at] = (k as u32) << 12 | i as u32; at += 1; } } } SIZES[3] = at as u32; 0 } }

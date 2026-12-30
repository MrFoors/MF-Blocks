// Логотип и пейзаж главного меню — свои, рисуются на месте из квадратиков (картинок Minecraft здесь нет). Двигает слои сам браузер (CSS), страница при этом не работает
import './scenery.css';
const L: Record<string, string[]> = {
  M: ['#...#', '##.##', '#####', '#.#.#', '#...#', '#...#', '#...#'], F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'], '-': ['...', '...', '...', '###', '...', '...', '...'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'], L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'], O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'], K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'], S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
};
const rnd = (x: number, y: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const paper = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; return { c, box: (col: string, x: number, y: number, a = 1, b = 1) => { g.fillStyle = col; g.fillRect(x, y, a, b); } }; };
const mix = (a: number[], k: number) => `rgb(${a.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join()})`;

/** «MF-BLOCKS» из кубиков: трава сверху, ниже земля, под буквами — толщина */
export function logo() {
  const text = 'MF-BLOCKS', q = 8, cells: [number, number][] = []; let w = 0;
  for (const ch of text) { const rows = L[ch]; rows.forEach((r, y) => [...r].forEach((c, x) => c === '#' && cells.push([w + x, y]))); w += rows[0].length + 1; }
  const has = new Set(cells.map(String)), { c, box } = paper((w - 1) * q + 4, 7 * q + 10), X = (x: number) => 2 + x * q, Y = (y: number) => 2 + y * q;
  for (const [x, y] of cells) box('#0d0f12', X(x) - 2, Y(y) - 2, q + 4, q + 10); // обводка
  for (const [x, y] of cells) if (!has.has(`${x},${y + 1}`)) box(y ? '#3b2a1e' : '#2c5a26', X(x), Y(y) + q, q, 6); // толщина снизу
  for (const [x, y] of cells) for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
    const n = rnd(x * 4 + u, y * 4 + v), grass = y * 4 + v < 7 + Math.floor(rnd(x * 4 + u, 99) * 3); // трава свисает неровно
    box(mix(grass ? [118, 200, 92] : [156, 112, 78], .86 + n * .26), X(x) + u * 2, Y(y) + v * 2, 2, 2);
  }
  for (const [x, y] of cells) if (!has.has(`${x},${y - 1}`)) box('rgba(255,255,255,.35)', X(x), Y(y), q, 2);
  return c.toDataURL();
}

export type Layer = { url: string, w: number, h: number, /** секунд на свою ширину */ sec: number };
/** холмы с деревьями: слой повторяется по ширине без стыка — высота сложена из волн, которых в ширине целое число */
function hills(seed: number, w: number, h: number, base: number, amp: number, col: number[][], trees: number, sec: number): Layer {
  const { c, box } = paper(w, h), [grass, dirt, stone, leaf, trunk] = col, B = 4, n = w / B; // B — точек в блоке
  const top = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return Math.round(base + amp * (Math.sin(a * 2 + seed) * .5 + Math.sin(a * 5 + seed * 3) * .3 + Math.sin(a * 9 + seed * 7) * .2)); }); // в блоках от низа
  const block = (i: number, y: number, a: number[], salt: number) => { const X = ((i % n) + n) % n * B, Y = h - (y + 1) * B; for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) box(mix(a, .9 + rnd(((i % n) + n) % n * 2 + u + salt, y * 2 + v + seed * 50) * .2), X + u * 2, Y + v * 2, 2, 2); };
  for (let i = 0; i < n; i++) for (let y = 0; y <= top[i]; y++) { const d = top[i] - y; block(i, y, d === 0 ? grass : d < 4 ? dirt : stone, 0); if (!d) box(mix(grass, 1.18), i * B, h - (y + 1) * B, B, 1); }
  for (let i = 3, last = -9; i < n - 3; i++) if (rnd(i, seed * 91) < trees && i - last > 5) { last = i; const y = top[i], t = 4 + Math.floor(rnd(i, seed) * 3);
    for (let k = 1; k <= t; k++) block(i, y + k, trunk, 7);
    for (let a = -2; a <= 2; a++) for (let b = 0; b < 4; b++) if (Math.abs(a) < (b < 2 ? 3 : 2) && !(Math.abs(a) === 2 && rnd(i + a, b) < .35)) block(i + a, y + t - 1 + b, leaf, 31); }
  return { url: c.toDataURL(), w, h, sec };
}
function clouds(col: string): Layer {
  const w = 512, h = 60, { c, box } = paper(w, h);
  for (let i = 0; i < 9; i++) { const x = Math.floor(i * w / 9 + rnd(i, 5) * 20), y = Math.floor(rnd(i, 8) * 5) * 8, k = 3 + Math.floor(rnd(i, 2) * 3); box(col, x, y + 8, k * 8, 8); box(col, x + 8, y, (k - 2) * 8, 8); }
  return { url: c.toDataURL(), w, h, sec: 260 };
}
/** ночь — тёмная тема, день — светлая */
function scenery(night: boolean) {
  const d = (a: number[], k: number, to: number[]) => a.map((v, i) => v * k + to[i] * (1 - k)), sky = night ? [38, 48, 92] : [168, 206, 236], dim = night ? .42 : 1;
  const cols = (fog: number) => [[104, 176, 78], [134, 96, 67], [124, 124, 128], [62, 128, 52], [104, 80, 48]].map(a => d(a.map(v => v * dim), fog, sky));
  const { c, box } = paper(256, 160); if (night) for (let i = 0; i < 90; i++) box(`rgba(255,255,255,${.25 + rnd(i, 3) * .7})`, Math.floor(rnd(i, 1) * 256), Math.floor(rnd(i, 2) * 160));
  return {
    sky: night ? 'linear-gradient(#0b1026,#1d2752 55%,#3d4a7e)' : 'linear-gradient(#5b9be0,#a8ceec 60%,#e4eef2)', stars: night ? c.toDataURL() : '', sun: night ? '#e9ecf5' : '#fff4b8',
    layers: [clouds(night ? 'rgba(150,164,210,.22)' : 'rgba(255,255,255,.85)'), hills(1, 512, 120, 19, 7, cols(.35), .05, 220), hills(4, 512, 120, 11, 6, cols(.68), .13, 130), hills(9, 512, 120, 4, 4, cols(1), .16, 75)],
  };
}
const made = new Map<boolean, ReturnType<typeof scenery>>();
/** нарисовать пейзаж в элементе с классом scn */
export function paint(bg: HTMLElement, night: boolean) {
  let art = made.get(night); if (!art) made.set(night, art = scenery(night)); const D = devicePixelRatio || 1, c = Math.max(2, Math.round(innerHeight / 210 * D) / D); bg.style.setProperty('--c', String(c)); bg.style.background = art.sky;
  bg.innerHTML = (art.stars ? `<i class="stars" style="background:url(${art.stars}) 0 0/${256 * c}px ${160 * c}px"></i>` : '') + `<i class="sun" style="background:${art.sun};color:${art.sun}"></i>`
    + art.layers.map((l, i) => `<i class="ly" style="${i ? 'bottom:0' : 'top:7%'};width:calc(100% + ${l.w * c}px);height:${l.h * c}px;background:url(${l.url}) 0 0/${l.w * c}px ${l.h * c}px repeat-x;--go:${-l.w * c}px;animation-duration:${l.sec}s"></i>`).join('');
}

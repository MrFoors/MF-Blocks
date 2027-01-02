// Что видно от камеры: во что попал луч — то обязано быть видимым; глухое под землёй — нет
import test from 'node:test';
import assert from 'node:assert/strict';
import { links, OPEN, Sight } from '../src/core/world/sight.ts';

let seed = 5; const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n, real = () => rnd(1e6) / 1e6;
const NX = 14, NY = 12, NZ = 14, X = NX * 16, Y = NY * 8, Z = NZ * 16; // в клетках и блоках
function grid(solid: (x: number, y: number, z: number) => boolean) {
  const b = new Uint8Array(X * Y * Z); for (let y = 0; y < Y; y++) for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) if (solid(x, y, z)) b[(y * Z + z) * X + x] = 1;
  const s = new Sight(); s.size([-1, -1, -1], [NX, NY, NZ]);
  for (let cy = 0; cy < NY; cy++) for (let cz = 0; cz < NZ; cz++) for (let cx = 0; cx < NX; cx++) { const d = new Uint8Array(2048); let n = 0; for (let i = 0; i < 2048; i++) if (d[i] = b[((cy * 8 + (i >> 8)) * Z + cz * 16 + (i >> 4 & 15)) * X + cx * 16 + (i & 15)]) n++; s.set(cx, cy, cz, links(d, n)); }
  return { b, s, at: (x: number, y: number, z: number) => x < 0 || y < 0 || z < 0 || x >= X || y >= Y || z >= Z ? 0 : b[(y * Z + z) * X + x] };
}
/** луч по клеткам блоков: куда попал */
function ray(at: (x: number, y: number, z: number) => number, p: number[], d: number[]) {
  const c = p.map(Math.floor), st = d.map(Math.sign), dt = d.map(v => Math.abs(1 / v)), t = c.map((v, i) => (st[i] > 0 ? v + 1 - p[i] : p[i] - v) * dt[i]);
  for (let n = 0; n < 500; n++) { const i = t[0] < t[1] ? t[0] < t[2] ? 0 : 2 : t[1] < t[2] ? 1 : 2; c[i] += st[i]; t[i] += dt[i]; if (at(c[0], c[1], c[2])) return c; } return null;
}
function shoot(g: ReturnType<typeof grid>, eyes: number, rays: number, note: string) {
  let hits = 0, seenN = 0, all = 0;
  for (let e = 0; e < eyes; e++) {
    const p = [real() * (X + 40) - 20, real() * (Y + 40) - 20, real() * (Z + 40) - 20]; if (g.at(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]))) continue;
    g.s.look(Math.floor(p[0] / 16), Math.floor(p[1] / 8), Math.floor(p[2] / 16));
    for (let r = 0; r < rays; r++) { const to = [real() * X, real() * Y, real() * Z], h = ray(g.at, p, to.map((v, i) => v - p[i])); if (!h) continue; hits++;
      assert.ok(g.s.sees(h[0] >> 4, h[1] >> 3, h[2] >> 4), `${note}: из ${p.map(v => v.toFixed(1))} виден блок ${h}, а клетка спрятана`); }
    for (let y = 0; y < NY; y++) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) { all++; if (g.s.sees(x, y, z)) seenN++; }
  }
  return { hits, part: seenN / all };
}
test('видно всё, во что попадает луч', () => {
  const holes = Array.from({ length: 260 }, () => [rnd(X), rnd(Y), rnd(Z), 3 + rnd(9)]), cave = (x: number, y: number, z: number) => holes.some(h => (x - h[0]) ** 2 + (y - h[1]) ** 2 + (z - h[2]) ** 2 < h[3] ** 2);
  const walls = (x: number, y: number, z: number) => (x % 11 === 0 || z % 13 === 0 || y % 9 === 0) && !((x * 7 + y * 3 + z * 5) % 29 === 0);
  const hill = (x: number, z: number) => 60 + 14 * Math.sin(x / 23) * Math.cos(z / 19) + 5 * Math.sin(x / 7 + z / 9);
  for (const [n, f] of [['холмы с пещерами', (x: number, y: number, z: number) => y < hill(x, z) && !cave(x, y, z)], ['пещеры', (x: number, y: number, z: number) => !cave(x, y, z)], ['комнаты с щелями', walls], ['шум', () => rnd(100) < 62], ['редкий шум', () => rnd(100) < 20]] as [string, (x: number, y: number, z: number) => boolean][]) { const r = shoot(grid(f), 150, 1500, n); assert.ok(r.hits > 1000); console.log(n, 'попаданий', r.hits, 'видно клеток', Math.round(r.part * 100) + '%'); }
});
test('пещера под сплошной землёй сверху не видна', () => {
  const g = grid((x, y, z) => y < 34 && !(y > 4 && y < 12 && x > 4 && x < 70 && z > 4 && z < 70)); g.s.look(2, 5, 2); assert.ok(g.s.sees(1, 4, 1)); assert.ok(!g.s.sees(2, 0, 2)); assert.ok(!g.s.sees(2, 1, 2));
  g.s.look(2, 1, 2); assert.ok(g.s.sees(3, 1, 3)); assert.ok(!g.s.sees(2, 4, 2)); assert.equal(links(new Uint8Array(2048), 0), OPEN); assert.equal(links(new Uint8Array(2048).fill(1), 2048), 0);
});
test('моб за стеной: коробка по клеткам', () => {
  const g = grid((x, y, z) => y < 34 && !(y > 4 && y < 12 && x > 4 && x < 70 && z > 4 && z < 70)); g.s.look(2, 5, 2);
  assert.ok(!g.s.seesBox([2, 0, 2], [2, 1, 2]), 'в пещере'); assert.ok(g.s.seesBox([1, 4, 1], [1, 5, 1]), 'на земле'); assert.ok(g.s.seesBox([2, 99, 2], [2, 99, 2]), 'над сеткой');
});
test('карта и клетка прежние — обход не повторяется, а сменились — ответ как у новой карты', () => {
  const mk = () => { const s = new Sight(); s.size([0, 0, 0], [9, 9, 9]); return s; }, s = mk(), put = new Map<number, number>();
  for (let n = 0; n < 60; n++) {
    const i = rnd(1000), v = rnd(3) ? 0 : OPEN, moved = (put.get(i) ?? OPEN) !== v; put.set(i, v); s.set(i % 10, Math.floor(i / 100), Math.floor(i / 10) % 10, v); const at: [number, number, number] = [5, 5, 5];
    assert.equal(s.look(...at), moved || !n); assert.equal(s.look(...at), false); const f = mk(); for (const [j, w] of put) f.set(j % 10, Math.floor(j / 100), Math.floor(j / 10) % 10, w); f.look(...at);
    for (let j = 0; j < 1000; j++) assert.equal(s.sees(j % 10, Math.floor(j / 100), Math.floor(j / 10) % 10), f.sees(j % 10, Math.floor(j / 100), Math.floor(j / 10) % 10));
  }
  assert.equal(s.look(1, 1, 1), true); assert.equal(s.look(5, 5, 5), true);
});
test('обход порциями — тот же ответ, а до конца видно прежнее', () => {
  const A = 40, B = 24, one = new Sight(), many = new Sight(); for (const s of [one, many]) s.size([0, 0, 0], [A - 1, B - 1, A - 1]); const all = (s: Sight) => { let o = ''; for (let y = 0; y < B; y++) for (let z = 0; z < A; z++) for (let x = 0; x < A; x++) o += +s.sees(x, y, z); return o; };
  for (let r = 0; r < 8; r++) { for (let i = 0; i < 9000; i++) { const p: [number, number, number, number] = [rnd(A), rnd(B), rnd(A), rnd(3) ? rnd(OPEN) : 0]; one.set(...p); many.set(...p); } const at: [number, number, number] = [rnd(A), rnd(B), rnd(A)], was = all(many); one.look(...at); assert.ok(many.begin(...at)); let n = 0;
    while (!many.step(700)) { n++; assert.ok(many.busy); if (n === 1) assert.equal(all(many), was); } assert.ok(!many.busy); assert.equal(all(many), all(one)); assert.equal(many.begin(...at), false); }
});

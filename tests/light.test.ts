// Счёт света: правка по месту даёт то же, что счёт всего мира заново, а числа — те же, что у прямого счёта по правилам игры
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/core/world/world.ts';
import { Light } from '../src/core/world/light.ts';
import { damp, emits, occludes } from '../src/core/world/support.ts';

const S = ['minecraft:stone', 'minecraft:torch', 'minecraft:glass', 'minecraft:oak_leaves[distance=1,persistent=true,waterlogged=false]', 'minecraft:water[level=0]', 'minecraft:glowstone',
  'minecraft:stone_slab[type=bottom,waterlogged=false]', 'minecraft:stone_slab[type=top,waterlogged=false]', 'minecraft:stone_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]', 'minecraft:stone'];
const BACK = { east: 'west', west: 'east', up: 'down', down: 'up', south: 'north', north: 'south' };
let seed = 7; const rnd = (n: number) => (seed = seed * 16807 % 2147483647) % n;
const box = [14, 18, 14], at = () => [56 + rnd(box[0]), rnd(box[1]), 58 + rnd(box[2])] as [number, number, number]; // на стыке четырёх кусков

function same(a: Light, b: Light, note: string) {
  for (let x = 30; x < 100; x++) for (let z = 30; z < 100; z++) for (let y = 0; y < 36; y++) { const p = a.at(x, y, z), q = b.at(x, y, z); if (p !== q) assert.fail(`${note}: ${x},${y},${z} правкой ${p >> 4}/${p & 15}, заново ${q >> 4}/${q & 15}`); }
}
test('свет: правка = счёт заново', () => {
  const w = new World(); for (let i = 0; i < 900; i++) { const [x, y, z] = at(); w.set(`${x},${y},${z}`, S[rnd(S.length)]); }
  const a = new Light(w); a.full();
  for (let r = 0; r < 120; r++) {
    const cells = Array.from({ length: 1 + rnd(r % 3 ? 3 : 40) }, at);
    for (const [x, y, z] of cells) rnd(2) ? w.delete(`${x},${y},${z}`) : w.set(`${x},${y},${z}`, S[rnd(S.length)]);
    a.update(cells); const b = new Light(w); b.full(); same(a, b, 'правка ' + r);
  }
});
// прежний поиск для мобов (support.lightLevel) эталоном не годится: под листвой не убавлял свет на каждой клетке вниз, а клетку, к которой первый путь закрыт ступенькой, пропускал
test('свет: как прямой счёт по правилам игры', () => {
  const w = new World(); for (let i = 0; i < 1100; i++) { const [x, y, z] = at(); w.set(`${x},${y},${z}`, S[rnd(S.length)]); }
  const a = new Light(w); a.full();
  const X0 = 50, Z0 = 52, W = 26, H = 26, D = [[1, 0, 0, 'east'], [-1, 0, 0, 'west'], [0, 1, 0, 'up'], [0, -1, 0, 'down'], [0, 0, 1, 'south'], [0, 0, -1, 'north']] as const;
  const st = (x: number, y: number, z: number) => w.at(x, y, z), key = (x: number, y: number, z: number) => (y * W + z - Z0) * W + x - X0;
  for (const sky of [true, false]) {
    const v = new Uint8Array(W * W * H);
    for (let x = X0; x < X0 + W; x++) for (let z = Z0; z < Z0 + W; z++) for (let y = H - 1, open = sky; y >= 0; y--) {
      if (open && (damp(st(x, y, z)) || occludes(st(x, y + 1, z), st(x, y, z), 'down'))) open = false; v[key(x, y, z)] = sky ? open ? 15 : 0 : emits(st(x, y, z)); }
    for (let more = true; more;) { more = false;
      for (let y = 0; y < H; y++) for (let z = Z0 + 1; z < Z0 + W - 1; z++) for (let x = X0 + 1; x < X0 + W - 1; x++) { const k = key(x, y, z), me = st(x, y, z), g = Math.max(1, damp(me)); if (g >= 15) continue;
        for (const [dx, dy, dz, dir] of D) { if (y + dy < 0 || y + dy >= H) continue; const n = v[key(x + dx, y + dy, z + dz)] - g; if (n > v[k] && !occludes(st(x + dx, y + dy, z + dz), me, BACK[dir])) { v[k] = n; more = true; } } } }
    for (let y = 0; y < 20; y++) for (let z = 56; z < 74; z++) for (let x = 54; x < 72; x++) { const p = a.at(x, y, z); assert.equal(sky ? p >> 4 : p & 15, v[key(x, y, z)], `${sky ? 'небо' : 'блоки'} ${x},${y},${z} ${st(x, y, z)}`); }
  }
});
// мир с дном −64 сам сообщает о правках (World.lit); номера высот — от дна
test('свет: мир с дном −64, правки через мир', () => {
  const w = new World(); w.min = -64; w.max = 319; const a = new Light(w); w.lit = a; const up = ([x, y, z]: number[]) => `${x},${y - 64},${z}`;
  for (let i = 0; i < 900; i++) w.set(up(at()), S[rnd(S.length)]); assert.equal(a.at(60, -65, 60), 0); assert.equal(a.at(60, 300, 60) >> 4, 15);
  for (let r = 0; r < 25; r++) {
    for (let j = 0; j < 12; j++) rnd(2) ? w.delete(up(at())) : w.set(up(at()), S[rnd(S.length)]);
    const b = new Light(w); for (let x = 40; x < 86; x++) for (let z = 42; z < 88; z++) for (let y = -64; y < -30; y++) assert.equal(a.at(x, y, z), b.at(x, y, z), `${r}: ${x},${y},${z}`);
  }
});

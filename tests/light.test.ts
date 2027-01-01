// Счёт света: правка по месту даёт то же, что счёт всего мира заново, а числа — те же, что у прямого счёта по правилам игры
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { World, ck } from '../src/core/world/world.ts';
import { Light, LightCopy } from '../src/core/world/light.ts';
import { lightmap, type Glow } from '../src/core/world/lightmap.ts';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { FLAG, info } from '../src/core/world/game.ts';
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
// второй счёт — прямо по правилам игры, медленный: сверяет быстрый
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
// запись самой игры (MF-GameDump, LightDump): случайные постройки и правки — свет каждой клетки
const REC = new URL('../data/game/26.3/light.json', import.meta.url);
test('свет: как в записи игры', { skip: !existsSync(REC) }, () => {
  const { w: W, h: H, scenes } = JSON.parse(readFileSync(REC, 'utf8')); let bad = 0, n = 0; const seen: string[] = [];
  for (const s of scenes) {
    const w = new World(), l = new Light(w), P = (i: number) => [i % W - W / 2, 1 + Math.floor(i / (W * W)), Math.floor(i / W) % W - W / 2] as const, put = (i: number, id: number) => { const [x, y, z] = P(i); w.setId(x, y, z, w.id(s.pal[id])); };
    for (let x = -W / 2 - 18; x < W / 2 + 18; x++) for (let z = -W / 2 - 18; z < W / 2 + 18; z++) w.setId(x, 0, z, w.id('minecraft:stone'));
    s.blocks.forEach((id: number, i: number) => put(i, id)); w.lit = l;
    const cmp = (rec: string, note: string) => { for (let i = 0; i < W * W * H; i++) { const [x, y, z] = P(i), g = parseInt(rec.slice(i * 2, i * 2 + 2), 16), o = l.at(x, y, z); n++; if (g !== o) { bad++; if (seen.length < 12) seen.push(`${s.name}, ${note}: ${x},${y},${z} ${w.at(x, y, z) ?? 'воздух'} игра ${g >> 4}/${g & 15}, у нас ${o >> 4}/${o & 15}`); } } };
    cmp(s.light, 'сразу'); s.steps.forEach((q: any, j: number) => { for (const [i, id] of q.cells) put(i, id); cmp(q.light, 'правка ' + j); });
  }
  assert.equal(bad, 0, `расхождений ${bad} из ${n}\n` + seen.join('\n'));
});
// ядро присылает свет: сразу весь, потом только сменившееся; копия у картинки — та же, что счёт заново
test('свет: ядро → копия у картинки', () => {
  const evs: any[] = [], c = new Core({ boxes: s => collisionOf(s) ?? null, full: s => !!((info(s)?.flags ?? FLAG.conductor) & FLAG.conductor), variants: () => new Map(), random: Math.random } as any, e => evs.push(structuredClone(e)));
  const w = new World(); for (let i = 0; i < 600; i++) { const [x, y, z] = at(); w.set(`${x},${y},${z}`, S[rnd(2) ? 0 : 2]); }
  c.handle({ t: 'load', world: w.dump() }); assert.ok(!evs.some(e => e.t === 'light')); c.handle({ t: 'light', on: true });
  const copy = new LightCopy(), check = (note: string) => { const l = evs.splice(0).filter(e => e.t === 'light'); l.forEach(e => copy.apply(e)); const b = new Light(c.world); for (let x = 40; x < 90; x++) for (let z = 40; z < 90; z++) for (let y = -1; y < 40; y++) assert.equal(copy.at(x, y, z), b.at(x, y, z), `${note}: ${x},${y},${z}`); return l; };
  assert.equal(check('сразу')[0].all, true);
  for (let r = 0; r < 12; r++) { c.handle({ t: 'edit', raw: true, cells: Array.from({ length: 8 }, () => [at().join(), rnd(2) ? null : S[rnd(2) ? 0 : 5]] as [string, string | null]) }); assert.ok(check('правка ' + r).every(e => !e.all)); }
  c.handle({ t: 'undo' }); check('отмена'); c.handle({ t: 'light', on: false }); c.handle({ t: 'edit', cells: [['60,30,60', 'minecraft:glowstone']] }); assert.ok(!evs.some(e => e.t === 'light')); c.stop();
});
// бесконечный мир: куски приходят и уходят вперемешку с правками — то же, что счёт заново; лишние куски не копятся
for (const endless of [false, true]) test('свет: куски приходят и уходят' + (endless ? ', бесконечный мир' : ''), () => {
  const src = new World(), P = ['minecraft:stone', ...S]; for (let i = 0; i < 9000; i++) src.set(`${rnd(192) - 64},${rnd(14)},${rnd(192) - 64}`, P[rnd(P.length)]);
  for (let x = -40; x < 100; x++) for (let z = -40; z < 100; z++) if ((x * z + x) % 11) src.set(`${x},15,${z}`, 'minecraft:stone'); // крыша с дырами
  const d = src.dump(), w = new World(), l = new Light(w); w.endless = endless; w.lit = l; l.watch = true; const copy = new LightCopy(); l.settle();
  const check = (note: string) => { const m = l.take(); if (m) copy.apply(m); const b = new Light(w); b.full(); const near = (x: number, z: number) => (endless ? [[0, 0]] : [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]).some(([p, q]) => w.chunks.has(ck((x >> 6) + p, (z >> 6) + q))); for (let x = -80; x < 144; x++) for (let z = -80; z < 144; z++) if (near(x, z)) for (let y = 0; y < 32; y++) { const g = b.at(x, y, z), a = l.at(x, y, z), c = copy.at(x, y, z); if (a !== g || c !== g) assert.fail(`${note}: ${x},${y},${z} куском ${a}, у картинки ${c}, заново ${g}`); } };
  w.putChunk(d.pal, d.c[0]); check('первый');
  for (let r = 0; r < 24; r++) {
    for (let j = 0; j <= rnd(3); j++) { const c = d.c[rnd(d.c.length)]; rnd(3) ? w.putChunk(d.pal, c) : w.dropChunk(ck(c[0], c[1])); }
    for (let j = 0; j < rnd(6); j++) w.set(`${rnd(192) - 64},${rnd(14)},${rnd(192) - 64}`, S[rnd(S.length)]);
    check('шаг ' + r);
  }
  for (const k of [...w.chunks.keys()]) w.dropChunk(k); l.settle(); assert.equal(l.chunks.size, 0);
});
test('свет: таблица цветов — полдень, полночь, факел', () => {
  const day: Glow = { sky: [1, 1, 1], k: 1, sun: 1, dim: [10, 10, 10].map(v => v / 255), dark: 0, boss: 0, bright: .5 }, at = (g: Glow, s: number, b: number) => [...lightmap(g, new Uint8Array(1024)).slice((s * 16 + b) * 4, (s * 16 + b) * 4 + 4)];
  assert.deepEqual(at(day, 15, 0).slice(0, 3), [255, 255, 255]); assert.equal(at({ ...day, sun: 0 }, 15, 0)[3], 0); assert.equal(at(day, 0, 14)[3], 0); // в пещере солнца нет
  const n = at({ ...day, sky: [122 / 255, 122 / 255, 1], k: .24, sun: 0 }, 15, 0), t = at(day, 0, 7), z = at(day, 0, 0); assert.ok(n[2] > n[0] && n[2] < 150, 'ночь синяя ' + n); assert.ok(t[0] > t[1] && t[1] > t[2], 'факел тёплый ' + t); assert.ok(z[0] > 0 && z[0] < 30, 'темнота ' + z);
});
test('свет: за краем бесконечного мира темно, у редактора — небо', () => {
  for (const endless of [false, true]) { const w = new World(); w.endless = endless; const d = new World(); for (let x = 0; x < 64; x++) for (let z = 0; z < 64; z++) { d.set(`${x},0,${z}`, 'minecraft:stone'); d.set(`${x},4,${z}`, 'minecraft:stone'); } const q = d.dump(); w.putChunk(q.pal, q.c[0]); const l = new Light(w); assert.equal(l.at(0, 2, 30) >> 4, endless ? 0 : 14); assert.equal(l.at(30, 5, 30) >> 4, 15); }
});
test('свет: глухой блок сломан — догадка до ответа ядра', async () => {
  const { LightCopy } = await import('../src/core/world/light.ts'); const c = new LightCopy(), layers = (...v: number[]) => { const b = new Uint8Array(4096 * v.length); v.forEach((q, i) => b.fill(q, i * 4096, i * 4096 + 4096)); return b; };
  c.apply({ all: true, min: 0, list: [[0, 0, 4, -1, 0], [0, 0, 5, -1, -1], [0, 0, 6, -1, 4096]], bytes: layers(0, 0x5a) });
  c.open(8, 5, 8); assert.equal(c.at(8, 5, 8), 0x49); // сверху небо 5 и факел 10 — на 1 слабее
  c.apply({ all: false, min: 0, list: [[0, 0, 6, -1, 0]], bytes: layers(0xf0) }); c.open(9, 5, 9); assert.equal(c.at(9, 5, 9) >> 4, 15); // открытое небо сверху — без потери
});

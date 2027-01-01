// Проверка: npm test — карта. Сцену tests/scenes/map-draw.json записала сама игра (MF-GameDump, "chart"): какие точки поменялись за каждый тик и какие метки; здесь то же рисует core/world/charts.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX, draw, flagAt, fresh, inkOf, locked, marks, scaled, toggle, type Chart, type Land } from '../src/core/world/charts.ts';
import { World } from '../src/core/world/world.ts';
import { atlas } from '../src/core/world/specials.ts';
import { Cartography } from '../src/core/player/cartography.ts';
import { Inv } from '../src/core/player/inventory.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')), land = (w: World): Land => ({ min: w.min, top: (x, z) => w.top(x, z), id: (x, y, z) => w.idAt(x, y, z), ink: i => inkOf(w.pal[i]) });
test('карта в руке: точки и метки — тик в тик как в игре', () => {
  const sc = read('scenes/map-draw.json'), rec = read('../data/game/26.3/scenes/map-draw.json'), w = new World(), [ax, , az, bx] = sc.area, bz = 34 /* последний ряд с полом: дальше в записи — плоский мир далеко внизу */; w.min = -64; w.max = 319;
  for (const [x, y, z, s] of rec.start) w.set(`${x},${y},${z}`, s); const names: Record<string, string> = Object.fromEntries(sc.setup.filter((s: any[]) => s.length === 5).map((s: any[]) => [s.slice(0, 3).join(), /"(.+)"/.exec(s[4])![1]]));
  const flag = (k: string) => flagAt(k, w.get(k), { CustomName: names[k] }), byT = new Map(rec.chart.map((c: any[]) => [c[0], c])); let m: Chart | null = null, step = 0, at: any[] = [], was = '', points = 0;
  for (let t = 1; t <= sc.ticks; t++) {
    // изменения мира — раньше карты; действия — ещё раньше
    for (const a of sc.actions) if (a[0] === t) { if (a[1] === 'chart') { at = a; if (a.length > 6) { m = fresh(Math.floor(a[2]), Math.floor(a[4]), a[6]); step = 0; was = ''; } } if (a[1] === 'flag') { const f = flag(a.slice(2, 5).join()); if (f) toggle(m!, f); } }
    for (const [x, y, z, s] of rec.ticks[t - 1]) { const k = `${x},${y},${z}`; if (s) w.set(k, s); else w.delete(k); } const c = byT.get(t) as any[]; if (!c) continue;
    assert.deepEqual([m!.x, m!.z], [c[1], c[2]], `тик ${t}: середина`); const s = 1 << m!.k, gone: string[] = [];
    const got = draw(m!, land(w), at[2], at[4], ++step, (x, z) => { for (const f of m!.flags) { const p = f.k.split(',').map(Number); if (p[0] === x && p[2] === z && JSON.stringify(flag(f.k)) !== JSON.stringify(f)) gone.push(f.k); } });
    m!.flags = m!.flags.filter(f => !gone.includes(f.k)); // над рамкой сцены — всё, что целиком в ней и чей верхний сосед — тоже
    const mine = got.filter(i => { const x = m!.x + ((i & 127) - 64) * s, z = m!.z + ((i >> 7) - 64) * s; return x >= ax && x + s - 1 <= bx && z - s >= az && z + s - 1 <= bz; }).sort((p, q) => p - q).map(i => [i & 127, i >> 7, m!.c[i]]);
    const want: number[][] = []; for (let i = 0; i < c[3].length; i += 3) if (m!.z + (c[3][i + 1] - 64) * s + s - 1 <= bz) want.push(c[3].slice(i, i + 3)); points += want.length; assert.deepEqual(mine, want, `тик ${t}: точки`);
    const l = marks(m!, { x: at[2], z: at[4], yaw: at[5] }).map(q => [q.type, q.x, q.y, q.rot, q.name ?? ''].join()).sort().join(' '); if (c[4]) was = c[4].map((q: any[]) => [String(q[0]).replace(/^banner_(\w+)$/, '$1_banner'), ...q.slice(1)].join()).sort().join(' '); assert.equal(l, was, `тик ${t}: метки`);
  }
  assert.ok(points > 2000, 'точек ' + points);
});
test('карта в Незере: рябь вместо земли, вдвое ближе, метки вертятся', () => {
  const sc = read('scenes/nether-map.json'), rec = read('../data/game/26.3/scenes/nether-map.json'), g: Land = { min: 0, top: () => 99, id: () => 1, ink: () => 1, roof: true }; let m: Chart = fresh(0, 0), step = 0, at: any[] = [], points = 0; const byT = new Map<number, any>(rec.chart.map((c: any[]) => [c[0], c])), spins: [number, number][] = [];
  for (let t = 1; t <= sc.ticks; t++) {
    for (const a of sc.actions) if (a[0] === t) { if (a[1] === 'chart') { at = a; if (a.length > 6) { m = fresh(Math.floor(a[2]), Math.floor(a[4]), a[6]); step = 0; } } else toggle(m, { k: a.slice(2, 5).join(), color: 'red' }); }
    const c = byT.get(t); if (!c) continue; assert.deepEqual([m.x, m.z], [c[1], c[2]]); const q = 1 << m.k, [ax, , az, bx, , bz] = sc.area, got = draw(m, g, at[2], at[4], ++step).filter(i => { const x = m.x + ((i & 127) - 64) * q, z = m.z + ((i >> 7) - 64) * q; return x >= ax && x + q - 1 <= bx && z - q >= az && z + q - 1 <= bz; }).sort((p, q) => p - q).map(i => [i & 127, i >> 7, m.c[i]]), want: number[][] = []; for (let i = 0; i < c[3].length; i += 3) want.push(c[3].slice(i, i + 3));
    points += want.length; { const i = want.findIndex((w, n) => String(w) !== String(got[n])); assert.ok(i < 0 && got.length === want.length, `тик ${t}: точек ${got.length} и ${want.length}, первая не та: ${got[i]} вместо ${want[i]}`); } const me = c[4]?.find((q: any[]) => /^player/.test(q[0])); if (me) { const mine = marks(m, { x: at[2], z: at[4], yaw: at[5] }, {}, [], 0)[0]; assert.deepEqual([mine.type, mine.x, mine.y], me.slice(0, 3)); spins.push([t, me[3]]); }
  }
  assert.ok(points > 2000); assert.ok(spins.length > 5);
  assert.ok(new Set(spins.map(q => q[1])).size > 3, 'вертится'); for (const [t, r] of spins) assert.equal(marks(m, { x: m.x, z: m.z, yaw: 0 }, {}, [], rec.clock + t)[0].rot, r, 'поворот, тик ' + t);
});
test('карта: сетка, увеличение, запирание, край', () => {
  const m = fresh(63, -65); assert.deepEqual([m.x, m.z], [0, -128]); assert.deepEqual([scaled(m).x, scaled(m).z, scaled(m).k], [64, -192, 1]); let b = m; for (let i = 0; i < 6; i++) b = scaled(b); assert.equal(b.k, MAX);
  m.c[5] = 7; const l = locked(m); m.c[5] = 0; assert.ok(l.lock && l.c[5] === 7); assert.deepEqual(marks(m, { x: 100, z: -128, yaw: 0 }).map(q => q.type), ['player_off_map']); assert.deepEqual(marks(m, { x: 900, z: 0, yaw: 0 }), []); assert.equal(marks({ ...m, far: true }, { x: 900, z: 0, yaw: 0 })[0].type, 'player_off_limits');
  { const a = fresh(0, 0), b = fresh(0, 0), g: Land = { min: 0, top: () => 5, id: () => 1, ink: () => 1 }; for (let s = 1; s <= 16; s++) { draw(a, g, 0, 0, s); assert.ok(draw(b, g, 0, 0, s, undefined, 24).length <= 24 * 128); } assert.deepEqual(a.c, b.c, 'по частям — та же картинка'); }
  const w = new World(); w.endless = true; assert.deepEqual(draw(m, { ...land(w), top: () => null }, 0, -128, 1), [], 'куска нет — точки прежние');
});
test('стол картографа', () => {
  atlas.scale = () => 0; const map = (n = 1, c = {}) => ({ id: 'minecraft:filled_map', count: n, components: { 'minecraft:map_id': 3, ...c } }), it = (id: string) => ({ id: 'minecraft:' + id, count: 2 }); let lock = false; const t = new Cartography(new Inv(), () => { }, () => lock, () => { });
  t.input = [map(), it('paper')]; assert.deepEqual(t.result, map(1, { 'minecraft:map_post_processing': 'scale' })); t.input = [map(), it('glass_pane')]; assert.deepEqual(t.result, map(1, { 'minecraft:map_post_processing': 'lock' })); t.input = [map(), it('map')]; assert.deepEqual(t.result, map(2));
  lock = true; assert.deepEqual(t.result, map(2)); t.input = [map(), it('paper')]; assert.equal(t.result, null); lock = false; atlas.scale = () => 4; assert.equal(t.result, null); atlas.scale = () => null;
});

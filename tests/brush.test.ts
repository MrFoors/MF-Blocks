// Проверка: npm test — формы, смесь, рельеф (поднять/опустить/сгладить/выровнять), пути
import { PRESETS, fixBrush, shapeCells, pick, terrainStamp, surface, path, disk, riverDepth, offset, type W } from '../src/engine/brush.ts';

const fail = (...m) => { console.error('FAIL', ...m); process.exit(1); };
const P = (id: string) => ({ ...PRESETS.find(p => p.id === id)! });

// формы: шар 5 — 81 клетка (как в игре), куб 3 — 27, цилиндр 5×3 — круг 21 × 3; шум съедает край, но центр остаётся
const ball = { ...P('ball'), size: 5 };
if (shapeCells(ball, 0, 0, 0).length !== 81) fail('шар', shapeCells(ball, 0, 0, 0).length);
if (shapeCells({ ...ball, shape: 'cube', size: 3 }, 0, 0, 0).length !== 27) fail('куб');
if (shapeCells({ ...ball, shape: 'cylinder', size: 5, height: 3 }, 0, 0, 0).length !== 63) fail('цилиндр', shapeCells({ ...ball, shape: 'cylinder', size: 5, height: 3 }, 0, 0, 0).length);
const rough = shapeCells({ ...ball, size: 9, noise: 1 }, 0, 0, 0).length, full = shapeCells({ ...ball, size: 9 }, 0, 0, 0).length;
if (!(rough < full && rough > full / 4) || !shapeCells({ ...ball, size: 9, noise: 1 }, 0, 0, 0).some(c => c.join() === '0,0,0')) fail('рваный край', rough, full);

// смесь: веса 3:1 — примерно 75% / 25%
const mix: [string, number][] = [['stone', 3], ['andesite', 1]]; let st = 0; for (let i = 0; i < 1000; i++) if (pick(mix, i / 1000) === 'stone') st++;
if (st !== 750) fail('смесь', st);

// старая кисть (shape: wave) становится путём
const old = fixBrush({ id: 'x', shape: 'wave', size: 1, amp: 3, period: 12, height: 1 });
if (old.mode !== 'path' || old.style !== 'wave' || old.shape !== 'sphere') fail('старая кисть', old);

// рельеф: ровная земля 21×21, трава сверху, под ней земля, на траве цветок
const mk = (h: (x: number, z: number) => number) => {
  const m = new Map<string, string>();
  for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) { const t = h(x, z); for (let y = 0; y <= t; y++) m.set(x + ',' + y + ',' + z, y === t ? 'grass_block' : 'dirt'); }
  m.set('0,' + (h(0, 0) + 1) + ',0', 'poppy');
  const w: W = { get: (x, y, z) => m.get(x + ',' + y + ',' + z), solid: s => s !== 'poppy', set: (x, y, z, s) => { s ? m.set(x + ',' + y + ',' + z, s) : m.delete(x + ',' + y + ',' + z); } };
  return { m, w, top: (x: number, z: number) => surface(w, x, z, 60) };
};
{ const { m, w, top } = mk(() => 5), acc = new Map(); for (let i = 0; i < 6; i++) terrainStamp({ ...P('hill'), size: 9, strength: 5 }, w, 0, 5, 0, acc);
  if (!(top(0, 0) > top(3, 0) && top(3, 0) >= top(5, 0) && top(5, 0) === 5)) fail('холм', top(0, 0), top(3, 0), top(5, 0));
  if (m.get('0,' + top(0, 0) + ',0') !== 'grass_block' || m.get('0,' + (top(0, 0) - 1) + ',0') !== 'dirt') fail('холм: трава сверху');
  if (m.get('0,' + (top(0, 0) + 1) + ',0') !== 'poppy') fail('холм: цветок поднялся вместе с землёй'); }
{ const { m, w, top } = mk(() => 8), acc = new Map(); for (let i = 0; i < 6; i++) terrainStamp({ ...P('pit'), size: 9, strength: 5 }, w, 0, 8, 0, acc);
  if (!(top(0, 0) < 8 && top(6, 0) === 8)) fail('яма', top(0, 0), top(6, 0));
  if (m.get('0,' + top(0, 0) + ',0') !== 'grass_block') fail('яма: трава сверху'); }
{ const { w, top } = mk((x, z) => (x + z) % 2 ? 9 : 5), acc = new Map(); // «гребёнка» 5/9 сглаживается
  const spread = () => { let lo = 99, hi = 0; for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { lo = Math.min(lo, top(x, z)); hi = Math.max(hi, top(x, z)); } return hi - lo; };
  const before = spread(); for (let i = 0; i < 12; i++) terrainStamp({ ...P('smooth'), size: 11, strength: 10 }, w, 0, 7, 0, acc);
  if (!(spread() < before)) fail('сгладить', before, spread()); }
{ const { w, top } = mk(x => 4 + Math.abs(x)), acc = new Map(); // склон выравнивается к высоте начала (6)
  for (let i = 0; i < 20; i++) terrainStamp({ ...P('flat'), size: 9, strength: 10 }, w, 0, 6, 0, acc, 6);
  for (const x of [-2, 0, 2]) if (top(x, 0) !== 6) fail('выровнять', x, top(x, 0)); }

// пути: прямая без сдвига, волна в пределах размаха, молния в обе стороны, без разрывов, река мельчает к берегу
const walk = (id: string) => { const b = P(id), f = path(b), pts = []; for (let x = 0; x <= 40; x += 1.3) pts.push(...f(x, 0)); return pts; };
if (walk('wave').some((p, i, a) => i && Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 2)) fail('разрыв');
const wv = walk('wave').map(p => p[1]); if (Math.max(...wv) < 2.5 || wv.some(v => Math.abs(v) > 3.01)) fail('волна');
const bolt = P('bolt'), bv = Array.from({ length: 40 }, (_, i) => offset(bolt, i * 1.5));
if (bv.some(v => Math.abs(v) > bolt.amp) || !bv.some(v => v > 1) || !bv.some(v => v < -1)) fail('молния');
if (offset({ ...bolt, style: 'line' }, 7) !== 0) fail('прямая');
if (disk(2.4, 3.6, 1).length !== 1 || disk(0, 0, 5).length < 15) fail('отпечаток');
const river = P('river'); if (riverDepth(river, 0) !== river.height || riverDepth(river, 1) !== 1) fail('река');
console.log('brush ok');

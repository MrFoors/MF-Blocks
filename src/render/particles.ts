// Частицы (5б), как в игре: Particle / SingleQuadParticle и их виды. Координаты — игры (блок 0…1), в сцене — со сдвигом −0.5.
// Виды: крошки блока (TerrainParticle), огонь (FlameParticle: обычный, душ, медный, маленький у свечей), дым и большой дым (SmokeParticle,
// BaseAshSmokeParticle), лава (LavaParticle: летит и дымит), пыль редстоуна (DustParticle). Картинки — textures/particle (список кадров —
// assets/particles/*.json игры). Блоки сами выпускают частицы (animateTick): каждый тик 667 × 2 случайных клеток вокруг камеры (±16 и ±32)
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { info } from '../core/world/game.ts';
import { collisionOf } from '../core/world/collision.ts';
import { world } from '../editor/edit.ts';
import { scene, frameHooks, cam } from './scene.ts';

type Kind = 'terrain' | 'flame' | 'soul_fire_flame' | 'copper_fire_flame' | 'small_flame' | 'smoke' | 'large_smoke' | 'lava' | 'dust';
type P = { k: Kind, s: THREE.Sprite, frames: THREE.Texture[] | null, x: number, y: number, z: number, xo: number, yo: number, zo: number, xd: number, yd: number, zd: number,
  age: number, life: number, q: number, grav: number, fric: number, phys: boolean, speedUp: boolean, stopped: boolean, onGround: boolean };
const list: P[] = [], MAX = 3000; // ponytail: в игре до 16384 частиц
const group = new THREE.Group(); scene.add(group);
const r = Math.random;
const GENERIC = [7, 6, 5, 4, 3, 2, 1, 0].map(i => 'particle/generic_' + i); // smoke.json, large_smoke.json, dust.json
const SPRITES: Partial<Record<Kind, string[]>> = { flame: ['particle/flame'], small_flame: ['particle/flame'], soul_fire_flame: ['particle/soul_fire_flame'],
  copper_fire_flame: ['particle/copper_fire_flame'], smoke: GENERIC, large_smoke: GENERIC, lava: ['particle/lava'], dust: GENERIC };
const texCache = new Map<string, THREE.Texture>();
const tex = (path: string) => { const t = texCache.get(path); if (t) return Promise.resolve(t);
  return (mc.texture(path) as Promise<THREE.Texture>).then(t0 => { const t = t0.clone(); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.mipmaps = []; t.needsUpdate = true; texCache.set(path, t); return t; }); };
const frames: Partial<Record<Kind, THREE.Texture[]>> = {}, loading = new Set<Kind>();
// картинки — при первой частице вида (при загрузке модуля адрес текстур игры ещё не задан: mc.load)
const framesOf = (k: Kind) => { if (!frames[k] && !loading.has(k)) { loading.add(k); Promise.all(SPRITES[k]!.map(tex)).then(f => { frames[k] = f; }).catch(() => loading.delete(k)); } return frames[k]; };

/** Particle(x, y, z, xa, ya, za): к скорости — случайное ±0.4, направление сохраняем, длина (2…3)×0.15×0.4, вверх +0.1 */
function baseVel(xa: number, ya: number, za: number) {
  let xd = xa + (r() * 2 - 1) * .4, yd = ya + (r() * 2 - 1) * .4, zd = za + (r() * 2 - 1) * .4; const sp = (r() + r() + 1) * .15, dd = Math.hypot(xd, yd, zd) || 1;
  return [xd / dd * sp * .4, yd / dd * sp * .4 + .1, zd / dd * sp * .4];
}
function add(p: Omit<P, 's' | 'xo' | 'yo' | 'zo' | 'age' | 'stopped' | 'onGround'>, mat: THREE.SpriteMaterial) {
  if (list.length >= MAX) return;
  const s = new THREE.Sprite(mat); const q: P = { ...p, s, xo: p.x, yo: p.y, zo: p.z, age: 0, stopped: false, onGround: false };
  s.position.set(p.x - .5, p.y - .5, p.z - .5); s.scale.setScalar(0); group.add(s); list.push(q);
}
/** частица вида k в точке (координаты игры) со скоростью xa, ya, za (как level.addParticle) */
export function particle(k: Exclude<Kind, 'terrain'>, x: number, y: number, z: number, xa = 0, ya = 0, za = 0, color?: number[]) {
  const f = framesOf(k); if (!f) return;
  let [xd, yd, zd] = baseVel(xa, ya, za), q = .1 * (r() * .5 + .5) * 2, life = Math.floor(4 / (r() * .9 + .1)), grav = 0, fric = .98, phys = true, speedUp = false, c = [1, 1, 1];
  if (k.endsWith('flame')) { // RisingParticle + FlameParticle: почти стоит, всплывает только от толчка, сквозь блоки
    fric = .96; xd = xd * .01 + xa; yd = yd * .01 + ya; zd = zd * .01 + za; x += (r() - r()) * .05; y += (r() - r()) * .05; z += (r() - r()) * .05;
    life = Math.floor(8 / (r() * .8 + .2)) + 4; phys = false; if (k === 'small_flame') q *= .5;
  } else if (k === 'smoke' || k === 'large_smoke') { // BaseAshSmokeParticle: (0.1, 0.1, 0.1), серый 0…0.3, 8 тиков, тяжесть −0.1 (всплывает)
    const sc = k === 'large_smoke' ? 2.5 : 1; [xd, yd, zd] = baseVel(0, 0, 0); xd = xd * .1 + xa; yd = yd * .1 + ya; zd = zd * .1 + za;
    const g = r() * .3; c = [g, g, g]; q *= .75 * sc; life = Math.max(1, Math.floor(8 / (r() * .8 + .2) * sc)); grav = -.1; fric = .96; speedUp = true;
  } else if (k === 'lava') { // LavaParticle: подпрыгивает и падает, дымит
    [xd, yd, zd] = baseVel(0, 0, 0); xd *= .8; zd *= .8; yd = r() * .4 + .05; q *= r() * 2 + .2; life = Math.floor(16 / (r() * .8 + .2)); grav = .75; fric = .999;
  } else if (k === 'dust') { // DustParticle: цвет × (0.8…1) × (0.6…1), почти стоит
    xd *= .1; yd *= .1; zd *= .1; const b = r() * .4 + .6; c = (color || [1, 0, 0]).map(v => (r() * .2 + .8) * v * b); q *= .75; life = Math.max(1, Math.floor(8 / (r() * .8 + .2))); fric = .96; speedUp = true;
  }
  add({ k, frames: f, x, y, z, xd, yd, zd, life, q, grav, fric, phys, speedUp }, new THREE.SpriteMaterial({ map: f[0], color: new THREE.Color(c[0], c[1], c[2]), alphaTest: .1 }));
}
// ─── КРОШКИ БЛОКА (TerrainParticle) ──────────────────────────────────────
// сломал — блок рассыпается сеткой 4×4×4 по форме (ClientLevel.addDestroyBlockEffect), бьёшь — крошка с грани (addBreakingParticles:
// сила 0.2, размер ×0.6). Текстура — #particle модели, кусочек ¼ в случайном месте, цвет × 0.6 (листва — своей окраски), тяжесть 1
async function crumb(state: string, x: number, y: number, z: number, xa: number, ya: number, za: number, power = 1, scale = 1) {
  const t = mc.READY.get(state) || await mc.template(state).catch(() => null); if (!t?.particle || list.length >= MAX) return;
  const tx = (await tex(t.particle)).clone(); const uo = r() * 3, vo = r() * 3; tx.repeat.set(.25, .25); tx.offset.set(uo / 4, 1 - (vo + 1) / 4); tx.needsUpdate = true;
  let [xd, yd, zd] = baseVel(xa, ya, za); xd *= power; yd = (yd - .1) * power + .1; zd *= power; // setPower
  add({ k: 'terrain', frames: null, x, y, z, xd, yd, zd, life: Math.floor(4 / (r() * .9 + .1)), q: .1 * (r() * .5 + .5) * 2 / 2 * scale, grav: 1, fric: .98, phys: true, speedUp: false },
    new THREE.SpriteMaterial({ map: tx, color: new THREE.Color(t.ptint ?? 0xffffff).multiplyScalar(.6), alphaTest: .1 }));
}
const shapeOf = (state: string) => info(state)?.outline?.length ? info(state)!.outline : [[-.5, -.5, -.5, .5, .5, .5]];
/** блок сломан: x, y, z — клетка (координаты редактора) */
export function breakParticles(state: string, x: number, y: number, z: number) {
  for (const b of shapeOf(state)) {
    const w = [0, 1, 2].map(a => Math.min(1, b[a + 3] - b[a])), n = w.map(v => Math.max(2, Math.ceil(v / .25)));
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
      const rx = (i + .5) / n[0], ry = (j + .5) / n[1], rz = (k + .5) / n[2];
      crumb(state, x + .5 + b[0] + rx * w[0], y + .5 + b[1] + ry * w[1], z + .5 + b[2] + rz * w[2], rx - .5, ry - .5, rz - .5);
    }
  }
}
/** бьёшь по блоку: одна крошка у грани n (нормаль) */
export function hitParticles(state: string, x: number, y: number, z: number, n: number[]) {
  const b = shapeOf(state).reduce((a, q) => [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.min(a[2], q[2]), Math.max(a[3], q[3]), Math.max(a[4], q[4]), Math.max(a[5], q[5])], [1, 1, 1, -1, -1, -1]);
  const p = [0, 1, 2].map(a => r() * (b[a + 3] - b[a] - .2) + .1 + b[a] + .5);
  for (let a = 0; a < 3; a++) if (n[a] < 0) p[a] = b[a] + .5 - .1; else if (n[a] > 0) p[a] = b[a + 3] + .5 + .1;
  crumb(state, x + p[0], y + p[1], z + p[2], 0, 0, 0, .2, .6);
}
// ─── БЛОКИ ВЫПУСКАЮТ ЧАСТИЦЫ (Block.animateTick) ─────────────────────────
const FACE: Record<string, number[]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
const CANDLES: Record<string, number[][]> = { 1: [[8, 8, 8]], 2: [[6, 7, 8], [10, 8, 7]], 3: [[8, 5, 10], [6, 7, 8], [9, 8, 7]], 4: [[7, 5, 9], [10, 7, 9], [6, 7, 6], [9, 8, 6]] };
const FLAME: Record<string, Exclude<Kind, 'terrain'>> = { torch: 'flame', wall_torch: 'flame', soul_torch: 'soul_fire_flame', soul_wall_torch: 'soul_fire_flame', copper_torch: 'copper_fire_flame', copper_wall_torch: 'copper_fire_flame' };
const prop = (s: string, k: string) => new RegExp('[\\[,]' + k + '=([^,\\]]+)').exec(s)?.[1];
const at = (x: number, y: number, z: number) => world.get(`${x},${y},${z}`) || '';
const solidTop = (s: string) => !!s && !!collisionOf(s)?.some(b => b[4] >= .5 && b[0] <= -.5 && b[3] >= .5 && b[2] <= -.5 && b[5] >= .5); // ponytail: «держит сверху» — целая верхняя грань
function animate(x: number, y: number, z: number) {
  const s = at(x, y, z); if (!s) return; const n = s.replace(/^minecraft:/, '').split('[')[0];
  if (FLAME[n]) { // TorchBlock, WallTorchBlock: дым и огонёк каждый тик (настенный — на 0.27 от стены, на 0.22 выше)
    const f = FACE[prop(s, 'facing') || ''], ox = f ? -f[0] * .27 : 0, oz = f ? -f[1] * .27 : 0, oy = f ? .22 : 0;
    particle('smoke', x + .5 + ox, y + .7 + oy, z + .5 + oz); particle(FLAME[n], x + .5 + ox, y + .7 + oy, z + .5 + oz); return;
  }
  if ((n === 'redstone_torch' || n === 'redstone_wall_torch') && prop(s, 'lit') === 'true') { // RedstoneTorchBlock: красная пыль
    const f = FACE[prop(s, 'facing') || ''], ox = f ? -f[0] * .27 : 0, oz = f ? -f[1] * .27 : 0, oy = f ? .22 : 0;
    particle('dust', x + .5 + (r() - .5) * .2 + ox, y + .7 + (r() - .5) * .2 + oy, z + .5 + (r() - .5) * .2 + oz); return;
  }
  if (/(^|_)candle(_cake)?$/.test(n) && prop(s, 'lit') === 'true') { // AbstractCandleBlock: у каждой свечи огонёк, иногда дым
    for (const o of n.endsWith('_cake') ? [[8, 16, 8]] : CANDLES[prop(s, 'candles') || '1'] || []) { const px = x + o[0] / 16, py = y + o[1] / 16, pz = z + o[2] / 16;
      if (r() < .3) particle('smoke', px, py, pz); particle('small_flame', px, py, pz); } return;
  }
  if (n === 'fire' || n === 'soul_fire') { // BaseFireBlock: на опоре — 3 больших дыма; висит на стене — по 2 у горящих соседей
    if (solidTop(at(x, y - 1, z))) { for (let i = 0; i < 3; i++) particle('large_smoke', x + r(), y + r() * .5 + .5, z + r()); return; }
    const sides: [number[], () => number[]][] = [[[-1, 0, 0], () => [x + r() * .1, y + r(), z + r()]], [[1, 0, 0], () => [x + 1 - r() * .1, y + r(), z + r()]], [[0, 0, -1], () => [x + r(), y + r(), z + r() * .1]],
      [[0, 0, 1], () => [x + r(), y + r(), z + 1 - r() * .1]], [[0, 1, 0], () => [x + r(), y + 1 - r() * .1, z + r()]]];
    for (const [d, p] of sides) if (at(x + d[0], y + d[1], z + d[2])) for (let i = 0; i < 2; i++) { const q = p(); particle('large_smoke', q[0], q[1], q[2]); } // ponytail: «горит» — любой сосед
    return;
  }
  if (n === 'lava' && !at(x, y + 1, z) && r() < .01) { particle('lava', x + r(), y + 1, z + r()); return; } // LavaFluid: над пустотой, 1 из 100
  if (n === 'campfire' && prop(s, 'lit') === 'true' && r() < .2) { particle('lava', x + .5, y + .5, z + .5, r() / 2, 5e-5, r() / 2); return; } // CampfireBlock: искры (душ — без)
  if (/^(furnace|smoker|blast_furnace)$/.test(n) && prop(s, 'lit') === 'true') { // FurnaceBlock: из дверцы дым и огонёк
    const f = FACE[prop(s, 'facing') || 'north'], ss = r() * .6 - .3, dx = f[0] ? f[0] * .52 : ss, dz = f[1] ? f[1] * .52 : ss, dy = r() * 6 / 16;
    particle('smoke', x + .5 + dx, y + dy, z + .5 + dz); if (n === 'furnace') particle('flame', x + .5 + dx, y + dy, z + .5 + dz); // ponytail: у коптильни и плавильни в игре свои
  }
}
// ─── ДВИЖЕНИЕ (Particle.tick, move) ──────────────────────────────────────
// пол под частицей (координаты игры): верх коробки столкновения в клетке под точкой; пол сцены — y 0
function floorBelow(x: number, y0: number, y1: number, z: number) {
  for (let cy = Math.floor(y0); cy >= Math.floor(y1); cy--) {
    if (cy < 0) return 0;
    const s = at(Math.floor(x), cy, Math.floor(z)); if (!s) continue;
    let top = -Infinity; for (const b of collisionOf(s) || []) if (x - Math.floor(x) - .5 >= b[0] && x - Math.floor(x) - .5 <= b[3] && z - Math.floor(z) - .5 >= b[2] && z - Math.floor(z) - .5 <= b[5]) top = Math.max(top, cy + .5 + b[4]);
    if (top > -Infinity && top <= y0 + 1e-6) return top;
  }
  return -Infinity;
}
function tick() {
  const born = list.length;
  for (let i = born - 1; i >= 0; i--) {
    const p = list[i]; p.xo = p.x; p.yo = p.y; p.zo = p.z;
    if (p.age++ >= p.life) { group.remove(p.s); if (p.k === 'terrain') p.s.material.map?.dispose(); p.s.material.dispose(); list.splice(i, 1); continue; }
    p.yd -= .04 * p.grav;
    if (!p.stopped) { // ponytail: столкновение только сверху вниз (с полом и блоками под частицей), по бокам — сквозь
      let ya = p.yd; if (p.phys && ya < 0) { const fl = floorBelow(p.x, p.y, p.y + ya, p.z); if (fl > p.y + ya) ya = fl - p.y; }
      p.onGround = ya !== p.yd && p.yd < 0; if (p.phys && Math.abs(p.yd) >= 1e-5 && Math.abs(ya) < 1e-5) p.stopped = true;
      p.x += p.xd; p.y += ya; p.z += p.zd;
    }
    if (p.speedUp && p.y === p.yo) { p.xd *= 1.1; p.zd *= 1.1; }
    p.xd *= p.fric; p.yd *= p.fric; p.zd *= p.fric; if (p.onGround) { p.xd *= .7; p.zd *= .7; }
    if (p.frames && p.frames.length > 1) { const m = p.frames[Math.floor(p.age * (p.frames.length - 1) / p.life)]; if (m && p.s.material.map !== m) { p.s.material.map = m; } } // setSpriteFromAge
    if (p.k === 'lava' && r() > p.age / p.life) particle('smoke', p.x, p.y, p.z, p.xd, p.yd, p.zd); // лава дымит, к концу реже
  }
  // ClientLevel.animateTick: 667 раз по клетке в ±16 и в ±32 от камеры (у игры — от игрока)
  const cx = Math.round(cam.position.x), cy = Math.round(cam.position.y), cz = Math.round(cam.position.z), ri = (n: number) => Math.floor(r() * n);
  for (let i = 0; i < 667; i++) for (const R of [16, 32]) animate(cx + ri(R) - ri(R), cy + ri(R) - ri(R), cz + ri(R) - ri(R));
}
// размер на экране (getQuadSize): огонь к концу меньше, дым и пыль сначала растут, лава тает
const size = (p: P, a: number) => { const s = (p.age + a) / p.life;
  return p.k.endsWith('flame') ? p.q * (1 - s * s * .5) : p.k === 'lava' ? p.q * (1 - s * s) : p.k === 'terrain' ? p.q : p.q * Math.min(1, Math.max(0, s * 32)); };
let acc = 0, last = performance.now();
frameHooks.push(now => {
  acc += Math.min(250, now - last); last = now; while (acc >= 50) { acc -= 50; tick(); }
  const a = acc / 50; for (const p of list) { p.s.position.set(p.xo + (p.x - p.xo) * a - .5, p.yo + (p.y - p.yo) * a - .5, p.zo + (p.z - p.zo) * a - .5); p.s.scale.setScalar(size(p, a) * 2); }
  return list.length > 0;
});

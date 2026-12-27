// Пузырьки в пузырьковых столбах — как в игре (код 26.3):
// ClientLevel.animateTick: каждый тик 667 раз берётся случайная клетка около игрока в радиусе 16 и ещё 667 — в радиусе 32
// (смещение по оси — nextInt(r) − nextInt(r): ближе к игроку чаще); попал в столб — BubbleColumnBlock.animateTick:
// над песком душ — два пузыря BubbleColumnUpParticle (в середине низа клетки и в случайной точке), над магмой — один
// WaterCurrentDownParticle (на краю клетки: z без +0.5, так в игре). Пузырь — плоский квадрат лицом к камере, сторона 2·quadSize.
// Координаты игры: угол клетки; у нас клетка с центром в целом числе — сдвиг на 0.5.
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { st } from '../client/state.ts';
import { world } from '../editor/edit.ts';
import { cam, scene, wake } from './scene.ts';
import { shineAt } from './lightGrid.ts';

const MAX = 4000;
type P = { x: number, y: number, z: number, xo: number, yo: number, zo: number, xd: number, yd: number, zd: number, age: number, life: number, size: number, down: boolean, angle: number, stuck: boolean };
const ps: P[] = [];
const ids = new Map<number, boolean>(); let palLen = -1; // номер палитры → столб вниз (над магмой)?
const pos = new Float32Array(MAX * 3), size = new Float32Array(MAX), geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const tone = new Float32Array(MAX * 3); geo.setAttribute('color', new THREE.BufferAttribute(tone, 3)); geo.setAttribute('psize', new THREE.BufferAttribute(size, 1));
// Layer.OPAQUE — вырезанный (без полупрозрачности), размер у каждого свой (в мире, а не в пикселях)
const mat = new THREE.PointsMaterial({ size: 1, sizeAttenuation: true, alphaTest: .1, transparent: false, vertexColors: true });
mat.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('uniform float size;', 'uniform float size;\nattribute float psize;').replace('gl_PointSize = size;', 'gl_PointSize = size * psize;'); };
const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.visible = false; scene.add(points);
let texd = false, lastTick = performance.now();

const rnd = Math.random;
const quad = () => .1 * (rnd() * .5 + .5) * 2 * (rnd() * .6 + .2); // SingleQuadParticle.quadSize × (0.2…0.8)
// вода в клетке (FluidTags.WATER): вода, пузырьковый столб, залитые блоки
const isWater = (x: number, y: number, z: number) => { const s = world.at(Math.floor(x + .5), Math.floor(y + .5), Math.floor(z + .5)) || ''; return /^minecraft:(water|bubble_column)\b/.test(s) || /waterlogged=true/.test(s); };
// столкновение пузыря (0.02) — с твёрдой клеткой: стоп по оси (Particle.move: упёрся по Y — больше не двигается)
const solidAt = (x: number, y: number, z: number) => { const s = world.at(Math.floor(x + .5), Math.floor(y + .5), Math.floor(z + .5)); if (!s || isWater(x, y, z)) return false; const t = mc.READY.get(s); return !!t?.full; };

function spawnUp(x: number, y: number, z: number, ya: number) { // BubbleColumnUpParticle
  if (ps.length >= MAX) return;
  const j = () => (rnd() * 2 - 1) * .02;
  ps.push({ x, y, z, xo: x, yo: y, zo: z, xd: j(), yd: ya * .2 + j(), zd: j(), age: 0, life: Math.floor(40 / (rnd() * .8 + .2)), size: quad(), down: false, angle: 0, stuck: false });
}
function spawnDown(x: number, y: number, z: number) { // WaterCurrentDownParticle
  if (ps.length >= MAX) return;
  ps.push({ x, y, z, xo: x, yo: y, zo: z, xd: 0, yd: -.05, zd: 0, age: 0, life: Math.floor(rnd() * 60) + 30, size: quad(), down: true, angle: 0, stuck: false });
}
function animateTick() {
  if (world.pal.length !== palLen) { palLen = world.pal.length; ids.clear(); world.pal.forEach((s, i) => { if (s?.startsWith('minecraft:bubble_column')) ids.set(i, /drag=true/.test(s)); }); }
  if (!ids.size) return;
  if (!texd) { texd = true; mc.texture('particle/bubble').then((t: THREE.Texture) => { mat.map = t; mat.needsUpdate = true; }).catch(() => { texd = false; }); }
  const cx = Math.floor(cam.position.x + .5), cy = Math.floor(cam.position.y + .5), cz = Math.floor(cam.position.z + .5), ni = (r: number) => Math.floor(rnd() * r);
  for (let i = 0; i < 667; i++) for (const r of [16, 32]) {
    const x = cx + ni(r) - ni(r), y = cy + ni(r) - ni(r), z = cz + ni(r) - ni(r);
    if (y < world.min) continue;
    const down = ids.get(world.idAt(x, y, z)); if (down === undefined) continue;
    if (down) spawnDown(x, y + .3, z - .5); // x+0.5, y+0.8, z — в игре (угол клетки)
    else { spawnUp(x, y - .5, z, .04); spawnUp(x - .5 + rnd(), y - .5 + rnd(), z - .5 + rnd(), .04); }
  }
}
function tick() {
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i]; p.xo = p.x; p.yo = p.y; p.zo = p.z;
    if (p.age++ >= p.life) { ps.splice(i, 1); continue; }
    if (p.down) { // кружит (0.6 · cos/sin угла, гасится до 7%) и опускается; столкновений нет
      p.xd = (p.xd + .6 * Math.cos(p.angle)) * .07; p.zd = (p.zd + .6 * Math.sin(p.angle)) * .07;
      p.x += p.xd; p.y += p.yd; p.z += p.zd; p.angle += .08;
    } else { // Particle.tick: gravity −0.125 → вверх +0.005 за тик, friction 0.85
      p.yd -= .04 * -.125;
      if (!p.stuck) {
        let { xd, yd, zd } = p;
        if (solidAt(p.x + xd, p.y, p.z)) { xd = 0; p.xd = 0; }
        if (solidAt(p.x, p.y + yd, p.z)) { if (Math.abs(yd) >= 1e-5) p.stuck = true; yd = 0; }
        if (solidAt(p.x, p.y, p.z + zd)) { zd = 0; p.zd = 0; }
        p.x += xd; p.y += yd; p.z += zd;
      }
      p.xd *= .85; p.yd *= .85; p.zd *= .85;
    }
    if (!isWater(p.x, p.y, p.z)) ps.splice(i, 1); // вышел из воды — пропал
  }
}
setInterval(() => { if (st.paused) return; tick(); animateTick(); lastTick = performance.now(); points.visible = ps.length > 0; if (ps.length) wake(); }, 50); // тик игры: сначала живые частицы, потом новые (их первый тик — в следующий)
// между тиками — плавно (как partialTick в игре): место — между прошлым и новым
points.onBeforeRender = () => {
  const a = Math.min(1, (performance.now() - lastTick) / 50), k = 1 / Math.tan(cam.fov * Math.PI / 360); // размер точки: сторона в мире → пиксели (как у квадрата в перспективе)
  for (let i = 0; i < ps.length; i++) { const p = ps[i]; pos[i * 3] = p.xo + (p.x - p.xo) * a; pos[i * 3 + 1] = p.yo + (p.y - p.yo) * a; pos[i * 3 + 2] = p.zo + (p.z - p.zo) * a; size[i] = p.size * 2 * k; const l = shineAt(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); tone[i * 3] = l[0]; tone[i * 3 + 1] = l[1]; tone[i * 3 + 2] = l[2]; }
  geo.setDrawRange(0, ps.length); geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true; (geo.attributes.psize as THREE.BufferAttribute).needsUpdate = true;
};

// Частицы (5б). Крошки блока (TerrainParticle): сломал — блок рассыпается сеткой 4×4×4 по его форме (ClientLevel.addDestroyBlockEffect),
// бьёшь — с грани сыплется по одной (addBreakingParticles: сила 0.2, размер ×0.6). Текстура — #particle модели блока, кусочек ¼ в случайном месте,
// цвет × 0.6 (и окраска листвы). Движение как Particle.tick: тяжесть 0.04, сопротивление 0.98, на земле по горизонтали × 0.7,
// живёт 4…40 тиков. Координаты — игры (блок 0…1), в сцене — со сдвигом −0.5
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { info } from '../core/world/game.ts';
import { collisionOf } from '../core/world/collision.ts';
import { world } from '../editor/edit.ts';
import { scene, frameHooks } from './scene.ts';

type P = { s: THREE.Sprite, x: number, y: number, z: number, xo: number, yo: number, zo: number, xd: number, yd: number, zd: number, age: number, life: number, stopped: boolean, onGround: boolean };
const list: P[] = [], MAX = 1500; // ponytail: в игре до 16384 частиц
const group = new THREE.Group(); scene.add(group);
const r = Math.random;

async function spawn(state: string, x: number, y: number, z: number, xa: number, ya: number, za: number, power = 1, scale = 1) {
  const t = mc.READY.get(state) || await mc.template(state).catch(() => null); if (!t?.particle || list.length >= MAX) return;
  const tex0 = await mc.texture(t.particle) as THREE.Texture, tex = tex0.clone(); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.mipmaps = [];
  const uo = r() * 3, vo = r() * 3; tex.repeat.set(.25, .25); tex.offset.set(uo / 4, 1 - (vo + 1) / 4); tex.needsUpdate = true;
  const c = new THREE.Color(t.ptint ?? 0xffffff).multiplyScalar(.6);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: c, alphaTest: .1 })), size = .1 * (r() * .5 + .5) * 2 / 2 * scale; s.scale.setScalar(size * 2);
  // Particle(…, xa, ya, za): к скорости — случайное ±0.4, направление сохраняем, длина (2…3)×0.15×0.4, вверх +0.1
  let xd = xa + (r() * 2 - 1) * .4, yd = ya + (r() * 2 - 1) * .4, zd = za + (r() * 2 - 1) * .4; const sp = (r() + r() + 1) * .15, dd = Math.hypot(xd, yd, zd) || 1;
  xd = xd / dd * sp * .4; yd = yd / dd * sp * .4 + .1; zd = zd / dd * sp * .4;
  xd *= power; yd = (yd - .1) * power + .1; zd *= power; // setPower
  const p: P = { s, x, y, z, xo: x, yo: y, zo: z, xd, yd, zd, age: 0, life: Math.floor(4 / (r() * .9 + .1)), stopped: false, onGround: false };
  group.add(s); list.push(p);
}
const shapeOf = (state: string) => info(state)?.outline?.length ? info(state)!.outline : [[-.5, -.5, -.5, .5, .5, .5]];
/** блок сломан: x, y, z — клетка (координаты редактора) */
export function breakParticles(state: string, x: number, y: number, z: number) {
  for (const b of shapeOf(state)) {
    const w = [0, 1, 2].map(a => Math.min(1, b[a + 3] - b[a])), n = w.map(v => Math.max(2, Math.ceil(v / .25)));
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
      const rx = (i + .5) / n[0], ry = (j + .5) / n[1], rz = (k + .5) / n[2];
      spawn(state, x + .5 + b[0] + rx * w[0], y + .5 + b[1] + ry * w[1], z + .5 + b[2] + rz * w[2], rx - .5, ry - .5, rz - .5);
    }
  }
}
/** бьёшь по блоку: одна крошка у грани n (нормаль) */
export function hitParticles(state: string, x: number, y: number, z: number, n: number[]) {
  const b = shapeOf(state).reduce((a, q) => [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.min(a[2], q[2]), Math.max(a[3], q[3]), Math.max(a[4], q[4]), Math.max(a[5], q[5])], [1, 1, 1, -1, -1, -1]);
  const p = [0, 1, 2].map(a => r() * (b[a + 3] - b[a] - .2) + .1 + b[a] + .5);
  for (let a = 0; a < 3; a++) if (n[a] < 0) p[a] = b[a] + .5 - .1; else if (n[a] > 0) p[a] = b[a + 3] + .5 + .1;
  spawn(state, x + p[0], y + p[1], z + p[2], 0, 0, 0, .2, .6);
}
// пол под частицей (координаты игры): верх коробки столкновения в клетке под точкой; пол сцены — y 0
function floorBelow(x: number, y0: number, y1: number, z: number) {
  for (let cy = Math.floor(y0); cy >= Math.floor(y1); cy--) {
    if (cy < 0) return 0;
    const s = world.get(`${Math.floor(x)},${cy},${Math.floor(z)}`); if (!s) continue;
    let top = -Infinity; for (const b of collisionOf(s) || []) if (x - Math.floor(x) - .5 >= b[0] && x - Math.floor(x) - .5 <= b[3] && z - Math.floor(z) - .5 >= b[2] && z - Math.floor(z) - .5 <= b[5]) top = Math.max(top, cy + .5 + b[4]);
    if (top > -Infinity && top <= y0 + 1e-6) return top;
  }
  return -Infinity;
}
function tick() {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]; p.xo = p.x; p.yo = p.y; p.zo = p.z;
    if (p.age++ >= p.life) { group.remove(p.s); p.s.material.map?.dispose(); p.s.material.dispose(); list.splice(i, 1); continue; }
    p.yd -= .04;
    if (!p.stopped) { // ponytail: столкновение только сверху вниз (с полом и блоками под частицей), по бокам — сквозь
      let ya = p.yd; const fl = ya < 0 ? floorBelow(p.x, p.y, p.y + ya, p.z) : -Infinity;
      if (ya < 0 && fl > p.y + ya) { ya = fl - p.y; }
      p.onGround = ya !== p.yd && p.yd < 0; if (Math.abs(p.yd) >= 1e-5 && Math.abs(ya) < 1e-5) p.stopped = true;
      p.x += p.xd; p.y += ya; p.z += p.zd; if (p.onGround) p.yd = 0;
    }
    p.xd *= .98; p.yd *= .98; p.zd *= .98; if (p.onGround) { p.xd *= .7; p.zd *= .7; }
  }
}
let acc = 0, last = performance.now();
frameHooks.push(now => {
  acc += Math.min(250, now - last); last = now; while (acc >= 50) { acc -= 50; tick(); }
  const a = acc / 50; for (const p of list) p.s.position.set(p.xo + (p.x - p.xo) * a - .5, p.yo + (p.y - p.yo) * a - .5, p.zo + (p.z - p.zo) * a - .5);
  return list.length > 0;
});

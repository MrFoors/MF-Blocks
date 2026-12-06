// Пузырьки в пузырьковых столбах (BubbleColumnBlock.animateTick): над песком душ поднимаются (BubbleColumnUpParticle),
// над магмой — кружат и уходят вниз (WaterCurrentDownParticle). Только около камеры; пузырёк вышел из воды — лопнул.
import * as THREE from 'three';
import * as mc from '../engine/mc.ts';
import { world } from './edit.ts';
import { cam, scene, wake } from './scene.ts';

const MAX = 800, R = 20; // пузырьков всего; на каком расстоянии от камеры искать столбы
type B = { x: number, y: number, z: number, v: number, a: number, life: number, down: boolean, cx: number, cz: number };
const bubs: B[] = [], cells: [number, number, number, boolean][] = [], ids = new Map<number, boolean>(); let palLen = -1;
const pos = new Float32Array(MAX * 3), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
const mat = new THREE.PointsMaterial({ size: .14, sizeAttenuation: true, transparent: true, alphaTest: .4, depthWrite: false });
const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 2; points.visible = false; scene.add(points);
let texd = false; // текстура — когда впервые нашёлся столб (при запуске версия игры ещё не выбрана — путь был бы пустым)

const water = (x: number, y: number, z: number) => { const s = world.at(Math.round(x), Math.round(y), Math.round(z)) || ''; return /^minecraft:(water|bubble_column)\b/.test(s) || /waterlogged=true/.test(s); };
// столбы около камеры — раз в секунду (обход куба 41³ по номерам палитры — быстро)
function scan() {
  if (world.pal.length !== palLen) { palLen = world.pal.length; ids.clear(); world.pal.forEach((s, i) => { if (s?.startsWith('minecraft:bubble_column')) ids.set(i, /drag=true/.test(s)); }); }
  cells.length = 0; if (!ids.size) return;
  const cx = Math.round(cam.position.x), cy = Math.round(cam.position.y), cz = Math.round(cam.position.z);
  for (let x = cx - R; x <= cx + R; x++) for (let z = cz - R; z <= cz + R; z++) for (let y = Math.max(0, cy - R); y <= cy + R; y++) {
    const id = world.idAt(x, y, z); if (ids.has(id)) cells.push([x, y, z, ids.get(id)!]);
  }
  if (cells.length && !texd) { texd = true; mc.texture('particle/bubble').then((t: THREE.Texture) => { mat.map = t; mat.needsUpdate = true; }).catch(() => { texd = false; }); }
}
let n = 0;
setInterval(scan, 1000);
setInterval(() => { // тик игры
  if (!cells.length && !bubs.length) { points.visible = false; return; }
  for (const [x, y, z, down] of cells) {
    if (bubs.length >= MAX || Math.random() > .35) continue;
    if (down) bubs.push({ x, y: y + .3, z, v: 0, a: Math.random() * 6.3, life: Math.floor(60 / (Math.random() * .8 + .2)), down, cx: x, cz: z });
    else bubs.push({ x: x - .5 + Math.random(), y: y - .5 + Math.random() * .3, z: z - .5 + Math.random(), v: .04, a: 0, life: Math.floor(40 / (Math.random() * .8 + .2)), down, cx: x, cz: z });
  }
  n = 0;
  for (let i = bubs.length - 1; i >= 0; i--) {
    const b = bubs[i];
    if (b.down) { b.a += .08; b.x = b.cx + Math.cos(b.a) * .3; b.z = b.cz + Math.sin(b.a) * .3; b.v = Math.max(-.1, b.v - .004); b.y += b.v; } // кружит и уходит вниз
    else { b.v = (b.v + .002) * .98; b.y += b.v; } // всплывает, ускоряясь
    if (--b.life <= 0 || !water(b.x, b.y, b.z)) { bubs.splice(i, 1); continue; } // вышел из воды — лопнул
  }
  for (const b of bubs) { pos[n * 3] = b.x; pos[n * 3 + 1] = b.y; pos[n * 3 + 2] = b.z; n++; }
  geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = true; points.visible = n > 0; if (n) wake();
}, 50);

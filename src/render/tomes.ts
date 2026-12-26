// Книга над столом зачарования (EnchantTableRenderer, BookModel, EnchantingTableBlockEntity): парит, рядом с игроком раскрывается, поворачивается к нему и листается.
// Вся книга — одна сетка, один вызов отрисовки (в игре — семь частей). Столы ищем только в кусках у камеры и только если они в мире вообще есть
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { cellListeners } from '../core/world/bes.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { walker } from '../client/walk.ts';
import { cam, frameHooks, scene, wake } from './scene.ts';

type Part = { name: string, z?: number, yRot?: number, polys: number[][] };
/** как листается: положение страниц, раскрыта ли (0…1) — сейчас и тик назад */
export type Leaf = { flip: number, flipO: number, to: number, speed: number, open: number, openO: number };
export const leaf = (): Leaf => ({ flip: 0, flipO: 0, to: 0, speed: 0, open: 0, openO: 0 });
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t, frac = (v: number) => v - Math.floor(v), PI = Math.PI, TAU = PI * 2, wrap = (a: number) => a - TAU * Math.floor((a + PI) / TAU);
/** перелистнуть на другую страницу; far — точно на другую (окно) */
export function turnPage(b: Leaf, far = false) { const was = b.to; do b.to += Math.floor(Math.random() * 4) - Math.floor(Math.random() * 4); while (far ? b.flip <= b.to + 1 && b.flip >= b.to - 1 : was === b.to); }
/** тик: step — на сколько раскрыться */
export function leafTick(b: Leaf, step: number) { b.openO = b.open; b.flipO = b.flip; b.open = clamp(b.open + step, 0, 1); b.speed += (clamp((b.to - b.flip) * .4, -.2, .2) - b.speed) * .9; b.flip += b.speed; }

type Stuff = { parts: Part[], map: THREE.Texture }; let stuff: Promise<Stuff> | null = null;
export const bookStuff = () => stuff ??= Promise.all([fetch('models/book.json').then(r => { if (!r.ok) throw Error('book'); return r.json(); }), mc.texture('entity/enchantment/enchanting_table_book')]).then(([j, map]) => ({ parts: j.children as Part[], map: map as THREE.Texture })).catch(e => { stuff = null; throw e; });
export function bookGeo(parts: Part[]) {
  const n = parts.reduce((s, p) => s + p.polys.length, 0), g = new THREE.BufferGeometry(), uv: number[] = [], idx: number[] = []; let v = 0;
  for (const p of parts) for (const q of p.polys) { for (let i = 0; i < 4; i++) uv.push(q[i * 5 + 3], 1 - q[i * 5 + 4]); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 12), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
/** setupAnim: раскрыть на open (уже с дрожью), страницы — по flip */
export function poseBook(g: THREE.BufferGeometry, parts: Part[], time: number, flip: number, open: number) {
  const o = (Math.sin(time * .02) * .1 + 1.25) * open, page = (d: number) => clamp(frac(flip + d) * 1.6 - .3, 0, 1), sx = Math.sin(o), P = g.attributes.position.array as Float32Array, N = g.attributes.normal.array as Float32Array; let j = 0;
  const turn: Record<string, [number, number]> = { left_lid: [PI + o, 0], right_lid: [-o, 0], left_pages: [o, sx], right_pages: [-o, sx], flip_page1: [o - o * 2 * page(.25), sx], flip_page2: [o - o * 2 * page(.75), sx] };
  for (const p of parts) { const [a, x0] = turn[p.name] ?? [p.yRot ?? 0, 0], c = Math.cos(a), s = Math.sin(a), z0 = p.z ?? 0;
    for (const q of p.polys) for (let i = 0; i < 4; i++, j += 3) { const x = q[i * 5], z = q[i * 5 + 2]; P[j] = x * c + z * s + x0; P[j + 1] = q[i * 5 + 1]; P[j + 2] = z * c - x * s + z0; N[j] = q[20] * c + q[22] * s; N[j + 1] = q[21]; N[j + 2] = q[22] * c - q[20] * s; } }
  g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
}

type Tome = Leaf & { x: number, y: number, z: number, time: number, rot: number, rotO: number, aim: number, mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null, /** собрана закрытой: позу не пересчитывать */ shut: boolean, parts?: Part[] };
const tomes = new Map<string, Tome>(), TABLE = 'minecraft:enchanting_table', FAR = 32; let seen = '', acc = 0, last = 0;
const drop = (k: string, t: Tome) => { tomes.delete(k); if (t.mesh) { t.mesh.removeFromParent(); t.mesh.geometry.dispose(); t.mesh.material.dispose(); } };
/** столы в кусках у камеры: слой куска — готовый массив, поиск в нём быстрый; заново — когда столов стало больше или меньше либо камера сменила четверть куска */
function find() {
  const id = world.pal.indexOf(TABLE), n = id > 0 ? world.cnt[id] : 0, { x, z } = cam.position, now = [n, id, world.chunks.size, x >> 4, z >> 4].join(); if (now === seen) return; seen = now;
  const live = new Set<string>(); if (n > 0) for (const c of world.chunks.values()) { if (x < c.x * 64 - FAR || x > c.x * 64 + 64 + FAR || z < c.z * 64 - FAR || z > c.z * 64 + 64 + FAR) continue;
    for (const [y, l] of c.layers) for (let i = l.indexOf(id); i >= 0; i = l.indexOf(id, i + 1)) { const X = c.x * 64 + (i & 63), Z = c.z * 64 + (i >> 6), k = `${X},${y},${Z}`; live.add(k); if (!tomes.has(k)) add(k, X, y, Z); } }
  for (const [k, t] of tomes) if (!live.has(k)) drop(k, t);
}
function add(k: string, x: number, y: number, z: number) {
  const t: Tome = { ...leaf(), x, y, z, time: 0, rot: 0, rotO: 0, aim: 0, mesh: null, shut: false }; tomes.set(k, t);
  bookStuff().then(({ parts, map }) => { if (tomes.get(k) !== t) return; t.parts = parts; const m = t.mesh = new THREE.Mesh(bookGeo(parts), new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide })); m.scale.setScalar(1 / 16); m.rotation.order = 'YXZ'; m.rotation.z = 80 * PI / 180; m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 9); scene.add(m); wake(); }).catch(mc.noteErr);
}
/** bookAnimationTick */
function tick(t: Tome) {
  const w = walker, dx = w ? w.x - t.x : 0, dz = w ? w.z - t.z : 0, near = !!w && dx * dx + (w.y - t.y) ** 2 + dz * dz < 9; t.rotO = t.rot;
  if (near) { t.aim = Math.atan2(dz, dx); if (t.open + .1 < .5 || Math.random() < 1 / 40) turnPage(t); } else t.aim += .02;
  t.rot = wrap(t.rot); t.rot += wrap(t.aim - t.rot) * .4; t.time++; leafTick(t, near ? .1 : -.1);
}
cellListeners.add(() => { for (const [k, t] of tomes) if (world.get(k) !== TABLE) drop(k, t); });
frameHooks.push(Object.assign((now: number) => {
  find(); if (!tomes.size) return false; acc = Math.min(acc + now - last, 250); last = now; if (!walker) { acc = 0; for (const t of tomes.values()) t.open = t.openO = 0; } /* в редакторе книга лежит закрытой: кадры зря не гоняем */ while (acc >= 50) { acc -= 50; for (const t of tomes.values()) tick(t); } const a = acc / 50; let any = false;
  for (const t of tomes.values()) { const m = t.mesh; if (!m) continue; if (!(m.visible = t.y <= st.cutY && Math.hypot(t.x - cam.position.x, t.y - cam.position.y, t.z - cam.position.z) < FAR)) continue; any = true;
    const time = t.time + a, open = mix(t.openO, t.open, a); if (open > 0 || !t.shut) { poseBook(m.geometry, t.parts!, time, mix(t.flipO, t.flip, a), open); t.shut = open === 0; }
    m.position.set(t.x, t.y + .35 + Math.sin(time * .1) * .01, t.z); m.rotation.y = -(t.rotO + wrap(t.rot - t.rotO) * a); }
  return any && !!walker;
}, { tag: 'книги столов' }));

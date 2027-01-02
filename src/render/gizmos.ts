// Линии отладки: хитбоксы (F3+B, EntityHitboxDebugRenderer) и границы чанков (F3+G, ChunkBorderRenderer). Включает их client/ui/debug.ts.
// ponytail: все линии — в одну точку экрана: толще WebGL не умеет, а в игре границы — 4. Нет рамок у картин и рамок предметов, жёлтой черты под седоком
import * as THREE from 'three';
import { early } from './lit.ts';
import { cam, scene, wake } from './scene.ts';
import { mobs, part } from './mobs.ts';
import { LOOKS } from './mob/kinds.ts';
import { dragonBoxes } from './mob/monster/enderDragon.ts';
import { bodyOf } from '../core/entity/kinds.ts';
import { drops } from './ents.ts';
import { simBoxes, world } from '../editor/edit.ts';
import { lerp, wrap } from './mob/view.ts';

/** что показывать; self — игрок, если виден со стороны: низ, рост, глаза, куда смотрит */
export const gizmos = { boxes: false, chunks: false, self: null as null | (() => { x: number, y: number, z: number, h: number, eye: number, yaw: number, pitch: number } | null) };
class Lines {
  pos: number[] = []; col: number[] = []; private c = new THREE.Color(); readonly mesh: THREE.LineSegments;
  constructor(top = false) { this.mesh = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: !top, transparent: top, fog: false })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = top ? 9 : 0; scene.add(this.mesh); }
  line(a: number[], b: number[], color: number) { const { r, g, b: bl } = this.c.setHex(color); this.pos.push(...a, ...b); this.col.push(r, g, bl, r, g, bl); }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number) {
    for (const [a, b] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p, i, l) => [p, l[(i + 1) % 4]])) { for (const y of [y0, y1]) this.line([a[0], y, a[1]], [b[0], y, b[1]], color); this.line([a[0], y0, a[1]], [a[0], y1, a[1]], color); }
  }
  /** стрелка: наконечник — десятая часть длины, 0,1…1 (ArrowGizmo) */
  arrow(a: THREE.Vector3, b: THREE.Vector3, color: number) {
    const d = b.clone().sub(a), n = Math.min(1, Math.max(.1, d.length() * .1)), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()); this.line(a.toArray(), b.toArray(), color);
    for (const t of [[-n, n, 0], [-n, 0, n], [-n, -n, 0], [-n, 0, -n]]) this.line(new THREE.Vector3(...t).applyQuaternion(q).add(b).toArray(), b.toArray(), color);
  }
  show() {
    const g = this.mesh.geometry, n = this.pos.length / 3, was = g.attributes.position as THREE.BufferAttribute | undefined;
    if (!was || was.count < n) { g.dispose(); for (const k of ['position', 'color']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(Math.ceil(n * 1.5) * 3), 3)); }
    for (const [k, v] of [['position', this.pos], ['color', this.col]] as const) { const a = g.attributes[k] as THREE.BufferAttribute; (a.array as Float32Array).set(v); a.needsUpdate = true; }
    g.setDrawRange(0, n); this.mesh.visible = n > 0; this.pos = []; this.col = [];
  }
}
let bodies: Lines | null = null, grid: Lines | null = null, cell: Lines | null = null, gridAt = '';
const R = Math.PI / 180;
function living(l: Lines, x: number, y: number, z: number, w: number, h: number, eye: number, yaw: number, pitch: number) {
  const r = w / 2; l.box(x - r, y, z - r, x + r, y + h, z + r, 0xffffff); l.box(x - r, y + eye - .01, z - r, x + r, y + eye + .01, z + r, 0xff0000);
  const a = new THREE.Vector3(x, y + eye, z), c = Math.cos(pitch * R); l.arrow(a, a.clone().add(new THREE.Vector3(-Math.sin(yaw * R) * c, -Math.sin(pitch * R), Math.cos(yaw * R) * c).multiplyScalar(2)), 0x0000ff);
}
/** сторона предмета на земле и снарядов (EntityTypes) */
const thing = (item: string, dir: unknown, big = 0) => big || (!dir ? .25 : /_arrow|trident|^xp|experience/.test(item) ? .5 : /dragon_fireball/.test(item) ? 1 : /skull_shot|fire_charge/.test(item) ? .3125 : .25);
function hitboxes() {
  const l = bodies ??= new Lines();
  for (const v of mobs.values()) {
    if (v.act >> 24 & 1) continue; const size = LOOKS[v.type].size?.(v), m = bodyOf(v.type, v.baby, size), p = v.obj.position; if (v.held) v.obj.updateMatrixWorld();
    living(l, p.x, p.y, p.z, m.w, m.h, m.eye, v.headO + wrap(v.head - v.headO) * part, lerp(part, v.pitchO, v.pitch));
    if (v.type === 'ender_dragon') for (const b of dragonBoxes(v)) l.box(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, 0x40ff00);
  }
  const box = (p: THREE.Vector3, low: number, w: number, h: number) => l.box(p.x - w / 2, p.y + low, p.z - w / 2, p.x + w / 2, p.y + low + h, p.z + w / 2, 0xffffff);
  for (const d of drops.values()) if (!d.taken) { const s = thing(d.item, d.dir, d.big); box(d.o.position, 0, s, s); }
  for (const [p, low, w, h] of simBoxes()) box(p, low, w, h);
  const me = gizmos.self?.(); if (me) living(l, me.x, me.y, me.z, .6, me.h, me.eye, me.yaw, me.pitch); l.show();
}
/** границы чанка, где игрок: жёлтым — через 2 блока, бирюзовым — через 4 (по высоте 8), синим — куб 16×16×16, красным — углы соседей */
function borders() {
  const X = Math.floor(cam.position.x + .5) >> 4, Y = Math.floor(cam.position.y + .5) >> 4, Z = Math.floor(cam.position.z + .5) >> 4, k = [X, Y, Z, world.min].join(); if (k === gridAt) return; gridAt = k;
  const l = grid ??= new Lines(), x = X * 16 - .5, z = Z * 16 - .5, top = (world.min < 0 ? 320 : 256), y0 = world.min - .5, y1 = top - .5, BLUE = 0x4040ff, CELL = 0x009b9b, YEL = 0xffff00, up = (a: number, b: number, c: number) => l.line([a, y0, b], [a, y1, b], c);
  for (let i = -16; i <= 32; i += 16) for (let j = -16; j <= 32; j += 16) up(x + i, z + j, i < 0 || i > 16 || j < 0 || j > 16 ? 0xff0000 : BLUE);
  for (let i = 2; i < 16; i += 2) { const c = i % 4 ? YEL : CELL; up(x + i, z, c); up(x + i, z + 16, c); up(x, z + i, c); up(x + 16, z + i, c); }
  for (let y = world.min; y <= top; y += 2) { const c = y % 16 ? y % 8 ? YEL : CELL : BLUE, q = [[x, z], [x, z + 16], [x + 16, z + 16], [x + 16, z]]; q.forEach((a, i) => l.line([a[0], y - .5, a[1]], [q[(i + 1) % 4][0], y - .5, q[(i + 1) % 4][1]], c)); }
  l.show(); const c = cell ??= new Lines(true); c.box(x, Y * 16 - .5, z, x + 16, Y * 16 + 15.5, z + 16, BLUE); c.show();
}
early.push(() => {
  if (gizmos.boxes) { hitboxes(); wake(); } else if (bodies?.mesh.visible) bodies.mesh.visible = false;
  if (gizmos.chunks) borders(); else if (gridAt) { gridAt = ''; grid!.mesh.visible = cell!.mesh.visible = false; }
});

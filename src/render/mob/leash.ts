// Поводок на экране (LeashFeatureRenderer, LeashKnotRenderer): лента крест-накрест из 24 полосок, провисает; на заборе — узел
import * as THREE from 'three';
import * as mc from '../../core/assets/mc.ts';
import { bodyOf } from '../../core/entity/kinds.ts';
import type { Leash } from '../../core/entity/leash.ts';
import { scene, wake } from '../scene.ts';
import { layer, geo } from './skins.ts';
import type { View } from './view.ts';

const N = 24, D = Math.PI / 180, mat = new THREE.MeshLambertMaterial({ vertexColors: true }) /* обе стороны — своими треугольниками: DoubleSide перевернул бы нормаль, и лента темнела бы */;
type Rope = { to: Leash['to'], m: THREE.Mesh, seen: string };
const ropes = new Map<number, Rope>(), knots = new Map<string, THREE.Group>();
/** где игрок держит поводок (рука); кто на поводке у игрока — для нажатий */
export const ropeHand: { f: (() => THREE.Vector3) | null } = { f: null };
export const leashOf = (id: number) => ropes.get(id)?.to;
export const leading = () => [...ropes.values()].some(r => r.to === 'me');
export const knotAt = (k: string) => knots.has(k);
/** Leashable.getLeashOffset: [доля высоты глаз, доля ширины вперёд] */
const AT: Record<string, [number, number]> = { bee: [.5, .2], snow_golem: [.75, .4], ocelot: [.5, .4], fox: [.55, .4], wolf: [.6, .4], parrot: [.5, .4], copper_golem: [.75, 0], rabbit: [.6, .4], iron_golem: [.875, .4], pig: [.6, .4], llama: [.75, .5], trader_llama: [.75, .5], happy_ghast: [0, 0], allay: [.6, .1], strider: [.6, .4] };

function strip() {
  const g = new THREE.BufferGeometry(), c: number[] = [], n: number[] = [], idx: number[] = [];
  for (const side of [0, 1]) for (let k = 0; k <= N; k++) { const q = k % 2 === side ? .7 : 1; for (let i = 0; i < 2; i++) { c.push(...new THREE.Color().setRGB(.5 * q, .4 * q, .3 * q, THREE.SRGBColorSpace).toArray()); n.push(0, 1, 0); } if (k < N) { const b = (side * (N + 1) + k) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b, b + 2, b + 1, b + 1, b + 2, b + 3); } }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 12), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m); return m;
}
export function setLeads(list: [number, Leash['to']][]) {
  const now = new Map(list); for (const [id, r] of ropes) if (!now.has(id)) { scene.remove(r.m); r.m.geometry.dispose(); ropes.delete(id); }
  for (const [id, to] of list) { const r = ropes.get(id); if (r) { r.to = to; r.seen = ''; } else ropes.set(id, { to, m: strip(), seen: '' }); }
  const tied = new Set(list.flatMap(([, to]) => Array.isArray(to) ? [to.join()] : [])); for (const [k, o] of knots) if (!tied.has(k)) { scene.remove(o); knots.delete(k); }
  for (const k of tied) if (!knots.has(k)) {
    const o = new THREE.Group(), [x, y, z] = k.split(',').map(Number); knots.set(k, o); o.position.set(x, y - .125, z); o.scale.set(-1 / 16, -1 / 16, 1 / 16); scene.add(o);
    layer({ m: 'leash_knot', t: 'lead_knot/lead_knot' }).then(({ json, skin }) => { for (const c of (json as any).children) o.add(new THREE.Mesh(geo(c.polys), skin[0])); wake(); }).catch(mc.noteErr);
  }
  wake();
}
/** каждый кадр: концы — за мобом и рукой. Двигается — нужна перерисовка */
export function dragRopes(mobs: Map<number, View>) {
  let live = false;
  for (const [id, r] of ropes) {
    const v = mobs.get(id), o = typeof r.to === 'number' ? mobs.get(r.to) : null, hand = r.to === 'me' ? ropeHand.f?.() : null; r.m.visible = !!v && !!(o || hand || Array.isArray(r.to)); if (!v || !r.m.visible) continue;
    const b = bodyOf(v.type, v.baby), [up, fwd] = AT[v.type] ?? [1, .4], a = v.obj.rotation.y, p = v.obj.position, s = [p.x - Math.sin(a) * b.w * fwd, p.y + b.eye * up, p.z - Math.cos(a) * b.w * fwd];
    const e = o ? [o.obj.position.x, o.obj.position.y + bodyOf(o.type, o.baby).eye * .7, o.obj.position.z] : hand ? hand.toArray() : [(r.to as number[])[0], (r.to as number[])[1] + .075, (r.to as number[])[2]];
    const key = s.concat(e).map(q => q.toFixed(3)).join(); if (key === r.seen) continue; r.seen = key; live = true;
    const [dx, dy, dz] = e.map((q, i) => q - s[i]), k = .025 / (Math.hypot(dx, dz) || 1), ox = dz * k, oz = dx * k, at = r.m.geometry.attributes.position as THREE.BufferAttribute; r.m.position.set(s[0], s[1], s[2]);
    for (const side of [0, 1]) for (let i = 0; i <= N; i++) { const t = i / N, y = dy > 0 ? dy * t * t : dy - dy * (1 - t) * (1 - t), f = side ? 0 : .05, j = (side * (N + 1) + i) * 2; at.setXYZ(j, dx * t - ox, y + f, dz * t + oz); at.setXYZ(j + 1, dx * t + ox, y + .05 - f, dz * t - oz); }
    at.needsUpdate = true;
  }
  return live;
}

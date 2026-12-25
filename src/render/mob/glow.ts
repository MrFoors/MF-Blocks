// Свечение (эффект glowing: спектральная стрела): белый контур, виден и сквозь стены (в игре — слой outline).
// Два прохода по сетке моба: сам он — в трафарет, расширенный силуэт — вокруг него. ponytail: без размытия края; своего контура игрок не видит
import * as THREE from 'three';
import type { View } from './view.ts';

const shape = new THREE.MeshBasicMaterial({ colorWrite: false, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
const size = { value: new THREE.Vector2(.005, .01) }, edge = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc });
edge.onBeforeCompile = s => { s.uniforms.rim = size; s.vertexShader = 'uniform vec2 rim;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvec2 rd = (projectionMatrix * modelViewMatrix * vec4(normal, 0.)).xy; if (dot(rd, rd) > 0.) gl_Position.xy += normalize(rd) * rim * gl_Position.w;'); };
/** углы коробок смотрят наружу по диагонали — иначе контур рвётся */
const round = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function rounded(g: THREE.BufferGeometry) {
  let o = round.get(g); if (o) return o; const p = g.attributes.position, n = g.attributes.normal, sum = new Map<string, number[]>(), key = (i: number) => [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(), out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = key(i), s = sum.get(k) ?? [0, 0, 0]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); sum.set(k, s); } for (let i = 0; i < p.count; i++) out.set(sum.get(key(i))!, i * 3);
  o = new THREE.BufferGeometry(); o.setAttribute('position', p); o.setAttribute('normal', new THREE.BufferAttribute(out, 3)); o.setIndex(g.index); round.set(g, o); return o;
}
export const GLOW = 1 << 26;
/** включить или убрать контур; модель собрали заново — тоже сюда */
export function halo(v: View) {
  const on = !!(v.act & GLOW); size.value.set(5 / innerWidth, 5 / innerHeight);
  for (const [m] of [...v.meshes, ...v.dyed]) {
    const old = m.children.filter(c => c.userData.glow); if (on === old.length > 0) continue; for (const c of old) m.remove(c); if (!on) continue; const g = rounded(m.geometry);
    [shape, edge].forEach((q, i) => { const c = new THREE.Mesh(g, q); c.userData.glow = true; c.renderOrder = 60 + i; m.add(c); });
  }
}

import '../client/ui/inventory.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import { st } from '../client/state.ts';
import { $ } from '../client/text.ts';
import { cam, canvas, ghost, scene } from '../render/scene.ts';

// ─── ЛИНЕЙКА ─────────────────────────────────────────────────────────────

export const rulerLine = new THREE.Group(); rulerLine.visible = false; scene.add(rulerLine);
export function showRuler() {
  rulerLine.clear();
  const { a, b } = st.ruler, Y = new THREE.LineBasicMaterial({ color:0xffd54a, depthTest:false });
  rulerLine.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), Y));
  for (const p of [a, b]) { const e = new THREE.LineSegments(ghost.geometry, Y); e.position.copy(p); rulerLine.add(e); }
  rulerLine.renderOrder = 5; rulerLine.visible = true;
  const d = b.clone().sub(a), n = v => Math.abs(v) + 1;
  $('rulerL').textContent = `X ${n(d.x)} · Y ${n(d.y)} · Z ${n(d.z)} · ↗ ${+d.length().toFixed(1)}`;
  $('rulerL').hidden = false;
}
export const rv = new THREE.Vector3();
export function placeRulerLabel() {
  if (!st.ruler?.b) return;
  rv.copy(st.ruler.a).add(st.ruler.b).multiplyScalar(.5).project(cam);
  const el = $('rulerL'), r = canvas.getBoundingClientRect();
  el.style.left = (rv.x + 1) / 2 * r.width + r.left + 'px'; el.style.top = (1 - rv.y) / 2 * r.height + r.top + 'px';
  el.style.visibility = rv.z < 1 ? 'visible' : 'hidden';
}

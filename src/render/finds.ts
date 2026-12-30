// Находка в подозрительном песке и гравии (BrushableBlockRenderer): выглядывает с той стороны, где чистят, — чем чище, тем дальше
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { bes, beListeners, cellListeners } from '../core/world/bes.ts';
import { brushable, found, type Find } from '../core/world/block/brushable.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { dropObj } from './ents.ts';
import { frameHooks, scene, wake } from './scene.ts';

const shown = new Map<string, { look: string, y: number, o: THREE.Group }>(), D = Math.PI / 180;
function sync(k: string) {
  const s = world.get(k), d = brushable(s) ? bes.get(k) as Find | undefined : undefined, dust = +(/dusted=(\d)/.exec(s ?? '')?.[1] ?? 0), look = found(d) && d.hit_direction !== undefined && dust ? `${dust},${d.hit_direction},${found(d)!.id}` : '', was = shown.get(k);
  if ((was?.look ?? '') === look) return; if (was) { was.o.removeFromParent(); shown.delete(k); } wake(); if (!look) return;
  const [x, y, z] = k.split(',').map(Number), o = new THREE.Group(), me = { look, y, o }, side = d!.hit_direction!, off = dust * .075, p = [.5, 0, .5]; shown.set(k, me); // translations
  if (side === 0) p[1] = -.23 - off; else if (side === 1) p[1] = .25 + off; else if (side === 2) p[2] = .25 - off; else if (side === 3) p[2] = .73 + off; else if (side === 4) p[0] = .25 - off; else p[0] = .73 + off;
  o.position.set(x - .5 + p[0], y + p[1], z - .5 + p[2]); o.rotation.y = (75 + (side > 3 ? 90 : 0) + 11) * D; o.scale.setScalar(.5);
  dropObj(mc.fromComp(found(d)!.id.replace('minecraft:', ''), (found(d)!.components ?? null) as any), 'fixed').then(m => { if (shown.get(k) !== me) return; o.add(m); scene.add(o); wake(); }).catch(mc.noteErr);
}
const watch = new Set<string>(); // где чистили: слой песка меняется без новых данных клетки
beListeners.add(k => { if ((bes.get(k) as Find | undefined)?.hit_direction !== undefined) watch.add(k); else if (!watch.delete(k)) return; sync(k); });
cellListeners.add(() => { for (const k of watch) sync(k); });
frameHooks.push(() => { for (const s of shown.values()) s.o.visible = s.y <= st.cutY; return false; });

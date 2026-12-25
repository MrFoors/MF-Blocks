// Еда на костре (CampfireRenderer): до четырёх кусков лежат по углам, каждый — плоско, размером 3/8 блока. Дальше 64 блоков не рисуется, как в игре
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { bes, beListeners, cellListeners } from '../core/world/bes.ts';
import type { Container, Stack } from '../core/world/containers.ts';
import { coreHooks, world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { dropObj } from './ents.ts';
import { cam, frameHooks, scene, wake } from './scene.ts';

const FACE: Record<string, number> = { south: 0, west: 1, north: 2, east: 3 }, fire = (s: string | undefined) => !!s && /^minecraft:(soul_)?campfire\[/.test(s);
type Seen = { look: string, x: number, y: number, z: number, o: THREE.Group };
const shown = new Map<string, Seen>(), kept = new Map<string, Promise<THREE.Group>>();
/** модель одна на вид еды: у копий общая геометрия */
const model = (n: string) => { let p = kept.get(n); if (!p) kept.set(n, p = dropObj(n, 'fixed')); return p; };
export const foodOn = (k: string) => ((bes.get(k) as Container | undefined)?.Items ?? []).filter((i: Stack) => i.count > 0);
const SIDE = [[0, 1], [-1, 0], [0, -1], [1, 0]];
/** угол, где лежит кусок: [x, z] от середины блока (CampfireBlockEntity.particleTick) */
export const corner = (facing: string, slot: number) => { const i = (slot + (FACE[facing] ?? 0)) % 4, a = SIDE[i], b = SIDE[(i + 1) % 4]; return [(b[0] - a[0]) * .3125, (b[1] - a[1]) * .3125]; };
function sync(k: string) {
  const s = world.get(k), l = fire(s) ? foodOn(k) : [], look = l.length ? s!.replace(/.*facing=(\w+).*/, '$1') + l.map(i => i.Slot + i.id).join() : '', was = shown.get(k); if ((was?.look ?? '') === look) return;
  if (was) { was.o.removeFromParent(); shown.delete(k); } wake(); if (!look) return;
  const [x, y, z] = k.split(',').map(Number), o = new THREE.Group(), me = { look, x, y, z, o }, f = FACE[look.replace(/\d.*/s, '')] ?? 0; o.position.set(x, y + .44921875 - .5, z); shown.set(k, me);
  for (const i of l) model(mc.fromComp(i.id.replace('minecraft:', ''), i.components ?? null)).then(m => {
    if (shown.get(k) !== me) return; const turn = new THREE.Group(), lie = new THREE.Group(), at = new THREE.Group(); turn.rotation.y = -((i.Slot + f) % 4) * Math.PI / 2; lie.rotation.x = Math.PI / 2; at.position.set(-.3125, -.3125, 0); at.scale.setScalar(.375);
    at.add(m.clone()); lie.add(at); turn.add(lie); o.add(turn); if (!o.parent) scene.add(o); wake();
  }).catch(mc.noteErr);
}
beListeners.add(k => { if (fire(world.get(k)) || shown.has(k)) sync(k); });
cellListeners.add(() => { for (const k of [...shown.keys()]) sync(k); }); // сломали, повернули
coreHooks.loaded = () => { for (const k of [...shown.keys(), ...bes.keys()]) sync(k); };
frameHooks.push(() => { for (const s of shown.values()) s.o.visible = s.y <= st.cutY && (s.x - cam.position.x) ** 2 + (s.y - cam.position.y) ** 2 + (s.z - cam.position.z) ** 2 < 4096; return false; });

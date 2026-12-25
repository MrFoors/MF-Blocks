// Рассадник: моб крутится внутри (SpawnerRenderer, BaseSpawner.clientTick): игрок рядом — кружится всё быстрее к следующему появлению, вокруг огоньки и дым.
// Дальше 32 блоков и вне экрана моба не рисуем — внутри он в полблока, а деталей у него до дюжины
import * as THREE from 'three';
import { bes, beListeners } from '../core/world/bes.ts';
import { isNest, numOf, type Nest } from '../core/world/block/entity/spawner.ts';
import { MOBS, bodyOf } from '../core/entity/kinds.ts';
import type { Mob } from '../core/entity/mob.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { walker } from '../client/walk.ts';
import { doll } from './mobs.ts';
import { particle } from './particles.ts';
import { cam, frameHooks, scene, wake } from './scene.ts';

type Cage = { x: number, y: number, z: number, type?: string, /** getSpawnDelay на клиенте — своё: ядро присылает только начало отсчёта */ wait: number, spin: number, was: number, range: number, obj: THREE.Group | null };
const cages = new Map<string, Cage>(), D = Math.PI / 180, FAR = 32;
const drop = (c: Cage) => { c.obj?.removeFromParent(); c.obj = null; };
/** окрас по умолчанию — как у только что созданного (виды без него — пусто) */
const coat = (type: string) => { try { return MOBS[type].coat?.({ type, id: 0, x: 0, y: 0, z: 0, age: 0, hp: MOBS[type].hp, color: 'white', mem: {} } as Mob) ?? ''; } catch { return ''; } };
function show(c: Cage) {
  const type = c.type!, b = bodyOf(type, false), big = Math.max(b.w, b.h), k = .53125 / Math.max(1, big), o = c.obj = new THREE.Group(), lean = new THREE.Group(); lean.position.y = -.2; lean.rotation.x = -30 * D; lean.scale.setScalar(k); lean.add(doll(type, coat(type))); o.add(lean); o.position.set(c.x, c.y - .1, c.z); scene.add(o);
}
function look(k: string) {
  const s = world.get(k), d = bes.get(k) as Nest | undefined, c = cages.get(k); if (!isNest(s) || !d) { if (c) { drop(c); cages.delete(k); } return; }
  const type = d.spawn && MOBS[d.spawn] ? d.spawn : undefined, [x, y, z] = k.split(',').map(Number); if (c) { if (c.type !== type) { drop(c); c.type = type; } c.range = numOf(d, 'RequiredPlayerRange'); wake(); return; }
  cages.set(k, { x, y, z, type, wait: numOf(d, 'Delay'), spin: 0, was: 0, range: numOf(d, 'RequiredPlayerRange'), obj: null }); wake();
}
beListeners.add(k => { if (cages.has(k) || isNest(world.get(k))) look(k); });
/** ядро: родились (levelEvent 2004) или начался новый отсчёт */
export function nestFx(what: string, x: number, y: number, z: number, wait = 200) {
  const c = cages.get(`${x},${y},${z}`); if (what === 'nestWait') { if (c) c.wait = wait; return; }
  for (let i = 0; i < 20; i++) { const at = [x, y, z].map(v => v + .5 + (Math.random() - .5) * 2) as [number, number, number]; particle('smoke', ...at); particle('flame', ...at); }
}
let last = 0, n = 0; const ball = new THREE.Sphere(new THREE.Vector3(), .9), fr = new THREE.Frustum(), pv = new THREE.Matrix4();
frameHooks.push(now => {
  if (now - last > 1000) last = now - 50; let live = false; const w = walker;
  while (now - last >= 50) { last += 50; if (++n % 20 === 0) for (const [k, d] of bes) if ('spawn' in d && !cages.has(k)) look(k); // открыли другой мир
    for (const [k, c] of cages) {
      if (n % 20 === 0) look(k); c.was = c.spin; if (!c.type || !w || w.life?.dead || (w.x - c.x) ** 2 + (w.y + .5 - c.y - .5) ** 2 + (w.z - c.z) ** 2 >= c.range ** 2) continue;
      const r = Math.random, at: [number, number, number] = [c.x + r(), c.y + r(), c.z + r()]; particle('smoke', ...at); particle('flame', ...at); if (c.wait > 0) c.wait--; c.spin = c.spin + 1000 / (c.wait + 200); if (c.spin >= 360) { c.spin -= 360; c.was -= 360; }
    } }
  if (!cages.size) return false; fr.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const t = (now - last) / 50;
  for (const c of cages.values()) {
    const near = !!c.type && c.y <= st.cutY && cam.position.distanceToSquared(ball.center.set(c.x, c.y, c.z)) < FAR * FAR && fr.intersectsSphere(ball); if (near && !c.obj) { show(c); live = true; } if (!c.obj) continue;
    c.obj.visible = near; if (near && c.spin !== c.was) live = true; c.obj.rotation.y = (c.was + (c.spin - c.was) * t) * 10 * D;
  }
  return live;
});

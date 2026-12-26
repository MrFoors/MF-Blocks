// Морской источник (ConduitRenderer): спит — просто блок в куске; работает — клетка парит и крутится, вокруг два слоя ветра, внутри глаз (открыт, когда охотится) и частицы от рамки
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { besLoaded } from '../core/world/bes.ts';
import { frame, isConduit } from '../core/world/block/entity/conduit.ts';
import { parse, str } from '../core/world/blocks.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { bare, dirty } from './chunks.ts';
import { mobView } from './mobs.ts';
import { conduitHook, particle, preload } from './particles.ts';
import { cam, frameHooks, gfx, scene, wake } from './scene.ts';
import { cuboid } from './spin.ts';

type Sea = { x: number, y: number, z: number, hunts: boolean, target: number | null, t: number, ring: number[][], state: string, obj: THREE.Group, cage?: THREE.Mesh, wind: THREE.Mesh[], eye?: THREE.Mesh };
const seas = new Map<string, Sea>(), AXIS = new THREE.Vector3(.5, 1, .5).normalize(), FAR = 64, BLOW = 3; // ветер: кадр — 3 тика
const mat = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide });
type Stuff = { cage: THREE.Material, open: THREE.Material, shut: THREE.Material, blow: [THREE.Material, THREE.Texture, number][], geo: THREE.BufferGeometry[] }; let stuff: Promise<Stuff> | null = null;
const load = () => stuff ??= Promise.all(['cage', 'open_eye', 'closed_eye', 'wind', 'wind_vertical'].map(n => mc.texture('entity/conduit/' + n) as Promise<THREE.Texture>)).then(([cage, open, shut, ...blow]) => ({
  cage: mat(cage), open: mat(open), shut: mat(shut), geo: [cuboid(8, 8, 8, 32, 16), cuboid(16, 16, 16, 64, 32), cuboid(8, 8, 0, 16, 16)],
  blow: blow.map((t0): [THREE.Material, THREE.Texture, number] => { const t = t0.clone(), n = Math.max(1, Math.round(t.image.height / (t.image.width / 2))); t.repeat.set(1, 1 / n); t.needsUpdate = true; return [mat(t), t, n]; }),
})).catch(e => { stuff = null; throw e; });
const redraw = (s: Sea) => { world.redraw(s.x, s.y, s.z); dirty(); };
/** от ядра: клетка, работает ли, охотится ли, номер цели (−1 — нет) */
export function setConduit([x, y, z, on, hunts, target]: number[]) {
  const k = `${x},${y},${z}`, was = seas.get(k); if (!on) { if (was) drop(k, was); return; } const ring = frame((a, b, c) => world.get(`${a},${b},${c}`), x, y, z) ?? [], id = target < 0 ? null : target;
  if (was) { was.hunts = !!hunts; was.target = id; was.ring = ring; wake(); return; }
  const s = world.get(k); if (!s) return; const o: Sea = { x, y, z, hunts: !!hunts, target: id, t: 0, ring, state: s, obj: new THREE.Group(), wind: [] }; seas.set(k, o); preload('nautilus');
  load().then(q => { if (seas.get(k) !== o) return; const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const e = new THREE.Mesh(g, m); o.obj.add(e); return e; };
    o.cage = add(q.geo[0], q.cage); o.wind = [add(q.geo[1], q.blow[0][0]), add(q.geo[1], q.blow[0][0])]; o.eye = add(q.geo[2], q.shut); for (const m of [o.cage, ...o.wind, o.eye]) m.scale.setScalar(1 / 16); o.wind[1].scale.multiplyScalar(.875); o.wind[1].rotation.set(Math.PI, 0, Math.PI); o.eye.scale.multiplyScalar(2 / 3);
    o.obj.position.set(x, y, z); scene.add(o.obj); const p = parse(s); bare.set(k, str(p.name, { ...p.props, lid: 'off' })); redraw(o); wake(); }).catch(mc.noteErr);
}
function drop(k: string, s: Sea) { seas.delete(k); s.obj.removeFromParent(); if (bare.delete(k)) redraw(s); wake(); }
besLoaded.add(() => { for (const [k, s] of seas) drop(k, s); }); // другой мир — ядро пришлёт свои
const lift = (t: number) => { const h = Math.sin(t * .1) / 2 + .5; return h * h + h; };
/** animationTick: от рамки к источнику, у цели — вокруг неё */
function spark(s: Sea) {
  const y = s.y + 1 + lift(s.t + 35) * .3, r = Math.random; for (const [a, b, c] of s.ring) if (r() < .02) particle('nautilus', s.x, y, s.z, a - .5 + r(), b - 2 + r(), c - .5 + r());
  const m = s.target === null ? null : mobView(s.target); if (m) { const p = m.obj.position; particle('nautilus', p.x, p.y + 1, p.z, (r() - .5) * 3.6, r() * 1.8 - 1, (r() - .5) * 3.6); }
}
conduitHook.set = setConduit;
let acc = 0, last = 0;
frameHooks.push(Object.assign((now: number) => {
  acc = Math.min(acc + now - last, 250); last = now; if (!seas.size) return false; let ticks = 0; while (acc >= 50) { acc -= 50; ticks++; } const a = acc / 50; let any = false;
  for (const [k, s] of seas) {
    if (!isConduit(world.get(k))) { drop(k, s); continue; } const c = cam.position, near = s.y <= st.cutY && Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z) < FAR; s.obj.visible = near;
    for (let i = 0; i < ticks; i++) { s.t++; if (near && gfx.anim) spark(s); } if (!near || !s.cage || !s.eye) continue; any = true;
    const t = s.t + a, h = lift(t) * .2 - .2, phase = Math.floor(s.t / 66) % 3; s.cage.position.y = s.eye.position.y = h; s.cage.quaternion.setFromAxisAngle(AXIS, t * -.0375);
    s.wind[0].rotation.set(phase === 1 ? Math.PI / 2 : 0, 0, phase === 2 ? Math.PI / 2 : 0); s.eye.quaternion.copy(cam.quaternion).multiply(TURN);
    stuff!.then(q => { const [m, map, n] = q.blow[phase === 1 ? 1 : 0]; s.wind[0].material = s.wind[1].material = m; map.offset.y = 1 - (Math.floor(s.t / BLOW) % n + 1) / n; s.eye!.material = s.hunts ? q.open : q.shut; }).catch(() => { });
  }
  return any && gfx.anim;
}, { tag: 'морской источник' }));
const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));

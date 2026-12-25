// Крышки (ChestRenderer, ShulkerBoxRenderer, BarrelBlock): открыл — сундук откидывает крышку, шалкер поднимает её с поворотом, бочка раскрыта, пока открыто окно.
// Полсекунды в каждую сторону (ChestLidController, ShulkerBoxBlockEntity: по 0,1 за тик). Пока крышка движется, в куске — блок без неё (chunks.ts, bare), а крышка — отдельная модель
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { parse, str } from '../core/world/blocks.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { bare, dirty, pending, queued } from './chunks.ts';
import { frameHooks, scene, wake } from './scene.ts';

type Lid = { x: number, y: number, z: number, state: string, /** сколько раз открыт (игрок, медный голем) */ opens: number, /** насколько открыт 0…1 */ k: number, obj: THREE.Group | null, turn: THREE.Group | null, shut?: boolean };
const lids = new Map<string, Lid>(), TURN: Record<string, number> = { north: 0, east: 90, south: 180, west: 270 }, D = Math.PI / 180;
const LIE: Record<string, [number, number]> = { up: [0, 0], down: [180, 0], north: [90, 0], south: [90, 180], east: [90, 90], west: [90, 270] }; // как FACING_XY в mc.ts
const half = (s: string, lid: string, more = {}) => { const { name, props } = parse(s); return str(name, { ...props, ...more, lid }); };
const box = (s: string) => /shulker_box\b/.test(s), redraw = (l: Lid) => { world.redraw(l.x, l.y, l.z); dirty(); };

/** шалкер полый: видно и изнутри (entityCutout — без отсечения) */
const insides = new Map<string, THREE.Material>();
function sided(m: THREE.Material, side: THREE.Side) { const k = m.uuid + side; let q = insides.get(k); if (!q) { insides.set(k, q = m.clone()); q.side = side; q.onBeforeCompile = m.onBeforeCompile; } return q; }

export function openLid(k: string, on: boolean) {
  let l = lids.get(k); if (l) { l.opens = Math.max(0, l.opens + (on ? 1 : -1)); if (on) l.shut = false; if (l.state.includes('barrel') && !l.opens) drop(k, l); wake(); return; }
  const s = world.get(k); if (!on || !s || !/^minecraft:(\w*chest|barrel|\w*shulker_box)\b/.test(s)) return; const [x, y, z] = k.split(',').map(Number);
  lids.set(k, l = { x, y, z, state: s, opens: 1, k: 0, obj: null, turn: null }); const me = l, base = s.includes('barrel') ? s.replace('open=false', 'open=true') : half(s, 'off');
  Promise.all([mc.template(base), base.includes('barrel') ? null : mc.template(half(s, 'only', box(s) ? { facing: 'up' } : { facing: 'north' }))]).then(([b, t]: any[]) => {
    if (lids.get(k) !== me) return; bare.set(k, base); redraw(me); if (!t) return;
    const o = me.obj = new THREE.Group(), turn = me.turn = new THREE.Group(), p = parse(s).props, at = box(s) ? [0, 0, 0] : [0, 9 / 16 - .5, 15 / 16 - .5]; // петля сундука — сзади, на высоте 9
    for (const q of t.parts) { const m = new THREE.Mesh(q.geo, box(s) ? sided(q.mat, THREE.DoubleSide) : q.mat); m.position.set(-at[0], -at[1], -at[2]); m.receiveShadow = true; turn.add(m); }
    turn.position.set(at[0], at[1], at[2]); o.add(turn); o.position.set(x, y, z);
    if (box(s)) { const [a, b] = LIE[p.facing ?? 'up']; o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeRotationY(-b * D).multiply(new THREE.Matrix4().makeRotationX(-a * D))); } else o.rotation.y = -(TURN[p.facing] ?? 0) * D;
    if (box(s)) for (const q of b.parts) { const m = new THREE.Mesh(q.geo, sided(q.mat, THREE.BackSide)); m.position.set(x, y, z); o.add(m); m.applyMatrix4(o.matrix.compose(o.position, o.quaternion, o.scale).invert()); } // дно изнутри: снаружи его рисует кусок
    scene.add(o); pose(me); wake();
  }).catch(mc.noteErr);
}
function drop(k: string, l: Lid) { lids.delete(k); if (bare.delete(k)) redraw(l); l.obj?.removeFromParent(); }
function pose(l: Lid) {
  if (!l.turn) return; l.obj!.visible = l.y <= st.cutY; if (box(l.state)) { l.turn.position.y = l.k * .5; l.turn.rotation.y = -270 * D * l.k; } else l.turn.rotation.x = (1 - (1 - l.k) ** 3) * Math.PI / 2;
}
let last = 0;
frameHooks.push(now => {
  const dt = Math.min(100, now - last) / 500; last = now; let moves = false;
  for (const [k, l] of lids) {
    if (world.get(k) !== l.state) { drop(k, l); continue; } if (!l.turn) continue; // сломали, повернули — крышки больше нет; ещё грузится
    const to = l.opens ? 1 : 0, was = l.k; l.k = to > l.k ? Math.min(to, l.k + dt) : Math.max(to, l.k - dt); if (l.k !== was) { pose(l); moves = true; }
    if (!to && !l.k) { if (!l.shut) { l.shut = true; bare.delete(k); redraw(l); } else if (!queued && !pending.size) { lids.delete(k); l.obj!.removeFromParent(); } moves = true; } // закрылась: сперва кусок с крышкой, потом убрать модель — без мигания
    else if (to && !bare.has(k)) { bare.set(k, half(l.state, 'off')); redraw(l); }
  }
  return moves;
});

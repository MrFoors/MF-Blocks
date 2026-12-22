// Броня на игроке (HumanoidArmorLayer, EquipmentLayerRenderer): коробки чуть больше тела, прицеплены к частям модели — двигаются вместе с ними.
// Размеры — HumanoidModel.createArmorMeshSet: шлем, нагрудник и ботинки +1 пиксель, поножи +0.5 (ноги ещё −0.1); картинка 64×32.
// Вид и слои — из игры (equipment/*.json); кожа — цвет краски или коричневый. ponytail: отделки, блеска чар, элитр на спине и голов на голове пока нет
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { GEAR } from '../core/world/gen/items.ts';
import { bare, type It } from '../core/player/inventory.ts';
import { parts } from './player.ts';

/** коробка как в модели игры (ModelPart.Cube): место на картинке, угол, размер, раздутие, зеркально (левые рука и нога) */
export function cube(u: number, v: number, [x, y, z]: number[], [w, h, d]: number[], g: number, mirror: boolean, tw = 64, th = 32) {
  const X = [x - g, x + w + g], Y = [y - g, y + h + g], Z = [z - g, z + d + g]; if (mirror) X.reverse();
  const P = (a: number, b: number, c: number) => [X[a], Y[b], Z[c]], u1 = u + d, u2 = u1 + w, u4 = u2 + d, v1 = v + d, v2 = v1 + h;
  const faces: [number[][], number, number, number, number, number[]][] = [ // углы, картинка (u0 v0 u1 v1), нормаль
    [[P(1, 0, 1), P(0, 0, 1), P(0, 0, 0), P(1, 0, 0)], u1, v, u2, v1, [0, -1, 0]], [[P(1, 1, 0), P(0, 1, 0), P(0, 1, 1), P(1, 1, 1)], u2, v1, u2 + w, v, [0, 1, 0]],
    [[P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0)], u, v1, u1, v2, [mirror ? 1 : -1, 0, 0]], [[P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0)], u1, v1, u2, v2, [0, 0, -1]],
    [[P(1, 0, 1), P(1, 0, 0), P(1, 1, 0), P(1, 1, 1)], u2, v1, u4, v2, [mirror ? -1 : 1, 0, 0]], [[P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], u4, v1, u4 + w, v2, [0, 0, 1]]];
  const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const [c, a0, b0, a1, b1, n] of faces) { const b = pos.length / 3; [[a1, b0], [a0, b0], [a0, b1], [a1, b1]].forEach(([s, t], i) => { pos.push(...c[i]); uv.push(s / tw, 1 - t / th); nrm.push(...n); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  return { pos, uv, nrm, idx };
}
type Box = [string, number, number, number[], number[], boolean];
const HEAD: Box[] = [['head', 0, 0, [-4, -8, -4], [8, 8, 8], false], ['head', 32, 0, [-4, -8, -4], [8, 8, 8], false]], BODY: Box = ['body', 16, 16, [-4, 0, -2], [8, 12, 4], false],
  ARMS: Box[] = [['right_arm', 40, 16, [-3, -2, -2], [4, 12, 4], false], ['left_arm', 40, 16, [-1, -2, -2], [4, 12, 4], true]], LEGS: Box[] = [['right_leg', 0, 16, [-2, 0, -2], [4, 12, 4], false], ['left_leg', 0, 16, [-2, 0, -2], [4, 12, 4], true]];
const SLOTS: [string, Box[], number][] = [['feet', LEGS, 1], ['legs', [BODY, ...LEGS], .5], ['chest', [BODY, ...ARMS], 1], ['head', HEAD, 1]];
const mats = new Map<string, THREE.MeshLambertMaterial>(); let key = '', on: THREE.Object3D | null = null, meshes: THREE.Mesh[] = [];
async function material(tex: string, color: number) {
  const k = tex + color; let m = mats.get(k); if (m) return m; const t = await (mc.texture(tex) as Promise<THREE.Texture>), c = t.clone(); c.magFilter = c.minFilter = THREE.NearestFilter; c.generateMipmaps = false; c.needsUpdate = true;
  m = mats.get(k) ?? new THREE.MeshLambertMaterial({ map: c, alphaTest: .1, side: THREE.DoubleSide, color }); mats.set(k, m); return m;
}
const dye = (it: It) => { const d = ((it.components ?? {}) as Record<string, any>)['minecraft:dyed_color']; return typeof d === 'number' ? d : d?.rgb as number | undefined; };
/** надеть на модель: ботинки, поножи, нагрудник, шлем (слоты 36…39). Зовётся каждый кадр — пересобирает, только если что-то сменилось */
export const armorReady: { f?: () => void } = {}; // картинка брони пришла — перерисовать фигурку в инвентаре (она рисуется не каждый кадр)
export function wearArmor(items: (It | null)[]) {
  const list = items.map((it, i) => { const g = it && GEAR[bare(it.id)]; return g?.a && g.s === SLOTS[i][0] ? [g.a, dye(it!)] as [string, number | undefined] : null; }), k = JSON.stringify(list);
  if (k === key && on === parts.head) return; key = k; on = parts.head; for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); } meshes = [];
  list.forEach(async (a, i) => { if (!a) return; const [, boxes, g] = SLOTS[i];
    try { const e = await mc.equipment(a[0]), dir = i === 1 ? 'humanoid_leggings' : 'humanoid';
      for (const [n, l] of (e.layers[dir] ?? []).entries()) { const color = l.dyeable ? a[1] ?? l.dyeable.color_when_undyed : 0xffffff; if (color == null) continue;
        const m = await material(`entity/equipment/${dir}/${l.texture.replace(/^minecraft:/, '')}`, color & 0xffffff); if (key !== k || on !== parts.head) return;
        boxes.forEach(([part, u, v, at, size, mir], bi) => { const c = cube(u, v, at, size, (part.endsWith('_leg') ? g - .1 : g) + (i === 3 && bi === 1 ? .5 : 0), mir), geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(c.nrm, 3)); geo.setIndex(c.idx);
          const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = n; parts[part].add(mesh); meshes.push(mesh); }); } armorReady.f?.(); } catch (err) { mc.noteErr(err); } });
}

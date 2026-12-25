// Броня на игроке (HumanoidArmorLayer, EquipmentLayerRenderer): коробки чуть больше тела, прицеплены к частям модели — двигаются вместе с ними.
// Размеры — HumanoidModel.createArmorMeshSet: шлем, нагрудник и ботинки +1 пиксель, поножи +0.5 (ноги ещё −0.1); картинка 64×32.
// Вид и слои — из игры (equipment/*.json); кожа — цвет краски или коричневый. Отделка — ещё один слой поверх (узор, перекрашенный палитрой материала). ponytail: блеска чар и голов на голове игрока пока нет
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { GEAR } from '../core/world/gen/items.ts';
import { bare, type It } from '../core/player/inventory.ts';
import { cube } from '../core/assets/cube.ts';
import { trimOf, type Trim } from '../core/player/smithing.ts';
import { held, parts } from './player.ts';
import { wake } from './scene.ts';

type Box = [string, number, number, number[], number[], boolean];
const HEAD: Box[] = [['head', 0, 0, [-4, -8, -4], [8, 8, 8], false], ['head', 32, 0, [-4, -8, -4], [8, 8, 8], false]], BODY: Box = ['body', 16, 16, [-4, 0, -2], [8, 12, 4], false],
  ARMS: Box[] = [['right_arm', 40, 16, [-3, -2, -2], [4, 12, 4], false], ['left_arm', 40, 16, [-1, -2, -2], [4, 12, 4], true]], LEGS: Box[] = [['right_leg', 0, 16, [-2, 0, -2], [4, 12, 4], false], ['left_leg', 0, 16, [-2, 0, -2], [4, 12, 4], true]];
const SLOTS: [string, Box[], number][] = [['feet', LEGS, 1], ['legs', [BODY, ...LEGS], .5], ['chest', [BODY, ...ARMS], 1], ['head', HEAD, 1]];
const mats = new Map<string, THREE.MeshLambertMaterial>(); 
async function material(tex: string, color: number) {
  const k = tex + color; let m = mats.get(k); if (m) return m; const t = await (mc.texture(tex) as Promise<THREE.Texture>), c = t.clone(); c.magFilter = c.minFilter = THREE.NearestFilter; c.generateMipmaps = false; c.needsUpdate = true;
  m = mats.get(k) ?? new THREE.MeshLambertMaterial({ map: c, alphaTest: .1, side: THREE.DoubleSide, color }); mats.set(k, m); return m;
}
async function trimMat(tex: string, pal: string) {
  const k = tex + pal; let m = mats.get(k); if (m) return m; const c = new THREE.CanvasTexture(await mc.paletted(tex, pal)); c.magFilter = c.minFilter = THREE.NearestFilter; c.generateMipmaps = false; c.colorSpace = (await (mc.texture(tex) as Promise<THREE.Texture>)).colorSpace;
  m = mats.get(k) ?? new THREE.MeshLambertMaterial({ map: c, alphaTest: .1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); mats.set(k, m); return m; // та же коробка поверх брони
}
const dye = (it: It) => { const d = ((it.components ?? {}) as Record<string, any>)['minecraft:dyed_color']; return typeof d === 'number' ? d : d?.rgb as number | undefined; };
/** надеть на модель: ботинки, поножи, нагрудник, шлем (слоты 36…39). Зовётся каждый кадр — пересобирает, только если что-то сменилось */
export const armorReady: { f?: () => void } = {}; // картинка брони пришла — перерисовать фигурку в инвентаре (она рисуется не каждый кадр)
const boxGeo = (u: number, v: number, at: number[], size: number[], g: number, mir: boolean) => { const c = cube(u, v, at, size, g, mir), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(c.nrm, 3)); geo.setIndex(c.idx); return geo; };
/** своя броня у каждой модели (игрок, стойка); up — ноги брони выше на столько пикселей (у стойки) */
export function wearer(up = 0) { let key = '', on: THREE.Object3D | null = null, meshes: THREE.Mesh[] = []; let wings: THREE.Group | null = null; return (parts: Record<string, THREE.Object3D>, items: (It | null)[], /** крылья: поворот левого и на сколько ниже (присел) */ fold: number[] = [Math.PI / 12, 0, -Math.PI / 12, 0]) => {
  if (wings) { const [l, r] = wings.children; l.rotation.set(fold[0], fold[1], fold[2], 'ZYX'); r.rotation.set(fold[0], -fold[1], -fold[2], 'ZYX'); l.position.y = r.position.y = fold[3]; }
  const list = items.map((it, i) => { const g = it && GEAR[bare(it.id)]; return g?.a && g.s === SLOTS[i][0] ? [g.a, dye(it!), trimOf(it)] as [string, number | undefined, Trim | null] : null; }), fly = bare(items[2]?.id ?? '') === 'elytra', k = JSON.stringify(list) + fly;
  if (k === key && on === parts.head) return; key = k; on = parts.head; for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); } meshes = []; wings?.removeFromParent(); wings = null;
  if (fly) mc.equipment('elytra').then(e => material('entity/equipment/wings/' + e.layers.wings[0].texture.replace(/^minecraft:/, ''), 0xffffff)).then(m => { // ElytraModel: два крыла за спиной, от корня модели
    if (key !== k || on !== parts.head) return; wings = new THREE.Group(); wings.position.z = 2; for (const s of [1, -1]) { const g = new THREE.Group(), w = new THREE.Mesh(boxGeo(22, 0, [s > 0 ? -10 : 0, 0, 0], [10, 20, 2], 1, s < 0), m); g.position.x = 5 * s; g.add(w); wings.add(g); meshes.push(w); } parts.body.parent!.add(wings); wake(); armorReady.f?.(); }).catch(mc.noteErr);
  list.forEach(async (a, i) => { if (!a) return; const [, boxes, g] = SLOTS[i];
    const put = (m: THREE.Material, n: number) => boxes.forEach(([part, u, v, at, size, mir], bi) => { const geo = boxGeo(u, v, at, size, (part.endsWith('_leg') ? g - .1 : g) + (i === 3 && bi === 1 ? .5 : 0), mir);
          const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = n; mesh.userData.armor = true; if (up && part.endsWith('_leg')) mesh.position.y = -up; parts[part].add(mesh); meshes.push(mesh); });
    try { const e = await mc.equipment(a[0]), dir = i === 1 ? 'humanoid_leggings' : 'humanoid';
      for (const [n, l] of (e.layers[dir] ?? []).entries()) { const color = l.dyeable ? a[1] ?? l.dyeable.color_when_undyed : 0xffffff; if (color == null) continue;
        const m = await material(`entity/equipment/${dir}/${l.texture.replace(/^minecraft:/, '')}`, color & 0xffffff); if (key !== k || on !== parts.head) return; put(m, n); }
      const t = a[2]; if (t) { const pal = e.trim_overrides?.find(o => o.when.material === 'minecraft:' + t.material)?.palette ?? 'minecraft:trim/' + t.material, m = await trimMat(`trims/entity/${dir}/${t.pattern}`, pal.replace('minecraft:', '')); if (key !== k || on !== parts.head) return; put(m, (e.layers[dir] ?? []).length); } armorReady.f?.(); } catch (err) { mc.noteErr(err); } });
}; }
const mine = wearer();
export const wearArmor = (items: (It | null)[], fold?: number[]) => mine(parts, items, fold);
/** вещь на части модели: at — куда её поставить */
const hung = (ctx: mc.ItemCtx, at: (g: THREE.Group) => void) => () => {
  let was = '', o: THREE.Object3D | null = null, on: THREE.Object3D | null = null;
  return (to: THREE.Object3D, it: It | null) => {
    const n = it ? mc.fromComp(bare(it.id), (it.components ?? null) as any) : ''; if (n === was && on === to) return; was = n; on = to; o?.removeFromParent(); o = null; if (!n) return;
    held(n, ctx).o.then(m => { if (was !== n || on !== to) return; const g = o = new THREE.Group(); g.userData.armor = true; at(g); g.children.length ? g.children[0].add(m.clone()) : g.add(m.clone()); to.add(g); wake(); armorReady.f?.(); }).catch(mc.noteErr);
  };
};
/** тыква или голова на голове (CustomHeadLayer) */
export const headItem = hung('head', g => { g.position.y = -4; g.rotation.y = Math.PI; g.scale.set(10, -10, -10); });
/** в левой руке (ItemInHandLayer): поворот X −90°, Y 180°, сдвиг (−1, 2, −10) пикселей */
export const inHand = hung('thirdperson_lefthand', g => { g.rotation.set(-Math.PI / 2, Math.PI, 0, 'XYZ'); const at = new THREE.Group(); at.position.set(-1, 2, -10); at.scale.setScalar(16); g.add(at); });

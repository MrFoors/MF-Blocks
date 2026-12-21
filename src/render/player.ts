// Модель игрока (5а): геометрия из игры (MF-GameDump → public/models/player.json, player_slim.json — PlayerModel: голова, тело, руки, ноги
// и второй слой скина), скин — 64×64, как в игре. Видна только в виде от третьего лица (в игре своё тело от первого лица не рисуется).
// Положение — как LivingEntityRenderer: поворот по Y на 180° − поворот тела, scale(-1, -1, 1), × 0.9375 (AvatarRenderer.scale), сдвиг −1.501
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { scene } from './scene.ts';

export const SKINS = ['steve', 'alex', 'ari', 'efe', 'kai', 'makena', 'noor', 'sunny', 'zuri']; // DefaultPlayerSkin: 9 скинов × широкие/узкие руки
export type Skin = { name: string, slim: boolean, own?: string }; // own — свой скин (картинка data:)

const root = new THREE.Group(), inner = new THREE.Group(); root.add(inner); root.visible = false; scene.add(root);
inner.matrixAutoUpdate = false;
inner.matrix.makeScale(-.9375, -.9375, .9375).multiply(new THREE.Matrix4().makeTranslation(0, -1.501, 0)).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16));
export const parts: Record<string, THREE.Group> = {}; // head, body, right_arm, left_arm, right_leg, left_leg (и слои: hat, jacket…) — для анимаций
const mat = new THREE.MeshLambertMaterial({ alphaTest: .1, side: THREE.DoubleSide });
let key = '';

function part(p: any): THREE.Group {
  const g = new THREE.Group(); g.position.set(p.x || 0, p.y || 0, p.z || 0); g.rotation.set(p.xRot || 0, p.yRot || 0, p.zRot || 0, 'ZYX');
  if (p.name) parts[p.name] = g;
  if (p.polys?.length) {
    const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
    for (const q of p.polys) { const b = pos.length / 3; for (let i = 0; i < 4; i++) { pos.push(q[i * 5], q[i * 5 + 1], q[i * 5 + 2]); uv.push(q[i * 5 + 3], 1 - q[i * 5 + 4]); nrm.push(q[20], q[21], q[22]); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setIndex(idx); g.add(new THREE.Mesh(geo, mat));
  }
  for (const c of p.children || []) g.add(part(c));
  return g;
}
const ownTex = (url: string) => new Promise<THREE.Texture>((ok, no) => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; ok(t); }; im.onerror = no; im.src = url; });
/** скин и руки (широкие — PlayerModelType.WIDE, узкие — SLIM): модель меняется, если сменились руки */
export async function setSkin(s: Skin) {
  const k = s.slim + (s.own ?? s.name); if (k === key) return; key = k;
  const [d, t] = await Promise.all([fetch('models/' + (s.slim ? 'player_slim' : 'player') + '.json').then(r => r.json()), s.own ? ownTex(s.own) : mc.texture(`entity/player/${s.slim ? 'slim' : 'wide'}/${s.name}`) as Promise<THREE.Texture>]);
  if (k !== key) return;
  for (const n in parts) delete parts[n];
  inner.clear(); inner.add(part(d)); t.needsUpdate = true; mat.map = t; mat.needsUpdate = true;
}
/** где игрок (ноги, координаты сцены), поворот тела и взгляд (градусы, как в игре); null — спрятать (вид от первого лица) */
export function placePlayer(p: { x: number, y: number, z: number, yaw: number, pitch: number } | null) {
  root.visible = !!p; if (!p) return;
  root.position.set(p.x, p.y, p.z); root.rotation.set(0, (180 - p.yaw) * Math.PI / 180, 0);
  if (parts.head) parts.head.rotation.x = p.pitch * Math.PI / 180; // HumanoidModel.setupAnim: head.xRot = xRot
}

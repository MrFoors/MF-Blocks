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

// ─── СКИН ИЗ КАРТИНКИ И ПО НИКУ ─────────────────────────────────────────
// Как SkinTextureDownloader.processLegacySkin: 64×32 (старые) → 64×64 (ноги и руки копируются зеркально на левую сторону),
// основной слой — без прозрачности (setNoAlpha), у старых второй слой головы целиком непрозрачный — убрать (doNotchTransparencyHack).
// Другие размеры игра отбрасывает — здесь null
export function fixSkin(im: HTMLImageElement): string | null {
  if (im.width !== 64 || im.height !== 32 && im.height !== 64) return null;
  const legacy = im.height === 32, cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d')!; g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, 64, 64), p = d.data;
  const at = (x: number, y: number) => (y * 64 + x) * 4;
  if (legacy) {
    const copy = (sx: number, sy: number, dx: number, dy: number, w: number, h: number) => { // copyRect(…, flipX = true)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = at(sx + x, sy + y), t = at(sx + dx + w - 1 - x, sy + dy + y); for (let k = 0; k < 4; k++) p[t + k] = p[s + k]; } };
    copy(4, 16, 16, 32, 4, 4); copy(8, 16, 16, 32, 4, 4); copy(0, 20, 24, 32, 4, 12); copy(4, 20, 16, 32, 4, 12); copy(8, 20, 8, 32, 4, 12); copy(12, 20, 16, 32, 4, 12);
    copy(44, 16, -8, 32, 4, 4); copy(48, 16, -8, 32, 4, 4); copy(40, 20, 0, 32, 4, 12); copy(44, 20, -8, 32, 4, 12); copy(48, 20, -16, 32, 4, 12); copy(52, 20, -8, 32, 4, 12);
  }
  const opaque = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p[at(x, y) + 3] = 255; };
  opaque(0, 0, 32, 16);
  if (legacy) { let solid = true; for (let y = 0; y < 32 && solid; y++) for (let x = 32; x < 64; x++) if (p[at(x, y) + 3] < 128) { solid = false; break; }
    if (solid) for (let y = 0; y < 32; y++) for (let x = 32; x < 64; x++) p[at(x, y) + 3] = 0; }
  opaque(0, 16, 64, 32); opaque(16, 48, 48, 64);
  g.putImageData(d, 0, 0); return cv.toDataURL('image/png');
}
export const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => ok(im); im.onerror = no; im.src = src; });
// Скин по нику лицензии. Mojang не пускает браузеры к своему API (нет CORS), поэтому — через открытые сервисы-посредники
// (ponytail: чужие сайты; потом — свой маленький сервер вместе с аккаунтами, тема 6). Профиль — как у Mojang (textures в base64:
// ссылка на скин и model: slim), сам скин — картинкой с посредника
const PROFILE = [(n: string) => `https://crafthead.net/profile/${n}`, (n: string) => `https://mc-heads.net/minecraft/profile/${n}`];
const SKIN = [(n: string) => `https://crafthead.net/skin/${n}`, (n: string) => `https://mc-heads.net/skin/${n}`];
export async function skinByNick(nick: string): Promise<{ data: string, slim: boolean } | null> {
  if (!/^[A-Za-z0-9_]{1,16}$/.test(nick)) return null;
  let slim = false, url = '', found = false;
  for (const f of PROFILE) try {
    const r = await fetch(f(nick)); if (r.status === 404 || r.status === 204) return null; if (!r.ok) continue;
    const j = await r.json(), tx = j.properties?.find((q: any) => q.name === 'textures')?.value; if (!tx) continue;
    const s = JSON.parse(atob(tx)).textures?.SKIN; slim = s?.metadata?.model === 'slim'; url = s?.url || ''; found = true; break;
  } catch { /* следующий посредник */ }
  if (found && !url) return { data: '', slim }; // у игрока нет своего скина — стандартный
  for (const src of [...SKIN.map(f => f(nick)), url.replace(/^http:/, 'https:')].filter(Boolean)) try { const d = fixSkin(await loadImg(src)); if (d) return { data: d, slim }; } catch { /* следующий */ }
  return null;
}

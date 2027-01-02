// Модель игрока (5а): геометрия из игры (MF-GameDump → public/models/player.json, player_slim.json — PlayerModel: голова, тело, руки, ноги
// и второй слой скина), скин — 64×64, как в игре. Видна только в виде от третьего лица (в игре своё тело от первого лица не рисуется).
// Положение — как LivingEntityRenderer: поворот по Y на 180° − поворот тела, scale(-1, -1, 1), × 0.9375 (AvatarRenderer.scale), сдвиг −1.501
import { spinAt, swirl } from './spin.ts';
import { ChartMesh, chartOf } from './item/chart.ts';
import * as THREE from 'three';
import { needles } from './item/needle.ts';
import * as mc from '../core/assets/mc.ts';
import { scene, hand, renderer, wake } from './scene.ts';
import { PACKED } from './mob/flock.ts';
import { geo, load as mobSkin } from './mob/skins.ts';
import { dropObj } from './ents.ts';
import { wearArmor } from './armor.ts';
import { SPEARS } from '../core/player/weapons.ts';
import type { It } from '../core/player/inventory.ts';
import { bite } from './item/food.ts';
import { D, RX, RY, RZ, T, lerp, type Use } from './item/pose.ts';
import { poseOf, useModel, useModels } from './item/poses.ts';
import { carried, isSpear as spear, thrust1, thrust3 } from './item/spear.ts';
export type { Use } from './item/pose.ts';

export const SKINS = ['steve', 'alex', 'ari', 'efe', 'kai', 'makena', 'noor', 'sunny', 'zuri']; // DefaultPlayerSkin: 9 скинов × широкие/узкие руки
export type Skin = { name: string, slim: boolean, own?: string, d3?: boolean }; // d3 — объёмный второй слой // own — свой скин (картинка data:)

const root = new THREE.Group(), tilt = new THREE.Group(), inner = new THREE.Group(); root.add(tilt); tilt.add(inner); root.visible = false; scene.add(root);
/** спит: куда головой; headless — смотрит сам, голова и шлем не заслоняют */
export const lying = { side: null as string | null, headless: false };
/** сдвиг к изножью на рост глаз и поворот (LivingEntityRenderer: sleepDirectionToRotation) */
const LIE: Record<string, number[]> = { south: [0, 1, 90], west: [-1, 0, 0], north: [0, -1, 270], east: [1, 0, 180] };
tilt.matrixAutoUpdate = false; // плавание и ползание: наклон тела (AvatarRenderer.setupRotations)
inner.matrixAutoUpdate = false;
inner.matrix.makeScale(-.9375, -.9375, .9375).multiply(new THREE.Matrix4().makeTranslation(0, -1.501, 0)).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16));
export const parts: Record<string, THREE.Group> = {}; // head, body, right_arm, left_arm, right_leg, left_leg (и слои: hat, jacket…) — для анимаций
const mat = new THREE.MeshLambertMaterial({ alphaTest: .1, side: THREE.DoubleSide });
let key = '';

function part(p: any, reg = true, pb: number[] | null = null): THREE.Group {
  const g = new THREE.Group(); g.position.set(p.x || 0, p.y || 0, p.z || 0); g.rotation.set(p.xRot || 0, p.yRot || 0, p.zRot || 0, 'ZYX');
  if (p.name && reg) parts[p.name] = g; g.userData.base = [g.position.x, g.position.y, g.position.z, g.rotation.x, g.rotation.y, g.rotation.z]; // поза из модели — сброс перед анимацией (resetPose)
  if (p.polys?.length) {
    const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
    if (alphaAt && OUTER.test(p.name) && pb) voxels(p.polys, pb, pos, uv, nrm, idx, !reg ? [1.1, 1.1, 1.1] : p.name === 'hat' ? [1.18, 1.18, 1.18] : p.name === 'jacket' ? [1.05, 1.035, 1.15] : [1.15, 1.035, 1.15]);
    else for (const q of p.polys) { const b = pos.length / 3; for (let i = 0; i < 4; i++) { pos.push(q[i * 5], q[i * 5 + 1], q[i * 5 + 2]); uv.push(q[i * 5 + 3], 1 - q[i * 5 + 4]); nrm.push(q[20], q[21], q[22]); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setIndex(idx); g.add(new THREE.Mesh(geo, mat));
  }
  for (const c of p.children || []) g.add(part(c, reg, p.polys?.length ? bounds(p.polys) : null));
  return g;
}
// ─── ОБЪЁМНЫЙ ВТОРОЙ СЛОЙ (по идее мода 3D Skin Layers, без его кода) ─────
// В игре второй слой — коробка чуть больше тела (+0.25…0.5 пикселя), и рисунок на ней висит плоско над телом. Здесь, как у мода:
// каждый непрозрачный пиксель второго слоя — кубик в крайнем пиксельном слое самого тела (от поверхности на 1 пиксель внутрь),
// потом слой растянут от центра части: голова ×1.18, тело 1.05 / 1.035 / 1.15, руки и ноги 1.15 / 1.035 / 1.15, рука от первого лица ×1.1
// (числа мода по умолчанию) — наружу выходит 0.2…0.7 пикселя. Бока — только там, где рядом пусто
const OUTER = /^(hat|jacket|(left|right)_(sleeve|pants))$/;
let alphaAt: ((x: number, y: number) => number) | null = null;
const bounds = (polys: number[][]) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const q of polys) for (let i = 0; i < 4; i++) for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], q[i * 5 + a]); b[a + 3] = Math.max(b[a + 3], q[i * 5 + a]); } return b; };
function voxels(polys: number[][], pb: number[], pos: number[], uv: number[], nrm: number[], idx: number[], k: number[]) {
  const start = pos.length, c = [0, 1, 2].map(a => (pb[a] + pb[a + 3]) / 2);
  const quad = (c: number[][], n: number[], uvs: number[][]) => { const b = pos.length / 3; for (let k = 0; k < 4; k++) { pos.push(...c[k]); uv.push(uvs[k][0], 1 - uvs[k][1]); nrm.push(...n); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (const q of polys) {
    const n = [q[20], q[21], q[22]], V = [0, 1, 2, 3].map(i => ({ p: [0, 1, 2].map(a => Math.max(pb[a], Math.min(pb[a + 3], q[i * 5 + a]))), /* грань — на само тело: иначе слой шире брони */ u: q[i * 5 + 3], v: q[i * 5 + 4] }));
    const u0 = Math.min(...V.map(x => x.u)), u1 = Math.max(...V.map(x => x.u)), v0 = Math.min(...V.map(x => x.v)), v1 = Math.max(...V.map(x => x.v)), near = (a: number, b: number) => Math.abs(a - b) < 1e-4;
    const A = V.find(x => near(x.u, u0) && near(x.v, v0)), B = V.find(x => near(x.u, u1) && near(x.v, v0)), C = V.find(x => near(x.u, u0) && near(x.v, v1)); if (!A || !B || !C) continue;
    const tx = Math.round(u0 * 64), ty = Math.round(v0 * 64), W = Math.round(u1 * 64) - tx, H = Math.round(v1 * 64) - ty; if (W <= 0 || H <= 0) continue;
    const P = (s: number, t: number, k: number) => [0, 1, 2].map(a => A.p[a] + s * (B.p[a] - A.p[a]) + t * (C.p[a] - A.p[a]) + n[a] * k);
    const inn = -1, out = 0, on = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && alphaAt!(tx + i, ty + j) > 0;
    const dirU = [0, 1, 2].map(a => B.p[a] - A.p[a]), dirV = [0, 1, 2].map(a => C.p[a] - A.p[a]), unit = (d: number[], k: number) => { const l = Math.hypot(...d); return d.map(x => x / l * k); };
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!on(i, j)) continue;
      const s0 = i / W, s1 = (i + 1) / W, t0 = j / H, t1 = (j + 1) / H, U0 = (tx + i) / 64, U1 = (tx + i + 1) / 64, W0 = (ty + j) / 64, W1 = (ty + j + 1) / 64, mid = [[(U0 + U1) / 2, (W0 + W1) / 2]];
      const c4 = mid.concat(mid, mid, mid);
      quad([P(s0, t0, out), P(s1, t0, out), P(s1, t1, out), P(s0, t1, out)], n, [[U0, W0], [U1, W0], [U1, W1], [U0, W1]]); // наружу
      if (!on(i - 1, j)) quad([P(s0, t0, inn), P(s0, t1, inn), P(s0, t1, out), P(s0, t0, out)], unit(dirU, -1), c4); // бока — цветом пикселя
      if (!on(i + 1, j)) quad([P(s1, t0, inn), P(s1, t1, inn), P(s1, t1, out), P(s1, t0, out)], unit(dirU, 1), c4);
      if (!on(i, j - 1)) quad([P(s0, t0, inn), P(s1, t0, inn), P(s1, t0, out), P(s0, t0, out)], unit(dirV, -1), c4);
      if (!on(i, j + 1)) quad([P(s0, t1, inn), P(s1, t1, inn), P(s1, t1, out), P(s0, t1, out)], unit(dirV, 1), c4);
    }
  }
  for (let i = start; i < pos.length; i += 3) for (let a = 0; a < 3; a++) pos[i + a] = c[a] + (pos[i + a] - c[a]) * k[a]; // растянуть от центра части
}
/** прозрачность пикселя скина (x, y — от левого верхнего угла картинки 64×64) */
function alphaOf(t: any): (x: number, y: number) => number {
  const im = t.image; if (im?.data && im.width) { const w = im.width, h = im.height; return (x, y) => im.data[((h - 1 - y) * w + x) * 4 + 3]; } // DataTexture: строки снизу вверх
  const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height; const g = cv.getContext('2d')!; g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, cv.width, cv.height).data;
  return (x, y) => d[(y * cv.width + x) * 4 + 3];
}
const ownTex = (url: string) => new Promise<THREE.Texture>((ok, no) => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; ok(t); }; im.onerror = no; im.src = url; });
/** скин и руки (широкие — PlayerModelType.WIDE, узкие — SLIM): модель меняется, если сменились руки */
let loading: Promise<void> = Promise.resolve();
/** тот же скин ещё грузится — ждём его же (раньше второй вызов возвращался сразу, без модели, и окно инвентаря зацикливалось); не загрузился — можно ещё раз */
export function setSkin(s: Skin): Promise<void> {
  const k = s.slim + (s.own ?? s.name) + (s.d3 !== false); if (k === key) return loading; key = k;
  return loading = load(s, k).catch(e => { if (key === k) key = ''; throw e; });
}
async function load(s: Skin, k: string) {
  const [d, t] = await Promise.all([fetch('models/' + (s.slim ? 'player_slim' : 'player') + '.json').then(r => r.json()), s.own ? ownTex(s.own) : mc.texture(`entity/player/${s.slim ? 'slim' : 'wide'}/${s.name}`) as Promise<THREE.Texture>]);
  if (k !== key) return;
  alphaAt = s.d3 !== false ? alphaOf(t) : null;
  for (const n in parts) delete parts[n];
  inner.clear(); inner.add(part(d)); slimArm = s.slim; parts.right_arm?.add(held3p); parts.left_arm?.add(off3p); armPx.clear(); armPx.add(part(d.children.find((c: any) => c.name === 'right_arm'), false)); armLx.clear(); armLx.add(part(d.children.find((c: any) => c.name === 'left_arm'), false)); t.needsUpdate = true; mat.map = t; mat.needsUpdate = true;
}
// ─── АНИМАЦИИ (HumanoidModel.setupAnim) ─────────────────────────────────
// Состояние за тик, как у LivingEntity: поворот тела догоняет голову (tickHeadTurn: ×0.3, не дальше 50°, при ходьбе — по направлению шага),
// ходьба (WalkAnimationState: скорость → min(шаг × 4, 1), сглаживание 0.4), плавание (swimAmount ±0.09 за тик), взмах (SwingState, 6 тиков)
const FOLD = [15 * Math.PI / 180, 0, -15 * Math.PI / 180];
const S = { /** поворот левого крыла */ wing: FOLD, wingO: FOLD, xBob: 0, yBob: 0, xBobO: 0, yBobO: 0, hh: 0, hhO: 0, shown: null as string | null, oh: 0, ohO: 0, off: null as string | null, age: 0, body: 0, bodyO: 0, wPos: 0, wSpd: 0, wSpdO: 0, swim: 0, swimO: 0, sw: 0, swT: 0, swA: 0, swAO: 0, px: NaN, pz: NaN }; // sw — длина текущего взмаха (0 — нет)
const wrap = (d: number) => { d %= 360; return d >= 180 ? d - 360 : d < -180 ? d + 360 : d; };
const wrapR = (r: number) => { r %= Math.PI * 2; return r >= Math.PI ? r - Math.PI * 2 : r < -Math.PI ? r + Math.PI * 2 : r; };
const rotLerpR = (a: number, x: number, y: number) => x + a * wrapR(y - x);
/** каждый тик прогулки: x, z — где игрок, yaw — куда смотрит, swimming — плывёт или ползёт (isVisuallySwimming), passenger — едет */
export function playerTick(p: { x: number, z: number, yaw: number, pitch: number, item: string | null, /** вторая рука */ off: string | null, /** насколько рука поднялась после промаха или смены предмета (getItemSwapScale) */ swap: number, swimming: boolean, /** скорость полёта на элитрах */ glide?: number[] | null, crouch?: boolean, passenger: boolean }) {
  if (isNaN(S.px)) { S.px = p.x; S.pz = p.z; S.body = S.bodyO = p.yaw; S.xBob = S.xBobO = p.pitch; S.yBob = S.yBobO = p.yaw; S.shown = p.item; S.off = p.off; S.hh = S.hhO = S.oh = S.ohO = 1; }
  S.xBobO = S.xBob; S.yBobO = S.yBob; S.xBob += (p.pitch - S.xBob) * .5; S.yBob += (p.yaw - S.yBob) * .5; // LocalPlayer: рука отстаёт от взгляда
  // FirstPersonHandsAndItems.tick: сменил предмет — рука опускается (до 0.4 за тик), внизу меняется предмет, поднимается обратно
  S.hhO = S.hh; S.hh += Math.max(-.4, Math.min(.4, (S.shown !== p.item ? 0 : p.swap ** 3) - S.hh)); if (S.hh < .1) S.shown = p.item;
  S.ohO = S.oh; S.oh += Math.max(-.4, Math.min(.4, (S.off !== p.off ? 0 : 1) - S.oh)); if (S.oh < .1) S.off = p.off;
  S.age++; S.wingO = S.wing; { const v = p.glide, l = v && Math.hypot(...v), k = v && v[1] < 0 ? 1 - (-v[1] / l!) ** 1.5 : 1, to = v ? [lerp(k, 15, 20) * D, 0, lerp(k, -15, -90) * D] : p.crouch ? [40 * D, 5 * D, -45 * D] : FOLD; S.wing = S.wing.map((q, i) => q + (to[i] - q) * .3); } // ElytraAnimationState
  S.swAO = S.swA; if (S.sw) { S.swA = Math.min(S.swT / S.sw, 1); if (S.swT++ > S.sw) { S.sw = 0; S.swA = 0; } } else S.swA = 0; // baseTick → swingState.tick
  const dx = p.x - S.px, dz = p.z - S.pz; S.px = p.x; S.pz = p.z;
  S.wSpdO = S.wSpd; if (p.passenger) S.wSpd = S.wSpdO = S.wPos = 0; else { S.wSpd += (Math.min(Math.hypot(dx, dz) * 4, 1) - S.wSpd) * .4; S.wPos += S.wSpd; } // calculateEntityAnimation
  S.swimO = S.swim; S.swim = p.swimming ? Math.min(1, S.swim + .09) : Math.max(0, S.swim - .09);
  S.bodyO = S.body; let t = S.body;
  if (dx * dx + dz * dz > .0025000002) { const dir = Math.atan2(dz, dx) * 180 / Math.PI - 90, diff = Math.abs(wrap(p.yaw) - dir); t = diff > 95 && diff < 265 ? dir - 180 : dir; } // идёт назад — тело по шагу, но лицом вперёд
  if (S.swA > 0) t = p.yaw;
  S.body += wrap(t - S.body) * .3; const hd = wrap(p.yaw - S.body); if (Math.abs(hd) > 50) S.body += hd - Math.sign(hd) * 50;
}
/** взмах рукой (LivingEntity.swing → SwingState.startIfAble): удар, ломание каждый тик, постановка; новый — не раньше середины старого */
/** взмах короче от спешки, длиннее от усталости (getModifiedSwingDuration) */ let swingPlus = 0; export const swingBy = (n: number) => { swingPlus = n; };
export function swingArm(off = false) { if (S.sw && S.swT <= S.sw / 2 && S.swT > 0) return; if (!S.sw) S.swA = S.swAO = 0; S.sw = Math.max(1, (off ? 6 : SPEARS[S.shown ?? '']?.hit ?? 6) + swingPlus); S.swT = 0; swOff = off; }
/** машет левой рукой */ let swOff = false;
/** взмах сейчас, 0…1 (getSwingAnimation); at — доля тика */
export const swingAt = (at: number) => S.swA >= S.swAO ? lerp(at, S.swAO, S.swA) : lerp(at, S.swAO, S.swA + 1);
/** предмет в руку: пока новый грузится, виден прежний (лук не мигает между стадиями); готовые держим — натягивают часто */
const objs = new Map<string, Promise<THREE.Object3D>>();
export function held(name: string, ctx: mc.ItemCtx, now?: string) {
  const k = [mc.packId, ctx, name, now].join('|'); let o = objs.get(k); if (o) return { k, o };
  o = dropObj(name, ctx, now).then(o => { // сразу и в видеокарту: иначе первый показ — рывок
    o.traverse(m => { const t = ((m as THREE.Mesh).material as THREE.MeshLambertMaterial)?.map; if (t) renderer.initTexture(t); }); try { (renderer as any).compile(o, hand.cam, hand.scene); } catch (e) { mc.noteErr(e); } return o; });
  objs.set(k, o); o.catch(() => objs.delete(k)); if (objs.size > 240) objs.delete(objs.keys().next().value!); return { k, o };
}
function hold(h: { obj: THREE.Group, name: string | null, load: number }, name: string | null, ctx: mc.ItemCtx, now?: string) {
  const c = name && !(chartOf(name) !== null && ctx.startsWith('first')) /* карту от первого лица рисует chart1p */ ? held(name.replace(/^(compass|\w*map)#.*/, '$1'), ctx, now ?? needles.now(name)) : null; if ((c?.k ?? null) === h.name) return; h.name = c?.k ?? null; const n = ++h.load; if (!c) { h.obj.clear(); return; }
  c.o.then(o => { if (n === h.load) { h.obj.clear(); h.obj.add(o); } }).catch(() => {});
}
/** предметы — заранее: от первого лица и со стороны, в обе руки (main — только в правую); у лука и арбалета — все стадии */
export const warmHands = (names: string[], main = false) => Promise.all([...new Set(names)].flatMap(n => [undefined, ...useModels(n)]
  .flatMap(now => ((main || now) && n !== 'shield' ? ['right'] : ['right', 'left']).flatMap(s => ['firstperson_', 'thirdperson_'].map(v => held(n, v + s + 'hand' as mc.ItemCtx, now).o.catch(() => null))))));
export const resetAnim = () => { S.px = NaN; S.sw = 0; S.swA = S.swAO = S.wSpd = S.wSpdO = S.wPos = S.swim = S.swimO = 0; };
// ─── ПРЕДМЕТ В РУКЕ СО СТОРОНЫ (ItemInHandLayer) ─────────────────────────
// к правой руке модели (translateToHand; у узкой руки — на 0.5 пикселя наружу), поворот X −90°, Y 180°, сдвиг (1, 2, −10) пикселей,
// дальше — display.thirdperson_righthand модели предмета. Точки руки — в пикселях, предмет — в блоках (×16)
const hands3p = ([1, -1] as const).map(side => { const g = new THREE.Group(), at = new THREE.Group(), obj = new THREE.Group(); g.add(at); at.add(obj); at.scale.setScalar(16); obj.matrixAutoUpdate = false; return { side, g, at, obj, name: null as string | null, load: 0 }; }), [held3p, off3p] = hands3p.map(h => h.g); // правая и левая (зеркально)
let slimArm = false;
function heldItem(h: typeof hands3p[number], name: string | null, now?: string) {
  h.g.position.set(slimArm ? .5 * h.side : 0, 0, 0); h.g.rotation.set(-90 * D, 180 * D, 0, 'XYZ'); h.at.position.set(h.side, 2, -10); // ponytail: сдвиг узкой руки — после её поворота (в игре — до), разница меньше пикселя
  hold(h, name, h.side > 0 ? 'thirdperson_righthand' : 'thirdperson_lefthand', now);
}
// попугаи на плечах (ParrotOnShoulderLayer): видно со стороны
const birds = [new THREE.Group(), new THREE.Group()]; let birdKey = '';
export function setPerch(l: string[]) {
  if (l.join() === birdKey) return; birdKey = l.join(); const key = birdKey;
  birds.forEach((g, i) => { g.clear(); g.userData.head = null; if (!l[i]) return; mobSkin([{ m: 'parrot', t: 'parrot/parrot_' + l[i] }]).then(([{ json, skin }]) => {
    if (birdKey !== key) return; const walk = (p: any): THREE.Group => { const q = new THREE.Group(); q.position.set(p.x || 0, p.y || 0, p.z || 0); q.rotation.set(p.xRot || 0, p.yRot || 0, p.zRot || 0, 'ZYX'); if (p.name === 'left_wing') q.rotation.z = -.0873; if (p.name === 'right_wing') q.rotation.z = .0873; if (p.name === 'head') g.userData.head = q; if (p.polys) q.add(new THREE.Mesh(geo(p.polys), skin[0])); for (const c of p.children || []) q.add(walk(c)); return q; };
    g.add(walk(json)); wake();
  }).catch(mc.noteErr); });
}
const feet = { hidden: false, y: 0 };
/** где виден игрок — для пятна тени; невидим или от первого лица — null */ export const playerAt = () => root.visible && !feet.hidden && root.parent === scene ? { x: root.position.x, y: feet.y, z: root.position.z } : null;
/** где игрок (ноги, координаты сцены) и поза; a — доля тика; null — спрятать (вид от первого лица) */
/** LivingEntityRenderer.solveBodyRot: верхом тело — как у моба, а голова поворачивается от него не больше чем на 85° */
function astride(yaw: number, steed: number) { const d = Math.max(-85, Math.min(85, wrap(yaw - steed))); return yaw - d + (d * d > 2500 ? d * .2 : 0); }
export function placePlayer(p: { /** наблюдатель: только голова, бледная (PlayerModel.setupAnim, isSpectator) */ ghost?: boolean, /** невидим: видно только броню и вещи */ hidden?: boolean, x: number, y: number, z: number, yaw: number, pitch: number, a: number, crouch: boolean, item: string | null, off: string | null, /** ботинки, поножи, нагрудник, шлем */ armor: (It | null)[], use: Use, inWater: boolean, swimming: boolean, passenger: boolean, /** крутится за трезубцем: сколько тиков */ spin?: number, /** летит на элитрах: сколько тиков и скорость */ glide?: { t: number, v: number[] } | null, /** как повёрнут моб под ним */ steed?: number, red?: boolean } | null) {
  root.visible = !!p; if (!p || !parts.head) return; feet.hidden = !!p.hidden || !!p.ghost; if (mat.transparent !== !!p.ghost) { mat.transparent = !!p.ghost; mat.opacity = p.ghost ? .15 : 1; mat.alphaTest = p.ghost ? .01 : .1; mat.needsUpdate = true; } for (const n of ['body', 'right_arm', 'left_arm', 'right_leg', 'left_leg']) parts[n].visible = !p.ghost; feet.y = p.y; mat.visible = !p.hidden;
  const shield = p.use?.kind === 'shield' ? p.use : null; heldItem(hands3p[0], p.item, shield?.off ? undefined : useModel(p.use)); heldItem(hands3p[1], p.off, shield?.off ? 'shield_blocking' : undefined); wearArmor(p.armor, S.wingO.map((v, i) => lerp(p.a, v, S.wing[i])).concat(p.crouch ? 3 : 0));
  // ранен или умирает (hurtTime > 0 || deathTime > 0) — красный оттенок: OverlayTexture 0xB2FF0000, шейдер entity — mix(красный, цвет, 0.698)
  if (p.red) { mat.color.setScalar(.698); mat.emissive.setRGB(.302, 0, 0); } else { mat.color.setScalar(1); mat.emissive.setRGB(0, 0, 0); }
  const a = p.a, body = p.steed !== undefined ? astride(p.yaw, p.steed) : S.bodyO + a * wrap(S.body - S.bodyO), swim = lerp(a, S.swimO, S.swim), pos = S.wPos - S.wSpd * (1 - a), spd = Math.min(lerp(a, S.wSpdO, S.wSpd), 1) / (p.glide ? Math.max(1, (p.glide.v.reduce((q, v) => q + v * v, 0) / .2) ** 3) : 1),
    sw = swingAt(a), age = S.age + a;
  root.position.set(p.x, p.y - (p.crouch ? 2 / 16 : 0), p.z); root.rotation.set(0, (180 - body) * D, 0); // getRenderOffset: присел — на 2/16 ниже
  tilt.matrix.identity(); if (lying.side) { const [x, z, a] = LIE[lying.side]; root.position.x -= x * 1.52; root.position.z -= z * 1.52; root.rotation.y = a * D; tilt.matrix.makeRotationZ(Math.PI / 2).multiply(new THREE.Matrix4().makeRotationY(Math.PI * 1.5)); } else if (p.glide) { // AvatarRenderer.setupRotations: лежит по полёту, кренится, если летит не туда, куда смотрит
    const { t, v } = p.glide, y = p.yaw * D, lx = -Math.sin(y), lz = Math.cos(y), h = Math.hypot(v[0], v[2]); tilt.matrix.makeRotationX(Math.min(1, t * t / 100) * (-90 - p.pitch) * D);
    if (h * h > 1e-5 && Math.abs(p.pitch) < 89) tilt.matrix.multiply(new THREE.Matrix4().makeRotationY(Math.sign(v[0] * lz - v[2] * lx) * Math.acos(Math.min(1, Math.abs(v[0] * lx + v[2] * lz) / h))));
  } else if (p.spin !== undefined) tilt.matrix.makeRotationX((-90 - p.pitch) * D).multiply(new THREE.Matrix4().makeRotationY(-75 * p.spin * D)); // isAutoSpinAttack
  else if (swim > 0) { tilt.matrix.makeRotationX(lerp(swim, 0, p.inWater ? -90 - p.pitch : -90) * D); if (p.swimming) tilt.matrix.multiply(new THREE.Matrix4().makeTranslation(0, -1, .3)); }
  for (const k in parts) { const g = parts[k], b = g.userData.base; g.position.set(b[0], b[1], b[2]); g.rotation.set(b[3], b[4], b[5], 'ZYX'); }
  const { head, body: bd, right_arm: ra, left_arm: la, right_leg: rl, left_leg: ll } = parts;
  head.visible = !(lying.side && lying.headless); head.rotation.x = p.glide ? -Math.PI / 4 : p.pitch * D; head.rotation.y = wrap(p.yaw - body) * D;
  ra.rotation.x = Math.cos(pos * .6662 + Math.PI) * spd; la.rotation.x = Math.cos(pos * .6662) * spd; // × 2 × 0.5 / speedValue (1)
  rl.rotation.x = Math.cos(pos * .6662) * 1.4 * spd; ll.rotation.x = Math.cos(pos * .6662 + Math.PI) * 1.4 * spd;
  rl.rotation.y = .005; ll.rotation.y = -.005; rl.rotation.z = .005; ll.rotation.z = -.005;
  if (p.passenger) { ra.rotation.x -= Math.PI / 5; la.rotation.x -= Math.PI / 5; rl.rotation.set(-1.4137167, Math.PI / 10, .07853982, 'ZYX'); ll.rotation.set(-1.4137167, -Math.PI / 10, -.07853982, 'ZYX'); }
  // руки (правая — главная): лук натянут — обе вперёд по взгляду; в руке предмет — правая чуть вперёд (ArmPose.ITEM)
  la.rotation.y = 0;
  const hx = head.rotation.x, hy = head.rotation.y, u = p.use, pose = poseOf(u), two = !!pose?.both && (u!.kind !== 'loaded' || !S.sw), stab = spear(p.item), arms = { ra: ra.rotation, la: la.rotation, hx, hy, obj: hands3p[0].obj.matrix, item: p.item, crouch: p.crouch }; // заряженный арбалет держат двумя руками, пока не бьют
  if (!two) {
    if (p.item) ra.rotation.x = ra.rotation.x * .5 - Math.PI / 10; if (p.off) la.rotation.x = la.rotation.x * .5 - Math.PI / 10; ra.rotation.y = 0;
    if (u && u.kind !== 'spear' && !pose!.both) pose!.third?.(u, arms); if (stab) carried(ra.rotation, -1, arms, swim > 0); if (spear(p.off)) carried(la.rotation, 1, arms, swim > 0);
  }
  if (p.spin === undefined) swirl.visible = false; else { if (swirl.parent !== inner) inner.add(swirl); spinAt(p.spin); }
  birds.forEach((g, i) => { if (!g.children.length) return; if (g.parent !== inner) inner.add(g); g.position.set(i ? -6.4 : 6.4, p.crouch ? -20.8 : -24, 0); g.userData.head?.rotation.set(head.rotation.x, head.rotation.y, 0); });
  hands3p[0].obj.matrix.identity();
  if (two || u?.kind === 'spear') pose!.third!(u, arms);
  if (sw > 0) { // setupAttackAnimation, WHACK; у копья — STAB
    bd.rotation.y = Math.sin(Math.sqrt(sw) * Math.PI * 2) * (swOff ? -.2 : .2); const by = bd.rotation.y;
    ra.position.z = Math.sin(by) * 5; ra.position.x = -Math.cos(by) * 5; la.position.z = -Math.sin(by) * 5; la.position.x = Math.cos(by) * 5;
    ra.rotation.y += by; la.rotation.y += by; la.rotation.x += by;
    if (stab && !swOff) thrust3(ra.rotation, la.rotation, hands3p[0].obj.matrix, by, sw);
    else { const aa = Math.sin((1 - (1 - sw) ** 4) * Math.PI), bb = Math.sin(sw * Math.PI) * -(head.rotation.x - .7) * .75;
    const arm = swOff ? la : ra; arm.rotation.x -= aa * 1.2 + bb; arm.rotation.y += by * 2; arm.rotation.z += Math.sin(sw * Math.PI) * -.4; }
  }
  if (p.crouch) { bd.rotation.x = .5; ra.rotation.x += .4; la.rotation.x += .4; rl.position.z += 4; ll.position.z += 4; head.position.y += 4.2; bd.position.y += 3.2; la.position.y += 3.2; ra.position.y += 3.2; }
  for (const [arm, k] of [[ra, 1], [la, -1]] as const) { arm.rotation.z += k * (Math.cos(age * .09) * .05 + .05); arm.rotation.x += k * Math.sin(age * .067) * .05; } // bobModelPart — руки чуть «дышат»
  if (swim > 0) { // setupSwimAnimation
    head.rotation.x = rotLerpR(swim, head.rotation.x, -Math.PI / 4);
    const sp = pos % 26, rs = sw > 0 || stab ? 0 : swim, ls = spear(p.off) ? 0 : swim, q = (x: number) => -65 * x + x * x;
    if (!two) {
      if (sp < 14) { la.rotation.x = rotLerpR(ls, la.rotation.x, 0); ra.rotation.x = lerp(rs, ra.rotation.x, 0); la.rotation.y = rotLerpR(ls, la.rotation.y, Math.PI); ra.rotation.y = lerp(rs, ra.rotation.y, Math.PI);
        la.rotation.z = rotLerpR(ls, la.rotation.z, Math.PI + 1.8707964 * q(sp) / q(14)); ra.rotation.z = lerp(rs, ra.rotation.z, Math.PI - 1.8707964 * q(sp) / q(14)); }
      else if (sp < 22) { const i = (sp - 14) / 8; la.rotation.x = rotLerpR(ls, la.rotation.x, Math.PI / 2 * i); ra.rotation.x = lerp(rs, ra.rotation.x, Math.PI / 2 * i); la.rotation.y = rotLerpR(ls, la.rotation.y, Math.PI); ra.rotation.y = lerp(rs, ra.rotation.y, Math.PI);
        la.rotation.z = rotLerpR(ls, la.rotation.z, 5.012389 - 1.8707964 * i); ra.rotation.z = lerp(rs, ra.rotation.z, 1.2707963 + 1.8707964 * i); }
      else { const i = (sp - 22) / 4; la.rotation.x = rotLerpR(ls, la.rotation.x, Math.PI / 2 - Math.PI / 2 * i); ra.rotation.x = lerp(rs, ra.rotation.x, Math.PI / 2 - Math.PI / 2 * i); la.rotation.y = rotLerpR(ls, la.rotation.y, Math.PI); ra.rotation.y = lerp(rs, ra.rotation.y, Math.PI);
        la.rotation.z = rotLerpR(ls, la.rotation.z, Math.PI); ra.rotation.z = lerp(rs, ra.rotation.z, Math.PI); }
    }
    ll.rotation.x = lerp(swim, ll.rotation.x, .3 * Math.cos(pos / 3 + Math.PI)); rl.rotation.x = lerp(swim, rl.rotation.x, .3 * Math.cos(pos / 3));
  }
}
// ─── ИГРОК В ОКНЕ ИНВЕНТАРЯ (InventoryScreen.extractEntityInInventoryFollowsMouse) ───
const dollScene = new THREE.Scene(), dollTilt = new THREE.Group(), dollCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10); dollScene.add(dollTilt); dollCam.position.z = 5; dollCam.layers.enable(PACKED); // детали мобов — в своём слое (mob/flock.ts)
dollScene.add(new THREE.AmbientLight(0xffffff, .5 * Math.PI)); { const l = new THREE.DirectionalLight(0xffffff, .6 * Math.PI); l.position.set(-.3, .8, 1); dollScene.add(l); }
/** нарисовать игрока в canvas w × h точек: dx, dy — от курсора до середины окошка (пиксели игры), size — пикселей игры на блок, gh — высота окошка в них.
 *  Рисует отрисовщик иконок (свой WebGL), модель — та же, что в мире: на время кадра переезжает в свою сцену */
export function drawDoll(ir: THREE.WebGLRenderer, cv: HTMLCanvasElement, w: number, h: number, dx: number, dy: number, size: number, gh: number, item: string | null, off: string | null, armor: (It | null)[]) {
  if (!parts.head) return; w = Math.round(w); h = Math.round(h); const ax = Math.atan(dx / 40) * 20, ay = Math.atan(dy / 40) * 20, keep = { ...S }, vis = root.visible;
  Object.assign(S, { body: ax, bodyO: ax, wSpd: 0, wSpdO: 0, swA: 0, swAO: 0, swim: 0, swimO: 0 });
  const ghost = document.body.classList.contains('ghost'); if (ghost) { item = off = null; armor = []; }
  placePlayer({ ghost, x: 0, y: 0, z: 0, yaw: ax * 2, pitch: -ay, a: 0, crouch: false, item, off, armor, use: null, inWater: false, swimming: false, passenger: false });
  Object.assign(S, keep); dollTilt.add(root); dollTilt.rotation.x = -ay * D; dollScene.updateMatrixWorld(true);
  shot(ir, cv, w, h, size, gh, .9 + .0625);
  scene.add(root); root.visible = vis; root.updateMatrixWorld(true);
}
/** моб в окошке (окно лошади): obj — его модель, уже повёрнутая; tall — рост. Стоит у нуля; куда вернуть — забота того, кто звал */
export function drawMobDoll(ir: THREE.WebGLRenderer, cv: HTMLCanvasElement, w: number, h: number, tiltDeg: number, size: number, gh: number, tall: number, obj: THREE.Object3D) {
  dollTilt.add(obj); dollTilt.rotation.x = tiltDeg * D; dollScene.updateMatrixWorld(true); shot(ir, cv, Math.round(w), Math.round(h), size, gh, tall / 2 + .25);
}
function shot(ir: THREE.WebGLRenderer, cv: HTMLCanvasElement, w: number, h: number, size: number, gh: number, cy: number) {
  const H = gh / size / 2, W = H * w / h; Object.assign(dollCam, { left: -W, right: W, top: cy + H, bottom: cy - H }); dollCam.updateProjectionMatrix();
  if (ir.domElement.width !== w || ir.domElement.height !== h) ir.setSize(w, h, false); ir.render(dollScene, dollCam); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const c = cv.getContext('2d')!; c.clearRect(0, 0, w, h); c.drawImage(ir.domElement, 0, 0);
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

// ─── РУКА И ПРЕДМЕТ ОТ ПЕРВОГО ЛИЦА (FirstPersonHandsAndItemsRenderer) ─────
// Своя сцена поверх мира (scene.ts: hand). Пустая рука — правая рука модели со скином (renderPlayerArm: цепочка сдвигов и поворотов игры),
// предмет — applyItemArmTransform (0.56, −0.52, −0.72) + взмах (swingArm) + display.firstperson_righthand модели предмета.
// Вся рука отстаёт от взгляда: поворот (взгляд − отставание) × 0.1; покачивание при ходьбе и наклон от урона — как у камеры (hand.cam)
const armRoot = new THREE.Group(), armPx = new THREE.Group(), itemRoot = new THREE.Group(), itemObj = new THREE.Group(), offRoot = new THREE.Group(), offObj = new THREE.Group(), sway = new THREE.Group();
armRoot.matrixAutoUpdate = itemRoot.matrixAutoUpdate = offRoot.matrixAutoUpdate = false; offRoot.add(offObj); armPx.scale.setScalar(1 / 16); armRoot.add(armPx); itemRoot.add(itemObj);
sway.add(armRoot, itemRoot, offRoot); hand.scene.add(sway);
/** левая рука и карты: в правой (или в обеих) и в левой */
const armLRoot = new THREE.Group(), armLx = new THREE.Group(), charts = [null, null] as (ChartMesh | null)[]; armLRoot.matrixAutoUpdate = false; armLRoot.visible = false; armLx.scale.setScalar(1 / 16); armLRoot.add(armLx); sway.add(armLRoot);
/** картинка карты в руке (renderMap): точки карты → рука */ const SHEET = RY(180).multiply(RZ(180)).multiply(new THREE.Matrix4().makeScale(.38, .38, .38)).multiply(T(-.5, -.5, 0)).multiply(new THREE.Matrix4().makeScale(1 / 128, 1 / 128, 1 / 128));
function chart1p(i: 0 | 1, name: string | null, m?: THREE.Matrix4) {
  const id = m ? chartOf(name) : null; let c = charts[i]; if (c && c.chart !== id) { sway.remove(c); c.geometry.dispose(); c = charts[i] = null; } if (id === null) return;
  if (!c) { c = charts[i] = new ChartMesh(id); c.matrixAutoUpdate = false; sway.add(c); } c.matrix.copy(m!).multiply(SHEET); c.refresh();
}
/** renderPlayerArm: рука без предмета; k — 1 правая, −1 левая, h — насколько опущена */
const armAt = (k: number, h: number, sw: number, sq = Math.sqrt(sw)) => T(k * (.64000005 - .3 * Math.sin(sq * Math.PI)), .4 * Math.sin(sq * Math.PI * 2) - .6 - h * .6, -.4 * Math.sin(sw * Math.PI) - .71999997)
  .multiply(RY(k * 45)).multiply(RY(k * Math.sin(sq * Math.PI) * 70)).multiply(RZ(k * Math.sin(sw * sw * Math.PI) * -20)).multiply(T(-k, 3.6, 3.5)).multiply(RZ(k * 120)).multiply(RX(200)).multiply(RY(k * -135)).multiply(T(k * 5.6, 0, 0));
/** renderHand: resetPose, zRot = ±0.1 */
const poseArm = (g: THREE.Group, k: number) => { const arm = g.children[0]; if (arm) { const b = arm.userData.base; arm.position.set(b[0], b[1], b[2]); arm.rotation.set(b[3], b[4], .1 * k, 'ZYX'); } };
/** карта одной рукой (renderOneHandedMap) */
function oneHanded(k: 1 | -1, name: string, h: number, sw: number) {
  const at = T(k * .125, -.125, 0), sq = Math.sqrt(sw), x = Math.sin(sq * Math.PI), root = k > 0 ? armRoot : armLRoot; root.visible = true; root.matrix.copy(at).multiply(RZ(k * 10)).multiply(armAt(k, h, sw)); poseArm(k > 0 ? armPx : armLx, k);
  chart1p(k > 0 ? 0 : 1, name, at.multiply(T(k * .51, -.08 - h * 1.2, -.75)).multiply(T(k * -.5 * x, .4 * Math.sin(sq * Math.PI * 2) - .3 * x, -.3 * Math.sin(sw * Math.PI))).multiply(RX(x * -45)).multiply(RY(k * x * -30)));
}
/** карта в обеих руках (renderTwoHandedMap): смотришь вниз — поднимается к глазам */
function twoHanded(name: string, pitch: number, h: number, sw: number) {
  const sq = Math.sqrt(sw), tilt = -Math.cos(Math.min(1, Math.max(0, 1.1 - pitch / 45)) * Math.PI) * .5 + .5, at = T(0, .1 * Math.sin(sw * Math.PI), -.4 * Math.sin(sq * Math.PI)).multiply(T(0, .04 - h * 1.2 - tilt * .5, -.72)).multiply(RX(tilt * -85));
  for (const k of [1, -1]) { const root = k > 0 ? armRoot : armLRoot; root.visible = true; root.matrix.copy(at).multiply(RY(182)).multiply(RX(45)).multiply(RZ(k * -41)).multiply(T(k * .3, -1.1, .45)); poseArm(k > 0 ? armPx : armLx, k); }
  chart1p(0, name, at.multiply(RX(Math.sin(sq * Math.PI) * 20)).multiply(new THREE.Matrix4().makeScale(2, 2, 2)));
}
/** swingArm, applyItemArmAttackTransform: взмах с предметом; k — 1 правая, −1 левая */
const whack = (sw: number, k: number, sq = Math.sqrt(sw)) => T(k * -.4 * Math.sin(sq * Math.PI), .2 * Math.sin(sq * Math.PI * 2), -.2 * Math.sin(sw * Math.PI))
  .multiply(RY(k * (45 + Math.sin(sw * sw * Math.PI) * -20))).multiply(RZ(k * Math.sin(sq * Math.PI) * -20)).multiply(RX(Math.sin(sq * Math.PI) * -80)).multiply(RY(k * -45));
const main1p = { obj: itemObj, name: null as string | null, load: 0 }, off1p = { obj: offObj, name: null as string | null, load: 0 };
// тотем вылетает перед глазами (ScreenEffectRenderer.renderItemActivationAnimation): 40 тиков крутится и подлетает. ponytail: только от первого лица
const popRoot = new THREE.Group(), pop1p = { obj: new THREE.Group(), name: null as string | null, load: 0 }; let popAt = 0, popX = 0, popY = 0; popRoot.matrixAutoUpdate = false; popRoot.visible = false; popRoot.add(pop1p.obj); hand.scene.add(popRoot);
export const showItem = (name: string) => { hold(pop1p, name, 'fixed'); popAt = performance.now(); popX = Math.random() * 2 - 1; popY = Math.random() * 2 - 1; };
function popFrame() {
  if (!popAt) return; const s = (performance.now() - popAt) / 2000; popRoot.visible = s < 1; if (s >= 1) { popAt = 0; return; }
  const k = (10.25 * s ** 5 - 24.95 * s ** 4 + 25.5 * s ** 3 - 13.8 * s * s + 4 * s) * Math.PI, side = Math.abs(Math.sin(k * 2)), tilt = 6 * Math.cos(s * 8);
  popRoot.matrix.copy(T(popX * .3 * innerWidth / innerHeight * side, popY * .3 * side, -10 + 9 * Math.sin(k))).multiply(new THREE.Matrix4().makeScale(.8, .8, .8)).multiply(RY(900 * Math.abs(Math.sin(k)))).multiply(RX(tilt)).multiply(RZ(tilt)); wake();
}
/** каждый кадр прогулки; null — руки не видно (вид от третьего лица, смерть, прогулка выключена) */
export function placeHand(p: { /** невидим: пустой руки не видно */ hidden?: boolean, a: number, pitch: number, yaw: number, bob: { x: number, y: number, pitch: number, roll: number }, use: Use } | null) {
  hand.on = !!p; if (!p) return; popFrame();
  const a = p.a, h = 1 - lerp(a, S.hhO, S.hh), both = swingAt(a), sw = swOff ? 0 : both, sq = Math.sqrt(sw);
  hand.cam.position.set(0, 0, 0); hand.cam.rotation.set(-p.bob.pitch * D, 0, p.bob.roll * D, 'YXZ'); hand.cam.translateX(p.bob.x); hand.cam.translateY(p.bob.y); // bobView, bobHurt
  sway.rotation.set((p.pitch - lerp(a, S.xBobO, S.xBob)) * .1 * D, (p.yaw - lerp(a, S.yBobO, S.yBob)) * .1 * D, 0, 'XYZ'); // смотришь вниз — рука чуть выше (отстаёт)
  const name = S.shown, u = name === 'bow' || name === 'crossbow' || name === 'trident' || spear(name) || p.use?.kind === 'cast' && name === 'fishing_rod' || p.use?.kind === 'horn' || p.use?.kind === 'brush' && name === 'brush' ? p.use : null, hk = h * (spear(name) ? 1.95 : 1); // swap_animation_scale
  const shield = p.use?.kind === 'shield' ? p.use : null;
  hold(main1p, name, 'firstperson_righthand', shield && !shield.off && /^shield\b/.test(name ?? '') ? 'shield_blocking' : useModel(u)); hold(off1p, S.off, 'firstperson_lefthand', shield?.off && /^shield\b/.test(S.off ?? '') ? 'shield_blocking' : undefined);
  offRoot.visible = !!S.off && !poseOf(u)?.both; offRoot.matrix.copy(T(-.56, -.52 - (1 - lerp(a, S.ohO, S.oh)) * (spear(S.off) ? 1.95 : 1) * .6, -.72)); // вторая рука: пустая не видна; с натянутым луком и заряженным арбалетом — тоже (evaluateWhichHandsToRender)
  if (swOff && both > 0) offRoot.matrix.multiply(whack(both, -1));
  mat.visible = !p.hidden; armRoot.visible = !name; itemRoot.visible = !!name; const eat = p.use?.kind === 'eat' ? p.use : null;
  if (eat?.off) offRoot.matrix.premultiply(bite(eat, -1));
  armLRoot.visible = false; if (chartOf(name) === null) chart1p(0, null); if (chartOf(S.off) === null) chart1p(1, null); else oneHanded(-1, S.off!, 1 - lerp(a, S.ohO, S.oh), swOff ? both : 0); // карты
  if (!name) { // renderPlayerArm, правая рука
    armRoot.matrix.copy(armAt(1, h, sw)); poseArm(armPx, 1);
  } else if (chartOf(name) !== null) { if (S.off) oneHanded(1, name, h, sw); else twoHanded(name, p.pitch, h, sw);
  } else { // applyItemArmTransform + swingArm (WHACK)
    const m = itemRoot.matrix.copy(T(.56, -.52 - hk * .6, -.72)); if (eat && !eat.off) m.premultiply(bite(eat, 1));
    const first = u && poseOf(u)!.first; if (first && u.kind !== 'loaded') first(m, u, name);
    else if (spear(name)) { if (sw > 0) thrust1(m, sw); }
    else if (sw > 0) itemRoot.matrix.multiply(whack(sw, 1));
    else if (first) first(m, u, name); // заряженный арбалет — пока не бьют
  }
}

// Мобы (5е): модели — из игры (MF-GameDump → public/models/mob/<вид>.json), текстуры — из файлов игры, анимации — setupAnim классов моделей
// (QuadrupedModel, HumanoidModel + animateZombieArms, ChickenModel, SpiderModel). Где моб и что с ним — решает ядро (core/entity/mob.ts), здесь только показ.
// ponytail: у каждого моба свои 6–12 деталей (вызовов отрисовки) — на ферме в сотни мобов собрать в InstancedMesh.
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { bodyOf, type MobView } from '../core/entity/mob.ts';
import { DYES } from '../core/world/gen/items.ts';
import { scene, wake } from './scene.ts';

/** слои: модель, текстура; glow — глаза паука (светятся в темноте); dye — цвета шерсти: wool — у нестриженой, under — подшёрсток у цветной взрослой (виден и после стрижки) */
type Layer = { m: string, t: string, glow?: boolean, dye?: 'wool' | 'under' };
const LOOK: Record<string, Layer[]> = {
  cow_baby: [{ m: 'cow_baby', t: 'cow/cow_temperate_baby' }], pig_baby: [{ m: 'pig_baby', t: 'pig/pig_temperate_baby' }], chicken_baby: [{ m: 'chicken_baby', t: 'chicken/chicken_temperate_baby' }], sheep_baby: [{ m: 'sheep_baby', t: 'sheep/sheep_baby' }, { m: 'sheep_wool_baby', t: 'sheep/sheep_wool_baby', dye: 'wool' }],
  cow: [{ m: 'cow', t: 'cow/cow_temperate' }], pig: [{ m: 'pig', t: 'pig/pig_temperate' }], chicken: [{ m: 'chicken', t: 'chicken/chicken_temperate' }], sheep: [{ m: 'sheep', t: 'sheep/sheep' }, { m: 'sheep_wool_undercoat', t: 'sheep/sheep_wool_undercoat', dye: 'under' }, { m: 'sheep_wool', t: 'sheep/sheep_wool', dye: 'wool' }],
  zombie: [{ m: 'zombie', t: 'zombie/zombie' }], skeleton: [{ m: 'skeleton', t: 'skeleton/skeleton' }], creeper: [{ m: 'creeper', t: 'creeper/creeper' }], spider: [{ m: 'spider', t: 'spider/spider' }, { m: 'spider', t: 'spider/spider_eyes', glow: true }],
};
type Skin = [normal: THREE.Material, hurt: THREE.Material];
type Tpl = { json: any, skin: Skin, dye?: Layer['dye'] }[];
/** шерсть цвета краски (ColorLerper.Type.SHEEP: краска × 0.75, белая — 0xE6E6E6): материалы — по одному на цвет */
const wools = new Map<string, Skin>();
const woolSkin = (s: Skin, color: string): Skin => { const map = (s[0] as THREE.MeshLambertMaterial).map!, k = map.uuid + color; let w = wools.get(k); if (!w) { const c = new THREE.Color(color === 'white' ? 0xe6e6e6 : DYES[color + '_dye']?.[0] ?? 0xe6e6e6); if (color !== 'white') { c.convertLinearToSRGB().multiplyScalar(.75).convertSRGBToLinear(); }
  w = s.map(m => { const n = (m as THREE.MeshLambertMaterial).clone(); n.color.multiply(c); return n; }) as THREE.Material[] as [THREE.Material, THREE.Material]; wools.set(k, w); } return w; };
const tpls = new Map<string, Promise<Tpl>>(), geos = new Map<any, THREE.BufferGeometry>();
const load = (type: string) => { let p = tpls.get(type); if (!p) { tpls.set(type, p = Promise.all(LOOK[type].map(async l => {
  const [json, map] = await Promise.all([fetch(`models/mob/${l.m}.json`).then(r => { if (!r.ok) throw Error('mob ' + l.m); return r.json(); }), mc.texture('entity/' + l.t) as Promise<THREE.Texture>]);
  const mat = l.glow ? new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) : new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide });
  const red = l.glow ? mat : new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide, color: new THREE.Color(.93, .45, .45), emissive: new THREE.Color(.073, 0, 0) }); // OverlayTexture: 30 % красного (числа — для линейного цвета)
  return { json, skin: [mat, red] as Skin, dye: l.dye };
}))); p.catch(() => tpls.delete(type)); } return p; };
function geo(polys: number[][]) {
  let g = geos.get(polys); if (g) return g; const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const q of polys) { const b = pos.length / 3; for (let i = 0; i < 4; i++) { pos.push(q[i * 5], q[i * 5 + 1], q[i * 5 + 2]); uv.push(q[i * 5 + 3], 1 - q[i * 5 + 4]); nrm.push(q[20], q[21], q[22]); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx); geos.set(polys, g); return g;
}
type Parts = Record<string, THREE.Group>;
type View = { type: string, obj: THREE.Group, inner: THREE.Group, parts: Parts, meshes: [THREE.Mesh, Skin][], /** детали шерсти: сетка, её обычные материалы, какая */ wool: [THREE.Mesh, Skin, 'wool' | 'under'][], tpl: Tpl | null, baby: boolean, coat: string, from: THREE.Vector3, to: THREE.Vector3, /** шаги ядра, которые ещё не показаны: место, на земле ли, повороты (вместе — иначе идёт в одну сторону, а смотрит в другую) */ q: [THREE.Vector3, boolean, number[], number][], /** куда поворачивается: тело, голова, наклон; через сколько тиков дойдёт */ want: number[], turn: number[], steps: number, yaw: number, yawO: number, head: number, headO: number, pitch: number, pitchO: number, /** овца жуёт траву: 40 тиков до конца */ eat: number, eating: boolean, red: number, dead: number, deadT: number, ground: boolean,
  /** WalkAnimationState */ pos: number, spd: number, spdO: number, /** Chicken: взмах крыльев */ flap: number, flapO: number, fs: number, fsO: number, fling: number, age: number };
const mobs = new Map<number, View>(); let raf = 0, ticked = 0;

function build(v: View, tpl: Tpl) {
  v.tpl = tpl; for (const { json, skin, dye } of tpl) {
    const walk = (p: any, parent: THREE.Group, name: string) => {
      let g = v.parts[name]; if (!g) { g = v.parts[name] = new THREE.Group(); g.position.set(p.x || 0, p.y || 0, p.z || 0); g.rotation.set(p.xRot || 0, p.yRot || 0, p.zRot || 0, 'ZYX'); g.userData.base = [...g.position.toArray(), g.rotation.x, g.rotation.y, g.rotation.z]; parent.add(g); } // второй слой (шерсть, глаза) — на те же части
      if (p.polys) { const m = new THREE.Mesh(geo(p.polys), skin[v.red]); g.add(m); if (dye) v.wool.push([m, skin, dye]); else v.meshes.push([m, skin]); }
      for (const c of p.children || []) walk(c, g, c.name);
    };
    walk(json, v.inner, 'root');
  }
  dress(v); wake();
}
/** цвет шерсти, стрижка, краснота */
function dress(v: View) {
  for (const [m, s] of v.meshes) m.material = s[v.red]; const bare = v.coat[0] === '-', color = bare ? v.coat.slice(1) : v.coat || 'white';
  for (const [m, s, k] of v.wool) { m.visible = k === 'under' ? color !== 'white' : !bare; m.material = woolSkin(s, color)[v.red]; }
}
/** вырос — другая модель */
function shape(v: View) { v.inner.clear(); v.parts = {}; v.meshes = []; v.wool = []; const was = v.baby; load(v.type + (was ? '_baby' : '')).then(t => { if (v.baby === was && !v.meshes.length) build(v, t); }).catch(mc.noteErr); }
/** от ядра: кто где (координаты игры) */
export function setMobs(set: MobView[], gone: number[]) {
  const now = performance.now();
  for (const [id, x, y, z, yaw, head, pitch, type, red, dead, ground, eat, baby, coat] of set) {
    const to = new THREE.Vector3(x - .5, y - .5, z - .5); let v = mobs.get(id);
    if (!v) { if (!LOOK[type]) continue; const obj = new THREE.Group(), inner = new THREE.Group(); obj.add(inner); obj.position.copy(to); obj.rotation.order = 'YZX'; scene.add(obj);
      inner.matrixAutoUpdate = false; inner.matrix.makeScale(-1, -1, 1).multiply(new THREE.Matrix4().makeTranslation(0, -1.501, 0)).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16)); // LivingEntityRenderer.submit
      v = { type, obj, inner, parts: {}, meshes: [], wool: [], tpl: null, baby: !!baby, coat, from: to.clone(), to, q: [], want: [yaw, head, pitch], turn: [yaw, head, pitch], steps: 0, yaw, yawO: yaw, head, headO: head, pitch, pitchO: pitch, eat: 0, eating: false, red, dead, deadT: now, ground: !!ground, pos: 0, spd: 0, spdO: 0, flap: 0, flapO: 0, fs: 0, fsO: 0, fling: 1, age: Math.random() * 1000 }; mobs.set(id, v);
      shape(v); } else if (!!baby !== v.baby) { v.baby = !!baby; shape(v); }
    v.q.push([to, !!ground, [yaw, head, pitch], eat]); if (v.q.length > 6) { const l = v.q.pop()!; [v.to, v.ground, v.want] = l; chew(v, l[3]); v.q = []; v.from.copy(v.to); v.turn = v.want; v.steps = 0; [v.yaw, v.head, v.pitch] = v.want; [v.yawO, v.headO, v.pitchO] = v.want; } /* был в фоне или подвис — сразу туда, где моб сейчас */ if (dead && !v.dead) v.deadT = now; v.dead = dead;
    if (red !== v.red) { if (red) v.spd = 1.5; /* LivingEntity.handleDamageEvent: ударили — ноги засеменили */ v.red = red; dress(v); } if (coat !== v.coat) { v.coat = coat; dress(v); }
  }
  for (const id of gone) { const v = mobs.get(id); if (v) { scene.remove(v.obj); mobs.delete(id); } }
  wake(); if (mobs.size && !raf) { ticked = now; raf = requestAnimationFrame(step); }
}
const lerp = (a: number, x: number, y: number) => x + a * (y - x), wrap = (d: number) => { d %= 360; return d >= 180 ? d - 360 : d < -180 ? d + 360 : d; };
/** жуёт траву: голова — вместе с шагом, на котором овца остановилась; пошла раньше времени — голову поднимает сразу */
function chew(v: View, eat: number) { if (eat && !v.eating) v.eat = 40; else if (!eat && v.eat > 4) v.eat = 4; v.eating = eat > 0; }
/** раз в 50 мс — следующий шаг ядра (идут по порядку и ровно, даже если пришли пачкой; отстали больше чем на 3 — догоняем) и повороты: в игре клиент получает их
 *  раз в 3 тика и растягивает на 3 (SteppedInterpolationHandler, lerpHeadTo); шаг ходьбы (LivingEntity.calculateEntityAnimation: сдвиг × 4, не больше 1, сглаживание 0.4), крылья (Chicken.aiStep) */
function tick(v: View) {
  if (v.eat > 0) v.eat--;
  v.from.copy(v.to); for (let n = v.q.length > 3 ? 2 : 1; n > 0 && v.q.length; n--) { const s = v.q.shift()!; [v.to, v.ground, v.want] = s; chew(v, s[3]); }
  if (v.steps <= 0 && v.want.some((w, i) => w !== v.turn[i])) { v.turn = v.want; v.steps = 3; }
  v.yawO = v.yaw; v.headO = v.head; v.pitchO = v.pitch;
  if (v.steps > 0) { const [y, h, p] = v.turn, k = v.steps--; v.yaw += wrap(y - v.yaw) / k; v.head += wrap(h - v.head) / k; v.pitch += (p - v.pitch) / k; }
  v.age++; const d = Math.min(Math.hypot(v.to.x - v.from.x, v.to.z - v.from.z) * 4, 1); v.spdO = v.spd; v.spd += (d - v.spd) * .4; if (v.dead) v.spd = v.spdO = v.pos = 0; if (v.spd < 1e-3) v.spd = 0; v.pos += v.spd * (v.baby ? 3 : 1);
  if (v.type === 'chicken') { v.flapO = v.flap; v.fsO = v.fs; v.fs = Math.max(0, Math.min(1, v.fs + (v.ground ? -1 : 4) * .3)); if (!v.ground && v.fling < 1) v.fling = 1; v.fling *= .9; v.flap += v.fling * 2; }
}
function step() {
  const now = performance.now(); let n = Math.floor((now - ticked) / 50); if (n > 0) { ticked += n * 50; n = Math.min(n, 5); while (n--) for (const v of mobs.values()) tick(v); }
  const pt = Math.min(1, (now - ticked) / 50); let live = false;
  for (const v of mobs.values()) {
    const moving = !v.obj.position.equals(v.to) || v.q.length > 0 || v.steps > 0; v.obj.position.lerpVectors(v.from, v.to, pt);
    if (moving || v.spd || v.spdO || v.dead || v.fs || v.eat || v.yaw !== v.yawO || v.head !== v.headO || v.pitch !== v.pitchO || /zombie|skeleton/.test(v.type)) live = true; // стоячей корове перерисовка не нужна; у зомби и скелета покачиваются руки
    const yaw = lerp(pt, v.yawO, v.yaw), head = lerp(pt, v.headO, v.head), pitch = lerp(pt, v.pitchO, v.pitch);
    v.obj.rotation.y = (180 - yaw) * Math.PI / 180;
    if (v.dead) v.obj.rotation.z = Math.min(1, Math.sqrt(Math.max(0, (now - v.deadT) / 50 - 1) / 20 * 1.6)) * (v.type === 'spider' ? Math.PI : Math.PI / 2); // падает набок (паук — на спину)
    pose(v, pt, yaw, head, pitch);
  }
  if (live) wake(); raf = mobs.size ? requestAnimationFrame(step) : 0;
}
function pose(v: View, pt: number, yaw: number, head: number, pitch: number) {
  const P = v.parts, D = Math.PI / 180, { cos, sin, PI } = Math; if (!P.body && !P.body0) return;
  for (const n in P) { const b = P[n].userData.base; P[n].position.set(b[0], b[1], b[2]); P[n].rotation.set(b[3], b[4], b[5]); }
  const spd = Math.min(1, lerp(pt, v.spdO, v.spd)), pos = v.pos - v.spd * (v.baby ? 3 : 1) * (1 - pt), a = pos * .6662, age = v.age + pt, c = cos(a) * 1.4 * spd, x = (n: string, r: number) => { P[n].rotation.x = r; }; // WalkAnimationState.position
  if (P.head) P.head.rotation.x = pitch * D, P.head.rotation.y = wrap(head - yaw) * D;
  if (v.eat > 0) { const t = v.eat; P.head.position.y += (v.baby ? 4.5 : 9) * (t >= 4 && t <= 36 ? 1 : t < 4 ? (t - pt) / 4 : -(t - 40 - pt) / 4); P.head.rotation.x = PI / 5 + (t > 4 && t <= 36 ? .21991149 * sin((t - 4 - pt) / 32 * 28.7) : 0); } // Sheep.getHeadEatPositionScale, getHeadEatAngleScale
  if (v.type === 'spider') {
    const leg = (n: string, ph: number) => { const sw = -(cos(a * 2 + ph) * .4) * spd, st = Math.abs(sin(a + ph) * .4) * spd; for (const [s, k] of [['right_', 1], ['left_', -1]] as const) { const r = P[s + n].rotation; r.y += k * sw; r.z += k * st; } };
    leg('hind_leg', 0); leg('middle_hind_leg', PI); leg('middle_front_leg', PI / 2); leg('front_leg', PI * 1.5); return;
  }
  if (v.type === 'chicken') { x('right_leg', c); x('left_leg', -c); const f = (sin(lerp(pt, v.flapO, v.flap)) + 1) * lerp(pt, v.fsO, v.fs); P.right_wing.rotation.z = f; P.left_wing.rotation.z = -f; return; }
  if (P.right_hind_leg) { x('right_hind_leg', c); x('left_hind_leg', -c); x('right_front_leg', -c); x('left_front_leg', c); return; } // QuadrupedModel, CreeperModel
  x('right_leg', c); x('left_leg', -c); P.right_leg.rotation.y = P.right_leg.rotation.z = .005; P.left_leg.rotation.y = P.left_leg.rotation.z = -.005;
  const z = v.type === 'zombie', arm = cos(a) * spd; x('right_arm', z ? -PI / 2.25 : -arm); x('left_arm', z ? -PI / 2.25 : arm); if (z) { P.right_arm.rotation.y = -.1; P.left_arm.rotation.y = .1; }
  const bz = cos(age * .09) * .05 + .05, bx = sin(age * .067) * .05; P.right_arm.rotation.z += bz; P.right_arm.rotation.x += bx; P.left_arm.rotation.z -= bz; P.left_arm.rotation.x -= bx; // AnimationUtils.bobArms
}
/** где моб (координаты игры, низ) и его размер — для искр */
export const mobSpot = (id: number) => { const v = mobs.get(id); if (!v) return null; const p = v.obj.position, m = bodyOf(v.type, v.baby); return { x: p.x + .5, y: p.y + .5, z: p.z + .5, w: m.w, h: m.h }; };
export const anyMobs = () => mobs.size > 0;
/** моб под лучом (его коробка по видимому месту) ближе max; мёртвого не задеть */
export function mobAt(r: THREE.Ray, max: number) {
  let best: { id: number, type: string, dist: number } | null = null; const b = new THREE.Box3(), p = new THREE.Vector3();
  for (const [id, v] of mobs) { if (v.dead) continue; const m = bodyOf(v.type, v.baby), o = v.obj.position, h = m.w / 2; b.min.set(o.x - h, o.y, o.z - h); b.max.set(o.x + h, o.y + m.h, o.z + h);
    if (b.containsPoint(r.origin)) p.copy(r.origin); else if (!r.intersectBox(b, p)) continue; const d = p.distanceTo(r.origin); if (d <= max && (!best || d < best.dist)) best = { id, type: v.type, dist: d }; }
  return best;
}

// Мобы (5е): модели — из игры (MF-GameDump → public/models/mob/<вид>.json), текстуры — из файлов игры, анимации — setupAnim классов моделей
// (QuadrupedModel, HumanoidModel + animateZombieArms, ChickenModel, SpiderModel). Где моб и что с ним — решает ядро (core/entity/mob.ts), здесь только показ.
// ponytail: у каждого моба свои 6–12 деталей (вызовов отрисовки) — на ферме в сотни мобов собрать в InstancedMesh.
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { bodyOf, MOBS, type MobView } from '../core/entity/mob.ts';
import { DYES } from '../core/world/gen/items.ts';
import { cam, scene, wake } from './scene.ts';
import { held } from './player.ts';
import { meshes } from './ents.ts';

/** слои: модель, текстура; glow — глаза паука (светятся в темноте); dye — цвета шерсти: wool — у нестриженой, under — подшёрсток у цветной взрослой (виден и после стрижки) */
type Layer = { m: string, t: string, glow?: boolean, dye?: 'wool' | 'under' | 'collar' };
const LOOK: Record<string, Layer[]> = {
  cow_baby: [{ m: 'cow_baby', t: 'cow/cow_temperate_baby' }], pig_baby: [{ m: 'pig_baby', t: 'pig/pig_temperate_baby' }], chicken_baby: [{ m: 'chicken_baby', t: 'chicken/chicken_temperate_baby' }], sheep_baby: [{ m: 'sheep_baby', t: 'sheep/sheep_baby' }, { m: 'sheep_wool_baby', t: 'sheep/sheep_wool_baby', dye: 'wool' }],
  cow: [{ m: 'cow', t: 'cow/cow_temperate' }], pig: [{ m: 'pig', t: 'pig/pig_temperate' }], chicken: [{ m: 'chicken', t: 'chicken/chicken_temperate' }], sheep: [{ m: 'sheep', t: 'sheep/sheep' }, { m: 'sheep_wool_undercoat', t: 'sheep/sheep_wool_undercoat', dye: 'under' }, { m: 'sheep_wool', t: 'sheep/sheep_wool', dye: 'wool' }],
  husk: [{ m: 'husk', t: 'zombie/husk' }], stray: [{ m: 'stray', t: 'skeleton/stray' }, { m: 'stray_outer', t: 'skeleton/stray_overlay' }], bogged: [{ m: 'bogged', t: 'skeleton/bogged' }, { m: 'bogged_outer', t: 'skeleton/bogged_overlay' }], parched: [{ m: 'parched', t: 'skeleton/parched' }],
  cave_spider: [{ m: 'cave_spider', t: 'spider/cave_spider' }, { m: 'cave_spider', t: 'spider/spider_eyes', glow: true }], silverfish: [{ m: 'silverfish', t: 'silverfish/silverfish' }], endermite: [{ m: 'endermite', t: 'endermite/endermite' }],
  mooshroom: [{ m: 'mooshroom', t: 'cow/mooshroom_red' }], mooshroom_baby: [{ m: 'mooshroom_baby', t: 'cow/mooshroom_red_baby' }], mooshroom_brown: [{ m: 'mooshroom', t: 'cow/mooshroom_brown' }], mooshroom_baby_brown: [{ m: 'mooshroom_baby', t: 'cow/mooshroom_brown_baby' }],
  enderman: [{ m: 'enderman', t: 'enderman/enderman' }, { m: 'enderman', t: 'enderman/enderman_eyes', glow: true }],
  zombie: [{ m: 'zombie', t: 'zombie/zombie' }], skeleton: [{ m: 'skeleton', t: 'skeleton/skeleton' }], creeper: [{ m: 'creeper', t: 'creeper/creeper' }], spider: [{ m: 'spider', t: 'spider/spider' }, { m: 'spider', t: 'spider/spider_eyes', glow: true }],
};
/** волк и кошка: окрас, у волка ещё вид — дикий, злой, приручённый; у приручённых — ошейник цвета краски */
const petLook = (v: { type: string, baby: boolean, coat: string, act: number }) => { const [skin, collar] = v.coat.split(':'), b = v.baby ? '_baby' : '', w = v.type === 'wolf', k = `${v.type}${skin && '_' + skin}${!w ? '' : collar ? '_tame' : v.act & 16 ? '_angry' : ''}${b}`, id = `pet:${k}${collar ? '+' : ''}`;
  LOOK[id] ??= [{ m: v.type + b, t: `${v.type}/${k}` }, ...(collar ? [{ m: v.type + b + (w ? '' : '_collar'), t: `${v.type}/${v.type}_collar${b}`, dye: 'collar' as const }] : [])]; return id; }, isPet = (type: string) => !!MOBS[type]?.tame;
type Skin = [normal: THREE.Material, hurt: THREE.Material];
type Tpl = { json: any, skin: Skin, dye?: Layer['dye'] }[];
/** шерсть цвета краски (ColorLerper.Type.SHEEP: краска × 0.75, белая — 0xE6E6E6): материалы — по одному на цвет */
const wools = new Map<string, Skin>();
const woolSkin = (s: Skin, color: string, plain = false): Skin => { const map = (s[0] as THREE.MeshLambertMaterial).map!, k = map.uuid + color; let w = wools.get(k); if (!w) { const c = new THREE.Color(color === 'white' && !plain ? 0xe6e6e6 : DYES[color + '_dye']?.[0] ?? 0xe6e6e6); if (color !== 'white' && !plain) { c.convertLinearToSRGB().multiplyScalar(.75).convertSRGBToLinear(); }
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
type View = { type: string, /** какая модель и картинка сейчас */ look?: string, /** волк: отряхивается (0…2) и прошлый тик; наклон головы, когда просит (0…1) */ shake: number, shakeO: number, beg: number, begO: number, /** кошка ложится: тело и хвост (0…1) */ lie: number, lieO: number, lieT: number, lieTO: number, obj: THREE.Group, inner: THREE.Group, parts: Parts, meshes: [THREE.Mesh, Skin][], /** детали шерсти: сетка, её обычные материалы, какая */ wool: [THREE.Mesh, Skin, 'wool' | 'under' | 'collar'][], tpl: Tpl | null, baby: boolean, coat: string, from: THREE.Vector3, to: THREE.Vector3, /** шаги ядра, которые ещё не показаны: место, на земле ли, повороты (вместе — иначе идёт в одну сторону, а смотрит в другую) */ q: [THREE.Vector3, boolean, number[], number][], /** куда поворачивается: тело, голова, наклон; через сколько тиков дойдёт */ want: number[], turn: number[], steps: number, yaw: number, yawO: number, head: number, headO: number, pitch: number, pitchO: number, /** овца жуёт траву: 40 тиков до конца */ eat: number, eating: boolean, red: number, dead: number, deadT: number, ground: boolean,
  /** WalkAnimationState */ pos: number, spd: number, spdO: number, /** Chicken: взмах крыльев */ flap: number, flapO: number, /** что делает (MobView): 1 — руки подняты, 2 — горит, 4 — натягивает лук, 8 — шипит, 16 — эндермен зол */ act: number, /** ударов всего; взмах: тик 0…6; шипение 0…30 (swell); тиков натяжения */ hits: number, sw: number, swO: number, fuse: number, fuseO: number, pull: number, bow: THREE.Group | null, bowKey: string, flame: THREE.Group | null, white: boolean,  fs: number, fsO: number, fling: number, age: number };
const mobs = new Map<number, View>(); let raf = 0, ticked = 0;

function build(v: View, tpl: Tpl) {
  v.tpl = tpl; for (const { json, skin, dye } of tpl) {
    const walk = (p: any, parent: THREE.Group, name: string) => {
      let g = v.parts[name]; if (!g) { g = v.parts[name] = new THREE.Group(); g.position.set(p.x || 0, p.y || 0, p.z || 0); g.rotation.set(p.xRot || 0, p.yRot || 0, p.zRot || 0, 'ZYX'); if (p.scale) g.scale.fromArray(p.scale); g.userData.base = [...g.position.toArray(), g.rotation.x, g.rotation.y, g.rotation.z]; parent.add(g); } // второй слой (шерсть, глаза) — на те же части
      if (p.polys) { const m = new THREE.Mesh(geo(p.polys), skin[v.red]); g.add(m); if (dye === 'collar') m.renderOrder = 1; if (dye) v.wool.push([m, skin, dye]); else v.meshes.push([m, skin]); }
      for (const c of p.children || []) walk(c, g, c.name);
    };
    walk(json, v.inner, 'root');
  }
  if (hunts(v) === 'bow' && v.parts.right_arm) { const g = v.bow = new THREE.Group(), at = new THREE.Group(); g.position.x = 1; g.rotation.set(-PI / 2, PI, 0, 'XYZ'); at.position.set(1, 2, -10); at.scale.setScalar(16); g.add(at); v.parts.right_arm.add(g); v.bowKey = ''; bow(v); } // ItemInHandLayer, SkeletonModel.translateToHand
  shrooms(v); carry(v); dress(v); wake();
}
const STAND = new THREE.Matrix4().makeScale(-1, -1, 1).multiply(new THREE.Matrix4().makeTranslation(0, -1.501, 0)).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16));
const PI = Math.PI, hunts = (v: View) => MOBS[v.type]?.hunt;
/** портальные искры эндермита — ставит particles.ts */
export const sparks: { /** капля с мокрого волка */ drop?: (x: number, y: number, z: number) => void, portal?: (x: number, y: number, z: number, v: number[]) => void } = {};
/** грибы на муумке (MushroomCowMushroomLayer): два на спине, один на голове */
let cross: THREE.BufferGeometry | null = null;
function shrooms(v: View) {
  if (v.type !== 'mooshroom' || v.baby || !v.parts.head) return; const at = v.parts, brown = v.coat === 'brown';
  if (!cross) { cross = new THREE.BufferGeometry(); const p: number[] = [], u: number[] = [], n: number[] = []; for (const [a, b, c, d] of [[.05, .05, .95, .95], [.05, .95, .95, .05]]) { p.push(a, 0, b, c, 0, d, c, 1, d, a, 1, b); u.push(0, 0, 1, 0, 1, 1, 0, 1); for (let i = 0; i < 4; i++) n.push(0, 1, 0); }
    cross.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); cross.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); cross.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); cross.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); }
  (mc.texture('block/' + (brown ? 'brown' : 'red') + '_mushroom') as Promise<THREE.Texture>).then(map => { if (v.parts !== at) return; const T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z), RY = (a: number) => new THREE.Matrix4().makeRotationY(a * PI / 180), end = new THREE.Matrix4().makeScale(-1, -1, 1).multiply(T(-.5, -.5, -.5)), mat = new THREE.MeshLambertMaterial({ map, alphaTest: .1, side: THREE.DoubleSide });
    const put = (g: THREE.Object3D, ...m: THREE.Matrix4[]) => { const o = new THREE.Mesh(cross!, mat); o.matrixAutoUpdate = false; o.matrix.makeScale(16, 16, 16); for (const q of [...m, end]) o.matrix.multiply(q); g.add(o); };
    put(v.inner, T(.2, -.35, .5), RY(-48)); put(v.inner, T(.2, -.35, .5), RY(42), T(.1, 0, -.6), RY(-48)); put(at.head, T(0, -.7, -.2), RY(-78)); wake(); }).catch(mc.noteErr);
}
/** блок в руках эндермена (CarriedBlockLayer) */
function carry(v: View) {
  if (v.type !== 'enderman') return; const s = v.coat, at = v.inner, old = at.getObjectByName('carry'); if (old) at.remove(old); if (!s) return;
  Promise.resolve(mc.template(s)).then(t => { if (!t || v.coat !== s || v.inner !== at || at.getObjectByName('carry')) return; const o = meshes(t), T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z), D = PI / 180;
    o.name = 'carry'; o.matrixAutoUpdate = false; o.matrix.makeScale(16, 16, 16); for (const m of [T(0, .6875, -.75), new THREE.Matrix4().makeRotationX(20 * D), new THREE.Matrix4().makeRotationY(45 * D), T(.25, .1875, .25), new THREE.Matrix4().makeScale(-.5, -.5, .5), new THREE.Matrix4().makeRotationY(90 * D), T(.5, .5, .5)]) o.matrix.multiply(m); at.add(o); wake(); }).catch(mc.noteErr);
}
/** лук в руке скелета: пока натягивает — своя модель на каждой стадии */
function bow(v: View) {
  if (!v.bow) return; const k = v.act & 4 ? 'bow_pulling_' + (v.pull * .05 >= .9 ? 2 : v.pull * .05 >= .65 ? 1 : 0) : 'bow'; if (k === v.bowKey) return; v.bowKey = k; const at = v.bow.children[0];
  held('bow', 'thirdperson_righthand', k === 'bow' ? undefined : k).o.then(o => { if (v.bowKey === k) { at.clear(); at.add(o.clone()); wake(); } }).catch(mc.noteErr);
}
/** огонь на горящем мобе (FlameFeatureRenderer): плоскости друг над другом лицом к камере, кадры fire_0 и fire_1 по очереди */
let fires: Promise<THREE.MeshBasicMaterial[]> | null = null, fireMats: THREE.MeshBasicMaterial[] = [];
const loadFire = () => fires ??= Promise.all(['fire_0', 'fire_1'].map(async n => { const b = await createImageBitmap(await (await mc.cfetch(mc.texUrl('block/' + n))).blob()), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d')!; x.drawImage(b, 0, 0);
  const t = new THREE.DataTexture(new Uint8Array(x.getImageData(0, 0, b.width, b.height).data), b.width, b.height); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.wrapT = THREE.RepeatWrapping; t.repeat.y = b.width / b.height; t.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map: t, alphaTest: .1, side: THREE.DoubleSide }); })).then(m => fireMats = m);
function burn(v: View, on: boolean) {
  if (!on) { if (v.flame) { v.obj.remove(v.flame); v.flame = null; } return; } if (v.flame) return; const g = v.flame = new THREE.Group(); v.obj.add(g);
  loadFire().then(mats => { const m = bodyOf(v.type, v.baby), s = m.w * 1.4; let h = m.h / s, r = .5, y = 0, z = .3 - Math.trunc(h) * .02; g.scale.setScalar(s);
    for (let i = 0; h > 0; i++, h -= .45, y += .45, r *= .9, z -= .03) { const [a, b] = (i >> 1) % 2 === 0 ? [1, 0] : [0, 1], q = new THREE.BufferGeometry(); // вершины как в игре: (−r, низ), (r, низ), (r, верх), (−r, верх)
      q.setAttribute('position', new THREE.Float32BufferAttribute([-r, y, z, r, y, z, r, y + 1.4, z, -r, y + 1.4, z], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([a, .99, b, .99, b, .01, a, .01], 2)); q.setIndex([0, 1, 2, 0, 2, 3]); g.add(new THREE.Mesh(q, mats[i % 2])); } wake(); }).catch(mc.noteErr);
}
/** крипер перед взрывом мигает белым (getWhiteOverlayProgress) */
const whites = new Map<Skin, THREE.Material>(); const whiteSkin = (s: Skin) => { let m = whites.get(s); if (!m) { const c = (s[0] as THREE.MeshLambertMaterial).clone(); c.color.setScalar(.5); c.emissive.setScalar(.4); whites.set(s, m = c); } return m; };
/** мокрый волк темнее (getWetShade). ponytail: без плавного высыхания */
const wets = new Map<Skin, THREE.Material>(); const wetSkin = (s: Skin) => { let m = wets.get(s); if (!m) { const c = (s[0] as THREE.MeshLambertMaterial).clone(); c.color.setScalar(.56); wets.set(s, m = c); } return m; };
/** цвет шерсти, стрижка, краснота */
function dress(v: View) {
  if (v.parts.mushrooms) v.parts.mushrooms.visible = v.coat !== '-'; // болотника постригли
  for (const [m, s] of v.meshes) m.material = v.white ? whiteSkin(s) : s[v.red]; const bare = v.coat[0] === '-', color = bare ? v.coat.slice(1) : v.coat || 'white';
  if (isPet(v.type)) { for (const [m, s] of v.wool) m.material = woolSkin(s, v.coat.split(':')[1] || 'red', true)[v.red]; if (v.act & 256 && !v.red) for (const [m, s] of v.meshes) m.material = wetSkin(s); return; }
  for (const [m, s, k] of v.wool) { m.visible = k === 'under' ? color !== 'white' : !bare; m.material = woolSkin(s, color)[v.red]; }
}
/** вырос — другая модель */
function shape(v: View) { v.bow = null; v.inner.clear(); v.parts = {}; v.meshes = []; v.wool = []; const was = v.baby, look = v.look = isPet(v.type) ? petLook(v) : v.type + (was ? '_baby' : '') + (v.type === 'mooshroom' && v.coat === 'brown' ? '_brown' : ''); load(look).then(t => { if (v.look === look && !v.meshes.length) build(v, t); }).catch(mc.noteErr); }
/** от ядра: кто где (координаты игры) */
export function setMobs(set: MobView[], gone: number[]) {
  const now = performance.now();
  for (const [id, x, y, z, yaw, head, pitch, type, red, dead, ground, eat, baby, coat, act, hits] of set) {
    const to = new THREE.Vector3(x - .5, y - .5, z - .5); let v = mobs.get(id);
    if (!v) { if (!MOBS[type]) continue; const obj = new THREE.Group(), inner = new THREE.Group(); obj.add(inner); obj.position.copy(to); obj.rotation.order = 'YZX'; scene.add(obj);
      inner.matrixAutoUpdate = false; inner.matrix.copy(STAND); // LivingEntityRenderer.submit
      v = { type, obj, inner, parts: {}, meshes: [], wool: [], tpl: null, baby: !!baby, coat, from: to.clone(), to, q: [], want: [yaw, head, pitch], turn: [yaw, head, pitch], steps: 0, yaw, yawO: yaw, head, headO: head, pitch, pitchO: pitch, eat: 0, eating: false, red, dead, deadT: now, ground: !!ground, pos: 0, spd: 0, spdO: 0, flap: 0, flapO: 0, act: 0, hits, sw: 0, swO: 0, fuse: 0, fuseO: 0, pull: 0, bow: null, bowKey: '', flame: null, white: false, shake: 0, shakeO: 0, beg: 0, begO: 0, lie: 0, lieO: 0, lieT: 0, lieTO: 0, fs: 0, fsO: 0, fling: 1, age: Math.random() * 1000 }; mobs.set(id, v);
      shape(v); } else if (!!baby !== v.baby) { v.baby = !!baby; shape(v); }
    v.q.push([to, !!ground, [yaw, head, pitch], eat]); if (v.q.length > 6) { const l = v.q.pop()!; [v.to, v.ground, v.want] = l; chew(v, l[3]); v.q = []; v.from.copy(v.to); v.turn = v.want; v.steps = 0; [v.yaw, v.head, v.pitch] = v.want; [v.yawO, v.headO, v.pitchO] = v.want; } /* был в фоне или подвис — сразу туда, где моб сейчас */ if (hits !== v.hits) { v.hits = hits; if (!v.sw) v.sw = 1; } if (act !== v.act) { if (!(v.act & 4)) v.pull = 0; if (act & 128 && !(v.act & 128)) v.shake = v.shakeO = 0; const wet = (act ^ v.act) & 256; v.act = act; burn(v, !!(act & 2)); bow(v); if (wet) dress(v); if (isPet(type) && petLook(v) !== v.look) shape(v); }
    if (dead && !v.dead) v.deadT = now; v.dead = dead;
    if (red !== v.red) { if (red) v.spd = 1.5; /* LivingEntity.handleDamageEvent: ударили — ноги засеменили */ v.red = red; dress(v); } if (coat !== v.coat) { v.coat = coat; dress(v); carry(v); if (isPet(type) && petLook(v) !== v.look) shape(v); }
  }
  for (const id of gone) { const v = mobs.get(id); if (v) { scene.remove(v.obj); mobs.delete(id); } }
  wake(); if (mobs.size && !raf) { ticked = now; raf = requestAnimationFrame(step); }
}
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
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
  v.swO = v.sw; if (v.sw) v.sw = (v.sw + 1) % 7; v.fuseO = v.fuse; v.fuse = Math.max(0, Math.min(30, v.fuse + (v.act & 8 ? 1 : -1))); if (v.act & 4) { v.pull++; bow(v); }
  v.age++; const d = Math.min(Math.hypot(v.to.x - v.from.x, v.to.z - v.from.z) * 4, 1); v.spdO = v.spd; v.spd += (d - v.spd) * .4; if (v.dead) v.spd = v.spdO = v.pos = 0; if (v.spd < 1e-3) v.spd = 0; v.pos += v.spd * (v.baby ? 3 : 1);
  if (/^enderm/.test(v.type) && !v.dead) for (let i = 0, m = MOBS[v.type]; i < 2; i++) sparks.portal?.(v.to.x + .5 + (Math.random() - .5) * m.w, v.to.y + .5 + Math.random() * m.h - (m.h > 1 ? .25 : 0), v.to.z + .5 + (Math.random() - .5) * m.w, [(Math.random() - .5) * 2, -Math.random(), (Math.random() - .5) * 2]);
  if (v.type === 'wolf') { v.begO = v.beg; v.beg += ((v.act & 64 ? 1 : 0) - v.beg) * .4; v.shakeO = v.shake; if (v.act & 128) { v.shake = Math.min(2, v.shake + .05); if (v.shake > .4) for (let n = Math.trunc(Math.sin((v.shake - .4) * PI) * 7); n > 0; n--) sparks.drop?.(v.to.x + .5 + (Math.random() - .5) * .6, v.to.y + 1.3, v.to.z + .5 + (Math.random() - .5) * .6); } else v.shake = v.shakeO = 0; } // Wolf.tick
  if (v.type === 'cat') { const on = v.act & 512; v.lieO = v.lie; v.lieTO = v.lieT; v.lie = on ? Math.min(1, v.lie + .15) : Math.max(0, v.lie - .22); v.lieT = on ? Math.min(1, v.lieT + .08) : Math.max(0, v.lieT - .13); } // Cat.updateLieDownAmount
  if (v.type === 'chicken') { v.flapO = v.flap; v.fsO = v.fs; v.fs = Math.max(0, Math.min(1, v.fs + (v.ground ? -1 : 4) * .3)); if (!v.ground && v.fling < 1) v.fling = 1; v.fling *= .9; v.flap += v.fling * 2; }
}
function step() {
  const now = performance.now(); let n = Math.floor((now - ticked) / 50); if (n > 0) { ticked += n * 50; n = Math.min(n, 5); while (n--) for (const v of mobs.values()) tick(v); }
  const pt = Math.min(1, (now - ticked) / 50); let live = false; for (const m of fireMats) m.map!.offset.y = Math.floor(now / 50) % Math.round(1 / m.map!.repeat.y) * m.map!.repeat.y;
  for (const v of mobs.values()) {
    const moving = !v.obj.position.equals(v.to) || v.q.length > 0 || v.steps > 0; v.obj.position.lerpVectors(v.from, v.to, pt); if (v.act & 16) { v.obj.position.x += gauss() * .02; v.obj.position.z += gauss() * .02; } // EndermanRenderer.getRenderOffset: злой дрожит
    if (moving || v.spd || v.spdO || v.dead || v.fs || v.eat || v.act & 159 || v.lie !== v.lieO || v.lieT !== v.lieTO || v.beg > .01 && v.beg < .99 || v.sw || v.fuse || v.yaw !== v.yawO || v.head !== v.headO || v.pitch !== v.pitchO || /^(zombie|husk|silverfish|endermite|enderman)$/.test(v.type) || v.bow) live = true; // стоячей корове перерисовка не нужна; у зомби и скелета покачиваются руки
    const yaw = lerp(pt, v.yawO, v.yaw), head = lerp(pt, v.headO, v.head), pitch = lerp(pt, v.pitchO, v.pitch);
    v.obj.rotation.y = (180 - yaw) * Math.PI / 180;
    if (v.dead) v.obj.rotation.z = Math.min(1, Math.sqrt(Math.max(0, (now - v.deadT) / 50 - 1) / 20 * 1.6)) * (/spider|silverfish|endermite/.test(v.type) ? Math.PI : Math.PI / 2); // падает набок (паук — на спину)
    if (v.flame) v.flame.rotation.y = Math.atan2(cam.position.x - v.obj.position.x, cam.position.z - v.obj.position.z) - v.obj.rotation.y;
    if (v.type === 'creeper') { let g = lerp(pt, v.fuseO, v.fuse) / 28; const wob = 1 + Math.sin(g * 100) * g * .01, w = Math.trunc(g * 10) % 2 !== 0; if (w !== v.white) { v.white = w; dress(v); } g = Math.min(1, g) ** 4; const s = (1 + g * .4) * wob; v.obj.scale.set(s, (1 + g * .1) / wob, s); } // CreeperRenderer.scale
    pose(v, pt, yaw, head, pitch);
  }
  if (live) wake(); raf = mobs.size ? requestAnimationFrame(step) : 0;
}
function pose(v: View, pt: number, yaw: number, head: number, pitch: number) {
  const P = v.parts, D = Math.PI / 180, { cos, sin, PI } = Math; if (!P.body && !P.body0 && !P.segment0) return;
  for (const n in P) { const b = P[n].userData.base; P[n].position.set(b[0], b[1], b[2]); P[n].rotation.set(b[3], b[4], b[5]); }
  const spd = Math.min(1, lerp(pt, v.spdO, v.spd)), pos = v.pos - v.spd * (v.baby ? 3 : 1) * (1 - pt), a = pos * .6662, age = v.age + pt, c = cos(a) * 1.4 * spd, x = (n: string, r: number) => { P[n].rotation.x = r; }; // WalkAnimationState.position
  if (P.head) P.head.rotation.x = pitch * D, P.head.rotation.y = wrap(head - yaw) * D;
  if (v.eat > 0) { const t = v.eat; P.head.position.y += (v.baby ? 4.5 : 9) * (t >= 4 && t <= 36 ? 1 : t < 4 ? (t - pt) / 4 : -(t - 40 - pt) / 4); P.head.rotation.x = PI / 5 + (t > 4 && t <= 36 ? .21991149 * sin((t - 4 - pt) / 32 * 28.7) : 0); } // Sheep.getHeadEatPositionScale, getHeadEatAngleScale
  if (P.segment0) { const n = P.segment6 ? 7 : 4, [ka, kb] = n === 7 ? [.05, .2] : [.01, .1]; for (let i = 0; i < n; i++) { const p = P['segment' + i], q = age * .9 + i * .15 * PI; p.rotation.y = cos(q) * PI * ka * (1 + Math.abs(i - 2)); p.position.x = sin(q) * PI * kb * Math.abs(i - 2); } // SilverfishModel, EndermiteModel
    if (P.layer0) { P.layer0.rotation.y = P.segment2.rotation.y; for (const [l, k] of [['layer1', 'segment4'], ['layer2', 'segment1']]) { P[l].rotation.y = P[k].rotation.y; P[l].position.x = P[k].position.x; } } return; }
  if (hunts(v) === 'spider') {
    const leg = (n: string, ph: number) => { const sw = -(cos(a * 2 + ph) * .4) * spd, st = Math.abs(sin(a + ph) * .4) * spd; for (const [s, k] of [['right_', 1], ['left_', -1]] as const) { const r = P[s + n].rotation; r.y += k * sw; r.z += k * st; } };
    leg('hind_leg', 0); leg('middle_hind_leg', PI); leg('middle_front_leg', PI / 2); leg('front_leg', PI * 1.5); return;
  }
  if (v.type === 'chicken') { x('right_leg', c); x('left_leg', -c); const f = (sin(lerp(pt, v.flapO, v.flap)) + 1) * lerp(pt, v.fsO, v.fs); P.right_wing.rotation.z = f; P.left_wing.rotation.z = -f; return; }
  if (v.type === 'wolf') { // WolfModel, AdultWolfModel, BabyWolfModel
    const k = v.baby ? .5 : 1, [, tame, hp] = v.coat.split(':'), roll = (o: number) => { const p = Math.max(0, Math.min(1, (lerp(pt, v.shakeO, v.shake) + o) / 1.8)); return sin(p * PI) * sin(p * PI * 11) * .15 * PI; }, tip = lerp(pt, v.begO, v.beg) * .15 * PI + roll(0), T = P.tail;
    T.rotation.y = v.act & 16 ? 0 : c; T.rotation.x = v.act & 16 ? 1.5393804 : tame ? (.55 - (40 - +hp) / 40 * .4) * PI : PI / 5; P.body.rotation.z = roll(-.16); (P.real_head ?? P.head).rotation.z = tip; (P.real_tail ?? T).rotation.z = roll(-.2); if (P.upper_body) P.upper_body.rotation.z = roll(-.08);
    if (!(v.act & 32)) { x('right_hind_leg', c); x('left_hind_leg', -c); x('right_front_leg', -c); x('left_front_leg', c); return; }
    P.body.position.y += 4 * k; P.body.position.z -= 2 * k; x('body', PI / 4 - (v.baby ? 1 : 0)); T.position.y += 9 * k; T.position.z -= 2 * k;
    for (const [s, d] of [['right', 1], ['left', -1]] as const) { const h = P[s + '_hind_leg'], f = P[s + '_front_leg']; h.position.y += 6.7 * k; h.position.z -= 5 * k; h.rotation.x = PI * 1.5; f.rotation.x = 5.811947; f.position.x += .01 * k * d; f.position.y += k; }
    if (P.upper_body) { P.upper_body.position.y += 2; x('upper_body', PI * .4); P.upper_body.rotation.y = 0; } return;
  }
  if (v.type === 'cat') { // AdultFelineModel, BabyFelineModel, CatRenderer.setupRotations
    const k = v.baby ? .5 : 1, { head: H, body: B, tail1: T, tail2: U, left_hind_leg: lh, right_hind_leg: rh, left_front_leg: lf, right_front_leg: rf } = P, q = (n: number) => cos(a + n) * spd, sits = v.act & 32, low = v.act & 1024, runs = v.act & 2048, lie = lerp(pt, v.lieO, v.lie), lt = lerp(pt, v.lieTO, v.lieT), R = (t: number, from: number, to: number) => from + (to - from) * t;
    if (low) { B.position.y += k; H.position.y += 2 * k; T.position.y += k; U.position.y -= 4 * k; U.position.z += 2 * k; T.rotation.x = U.rotation.x = PI / 2; } else if (runs) { U.position.y = T.position.y; U.position.z += 2 * k; T.rotation.x = U.rotation.x = PI / 2; }
    if (!sits) { lh.rotation.x = q(0); rh.rotation.x = q(runs ? .3 : PI); lf.rotation.x = q(runs ? PI + .3 : PI); rf.rotation.x = q(runs ? PI : 0); U.rotation.x = 1.7278761 + (runs ? PI / 10 : low ? .47123894 : PI / 4) * cos(pos) * spd; }
    else if (v.baby) { B.rotation.x -= .43633232; B.position.y++; H.position.z += .75; T.rotation.x += .5454154; T.position.y += 4; T.position.z -= .9; lh.position.z -= .9; rh.position.z -= .9; }
    else { B.rotation.x = PI / 4; B.position.y -= 4; B.position.z += 5; H.position.y -= 3.3; H.position.z++; T.position.y += 8; T.position.z -= 2; U.position.y += 2; U.position.z -= .8; T.rotation.x = 1.7278761; U.rotation.x = 2.670354; for (const l of [lf, rf]) { l.rotation.x = -PI / 20; l.position.y += 2; l.position.z -= 2; } for (const l of [lh, rh]) { l.rotation.x = -PI / 2; l.position.y += 3; l.position.z -= 4; } }
    if (lie > 0 && v.baby) { B.position.x++; H.rotation.x = R(lie, H.rotation.x, PI / 18); H.rotation.z = R(lie, H.rotation.z, -PI * 5 / 12); H.position.x++; H.position.y += .75; H.position.z -= .5; rf.rotation.x = -PI / 4; rf.position.x += 3.5; rf.position.y -= .5; lf.rotation.x = -PI / 2; lf.position.x++; lf.position.y--; lf.position.z -= 2; rh.rotation.set(PI * 2 / 9, PI / 9, -PI / 9); rh.position.x += 2.5; rh.position.y -= .25; rh.position.z += .5; lh.position.x++; lh.position.z--; T.rotation.x += R(lt, T.rotation.x, -PI / 6); T.rotation.z += R(lt, T.rotation.z, -PI / 18); T.position.x++; T.position.y += .5; T.position.z -= .25; }
    else if (lie > 0) { H.rotation.z = R(lie, H.rotation.z, -1.2707963); H.rotation.y = R(lie, H.rotation.y, 1.2707963); lf.rotation.x = -1.2707963; rf.rotation.x = -.47079635; rf.rotation.z = -.2; rf.position.x++; lh.rotation.x = -.4; rh.rotation.x = .5; rh.rotation.z = -.5; rh.position.x += .8; rh.position.y += 2; T.rotation.x = R(lt, T.rotation.x, .8); U.rotation.x = R(lt, U.rotation.x, -.4); }
    v.inner.matrix.makeTranslation(.4 * lie, .15 * lie, .1 * lie).multiply(new THREE.Matrix4().makeRotationZ(lie * PI / 2)).multiply(STAND); v.inner.matrixWorldNeedsUpdate = true; return;
  }
  if (P.right_hind_leg) { x('right_hind_leg', c); x('left_hind_leg', -c); x('right_front_leg', -c); x('left_front_leg', c); return; } // QuadrupedModel, CreeperModel
  x('right_leg', c); x('left_leg', -c); P.right_leg.rotation.y = P.right_leg.rotation.z = .005; P.left_leg.rotation.y = P.left_leg.rotation.z = -.005;
  const z = hunts(v) === 'zombie', arm = cos(a) * spd; x('right_arm', -arm); x('left_arm', arm);
  const sw = v.sw || v.swO ? lerp(pt, v.swO, v.sw || 7) / 6 : 0;
  if (z) { const s = sin(Math.min(1, sw) * PI), q = sin((1 - (1 - sw) ** 2) * PI), rx = -PI / (v.act & 1 ? 1.5 : 2.25) + s * 1.2 - q * .4, ry = .1 - s * .6; P.right_arm.rotation.set(rx, -ry, 0); P.left_arm.rotation.set(rx, ry, 0); } // animateZombieArms
  else if (v.bow) { if (v.act & 1) { const hx = P.head.rotation.x, hy = P.head.rotation.y; P.right_arm.rotation.y = -.1 + hy; P.left_arm.rotation.y = .5 + hy; P.right_arm.rotation.x = P.left_arm.rotation.x = -PI / 2 + hx; } else P.right_arm.rotation.x = P.right_arm.rotation.x * .5 - PI / 10; } // BOW_AND_ARROW, ITEM
  const bz = cos(age * .09) * .05 + .05, bx = sin(age * .067) * .05; P.right_arm.rotation.z += bz; P.right_arm.rotation.x += bx; P.left_arm.rotation.z -= bz; P.left_arm.rotation.x -= bx; // AnimationUtils.bobArms
  if (v.type === 'enderman') { // EndermanModel: длинные руки и ноги машут вдвое слабее; несёт блок — руки вперёд; зол — рот открыт
    if (sw) { const y = sin(Math.sqrt(sw) * PI * 2) * .2, R = P.right_arm, L = P.left_arm; P.body.rotation.y = y; R.position.set(-cos(y) * 5, R.position.y, sin(y) * 5); L.position.set(cos(y) * 5, L.position.y, -sin(y) * 5); R.rotation.y += y * 3; L.rotation.y += y; L.rotation.x += y;
      R.rotation.x -= sin((1 - (1 - sw) ** 4) * PI) * 1.2 + sin(sw * PI) * -(P.head.rotation.x - .7) * .75; R.rotation.z += sin(sw * PI) * -.4; } // setupAttackAnimation
    for (const n of ['right_arm', 'left_arm', 'right_leg', 'left_leg']) x(n, Math.max(-.4, Math.min(.4, P[n].rotation.x * .5)));
    if (v.coat) { P.right_arm.rotation.set(-.5, P.right_arm.rotation.y, .05); P.left_arm.rotation.set(-.5, P.left_arm.rotation.y, -.05); }
    if (v.act & 16) { P.head.position.y -= 5; P.hat.position.y += 5; }
  }
}
/** приручён ли моб под прицелом — нажатие велит сесть или встать */
export const tameMob = (id: number) => { const v = mobs.get(id); return !!v && isPet(v.type) && !!v.coat.split(':')[1]; };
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

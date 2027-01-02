// Мобы на экране (5е): модели — из игры (MF-GameDump → public/models/mob/<вид>.json), картинки — из файлов игры. Где моб и что с ним — решает ядро
// (core/entity/mobs.ts), здесь — движение между шагами ядра и кадры; как выглядит вид — в его файле (mob/animal/, mob/monster/).
// Детали всех мобов рисуются общими сетками — mob/flock.ts.
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { MOBS, bodyOf } from '../core/entity/kinds.ts';
import { seatY } from '../core/entity/vehicle/cartCrew.ts';
import type { MobView } from '../core/entity/mob.ts';
import { crowd, cam, frameTime, scene, wake } from './scene.ts';
import { took, beat } from './prof.ts';
import { drawMobDoll } from './player.ts';
import { burn, flicker } from './mob/flame.ts';
import { lid } from './mob/monster/shulker.ts';
import { LOOKS } from './mob/kinds.ts';
import { drop, flips, label } from './mob/label.ts';
import { dragRopes } from './mob/leash.ts';
import { geo, layer, load, lookKey, type Tpl } from './mob/skins.ts';
import { STAND, lerp, wrap, type View } from './mob/view.ts';
export { sparks } from './mob/view.ts';
import { sparks } from './mob/view.ts';
import { dragonBoxes } from './mob/monster/enderDragon.ts';
import { takeTo } from './ents.ts';
import { dressUp } from './mob/gear.ts';
import { GLOW, halo } from './mob/glow.ts';
import { flock } from './mob/flock.ts';

export const mobs = new Map<number, View>(); let raf = 0, ticked = 0;
/** доля тика в показанном кадре */ export let part = 0;
/** чьими глазами смотрит наблюдатель: сам моб не рисуется (LevelExtractor: entity != camera.entity()) */ export const through = { id: null as number | null };
/** наблюдатель видит невидимых — бледными (Entity.isInvisibleTo, LivingEntityRenderer: forceTransparent) */ let sees = false; export function seeAll(on: boolean) { if (on === sees) return; sees = on; for (const v of mobs.values()) dress(v); wake(); }
const pale = new Map<THREE.Material, THREE.Material>(), faint = (m: THREE.Material) => { let p = pale.get(m); if (!p) { p = m.clone(); p.transparent = true; p.opacity = .15; p.alphaTest = .01; p.depthWrite = false; pale.set(m, p); } return p; };

function build(v: View, tpl: Tpl) {
  for (const { json, skin, dye, over } of tpl) {
    const walk = (p: any, parent: THREE.Group, name: string) => {
      let g = v.parts[name];
      if (!g) { // второй слой (шерсть, глаза) — на те же части
        g = v.parts[name] = new THREE.Group(); g.position.set(p.x || 0, p.y || 0, p.z || 0); g.rotation.set(p.xRot || 0, p.yRot || 0, p.zRot || 0, 'ZYX'); if (p.scale) g.scale.fromArray(p.scale);
        g.userData.base = [...g.position.toArray(), g.rotation.x, g.rotation.y, g.rotation.z]; parent.add(g);
      }
      if (p.polys) { const m = new THREE.Mesh(geo(p.polys), skin[v.red]); g.add(m); m.renderOrder = over ?? (dye === 'collar' ? 1 : 0); if (dye) v.dyed.push([m, skin, dye]); else v.meshes.push([m, skin]); }
      for (const c of p.children || []) walk(c, g, c.name);
    };
    walk(json, v.inner, (json as any).children?.some((c: any) => c.name === 'root') ? 'model' : 'root'); // у некоторых (лягушка, вредина) внутри есть своя часть root со своим местом
  }
  LOOKS[v.type].built?.(v); dressUp(v, v.gear); dress(v); halo(v); wake();
}
/** материалы: обычный или красный, дальше — своё у вида */
function dress(v: View) { const hid = !!(v.act >> 24 & 1), seen = !hid || sees; for (const [m, s] of v.meshes) { m.material = hid && sees ? faint(s[v.red]) : s[v.red]; m.visible = seen; } for (const [m] of v.dyed) m.visible = !hid; /* невидимый: только вещи */ LOOKS[v.type].dress?.(v); }
/** другая модель или картинка (вырос, приручён, разозлился) — собрать заново */
function shape(v: View, grew: boolean, ready?: () => void) {
  const layers = LOOKS[v.type].layers(v), look = lookKey(layers); if (look === v.look) return; v.look = look;
  const clear = () => { v.inner.clear(); v.parts = {}; v.meshes = []; v.dyed = []; }; if (grew) clear(); // у детёныша другие части
  load(layers).then(t => { if (v.look !== look) return; clear(); build(v, t); pose(v, 1, v.yaw); ready?.(); }).catch(mc.noteErr); // пока грузится — виден прежний, иначе моб мигнёт
}
function create(type: string, to: THREE.Vector3, turn: number[], o: Pick<View, 'baby' | 'coat' | 'red' | 'dead' | 'ground' | 'hits'>): View {
  const obj = new THREE.Group(), inner = new THREE.Group(), [yaw, head, pitch] = turn; obj.add(inner); obj.position.copy(to); obj.rotation.order = 'YZX'; scene.add(obj); inner.matrixAutoUpdate = false; inner.matrix.copy(STAND);
  for (const l of LOOKS[type].ahead ?? []) layer(l).catch(mc.noteErr);
  return { type, ...o, act: 0, deadT: performance.now(), obj, inner, look: '', parts: {}, meshes: [], dyed: [], flame: null, from: to.clone(), to: to.clone(), goal: to, aim: to.clone(), left: 0, q: [], want: turn, turn, steps: 0, yaw, yawO: yaw, head, headO: head, pitch, pitchO: pitch, pos: 0, spd: 0, spdO: 0, sw: 0, swO: 0, age: Math.random() * 1000, eat: 0, eating: false };
}
/** моб-картинка внутри рассадника: стоит лицом к югу, не живёт */
export function doll(type: string, coat: string, /** модель пришла */ ready?: () => void) { const v = create(type, new THREE.Vector3(), [0, 0, 0], { baby: false, coat, red: 0, dead: 0, ground: true, hits: 0 }); v.obj.removeFromParent(); v.obj.rotation.y = Math.PI; shape(v, false, ready); return v.obj; }
/** новое имя: табличка; Dinnerbone и Grumm — вверх ногами */
function entitle(v: View, name: string | undefined, baby: boolean) {
  v.name = name; if (v.label) drop(v.label); const h = bodyOf(v.type, baby, LOOKS[v.type].size?.(v)).h; v.label = name ? label(name, h) : undefined; if (v.label) v.obj.add(v.label);
  if (flips(name)) { const g = new THREE.Group(); g.position.y = h + .1; g.rotation.z = Math.PI; g.add(v.inner); v.obj.add(g); } else if (v.inner.parent !== v.obj) { v.inner.parent?.removeFromParent(); v.obj.add(v.inner); }
}
/** чьё имя видно: моб под прицелом, null — ничьё; без номера — все (редактор) */
export function aimName(id?: number | null) { if (id !== shown) { shown = id; wake(); } } let shown: number | null | undefined;
/** от ядра: кто где (координаты игры) */
export function setMobs(set: MobView[], gone: number[]) {
  const now = performance.now();
  for (const [id, x, y, z, yaw, head, pitch, type, red, dead, ground, eat, baby, coat, act, hits, name, gear] of set) {
    const L = LOOKS[type]; if (!L) continue; const to = new THREE.Vector3(x - .5, y - .5, z - .5), turn = [yaw, head, pitch]; let v = mobs.get(id);
    if (!v) mobs.set(id, v = create(type, to, turn, { baby: !!baby, coat, red, dead, ground: !!ground, hits }));
    v.q.push([to, !!ground, turn, eat]); if (v.q.length > 6) jumpTo(v);
    if (gear !== v.gear) { v.gear = gear; dressUp(v, gear); wake(); }
    if (name !== v.name || !!baby !== v.baby && v.label) entitle(v, name, !!baby);
    if (hits !== v.hits) { v.hits = hits; if (!v.sw) v.sw = 1; }
    if (dead && !v.dead) v.deadT = now; v.dead = dead; if (red && !v.red) v.spd = 1.5; // LivingEntity.handleDamageEvent: ударили — ноги засеменили
    const was = { act: v.act, coat: v.coat }, other = act !== was.act || coat !== was.coat, blush = red !== v.red, grew = v.baby !== !!baby; v.baby = !!baby; v.act = act; v.coat = coat; v.red = red;
    shape(v, grew); if (other) { burn(v, !!(act & 2)); L.changed?.(v, was); if ((act ^ was.act) & GLOW) halo(v); } if (other || blush) dress(v);
  }
  for (const id of gone) { const v = mobs.get(id); if (v) { if (v.label) drop(v.label); scene.remove(v.obj); mobs.delete(id); } }
  wake(); if (mobs.size && !raf) { ticked = now; raf = requestAnimationFrame(step); }
}
/** был в фоне или подвис — сразу туда, где моб сейчас */
function jumpTo(v: View) {
  const l = v.q.pop()!; [v.goal, v.ground, v.want] = l; chew(v, l[3]); v.q = []; v.to.copy(v.goal); v.from.copy(v.to); v.left = 0; v.turn = v.want; v.steps = 0; [v.yaw, v.head, v.pitch] = v.want; [v.yawO, v.headO, v.pitchO] = v.want;
}
/** жуёт траву: голова — вместе с шагом, на котором овца остановилась; пошла раньше времени — голову поднимает сразу */
function chew(v: View, eat: number) { if (eat && !v.eating) v.eat = 40; else if (!eat && v.eat > 4) v.eat = 4; v.eating = eat > 0; }
/** раз в 50 мс — следующий шаг ядра (идут по порядку и ровно, даже если пришли пачкой; отстали больше чем на 3 — догоняем) и повороты: в игре клиент получает их
 *  раз в 3 тика и растягивает на 3 (SteppedInterpolationHandler, lerpHeadTo); шаг ходьбы (LivingEntity.calculateEntityAnimation: сдвиг × 4, не больше 1, сглаживание 0.4) */
function tick(v: View) {
  if (v.eat > 0) v.eat--;
  v.from.copy(v.to); for (let n = v.q.length > 3 ? 2 : 1; n > 0 && v.q.length; n--) { const s = v.q.shift()!; [v.goal, v.ground, v.want] = s; chew(v, s[3]); }
  const tied = !!(v.act & 1 << 25) || !!MOBS[v.type].boat; // лодка и кто в ней — вместе
  if (tied || MOBS[v.type].seat && v.act & 256) { v.to.copy(v.goal); v.left = 0; } // под всадником — без сглаживания: лошадь ведёт он сам (isLocalInstanceAuthoritative)
  else { if (v.left <= 0 && !v.to.equals(v.goal)) { v.aim.copy(v.goal); v.left = v.aim.distanceToSquared(v.to) > 16 ? 1 : 3; } // место — тоже раз в 3 тика и на 3 тика: иначе лошадь взлетает на блок рывком. Далеко (эндермен) — сразу
    if (v.left > 0) { if (v.left === 1) v.to.copy(v.aim); else v.to.lerp(v.aim, 1 / v.left); v.left--; } }
  if (v.steps <= 0 && v.want.some((w, i) => w !== v.turn[i])) { v.turn = v.want; v.steps = tied ? 1 : 3; }
  v.yawO = v.yaw; v.headO = v.head; v.pitchO = v.pitch;
  if (v.steps > 0) { const [y, h, p] = v.turn, k = v.steps--; v.yaw += wrap(y - v.yaw) / k; v.head += wrap(h - v.head) / k; v.pitch += (p - v.pitch) / k; }
  v.swO = v.sw; if (v.sw) v.sw = (v.sw + 1) % 7; v.age++;
  const L = LOOKS[v.type], gx = v.to.x - v.from.x, gz = v.to.z - v.from.z, go = Math.sqrt(gx * gx + gz * gz), d = Math.max(Math.min(go * (L.stride?.(v) ?? 4), L.top ?? 1), L.trot ? Math.min(go * 10, .4) : 0); v.spdO = v.spd; v.spd += (d - v.spd) * (L.ease ?? .4); if (v.dead || v.act & 1 << 25) v.spd = v.spdO = v.pos = 0; if (v.spd < 1e-3) v.spd = 0; v.pos += v.spd * (v.baby ? 3 : 1);
  L.tick?.(v);
}
/** седок вагонетки — ровно там, где нарисована она сама: у неё свой счёт кадров, и порознь они разъезжались. null — слез */
export function hold(id: number, at: THREE.Vector3 | null, dy = 0) {
  const v = mobs.get(id); if (!v) return; if (!at) { v.held = undefined; return; }
  (v.held ??= new THREE.Vector3()).set(at.x, at.y + dy + seatY(v.type, v.baby), at.z); v.obj.position.copy(v.held);
}
function step(at: number) {
  const t0 = performance.now(), now = frameTime(at); const T = beat.ms; let n = Math.floor((now - ticked) / T), live = false; if (n > 0) { ticked += n * T; n = Math.min(n, 5); while (n--) for (const v of mobs.values()) tick(v); }
  const pt = part = Math.max(0, Math.min(1, (now - ticked) / T)); flicker(now);
  for (const [id, v] of mobs) {
    if (v.label) v.label.visible = shown === undefined || shown === id;
    const L = LOOKS[v.type], moving = !v.obj.position.equals(v.to) || v.q.length > 0 || v.steps > 0 || v.left > 0 || !v.to.equals(v.goal);
    if (moving || v.spd || v.spdO || v.dead || v.sw || v.flame || v.yaw !== v.yawO || v.head !== v.headO || v.pitch !== v.pitchO || L.moves?.(v)) live = true; // стоячей корове перерисовка не нужна; у зомби и скелета покачиваются руки
    v.obj.position.lerpVectors(v.from, v.to, pt); if (v.held) v.obj.position.copy(v.held); const yaw = lerp(pt, v.yawO, v.yaw) + (v.act & 64 && LOOKS[v.type].shakes ? Math.cos(Math.floor(v.age) * 3.25) * Math.PI * .4 : 0); v.obj.rotation.y = (180 - yaw) * Math.PI / 180;
    if (v.dead) v.obj.rotation.z = Math.min(1, Math.sqrt(Math.max(0, (now - v.deadT) / 50 - 1) / 20 * 1.6)) * (L.onBack ? Math.PI : Math.PI / 2); // падает набок
    if (v.flame) v.flame.rotation.y = Math.atan2(cam.position.x - v.obj.position.x, cam.position.z - v.obj.position.z) - v.obj.rotation.y;
    if (!v.obj.visible) continue; L.frame?.(v, pt); if (v.parts.root) pose(v, pt, yaw); // спрятан (crowd.hide) — позу не считаем
  }
  if (dragRopes(mobs)) live = true; if (live) wake(); raf = mobs.size ? requestAnimationFrame(step) : 0; took('мобы: движение', t0);
}
function pose(v: View, pt: number, yaw: number) {
  const P = v.parts, D = Math.PI / 180; for (const n in P) { const b = P[n].userData.base; P[n].position.set(b[0], b[1], b[2]); P[n].rotation.set(b[3], b[4], b[5]); }
  if (P.head) { P.head.rotation.x = lerp(pt, v.pitchO, v.pitch) * D; P.head.rotation.y = wrap(lerp(pt, v.headO, v.head) - yaw) * D; }
  const pos = v.pos - v.spd * (v.baby ? 3 : 1) * (1 - pt); // WalkAnimationState.position
  LOOKS[v.type].pose(v, { P, pt, pos, a: pos * .6662, spd: Math.min(1, lerp(pt, v.spdO, v.spd)), age: v.age + pt, sit: !!(v.act & 1 << 25), sw: v.sw || v.swO ? lerp(pt, v.swO, v.sw || 7) / 6 : 0 });
}

/** мобы отодвигают игрока (LivingEntity.pushEntities на клиенте, Entity.push): b — его коробка (координаты сцены, как у walker). Без этого он стоит стеной, и моб перед ним ползёт на месте */
export function mobShove(b: number[], x: number, z: number) {
  let vx = 0, vz = 0; for (const v of mobs.values()) {
    const p = v.obj.position, m = bodyOf(v.type, v.baby, LOOKS[v.type].size?.(v)), h = m.w / 2; if (v.dead || MOBS[v.type].airy || MOBS[v.type].boat && b[1] > p.y || !(p.x - h < b[3] && p.x + h > b[0] && p.y < b[4] && p.y + m.h > b[1] && p.z - h < b[5] && p.z + h > b[2])) continue;
    const dx = x - p.x, dz = z - p.z, far = Math.max(Math.abs(dx), Math.abs(dz)); if (far < .01) continue; const d = Math.sqrt(far), k = Math.min(1, 1 / d) / d * Math.fround(.05); vx += dx * k; vz += dz * k;
  }
  return [vx, vz];
}
/** твёрдые мобы (шалкеры; счастливый гаст — кто над ним: y — ноги игрока) — коробки сцены для игрока: на них стоят */
export function solidMobs(y = Infinity) { const out: number[][] = []; for (const v of mobs.values()) if (MOBS[v.type].boat) { const h = MOBS[v.type].w / 2; out.push([v.to.x - h, v.to.y, v.to.z - h, v.to.x + h, v.to.y + MOBS[v.type].h, v.to.z + h]); }
  for (const v of mobs.values()) if (v.type === 'happy_ghast' && !v.dead && !v.baby && !(v.act & 64) && y >= v.to.y + 4 - 1e-4) out.push([v.to.x - 2, v.to.y, v.to.z - 2, v.to.x + 2, v.to.y + 4, v.to.z + 2]);
  for (const v of mobs.values()) if (v.type === 'shulker' && !v.dead) { const { face, peek } = lid(v), k = .5 - Math.sin((.5 + peek) * Math.PI) * .5, b = [v.to.x - .5, v.to.y, v.to.z - .5, v.to.x + .5, v.to.y + 1, v.to.z + .5], ax = [1, 2, 0][face >> 1]; if (face & 1) b[ax] -= k; else b[ax + 3] += k; out.push(b); } return out; }
/** приручён ли моб под прицелом — нажатие велит сесть или встать */
export const tameMob = (id: number) => { const v = mobs.get(id); return !!v && !!MOBS[v.type].tame && !!v.coat.split(':')[1]; };
sparks.where = id => mobs.get(id)?.obj.position.clone() ?? null;
sparks.middle = id => { if (id < 0) return takeTo.f?.() ?? null; const v = mobs.get(id); return v ? v.obj.position.clone().setY(v.obj.position.y + bodyOf(v.type, v.baby, LOOKS[v.type].size?.(v)).h / 2) : null; };
/** где моб (координаты игры, низ) и его размер — для искр */
export const mobSpot = (id: number) => { const v = mobs.get(id); if (!v) return null; const p = v.obj.position, m = bodyOf(v.type, v.baby, LOOKS[v.type].size?.(v)); return { x: p.x + .5, y: p.y + .5, z: p.z + .5, w: m.w, h: m.h }; };
// за стеной не рисуем, в одиночном мире — и дальше, чем в игре (LevelExtractor.isEntityVisible, Entity.shouldRenderAtSqrDistance: 64 блока на блок размера)
crowd.push((k, shown) => { const p = cam.position; for (const [id, v] of mobs) { if (id === through.id) { v.obj.visible = false; continue; } const q = mobSpot(id)!, far = (q.w * 2 + q.h) / 3 * k; v.obj.visible = !(k && (q.x - .5 - p.x) ** 2 + (q.y - .5 - p.y) ** 2 + (q.z - .5 - p.z) ** 2 > far * far) && (!!(v.act & GLOW) || shown(q.x, q.y, q.z, q.w / 2 + .5, q.h)); }
  const t0 = performance.now(); flock(p, mobs.values()); took('мобы: сетки', t0); });
/** моб в окошке (InventoryScreen.extractEntityInInventoryFollowsMouse, 17 пикселей на блок): смотрит на курсор; ax, ay — углы от курсора. На один снимок переезжает из мира в окно */
export function mobDoll(id: number, ir: THREE.WebGLRenderer, cv: HTMLCanvasElement, w: number, h: number, gh: number, ax: number, ay: number) {
  const v = mobs.get(id); if (!v?.parts.root) return; const o = v.obj, at = o.position.clone(), turn = o.rotation.clone(), was = [v.yaw, v.yawO, v.head, v.headO, v.pitch, v.pitchO] as const;
  v.yaw = v.yawO = ax; v.head = v.headO = ax * 2; v.pitch = v.pitchO = -ay; pose(v, 1, ax); o.position.set(0, 0, 0); o.rotation.set(0, (180 - ax) * Math.PI / 180, 0);
  drawMobDoll(ir, cv, w, h, -ay, 17, gh, bodyOf(v.type, v.baby, LOOKS[v.type].size?.(v)).h, o);
  [v.yaw, v.yawO, v.head, v.headO, v.pitch, v.pitchO] = was; scene.add(o); o.position.copy(at); o.rotation.copy(turn); pose(v, part, lerp(part, v.yawO, v.yaw)); o.updateMatrixWorld(true);
}
/** моб на экране — для седока (client/rideMob.ts) */
export const mobView = (id: number) => mobs.get(id);
export const anyMobs = () => mobs.size > 0;
/** моб под лучом (его коробка по видимому месту) ближе max; мёртвого не задеть */
export function mobAt(r: THREE.Ray, max: number, skip: number | null = null) {
  let best: { id: number, type: string, dist: number, /** часть дракона */ limb?: number } | null = null; const b = new THREE.Box3(), p = new THREE.Vector3();
  for (const [id, v] of mobs) {
    if (v.type === 'ender_dragon') { if (!/:0:/.test(v.coat)) continue; dragonBoxes(v).forEach((q, limb) => { if (q.containsPoint(r.origin)) p.copy(r.origin); else if (!r.intersectBox(q, p)) return; const d = p.distanceTo(r.origin); if (d <= max && (!best || d < best.dist)) best = { id, type: v.type, dist: d, limb }; }); continue; }
    if (v.dead || id === skip) continue; const m = bodyOf(v.type, v.baby, LOOKS[v.type].size?.(v)), o = v.obj.position, h = m.w / 2; b.min.set(o.x - h, o.y, o.z - h); b.max.set(o.x + h, o.y + m.h, o.z + h);
    if (b.containsPoint(r.origin)) p.copy(r.origin); else if (!r.intersectBox(b, p)) continue; const d = p.distanceTo(r.origin); if (d <= max && (!best || d < best.dist)) best = { id, type: v.type, dist: d };
  }
  return best;
}

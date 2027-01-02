// Моб на экране: что о нём помнит отрисовка и чем виды отличаются. Каждый вид — в своём файле (animal/, monster/), список — kinds.ts,
// движение и кадры — ../mobs.ts, материалы — skins.ts, общие позы — pose.ts
import * as THREE from 'three';

/** слой: модель (public/models/mob), картинка (entity/…); glow — светится в темноте (глаза); dye — красится: wool, under (подшёрсток), collar (ошейник), armor (конская броня); veil — полупрозрачный поверх прошлого (отметины) */
export type Layer = { m: string, t: string, glow?: boolean, dye?: 'wool' | 'under' | 'collar' | 'armor' | 'body' | 'pattern' | /** яркость своя у каждого — ставит вид */ 'pulse', veil?: boolean, /** ветер: прозрачный, картинка бежит вбок */ wind?: boolean, /** сияние брони (EnergySwirlLayer): складывается с цветом, картинка бежит */ swirl?: boolean, /** светится сам (getBlockLightLevel 15) */ bright?: boolean, /** поверх чего лежит: слои одного размера с телом (броня, седло лошади) — кто больше, тот виден */ lift?: number, /** который по счёту слой на той же модели: рисовать позже нижних */ over?: number };
export type Skin = [normal: THREE.Material, hurt: THREE.Material];
export type Parts = Record<string, THREE.Group>;
export type View = {
  type: string, baby: boolean, /** имя с бирки и табличка с ним */ name?: string, /** броня и вещь в руке, как прислало ядро */ gear?: string, label?: THREE.Sprite, /** окрас и что делает — см. MobView в core/entity/mob.ts */ coat: string, act: number, red: number, dead: number, deadT: number, ground: boolean,
  obj: THREE.Group, inner: THREE.Group, /** какие слои собраны, части модели, детали и их материалы, крашеные детали */ look: string, parts: Parts, meshes: [THREE.Mesh, Skin][], dyed: [THREE.Mesh, Skin, Layer['dye']][], flame: THREE.Group | null,
  /** в вагонетке: где рисовать (см. hold) */ held?: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3, /** последнее место от ядра; куда едет сейчас и сколько тиков осталось */ goal: THREE.Vector3, aim: THREE.Vector3, left: number, /** шаги ядра, которые ещё не показаны: место, на земле ли, повороты (вместе — иначе идёт в одну сторону, а смотрит в другую), жуёт ли */ q: [THREE.Vector3, boolean, number[], number][],
  /** куда поворачивается: тело, голова, наклон; через сколько тиков дойдёт */ want: number[], turn: number[], steps: number, yaw: number, yawO: number, head: number, headO: number, pitch: number, pitchO: number,
  /** WalkAnimationState */ pos: number, spd: number, spdO: number, /** ударов всего; взмах: тик 0…6 */ hits: number, sw: number, swO: number, /** сколько тиков показан */ age: number, /** овца жуёт траву: 40 тиков до конца */ eat: number, eating: boolean,
};
/** кадр: части, доля тика, фаза и сила шага, возраст, взмах 0…1, поворот головы */
export type Pose = { P: Parts, pt: number, pos: number, a: number, spd: number, age: number, sw: number, /** сидит в лодке */ sit?: boolean };
/** как выглядит вид */
export type MobLook = {
  layers: (v: View) => Layer[],
  /** во сколько раз больше обычного (слизень) */ size?: (v: View) => number,
  /** во сколько раз шаг больше сдвига (updateWalkAnimation; обычно 4) */ stride?: (v: View) => number, /** как быстро ноги набирают ход (обычно 0.4) */ ease?: number,
  /** и не больше скольких (обычно 1) */ top?: number,
  /** на тихом ходу ноги переступают заметнее, чем в игре: там у медленной лошади они отклоняются на 4–7° и кажется, что она едет (просил пользователь 2026-12-23) */
  trot?: boolean,
  /** что могут надеть — грузится заранее, чтобы надетое было видно сразу */
  ahead?: Layer[],
  /** setupAnim: повернуть части (голова уже повёрнута) */ pose: (v: View, p: Pose) => void,
  /** модель собрана — навесить своё (лук, грибы) */ built?: (v: View) => void, /** сменил окрас или занятие */ changed?: (v: View, was: { act: number, coat: string }) => void, /** материалы: краска, шерсть (обычные уже стоят) */ dress?: (v: View) => void,
  /** раз в 50 мс; каждый кадр */ tick?: (v: View) => void, frame?: (v: View, pt: number) => void, /** перерисовывать, даже когда стоит */ moves?: (v: View) => boolean, /** трясётся перед превращением (act 64) */ shakes?: boolean, /** умирая, падает на спину, а не набок */ onBack?: boolean,
};
/** своё состояние вида — видно только его файлу */
export function state<T>(make: () => T) { const all = new WeakMap<View, T>(); return (v: View) => { let s = all.get(v); if (!s) all.set(v, s = make()); return s; }; }
export const lerp = (a: number, x: number, y: number) => x + a * (y - x), wrap = (d: number) => { d %= 360; return d >= 180 ? d - 360 : d < -180 ? d + 360 : d; };
/** искры, которые ставит particles.ts: портальные (эндермен, эндермит), капля с мокрого волка */
export const sparks: { /** след стрелы: цвет эффекта, у спектральной — пусто */ trail?: (hex: string, x: number, y: number, z: number) => void, /** дракон: взрыв (big — большой), взмах крыльев, дыхание, где моб (сцена) */ blast?: (x: number, y: number, z: number, big: boolean) => void, beat?: (x: number, y: number, z: number) => void, breath?: (x: number, y: number, z: number, v: number[]) => void, where?: (id: number) => THREE.Vector3 | null, /** сердце хранителя */ pound?: (x: number, y: number, z: number) => void, portal?: (x: number, y: number, z: number, v: number[]) => void, drop?: (x: number, y: number, z: number) => void, /** слизь и пламя под прыгнувшим кубом */ goo?: (x: number, y: number, z: number, /** чьи крошки */ of?: string) => void, flame?: (x: number, y: number, z: number) => void, /** светящийся спрут */ glow?: (x: number, y: number, z: number) => void, /** ифрит: дым и треск; фантом: пыль с крыльев и взмах */ smoke?: (x: number, y: number, z: number) => void, burn?: (x: number, y: number, z: number) => void, spore?: (x: number, y: number, z: number) => void, flap?: (x: number, y: number, z: number) => void, /** рядом играет проигрыватель */ disco?: (x: number, y: number, z: number) => boolean, /** чернила — загрузить картинки заранее */ inks?: () => void, /** жуёт: крошки предмета у морды */ munch?: (item: string, x: number, y: number, z: number, yaw: number) => void, /** след пули шалкера */ rod?: (x: number, y: number, z: number) => void, /** искра заклинания; клыки сомкнулись */ magic?: (x: number, y: number, z: number, color: number[]) => void, bite?: (x: number, y: number, z: number) => void, /** крошки того, на чём стоит */ scuff?: (x: number, y: number, z: number) => void, /** нота: цвет 0…1 */ note?: (x: number, y: number, z: number, color: number) => void, /** пузырёк */ bubble?: (x: number, y: number, z: number, v?: number[]) => void, /** середина моба или игрока (−1): куда светит страж */ middle?: (id: number) => THREE.Vector3 | null, /** пчела: жужжит (своё у каждой, злая ли, громкость, высота, где); капля пыльцы */ hum?: (key: object, angry: boolean, vol: number, pitch: number, x: number, y: number, z: number) => void, nectar?: (x: number, y: number, z: number) => void, /** в воде ли точка */ wet?: (x: number, y: number, z: number) => boolean } = {};
/** портальные искры вокруг (Enderman.aiStep, Endermite.aiStep) */
export function portalSparks(v: View, w: number, h: number, low = 0) {
  if (v.dead) return; const R = Math.random, { x, y, z } = v.to;
  for (let i = 0; i < 2; i++) sparks.portal?.(x + .5 + (R() - .5) * w, y + .5 + R() * h - low, z + .5 + (R() - .5) * w, [(R() - .5) * 2, -R(), (R() - .5) * 2]);
}
/** модель стоит на ногах (LivingEntityRenderer.submit) */
export const STAND = new THREE.Matrix4().makeScale(-1, -1, 1).multiply(new THREE.Matrix4().makeTranslation(0, -1.501, 0)).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16));
export const T = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
/** что-то своё на модель: матрицы — в блоках, как PoseStack */
export function attach(to: THREE.Object3D, o: THREE.Object3D, ...m: THREE.Matrix4[]) { o.matrixAutoUpdate = false; o.matrix.makeScale(16, 16, 16); for (const q of m) o.matrix.multiply(q); to.add(o); }

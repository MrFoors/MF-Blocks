// Частицы (5б), как в игре: Particle / SingleQuadParticle и их виды. Координаты — игры (блок 0…1), в сцене — со сдвигом −0.5.
// Виды: крошки блока (TerrainParticle), огонь (FlameParticle: обычный, душ, медный, маленький у свечей), дым и большой дым (SmokeParticle,
// BaseAshSmokeParticle), лава (LavaParticle: летит и дымит), пыль редстоуна (DustParticle). Картинки — textures/particle (список кадров —
// assets/particles/*.json игры). Вода и взрывы (шаг 3): брызги (SplashParticle), пузыри (BubbleParticle, BubbleColumnUpParticle), воронка вниз
// (WaterCurrentDownParticle), капли с потолка (DripParticle), взвесь под водой (SuspendedParticle), дым костра (CampfireSmokeParticle), взрыв
// (HugeExplosionSeedParticle → HugeExplosionParticle, облачка ExplodeParticle), портал (PortalParticle). Блоки сами выпускают частицы (animateTick): каждый тик 667 × 2 случайных клеток вокруг камеры (±16 и ±32)
import { flare } from './beams.ts';
import { setCrack } from './crack.ts';
import { gfx } from './gfx.ts';
import { ck } from '../core/world/world.ts';
import { reeks, vent } from '../core/world/geyser.ts';
import { strike } from './lightning.ts';
import { setBeam } from './beams.ts';
import { nestFx } from './nest.ts';
import { lightNear, shineAt } from './lightGrid.ts';
import { at as hour, creaks, darken } from '../core/world/day.ts';
import { DIM } from '../client/state.ts';
import { dayTime } from '../client/day.ts';
import { skyNow } from '../client/weather.ts';
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { FLAG, info, sturdy } from '../core/world/game.ts';
import { collisionOf } from '../core/world/collision.ts';
import { BIOMES, blendColor } from '../core/world/biomes.ts';
import { fluidOf } from '../core/world/fluid.ts';
import { above, hangs } from '../core/world/drip.ts';
import { mobSpot, sparks } from './mobs.ts';
import { world, coreHooks, shakeCart } from '../editor/edit.ts';
import { scene, renderer, frameHooks, cam, wake } from './scene.ts';
import { RING, powers } from '../core/world/shelves.ts';
import { openLid } from './lids.ts';
import { slide } from './slides.ts';
import { corner, foodOn } from './roast.ts';
import './finds.ts';
import { trialFx } from './trial.ts';
import { burst, rgb, showing, tickShows } from './fireworks.ts';
import type { Star } from '../core/entity/projectile/fireworkRocket.ts';
import { blockSound, loopSound, sound, stopLoop, tri } from '../client/sound.ts';

type Kind = 'terrain' | /** испытание: рассадник увидел игрока (обычный, зловещий), нить от хранилища, под висящим предметом, знак */ 'detect' | 'detect_omen' | 'link' | 'hang' | 'omen' | /** гейзер: струя, пар у воды, клуб; газ и пузырьки активной серы */ 'plume' | 'steam' | 'puff' | 'gas' | 'fizz' | /** скалк растёт: заряд, кончился, душа над катализатором */ 'charge' | 'charge_pop' | 'soul' | /** крик крикуна */ 'shriek' | 'breath' | 'flame' | 'soul_fire_flame' | 'copper_fire_flame' | 'small_flame' | 'smoke' | 'large_smoke' | 'lava' | 'dust'
  | /** воздух Незера */ 'ash' | 'white_ash' | 'crimson_spore' | 'warped_spore' | /** светлячок */ 'firefly' | /** ракета: искра, вспышка */ 'spark' | 'flash' | 'splash' | 'bubble' | 'bubble_up' | 'current_down' | 'underwater' | 'drip_water' | 'drip_lava' | 'fall_water' | 'fall_lava' | 'land_lava' | 'campfire' | 'signal' | 'explosion' | 'poof' | 'portal' | /** буква от книжной полки */ 'rune' | /** ракушка к морскому источнику */ 'nautilus' | 'wake' | 'crit' | /** искры чар при ударе */ 'magic' | 'damage' | 'sweep' | 'gust' | 'heart' | 'angry' | 'glint' | 'ink' | 'glow_ink' | 'glow' | 'wax' | 'spore' | 'note' | 'drip_honey' | 'fall_honey' | 'fall_nectar' | 'totem' | 'effect' | 'instant' | 'rod' | 'sonic' | 'ripple';
/** картинка tex (cut — только её четверть с этого места: крошки), цвет c, прозрачность op (дым костра) */
type P = { /** цвет за жизнь меняется: с какого на какой */ turn?: [number[], number[]], /** искра ракеты: оставляет след, мерцает, цвет к концу */ sp?: { trail: boolean, twinkle: boolean, fade?: number[] }, k: Kind, tex: THREE.Texture, cut?: number[], c: number[], op?: number, o?: number[], frames: THREE.Texture[] | null, x: number, y: number, z: number, xo: number, yo: number, zo: number, xd: number, yd: number, zd: number,
  age: number, life: number, q: number, grav: number, fric: number, phys: boolean, speedUp: boolean, stopped: boolean, onGround: boolean };
/** render/conduit.ts */ export const conduitHook = { set: (_: number[]) => { } };
/** сколько частиц сейчас (F3) */ export const flecks = () => list.length;
const list: P[] = [], MAX = 3000; // ponytail: в игре до 16384 частиц
const group = new THREE.Group(); group.name = 'particles'; scene.add(group);
const r = Math.random;
const GENERIC = [7, 6, 5, 4, 3, 2, 1, 0].map(i => 'particle/generic_' + i); // smoke.json, large_smoke.json, dust.json
const seq = (n: string, a: number) => Array.from({ length: a }, (_, i) => `particle/${n}_${i}`);
const gush = (n: string, pre = 'geyser_') => Array.from({ length: 8 }, (_, i) => `particle/${pre}${n}_0${i + 1}`);
const PICK = new Set<Kind>(['splash', 'wake', 'campfire', 'signal', 'portal', 'rune']); // одна случайная картинка из списка (SpriteSet.get), а не по возрасту
const SPRITES: Partial<Record<Kind, string[]>> = { ash: GENERIC, white_ash: GENERIC, crimson_spore: ['particle/generic_0'], warped_spore: ['particle/generic_0'], firefly: ['particle/firefly'], spark: seq('spark', 8).reverse(), flash: ['particle/flash'], splash: seq('splash', 4), wake: seq('splash', 4), bubble: ['particle/bubble'], bubble_up: ['particle/bubble'], current_down: ['particle/bubble'], underwater: ['particle/generic_0'],
  drip_water: ['particle/drip_hang'], drip_lava: ['particle/drip_hang'], fall_water: ['particle/drip_fall'], fall_lava: ['particle/drip_fall'], land_lava: ['particle/drip_land'], drip_honey: ['particle/drip_hang'], fall_honey: ['particle/drip_fall'], fall_nectar: ['particle/drip_fall'],
  campfire: seq('big_smoke', 12), signal: seq('big_smoke', 12), explosion: seq('explosion', 16), poof: GENERIC, portal: seq('generic', 8), nautilus: ['particle/nautilus'], rune: [...'abcdefghijklmnopqrstuvwxyz'].map(c => 'particle/sga_' + c),
  heart: ['particle/heart'], angry: ['particle/angry'], glint: ['particle/glint'], crit: ['particle/critical_hit'], magic: ['particle/enchanted_hit'], damage: ['particle/damage'], sweep: seq('sweep', 8), gust: seq('gust', 12), ink: GENERIC, glow_ink: GENERIC, glow: ['particle/glow'], wax: ['particle/glow'], spore: ['particle/generic_0'], note: ['particle/note'], effect: seq('effect', 8).reverse(), rod: seq('glitter', 8).reverse(), totem: seq('glitter', 8).reverse(), instant: seq('spell', 8).reverse(),
  breath: ['particle/generic_5', 'particle/generic_6', 'particle/generic_7'], sonic: seq('sonic_boom', 16), ripple: ['particle/vibration'], shriek: ['particle/shriek'], plume: gush('plume'), steam: gush('base'), puff: gush('poof'), gas: gush('noxious_gas', ''), fizz: ['particle/bubble_white'], charge: seq('sculk_charge', 7), charge_pop: seq('sculk_charge_pop', 4), soul: seq('sculk_soul', 11),
  detect: seq('trial_spawner_detection', 5), detect_omen: seq('trial_spawner_detection_ominous', 5), link: ['particle/vault_connection'], hang: ['particle/ominous_spawning'], omen: ['particle/trial_omen'],
  flame: ['particle/flame'], small_flame: ['particle/flame'], soul_fire_flame: ['particle/soul_fire_flame'],
  copper_fire_flame: ['particle/copper_fire_flame'], smoke: GENERIC, large_smoke: GENERIC, lava: ['particle/lava'], dust: GENERIC };
/** все картинки частиц — загрузить заранее (client/preload.ts) */
export const FX_TEXTURES = [...new Set(Object.values(SPRITES).flat())];
const texCache = new Map<string, THREE.Texture>();
const tex = (path: string) => { const t = texCache.get(path); if (t) return Promise.resolve(t);
  return (mc.texture(path) as Promise<THREE.Texture>).then(t0 => { const t = t0.clone(); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.mipmaps = []; t.needsUpdate = true; texCache.set(path, t); return t; }); };
/** картинка-лента (vibration.png.mcmeta: кадр в тик) → кадры сверху вниз */
const strip = (t: THREE.Texture) => { const n = Math.max(1, Math.round(t.image.height / t.image.width)); return Array.from({ length: n }, (_, i) => { const c = t.clone(); c.repeat.set(1, 1 / n); c.offset.set(0, 1 - (i + 1) / n); c.needsUpdate = true; return c; }); };
const frames: Partial<Record<Kind, THREE.Texture[]>> = {}, loading = new Set<Kind>();
// картинки — при первой частице вида (при загрузке модуля адрес текстур игры ещё не задан: mc.load)
const framesOf = (k: Kind) => { if (!frames[k] && !loading.has(k)) { loading.add(k); Promise.all(SPRITES[k]!.map(tex)).then(f => { frames[k] = k === 'ripple' ? strip(f[0]) : f; }).catch(() => loading.delete(k)); } return frames[k]; };

/** Particle(x, y, z, xa, ya, za): к скорости — случайное ±0.4, направление сохраняем, длина (2…3)×0.15×0.4, вверх +0.1 */
function baseVel(xa: number, ya: number, za: number) {
  let xd = xa + (r() * 2 - 1) * .4, yd = ya + (r() * 2 - 1) * .4, zd = za + (r() * 2 - 1) * .4; const sp = (r() + r() + 1) * .15, dd = Math.hypot(xd, yd, zd) || 1;
  return [xd / dd * sp * .4, yd / dd * sp * .4 + .1, zd / dd * sp * .4];
}
function add(p: Omit<P, 'xo' | 'yo' | 'zo' | 'age' | 'stopped' | 'onGround'>) {
  if (list.length < MAX) list.push({ ...p, xo: p.x, yo: p.y, zo: p.z, age: 0, stopped: false, onGround: false });
}
// ─── ОДНИМ ЛИСТОМ: все картинки частиц — на общем листе, поэтому хватает двух команд видеокарте: сплошные и прозрачные. Раньше — по команде на картинку, а крошка сломанного блока — каждая своей ───
const SHEET = 1024, sheet = new THREE.DataTexture(new Uint8Array(SHEET * SHEET * 4), SHEET, SHEET); sheet.colorSpace = THREE.SRGBColorSpace; sheet.needsUpdate = true;
/** где на листе картинка: u, v, ширина, высота (доли листа) */ const cells = new Map<object, number[]>(); let sx = 0, sy = 0, row = 0;
/** место картинки; новая кладётся рядами. null — лист полон */
function cellOf(t: THREE.Texture): number[] | null {
  const im = (t as any).image as { data: Uint8Array, width: number, height: number }; let c = cells.get(im); if (c) return c;
  let k = 1; while (Math.max(im.width, im.height) / k > SHEET / 2) k *= 2; const w = Math.max(1, im.width / k | 0), h = Math.max(1, im.height / k | 0); // у крупного ресурспака лента кадров выше листа — берём каждую k-ю точку
  if (sx + w > SHEET) { sx = 0; sy += row; row = 0; } if (sy + h > SHEET) return null;
  const src = new Uint32Array(im.data.buffer, im.data.byteOffset, im.width * im.height), all = new Uint32Array(sheet.image.data.buffer as ArrayBuffer), part = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) all[(sy + y) * SHEET + sx + x] = part[y * w + x] = src[y * k * im.width + x * k];
  const one = new THREE.DataTexture(new Uint8Array(part.buffer), w, h); renderer.copyTextureToTexture(new THREE.Vector2(sx, sy), one, sheet); // только эта картинка, а не весь лист
  cells.set(im, c = [sx / SHEET, sy / SHEET, w / SHEET, h / SHEET]); sx += w; row = Math.max(row, h); return c;
}
function pack(soft: boolean) {
  const geo = new THREE.PlaneGeometry(1, 1), mat = new THREE.MeshBasicMaterial({ map: sheet, side: THREE.DoubleSide, alphaTest: soft ? .005 : .1, transparent: soft, depthWrite: !soft });
  geo.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4)); geo.setAttribute('op', new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1));
  mat.onBeforeCompile = h => { h.vertexShader = 'attribute vec4 cell; attribute float op; varying float vOp;\n' + h.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = cell.xy + uv * cell.zw; vOp = op;');
    h.fragmentShader = 'varying float vOp;\n' + h.fragmentShader.replace('#include <alphatest_fragment>', 'diffuseColor.a *= vOp;\n#include <alphatest_fragment>'); };
  const m = new THREE.InstancedMesh(geo, mat, MAX); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); m.frustumCulled = false; m.count = 0; group.add(m);
  const bufs: [THREE.InstancedBufferAttribute, number][] = [[m.instanceMatrix, 16], [m.instanceColor, 3], [geo.attributes.cell as THREE.InstancedBufferAttribute, 4], [geo.attributes.op as THREE.InstancedBufferAttribute, 1]]; for (const [b] of bufs) b.setUsage(THREE.DynamicDrawUsage); return { m, bufs };
}
const packs = [pack(false), pack(true)];
const BX = new THREE.Vector3(), BY = new THREE.Vector3(), BZ = new THREE.Vector3(), BM = new THREE.Matrix4();
// сколько частица светит сама (getLightCoords): эти — всегда в полную силу; огонь и искры — всё ярче с возрастом, портал — под конец; остальные темнеют вместе с местом
/** FireflyParticle.getFadeAmount: разгорается и гаснет */ const fade = (t: number, up: number, down: number) => t >= 1 - up ? (1 - t) / up : t <= down ? t / down : 1;
const FULL = new Set<Kind>(['spark', 'flash', 'lava', 'explosion', 'sweep', 'gust', 'sonic', 'rod', 'ink', 'glow_ink', 'ripple', 'shriek', 'charge', 'charge_pop', 'soul']), own = (p: P, a: number) => { if (FULL.has(p.k)) return 15; const s = (p.age + a) / p.life; if (p.k === 'firefly') return 15 * fade(Math.min(1, s), .1, .3); return p.k.endsWith('flame') || p.k === 'glow' || p.k === 'wax' ? s * 15 : p.k === 'portal' || (p.k === 'rune' || p.k === 'nautilus') ? s ** 4 * 15 : 0; };
function drawPacks(a: number, again = false) {
  for (const { m } of packs) m.count = 0; const EPS = .01 / SHEET; // чуть внутрь края: соседняя картинка не заденет
  BM.makeRotationFromQuaternion(cam.quaternion).extractBasis(BX, BY, BZ); // лицом к камере
  for (const p of list) { if (p.sp?.twinkle && p.age >= p.life / 3 && Math.floor((p.age + p.life) / 3) % 2) continue;
    const at = cellOf(p.tex); if (!at) { if (again) continue; cells.clear(); sx = sy = row = 0; return drawPacks(a, true); } // лист полон — кладём заново только то, что нужно сейчас
    const { m, bufs } = packs[p.op === undefined ? 0 : 1], i = m.count++, uv = bufs[2][0].array, o = p.cut ?? [p.tex.offset.x, p.tex.offset.y], w = p.cut ? .25 : p.tex.repeat.x, h = p.cut ? .25 : p.tex.repeat.y; bufs[3][0].array[i] = p.op ?? 1;
    uv[i * 4] = at[0] + o[0] * at[2] + EPS; uv[i * 4 + 1] = at[1] + o[1] * at[3] + EPS; uv[i * 4 + 2] = w * at[2] - 2 * EPS; uv[i * 4 + 3] = h * at[3] - 2 * EPS;
    const e = m.instanceMatrix.array, c = m.instanceColor!.array, j = i * 16, q = size(p, a) * 2;
    e[j] = BX.x * q; e[j + 1] = BX.y * q; e[j + 2] = BX.z * q; e[j + 4] = BY.x * q; e[j + 5] = BY.y * q; e[j + 6] = BY.z * q; e[j + 8] = BZ.x * q; e[j + 9] = BZ.y * q; e[j + 10] = BZ.z * q; if (p.k === 'shriek') { e[j] = q; e[j + 1] = e[j + 2] = e[j + 4] = e[j + 8] = 0; e[j + 5] = q * .5; e[j + 6] = q * -.866; e[j + 9] = q * .866; e[j + 10] = q * .5; } // кольцо лежит наклонно (ShriekParticle)
    e[j + 12] = p.xo + (p.x - p.xo) * a - .5; e[j + 13] = p.yo + (p.y - p.yo) * a - .5; e[j + 14] = p.zo + (p.z - p.zo) * a - .5; e[j + 15] = 1;
    const l = shineAt(e[j + 12], e[j + 13], e[j + 14], own(p, a)); c[i * 3] = p.c[0] * l[0]; c[i * 3 + 1] = p.c[1] * l[1]; c[i * 3 + 2] = p.c[2] * l[2]; }
  for (const { m, bufs } of packs) { m.visible = m.count > 0; if (m.count) for (const [b, n] of bufs) { b.clearUpdateRanges(); b.addUpdateRange(0, m.count * n); b.needsUpdate = true; } } // на видеокарту — только занятая часть
}
for (const k of ['detect', 'detect_omen', 'link', 'hang'] as Kind[]) FULL.add(k);
/** эти игра показывает и при «Минимум» (ParticleTypes, overrideLimiter) */
const ALWAYS = new Set<Kind>(['damage', 'explosion', 'gust', 'sonic', 'charge_pop', 'poof', 'ink', 'sweep', 'glow_ink', 'rod', 'detect', 'detect_omen', 'link']);
/** настройка «Частицы» (ClientLevel.calculateParticleLevel): «Меньше» — без каждой третьей. Крошки сломанного блока — всегда */
const sparse = (k: Kind) => { const p = gfx.parts ?? 'all'; return p !== 'all' && !ALWAYS.has(k) && (p === 'min' || r() < 1 / 3); };
/** частица вида k в точке (координаты игры) со скоростью xa, ya, za (как level.addParticle) */
export function particle(k: Exclude<Kind, 'terrain'>, x: number, y: number, z: number, xa = 0, ya = 0, za = 0, color?: number[]) {
  if (sparse(k)) return; const f = framesOf(k); if (!f) return;
  let [xd, yd, zd] = baseVel(xa, ya, za), q = .1 * (r() * .5 + .5) * 2, life = Math.floor(4 / (r() * .9 + .1)), grav = 0, fric = .98, phys = true, speedUp = false, c = [1, 1, 1];
  if (k === 'link' || k === 'hang') { const h = k === 'hang', b = r() * .6 + .4; add({ k, tex: f[0], c: h ? [1, 1, 1] : [b * .9, b * .9, b].map(v => v ** 2.2), op: h ? undefined : 0, o: [x, y, z], frames: f, x: x + xa, y: y + ya, z: z + za, xd: xa, yd: ya, zd: za, life: Math.floor(r() * (h ? 5 : 10)) + (h ? 25 : 30), q: .1 * (r() * .5 + .2) * (h ? 3 + r() * 2 : 1.5), grav, fric, phys: false, speedUp }); return; } // FlyTowardsPosition, FlyStraightTowards
  if (k === 'detect' || k === 'detect_omen') { add({ k, tex: f[0], c, frames: f, x, y, z, xd: 0, yd: (yd - .1) * .9 + .1, zd: 0, life: Math.max(1, Math.floor(8 / (.5 + r() * .5) * 1.5)), q: q * .75 * 1.5, grav: -.1, fric: .96, phys, speedUp: true }); return; } // TrialSpawnerDetectionParticle
  if (k === 'wake') { xd = xa; yd = ya; zd = za; life = Math.floor(8 / (r() * .8 + .2)); } // WakeParticle: след рыбы. ponytail: картинка — одна случайная, в игре — по возрасту
  else if (k.endsWith('flame')) { // RisingParticle + FlameParticle: почти стоит, всплывает только от толчка, сквозь блоки
    fric = .96; xd = xd * .01 + xa; yd = yd * .01 + ya; zd = zd * .01 + za; x += (r() - r()) * .05; y += (r() - r()) * .05; z += (r() - r()) * .05;
    life = Math.floor(8 / (r() * .8 + .2)) + 4; phys = false; if (k === 'small_flame') q *= .5;
  } else if (k === 'smoke' || k === 'large_smoke') { // BaseAshSmokeParticle: (0.1, 0.1, 0.1), серый 0…0.3, 8 тиков, тяжесть −0.1 (всплывает)
    const sc = k === 'large_smoke' ? 2.5 : 1; [xd, yd, zd] = baseVel(0, 0, 0); xd = xd * .1 + xa; yd = yd * .1 + ya; zd = zd * .1 + za;
    const g = r() * .3; c = [g, g, g]; q *= .75 * sc; life = Math.max(1, Math.floor(8 / (r() * .8 + .2) * sc)); grav = -.1; fric = .96; speedUp = true;
  } else if (k === 'lava') { // LavaParticle: подпрыгивает и падает, дымит
    [xd, yd, zd] = baseVel(0, 0, 0); xd *= .8; zd *= .8; yd = r() * .4 + .05; q *= r() * 2 + .2; life = Math.floor(16 / (r() * .8 + .2)); grav = .75; fric = .999;
  } else if (k === 'dust') { // DustParticle: цвет × (0.8…1) × (0.6…1), почти стоит
    xd *= .1; yd *= .1; zd *= .1; const b = r() * .4 + .6, sc = color?.[3] ?? 1; c = (color || [1, 0, 0]).slice(0, 3).map(v => (r() * .2 + .8) * v * b); q *= .75 * sc; life = Math.max(1, Math.floor(8 / (r() * .8 + .2) * sc)); fric = .96; speedUp = true;
  } else if (k === 'splash') { // SplashParticle (WaterDropParticle): подскочила и упала; тяжесть у воды — сразу за тик (0.04)
    [xd, yd, zd] = baseVel(0, 0, 0); xd *= .3; zd *= .3; yd = r() * .2 + .1; life = Math.floor(8 / (r() * .8 + .2)); grav = 1; if (ya === 0 && (xa || za)) { xd = xa; yd = .1; zd = za; }
  } else if (k === 'bubble' || k === 'bubble_up') { // всплывает, вне воды пропадает
    q *= r() * .6 + .2; [xd, yd, zd] = [xa, ya, za].map(v => v * .2 + (r() * 2 - 1) * .02); life = Math.floor((k === 'bubble' ? 8 : 40) / (r() * .8 + .2)); grav = k === 'bubble' ? -.05 : -.125; fric = .85;
  } else if (k === 'current_down') { xd = zd = 0; yd = -.05; q *= r() * .6 + .2; life = Math.floor(r() * 60) + 30; phys = false; fric = 1; // воронка магмы: вниз кругами
  } else if (k === 'ash' || k === 'white_ash') { // BaseAshSmokeParticle: пепел оседает сквозь блоки
    const w = k === 'white_ash', g = r() * .5, v = baseVel(0, 0, 0), a = (m: number) => w ? r() * m * r() * .1 : 0; xd = v[0] * .1 + a(-1.9); yd = v[1] * -.1 + a(-2.5); zd = v[2] * .1 + a(-1.9); c = w ? [186 / 255, 177 / 255, 194 / 255] : [g, g, g]; q *= .75; life = Math.max(1, Math.floor(20 / (r() * .8 + .2))); grav = w ? .0125 : .1; fric = .96; phys = false; speedUp = true;
  } else if (k === 'crimson_spore' || k === 'warped_spore') { // SuspendedParticle: споры висят и плывут
    const w = k === 'warped_spore'; [xd, yd, zd] = baseVel(0, w ? r() * -1.9 * r() * .1 : 0, 0); y -= .125; q *= r() * .6 + .6; life = Math.floor(16 / (r() * .8 + .2)); phys = false; fric = 1; c = w ? [.1, .1, .3] : [.9, .4, .5];
  } else if (k === 'underwater') { xd = yd = zd = 0; y -= .125; q *= r() * .6 + .2; life = Math.floor(16 / (r() * .8 + .2)); phys = false; fric = 1; c = [.4, .4, .7];
  } else if (/^(drip|fall|land)_/.test(k)) { // DripParticle: 40 тиков висит (сползает), падает, внизу — брызги или лужица лавы
    xd = xa; yd = ya; zd = za; grav = k.startsWith('drip') ? .03 : 1.5; life = k.startsWith('drip') ? 40 : Math.floor((k === 'land_lava' ? 16 : 64) / (r() * .8 + .2)); c = k.endsWith('water') ? [.2, .3, 1] : [1, .2857143, .083333336];
    if (k === 'drip_honey') { grav = .015; life = 100; c = [.622, .508, .082]; } else if (k === 'fall_honey') { grav = .25; c = [.582, .448, .082]; } else if (k === 'fall_nectar') { grav = .175; life = Math.floor(16 / (r() * .8 + .2)); c = [.92, .782, .72]; } // HoneyHangProvider, HoneyFallProvider, NectarFallProvider
  } else if (k === 'campfire' || k === 'signal') { // CampfireSmokeParticle: столб дыма, последние 60 тиков тает
    q *= 3; life = Math.floor(r() * 50) + (k === 'signal' ? 280 : 80); grav = 7.5e-5; fric = 1; xd = xa; yd = ya + r() / 500; zd = za;
  } else if (k === 'explosion') { xd = yd = zd = 0; life = 6 + Math.floor(r() * 4); const g = r() * .6 + .4; c = [g, g, g]; q = 2 * (1 - xa * .5); phys = false; // xa — размер
  } else if (k === 'poof') { grav = -.1; fric = .9; [xd, yd, zd] = [xa, ya, za].map(v => v + (r() * 2 - 1) * .05); const g = r() * .3 + .7; c = [g, g, g]; q = .1 * (r() * r() * 6 + 1); life = Math.floor(16 / (r() * .8 + .2)) + 2;
  } else if (k === 'portal') { xd = xa; yd = ya; zd = za; q = .1 * (r() * .2 + .5); const b = r() * .6 + .4; c = [b * .9, b * .3, b]; life = Math.floor(r() * 10) + 40; phys = false; }
  else if ((k === 'rune' || k === 'nautilus')) { xd = xa; yd = ya; zd = za; q = .1 * (r() * .5 + .2); const b = r() * .6 + .4; c = [b * .9, b * .9, b].map(v => v ** 2.2); life = Math.floor(r() * 10) + 30; phys = false; } // FlyTowardsPositionParticle
  else if (k === 'heart' || k === 'angry') { [xd, yd, zd] = baseVel(0, 0, 0).map(v => v * .01); yd += .1; q *= 1.5; life = 16; fric = .86; phys = false; speedUp = true; // HeartParticle
  } else if (k === 'note') { [xd, yd, zd] = baseVel(0, 0, 0).map(v => v * .01); yd += .2; q *= 1.5; life = 6; fric = .66; speedUp = true; c = [0, 1 / 3, 2 / 3].map(d => Math.max(0, Math.sin((xa + d) * Math.PI * 2) * .65 + .35)); // NoteParticle: цвет — вместо скорости
  } else if (k === 'glint') { [xd, yd, zd] = baseVel(xa, ya, za).map(v => v * .02); q *= r() * .6 + .5; life = 3 + Math.floor(r() * 5); fric = .99; phys = false; // SuspendedTownParticle (happy_villager)
  } else if (k === 'spore') { [xd, yd, zd] = [xd, yd, zd].map(v => v * .02); const g = r() * .1 + .2; c = [g, g, g]; q *= r() * .6 + .5; life = Math.floor(20 / (r() * .8 + .2)); fric = .99; phys = false; // SuspendedTownParticle (mycelium)
  } else if (k === 'crit' || k === 'damage' || k === 'magic') { // CritParticle: разлетаются, быстро тормозят, желтеют
    [xd, yd, zd] = baseVel(0, 0, 0).map((v, i) => v * .1 + [xa, ya + (k === 'damage' ? 1 : 0), za][i] * .4); const g = r() * .3 + .6; c = k === 'magic' ? [g * .3, g * .8, g] : [g, g, g]; q *= .75; life = k === 'damage' ? 20 : Math.max(1, Math.floor(6 / (r() * .8 + .6))); grav = .5; fric = .7; phys = false;
  } else if (k === 'ink' || k === 'glow_ink') { xd = xa; yd = ya; zd = za; q = .5; fric = .92; phys = false; life = Math.floor(6 / (r() * .8 + .2)); c = k === 'ink' ? [0, 0, 0] : [.2, .8, .6]; // SquidInkParticle
  } else if (k === 'firefly') { [xd, yd, zd] = baseVel(.5 - r(), r() < .5 ? ya : -ya, .5 - r()).map(v => v * .8); q *= .75 * 1.5; fric = .96; speedUp = true; life = 200 + Math.floor(r() * 101); // FireflyParticle
  } else if (k === 'glow') { [xd, yd, zd] = baseVel(.5 - r(), 0, .5 - r()); xd *= .1; yd *= .2; zd *= .1; q *= .75; fric = .96; phys = false; speedUp = true; life = Math.floor(8 / (r() * .8 + .2)); c = r() < .5 ? [.6, 1, .8] : [.08, .4, .4]; // GlowParticle
  } else if (k === 'wax') { [xd, yd, zd] = [xa * .005, ya * .01, za * .005]; q *= .75; fric = .96; phys = false; speedUp = true; life = 10 + Math.floor(r() * 30); c = [.91, .55, .08]; // GlowParticle.WaxOnProvider
  } else if (k === 'effect' || k === 'instant' || k === 'omen') { // SpellParticle: цвет и сила — от зелья
    [xd, yd, zd] = baseVel(.5 - r(), ya, .5 - r()); yd *= .2; if (!xa && !za) { xd *= .1; zd *= .1; } const f = color?.[3] ?? 1; xd *= f; yd = (yd - .1) * f + .1; zd *= f; q *= .75; grav = -.1; fric = .96; phys = false; speedUp = true; life = Math.floor(8 / (r() * .8 + .2)); c = (color ?? c).slice(0, 3).map(v => v ** 2.2); // цвет дан для экрана
  } else if (k === 'totem') { xd = xa; yd = ya; zd = za; q *= .75; grav = 1.25; fric = .6; life = 60 + Math.floor(r() * 12); c = r() < .25 ? [.6 + r() * .2, .6 + r() * .3, r() * .2] : [.1 + r() * .2, .4 + r() * .3, r() * .2]; c = c.map(v => v ** 2.2); // TotemParticle
  } else if (k === 'rod') { xd = xa; yd = ya; zd = za; q *= .75; grav = .0125; fric = .91; phys = false; life = 60 + Math.floor(r() * 12); // EndRodParticle
  } else if (k === 'breath') { // DragonBreathParticle; color — сила (setPower)
    const f = color?.[0] ?? 1; xd = xa * f; yd = f === 1 ? ya : (ya - .1) * f + .1; zd = za * f; q *= .75; fric = .96; phys = false; life = Math.floor(20 / (r() * .8 + .2)); c = [.718 + r() * .157, 0, .824 + r() * .152].map(v => v ** 2.2);
  } else if (k === 'sonic') { xd = yd = zd = 0; q = 1.5; life = 16; fric = 1; phys = false; const g = r() * .6 + .4; c = [g, g, g]; // SonicBoomParticle
  } else if (k === 'ripple') { xd = yd = zd = 0; q = .3; life = xa; fric = 1; phys = false; // VibrationSignalParticle: xa — сколько тиков лететь. ponytail: повёрнута к камере, а не вдоль пути
  } else if (k === 'charge' || k === 'charge_pop') { xd = xa; yd = ya; zd = za; fric = .96; phys = false; q *= k === 'charge' ? 1.5 : 1; life = k === 'charge' ? 8 + Math.floor(r() * 12) : 6 + Math.floor(r() * 4); // SculkChargeParticle, SculkChargePopParticle
  } else if (k === 'soul') { [xd, yd, zd] = [xa, ya, za]; fric = .96; q *= 1.5; phys = false; life = Math.floor(8 / (r() * .8 + .2)) + 4; // SoulParticle
  } else if (k === 'steam' || k === 'puff') { // GeyserBaseParticle: xa — сколько воды
    const m = (k === 'steam' ? 1.5 : 2) + .25 * xa; [xd, yd, zd] = baseVel(0, 0, 0).map(v => v * m); yd = Math.abs(yd); q *= .75 * (3 + .125 * xa); fric = .725; speedUp = true; life = Math.floor(25 * (.8 + .2 * r()));
  } else if (k === 'plume') { xd = yd = zd = 0; fric = 1; speedUp = true; life = 25 * Math.max(1, xa); grav = -(xa === 1 ? 1.5 : 1) * 5 * Math.max(1, xa) * 1.45; // GeyserPlumeParticle — дальше в tick
  } else if (k === 'gas') { [xd, yd, zd] = baseVel(0, 0, 0).map(v => v * .1); q *= .75 * 3; life = Math.floor(18 / (r() * .5 + .5)); grav = -.02; fric = .96; speedUp = true; // NoxiousGasParticle
  } else if (k === 'fizz') { xd = (r() * 2 - 1) * .02; zd = (r() * 2 - 1) * .02; yd = 0; q = .02 + .02 * r(); grav = -.04; fric = .85; life = 1e9; // SulfurBubbleParticle
  } else if (k === 'shriek') { xd = zd = 0; yd = .1; q = .85; life = 30; phys = false;
  } else if (k === 'gust') { xd = yd = zd = 0; q = 1; life = 12 + Math.floor(r() * 4); fric = 1; phys = false; // GustParticle
  } else if (k === 'spark') { xd = xa; yd = ya; zd = za; q *= .75; grav = .1; fric = .91; life = 48 + Math.floor(r() * 12); if (color) c = color; // SparkParticle
  } else if (k === 'flash') { xd = yd = zd = 0; life = 4; phys = false; if (color) c = color; // OverlayParticle
  } else if (k === 'sweep') { xd = yd = zd = 0; q = 1; life = 4; fric = 1; phys = false; const g = r() * .6 + .4; c = [g, g, g]; } // AttackSweepParticle
  const fr = PICK.has(k) ? [f[Math.floor(r() * f.length)]] : f;
  add({ k, tex: fr[0], c, op: k === 'campfire' ? .9 : k === 'signal' ? .95 : k === 'spark' ? .99 : k === 'firefly' ? 0 : k === 'flash' ? .6 : k === 'shriek' || k === 'gas' ? 1 : undefined, o: k === 'plume' ? gushed(y, xa, q) : k === 'fizz' ? [y, q] : k === 'portal' || (k === 'rune' || k === 'nautilus') ? [x, y, z] : k === 'ripple' ? color ?? [ya] : undefined, frames: fr, ...((k === 'rune' || k === 'nautilus') ? { x: x + xd, y: y + yd, z: z + zd } : { x, y, z }), xd, yd, zd, life, q, grav, fric, phys, speedUp });
}
// ─── ВЗРЫВ, ШИПЕНИЕ, ДЫМОК (события ядра) ────────────────────────────────
/** координаты игры → сцены */
const S = (x: number, y: number, z: number) => [x - .5, y - .5, z - .5];
/** крик крикуна: x, y, z, тик */ const shrieks: number[][] = [];
const SIDE: Record<string, number[]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const gusts: number[][] = []; // порыв ветра (GustSeedParticle): x, y, z, разброс, сколько тиков, пауза, тик
const booms: number[][] = []; // большой взрыв — 8 тиков по 6 клубов (HugeExplosionSeedParticle): x, y, z, тик
/** ClientExplosionTracker: облачка и дым от центра наружу, по одному на задетую клетку (не больше 512), только в воздухе */
function boom(x: number, y: number, z: number, rad: number, blocks: number) {
  if (rad < 2) particle('explosion', x, y, z, 1); else booms.push([x, y, z, 0]);
  for (let i = Math.min(512, blocks); i > 0; i--) {
    let d = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; const l = Math.hypot(...d) || 1; d = d.map(v => v / l); const R = Math.cbrt(r()) * rad, p = [x + d[0] * R, y + d[1] * R, z + d[2] * R];
    if (at(Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2]))) continue;
    const v = .5 / (R / rad + .1) * r() * r() + .3, poof = r() < .5, s = poof ? .5 : 1;
    particle(poof ? 'poof' : 'smoke', x + d[0] * R * s, y + d[1] * R * s, z + d[2] * R * s, d[0] * v, d[1] * v, d[2] * v);
  }
}
/** тотем: 30 тиков искры вокруг того, кто выжил */
const totems: [() => ReturnType<typeof mobSpot> | undefined, number][] = []; export const totemFx = (who: typeof totems[number][0]) => { totems.push([who, 30]); if (list.length < MAX) particle('totem', 0, -999, 0); wake(); };
/** TrackingEmitter: 3 тика искры вокруг моба (номер, сколько осталось) */
const crits: number[][] = [];
const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
/** картинки заранее: пока горит фитиль — взрыва, вошёл в «Прогулку» — брызг (иначе первый раз частиц не будет) */
export const preload = (...k: Kind[]) => { for (const q of k) framesOf(q); };
/** облака дыхания дракона: где, какой радиус, когда видели */
const mist = new Map<string, number[]>();
/** есть ли дыхание в 2 блоках от игрока (BottleItem.use); x, y, z — ноги */
export const mistNear = (x: number, y: number, z: number) => { for (const [k, m] of mist) if (performance.now() - m[4] > 300) mist.delete(k); else if (Math.abs(m[0] - x) < m[3] + 2.3 && Math.abs(m[2] - z) < m[3] + 2.3 && m[1] < y + 3.8 && m[1] + .5 > y - 2) return true; return false; };
const tint = (c: number) => [16, 8, 0].map(b => (c >> b & 255) / 255);
/** завиток эффекта вокруг тела: x, y, z — ноги (LivingEntity.tickEffects) */
/** след стрелы: с эффектом — две капли его цвета, спектральной — белая */ sparks.trail = (hex, x, y, z) => { if (hex) { swirl(parseInt(hex, 16), x, y, z, .5, .5); swirl(parseInt(hex, 16), x, y, z, .5, .5); } else swirl(0xffffff, x, y, z, 0, 0); };
export const swirl = (color: number, x: number, y: number, z: number, w: number, h: number) => particle('effect', x + (r() - .5) * w, y + r() * h, z + (r() - .5) * w, 0, 0, 0, tint(color));
coreHooks.fx = l => { for (const f of l) {
  if (f[0] === 'conduit') { conduitHook.set(f.slice(1) as number[]); continue; }
  if (f[0] === 'beam') { setBeam(f.slice(1) as number[]); continue; }
  if (f[0] === 'lid') { openLid(`${f[1]},${f[2]},${f[3]}`, !!f[4]); continue; }
  if (f[0] === 'slide') { slide(f); continue; }
  if (f[0] === 'bolt') { strike(f[1], f[2], f[3], f[4], !!f[5]); continue; }
  if (f[0] === 'nest' || f[0] === 'nestWait') { const [t, x, y, z, n] = f; nestFx(t, x, y, z, n); continue; }
  if (f[0] === 'trial' || f[0] === 'hang' || f[0] === 'vault') { trialFx(f); continue; }
  if (f[0] === 'shake') { shakeCart(f[1], f[2]); continue; }
  if (f[0] === 'hearts') { const m = mobSpot(f[1]); if (m) for (let i = 0; i < f[2]; i++) particle(f[3] === 3 ? 'angry' : f[3] === 2 ? 'smoke' : f[3] ? 'glint' : 'heart', m.x + (r() * 2 - 1) * m.w, m.y + r() * m.h + .5, m.z + (r() * 2 - 1) * m.w); continue; }
  if (f[0] === 'warp') { const [, a, b, c, x, y, z] = f as unknown as number[]; for (let i = 0; i < 128; i++) { const t = i / 127; particle('portal', a + (x - a) * t + (r() - .5) * 1.2, b + (y - b) * t + r() * 2.9, c + (z - c) * t + (r() - .5) * 1.2, (r() - .5) * .2, (r() - .5) * .2, (r() - .5) * .2); } continue; } // эндермен переместился: LivingEntity.handleEntityEvent 46
  if (f[0] === 'bloom' && f.length > 4) { const [, x, y, z, h] = f as unknown as number[]; for (let i = 0; i < 10; i++) particle('glint', x + .1875 + .625 * r(), y + h + r() * (1 - h), z + .1875 + .625 * r(), gauss() * .02, gauss() * .02, gauss() * .02); continue; } // ComposterBlock.handleFill: h — высота компоста
  if (f[0] === 'bloom') { const [, x, y, z] = f as unknown as number[]; for (let i = 0; i < 15; i++) particle('glint', x + r(), y + r(), z + r(), gauss() * .02, gauss() * .02, gauss() * .02); continue; } // 2011: подросло от пчелы
  if (f[0] === 'ink') { for (let i = 0; i < 30; i++) { const v = (f[8] + r() * 2) * .1; particle(f[7] ? 'glow_ink' : 'ink', f[1], f[2], f[3], (f[4] + r() * .6 - .3) * v, (f[5] + r() * .6 - .3) * v, (f[6] + r() * .6 - .3) * v); } continue; } // Squid.spawnInk
  if (f[0] === 'sparkle') { const [, x, y, z] = f as unknown as number[]; for (let i = f[4] ? 2 : 15; i > 0; i--) particle(f[4] ? 'explosion' : 'crit', x + gauss() * .2, y + gauss() * .2, z + gauss() * .2, f[4] ? 1 : 0); continue; } // ShulkerBullet: сама разбилась или ударили
  if (f[0] === 'blink') { for (let i = 0; i < 128; i++) { const n = f as unknown as number[], k = r(), at = (a: number) => n[a + 3] + (n[a] - n[a + 3]) * k + r() - .5; particle('portal', at(1) + .5, at(2), at(3) + .5, (r() - .5) * .2, (r() - .5) * .2, (r() - .5) * .2); } continue; } // 2016
  if (f[0] === 'witch') { const m = mobSpot(f[1]); if (m) for (let i = 0; i < 10 + r() * 17; i++) { const b = r() * .5 + .35; particle('instant', m.x + gauss() * .13, m.y + m.h + .5 + gauss() * .13, m.z + gauss() * .13, 0, 0, 0, [b, 0, b]); } continue; } // Witch.handleEntityEvent 15
  if (f[0] === 'shatter') { // 2002, 2007: осколки и брызги зелья
    const [x, y, z] = [f[1] + .5, f[2], f[3] + .5], c = tint(f[4]); eatParticles('splash_potion', x, y, z, 0, 0, 8);
    for (let i = 0; i < 100; i++) { const d = r() * 4, a = r() * Math.PI * 2, vx = Math.cos(a) * d, vz = Math.sin(a) * d, b = .75 + r() * .25; particle(f[5] ? 'instant' : 'effect', x + vx * .1, y + .3, z + vz * .1, vx, .01 + r() * .5, vz, [...c.map(v => v * b), d]); } continue;
  }
  if (f[0] === 'swirl') { const m = mobSpot(f[1]); if (m) swirl(f[2], m.x, m.y, m.z, m.w, m.h); continue; }
  if (f[0] === 'breath' && f[5] < 0) mist.set(`${f[1]},${f[2]},${f[3]}`, [f[1], f[2], f[3], f[4], performance.now()]);
  if (f[0] === 'breath') { const wait = f[4] < .5, n = wait ? 2 : Math.min(36, Math.ceil(Math.PI * f[4] * f[4] * .45)); if (wait && r() < .5) continue; // AreaEffectCloud.clientTick. ponytail: частиц вдвое меньше — телефону тяжело
    for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = Math.sqrt(r()) * f[4]; if (f[5] >= 0) { particle('effect', f[1] + Math.cos(a) * d, f[2], f[3] + Math.sin(a) * d, 0, 0, 0, tint(f[5])); continue; } particle('breath', f[1] + Math.cos(a) * d, f[2], f[3] + Math.sin(a) * d, wait ? 0 : (.5 - r()) * .15, wait ? 0 : .01, wait ? 0 : (.5 - r()) * .15); } continue; }
  if (f[0] === 'spew') { for (let i = 0; i < 200; i++) { const d = r() * 4, a = r() * Math.PI * 2, vx = Math.cos(a) * d, vz = Math.sin(a) * d; particle('breath', f[1] + vx * .1, f[2] + .3, f[3] + vz * .1, vx, .01 + r() * .5, vz, [d]); } continue; } // 2006
  if (f[0] === 'burst') { particle('explosion', f[1] + .5, f[2] + .5, f[3] + .5); continue; } // 2008
  if (f[0] === 'crack') { setCrack(f[1], f[2], f[3], world.at(f[1], f[2], f[3]), f[5], f[4]); wake(); continue; }
  if (f[0] === 'sonic') { particle('sonic', f[1], f[2], f[3]); continue; }
  if (f[0] === 'ripple') { particle('ripple', f[1], f[2], f[3], f[5], f[4], 0, f[6]); continue; } // к блоку — его середина, к мобу — номер
  if (f[0] === 'charge') { const [, x, y, z, n, on] = f; preload('charge', 'charge_pop'); // 3006
    if (n) { if (r() < .3 + n * .1) sound('block.sculk.charge', .15 + .02 * n * n * r(), .4 + .3 * n * r(), [x, y, z]);
      for (const d of on.length ? on : Object.keys(SIDE)) { const s = SIDE[d], k = on.length ? .35 : s[1] ? .65 : .57; for (let i = Math.floor(r() * (n + 1)); i > 0; i--) { const p = s.map(v => v ? v * k : r() - .5), v = s.map(q => q ? 0 : (r() - .5) * .01); particle('charge', x + .5 + p[0], y + .5 + p[1], z + .5 + p[2], v[0], v[1], v[2]); } } continue; }
    sound('block.sculk.charge', 1, 1, [x, y, z]); const s = at(x, y, z), full = !!s && ((info(s)?.flags ?? 0) & FLAG.collisionFull) !== 0; for (let i = full ? 40 : 20; i > 0; i--) { const v = [0, 0, 0].map(() => r() * 2 - 1), k = full ? .45 : .25; particle('charge_pop', x + .5 + v[0] * k, y + .5 + v[1] * k, z + .5 + v[2] * k, v[0] * .07, v[1] * .07, v[2] * .07); } continue; }
  if (f[0] === 'souls') { preload('soul'); for (let i = 0; i < 2; i++) particle('soul', f[1] + .5 + gauss() * .2, f[2] + 1.15, f[3] + .5 + gauss() * .2); continue; } // SculkCatalystBlockEntity.bloom
  if (f[0] === 'shriek') { preload('shriek'); shrieks.push([f[1] + .5, f[2] + .5, f[3] + .5, 0]); continue; } // 3007: десять колец через 5 тиков
  if (f[0] === 'slam') { const X = Math.floor(f[1]), Y = Math.floor(f[2] - 1e-3), Z = Math.floor(f[3]), s = at(X, Y, Z); if (s) for (let i = 0; i < 24; i++) { const a = r() * 6.283, d = 1 + r() * 2.5; crumb(s, f[1] + Math.cos(a) * d, Y + 1.05, f[3] + Math.sin(a) * d, Math.cos(a) * .1, .2 + r() * .25, Math.sin(a) * .1); } continue; } // LevelEvent 2013. ponytail: крошки вместо столбиков пыли
  if (f[0] === 'gust') { gusts.push(f[4] < 2 ? [f[1], f[2], f[3], 1, 3, 2, 0] : [f[1], f[2], f[3], 3, 7, 0, 0]); continue; }
  if (f[0] === 'sweep') { particle('sweep', f[1], f[2], f[3]); continue; }
  if (f[0] === 'hit') { const m = mobSpot(f[1]); if (m) for (let i = 0; i < f[3]; i++) particle('damage', m.x + gauss() * .1, m.y + m.h / 2, m.z + gauss() * .1, gauss() * .2, gauss() * .2, gauss() * .2); if (f[2]) crits.push([f[1], 3, 0]); if (f[4]) crits.push([f[1], 3, 1]); continue; }
  if (f[0] === 'sound') { sound(f[4], f[5], f[6], S(f[1], f[2], f[3])); continue; }
  if (f[0] === 'rocket') { burst([f[1], f[2], f[3]], [f[4], f[5], f[6]], f[7] as Star[]); continue; }
  if (f[0] === 'eye') { const [, x, y, z, a, b, c, wet] = f, p = [x - a * .25, y - b * .25, z - c * .25]; if (wet) for (let i = 0; i < 4; i++) particle('bubble', p[0], p[1], p[2], a, b, c); else particle('portal', p[0] + r() * .6 - .3, p[1] - .5, p[2] + r() * .6 - .3, a, b, c); continue; } // EyeOfEnder.spawnParticles
  if (f[0] === 'eyeBreak') { const x = f[1] + .5, y = f[2], z = f[3] + .5; void eyeBits(x, y, z); for (let i = 0; i < 40; i++) { const a = Math.cos(i * Math.PI / 20), b = Math.sin(i * Math.PI / 20); for (const k of [-5, -7]) particle('portal', x + a * 5, y - .4, z + b * 5, a * k, 0, b * k); } continue; } // 2003
  if (f[0] === 'rift') return flare(f[1], f[2], f[3], !!f[4]);
  if (f[0] === 'socket') { sound('block.end_portal_frame.fill', 1, 1, [f[1] + .5, f[2] + .5, f[3] + .5]); for (let i = 0; i < 16; i++) particle('smoke', f[1] + (5 + r() * 6) / 16, f[2] + .8125, f[3] + (5 + r() * 6) / 16, 0, 0, 0); continue; } // 1503
  if (f[0] === 'trail') { particle('spark', f[1], f[2], f[3], gauss() * .05, -f[4] * .5, gauss() * .05); continue; }
  if (f[0] === 'swept') { breakParticles(f[4], f[1], f[2], f[3]); sound(`item.brush.brushing.${f[4].includes('gravel') ? 'gravel' : 'sand'}.complete`, 1, 1, [f[1] + .5, f[2] + .5, f[3] + .5]); continue; } // 3008
  if (f[0] === 'broke') { breakParticles(f[4], f[1], f[2], f[3]); blockSound('break', f[4], [f[1], f[2], f[3]]); continue; } // 2001
  const [t, x, y, z, a, b, c] = f as ['boom', ...number[]] | ['poof' | 'wake' | 'bubble' | 'splash' | 'fuse' | 'fizz' | 'burnout' | 'shoot', ...number[]];
  if (t === 'poof') { particle('poof', x, y, z, gauss() * .02, gauss() * .02, gauss() * .02); continue; } // LivingEntity.makePoofParticles
  if (t === 'boom') { boom(x, y, z, a, b); sound('entity.generic.explode', 4, (1 + tri() * .2) * .7, S(x, y, z)); }
  else if (t === 'wake' || t === 'bubble') particle(t, x, y, z, a, b, c); // удочка: след рыбы, пузырьки
  else if (t === 'splash') { if (a === undefined) particle('splash', x, y, z, (r() - .5) * .2, 0, (r() - .5) * .2); else { splash(x, y, z, [a, b, c], .25); sound('entity.generic.splash', Math.min(1, Math.hypot(a * Math.sqrt(.2), b, c * Math.sqrt(.2)) * .2), 1 + tri() * .4, S(x, y, z)); } }
  else if (t === 'fuse') { preload('explosion', 'poof'); particle('smoke', x, y + .5, z); } // PrimedTnt.tick: фитиль дымит
  else if (t === 'fizz') { sound('block.lava.extinguish', .5, 2.6 + tri() * .8, [x, y, z]); for (let i = 0; i < 8; i++) particle('large_smoke', x + r(), y + 1.2, z + r()); } // 1501
  else if (t === 'burnout') { sound('block.redstone_torch.burnout', .5, 2.6 + tri() * .8, [x, y, z]); for (let i = 0; i < 5; i++) particle('smoke', x + r() * .6 + .2, y + r() * .6 + .2, z + r() * .6 + .2); } // 1502
  else for (let i = 0; i < 10; i++) { const p = r() * .2 + .01; // 2000 (shootParticles): дымок из раздатчика
    particle('smoke', x + .5 + a * .61 + (r() - .5) * c * .5, y + .5 + b * .61 + (r() - .5) * b * .5, z + .5 + c * .61 + (r() - .5) * a * .5, a * p + gauss() * .01, b * p + gauss() * .01, c * p + gauss() * .01); }
} };
// ─── ИГРОК «ПРОГУЛКИ» ────────────────────────────────────────────────────
/** Entity.doWaterSplashEffect: вошёл в воду — пузыри и брызги (x, y, z — ноги, v — скорость, w — ширина) */
export function splash(x: number, y: number, z: number, v: number[], w = .6) {
  const top = Math.floor(y) + 1, at = () => (r() * 2 - 1) * w;
  for (let i = 0; i < 1 + w * 20; i++) { particle('bubble', x + at(), top, z + at(), v[0], v[1] - r() * .2, v[2]); particle('splash', x + at(), top, z + at(), v[0], v[1], v[2]); }
}
/** Entity.spawnSprintParticle: бежит — крошки блока под ногами */
export function sprintDust(x: number, y: number, z: number, v: number[], w = .6) {
  const s = at(Math.floor(x), Math.floor(y - .2), Math.floor(z)); if (s && !/^minecraft:(water|lava|barrier|light)\b/.test(s)) crumb(s, x + (r() - .5) * w, y + .1, z + (r() - .5) * w, v[0] * -4, 1.5, v[2] * -4);
}
// ─── КРОШКИ БЛОКА (TerrainParticle) ──────────────────────────────────────
// сломал — блок рассыпается сеткой 4×4×4 по форме (ClientLevel.addDestroyBlockEffect), бьёшь — крошка с грани (addBreakingParticles:
// сила 0.2, размер ×0.6). Текстура — #particle модели, кусочек ¼ в случайном месте, цвет × 0.6 (листва — своей окраски), тяжесть 1
async function crumb(state: string, x: number, y: number, z: number, xa: number, ya: number, za: number, power = 1, scale = 1) {
  const t = mc.READY.get(state) || await mc.template(state).catch(() => null); if (!t?.particle || list.length >= MAX) return;
  const tx = await tex(t.particle), kind = t.ptint !== 0xffffff ? mc.tintKind(state.slice(10).split('[')[0]) : null, tint = new THREE.Color(kind ? blendColor(kind, (a, b, c) => world.biomeAt(a, b, c), Math.round(x), Math.round(y), Math.round(z)) : t.ptint ?? 0xffffff).multiplyScalar(.6); // цвет листвы — от биома, где стоит блок (colorAsTerrainParticle): в пустошах жёлтая
  let [xd, yd, zd] = baseVel(xa, ya, za); xd *= power; yd = (yd - .1) * power + .1; zd *= power; // setPower
  add({ k: 'terrain', tex: tx, cut: [r() * .75, .75 - r() * .75], op: tx.userData.alpha === 2 ? 1 : undefined, c: tint.toArray(), frames: null, x, y, z, xd, yd, zd, life: Math.floor(4 / (r() * .9 + .1)), q: .1 * (r() * .5 + .5) * 2 / 2 * scale, grav: 1, fric: .98, phys: true, speedUp: false });
}
/** цветная искра взрыва ракеты */
export function spark(x: number, y: number, z: number, xa: number, ya: number, za: number, color: number, fade?: number, trail = false, twinkle = false) { const n = list.length; particle('spark', x, y, z, xa, ya, za, rgb(color)); if (list.length > n) list[n].sp = { trail, twinkle, fade: fade === undefined ? undefined : rgb(fade) }; }
/** пыль от кисти (BrushItem.spawnDustParticles): 7…11 крошек вбок от взмаха */
export const dustParticles = (s: string, [x, y, z]: number[], [dx, dz]: number[]) => { for (let i = 7 + Math.floor(r() * 5); i > 0; i--) crumb(s, x, y, z, dx * 3 * r(), 0, dz * 3 * r()); };
/** ест (LivingEntity.spawnItemParticles): n крошек предмета у рта; x, y, z — глаза (координаты игры), поворот в градусах */
/** картинка предмета — из его модели: у зачарованного яблока своей нет, она от обычного */
const foodTex = async (n: string) => { const k = 'food/' + n; let t = texCache.get(k); if (!t) { const { flat } = await mc.iconSource(n) as any; t = flat ? mc.flatTexture(flat) as THREE.Texture : await tex('item/' + n); texCache.set(k, t); } return t; };
export async function eatParticles(item: string, x: number, y: number, z: number, yaw: number, pitch: number, n: number) {
  const base = await foodTex(item).catch(() => null); if (!base) return; const P = -pitch * Math.PI / 180, Y = -yaw * Math.PI / 180;
  const turn = (v: number[]) => { const c = Math.cos(P), s = Math.sin(P), a = [v[0], v[1] * c + v[2] * s, v[2] * c - v[1] * s], c2 = Math.cos(Y), s2 = Math.sin(Y); return [a[0] * c2 + a[2] * s2, a[1], a[2] * c2 - a[0] * s2]; };
  for (let i = 0; i < n && list.length < MAX; i++) {
    const d = turn([(r() - .5) * .1, r() * .1 + .1, 0]), p = turn([(r() - .5) * .3, -r() * .6 - .3, .6]), b = baseVel(0, 0, 0);
    add({ k: 'terrain', tex: base, cut: [r() * .75, r() * .75], op: base.userData.alpha === 2 ? 1 : undefined, c: [1, 1, 1], frames: null, x: x + p[0], y: y + p[1], z: z + p[2], xd: b[0] * .1 + d[0], yd: b[1] * .1 + d[1] + .05, zd: b[2] * .1 + d[2], life: Math.floor(4 / (r() * .9 + .1)), q: .1 * (r() * .5 + .5), grav: 1, fric: .98, phys: true, speedUp: false }); // BreakingItemParticle
  }
}
/** осколки ока (BreakingItemParticle со своей скоростью) */
async function eyeBits(x: number, y: number, z: number) {
  const t = await foodTex('ender_eye').catch(() => null); if (!t) return;
  for (let i = 0; i < 8 && list.length < MAX; i++) { const b = baseVel(0, 0, 0); add({ k: 'terrain', tex: t, cut: [r() * .75, r() * .75], c: [1, 1, 1], frames: null, x, y, z, xd: b[0] * .1 + gauss() * .15, yd: b[1] * .1 + r() * .2, zd: b[2] * .1 + gauss() * .15, life: Math.floor(4 / (r() * .9 + .1)), q: .1 * (r() * .5 + .5), grav: 1, fric: .98, phys: true, speedUp: false }); }
}
const shapeOf = (state: string) => info(state)?.outline?.length ? info(state)!.outline : [[-.5, -.5, -.5, .5, .5, .5]];
/** блок сломан: x, y, z — клетка (координаты редактора) */
export function breakParticles(state: string, x: number, y: number, z: number) {
  if (/^minecraft:((soul_)?fire|barrier|structure_void)\b/.test(state)) return; // огонь гаснет без крошек (BaseFireBlock), у остальных — noTerrainParticles
  for (const b of shapeOf(state)) {
    const w = [0, 1, 2].map(a => Math.min(1, b[a + 3] - b[a])), n = w.map(v => Math.max(2, Math.ceil(v / .25)));
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
      const rx = (i + .5) / n[0], ry = (j + .5) / n[1], rz = (k + .5) / n[2];
      crumb(state, x + .5 + b[0] + rx * w[0], y + .5 + b[1] + ry * w[1], z + .5 + b[2] + rz * w[2], rx - .5, ry - .5, rz - .5);
    }
  }
}
/** навощил (LevelEvent 3003): по 3–5 искр на каждой грани */
export function waxParticles(x: number, y: number, z: number) {
  for (let a = 0; a < 3; a++) for (const d of [-1, 1]) for (let i = 3 + Math.floor(r() * 3); i > 0; i--) { const p = [r(), r(), r()], v = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; p[a] = .5 + d * .55; v[a] = 0; particle('wax', x + p[0], y + p[1], z + p[2], v[0], v[1], v[2]); }
}
/** бьёшь по блоку: одна крошка у грани n (нормаль) */
export function hitParticles(state: string, x: number, y: number, z: number, n: number[]) {
  const b = shapeOf(state).reduce((a, q) => [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.min(a[2], q[2]), Math.max(a[3], q[3]), Math.max(a[4], q[4]), Math.max(a[5], q[5])], [1, 1, 1, -1, -1, -1]);
  const p = [0, 1, 2].map(a => r() * (b[a + 3] - b[a] - .2) + .1 + b[a] + .5);
  for (let a = 0; a < 3; a++) if (n[a] < 0) p[a] = b[a] + .5 - .1; else if (n[a] > 0) p[a] = b[a + 3] + .5 + .1;
  crumb(state, x + p[0], y + p[1], z + p[2], 0, 0, 0, .2, .6);
}
// ─── БЛОКИ ВЫПУСКАЮТ ЧАСТИЦЫ (Block.animateTick) ─────────────────────────
const FACE: Record<string, number[]> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
const CANDLES: Record<string, number[][]> = { 1: [[8, 8, 8]], 2: [[6, 7, 8], [10, 8, 7]], 3: [[8, 5, 10], [6, 7, 8], [9, 8, 7]], 4: [[7, 5, 9], [10, 7, 9], [6, 7, 6], [9, 8, 6]] };
const FLAME: Record<string, Exclude<Kind, 'terrain'>> = { torch: 'flame', wall_torch: 'flame', soul_torch: 'soul_fire_flame', soul_wall_torch: 'soul_fire_flame', copper_torch: 'copper_fire_flame', copper_wall_torch: 'copper_fire_flame' };
const prop = (s: string, k: string) => new RegExp('[\\[,]' + k + '=([^,\\]]+)').exec(s)?.[1];
const at = (x: number, y: number, z: number) => world.at(x, y, z) || '';
const solidTop = (s: string) => !!s && !!collisionOf(s)?.some(b => b[4] >= .5 && b[0] <= -.5 && b[3] >= .5 && b[2] <= -.5 && b[5] >= .5); // ponytail: «держит сверху» — целая верхняя грань
const topOf = (s: string) => { let t = -Infinity; for (const b of (s && collisionOf(s)) || []) t = Math.max(t, b[4] + .5); return t; };
/** FluidState.animateTick и ClientLevel.trySpawnDripParticles: взвесь в воде, лава плюётся, под потолком — капли */
function fluidFx(x: number, y: number, z: number, s: string) {
  const f = fluidOf(s); if (!f) return;
  if (f.t === 'lava') { if (!at(x, y + 1, z)) { if (r() < .01) { particle('lava', x + r(), y + 1, z + r()); sound('block.lava.pop', .2 + r() * .2, .9 + r() * .15, [x, y, z]); } if (r() < 1 / 200) sound('block.lava.ambient', .2 + r() * .2, .9 + r() * .15, [x, y, z]); } } // LavaFluid.animateTick
  else if (!f.src && !f.fall && r() < 1 / 64) sound('block.water.ambient', r() * .25 + .75, r() + .5, [x, y, z]); // WaterFluid.animateTick: журчит только текущая
  else if (eyeInWater && (f.src || f.fall) && r() < .1) particle('underwater', x + r(), y + r(), z + r()); // ponytail: взвесь — только когда камера в воде (снаружи её почти не видно)
  if (r() >= .1) return;
  const lo = at(x, y - 1, z); if (fluidOf(lo)) return; const k = f.t === 'water' ? 'drip_water' : 'drip_lava', h = topOf(lo);
  if (h < 1) { const i = f.box ? info(s) : null; if (i && sturdy(i, 'down')) particle(k, x + r(), y - .05, z + r()); return; }
  if (/^minecraft:([a-z_]+_)?(stained_glass|glass|barrier)\b/.test(lo)) return; // #impermeable
  const b = collisionOf(lo)!, m = [0, 1, 2].map(a => Math.min(...b.map(q => q[a])) + .5), M = [0, 2].map(a => Math.max(...b.map(q => q[a + 3])) + .5), px = x + m[0] + r() * (M[0] - m[0]), pz = z + m[2] + r() * (M[1] - m[2]);
  if (m[1] > 0) particle(k, px, y - 1 + m[1] - .05, pz); else { const l2 = at(x, y - 2, z); if (y >= world.min + 2 && topOf(l2) < 1 && !fluidOf(l2)) particle(k, px, y - 1.05, pz); }
}
/** GeyserPlumeParticle: откуда и докуда летит, разлёт, размер от и до, разгон, долетела ли */
function gushed(y: number, deep: number, q: number) { const h = 5 * Math.max(1, deep), k = q * .75; return [y, y + h - 1, (r() - .5) * .2, (r() - .5) * .2, k * (2 + h / 8), k * (3 + h / 8), (deep === 1 ? 1.5 : 1) * h * 1.45, 0]; }
const vents = new Map<string, number>(); // активная сера под водой рядом (как костры): сколько тиков бьёт
/** газ, струя и её гул (PotentSulfurBlockEntity) */
function geysers(cx: number, cz: number) {
  for (const [k, n] of vents) { const s = world.get(k) || '', [x, y, z] = k.split(',').map(Number), st = prop(s, 'potent_sulfur_state'); if (!st || st === 'dry' || Math.abs(x - cx) > 64 || Math.abs(z - cz) > 64) { vents.delete(k); continue; }
    const top = vent(at, x, y, z), on = st === 'erupting' || st === 'continuous'; vents.set(k, on ? n + 1 : 0); if (top === null) continue; const X = x + .5, Z = z + .5, deep = top - y - 1;
    if (on) { preload('plume', 'steam', 'puff'); if (n % 40 === 0) sound(`block.potent_sulfur.geyser_${st === 'erupting' ? '' : 'continuous_'}eruption_active`, 1, 1, [x, top, z]); const near = (m: number) => (r() - .5) * m;
      for (let i = n % 2 ? 0 : 2; i > 0; i--) particle('steam', X + near(.5), top + near(.5) + .2, Z + near(.5), deep); for (let i = deep + 2; i > 0; i--) particle('plume', X + near(.2), top + r(), Z + near(.2), deep); if (n % 10 === 0) for (let i = 0; i < 20; i++) particle('puff', X + near(.5), top + near(.5) + .2, Z + near(.5), deep); }
    else if (r() < .5) { const a = r() - .5, b = r() - .5, l = Math.hypot(a, b) || 1, d = r() * 3, p = [X + a / l * d, top + .25, Z + b / l * d]; // раз в два тика — облачко
      if (reeks(at, x, top, z, p, (q, t) => { for (let i = 1; i < 12; i++) { const s = at(...q.map((v, j) => Math.floor(v + (t[j] - v) * i / 12)) as [number, number, number]); if (s && collisionOf(s)?.length) return false; } return true; })) particle('gas', p[0], p[1], p[2]); } }
}
const fires = new Set<string>(); // горящие костры рядом: дым — каждый тик у каждого (CampfireBlockEntity.particleTick). ponytail: находим случайными клетками animateTick, секунда-две после постановки
function campfires(cx: number, cz: number) {
  for (const k of fires) { const s = world.get(k) || '', [x, y, z] = k.split(',').map(Number);
    if (!/campfire\[/.test(s) || prop(s, 'lit') !== 'true' || Math.abs(x - cx) > 64 || Math.abs(z - cz) > 64) { fires.delete(k); continue; }
    for (const i of foodOn(k)) if (r() < .2) { const [a, b] = corner(prop(s, 'facing') ?? '', i.Slot); for (let q = 0; q < 4; q++) particle('smoke', x + .5 + a, y + .5, z + .5 + b, 0, 5e-4, 0); } // еда дымится
    const sg = () => r() < .5 ? 1 : -1; if (r() < .11) for (let i = 2 + Math.floor(r() * 2); i > 0; i--) particle(prop(s, 'signal_fire') === 'true' ? 'signal' : 'campfire', x + .5 + r() / 3 * sg(), y + r() + r(), z + .5 + r() / 3 * sg(), 0, .07, 0); }
}
/** RedstoneWireBlock.COLORS: цвет провода по силе */
const wireColor = (p: number) => { const f = p / 15; return [f * .6 + (f > 0 ? .4 : .3), Math.max(0, f * f * .7 - .5), Math.max(0, f * f * .6 - .7)]; };
const same = (x: number, y: number, z: number, n: string) => at(x, y, z).startsWith('minecraft:' + n);
/** умеет ли блок что-то выпускать или звучать — по одному разу на состояние: смотрим 1334 клетки за тик, почти всегда это земля и камень (запись с телефона 2026-12-26) */
const lively = new Map<string, boolean>(), LIVELY = /redstone_ore|eyeblossom|wither_rose|potent_sulfur|enchanting_table|sculk_sensor|bubble_column|respawn_anchor|creaking_heart|dried_ghast|pointed_dripstone|ender_chest|_portal|beehive|bee_nest|redstone_wire|repeater|lever|fire|torch|candle|furnace|smoker/;
function animate(x: number, y: number, z: number) {
  const s = at(x, y, z); if (!s) return; let on = lively.get(s); if (on === undefined) lively.set(s, on = LIVELY.test(s) || !!fluidOf(s)); if (!on) return; const n = s.replace(/^minecraft:/, '').split('[')[0];
  fluidFx(x, y, z, s);
  const at3 = [x, y, z];
  if (n === 'bubble_column') { if (r() < 1 / 200) sound(prop(s, 'drag') === 'true' ? 'block.bubble_column.whirlpool_ambient' : 'block.bubble_column.upwards_ambient', .2 + r() * .2, .9 + r() * .15, at3); // BubbleColumnBlock: вверх — пузыри (песок душ), вниз — воронка (магма)
    if (prop(s, 'drag') === 'true') particle('current_down', x + .5, y + .8, z); else { particle('bubble_up', x + .5, y, z + .5, 0, .04, 0); particle('bubble_up', x + r(), y + r(), z + r(), 0, .04, 0); } return;
  }
  if (n === 'respawn_anchor') { if (prop(s, 'charges') !== '0' && r() < .01) sound('block.respawn_anchor.ambient', 1, 1, at3); return; }
  if (n === 'creaking_heart') { if (prop(s, 'creaking_heart_state') === 'awake' && r() < 1 / 16 && [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]].every(d => /^minecraft:(stripped_)?pale_oak_(log|wood)\b/.test(at(x + d[0], y + d[1], z + d[2])))) sound('block.creaking_heart.idle', 1, 1, at3); return; }
  if (n === 'dried_ghast') { const wet = prop(s, 'waterlogged') === 'true'; if (r() < 1 / 40 && (wet || /^minecraft:soul_(sand|soil)\b/.test(at(x, y - 1, z) ?? ''))) sound('block.dried_ghast.ambient' + (wet ? '_water' : ''), 1, 1, at3); if (r() < 1 / 6) { if (wet) particle('glint', x + .5 + (r() * 2 - 1) / 3, y + .9, z + .5 + (r() * 2 - 1) / 3, 0, r(), 0); else particle('poof', x + .5, y + .5, z + .5, 0, .02, 0); } return; }
  if (n === 'pointed_dripstone') { const v = r(); if (v > .12 || !hangs(s)) return; const a = above(at, [x, y, z]); if (a && (v < .02 || a.fluid)) particle(a.fluid === 'lava' ? 'drip_lava' : 'drip_water', x + .5, y + .25, z + .5); return; } // PointedDripstoneBlock.animateTick: чаще — под водой и лавой
  if (n.endsWith('sculk_sensor')) { if (prop(s, 'sculk_sensor_phase') !== 'active') return; const d = [[0, 0], [0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]][Math.floor(r() * 6)]; if (!d[0] && !d[1]) return; // SculkSensorBlock: пыль сбоку, из бирюзовой в красную
    const i = list.length; particle('dust', x + .5 + (d[0] ? d[0] * .6 : .5 - r()), y + .25, z + .5 + (d[1] ? d[1] * .6 : .5 - r()), 0, r() * .04, 0, [.226, .839, .878]); if (list.length > i) list[i].turn = [list[i].c, [list[i].c[0] / .226, 0, 0]]; return; }
  if (n === 'enchanting_table') { for (const [a, b, c] of RING) if (r() < 1 / 16 && powers(at, x, y, z, a, b, c)) particle('rune', x + .5, y + 2, z + .5, a + r() - .5, b - r() - 1, c + r() - .5); return; } // EnchantingTableBlock
  if (n === 'potent_sulfur') { if (prop(s, 'potent_sulfur_state') === 'dry') return; const k = `${x},${y},${z}`; if (!vents.has(k)) vents.set(k, 0); if (wetAt(x, y + 1, z)) { for (let i = 0; i < 2; i++) particle('fizz', x + r(), y + 1 + r(), z + r()); if (r() < .1) sound('block.potent_sulfur.noxious_gas', 1, 1, at3); } return; }
  if (n === 'ender_chest') { for (let i = 0; i < 3; i++) { const a = r() < .5 ? -1 : 1, b = r() < .5 ? -1 : 1; particle('portal', x + .5 + .25 * a, y + r(), z + .5 + .25 * b, r() * a, (r() - .5) * .125, r() * b); } return; } // EnderChestBlock
  if (n === 'nether_portal') { if (r() < .01) sound('block.portal.ambient', .5, r() * .4 + .8, at3); // NetherPortalBlock: 4 искры втягиваются в портал с обеих сторон
    const ax = !same(x - 1, y, z, n) && !same(x + 1, y, z, n);
    for (let i = 0; i < 4; i++) { const fl = r() < .5 ? -1 : 1, p = [x + r(), y + r(), z + r()], v = [0, 0, 0].map(() => (r() - .5) * .5), a = ax ? 0 : 2; p[a] = (ax ? x : z) + .5 + .25 * fl; v[a] = r() * 2 * fl; particle('portal', p[0], p[1], p[2], v[0], v[1], v[2]); } return;
  }
  if (/^(beehive|bee_nest)$/.test(n)) { if (prop(s, 'honey_level') === '5' && r() >= .3 && topOf(at(x, y - 1, z)) < 1 && !fluidOf(at(x, y - 1, z))) particle('drip_honey', x + r(), y - .05, z + r()); return; } // BeehiveBlock.animateTick: полный — капает мёд
  if (n === 'firefly_bush') { // FireflyBushBlock: в темноте — светлячки вокруг, ночью под открытым небом стрекочет
    const [sky, blk] = lightNear(x, y, z), t = dayTime(); if (r() < 1 / 30 && creaks(hour(t)) && sky >= 15) sound('block.firefly_bush.idle', 1, 1, at3);
    if (Math.max(sky - darken(t, skyNow()), blk) <= 13 && r() <= .7) particle('firefly', x + r() * 10 - 5, y + r() * 5, z + r() * 10 - 5); return; }
  if (n === 'open_eyeblossom') { if (r() < 1 / 700 && at(x, y - 1, z).startsWith('minecraft:pale_moss_block')) sound('block.eyeblossom.idle', 1, 1, at3); return; }
  if (n === 'wither_rose') { for (let i = 0; i < 3; i++) if (r() < .5) particle('smoke', x + .5 + r() / 5, y + .5 - r(), z + .5 + r() / 5); return; }
  if (n.endsWith('redstone_ore')) { if (prop(s, 'lit') === 'true') for (let a = 0; a < 3; a++) for (const d of [-1, 1]) { const q = [x, y, z]; q[a] += d; if ((info(at(q[0], q[1], q[2]))?.flags ?? 0) & FLAG.occlude) continue; const p = [r(), r(), r()]; p[a] = .5 + .5625 * d; particle('dust', x + p[0], y + p[1], z + p[2]); } return; }
  if (n === 'end_gateway') { let c = 0; for (const [a, b, d] of [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]]) if (!((info(at(x + a, y + b, z + d))?.flags ?? 0) & FLAG.occlude)) c++; // EndGatewayBlock: по частице на открытую грань
    for (; c > 0; c--) { const p = [x + r(), y + r(), z + r()], v = [(r() - .5) * .5, (r() - .5) * .5, (r() - .5) * .5], s = r() < .5 ? -1 : 1, a = r() < .5 ? 2 : 0; p[a] = [x, y, z][a] + .5 + .25 * s; v[a] = r() * 2 * s; particle('portal', p[0], p[1], p[2], v[0], v[1], v[2]); } return; }
  if (n === 'end_portal') { particle('smoke', x + r(), y + .8, z + r()); return; }
  if (n === 'redstone_wire') { const pw = +(prop(s, 'power') || 0); if (!pw) return; const c = wireColor(pw); // RedstoneWireBlock: искры вдоль полосок, вверх по стене — тоже
    const line = (sd: number[], al: number[], a: number, b: number) => { if (r() >= .2 * (b - a)) return; const t = a + (b - a) * r(); particle('dust', x + .5 + .4375 * sd[0] + t * al[0], y + .5 + .4375 * sd[1] + t * al[1], z + .5 + .4375 * sd[2] + t * al[2], 0, 0, 0, c); };
    for (const d in FACE) { const h = [FACE[d][0], 0, FACE[d][1]], v = prop(s, d); if (v === 'up') line(h, [0, 1, 0], -.5, .5); line([0, -1, 0], h, 0, v === 'none' ? .3 : .5); } return;
  }
  if (n === 'repeater' && prop(s, 'powered') === 'true') { const f = FACE[prop(s, 'facing') || 'north'], o = (r() < .5 ? +(prop(s, 'delay') || 1) * 2 - 1 : -5) / 16; // RepeaterBlock: у одного из факелов
    particle('dust', x + .5 + (r() - .5) * .2 + o * f[0], y + .4 + (r() - .5) * .2, z + .5 + (r() - .5) * .2 + o * f[1]); return; }
  if (n === 'lever' && prop(s, 'powered') === 'true' && r() < .25) { // LeverBlock.makeParticle
    const f = FACE[prop(s, 'facing') || 'north'], fc = prop(s, 'face'), u = fc === 'floor' ? [0, -1, 0] : fc === 'ceiling' ? [0, 1, 0] : [-f[0], 0, -f[1]];
    particle('dust', x + .5 - .1 * f[0] + .2 * u[0], y + .5 + .2 * u[1], z + .5 - .1 * f[1] + .2 * u[2], 0, 0, 0, [1, 0, 0, .5]); return; }
  if (/campfire$/.test(n) && prop(s, 'lit') === 'true') fires.add(`${x},${y},${z}`);
  if (FLAME[n]) { // TorchBlock, WallTorchBlock: дым и огонёк каждый тик (настенный — на 0.27 от стены, на 0.22 выше)
    const f = FACE[prop(s, 'facing') || ''], ox = f ? -f[0] * .27 : 0, oz = f ? -f[1] * .27 : 0, oy = f ? .22 : 0;
    particle('smoke', x + .5 + ox, y + .7 + oy, z + .5 + oz); particle(FLAME[n], x + .5 + ox, y + .7 + oy, z + .5 + oz); return;
  }
  if ((n === 'redstone_torch' || n === 'redstone_wall_torch') && prop(s, 'lit') === 'true') { // RedstoneTorchBlock: красная пыль
    const f = FACE[prop(s, 'facing') || ''], ox = f ? -f[0] * .27 : 0, oz = f ? -f[1] * .27 : 0, oy = f ? .22 : 0;
    particle('dust', x + .5 + (r() - .5) * .2 + ox, y + .7 + (r() - .5) * .2 + oy, z + .5 + (r() - .5) * .2 + oz); return;
  }
  if (/(^|_)candle(_cake)?$/.test(n) && prop(s, 'lit') === 'true') { // AbstractCandleBlock: у каждой свечи огонёк, иногда дым
    for (const o of n.endsWith('_cake') ? [[8, 16, 8]] : CANDLES[prop(s, 'candles') || '1'] || []) { const px = x + o[0] / 16, py = y + o[1] / 16, pz = z + o[2] / 16;
      const ch = r(); if (ch < .3) particle('smoke', px, py, pz); if (ch < .17) sound('block.candle.ambient', 1 + r(), r() * .7 + .3, S(px, py, pz)); particle('small_flame', px, py, pz); } return;
  }
  if (n === 'fire' || n === 'soul_fire') { if (r() < 1 / 24) sound('block.fire.ambient', 1 + r(), r() * .7 + .3, at3); // BaseFireBlock: на опоре — 3 больших дыма; висит на стене — по 2 у горящих соседей
    if (solidTop(at(x, y - 1, z))) { for (let i = 0; i < 3; i++) particle('large_smoke', x + r(), y + r() * .5 + .5, z + r()); return; }
    const sides: [number[], () => number[]][] = [[[-1, 0, 0], () => [x + r() * .1, y + r(), z + r()]], [[1, 0, 0], () => [x + 1 - r() * .1, y + r(), z + r()]], [[0, 0, -1], () => [x + r(), y + r(), z + r() * .1]],
      [[0, 0, 1], () => [x + r(), y + r(), z + 1 - r() * .1]], [[0, 1, 0], () => [x + r(), y + 1 - r() * .1, z + r()]]];
    for (const [d, p] of sides) if (at(x + d[0], y + d[1], z + d[2])) for (let i = 0; i < 2; i++) { const q = p(); particle('large_smoke', q[0], q[1], q[2]); } // ponytail: «горит» — любой сосед
    return;
  }
  if (/campfire$/.test(n) && prop(s, 'lit') === 'true' && r() < .1) sound('block.campfire.crackle', .5 + r(), r() * .7 + .6, at3);
  if (n === 'campfire' && prop(s, 'lit') === 'true' && r() < .2) { particle('lava', x + .5, y + .5, z + .5, r() / 2, 5e-5, r() / 2); return; } // CampfireBlock: искры (душ — без)
  if (/^(furnace|smoker|blast_furnace)$/.test(n) && prop(s, 'lit') === 'true') { // FurnaceBlock: из дверцы дым и огонёк
    if (r() < .1) sound(n === 'furnace' ? 'block.furnace.fire_crackle' : n === 'smoker' ? 'block.smoker.smoke' : 'block.blastfurnace.fire_crackle', 1, 1, at3);
    const f = FACE[prop(s, 'facing') || 'north'], ss = r() * .6 - .3, dx = f[0] ? f[0] * .52 : ss, dz = f[1] ? f[1] * .52 : ss, dy = r() * 6 / 16;
    particle('smoke', x + .5 + dx, y + dy, z + .5 + dz); if (n === 'furnace') particle('flame', x + .5 + dx, y + dy, z + .5 + dz); // ponytail: у коптильни и плавильни в игре свои
  }
}
// ─── ДВИЖЕНИЕ (Particle.tick, move) ──────────────────────────────────────
const NEAR: number[] = [], STEP = [0, 0, 0]; // коробки рядом — по шесть чисел; общий список, чтобы не мусорить на каждую частицу
/** Entity.collideBoundingBox: сначала вниз-вверх, потом по большей из сторон; x, y, z — середина низа частицы (координаты игры), w — ширина и высота. Ответ — в STEP */
function collide(x: number, y: number, z: number, xa: number, ya: number, za: number, w: number) {
  const h = w / 2, lo = [x - h, y, z - h], hi = [x + h, y + w, z + h]; STEP[0] = xa; STEP[1] = ya; STEP[2] = za; NEAR.length = 0;
  const x1 = Math.floor(hi[0] + Math.max(0, xa)), y1 = Math.floor(hi[1] + Math.max(0, ya)), z1 = Math.floor(hi[2] + Math.max(0, za)), y0 = Math.floor(lo[1] + Math.min(0, ya) - 1e-7) - 1; // на клетку ниже: забор выше блока
  for (let cx = Math.floor(lo[0] + Math.min(0, xa)); cx <= x1; cx++) for (let cz = Math.floor(lo[2] + Math.min(0, za)); cz <= z1; cz++) for (let cy = Math.max(world.min, y0); cy <= y1; cy++) {
    const s = at(cx, cy, cz); if (s) for (const b of collisionOf(s) || []) NEAR.push(cx + .5 + b[0], cy + .5 + b[1], cz + .5 + b[2], cx + .5 + b[3], cy + .5 + b[4], cz + .5 + b[5]); }
  for (const a of Math.abs(xa) < Math.abs(za) ? [1, 2, 0] : [1, 0, 2]) { const b = (a + 1) % 3, c = (a + 2) % 3; let d = STEP[a]; if (!d) continue;
    for (let i = 0; i < NEAR.length; i += 6) { if (hi[b] - 1e-7 <= NEAR[i + b] || lo[b] + 1e-7 >= NEAR[i + 3 + b] || hi[c] - 1e-7 <= NEAR[i + c] || lo[c] + 1e-7 >= NEAR[i + 3 + c]) continue;
      if (d > 0) { const q = NEAR[i + a] - hi[a]; if (q >= -1e-7) d = Math.min(d, q); } else { const q = NEAR[i + 3 + a] - lo[a]; if (q <= 1e-7) d = Math.max(d, q); } }
    if (a === 1 && d < 0) d = Math.max(d, Math.min(0, world.min - lo[1])); // дно мира: у одиночного — −64
    if (Math.abs(d) < 1e-7) d = 0; STEP[a] = d; lo[a] += d; hi[a] += d; }
}
/** высота воды в точке: 0 — воды нет; глубина под поверхностью не нужна точнее */
const wetAt = (x: number, y: number, z: number, t = 'water') => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = fluidOf(at(X, Y, Z)); if (f?.t !== t) return 0; return fluidOf(at(X, Y + 1, Z))?.t === t ? 1 : f.a / 9; };
let eyeInWater = false;
function tick() {
  const kill = (i: number) => { const p = list[i], z = list.pop()!; if (z !== p) list[i] = z; };
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i], drip = p.k.startsWith('drip_'); p.xo = p.x; p.yo = p.y; p.zo = p.z;
    if (p.age++ >= p.life) { kill(i); if (drip) particle(p.k === 'drip_water' ? 'fall_water' : p.k === 'drip_honey' ? 'fall_honey' : 'fall_lava', p.x, p.y, p.z, p.xd, p.yd, p.zd); continue; }
    if (p.k === 'link' || p.k === 'hang') { const t = p.age / p.life, w = 1 - t, h = p.k === 'hang'; p.x = p.o![0] + p.xd * w; p.y = p.o![1] + p.yd * w - (h ? 0 : t ** 4 * 1.2); p.z = p.o![2] + p.zd * w; if (h) p.c = [.27, .69, 1].map((v, i) => { const a = [69, 175, 254][i] / 255; return (a + (1 - a) * t) ** 2.2; }); else p.op = .6 * Math.min(1, Math.max(0, (t - .25) / .75)); continue; }
    if (p.k === 'ripple') { const to = p.o!, m = to.length > 1 ? { x: to[0], y: to[1], z: to[2], h: 0 } : mobSpot(to[0]), left = p.life - p.age; if (!m) { kill(i); continue; } p.tex = p.frames![p.age % p.frames!.length]; const a = left > 0 ? 1 / left : 1; p.x += (m.x - p.x) * a; p.y += (m.y + m.h * .85 - p.y) * a; p.z += (m.z - p.z) * a; continue; }
    if (p.k === 'portal') { const t = p.age / p.life, w = 1 - (-t + t * t * 2); p.x = p.o![0] + p.xd * w; p.y = p.o![1] + p.yd * w + (1 - t); p.z = p.o![2] + p.zd * w; continue; }
    if ((p.k === 'rune' || p.k === 'nautilus')) { const t = p.age / p.life, w = 1 - t; p.x = p.o![0] + p.xd * w; p.y = p.o![1] + p.yd * w - t ** 4 * 1.2; p.z = p.o![2] + p.zd * w; continue; }
    if (p.k === 'current_down') { const a = (p.age - 1) * .08; p.xd = (p.xd + .6 * Math.cos(a)) * .07; p.zd = (p.zd + .6 * Math.sin(a)) * .07; }
    else if (p.k === 'campfire' || p.k === 'signal') { p.xd += r() / 5000 * (r() < .5 ? 1 : -1); p.zd += r() / 5000 * (r() < .5 ? 1 : -1); if (p.age >= p.life - 60 && p.op! > .01) { p.op! -= .015; if (p.op! <= 0) { kill(i); continue; } } }
    else if (p.k === 'drip_lava') p.c = [1, 16 / (p.age + 16), 4 / (p.age + 8)]; // CoolingDripHangParticle: остывает
    else if (p.k === 'firefly') { if (at(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))) { kill(i); continue; } p.op = fade(p.age / p.life, .3, .5); if (r() > .95 || p.age === 1) [p.xd, p.yd, p.zd] = [0, 0, 0].map(() => -.05 + .1 * r()); }
    else if (p.k === 'rod' && p.age > p.life / 2) p.c = p.c.map((v, i) => v + ([.95, .87, .79][i] - v) * .2);
    else if (p.k === 'gas') { if (p.age > p.life / 2) p.op = Math.max(0, (p.life - (p.age - p.life / 2)) / p.life); }
    else if (p.k === 'shriek') p.op = 1 - p.age / p.life;
    else if (p.turn) p.c = p.turn[0].map((v, i) => v + (p.turn![1][i] - v) * p.age / (p.life + 1));
    else if (p.k === 'flash') p.op = .6 - p.age * .125;
    else if (p.k === 'spark') { const h = p.life / 2; if (p.age > h) { p.op = 1 - (p.age - h) / p.life; if (p.sp?.fade) p.c = p.c.map((v, i) => v + (p.sp!.fade![i] - v) * .2); }
      if (p.sp?.trail && p.age < h && (p.age + p.life) % 2 === 0) { const n = list.length; particle('spark', p.x, p.y, p.z, 0, 0, 0, p.c); if (list.length > n) { const q = list[n]; q.age = Math.floor(q.life / 2); q.sp = { ...p.sp, trail: false }; } } }
    else if (p.k === 'crit' || p.k === 'damage') { p.c[1] *= .96; p.c[2] *= .9; }
    p.yd -= .04 * p.grav;
    if (!p.stopped) { // Particle.move: упёрлась вбок — вбок больше не летит; раньше влетала в стенку, а там темно
      if (p.phys) collide(p.x, p.y, p.z, p.xd, p.yd, p.zd, p.k === 'splash' || drip || p.k.startsWith('fall_') ? .01 : .2); else { STEP[0] = p.xd; STEP[1] = p.yd; STEP[2] = p.zd; }
      const [xa, ya, za] = STEP; p.onGround = ya !== p.yd && p.yd < 0; if (p.phys && Math.abs(p.yd) >= 1e-5 && Math.abs(ya) < 1e-5) p.stopped = true;
      if (xa !== p.xd) p.xd = 0; if (za !== p.zd) p.zd = 0; p.x += xa; p.y += ya; p.z += za;
    }
    if (p.speedUp && p.y === p.yo) { p.xd *= 1.1; p.zd *= 1.1; }
    p.xd *= p.fric; p.yd *= p.fric; p.zd *= p.fric; if (p.onGround) { p.xd *= .7; p.zd *= .7; }
    if (p.frames && p.frames.length > 1) { const m = p.frames[Math.floor(p.age * (p.frames.length - 1) / p.life)]; if (m) p.tex = m; } // setSpriteFromAge
    if (p.k === 'plume') { const o = p.o!, h = o[1] - o[0]; if (!o[7] && (p.yd < 0 || p.y > o[1] || p.y === p.yo)) { p.life = Math.min(p.life, p.age + 5); p.fric = 0; o[7] = 1; }
      const up = Math.min(1, Math.max(0, (p.y - o[0]) / h)); p.grav = o[6] * up ** 3 * .12; p.xd = up * o[2]; p.zd = up * o[3]; p.q = o[4] + up * (o[5] - o[4]); }
    if (p.k === 'fizz') { const o = p.o!; if (!wetAt(p.x, p.y, p.z) || p.y >= o[0] + 3 || p.y <= p.yo) { kill(i); continue; } for (const a of ['xd', 'zd'] as const) p[a] += r() * .003 * (r() < .5 ? 1 : -1) * .5; p.x += p.xd; p.z += p.zd; p.q = o[1] + (p.y - o[0]) / 3 * (.15 - o[1]); }
    if (drip) { p.xd *= .02; p.yd *= .02; p.zd *= .02; }
    if (p.k === 'splash' || drip || p.k.startsWith('fall_')) { // упала на пол или в свою жидкость
      const t = p.k.endsWith('lava') ? 'lava' : 'water', h = /honey|nectar/.test(p.k) ? 0 : wetAt(p.x, p.y, p.z, t), sunk = h > 0 && p.y < Math.floor(p.y) + h, land = p.onGround && (p.k !== 'splash' || r() < .5);
      if (land && !drip || sunk) { kill(i); if (land && p.k === 'fall_water') particle('splash', p.x, p.y, p.z); else if (land && p.k === 'fall_lava') particle('land_lava', p.x, p.y, p.z); else if (land && p.k === 'fall_honey') sound('block.beehive.drip', .3 + r() * .7, 1, S(p.x, p.y, p.z)); continue; }
    } else if ((p.k.startsWith('bubble') || p.k === 'current_down') && !wetAt(p.x, p.y, p.z)) { kill(i); continue; } // вне воды — лопнул
    if (p.k === 'lava' && r() > p.age / p.life) particle('smoke', p.x, p.y, p.z, p.xd, p.yd, p.zd); // лава дымит, к концу реже
  }
  for (let i = totems.length - 1; i >= 0; i--) { const [who, n] = totems[i], m = who(); if (m) for (let j = 0; j < 16; j++) { const [a, b, c] = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; if (a * a + b * b + c * c <= 1) particle('totem', m.x + m.w * a / 4, m.y + m.h * (.5 + b / 4), m.z + m.w * c / 4, a, b + .2, c); } if (!m || n <= 1) totems.splice(i, 1); else totems[i][1]--; }
  for (let i = crits.length - 1; i >= 0; i--) { const e = crits[i], m = mobSpot(e[0]);
    if (m) for (let j = 0; j < 16; j++) { const [a, b, c] = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; if (a * a + b * b + c * c <= 1) particle(e[2] ? 'magic' : 'crit', m.x + m.w * a / 4, m.y + m.h * (.5 + b / 4), m.z + m.w * c / 4, a, b + .2, c); }
    if (!m || --e[1] <= 0) crits.splice(i, 1); }
  for (let i = gusts.length - 1; i >= 0; i--) { const g = gusts[i], q = () => (r() - r()) * g[3]; if (g[6] % (g[5] + 1) === 0) for (let j = 0; j < 3; j++) particle('gust', g[0] + q(), g[1] + q(), g[2] + q()); if (g[6]++ === g[4]) gusts.splice(i, 1); }
  for (let i = shrieks.length - 1; i >= 0; i--) { const q = shrieks[i]; if (q[3] % 5 === 0) particle('shriek', q[0], q[1], q[2]); if (++q[3] > 45) shrieks.splice(i, 1); }
  for (let i = booms.length - 1; i >= 0; i--) { const b = booms[i], q = () => (r() - r()) * 4; for (let j = 0; j < 6; j++) particle('explosion', b[0] + q(), b[1] + q(), b[2] + q(), b[3] / 8); if (++b[3] === 8) booms.splice(i, 1); }
  { const c = cam.position; eyeInWater = wetAt(c.x + .5, c.y + .5, c.z + .5) > 0; }
  // ClientLevel.animateTick: 667 раз по клетке в ±16 и в ±32 от камеры (у игры — от игрока)
  const cx = Math.round(cam.position.x), cy = Math.round(cam.position.y), cz = Math.round(cam.position.z), ri = (n: number) => Math.floor(r() * n);
  let lid = -Infinity; for (const X of [cx - 32, cx + 32]) for (const Z of [cz - 32, cz + 32]) lid = Math.max(lid, (world.chunks.get(ck(X >> 6, Z >> 6))?.a.length ?? 0) - 65); // выше самого высокого слоя — воздух: в полёте над землёй это большая часть попыток
  for (let i = 0; i < 667; i++) for (const R of [16, 32]) { const y = cy + ri(R) - ri(R); if (y <= lid) animate(cx + ri(R) - ri(R), y, cz + ri(R) - ri(R)); }
  if (DIM !== 'overworld') for (let i = 0; i < 667; i++) for (const R of [16, 32]) if (r() < AIRY) { // воздух биома (EnvironmentAttributes.AMBIENT_PARTICLES). ponytail: в обычном мире таких биомов нет — не ищем
    const x = cx + ri(R) - ri(R), y = cy + ri(R) - ri(R), z = cz + ri(R) - ri(R), l = BIOMES.get(world.biomeAt(x, y, z).replace('minecraft:', ''))?.air; if (!l || (info(at(x, y, z))?.flags ?? 0) & FLAG.collisionFull) continue;
    for (const [k, p] of l) if (r() < p / AIRY && k in SPRITES) particle(k as 'ash', x - .5 + r(), y - .5 + r(), z - .5 + r()); }
  campfires(cx, cz); geysers(cx, cz); tickShows();
}
/** самый большой шанс частицы воздуха (базальтовые дельты) */ const AIRY = .12;
// размер на экране (getQuadSize): огонь к концу меньше, дым и пыль сначала растут, лава тает
const size = (p: P, a: number) => { const s = (p.age + a) / p.life;
  if (p.k === 'shriek') return p.q * Math.min(1, s * .75);
  if (p.k === 'flash') return 7.1 * Math.sin(Math.max(0, p.age + a - 1) * .25 * Math.PI);
  return p.k.endsWith('flame') ? p.q * (1 - s * s * .5) : p.k === 'lava' ? p.q * (1 - s * s) : p.k === 'portal' ? p.q * (1 - (1 - s) * (1 - s)) : /smoke$|ash$|^dust$|^detect|^(steam|puff|gas)$|^crit$|^magic$|^damage$|^heart$|^angry$|^note$/.test(p.k) ? p.q * Math.min(1, Math.max(0, s * 32)) : p.q; };
let acc = 0, last = performance.now();
frameHooks.push(Object.assign(now => {
  acc += Math.min(250, now - last); last = now; while (acc >= 50) { acc -= 50; tick(); }
  const a = acc / 50;
  drawPacks(a);
  return list.length > 0 || showing() || shrieks.length > 0 || booms.length > 0 || gusts.length > 0 || totems.length > 0;
}, { tag: 'частицы' }));
sparks.inks = () => preload('ink', 'glow_ink', 'glow');
const hums = new Map<object, number>(); setInterval(() => { for (const [k, t] of hums) if (performance.now() - t > 300) { hums.delete(k); stopLoop(k); } }, 300); // пчела пропала с экрана — замолчала
sparks.hum = (key, angry, vol, pitch, x, y, z) => { const k = key as { ev?: string }, ev = 'entity.bee.loop' + (angry ? '_aggressive' : ''); if (k.ev !== ev) { stopLoop(key); k.ev = ev; } hums.set(key, performance.now()); loopSound(key, ev, vol, pitch, [x, y, z]); };
sparks.nectar = (x, y, z) => particle('fall_nectar', x, y, z, 0, 0, 0);
sparks.wet = (x, y, z) => wetAt(x, y, z) > 0;
sparks.smoke = (x, y, z) => particle('large_smoke', x, y, z);
sparks.burn = (x, y, z) => { sound('entity.blaze.burn', 1 + r(), r() * .7 + .3, [x, y, z]); };
sparks.pound = (x, y, z) => { preload('sonic', 'ripple'); sound('entity.warden.heartbeat', 5, 1 + tri() * .2, [x, y, z]); };
sparks.spore = (x, y, z) => particle('spore', x, y, z);
sparks.blast = (x, y, z, big) => { if (big) booms.push([x, y, z, 0]); else particle('explosion', x, y, z); };
sparks.beat = (x, y, z) => { sound('entity.ender_dragon.flap', 5, .8 + r() * .3, [x - .5, y - .5, z - .5]); };
sparks.breath = (x, y, z, v) => particle('breath', x, y, z, v[0], v[1], v[2]);
sparks.flap = (x, y, z) => { sound('entity.phantom.flap', .95 + r() * .05, .95 + r() * .05, [x, y, z]); };
sparks.glow = (x, y, z) => particle('glow', x, y, z, 0, 0, 0);
sparks.munch = (item, x, y, z, yaw) => { const a = yaw * Math.PI / 180; eatParticles(item, x - Math.sin(a) * .4, y, z + Math.cos(a) * .4, yaw, 0, 6); };
sparks.scuff = (x, y, z) => { const c = [x, y - .01, z].map(Math.floor).join(), s = world.get(c); if (s) crumb(s, x, y + .1, z, 0, 0, 0); };
sparks.rod = (x, y, z) => particle('rod', x, y, z);
sparks.magic = (x, y, z, c) => particle('effect', x, y, z, 0, 0, 0, c);
sparks.bite = (x, y, z) => { for (let i = 0; i < 12; i++) particle('crit', x + (r() - .5) * .5, y + 1.05 + r(), z + (r() - .5) * .5, (r() * 2 - 1) * .3, .3 + r() * .3, (r() * 2 - 1) * .3); };
sparks.note = (x, y, z, c) => particle('note', x, y, z, c);
sparks.bubble = (x, y, z, v = [0, 0, 0]) => particle('bubble', x, y, z, v[0], v[1], v[2]);
sparks.drop = (x, y, z) => particle('splash', x, y, z, 0, 0, 0);
sparks.portal = (x, y, z, v) => particle('portal', x, y, z, v[0], v[1], v[2]);
sparks.flame = (x, y, z) => particle('flame', x, y, z);
sparks.goo = (x, y, z, of = 'minecraft:slime_block[]') => { crumb(of, x, y, z, 0, 0, 0); };

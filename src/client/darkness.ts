// Что делают с экраном эффекты и боссы. «Слепота» (BlindnessFogEnvironment): туман в 5 блоках, за последнюю секунду отступает. «Тошнота» (GameRenderer.renderLevel): картинку тянет и крутит, находит 150 тиков и отпускает 20.
// Ночное зрение светит везде серым (0,6), последние 10 секунд мигает. «Тьма» (DarknessFogEnvironment, LightmapRenderStateExtractor) — туман подступает до 15 блоков, небо гаснет, свет темнеет волнами, накрывает и отпускает за 22 тика;
// и боссы: у дракона туман от 10 до 96 блоков (AtmosphericFogEnvironment), при иссушителе мир темнеет за секунду и светлеет за четыре (GameRenderer.bossOverlayWorldDarkening, lightmap.fsh)
import { gfx } from '../render/gfx.ts';
import * as THREE from 'three';
import { cam, frameHooks, dist, scene, skyLight, sun } from '../render/scene.ts';
import { backdrop as sky, tone } from '../render/sky.ts';
import { lit, mood as glow } from '../render/lit.ts';
import { me } from './item/item.ts';
import { trip } from './gate.ts';
import { DIM } from './state.ts';
import { END_LOOK } from '../core/world/day.ts';
import { mood } from './ui/bossBar.ts';
import { levels } from './weather.ts';
import { lightNear } from '../render/lightGrid.ts';
import { fallsIn } from '../core/world/weather.ts';
import { world } from '../editor/edit.ts';
import { fluidOf } from '../core/world/fluid.ts';

const FADE = 22, lights = [sun, skyLight], base = lights.map(l => l.intensity), tint = lights.map(l => l.color.clone());
/** свет, что есть всегда (ambient_light_color измерения) */ const DARK = [10, 10, 10].map(v => v / 255), HELL = [48, 40, 33].map(v => v / 255);
let sway = 0, spin = 0, swung = false; const AXIS = new THREE.Vector3(0, Math.SQRT1_2, Math.SQRT1_2), M = new THREE.Matrix4();
function dizzy(dt: number) {
  sway = Math.max(0, Math.min(1, sway + (me.w && me.w.fx.left('nausea') > 60 ? dt / 150 : -dt / 20))); if (!me.w) sway = 0; const gate = me.w ? trip.haze : 0, k = Math.max(sway, gate); if (!k) { if (swung) cam.updateProjectionMatrix(); swung = false; spin = 0; return false; }
  spin += (gate * 20 + sway * 7) / (gate + sway) * dt; /* портал крутит почти втрое быстрее тошноты (tickSpinningEffect) */ const s = (5 / (k * k + 5) - k * .04) ** 2, a = spin * Math.PI / 180; swung = true; twist = [a, s]; return true;
}
let twist = [0, 1];
// перед самым рисованием: обзор за кадр мог поменяться. Рука не крутится, как и в игре
scene.onBeforeRender = (_r, _s, c) => {
  if (!swung || c !== cam) return; const [a, s] = twist; cam.updateProjectionMatrix();
  cam.projectionMatrix.multiply(M.makeRotationAxis(AXIS, a)).multiply(M.makeScale(1 / s, 1, 1)).multiply(M.makeRotationAxis(AXIS, -a)); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
};
let wet = 0; /* сколько тиков глаза под водой */
/** туман под водой (WaterFogEnvironment): цвет — от биома, дальше 96 блоков не видно; сразу после нырка — 24, за полминуты глаза привыкают */
const WATER: Record<string, number> = { lukewarm_ocean: 0x041633, deep_lukewarm_ocean: 0x041633, warm_ocean: 0x041f33, pale_garden: 0x556980, swamp: 0x232317, mangrove_swamp: 0x4d7a60, cherry_grove: 0x5db7ef, dappled_forest: 0x375154, sulfur_caves: 0x17543c };
const waterFog = (vision: number) => { const p = cam.position, b = world.biomeAt(Math.floor(p.x + .5), Math.floor(p.y + .5), Math.floor(p.z + .5)).replace('minecraft:', ''), v = WATER[b] ?? 0x050533, c = [v >> 16, v >> 8 & 255, v & 255].map(q => q / 255), k = 1 + vision * (1 / Math.max(...c) - 1);
  return { rgb: c.map(q => q * k), end: 96 * (/swamp$/.test(b) ? .85 : 1) * Math.max(.25, vision) }; };
/** камера в лаве или в рыхлом снегу: почти ничего не видно, а наблюдателю — полдальности (LavaFogEnvironment, PowderedSnowFogEnvironment) */
function bog(ghost: boolean, proof: boolean) {
  const p = cam.position, [x, y, z] = [p.x, p.y, p.z].map(v => Math.floor(v + .5)), s = world.at(x, y, z) ?? '', f = /^minecraft:lava\b/.test(s) ? fluidOf(s) : null, hot = !!f && (/^minecraft:lava\b/.test(world.at(x, y + 1, z) ?? '') || p.y + .5 - y < f.a / 9); if (!hot && !s.startsWith('minecraft:powder_snow')) return null;
  const c = hot ? 0x991900 : 0x9fbbcc, [near, end] = ghost ? [-8, (dist() || 256) * .5] : !hot ? [0, 2] : proof ? [0, 5] : [.25, 1]; return { rgb: [c >> 16, c >> 8 & 255, c & 255].map(v => v / 255), near, end };
}
let k = 0, d = 0, last = performance.now(), age = 0, fog: THREE.Fog | null = null, was: THREE.Scene['fog'] = null, on = false;
/** дождь: вдали мутнеет, под крышей — нет, где осадков не бывает — вдвое слабее (AtmosphericFogEnvironment.updateRainFogState) */ let drizzle = 0;
function air(dt: number) {
  const p = cam.position, [x, y, z] = [p.x, p.y, p.z].map(v => Math.floor(v + .5)), rain = levels()[0], to = rain && DIM === 'overworld' ? rain * Math.max(0, Math.min(1, (lightNear(x, y, z)[0] - 8) / 7)) * (fallsIn(world.biomeAt(x, y, z), world.min, x, y, z) ? 1 : .5) : 0;
  drizzle += (to - drizzle) * Math.min(1, dt * .2); const near = -160 * drizzle, far = 1024 - 256 * drizzle; return [near, far];
}
const setAir = (a: number, b: number) => { lit.litAir.value.x = a; lit.litAir.value.y = b > a ? 1 / (b - a) : 0; };
const shut = () => { if (fog && scene.fog === fog) scene.fog = was; fog = null; };
frameHooks.push(Object.assign(now => {
  const w = me.w, dt = Math.min(250, now - last) / 50, left = w?.life && !w.life.dead ? w.fx.left('darkness') : 0, b = w ? { dark: mood().dark, fog: mood().fog || DIM === 'the_nether' /* в Незере туман всегда такой: от 10 до 96 блоков */ } : { dark: false, fog: false }; last = now; age += dt; const swings = dizzy(dt), blind = w && !w.life?.dead ? Math.min(1, w.fx.left('blindness') / 20) : 0;
  if (!w) k = d = 0; else { k = Math.max(0, Math.min(1, k + (left > FADE ? dt : -dt) / FADE)); d = Math.max(0, Math.min(1, d + (b.dark ? .05 : -.0125) * dt)); }
  const nv = w && !w.life?.dead ? w.fx.left('night_vision') : 0, under = !!w?.eyeInWater(); wet = Math.max(0, Math.min(600, wet + (under ? w!.ghost ? 10 * dt : dt : -10 * dt)));
  const hell = !!w && DIM === 'the_nether', see = .6 * (nv > 200 ? 1 : nv > 0 ? .7 + Math.sin(nv * Math.PI * .2) * .3 : under && !w!.life?.dead && w!.fx.has('conduit_power') ? Math.min(1, wet / 100) * .6 + Math.max(0, (wet - 100) / 500) * .4 : 0); // под водой с силой источника видно всё лучше (getWaterVision)
  const vision = Math.min(1, wet / 100) * .6 + Math.max(0, (wet - 100) / 500) * .4, water = (w ? bog(w.ghost, w.fx.has('fire_resistance')) : null) ?? (under ? { ...waterFog(vision), near: -8 } : null); tone.water = water?.rgb ?? null;
  glow.dim = (hell ? HELL : DIM === 'the_end' ? END_LOOK.dim : DARK).map(v => Math.max(v, see));
  glow.dark = Math.max(0, Math.cos(age * Math.PI * .025)) * .45 * k; glow.boss = d; glow.bright = Math.max(0, (gfx.gamma ?? .5) - k); // со светом темнеет сам свет, а не лампы сцены
  const open = w ? air(dt) : null; setAir(open?.[0] ?? 0, open?.[1] ?? 0);
  const bg = scene.background as THREE.Color, misty = k > 0 || b.fog || blind > 0 || !!water;
  if (!misty && !d) { if (!on) return swings; on = false; shut(); tone.k = 1; tone.end = Infinity; bg.copy(sky); lights.forEach((l, i) => { l.intensity = base[i]; l.color.copy(tint[i]); }); return true; }
  on = true; tone.k = (1 - Math.max(k, blind)) ** 2; tone.end = Infinity; bg.copy(sky).multiplyScalar(tone.k);
  if (misty) {
    if (scene.fog !== fog || !fog) { was = scene.fog; scene.fog = fog = new THREE.Fog(0, 1, 2); } // настройка дальности могла поставить свой
    const own = dist() || 256, far0 = water ? Math.min(own, water.end) : b.fog ? Math.min(own, 96) : own, far = THREE.MathUtils.lerp(far0, 15, k); fog.near = THREE.MathUtils.lerp(water ? water.near : b.fog ? 10 : far * .75, far * .75, k); if (blind) { fog.far = THREE.MathUtils.lerp(far, 5, blind); fog.near = Math.min(fog.near, fog.far * .25); } else fog.far = far; tone.end = fog.far; fog.color.copy(bg); setAir(fog.near, fog.far);
  } else shut();
  if (lit.litOn.value) { lights.forEach((l, i) => { l.intensity = base[i]; l.color.copy(tint[i]); }); return true; }
  const dim = 1 - Math.max(0, Math.cos(age * Math.PI * .025)) * .45 * k - .2 * k; // свет выключен в настройках — темнеет всё сразу; 0.2 — ползунок яркости игры (0.5), который Тьма убирает
  lights.forEach((l, i) => { l.intensity = base[i] * dim; const c = tint[i]; l.color.setRGB(c.r * (1 - .3 * d), c.g * (1 - .4 * d), c.b * (1 - .4 * d)); }); return true;
}, { tag: 'темнота' }));

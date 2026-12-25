// Что гасит экран: эффект «Тьма» (DarknessFogEnvironment, LightmapRenderStateExtractor) — туман подступает до 15 блоков, небо гаснет, свет темнеет волнами, накрывает и отпускает за 22 тика;
// и боссы: у дракона туман от 10 до 96 блоков (AtmosphericFogEnvironment), при иссушителе мир темнеет за секунду и светлеет за четыре (GameRenderer.bossOverlayWorldDarkening, lightmap.fsh)
import * as THREE from 'three';
import { frameHooks, gfx, scene, skyLight, sun } from '../render/scene.ts';
import { backdrop as sky, tone } from '../render/sky.ts';
import { me } from './item/item.ts';
import { mood } from './ui/bossBar.ts';

const FADE = 22, lights = [sun, skyLight], base = lights.map(l => l.intensity), tint = lights.map(l => l.color.clone());
let k = 0, d = 0, last = performance.now(), age = 0, fog: THREE.Fog | null = null, was: THREE.Scene['fog'] = null, on = false;
const shut = () => { if (fog && scene.fog === fog) scene.fog = was; fog = null; };
frameHooks.push(now => {
  const w = me.w, dt = Math.min(250, now - last) / 50, left = w?.life && !w.life.dead ? w.fx.left('darkness') : 0, b = w ? mood() : { dark: false, fog: false }; last = now; age += dt;
  if (!w) k = d = 0; else { k = Math.max(0, Math.min(1, k + (left > FADE ? dt : -dt) / FADE)); d = Math.max(0, Math.min(1, d + (b.dark ? .05 : -.0125) * dt)); }
  const bg = scene.background as THREE.Color, misty = k > 0 || b.fog;
  if (!misty && !d) { if (!on) return false; on = false; shut(); tone.k = 1; tone.end = Infinity; bg.copy(sky); lights.forEach((l, i) => { l.intensity = base[i]; l.color.copy(tint[i]); }); return true; }
  on = true; tone.k = (1 - k) ** 2; tone.end = Infinity; bg.copy(sky).multiplyScalar(tone.k);
  if (misty) {
    if (scene.fog !== fog || !fog) { was = scene.fog; scene.fog = fog = new THREE.Fog(0, 1, 2); } // настройка дальности могла поставить свой
    const own = gfx.dist || 256, far0 = b.fog ? Math.min(own, 96) : own, far = THREE.MathUtils.lerp(far0, 15, k); fog.near = THREE.MathUtils.lerp(b.fog ? 10 : far * .75, far * .75, k); tone.end = fog.far = far; fog.color.copy(bg);
  } else shut();
  const dim = 1 - Math.max(0, Math.cos(age * Math.PI * .025)) * .45 * k - .2 * k; // ponytail: своего света у блоков нет — темнеет всё сразу; 0.2 — ползунок яркости игры (0.5), который Тьма убирает
  lights.forEach((l, i) => { l.intensity = base[i] * dim; const c = tint[i]; l.color.setRGB(c.r * (1 - .3 * d), c.g * (1 - .4 * d), c.b * (1 - .4 * d)); }); return true;
});

// Эффект «Тьма» на экране (DarknessFogEnvironment, LightmapRenderStateExtractor): туман подступает до 15 блоков, небо гаснет, свет темнеет волнами. Накрывает и отпускает за 22 тика
import * as THREE from 'three';
import { frameHooks, gfx, scene, skyLight, sun } from '../render/scene.ts';
import { me } from './item/item.ts';

const FADE = 22, sky = (scene.background as THREE.Color).clone(), suns = [sun.intensity, skyLight.intensity]; let k = 0, last = performance.now(), age = 0, fog: THREE.Fog | null = null, was: THREE.Scene['fog'] = null;
frameHooks.push(now => {
  const w = me.w, dt = Math.min(250, now - last) / 50, left = w?.life && !w.life.dead ? w.eff.darkness ?? 0 : 0; last = now; age += dt; if (!w) k = 0; else k = Math.max(0, Math.min(1, k + (left > FADE ? dt : -dt) / FADE));
  const bg = scene.background as THREE.Color;
  if (!k) { if (fog) { if (scene.fog === fog) scene.fog = was; fog = null; bg.copy(sky); sun.intensity = suns[0]; skyLight.intensity = suns[1]; return true; } return false; }
  if (scene.fog !== fog || !fog) { was = scene.fog; scene.fog = fog = new THREE.Fog(0, 1, 2); } // настройка дальности могла поставить свой
  const far = THREE.MathUtils.lerp(gfx.dist || 256, 15, k); fog.near = far * .75; fog.far = far; bg.copy(sky).multiplyScalar((1 - k) ** 2); fog.color.copy(bg);
  const dim = 1 - Math.max(0, Math.cos(age * Math.PI * .025)) * .45 * k - .2 * k; sun.intensity = suns[0] * dim; skyLight.intensity = suns[1] * dim; return true; // ponytail: своего света у блоков нет — темнеет всё сразу; 0.2 — ползунок яркости игры (0.5), который Тьма убирает
});

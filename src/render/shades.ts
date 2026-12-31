// Тени под мобами и вещами (EntityRenderer.extractShadow, ShadowFeatureRenderer): круглое пятно на верхе полных блоков, не дальше 16 блоков
// от камеры, чем выше над землёй и темнее вокруг — тем слабее. Все — одной сеткой. Солнце само бросает тени (наша настройка) — пятен не рисуем
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { darken } from '../core/world/day.ts';
import { FLAG, info } from '../core/world/game.ts';
import { MOBS } from '../core/entity/kinds.ts';
import { dayTime } from '../client/day.ts';
import { skyNow } from '../client/weather.ts';
import { shadeOf, world } from '../editor/edit.ts';
import { drops } from './ents.ts';
import { lightNear } from './lightGrid.ts';
import { LOOKS } from './mob/kinds.ts';
import { mobs } from './mobs.ts';
import { playerAt } from './player.ts';
import { cam, crowd, gfx, scene, sun } from './scene.ts';

/** радиус пятна (shadowRadius у рендерера вида); нет в таблице — 0.5 */
const R: Record<string, number> = {}; for (const [r, names] of Object.entries({
  0: 'armor_stand cushion shulker', .14: 'tadpole', .15: 'tropical_fish', .25: 'bat', .3: 'chicken cod endermite frog parrot rabbit silverfish vex', .4: 'allay armadillo bee cat fox ocelot salmon', .56: 'cave_spider', .6: 'creaking',
  .7: 'camel camel_husk cow dolphin glow_squid goat hoglin zoglin iron_golem llama trader_llama mooshroom nautilus zombie_nautilus pig sheep squid turtle', .75: 'horse donkey mule skeleton_horse zombie_horse phantom', .8: 'spider',
  .9: 'panda polar_bear warden', 1: 'wither', 1.1: 'ravager sniffer', 1.2: 'elder_guardian', 1.5: 'ghast', 2: 'happy_ghast' })) for (const n of names.split(' ')) R[n] = +r;
/** детёныш — во сколько раз меньше (getAgeScale); житель, черепаха и страйдер — ещё раз меньше (их getShadowRadius) */
const BABY: Record<string, number> = { goat: .55, dolphin: .65, camel: .6, armadillo: .6, happy_ghast: .2375, turtle: .3 * .83, villager: .25, strider: .25 };
export function shadeR(type: string, baby: boolean, coat: string) {
  if (type === 'slime' || type === 'magma_cube' || type === 'sulfur_cube') return (LOOKS[type].size?.({ coat } as any) ?? (parseInt(coat) || 1)) * .25;
  if (type === 'pufferfish') return .1 + .1 * (+coat || 0); if (MOBS[type]?.boat) return .8;
  return (R[type] ?? .5) * (baby ? BABY[type] ?? .5 : 1);
}
export type Put = (/** центр и ноги, координаты сцены */ x: number, y: number, z: number, r: number, strength?: number) => void;

const MAX = 1024, P = new Float32Array(MAX * 12), U = new Float32Array(MAX * 8), C = new Float32Array(MAX * 16).fill(1), geo = new THREE.BufferGeometry(); let n = 0, asked = false;
const attr = (a: Float32Array, k: number) => { const b = new THREE.BufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); return b; }, aP = attr(P, 3), aU = attr(U, 2), aC = attr(C, 4);
geo.setAttribute('position', aP); geo.setAttribute('uv', aU); geo.setAttribute('color', aC);
geo.setIndex(Array.from({ length: MAX }, (_, i) => [0, 1, 2, 0, 2, 3].map(k => i * 4 + k)).flat());
const mat = new THREE.MeshBasicMaterial({ transparent: true, vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = -.5 /* до воды */; mesh.name = 'пятна теней'; scene.add(mesh);

const put: Put = (x, y, z, r, strength = 1) => {
  const p = cam.position, pow = (1 - ((x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2) / 256) * strength; if (!(pow > 0) || !(r > 0)) return;
  const gy = y + .5, depth = Math.min(pow / .5 - 1, r), x1 = Math.floor(x + r + .5), z1 = Math.floor(z + r + .5), y0 = Math.floor(gy - depth), y1 = Math.floor(gy), sky = darken(dayTime(), skyNow());
  for (let cz = Math.floor(z - r + .5); cz <= z1; cz++) for (let cx = Math.floor(x - r + .5); cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const s = world.at(cx, cy - 1, cz); if (!s || n >= MAX || !((info(s)?.flags ?? 0) & FLAG.collisionFull)) continue;
    const [day, block] = lightNear(cx, cy, cz), l = Math.max(block, day - sky); if (l <= 3) continue;
    const f = l / 15, a = Math.min(1, (pow - (gy - cy) * .5) * .5 * (f / (4 - 3 * f))); if (!(a > 0)) continue; // Lightmap.getBrightness
    for (let k = 0; k < 4; k++) { const vx = cx + (k > 1 ? .5 : -.5), vz = cz + (k === 1 || k === 2 ? .5 : -.5), i = n * 4 + k; P[i * 3] = vx; P[i * 3 + 1] = cy - .5; P[i * 3 + 2] = vz; U[i * 2] = (x - vx) / 2 / r + .5; U[i * 2 + 1] = (z - vz) / 2 / r + .5; C[i * 4 + 3] = a; }
    n++;
  }
};
crowd.push(() => {
  n = 0; if (gfx.shades !== false && !sun.castShadow) {
    for (const v of mobs.values()) if (v.obj.visible && !(v.act >> 24 & 1)) { const o = v.obj.position; put(o.x, o.y, o.z, shadeR(v.type, v.baby, v.coat)); }
    for (const d of drops.values()) if (d.o.visible && (!d.dir || d.item === 'minecraft:experience_orb')) { const o = d.o.position; put(o.x, o.y, o.z, .15, .75); }
    const me = playerAt(); if (me) put(me.x, me.y, me.z, .5); shadeOf(put); // вагонетки, TNT, падающие блоки
  }
  mesh.visible = n > 0 && !!mat.map; if (!n) return;
  if (!asked) { asked = true; (mc.texture('misc/shadow') as Promise<THREE.Texture>).then(t => { const c = t.clone(); c.wrapS = c.wrapT = THREE.ClampToEdgeWrapping; c.magFilter = c.minFilter = THREE.LinearFilter; c.generateMipmaps = false; c.needsUpdate = true; mat.map = c; mat.needsUpdate = true; }).catch(mc.noteErr); }
  geo.setDrawRange(0, n * 6); for (const a of [aP, aU, aC]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4 * a.itemSize); a.needsUpdate = true; }
});

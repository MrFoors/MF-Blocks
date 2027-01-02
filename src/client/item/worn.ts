// Чары надетого, которые меняют шаг, плавание и дыхание: Подводная ходьба, Скорость души, Проворство, Подводное дыхание, Ледоход
import { charmsOf } from '../../core/player/charms.ts';
import type { Walker } from '../../core/player/physics.ts';
import { me } from './item.ts';
import { feat } from '../feats.ts';
import { pinv, wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { edit } from '../../editor/edit.ts';
import * as mc from '../../core/assets/mc.ts';
import { dustParticles, particle, preload } from '../../render/particles.ts';

const SOUL = /^soul_(sand|soil)$/, FEET = 36, LEGS = 37, HEAD = 39; let t = 0, cell = '', warm = false;
/** иней по краям экрана (Gui, powder_snow_outline) — тем плотнее, чем сильнее замёрз; по мёду сползаешь — слышно и крошки; горящий топит снег */
let frost: HTMLElement | null = null, haze: HTMLElement | null = null;
function chill(w: Walker) {
  w.onSlide ??= () => { feat('slide_down_block', { name: 'honey_block' }); if (Math.random() < .2) sound('block.honey_block.slide'); if (Math.random() < .2) dustParticles('minecraft:honey_block', [w.x + .5, w.y + .5, w.z + .5], [0, 0]); }; w.onMelt ??= (x, y, z) => edit([[`${x},${y},${z}`, null]]);
  const deep = !me.view && !!w.blockAt(Math.round(w.x), Math.round(w.y + w.eye), Math.round(w.z))?.startsWith('minecraft:powder_snow'); // глаза в снегу — белая мгла (PowderedSnowFogEnvironment: видно на 2 блока). ponytail: пеленой поверх экрана, а не туманом
  if (deep && !haze) { haze = document.createElement('div'); haze.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:#9fbbc8;opacity:.88'; document.getElementById('walkUI')!.prepend(haze); } if (haze && haze.hidden === deep) haze.hidden = !deep;
  const k = w.frost / 140; if (!frost) { if (!k) return; frost = document.createElement('div'); frost.id = 'frost'; frost.style.cssText = `position:absolute;inset:0;pointer-events:none;background:url(${mc.texUrl('misc/powder_snow_outline')}) 0 0/100% 100%;image-rendering:pixelated`; document.getElementById('walkUI')!.prepend(frost); }
  const o = k.toFixed(2); if (frost.style.opacity !== o) frost.style.opacity = o;
}
/** раз в тик, перед шагом */
export function wornTick(w: Walker) {
  const feet = charmsOf(pinv.items[FEET]), soul = feet.soul_speed ?? 0; w.ench.depthStrider = feet.depth_strider ?? 0; w.ench.soulSpeed = soul; w.ench.swiftSneak = charmsOf(pinv.items[LEGS]).swift_sneak ?? 0;
  w.snowshoes = pinv.items[FEET]?.id === 'minecraft:leather_boots'; w.furred = [FEET, LEGS, LEGS + 1, HEAD].some(i => /^minecraft:leather_/.test(pinv.items[i]?.id ?? '')); chill(w);
  if (w.life) { w.life.lungs = charmsOf(pinv.items[HEAD]).respiration ?? 0; w.life.cold = !!feet.frost_walker; }
  if (!soul || w.flying || !w.onGround || !SOUL.test(w.ground)) return; if (!warm) { warm = true; preload('soul'); }
  const k = [w.x, w.y, w.z].map(Math.round).join(); if (k !== cell) { cell = k; if (Math.random() < .04) wear(1, FEET); } // сменил клетку — с шансом 4 % сапоги износились
  if (++t % 5 || Math.hypot(w.vx, w.vz) < 1e-5) return; const r = () => Math.random() - .5;
  particle('soul', w.x + .5 + r() * .6, w.y + .6, w.z + .5 + r() * .6, w.vx * -.2, .1, w.vz * -.2); if (Math.random() < .35) sound('particle.soul_escape', .6, .6 + Math.random() * .4);
}

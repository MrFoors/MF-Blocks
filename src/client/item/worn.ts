// Чары надетого, которые меняют шаг, плавание и дыхание: Подводная ходьба, Скорость души, Проворство, Подводное дыхание, Ледоход
import { charmsOf } from '../../core/player/charms.ts';
import type { Walker } from '../../core/player/physics.ts';
import { pinv, wear } from '../inv.ts';
import { sound } from '../sound.ts';
import { particle, preload } from '../../render/particles.ts';

const SOUL = /^soul_(sand|soil)$/, FEET = 36, LEGS = 37, HEAD = 39; let t = 0, cell = '', warm = false;
/** раз в тик, перед шагом */
export function wornTick(w: Walker) {
  const feet = charmsOf(pinv.items[FEET]), soul = feet.soul_speed ?? 0; w.ench.depthStrider = feet.depth_strider ?? 0; w.ench.soulSpeed = soul; w.ench.swiftSneak = charmsOf(pinv.items[LEGS]).swift_sneak ?? 0;
  if (w.life) { w.life.lungs = charmsOf(pinv.items[HEAD]).respiration ?? 0; w.life.cold = !!feet.frost_walker; }
  if (!soul || w.flying || !w.onGround || !SOUL.test(w.ground)) return; if (!warm) { warm = true; preload('soul'); }
  const k = [w.x, w.y, w.z].map(Math.round).join(); if (k !== cell) { cell = k; if (Math.random() < .04) wear(1, FEET); } // сменил клетку — с шансом 4 % сапоги износились
  if (++t % 5 || Math.hypot(w.vx, w.vz) < 1e-5) return; const r = () => Math.random() - .5;
  particle('soul', w.x + .5 + r() * .6, w.y + .6, w.z + .5 + r() * .6, w.vx * -.2, .1, w.vz * -.2); if (Math.random() < .35) sound('particle.soul_escape', .6, .6 + Math.random() * .4);
}

// Элитры (LivingEntity.updateFallFlying): надеты на грудь — прыжок в воздухе раскрывает, полёт считает core/player/physics.ts. Раз в секунду изнашиваются на 1, почти сломанные не держат.
// Ракета в полёте разгоняет, со звёздами — взрывается и ранит
import { bare } from '../../core/player/inventory.ts';
import { damageOf, maxDamage } from '../../core/player/gear.ts';
import { spanOf, starsOf } from '../../core/entity/projectile/fireworkRocket.ts';
import { sendRocket } from '../../editor/edit.ts';
import { particle } from '../../render/particles.ts';
import { pinv, wear } from '../inv.ts';
import { loopSound, sound, stopLoop } from '../sound.ts';
import { me, type Item } from './item.ts';

const CHEST = 38, wind = {}; let t = 0;
const quiet = () => { if (t) stopLoop(wind); t = 0; };
/** ракета в полёте; не летит — false */
export function boost(item: unknown) {
  const w = me.w; if (!w?.gliding) return false;
  w.boosts.push({ left: spanOf(item, Math.random), first: true, end: () => { const at = [w.x + .5, w.y + .5, w.z + .5]; sendRocket(at, item, [w.vx, w.vy, w.vz]); } }); if (starsOf(item).length > 0) navigator.vibrate?.(15); return true;
}
export const elytra: Item = {
  tick: () => {
    const w = me.w!; w.wings = () => { const it = pinv.items[CHEST]; return !!it && bare(it.id) === 'elytra' && damageOf(it) < maxDamage(it) - 1; };
    w.onWear = () => wear(1, CHEST); w.onBoost = first => { const at = [w.x + .5, w.y + .5, w.z + .5]; if (first) sound('entity.firework_rocket.launch', 3, 1, at); particle('spark', at[0], at[1], at[2], (Math.random() - .5) * .1, -w.vy * .5, (Math.random() - .5) * .1); };
    if (!w.gliding) return quiet(); t++; // ElytraOnPlayerSoundInstance: ветер — тем громче, чем быстрее
    const v = Math.min(1, (w.vx ** 2 + w.vy ** 2 + w.vz ** 2) / 4) * Math.max(0, Math.min(1, (t - 20) / 20)); loopSound(wind, 'item.elytra.flying', v, v > .8 ? 1 + v - .8 : 1);
  },
  leave: () => { quiet(); if (me.w) { me.w.gliding = false; me.w.boosts = []; } },
};

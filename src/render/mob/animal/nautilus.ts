// Наутилус и зомби-наутилус (NautilusModel, ZombieNautilusCoralModel): плывёт — по кадрам из игры, пузырьки за собой; седло и броня поверх; тёплый зомби — в кораллах
import { sparks, type Layer, type MobLook } from '../view.ts';
import { play } from '../anim.ts';
import { horseCoat } from './horse.ts';

const { min, max, sin, cos, PI, random: R } = Math, D = PI / 180, saddle: Layer = { m: 'nautilus_saddle', t: 'equipment/nautilus_saddle/saddle', lift: 2 }, plate = (a: string): Layer => ({ m: 'nautilus_armor', t: 'equipment/nautilus_body/' + (a === 'golden' ? 'gold' : a), lift: 1 });
const look = (type: string): MobLook => ({
  layers: v => { const c = horseCoat(v), b = v.baby ? '_baby' : ''; return [c.skin === 'coral' ? { m: 'zombie_nautilus_coral', t: 'nautilus/zombie_nautilus_coral' } : { m: 'nautilus' + b, t: 'nautilus/' + type + b }, ...c.armor && !v.baby ? [plate(c.armor)] : [], ...c.saddle && !v.baby ? [saddle] : []]; },
  ahead: [saddle, ...['copper', 'iron', 'golden', 'diamond', 'netherite'].map(plate)], moves: () => true,
  tick: v => { // spawnBubbles
    if (v.dead) return; const { x, y, z } = v.to, q = [x - v.from.x, y - v.from.y, z - v.from.z], s = Math.hypot(...q); if (R() >= max(.15, min(1, s * 2))) return;
    const a = -v.yaw * D, p = max(-10, min(10, v.pitch)) * D, k = R() * .8 * (1 + s), r = () => (R() - .5) * k; sparks.bubble?.(x + .5 - sin(a) * cos(p) * 1.1, y + .5 + sin(p) + .25, z + .5 - cos(a) * cos(p) * 1.1, [r(), r(), r()]);
  },
  pose: (v, p) => {
    const { P, pos, spd, age, pt } = p, lim = (q: number) => max(-10, min(10, q)) * D, mix = (a: number, b: number) => a + (b - a) * pt, dy = ((mix(v.headO, v.head) - mix(v.yawO, v.yaw) + 180) % 360 + 360) % 360 - 180;
    P.body.rotation.y = lim(dy); P.body.rotation.x = lim(mix(v.pitchO, v.pitch)); play(p, 'nautilus_swim', (pos + age / 5) * .1, min(1, (spd + .2) * 3));
  },
});
export const nautilus = look('nautilus'), zombie_nautilus = look('zombie_nautilus');

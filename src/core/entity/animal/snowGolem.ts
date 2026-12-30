// Снежный голем (SnowGolem): кидает снежки в монстров, оставляет снежный след, тает в жарких биомах и в воде; тыкву можно срезать. Собирают — block/pumpkin.ts
import { f32 } from '../base.ts';
import { griefs, ENEMY, drop, type Kind } from '../mob.ts';
import { survives } from '../../world/support.ts';
import { ranged } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { stroll } from '../ai/goal/move.ts';
import { prey } from '../ai/goal/target.ts';

/** биомы, где тает (SNOW_GOLEM_MELTS), — и весь Незер */
const HOT = /^((windswept_)?savanna|savanna_plateau|desert|(eroded_|wooded_)?badlands|nether_wastes|crimson_forest|warped_forest|soul_sand_valley|basalt_deltas)$/, SNOW = 'minecraft:snow[layers=1]';

export const snow_golem: Kind = {
  value: () => 0, w: .7, h: 1.9, eye: 1.7, hp: 4, quiet: 120, xp: 0, swims: false, noFall: true, speed: f32(.2), loot: [drop('snowball', 0, 15)],
  goals: b => { ranged(b, 1, 1.25, 20, 10); stroll(b, 2, 1, f32(1.0000001e-5)); watch(b, 3, 6); idle(b, 4); prey(b, 1, ENEMY); },
  throws: (w, e, t, b) => { w.env.lob(e, t); w.env.sound(e, 'entity.snow_golem.shoot', 1, f32(f32(.4) / f32(f32(b.rnd.float() * f32(.4)) + f32(.8)))); },
  live: (w, e) => {
    const { env } = w, [x, y, z] = [e.x, e.y, e.z].map(Math.floor); if (w.rained(e)) w.hurt(e, 1, { fall: true }); if (HOT.test(env.biome(x, y, z))) w.hurt(e, 1); // isSensitiveToWater
    if (griefs(env)) for (let i = 0; i < 4; i++) { const X = Math.floor(e.x + f32((i % 2 * 2 - 1) * f32(.25))), Z = Math.floor(e.z + f32((Math.trunc(i / 2) % 2 * 2 - 1) * f32(.25)));
      if (y >= env.minY && !env.get(X, y, Z) && survives(SNOW, (a, b, c) => env.get(X + a, y + b, Z + c) ?? undefined, y - env.minY)) env.set(X, y, Z, SNOW); }
  },
  use: (w, e, item) => { if (item !== 'shears' || e.shorn) return null; w.env.sound(e, 'entity.snow_golem.shear', 1, 1); e.shorn = true; w.env.drop(e, 1.7, 'carved_pumpkin', 1); return 'shear'; },
};

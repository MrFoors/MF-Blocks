// Разоритель (Ravager): бьёт и отшвыривает, ломает листву на пути; удар приняли на щит — иногда оглушён, а потом ревёт и раскидывает всех вокруг.
// ponytail: наездников нет
import { box, f32 } from '../base.ts';
import { griefs, drop, monster, type Kind } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { march } from '../ai/goal/patrol.ts';
import { raid } from '../ai/goal/raid.ts';
import { melee } from '../ai/goal/attack.ts';
import { watch, watchMob } from '../ai/goal/look.ts';
import { float, stroll } from '../ai/goal/move.ts';
import { avenge, player, prey } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';
import { ILLAGER, RAIDER } from './illager.ts';

const S = state(() => ({ /** тиков до конца: бьёт, оглушён, ревёт */ bite: 0, stun: 0, roar: 0 }));
const busy = (b: Brain) => { const s = S(b); return s.bite > 0 || s.stun > 0 || s.roar > 0; };
/** strongKnockback */
const fling = (e: { x: number, z: number }, t: { x: number, z: number }) => { const x = t.x - e.x, z = t.z - e.z, d = Math.max(x * x + z * z, .001); return [x / d * 4, .2, z / d * 4]; };
function roar(b: Brain) {
  const { e, env } = b; for (const t of env.living(e, 4)) { const type = (t as { type?: string }).type; if (type !== 'ravager') env.zap(e, t, type && ILLAGER.test(type) ? 0 : 6, true, fling(e, t)); }
  for (let i = 0; i < 2; i++) env.poof(e);
}
export const ravager: Kind = {
  ...monster, raids: true, carries: 2.2625, w: f32(1.95), h: f32(2.2), eye: f32(f32(2.2) * f32(.85)), hp: 100, xp: 20, speed: .3, range: 32, hit: 12, swing: 'ravager.attack', shove: 1.5, heavy: .75, step: 1, reach: -.05, neck: 45, swims: true, shines: true, malus: { [PT.LEAVES]: 0 }, loot: [drop('saddle', 1, 1)],
  goals: b => {
    march(b); raid(b); float(b); melee(b, 4, { always: true, lunge: (t, wait) => { if (wait > 0 || !b.near(t) || !b.see(t)) return wait; b.swings++; S(b).bite = 10; b.env.strike(b.e, t); return 20; } });
    stroll(b, 5, .4); watch(b, 6, 6); watchMob(b, 10, 8, /./, f32(.02)); avenge(b, 2, true, undefined, RAIDER); player(b, 3); prey(b, 4, /^(villager|wandering_trader)$/, true, 5, undefined, o => !(o.age < 0)); prey(b, 4, /^iron_golem$/);
  },
  still: (e, b) => e.hp <= 0 || busy(b),
  live: (w, e, b) => {
    if (e.hp <= 0) return; const s = S(b), v = e.speed ?? .3; e.speed = busy(b) ? 0 : v + .1 * ((b.enemy() ? .35 : .3) - v);
    if (e.hcol && griefs(w.env)) {
      const a = box(e).map((q, i) => Math.floor(q + (i < 3 ? -.2 : .2))); let broke = false;
      for (let x = a[0]; x <= a[3]; x++) for (let y = a[1]; y <= a[4]; y++) for (let z = a[2]; z <= a[5]; z++) if (/_leaves\b/.test(w.env.get(x, y, z) ?? '')) { w.env.destroy(x, y, z); broke = true; }
      if (!broke && e.onGround) e.vy = Math.max(f32(.42), e.vy);
    }
    if (s.roar > 0 && --s.roar === 10) roar(b); if (s.bite > 0) s.bite--;
    if (s.stun > 0) { s.stun--; if (b.rnd.int(6) === 0) { b.rnd.double(); b.rnd.double(); } if (s.stun === 0) { w.env.sound(e, 'entity.ravager.roar', 1, 1); s.roar = 20; } }
  },
  parried: (_w, e, t, b) => { const s = S(b); if (s.roar) return; if (b.rnd.double() < .5) { s.stun = 40; b.env.sound(e, 'entity.ravager.stunned', 1, 1); return; } return fling(e, t); },
  act: (_e, b) => (S(b).bite ? 512 : 0) | (S(b).stun ? 1024 : 0) | (S(b).roar ? 2048 : 0),
};

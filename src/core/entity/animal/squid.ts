// Спрут (Squid) и светящийся спрут (GlowSquid): плывёт толчками щупалец; ударили — чернила и удирает; на суше задыхается
import { f32 } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { fluidOf } from '../../world/fluid.ts';
import { drop, tone, type Kind, type Mob } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { DEG, atan2 } from '../ai/angles.ts';

const PI = f32(Math.PI), TAU = f32(Math.PI * 2), k = f32(.1), sq = (v: number[]) => v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
const S = state(() => ({ /** фаза щупалец и её скорость; куда толкнётся; наклон тела (сейчас и тик назад), поворот тела тик назад */ t: 0, sp: -1, to: [0, 0, 0], tilt: 0, tiltO: 0, yawO: 0, /** толчков всего; тиков темноты; воздух */ beats: 0, dark: 0, air: 300 }));
const tempo = (b: Brain) => f32(f32(1 / f32(b.rnd.float() + 1)) * f32(.2));

function swim(b: Brain) { // SquidRandomMovementGoal, SquidFleeGoal
  const s = S(b), { e, env, rnd: r } = b, foe = () => { const h = b.hurtBy; return h && (h.id < 0 ? env.player() : env.find(h.id)); };
  b.goal(0, 0, { can: () => true, go: () => true, tick: () => {
    if (b.noAction > 100) s.to = [0, 0, 0]; else if (r.int(25) === 0 || !(e.water > 0) || !(sq(s.to) > f32(1e-5))) { const a = f32(r.float() * TAU); s.to = [f32(mcos(a) * f32(.2)), f32(-k + f32(r.float() * f32(.2))), f32(msin(a) * f32(.2))]; }
  } });
  const flee = () => { const f = foe(); return !!f && e.water > 0 && b.far(f) < 100; };
  b.goal(1, 0, { every: true, can: flee, go: flee, tick: () => {
    const f = foe(); if (!f) return; let v = [e.x - f.x, e.y - f.y, e.z - f.z]; const at = env.get(Math.floor(e.x + v[0]), Math.floor(e.y + v[1]), Math.floor(e.z + v[2])) ?? undefined; if (at && fluidOf(at)?.t !== 'water') return;
    const l = Math.sqrt(sq(v)); if (l > 0) { let q = 3; if (l > 5) q -= (l - 5) / 5; if (q > 0) v = v.map(c => c * q); } if (!at) v[1] = 0; s.to = v.map(c => c / 20);
  } });
}
/** Squid.aiStep после движения */
function pulse(e: Mob, b: Brain) {
  const s = S(b), r = b.rnd; s.tiltO = s.tilt; s.t = f32(s.t + s.sp); if (s.t > Math.PI * 2) { s.t = f32(s.t - TAU); if (r.int(10) === 0) s.sp = tempo(b); s.beats++; }
  if (e.water > 0) {
    if (s.t < PI) { if (f32(s.t / PI) > .75) [e.vx, e.vy, e.vz] = s.to; } else { e.vx *= .9; e.vy *= .9; e.vz *= .9; }
    const h = Math.sqrt(e.vx * e.vx + e.vz * e.vz); e.yaw = f32(e.yaw + f32(f32(f32(-f32(atan2(e.vx, e.vz)) * DEG) - e.yaw) * k)); e.rot = e.yaw; s.tilt = f32(s.tilt + f32(f32(f32(-f32(atan2(h, e.vy)) * DEG) - s.tilt) * k));
  } else { e.vx = e.vz = 0; e.vy = (e.vy - .08) * f32(.98); s.tilt = f32(s.tilt + f32(f32(-90 - s.tilt) * f32(.02))); }
}
function ink(e: Mob, b: Brain, glow: boolean) {
  const s = S(b), { env } = b, a = s.tiltO * Math.PI / 180, q = -s.yawO * Math.PI / 180, y = -Math.cos(a), z = Math.sin(a); // rotateVector(0, −1, 0)
  env.sound(e, `entity.${e.type}.squirt`, squid.vol!, tone(e, b.rnd)); for (let i = 0; i < 90; i++) b.rnd.float(); env.ink(e, [z * Math.sin(q), y, z * Math.cos(q)], glow);
}
const make = (glow: boolean): Kind => ({
  w: .8, h: .8, eye: .4, baby: [.5, .5, .37], hp: 10, quiet: 120, vol: f32(.4), xp: 'animal', loot: [drop(glow ? 'glow_ink_sac' : 'ink_sac', 1, 3)], speed: .7, swims: false, gills: true, silent: true, steady: true, drifts: true, goals: swim, child: () => ({}),
  begin: (_w, _e, b) => { const s = S(b); if (s.sp < 0) s.sp = tempo(b); },
  wake: (w, e, b) => { // handleAirSupply: на суше воздух кончается
    const s = S(b); s.yawO = e.yaw; if (e.water > 0 || e.hp <= 0) s.air = 300; else if (--s.air <= -20) { s.air = 0; w.hurt(e, 2, { fall: true }); }
  },
  live: (_w, e, b) => { pulse(e, b); const s = S(b); if (s.dark > 0) s.dark--; if (glow) for (let i = 0; i < 3; i++) b.rnd.double(); },
  hurt: (e, _by, b, harm) => { if (!harm()) return false; const s = S(b); if (b.hurtBy) ink(e, b, glow); if (glow) s.dark = 100; return true; },
  act: (_e, b) => { const s = S(b); return (s.beats & 1 ? 64 : 0) | (s.dark > 0 ? 128 : 0); },
});
export const squid = make(false), glow_squid = make(true);

// Попугай (Parrot): летает от дерева к дереву и за другими мобами, приручается семенами, передразнивает монстров; печенье для него — яд.
import { box, f32, nm } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { fluidOf } from '../../world/fluid.ts';
import { animal, drop, shaky, type Kind, type Mob } from '../mob.ts';
import { LOOK, MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2, clamp, wrap, yawTo } from '../ai/angles.ts';
import { watch } from '../ai/goal/look.ts';
import { float, panic } from '../ai/goal/move.ts';
import { followOwner, keepOwner, sit } from '../ai/goal/owner.ts';
import { PT, malusOf, pathType } from '../ai/path.ts';

const FLY = f32(.4), WALK = f32(.2), HALF = f32(Math.PI / 2);
const S = state(() => ({ /** полёта пройдено, на скольких следующий взмах; скорость крыльев */ flown: 0, next: 1, wings: 0 }));

/** generateRandomDirectionWithinRadians от взгляда */
function dir(b: Brain, vx: number, vz: number, h: number, v: number, up: number) {
  const r = b.rnd, a = atan2(vz, vx) - HALF + f32(f32(2 * r.float()) - 1) * HALF, d = Math.sqrt(r.double()) * h * f32(Math.sqrt(2)), x = -d * Math.sin(a), z = d * Math.cos(a);
  if (Math.abs(x) > h || Math.abs(z) > h) return null; return [Math.floor(Math.floor(x) + b.e.x), Math.floor(Math.floor(r.int(2 * v + 1) - v + up) + b.e.y), Math.floor(Math.floor(z) + b.e.z)];
}
const best = (b: Brain, make: () => number[] | null) => { let top = -Infinity, to: number[] | null = null; for (let i = 0; i < 10; i++) { const p = make(); if (!p) continue; const v = b.value(p[0], p[1], p[2]); if (v > top) { top = v; to = p; } } return to; };
/** ParrotWanderGoal: на листву или бревно рядом; нет — над землёй или просто по воздуху */
function wander(b: Brain, prio: number) {
  const { e, env, rnd: r } = b, { get, minY } = env; let to: number[] | null = null; const bad = (p: number[]) => malusOf(b.walker(), pathType(get, minY, p[0], p[1], p[2])) !== 0;
  const tree = () => { const c = b.cell(), lo = [e.x - 3, e.y - 6, e.z - 3].map(Math.floor), hi = [e.x + 3, e.y + 6, e.z + 3].map(Math.floor); for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) if ((x !== c[0] || y !== c[1] || z !== c[2]) && /_leaves$|_(log|wood|stem|hyphae)$/.test(nm(get(x, y - 1, z))) && !get(x, y, z) && !get(x, y + 1, z)) return [x, y, z]; return null; };
  const hover = (vx: number, vz: number) => { const p = dir(b, vx, vz, 8, 7, 0); if (!p || p[1] < minY || !b.solidUnder(p[0], p[1], p[2])) return null; const k = r.int(3) + 1; if (b.solid(p[0], p[1], p[2])) { p[1]++; while (b.solid(p[0], p[1], p[2])) p[1]++; const y0 = p[1]; while (p[1] - y0 < k) { p[1]++; if (b.solid(p[0], p[1], p[2])) { p[1]--; break; } } } return fluidOf(get(p[0], p[1], p[2]) ?? undefined)?.t === 'water' || bad(p) ? null : p; };
  const air = (vx: number, vz: number) => { const p = dir(b, vx, vz, 8, 4, -2); if (!p || p[1] < minY) return null; while (b.solid(p[0], p[1], p[2])) p[1]++; return bad(p) ? null : p; };
  const pick = () => { let p = e.water > 0 ? b.land(15, 15) : null; if (r.float() >= f32(.001)) p = tree(); if (p) return p; const a = f32(-e.head * f32(Math.PI / 180)), c = mcos(f32(e.pitch * f32(Math.PI / 180))), vx = f32(msin(a) * c), vz = f32(mcos(a) * c); return best(b, () => hover(vx, vz)) ?? best(b, () => air(vx, vz)); };
  b.goal(prio, MOVE, { can: () => b.noAction < 100 && r.int(60) === 0 && !!(to = pick()), go: () => !b.done(), start: () => { b.moveTo(to!, 1); }, stop: () => { b.path = null; } });
}
/** FollowMobGoal: летит за любым мобом рядом */
function tail(b: Brain, prio: number) {
  const { e, env } = b; let o: Mob | null = null, t = 0;
  b.goal(prio, MOVE | LOOK, {
    can: () => !!(o = env.kin(e, 7, 7, /^(?!parrot$)/)[0] ?? null), go: () => !!o && !b.done() && b.far(o) > 9, start: () => { t = 0; b.malus = { ...b.m.malus, [PT.WATER]: 0 }; }, stop: () => { o = null; b.path = null; b.malus = b.m.malus; },
    tick: () => { if (!o) return; b.watch(o, 10); if (--t > 0) return; t = 5; const d = b.far(o); if (!(d <= 9)) { b.moveToward(foot(o), 1); return; } b.path = null; const l = env.mind(o).look; if (d <= 3 || l[0] === e.x && l[1] === e.y && l[2] === e.z) b.moveTo([Math.floor(e.x - (o.x - e.x)), Math.floor(e.y), Math.floor(e.z - (o.z - e.z))], 1); },
  });
}
/** LandOnOwnersShoulderGoal: задел хозяина — сел ему на плечо; слетел — 5 секунд не садится */
function shoulder(b: Brain, prio: number) {
  const { e, env } = b, from = e.tickCount, can = () => !!e.tame && !e.sit && e.tickCount - from > 100 && !!env.player();
  b.goal(prio, 0, { can, go: can, tick: () => { const a = box(e); if (!e.pose && !e.leash && env.touches(a)) env.perch(e); } });
}
const COPY = /^(breeze|piglin|piglin_brute|hoglin|zoglin|shulker|witch|evoker|vex|blaze|phantom|bogged|creeper|drowned|(elder_)?guardian|endermite|ghast|husk|magma_cube|parched|pillager|ravager|vindicator|silverfish|skeleton|slime|(cave_)?spider|stray|wither_skeleton|zombie|zombie_villager)$/;
const SKINS = ['red_blue', 'blue', 'green', 'yellow_blue', 'grey'];

export const parrot: Kind = {
  ...animal, w: .5, h: .9, eye: f32(.54), hp: 6, speed: WALK, hit: 3, noFall: true, tame: true, nav: 'fly', loot: [drop('feather', 1, 2)], malus: { ...animal.malus, [PT.NEAR_FIRE]: -1, [PT.FIRE]: -1, [PT.COCOA]: -1 },
  goals: b => { panic(b, 1.25, keepOwner(b)); float(b); watch(b, 1, 8); sit(b, 2); followOwner(b, 2, 1, 5); wander(b, 2); shoulder(b, 3); tail(b, 3); },
  steer: b => { // FlyingMoveControl
    const { e } = b; if (b.op !== 'move') { b.light = false; b.yya = b.zza = 0; return; } b.op = 'wait'; b.light = true; const x = b.want[0] - e.x, y = b.want[1] - e.y, z = b.want[2] - e.z; if (x * x + y * y + z * z < f32(2.5000003e-7)) { b.yya = b.zza = 0; return; }
    let r = f32(e.rot + clamp(wrap(f32(yawTo(x, z) - e.rot)), 90)); if (r < 0) r = f32(r + 360); else if (r > 360) r = f32(r - 360); e.rot = r; const v = f32(b.wantSpeed * (e.onGround ? WALK : FLY)), h = Math.sqrt(x * x + z * z); b.setSpeed(v);
    if (Math.abs(y) > f32(1e-5) || Math.abs(h) > f32(1e-5)) { let p = f32(e.pitch + clamp(wrap(f32(f32(-(atan2(y, h) * DEG)) - e.pitch)), 10)); if (p < 0) p = f32(p + 360); else if (p > 360) p = f32(p - 360); e.pitch = p; b.yya = y > 0 ? v : -v; }
  },
  live: (w, e, b) => { // calculateFlapping, imitateNearbyMobs
    const s = S(b), R = w.env.random; s.wings = Math.max(0, Math.min(1, s.wings + (e.onGround ? -.3 : 1.2))); if (!e.onGround && e.vy < 0) e.vy *= .6;
    s.flown += Math.hypot(e.x - e.xo, e.y - e.yo, e.z - e.zo) * .6; if (!e.onGround && s.flown > s.next) { s.next = s.flown + s.wings / 2; w.env.sound(e, 'entity.parrot.fly', .15, 1); }
    if (e.hp > 0 && Math.floor(R() * 400) === 0 && R() < .5) { const l = b.env.kin(e, 20, 20, COPY); if (l.length) w.env.sound(e, 'entity.parrot.imitate.' + l[Math.floor(R() * l.length)].type.replace('cave_', ''), .7, 1 + (R() - R()) * .2); }
  },
  use: (w, e, item, b) => {
    if (!e.tame && /^(wheat|melon|pumpkin|beetroot|torchflower)_seeds$|^pitcher_pod$/.test(item)) { w.env.sound(e, 'entity.parrot.eat', 1, shaky(b.rnd)); if (b.rnd.int(10) === 0) { e.tame = true; w.env.hearts(e, 7); } else w.env.smoke(e); return 'fed'; }
    if (item === 'cookie') { w.hurt(e, 1e6, { player: true, by: -1 }); return 'fed'; } if (e.tame && e.onGround) { e.sit = !e.sit; return 'sit'; } return null;
  },
  hurt: (e, _by, _b, harm) => { e.sit = false; return harm(); }, hatch: (w, e) => { e.skin = SKINS[Math.floor(w.env.random() * 5)]; }, coat: e => `${e.skin ?? 'red_blue'}:${e.tame ? 'tame' : ''}`,
};

// Дельфин (Dolphin): выпрыгивает из воды, играет с предметами, плывёт рядом с игроком и ускоряет его; без воды сохнет, под водой раз в 4 минуты дышит.
// ponytail: к сокровищам не ведёт (построек игры в мире нет), за лодкой не плывёт (лодок нет)
import { f32, move, moveRelative, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { fluidOf } from '../../world/fluid.ts';
import { FLAG, info } from '../../world/game.ts';
import { drop, type Kind, type Mob } from '../mob.ts';
import { JUMP, LOOK, MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2, clamp, towards, turnTo, wrap, yawTo } from '../ai/angles.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { paddle } from '../ai/goal/move.ts';
import { avenge } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';

const D = f32(Math.PI / 180), FAST = f32(1.2), LUNGS = 4800, DAMP = 2400, FISH = /^(cod|cooked_cod|salmon|cooked_salmon|tropical_fish|pufferfish)$/;
const S = state(() => ({ /** влажность: кончится — сохнет; дали рыбу */ damp: DAMP, fed: false }));
const sea = (b: Brain, x: number, y: number, z: number) => fluidOf(b.env.get(x, y, z) ?? undefined)?.t === 'water';
/** Direction.fromYRot */
const ahead = (e: Mob) => [[0, 1], [-1, 0], [0, -1], [1, 0]][Math.floor(e.rot / 90 + .5) & 3];

/** BreathAirGoal: воздух кончается — вверх, к ближайшей пустой клетке */
function breathe(b: Brain) {
  const { e, env } = b, can = () => e.air < 140;
  const up = () => {
    const c = b.cell(); let to: number[] | null = null;
    for (const [x, z] of [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]]) { for (let y = 0; y <= 8 && !to; y++) { const p = [c[0] + x, c[1] + y, c[2] + z], s = env.get(p[0], p[1], p[2]) ?? undefined; if (!s || !fluidOf(s) && !((info(s)?.flags ?? 0) & FLAG.collisionFull) || /^minecraft:bubble_column\b/.test(s)) to = p; } if (to) break; }
    to ??= [Math.floor(e.x), Math.floor(e.y + 8), Math.floor(e.z)]; b.moveTo([to[0], to[1] + 1, to[2]], 1);
  };
  b.goal(0, MOVE | LOOK, { firm: true, can, go: can, start: () => { b.path = null; up(); }, tick: () => { up(); moveRelative(e, b.xxa, b.yya, b.zza, f32(.02)); move(e, env.get, env.minY, .08); } });
}
/** TryFindLiquidGoal: на берегу — к воде рядом */
function shore(b: Brain) {
  const { e } = b, can = () => e.onGround && !sea(b, ...b.cell() as [number, number, number]);
  b.goal(0, 0, { can, go: can, start: () => {
    const lo = [e.x - 2, e.y - 2, e.z - 2].map(Math.floor), hi = [Math.floor(e.x + 2), Math.floor(e.y), Math.floor(e.z + 2)];
    for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) if (sea(b, x, y, z)) return b.aimAt([x, y, z], 1);
  } });
}
/** DolphinSwimWithPlayerGoal: игрок плывёт рядом — плывёт с ним и даёт «Милость дельфина» */
function escort(b: Brain, prio: number) {
  const { env } = b, swimmer = (d: number) => { const p = env.swims() ? env.player() : null; return p && b.far(p) < d * d ? p : null; };
  b.goal(prio, MOVE | LOOK, {
    can: () => !!swimmer(10) && b.foe !== -1, go: () => !!swimmer(16), start: () => env.bless('dolphins_grace', 100), stop: () => { b.path = null; },
    tick: () => { const p = swimmer(16); if (!p) return; b.watch(p, 21, 1); if (b.far(p) < 6.25) b.path = null; else b.moveToward(foot(p), 4); if (env.random() < 1 / 6) env.bless('dolphins_grace', 100); },
  });
}
/** DolphinJumpGoal: впереди чистая вода и воздух над ней — выпрыгивает дугой */
function leapOut(b: Brain, prio: number) {
  const { e, env } = b; let out = false; const wet = () => sea(b, ...b.cell() as [number, number, number]);
  b.goal(prio, MOVE | JUMP, {
    firm: true,
    can: () => {
      if (b.rnd.int(5) !== 0) return false; const [x, y, z] = b.cell(), [dx, dz] = ahead(e);
      return [0, 1, 4, 5, 6, 7].every(i => { const X = x + dx * i, Z = z + dz * i, s = env.get(X, y, Z); return sea(b, X, y, Z) && !((info(s!)?.flags ?? 0) & FLAG.solid) && !env.get(X, y + 1, Z) && !env.get(X, y + 2, Z); });
    },
    go: () => (!(e.vy * e.vy < f32(.03)) || e.pitch === 0 || !(Math.abs(e.pitch) < 10) || !(e.water > 0)) && !e.onGround,
    start: () => { const [dx, dz] = ahead(e); e.vx += dx * .6; e.vy += .7; e.vz += dz * .6; b.path = null; }, stop: () => { e.pitch = 0; },
    tick: () => {
      const was = out; if (!was) out = wet(); if (out && !was) env.sound(e, 'entity.dolphin.jump', 1, 1);
      if (e.vy * e.vy < f32(.03) && e.pitch !== 0) e.pitch = f32(e.pitch + f32(f32(.2) * wrap(f32(0 - e.pitch)))); else if (Math.sqrt(e.vx * e.vx + e.vy * e.vy + e.vz * e.vz) > f32(1e-5)) e.pitch = f32(Math.atan2(-e.vy, Math.sqrt(e.vx * e.vx + e.vz * e.vz)) * DEG);
    },
  });
}
/** MoveToItemGoal, PlayWithItemsGoal: подбирает брошенное в воду и подкидывает */
function toys(b: Brain) {
  const { e, env, rnd: r } = b; let rest = 0;
  const near = () => env.loose(e, 8, 8).filter(i => sea(b, Math.floor(i.x), Math.floor(i.y), Math.floor(i.z))), go = (i: Ent) => b.moveToward(foot(i), FAST);
  const spit = () => {
    if (!e.mouth) return false; const a = f32(r.float() * f32(Math.PI * 2)), k = f32(f32(.02) * r.float()), y = f32(e.rot * D), p = f32(e.pitch * D), P = f32(.3);
    env.toss(e.mouth, [e.x, e.y + b.eye - P, e.z], 40, [P * -msin(y) * mcos(p) + mcos(a) * k, P * msin(p) * 1.5, P * mcos(y) * mcos(p) + msin(a) * k]); e.mouth = undefined; return true;
  };
  b.goal(7, MOVE, { can: () => rest <= e.tickCount && near().length > 0, go: () => rest <= e.tickCount && near().length > 0, stop: () => { if (spit()) rest = e.tickCount + r.int(100); }, start: () => { const i = near()[0]; if (i) { go(i); env.sound(e, 'entity.dolphin.play', 1, 1); } rest = 0; }, tick: () => { const i = near()[0]; if (i) go(i); } });
  b.goal(8, 0, { can: () => !!e.mouth, go: () => !!e.mouth, stop: spit, tick: spit });
}
/** SmoothSwimmingMoveControl: в воде поворачивает плавно и плывёт, куда смотрит */
function steer(b: Brain) {
  const { e } = b; if (e.water > 0) e.vy += .005; if (b.op !== 'move' || b.done()) { b.setSpeed(0); b.xxa = b.yya = 0; return; }
  const x = b.want[0] - e.x, y = b.want[1] - e.y, z = b.want[2] - e.z; if (x * x + y * y + z * z < f32(2.5000003e-7)) { b.zza = 0; return; }
  const to = yawTo(x, z); e.rot = e.yaw = e.head = turnTo(e.rot, to, 10); const v = f32(b.wantSpeed * FAST);
  if (!(e.water > 0)) { b.setSpeed(f32(f32(v * f32(.1)) * f32(1 - Math.max(0, Math.min(1, f32(f32(Math.abs(wrap(f32(e.rot - to))) - 10) / 50)))))); return; }
  b.setSpeed(f32(v * f32(.02))); const h = Math.sqrt(x * x + z * z); if (Math.abs(y) > f32(1e-5) || Math.abs(h) > f32(1e-5)) e.pitch = towards(e.pitch, clamp(wrap(f32(-f32(atan2(y, h) * DEG))), 85), 5);
  const p = f32(e.pitch * D); b.zza = f32(mcos(p) * v); b.yya = f32(-msin(p) * v);
}
/** SmoothSwimmingLookControl: голова и тело — вместе */
function gaze(b: Brain) {
  const { e } = b;
  if (b.lookT > 0) {
    b.lookT--; const x = b.look[0] - e.x, y = b.look[1] - (e.y + b.eye), z = b.look[2] - e.z, h = Math.sqrt(x * x + z * z), eps = f32(1e-5);
    if (Math.abs(z) > eps || Math.abs(x) > eps) e.head = towards(e.head, f32(yawTo(x, z) + 20), b.lookSpeed); if (Math.abs(y) > eps || Math.abs(h) > eps) e.pitch = towards(e.pitch, f32(f32(-(atan2(y, h) * DEG)) + 10), b.lookPitch);
  } else { if (b.done()) e.pitch = towards(e.pitch, 0, 5); e.head = towards(e.head, e.yaw, b.lookSpeed); }
  const d = wrap(f32(e.head - e.yaw)); if (d < -10) e.yaw = f32(e.yaw - 4); else if (d > 10) e.yaw = f32(e.yaw + 4);
}
export const dolphin: Kind = {
  w: f32(.9), h: f32(.6), eye: f32(.3), baby: [f32(f32(.9) * f32(.65)), f32(f32(.6) * f32(.65)), .09375], hp: 10, quiet: 120, xp: 'animal', loot: [drop('cod', 0, 1)], speed: FAST, hit: 3, swing: 'dolphin.attack', swims: false, lungs: LUNGS, steady: true,
  nav: 'swim', breach: true, neck: 1, nod: 1, malus: { [PT.WATER]: 0 }, value: () => 0, food: FISH, steer, gaze, spares: e => e.age < 0,
  goals: b => {
    const s = S(b); breathe(b); shore(b); b.goal(1, MOVE | LOOK, { firm: true, can: () => s.fed && b.e.air >= 100, go: () => false, start: () => { b.path = null; }, stop: () => { s.fed = false; } }); // DolphinSwimToTreasureGoal: сокровища нет
    escort(b, 2); paddle(b, 4, 5); idle(b, 4); watch(b, 5, 6); leapOut(b, 5); melee(b, 6, { always: true, speed: FAST }); toys(b); avenge(b, 1, true);
  },
  live: (w, e) => { if (e.hp <= 0 || e.mouth) return; const i = w.env.loose(e, 1, 0)[0]; if (i) { e.mouth = w.env.grab(e, i); w.changed.add(e); } },
  tick: (w, e, b) => {
    const s = S(b), r = b.rnd; if (w.rained(e)) { s.damp = DAMP; return; } if (--s.damp <= 0) w.hurt(e, 1, { fall: true });
    if (e.onGround) { const q = () => f32(f32(f32(r.float() * 2) - 1) * f32(.2)); e.vx += q(); e.vy += .5; e.vz += q(); e.rot = f32(r.float() * 360); e.onGround = false; }
  },
  use: (w, e, item, b) => { if (!FISH.test(item)) return; w.env.sound(e, 'entity.dolphin.eat', 1, 1); if (e.age < 0) w.ageUp(e, Math.trunc(f32(Math.trunc(-e.age / 20) * f32(.1))), true); else S(b).fed = true; return 'fed'; },
  child: () => ({}), dies: (w, e) => { if (e.mouth) { w.env.toss(e.mouth, [e.x, e.y, e.z], 10); e.mouth = undefined; } }, sound: (e, _b, what) => 'dolphin.' + (what === 'ambient' && e.water > 0 ? 'ambient_water' : what), coat: e => e.mouth ?? '',
};

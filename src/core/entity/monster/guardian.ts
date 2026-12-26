// Страж (Guardian) и древний страж (ElderGuardian): плавают толчками, держат цель лучом и бьют; стоящий на месте колется. Древний раз в минуту насылает усталость.
// ponytail: призрак древнего стража на весь экран не показан, только звук; храмов в мире нет — дом древнего там, где он появился
import { f32, type Ent } from '../base.ts';
import { drop, monster, type Kind, type Mob } from '../mob.ts';
import { LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2, turnTo } from '../ai/angles.ts';
import { idle, watch, watchMob } from '../ai/goal/look.ts';
import { find, keep, type Memo } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';
import { fluidOf } from '../../world/fluid.ts';

const S = state(() => ({ /** плывёт (isMoving); в кого луч; толкнули — поплывёт сразу (RandomStrollGoal.trigger) */ goes: false, beam: null as number | null, nudged: false }));
const isElder = (b: Brain) => b.e.type === 'elder_guardian', AREA = 16;
/** GuardianAttackGoal: полсекунды целится, потом луч 4 секунды (у древнего 3) — и удар; ближе 3 блоков бросает */
function attack(b: Brain, prio: number) {
  const s = S(b), { e, env } = b, elder = isElder(b), long = elder ? 60 : 80; let time = 0;
  b.goal(prio, MOVE | LOOK, {
    every: true, can: () => !!b.enemy(), go: () => { const t = b.enemy(); return !!t && (elder || b.far(t) > 9); },
    start: () => { time = -10; b.path = null; b.watch(b.enemy()!, 90, 90); }, stop: () => { s.beam = null; b.foe = null; s.nudged = true; },
    tick: () => {
      const t = b.enemy(); if (!t) return; b.path = null; b.watch(t, 90, 90); if (!b.see(t)) { b.foe = null; return; }
      if (++time === 0) { s.beam = b.foe; env.sound(e, 'entity.guardian.attack', 1, 1); }
      else if (time >= long) { env.zap(e, t, 1 + (env.diff() === 3 ? 2 : 0) + (elder ? 2 : 0)); env.strike(e, t); b.foe = null; }
    },
  });
}
/** RandomStrollGoal с trigger: толкнули — плывёт, не дожидаясь случая */
function drift(b: Brain, prio: number, odds: number) {
  const s = S(b); let to: number[] | null = null;
  b.goal(prio, MOVE | LOOK, { can: () => { if (!s.nudged && (b.noAction >= 100 || b.rnd.int(odds) !== 0) || !(to = b.anywhere(10, 7))) return false; s.nudged = false; return true; }, go: () => !b.done(), start: () => { b.moveTo(to!, 1); }, stop: () => { b.path = null; } });
}
/** MoveTowardsRestrictionGoal: уплыл от дома дальше 16 блоков — назад */
function goHome(b: Brain, prio: number) {
  let to: number[] | null = null; const { e } = b;
  b.goal(prio, MOVE | LOOK, { can: () => { const h = e.mem?.home; return !!h && !b.atHome(b.cell()) && !!(to = b.toward(h[0] + .5 - e.x, h[2] + .5 - e.z, 16, 7)); }, go: () => !b.done(), start: () => { b.moveTo(to!, 1); } });
}
/** GuardianAttackSelector: игрок, спрут, аксолотль — ближайший, но не вплотную */
function hunt(b: Brain, prio: number) {
  const { e, env } = b, st: Memo = { un: 0, lim: 30, id: null }, high = (o: Ent) => (o.x - e.x) ** 2 + (o.y - e.y - b.eye) ** 2 + (o.z - e.z) ** 2; let t: Ent | null = null;
  b.hunt(prio, {
    can: () => {
      if (b.rnd.int(5) !== 0) return false; t = find(b, /^((glow_)?squid|axolotl)$/, o => b.far(o) > 9); const p = env.safe() ? null : env.player(), h = env.eye(), r = b.range * (h > 1 && h < 1.5 ? .8 : 1);
      if (p && b.far(p) > 9 && b.far(p) <= r * r && (!t || high(p) < high(t)) && b.see(p)) t = p; return !!t;
    },
    go: () => keep(b, st), start: () => { b.foe = t!.kind === 'mob' ? t!.id : -1; st.un = 0; }, stop: () => { b.foe = null; },
  });
}
/** GuardianMoveControl: разгоняется плавно и покачивается */
function steer(b: Brain) {
  const { e } = b, s = S(b); if (b.op !== 'move' || b.done()) { b.setSpeed(0); s.goes = false; return; }
  const x = b.want[0] - e.x, y = b.want[1] - e.y, z = b.want[2] - e.z, l = Math.sqrt(x * x + y * y + z * z), n = e.tickCount + e.id; e.rot = e.yaw = turnTo(e.rot, f32(f32(atan2(z, x) * DEG) - 90), 90);
  const to = f32(b.wantSpeed * b.m.speed), v = f32(b.speed + f32(f32(.125) * f32(to - b.speed))), a = f32(e.rot * f32(Math.PI / 180)), push = Math.sin(n * .5) * .05, c = Math.cos(a), q = Math.sin(a); b.setSpeed(v);
  e.vx += push * c; e.vy += Math.sin(n * .75) * .05 * (q + c) * .25 + v * (y / l) * .1; e.vz += push * q;
  const at = [e.x + x / l * 2, e.y + b.eye + y / l / l, e.z + z / l * 2], was = b.lookT > 0 ? b.look : at; b.lookAt(was[0] + .125 * (at[0] - was[0]), was[1] + .125 * (at[1] - was[1]), was[2] + .125 * (at[2] - was[2]), 10, 40); s.goes = true;
}
const fish = (R: () => number) => { const n = R() * 100; return n < 60 ? 'cod' : n < 85 ? 'salmon' : n < 87 ? 'tropical_fish' : 'pufferfish'; };
/** второй бросок добычи: рыба, кристалл или ничего — с весами; редкая рыба — если убил игрок */
const more = (cod: number, all: number) => (w: Parameters<NonNullable<Kind['dies']>>[0], e: Mob) => { const R = w.env.random, n = R() * all; if (n < cod) w.env.drop(e, 0, e.fire! > 0 ? 'cooked_cod' : 'cod', w.more(e, 'cod', 1)); else if (n < cod + 2) w.env.drop(e, 0, 'prismarine_crystals', w.more(e, 'prismarine_crystals', 1)); if (w.env.time() - (e.byPlayer ?? -1e9) < 100 && R() < w.odds(e, '#fish', .025)) w.env.drop(e, 0, fish(R), 1); };
export const guardian: Kind = {
  ...monster, quiet: 160, xp: 10, w: f32(.85), h: f32(.85), eye: f32(.425), hp: 30, speed: .5, hit: 6, swims: false, gills: true, silent: true, nav: 'swim', stroke: f32(.1), malus: { [PT.WATER]: 0 }, nod: 180, loot: [drop('prismarine_shard', 0, 2)],
  steer, sinks: b => !S(b).goes, value: (b, x, y, z) => fluidOf(b.env.get(x, y, z) ?? undefined)?.t === 'water' ? f32(10 + f32(b.shine(x, y, z) - .5)) : undefined,
  goals: b => { attack(b, 4); goHome(b, 5); drift(b, 7, isElder(b) ? 200 : 40); watch(b, 8, 8); watchMob(b, 8, 12, /^(elder_)?guardian$/, f32(.01)); idle(b, 9); hunt(b, 1); },
  wake: (w, e, b) => {
    if (e.hp <= 0) return; const r = b.rnd, k = () => f32(f32(f32(r.float() * 2) - 1) * f32(.4));
    if (!(e.water > 0) && e.onGround) { e.vx += k(); e.vy += .5; e.vz += k(); e.rot = f32(r.float() * 360); e.onGround = false; w.env.sound(e, `entity.${e.type}.flop`, 1, 1); } if (S(b).beam !== null) e.rot = e.head;
  },
  hurt: (e, by, b, harm) => { const s = S(b), who = by.shot || by.blast ? null : by.player ? b.env.player() : (by.by ?? -1) >= 0 ? b.env.find(by.by!) : null; if (!s.goes && by.dir && who) b.env.zap(e, who, 2, true); s.nudged = true; return harm(); },
  dies: more(2, 5), sound: (e, _b, what) => `${e.type}.${what}${e.water > 0 ? '' : '_land'}`, coat: (_e, b) => b && S(b).beam !== null ? String(S(b).beam) : '', act: (_e, b) => S(b).goes ? 512 : 0,
};
export const elder_guardian: Kind = {
  ...guardian, w: f32(1.9975), h: f32(1.9975), eye: f32(.99875), hp: 80, speed: f32(.3), hit: 8, area: AREA, loot: [drop('prismarine_shard', 0, 2), drop('wet_sponge', 1, 1, { player: true }), drop('tide_armor_trim_smithing_template', 1, 1, { chance: .2 })], dies: more(3, 6),
  think: b => { const { e, env } = b; if ((e.tickCount + e.id) % 1200 === 0) { const p = env.safe() ? null : env.player(); if (p && b.far(p) < 2500) env.bless('mining_fatigue', 6000, 2); } (e.mem ??= {}).home ??= b.cell(); },
};

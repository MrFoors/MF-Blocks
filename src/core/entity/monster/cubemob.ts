// Слизень (Slime) и лавовый куб (MagmaCube) — AbstractCubeMob: ходят прыжками без пути, бьют касанием, большой после смерти делится
import { box, f32, type Ent } from '../base.ts';
import { shaky, type Kind, type Mob } from '../mob.ts';
import { JUMP, LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { wrap } from '../ai/angles.ts';
import { player, prey } from '../ai/goal/target.ts';
import type { Mobs } from '../mobs.ts';

export const S = state(() => ({ /** куда повернуться, зол ли (прыгает втрое чаще); тиков до прыжка; стоял ли на земле в прошлом тике; когда ударил */ dir: 0, mad: false, wait: 0, ground: false, hit: -1e9 }));
export const sizeOf = (e: Mob) => e.size ?? 1, tiny = (e: Mob) => sizeOf(e) <= 1;
/** setSize: здоровье — квадрат размера, скорость 0.2 + 0.1 за размер, коробка — во столько же раз больше */
export function setSize(e: Mob, size: number, m: Kind, b?: Brain, dir = 0) {
  if (b) S(b).dir = dir;   e.size = size; e.hp = e.full = m.maxHp!(e); e.speed = f32(f32(.2) + f32(f32(.1) * size)); e.wide = f32(f32(m.baby?.[0] ?? m.w) * size) / 2; e.tall = f32(f32(m.baby?.[1] ?? m.h) * size); if (m.fireproof) e.guard = [size * 3, 0];
}
/** ход (CubeMobMoveControl): поворачивается к выбранной стороне, на земле ждёт и прыгает, в воздухе летит вперёд */
export const steer = (delay: number) => (b: Brain) => {
  const { e } = b, s = S(b), r = b.rnd; let a = f32(e.rot + Math.max(-90, Math.min(90, wrap(f32(s.dir - e.rot))))); if (a < 0) a = f32(a + 360); else if (a > 360) a = f32(a - 360); e.rot = e.head = e.yaw = a;
  if (b.op !== 'move') { b.zza = 0; return; } b.op = 'wait'; const go = () => b.setSpeed(b.wantSpeed * e.speed!);
  if (!e.onGround) return go(); go(); if (s.wait-- > 0) { b.xxa = 0; b.setSpeed(0); return; }
  s.wait = (r.int(20) + 10) * delay; if (s.mad) s.wait = Math.trunc(s.wait / 3); b.jump = true;
  b.env.sound(e, 'entity.' + (e.type === 'slime' || e.type === 'sulfur_cube' ? voice(e, 'jump') : e.type + '.jump'), f32(f32(.4) * sizeOf(e)), f32(shaky(r) * f32(tiny(e) ? 1.4 : .8)));
};
export const go = (b: Brain, speed: number) => { b.op = 'move'; b.wantSpeed = speed; };
/** AbstractCubeMob.registerGoals: всплывает, поворачивает наугад, прыгает */
export function hops(b: Brain) {
  const { e, rnd: r } = b, s = S(b), wet = () => e.water > 0 || e.lava > 0; let turn = 0, to = 0;
  b.goal(1, JUMP | MOVE, { every: true, can: wet, go: wet, tick: () => { if (r.float() < f32(.8)) b.jump = true; go(b, 1.2); } }); // CubeMobFloatGoal
  const free = () => !b.enemy() && (e.onGround || wet());
  b.goal(4, LOOK, { can: free, go: free, tick: () => { if (--turn <= 0) { turn = Math.ceil((40 + r.int(60)) / 2); to = r.int(360); } s.dir = to; s.mad = false; } }); // CubeMobRandomDirectionGoal
  b.goal(5, JUMP | MOVE, { can: () => e.aboard === undefined, go: () => e.aboard === undefined, tick: () => go(b, 1) }); // CubeMobKeepOnJumpingGoal
}
function goals(b: Brain) {
  const { e } = b, s = S(b); let tired = 0; hops(b);
  b.goal(2, LOOK, { every: true, can: () => !!b.enemy(), start: () => { tired = 150; }, go: () => !!b.enemy() && --tired > 0, tick: () => { const t = b.enemy(); if (t) b.face(t, 10); s.dir = e.rot; s.mad = harms(e); } }); // CubeMobAttackGoal
  player(b, 1, undefined, () => { const p = b.env.player(); return !!p && Math.abs(p.y - e.y) <= 4; }); prey(b, 3, /^iron_golem$/);
}
const harms = (e: Mob) => e.type === 'magma_cube' || !tiny(e) && e.type !== 'sulfur_cube';
/** голос: у маленького серного — своё имя, у остальных — «_small» */
export const voice = (e: Mob, what: string) => e.type === 'sulfur_cube' ? `${tiny(e) ? 'small_' : ''}sulfur_cube.${what}` : `${e.type}.${what}${tiny(e) ? '_small' : ''}`;
/** конец тика (AbstractCubeMob.tick): шлёпнулся — звук и капли (их случайное); коснулся игрока (playerTouch) — ранит */
export function tick(w: Mobs, e: Mob, b: Brain) {
  const s = S(b), r = b.rnd, p = w.env.player();
  if (e.onGround && !s.ground) {
    for (let i = 0, n = f32(f32(e.wide! * 2) * 2) * 16; i < n; i++) { r.float(); r.float(); }
    w.env.sound(e, 'entity.' + voice(e, e.grip ? 'bounce' : 'squish'), f32(f32(.4) * sizeOf(e)), f32(shaky(r) / f32(.8)));
  }
  s.ground = e.onGround; if (!p || e.hp <= 0 || !harms(e) || w.env.safe() || w.env.time() - s.hit < 10) return; const a = box(e);
  if (w.env.touches([a[0] - 1, a[1] - .5, a[2] - 1, a[3] + 1, a[4] + .5, a[5] + 1]) && b.near(p) && b.see(p)) { s.hit = w.env.time(); w.env.strike(e, p); w.env.sound(e, 'entity.slime.attack', 1, shaky(r)); }
}
/** AbstractCubeMob.push: толкнул железный голем — ранит его */
function bumped(w: Mobs, e: Mob, by: Ent, b: Brain) { if (e.hp > 0 && harms(e) && b.near(by) && b.see(by) && w.hurt(by as Mob, w.kind(e).power!(e, b), { dir: [e.x - by.x, e.z - by.z], by: e.id })) w.env.sound(e, 'entity.slime.attack', 1, shaky(b.rnd)); }
/** умер большим (remove): 2–4 вдвое меньших */
export function split(w: Mobs, e: Mob, b: Brain, count = () => 2 + b.rnd.int(3)) {
  const size = sizeOf(e); if (size <= 1 || e.hp > 0) return; const r = b.rnd, d = f32(f32(e.wide! * 2) / 2);
  for (let i = 0, n = count(); i < n; i++) { const c = w.born(e.type, e.x + f32((i % 2 - .5) * d), e.y + .5, e.z + f32((Math.trunc(i / 2) - .5) * d)); c.yaw = size > 3 ? c.head : 0; S(w.brain(c)).dir = f32(f32(180 * c.head) / f32(Math.PI)); c.rot = f32(r.float() * 360); if (w.kind(e).baby) w.setAge(c, -24000); setSize(c, Math.trunc(size / 2), w.kind(e)); }
}
export const cube: Kind = {
  w: .52, h: .52, eye: .325, hp: 1, quiet: 80, mute: true, swims: true, speed: f32(.3), loot: [], xp: sizeOf, vol: 1, goals, steer: steer(1), tick, bumped, gone: split, power: sizeOf,
  scale: sizeOf, hatch: (w, e) => { setSize(e, 1 << Math.floor(w.env.random() * 3), w.kind(e)); S(w.brain(e)).dir = w.env.random() * 360; }, maxHp: e => sizeOf(e) ** 2, coat: e => String(sizeOf(e)),
  sound: (e, _b, what) => voice(e, what), loud: e => f32(f32(.4) * sizeOf(e)), tone: (e, r) => f32(shaky(r) * f32(tiny(e) ? 1.4 : .8)),
};
const spill = (w: Mobs, e: Mob, id: string, lo: number, hi: number) => { const n = w.more(e, id, lo + Math.floor(w.env.random() * (hi - lo + 1))); if (n > 0) w.env.drop(e, 0, id, n); };
/** добила лягушка (killedByFrog): её окрас */
const frogged = (w: Mobs, e: Mob) => { const id = w.brain(e).hurtBy?.id ?? -1, o = id < 0 ? null : w.env.list.find(q => q.id === id) as Mob | undefined; return o?.type === 'frog' ? o.skin ?? 'temperate' : ''; }, LIGHT: Record<string, string> = { warm: 'pearlescent', cold: 'verdant', temperate: 'ochre' };
/** местная сложность для размера из яйца — как в новом мире: без добавки */
export const slime: Kind = { ...cube, dies: (w, e) => { const f = frogged(w, e); if (tiny(e)) spill(w, e, 'slime_ball', f ? 1 : 0, f ? 1 : 2); } };
export const magma_cube: Kind = {
  ...cube, fireproof: true, noFall: true, steer: steer(4), power: e => sizeOf(e) + 2, dies: (w, e) => { const f = frogged(w, e); if (f) spill(w, e, LIGHT[f] + '_froglight', 1, 1); else if (!tiny(e)) spill(w, e, 'magma_cream', -2, 1); },
  hop: (e, lava) => lava ? { set: f32(f32(.22) + f32(sizeOf(e) * f32(.05))) } : { add: f32(sizeOf(e) * f32(.1)) },
};

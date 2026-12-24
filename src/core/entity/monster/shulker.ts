// Шалкер (Shulker): сидит на блоке, приоткрывается, стреляет самонаводящимися пулями; закрытый почти неуязвим, раненый перемещается; пуля попала в шалкера — может появиться ещё один.
// ponytail: открываясь, не сдвигает того, кто на нём стоит; яйцом — без цвета
import { box, boxesNear, f32, nm, secTouch } from '../base.ts';
import { info } from '../../world/game.ts';
import { msin } from '../../mth.ts';
import { drop, type Kind, type Mob } from '../mob.ts';
import { LOOK, MOVE, type Brain } from '../ai/brain.ts';
import { atan2, towards } from '../ai/angles.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { avenge, player } from '../ai/goal/target.ts';

/** Direction по порядку; противоположная — номер ^ 1 */
export const DIRS = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
const shell = (e: Mob) => e.shell ??= { face: 0, open: 0, peek: 0 }, closed = (e: Mob) => shell(e).open === 0, axis = (e: Mob) => [1, 2, 0][shell(e).face >> 1];
/** getProgressAabb: коробка открытого на k (0…1) в стороне d */
const hull = (d: number[], k: number) => [-.5 + Math.min(0, d[0] * k), Math.min(0, d[1] * k), -.5 + Math.min(0, d[2] * k), .5 + Math.max(0, d[0] * k), 1 + Math.max(0, d[1] * k), .5 + Math.max(0, d[2] * k)];
/** getPhysicalPeek; размер — под открытую крышку */
function fit(e: Mob) { const s = shell(e); e.hull = hull(DIRS[s.face ^ 1], f32(.5 - f32(msin(f32(f32(.5 + s.peek) * f32(Math.PI))) * .5))); }
/** setRawPeekAmount: закрыт — броня 20 */
function open(b: Brain, n: number) { shell(b.e).open = n; b.e.guard = n ? undefined : [20, 0]; b.env.sound(b.e, 'entity.shulker.' + (n ? 'open' : 'close'), 1, 1); }
/** Level.noCollision: ни блоков, ни других шалкеров */
function free(b: Brain, a: number[], own = true) {
  const hit = (q: number[]) => [0, 1, 2].every(i => q[i] < a[i + 3] && q[i + 3] > a[i]); a = a.map((v, i) => i < 3 ? v + 1e-6 : v - 1e-6);
  return !boxesNear(b.env.get, b.env.minY, a, [0, 0, 0]).some(hit) && ![...b.env.shells].some(o => !(own && o === b.e) && o.hp > 0 && !o.removed && hit(box(o)));
}
/** entityCanStandOnFace: у блока с этой стороны вся грань твёрдая */
export function firm(b: { env: { get: Brain['env']['get'], minY: number } }, c: number[], face: number) {
  if (c[1] < b.env.minY) return true; const s = b.env.get(c[0], c[1], c[2]), l = (s ? info(s) : null)?.collision ?? [], d = DIRS[face], ax = d.findIndex(v => v), at = ax + (d[ax] > 0 ? 3 : 0);
  return l.some(q => Math.abs(q[at] - d[ax] * .5) < 1e-7 && [0, 1, 2].every(i => i === ax || q[i] <= -.5 + 1e-7 && q[i + 3] >= .5 - 1e-7));
}
/** canStayAt */
function holds(b: Brain, c: number[], face: number) {
  if (b.env.get(c[0], c[1], c[2])) return false; const d = DIRS[face]; if (!firm(b, c.map((v, i) => v + d[i]), face ^ 1)) return false;
  return free(b, hull(DIRS[face ^ 1], 1).map((v, i) => v + c[i % 3] + (i % 3 === 1 ? 0 : .5)));
}
const surface = (b: Brain, c: number[]) => DIRS.findIndex((_d, i) => holds(b, c, i));
/** teleportSomewhere: 5 попыток в 8 блоках */
function hop(b: Brain) {
  const { e, env, rnd: r } = b, from = b.cell(); if (e.hp <= 0) return false;
  for (let i = 0; i < 5; i++) {
    const c = [from[0] + r.int(17) - 8, from[1] + r.int(17) - 8, from[2] + r.int(17) - 8]; if (c[1] <= env.minY || env.get(c[0], c[1], c[2]) || !free(b, [...c, c[0] + 1, c[1] + 1, c[2] + 1])) continue;
    const face = surface(b, c); if (face < 0 || nm(env.get(...c.map((v, k) => v + DIRS[face][k]) as [number, number, number])) === 'bedrock') continue;
    shell(e).face = face; env.sound(e, 'entity.shulker.teleport', 1, 1); e.x = e.xo = c[0] + .5; e.y = e.yo = c[1]; e.z = e.zo = c[2] + .5; secTouch(e); shell(e).open = 0; b.foe = null; fit(e); env.blink(from, c); return true;
  }
  return false;
}
/** ShulkerAttackGoal: раз в 1–5,5 секунды — пуля */
function shoot(b: Brain) {
  const { e, env, rnd: r } = b; let wait = 0; const can = () => !!b.enemy() && env.diff() > 0;
  b.goal(4, MOVE | LOOK, {
    every: true, can, go: can, start: () => { wait = 20; open(b, 100); }, stop: () => open(b, 0),
    tick: () => {
      wait--; const t = b.enemy(); if (!t) return; b.watch(t, 180, 180); if (!(b.far(t) < 400)) { b.foe = null; return; } if (wait > 0) return;
      wait = 20 + r.int(10) * 10; env.bullet(e, t, axis(e)); env.sound(e, 'entity.shulker.shoot', 2, f32(f32(f32(r.float() - r.float()) * f32(.2)) + 1));
    },
  });
}
/** ShulkerPeekGoal: приоткрылся и выглядывает 1–3 секунды */
function peep(b: Brain) {
  let t = 0; const calm = () => !b.enemy();
  b.goal(7, 0, { can: () => calm() && b.rnd.int(20) === 0 && holds(b, b.cell(), shell(b.e).face), go: () => calm() && t > 0, start: () => { t = Math.ceil(20 * (1 + b.rnd.int(3)) / 2); open(b, 30); }, stop: () => { if (calm()) open(b, 0); }, tick: () => { t--; } });
}
/** ShulkerLookControl: голова крутится вокруг своей оси, куда бы он ни был прицеплен */
function gaze(b: Brain) {
  const { e } = b; if (b.lookT <= 0) { e.head = towards(e.head, e.yaw, 10); return; } b.lookT--;
  const n = DIRS[shell(e).face ^ 1], side = n[1] ? [1, 0, 0] : [n[2], 0, -n[0]], ahead = n[1] ? [0, 0, n[1]] : [0, -1, 0], d = [b.look[0] - e.x, b.look[1] - (e.y + b.eye), b.look[2] - e.z].map(f32), dot = (q: number[]) => f32(q[0] * d[0] + q[1] * d[1] + q[2] * d[2]), x = dot(side), z = dot(ahead);
  if (Math.abs(x) > f32(1e-5) || Math.abs(z) > f32(1e-5)) e.head = towards(e.head, f32(atan2(-x, z) * 180 / f32(Math.PI)), b.lookSpeed); e.pitch = towards(e.pitch, 0, b.lookPitch);
}
export const shulker: Kind = {
  w: 1, h: 1, eye: .5, hp: 30, xp: 5, speed: f32(.7), quiet: 120, swims: false, noFall: true, silent: true, fireproof: true, solid: true, heavy: 1, loot: [drop('shulker_shell', 1, 1, { chance: .5 })], bane: { id: 'levitation', ticks: [200, 200, 200, 200] },
  goals: b => { watch(b, 1, 8, undefined, f32(.02), true); shoot(b); peep(b); idle(b, 8); avenge(b, 1, true, undefined, /^shulker$/); player(b, 2); },
  begin: (_w, e) => { if (!e.hull) fit(e); }, scale: e => e.shell && !e.shell.face && e.shell.peek > 0 ? f32(1 + e.shell.peek) : 1, gaze, turn: () => {}, value: () => 0,
  tick: (w, e, b) => { // Shulker.tick
    const c = b.cell(), s = shell(e); if (!holds(b, c, s.face)) { const f = surface(b, c); if (f >= 0) { s.face = f; fit(e); } else hop(b); }
    const want = f32(s.open * f32(.01)); if (s.peek === want) return; s.peek = s.peek > want ? Math.max(f32(s.peek - f32(.05)), want) : Math.min(f32(s.peek + f32(.05)), want); fit(e); w.changed.add(e);
  },
  hurt: (e, by, b, harm) => {
    if (closed(e) && by.arrow) return false; if (!harm()) return false;
    if (e.hp < 15 && b.rnd.int(4) === 0) hop(b); else if (by.bullet && !closed(e)) { // hitByShulkerBullet
      const at = [e.x, e.y, e.z], a = box(e); if (!hop(b)) return true; const near = [...b.env.shells].filter(o => o.hp > 0 && !o.removed && box(o).every((v, i) => i < 3 ? v < a[i + 3] + 8 : v > a[i - 3] - 8)).length;
      if (!(b.env.random() < (near - 1) / 5)) b.env.born('shulker', at[0], at[1], at[2]).skin = e.skin;
    }
    return true;
  },
  sound: (e, _b, what) => what === 'ambient' && closed(e) ? '' : 'shulker.' + (what === 'hurt' && closed(e) ? 'hurt_closed' : what), coat: e => `${e.skin ?? ''}:${shell(e).face}:${shell(e).open}`,
  hatch: (_w, e) => { e.yaw = e.rot = e.head = 0; },
};

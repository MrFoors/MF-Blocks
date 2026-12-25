// Счастливый гаст (HappyGhast) и гастёнок (HappyGhastAi): взрослый парит, как обычный гаст, но осторожно – не залетает в воду, лаву и огонь; летит за снежком. В упряжи (любого цвета) на нём летают:
// вперёд – куда смотрит игрок, прыжок – вверх. Игрок встал сверху – замирает, на нём стоят. Гастёнок – ум с памятью: летает за игроком и взрослыми животными; вырастает из высушенного гаста в воде (block/driedGhast.ts)
// ponytail: места на четверых нет (игрок один), поводка (и верёвок с грузом) нет, лечение в облаках не считается
import { blocksBetween, box, f32, sweptHits, type Ent } from '../base.ts';
import { info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { mcos, msin } from '../../mth.ts';
import { nm } from '../base.ts';
import { animal, type Kind, type Mob } from '../mob.ts';
import { JUMP, LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2, wrap } from '../ai/angles.ts';
import { gate, mindOf, once, type Plan } from '../ai/mind.ts';
import { friends, hurt, living, prey, tempting } from '../ai/sensor.ts';
import { born, think } from '../monster/hoglin.ts';
import { countdown, followAdult, panic, tempted } from '../ai/behavior/animal.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { flutter, swim, walkOut } from '../ai/behavior/walk.ts';
import { glide } from '../ai/goal/fly.ts';

const S = state(() => ({ /** через сколько тиков толкнётся */ wait: 0, /** сколько ещё не двигается: на нём стоят */ still: 0, /** последняя рана */ blow: null as { at: number, scary: boolean } | null }));
const FLY = .05, THRUST = f32(f32(f32(FLY) * 5) / 3), KID = f32(.2375), NOPE = /^(sweet_berry_bush|cactus|wither_rose|magma_block|fire|pointed_dripstone|sulfur_spike)$/, LURE = /^(snowball|\w+_harness)$/, D = f32(Math.PI / 180);
const grown = (b: Brain) => b.e.age >= 0, steered = (b: Brain) => !!b.e.rider && !!b.e.barding && !(S(b).still > 0);

// ─── взрослый ───
/** RandomFloatAroundGoal: точка в 16 блоках, недалеко от дома и чтобы рядом (16 клеток) что-то было */
function wander(b: Brain, prio: number) {
  const { e, env, rnd: r } = b, k = () => f32(f32(f32(r.float() * 2) - 1) * 16), any = () => [e.x + k(), e.y + k(), e.z + k()], air = (x: number, y: number, z: number) => y < env.minY || !env.get(x, y, z);
  const good = (p: number[]) => { const c = p.map(Math.floor); if (!air(c[0], c[1], c[2])) return false; for (const [x, y, z] of [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]) for (let i = 1; i < 16; i++) if (!air(c[0] + x * i, c[1] + y * i, c[2] + z * i)) return true; return false; };
  b.goal(prio, MOVE, {
    can: () => { if (!grown(b) || steered(b)) return false; if (b.op !== 'move') return true; const d = (b.want[0] - e.x) ** 2 + (b.want[1] - e.y) ** 2 + (b.want[2] - e.z) ** 2; return d < 1 || d > 3600; }, go: () => false,
    start: () => {
      let to: number[] | null = null; for (let i = 0; i < 64; i++) { const p = any(); to = b.inYard(p) ? p : null; if (to && good(to)) return b.aimAt(to, 1); } to ??= any();
      const [x, y, z] = to.map(Math.floor); let top = env.minY; for (let q = env.minY + 256; q > env.minY; q--) { const s = env.get(x, q - 1, z); if (s && (info(s)?.collision.length || fluidOf(s))) { top = q; break; } } // MOTION_BLOCKING
      if (top < y && top > env.minY) to = [to[0], e.y - Math.abs(e.y - to[1]), to[2]]; b.aimAt(to, 1);
    },
  });
}
/** TemptGoal.ForNonPathfinders: за снежком; без упряжи — и за упряжью */
function lured(b: Brain, prio: number) {
  const { e, env } = b; let rest = 0, p: Ent | null = null;
  const can = () => { if (!grown(b)) return false; if (rest > 0) { rest--; return false; } const q = env.player(); p = q && b.far(q) < 256 && env.hold().some(i => e.barding ? i === 'snowball' : LURE.test(i)) ? q : null; return !!p; };
  b.goal(prio, MOVE | LOOK, {
    can, go: can, stop: () => { p = null; b.op = 'wait'; rest = 50; },
    tick: () => { if (!p) return; b.lookAt(p.x, b.eyesOf(p), p.z); if (b.far(p) < 49) { b.op = 'wait'; return; } const k = b.rnd.double(); b.aimAt([(p.x - e.x) * k + e.x, (b.eyesOf(p) - e.y) * k + e.y, (p.z - e.z) * k + e.z], 1); },
  });
}
/** GhastMoveControl.canReach (careful): путь свободен, вокруг цели на блок — тоже; воды и лавы избегает, если он не в них */
function clear(b: Brain, d: number[]) {
  const { e, env } = b, a = box(e), to = a.map((v, i) => v + d[i % 3]), from = [e.x, e.y, e.z], end = [e.x + d[0], e.y + d[1], e.z + d[2]], wet = e.water > 0, hot = e.lava > 0, lo = [0, 1, 2].map(i => Math.floor(to[i] - 1)), hi = [3, 4, 5].map(i => Math.floor(to[i] + 1));
  const free = (x: number, y: number, z: number, swept: boolean) => {
    const s = y < env.minY ? null : env.get(x, y, z); if (!s) return y >= env.minY; const l = info(s)?.collision ?? [], hits = (c: number[]) => sweptHits(e, from, end, [x + c[0], y + c[1], z + c[2], x + c[3], y + c[4], z + c[5]]); if (NOPE.test(nm(s))) return false;
    const f = fluidOf(s); if (f && (!swept || hits([0, 0, 0, 1, 1, 1]))) return f.t === 'water' ? swept && wet : swept && hot; return swept ? !l.some(c => hits(c.map(v => v + .5))) : !l.length;
  };
  for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) if (!free(x, y, z, false)) return false;
  return blocksBetween(from, end, to, (x, y, z) => a[0] < x + 1 && a[3] > x && a[1] < y + 1 && a[4] > y && a[2] < z + 1 && a[5] > z || free(x, y, z, true));
}
/** GhastMoveControl и HappyGhastLookControl: толчок раз в 2–6 тиков; смотрит, куда летит или на приманку; под игроком — встаёт ровно по сторонам света */
function hover(b: Brain) {
  const { e } = b, s = S(b); if (steered(b)) return; const still = s.still > 0;
  if (still) { b.op = 'wait'; b.path = null; b.xxa = b.yya = 0; b.setSpeed(0); e.vx = e.vy = e.vz = 0; }
  if (b.op === 'move' && s.wait-- <= 0) {
    s.wait += b.rnd.int(5) + 2; const d = [b.want[0] - e.x, b.want[1] - e.y, b.want[2] - e.z];
    if (clear(b, d)) { const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), k = l < f32(1e-5) ? 0 : FLY * 5 / 3; e.vx += d[0] / l * k; e.vy += d[1] / l * k; e.vz += d[2] / l * k; } else b.op = 'wait';
  }
  if (still) { const a = f32(wrap(e.rot)) % 90, near = a >= 45 ? a - 90 : a < -45 ? a + 90 : a; e.rot = e.head = f32(e.rot - near); return; }
  if (b.lookT > 0) { b.lookT--; e.rot = f32(-f32(atan2(b.look[0] - e.x, b.look[2] - e.z)) * DEG); e.yaw = e.head = e.rot; } else e.rot = e.yaw = f32(-f32(atan2(e.vx, e.vz)) * DEG);
}
/** getRiddenInput, tickRidden: летит туда, куда смотрит всадник; run — зажат прыжок, вверх */
function ridden(_w: unknown, e: Mob, b: Brain) {
  const r = e.rider; if (!r || e.hp <= 0) return; if (!steered(b)) { b.xxa = b.yya = b.zza = 0; return; } const back = r.fwd < 0 ? -.5 : 1, a = f32(r.pitch * D), k = f32(f32(3.9) * FLY);
  b.jumping = false; b.op = 'wait'; const up = (r.fwd ? -msin(a) * back : 0) + (r.run ? .5 : 0); b.xxa = r.side * k; b.yya = up * k; b.zza = r.fwd ? mcos(a) * back * k : 0;
  e.rot = e.yaw = e.head = f32(e.rot + f32(f32(wrap(r.yaw - e.rot)) * f32(.08))); e.pitch = f32(r.pitch * .5);
}
/** scanPlayerAboveGhast: игрок стоит на нём или чуть выше (не верхом) */
function stoodOn(b: Brain) { const { e, env } = b, p = env.player(), a = box(e); return !!p && !e.rider && p.x >= a[0] - 1 && p.x < a[3] + 1 && p.y >= a[4] - 1e-5 && p.y < a[4] + (a[4] - a[1]) / 2 && p.z >= a[2] - 1 && p.z < a[5] + 1; }
/** checkRestriction: дом — где был, когда ушёл с него дальше радиуса */
export function settle(b: Brain, r: number, pad: number) {
  const { e } = b, c = b.cell(), m = e.mem ??= {}, h = m.home as number[] | undefined; if (e.rider || e.leash) return;
  if (!h || !((h[0] - c[0]) ** 2 + (h[1] - c[1]) ** 2 + (h[2] - c[2]) ** 2 < (r + pad) ** 2) || m.homeR !== r) { m.home = c; m.homeR = r; }
}
const range = (e: Mob) => e.age >= 0 && !e.barding ? 64 : 32;

// ─── гастёнок ───
function plan(b: Brain): Plan {
  const chase = [3, 16] as const;
  return {
    sensors: [living(b), hurt(b, () => { const w = S(b).blow; return w?.scary ? { at: w.at, who: null } : null; }), tempting(b), friends(b), prey(b)], needs: { panic: 'panic' }, day: [[0, 'idle']], first: [['panic', ['panic']], ['idle', []]],
    acts: [
      ['core', [[0, swim(b)], [1, panic(b, 2)], [2, lookOut(b)], [3, walkOut(b)], [4, countdown(b, 'temptCd')]]],
      ['idle', [[1, tempted(b, 1.25, () => 3, true)], [2, followAdult(b, chase, 1.1, 'guest', true)], [3, followAdult(b, chase, 1.1, 'adult', true)], [4, gate(b, [], [[flutter(b, 1), 1], [follow(b, 1, 3), 1]])]]],
      ['panic', [[0, once(b, [], () => false)]]],
    ],
  };
}
const start = born(plan)!;

export const happy_ghast: Kind = {
  ...animal, w: 4, h: 4, eye: f32(2.6), baby: [f32(4 * KID), f32(4 * KID), f32(.46875)], hp: 20, speed: f32(FLY), trek: 48, food: /^snowball$/, loot: [], swims: true, noFall: true, noClimb: true, drifts: true, glides: true, thrust: THRUST, nav: 'fly', area: range, seat: 4, seatBack: -1.7,
  gills: e => e.age < 0, loud: e => e.age < 0 ? 1 : 4, tone: () => 1, tread: () => {},
  value: (b, x, y, z) => { const no = (q: number) => q >= b.env.minY && !b.env.get(x, q, z); return !no(y) ? 0 : no(y - 1) && !no(y - 2) ? 10 : 5; },
  goals: b => { b.goal(3, JUMP, { every: true, can: () => grown(b) && !(S(b).still > 0) && (b.e.water > .4 || b.e.lava > 0), go: () => !(S(b).still > 0) && (b.e.water > .4 || b.e.lava > 0), tick: () => { if (b.rnd.float() < f32(.8)) b.jump = true; } }); lured(b, 4); wander(b, 5); },
  begin: (w, e, b) => start(w, e, b), think: b => { if (!grown(b)) think(b).choose(); settle(b, range(b.e), 16); },
  steer: b => { if (grown(b)) hover(b); else glide(b, 180, FLY, FLY); }, heads: b => grown(b) ? 'still' : undefined, ridden,
  live: (w, e, b) => { if (e.hp > 0 && e.hp < 20 && e.tickCount % (w.env.rain() && w.sunlit(e) ? 20 : 600) === 0) { e.hp = Math.min(20, e.hp + 1); w.changed.add(e); } void b; },
  tick: (w, e, b) => {
    const s = S(b); if (!grown(b)) { w.shells.delete(e); return; } if (s.still > 0 && e.tickCount > 60) s.still--; if (stoodOn(b)) s.still = 10; if (s.still > 0 && e.hp > 0) w.shells.add(e); else w.shells.delete(e);
  },
  gone: (w, e) => { w.shells.delete(e); }, hurt: (e, by, b, harm) => { const ok = harm(); if (ok) S(b).blow = { at: b.env.time(), scary: !by.fall && !by.mild }; void e; return ok; },
  pulled: (_w, _e, b) => { b.op = 'wait'; },
  exit: (w, e) => { S(w.brain(e)).still = 10; delete e.mem?.home; w.env.sound(e, 'entity.happy_ghast.harness_goggles_up', 4, 1); return [e.x, e.y + e.tall!, e.z]; },
  dies: (w, e) => { if (e.barding) w.env.drop(e, 0, e.barding + '_harness', 1); e.barding = undefined; },
  use: (w, e, item, b) => {
    if (e.age < 0) return undefined; const { env } = w, kit = /^(\w+)_harness$/.exec(item)?.[1];
    if (kit && !e.barding && !e.rider) { e.barding = kit; env.sound(e, 'entity.happy_ghast.equip', 4, 1); return 'fed'; }
    if (item === 'shears' && e.barding && !e.rider) { env.drop(e, 2, e.barding + '_harness', 1); e.barding = undefined; env.sound(e, 'entity.happy_ghast.unequip', 4, 1); return 'shear'; }
    if (!e.barding || e.rider) return null; S(b).still = 0; b.op = 'wait'; env.sound(e, 'entity.happy_ghast.harness_goggles_down', 4, 1); return 'ride';
  },
  sound: (e, _b, what) => `${e.age < 0 ? 'ghastling' : 'happy_ghast'}.${what}`, coat: e => e.barding ?? '', act: e => e.rider ? 64 : 0,
};

// Черепаха (Turtle): путешествует по воде, возвращается домой и откладывает яйца в песок; черепашата вырастают — роняют щиток
import { f32, nm } from '../base.ts';
import { spills, animal, drop, type Kind, type Mob } from '../mob.ts';
import { dist2, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2, turnTo } from '../ai/angles.ts';
import { breed, tempt } from '../ai/goal/animal.ts';
import { watch } from '../ai/goal/look.ts';
import { panic, ramble, visit, water } from '../ai/goal/move.ts';
import { PT } from '../ai/path.ts';

const S = state(() => ({ /** идёт домой; куда плывёт; сколько роет ямку */ homing: false, to: null as number[] | null, dig: 0 }));
export const SAND = /^(sand|red_sand|suspicious_sand)$/;
const home = (e: Mob): number[] => (e.mem ??= {}).home ??= [Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)], full = (e: Mob) => !!e.mem?.egg;
const near = (e: Mob, d: number) => { const h = home(e); return dist2(e, h[0] + .5, h[1] + .5, h[2] + .5) < d * d; };
const isWater = (b: Brain, p: number[]) => nm(b.env.get(p[0], p[1], p[2])) === 'water', TIGHT = f32(Math.PI / 10), WIDE = f32(Math.PI / 2);

/** в сторону клетки: сначала узко, потом хоть как-нибудь */
const towards = (b: Brain, c: number[], h: number, v: number, wide: number) => b.toward(c[0] + .5 - b.e.x, c[2] + .5 - b.e.z, h, v, false, wide);
/** TurtleGoHomeGoal */
function goHome(b: Brain, prio: number) {
  const s = S(b), { e } = b; let stuck = false, tries = 0;
  b.goal(prio, 0, {
    can: () => !(e.age < 0) && (full(e) || b.rnd.int(350) === 0 && !near(e, 64)), go: () => !near(e, 7) && !stuck && tries <= 300, start: () => { s.homing = true; stuck = false; tries = 0; }, stop: () => { s.homing = false; },
    tick: () => {
      const h = home(e), close = near(e, 16); if (close) tries++; if (!b.done()) return;
      let p = towards(b, h, 16, 3, TIGHT) ?? towards(b, h, 8, 7, WIDE); if (p && !close && !isWater(b, p)) p = towards(b, h, 16, 5, WIDE); if (p) b.moveTo(p, 1); else stuck = true;
    },
  });
}
/** TurtleTravelGoal: выбирает место до 512 блоков и плывёт туда. ponytail: уровня моря в мире нет — плывёт на своей высоте */
function travel(b: Brain, prio: number) {
  const s = S(b), { e, rnd: r } = b; let stuck = false;
  b.goal(prio, 0, {
    can: () => !s.homing && !full(e) && e.water > 0, go: () => !b.done() && !stuck && !s.homing && e.love <= 0 && !full(e), stop: () => { s.to = null; },
    start: () => { const x = r.int(1025) - 512; r.int(9); const z = r.int(1025) - 512; s.to = [Math.floor(x + e.x), Math.floor(e.y), Math.floor(z + e.z)]; stuck = false; },
    tick: () => { if (!s.to) stuck = true; else if (b.done()) { const p = towards(b, s.to, 16, 3, TIGHT) ?? towards(b, s.to, 8, 7, WIDE); if (p) b.moveTo(p, 1); else stuck = true; } },
  });
}
/** TurtleLayEggGoal: дома, на песке — роет 10 секунд и откладывает 1–4 яйца */
function lay(b: Brain, prio: number) {
  const s = S(b), { e, env } = b, can = () => full(e) && near(e, 9);
  visit(b, prio, { speed: 1, range: 16, high: 1, near: 1, every: 40, may: can, start: () => {}, at: () => {}, fits: (x, y, z) => can() && !env.get(x, y + 1, z) && SAND.test(nm(env.get(x, y, z))),
    then: (there, c) => {
      if (e.water > 0 || !there) return; if (s.dig < 1) s.dig = 1;
      else if (s.dig > 200) { env.sound(e, 'entity.turtle.lay_egg', .3, .9 + env.random() * .2); env.set(c[0], c[1] + 1, c[2], `minecraft:turtle_egg[eggs=${b.rnd.int(4) + 1},hatch=0]`); delete e.mem!.egg; s.dig = 0; e.love = 600; }
      if (s.dig) s.dig++;
    } });
}
/** TurtleMoveControl */
function steer(b: Brain) {
  const { e } = b; const slow = (k: number, low: number) => b.setSpeed(Math.max(f32(b.speed / k), f32(low)));
  if (e.water > 0) { e.vy += .005; if (!near(e, 16)) slow(2, .08); if (e.age < 0) slow(3, .06); } else if (e.onGround) slow(2, .06);
  if (b.op !== 'move' || b.done()) return b.setSpeed(0); const x = b.want[0] - e.x, y = b.want[1] - e.y, z = b.want[2] - e.z, l = Math.sqrt(x * x + y * y + z * z); if (l < f32(1e-5)) return b.setSpeed(0);
  e.rot = e.yaw = turnTo(e.rot, f32(f32(atan2(z, x) * DEG) - 90), 90); b.setSpeed(b.speed + f32(.125) * f32(f32(b.wantSpeed * .25) - b.speed)); e.vy += b.speed * (y / l) * .1;
}
export const turtle: Kind = {
  zapped: (w, e) => { w.hurt(e, 1e9, { bolt: true }); return true; },
  ...animal, w: f32(1.2), h: f32(.4), eye: f32(f32(.4) * f32(.85)), baby: [f32(f32(1.2) * f32(.3)), f32(f32(.4) * f32(.3)), f32(f32(f32(.4) * f32(.85)) * f32(.3))], hp: 30, step: 1, speed: .25, quiet: 200, swims: false, gills: true, steady: true, food: /^seagrass$/, loot: [drop('seagrass', 0, 2)],
  nav: 'amphi', stroke: .1, stride: .15, malus: { ...animal.malus, [PT.WATER]: 0, [PT.DOOR_IRON]: -1, [PT.DOOR_WOOD]: -1, [PT.DOOR_OPEN]: -1 }, steer, sinks: b => !S(b).homing || !near(b.e, 20),
  lands: (b, x, y, z) => S(b).to ? isWater(b, [x, y, z]) : y - 1 >= b.env.minY && !!b.env.get(x, y - 1, z),
  value: (b, x, y, z) => !S(b).homing && isWater(b, [x, y, z]) || SAND.test(nm(b.env.get(x, y - 1, z))) ? 10 : f32(b.shine(x, y, z) - .5),
  goals: b => {
    const s = S(b), { e, env } = b; panic(b, 1.2, undefined, undefined, 0, () => water(b, 7));
    breed(b, 1, 1, undefined, () => !full(e), undefined, undefined, mate => { (e.mem ??= {}).egg = true; e.age = mate.age = 6000; e.love = mate.love = 0; env.xp(e, b.rnd.int(7) + 1, true); }); lay(b, 1);
    tempt(b, 2, 1.1); visit(b, 3, { speed: 1, range: 24, from: -1, high: 1, near: 1, every: 160, waits: false, may: () => !(e.water > 0) && (e.age < 0 || !s.homing && !full(e)), start: () => {}, at: () => {}, fits: (x, y, z) => isWater(b, [x, y, z]) });
    goHome(b, 4); travel(b, 7); watch(b, 8, 8); ramble(b, 9, 1, 50, () => !(e.water > 0) && !s.homing && !full(e));
  },
  begin: (_w, e) => { home(e); }, hatch: (_w, e) => { home(e); }, grew: (w, e) => { if (spills(w.env)) w.env.drop(e, 0, 'turtle_scute', 1); },
  live: (w, e, b) => { const s = S(b), c = b.cell(), below = w.env.get(c[0], c[1] - 1, c[2]); if (e.hp > 0 && s.dig >= 1 && s.dig % 5 === 0 && below && SAND.test(nm(below))) w.env.dig(c[0], c[1], c[2], below); },
  use: (_w, e, item) => item === 'seagrass' && !(e.age < 0) && full(e) ? null : undefined, child: () => ({}),
  tread: (w, e) => w.env.sound(e, `entity.turtle.shamble${e.age < 0 ? '_baby' : ''}`, .15, 1),
  sound: (e, _b, what) => what === 'ambient' ? !(e.water > 0) && e.onGround && !(e.age < 0) ? 'turtle.ambient_land' : '' : `turtle.${what}${e.age < 0 ? '_baby' : ''}`,
  coat: e => full(e) ? 'egg' : '', act: (_e, b) => S(b).dig ? 64 : 0,
};

// Рыбы (AbstractFish): треска, лосось и тропическая рыба — стаями, фугу раздувается; на суше прыгают; водой из ведра — поймать.
// ponytail: тропические в стае не одного окраса (стаи сами пока не появляются)
import { boxesNear, f32, fluidHeight, secTouch, type Ent } from '../base.ts';
import { fluidOf } from '../../world/fluid.ts';
import { drop, tone, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { clamp, wrap, yawTo } from '../ai/angles.ts';
import { avoid, panic, player } from '../ai/goal/move.ts';
import { PT } from '../ai/path.ts';
import { gasp } from './water.ts';

const S = state(() => ({ /** за кем плывёт; сколько в стае с ним; первая попытка найти стаю */ lead: null as Mob | null, size: 1, next: -1, /** фугу: сколько раздувается, сколько сдувается */ up: 0, down: 0 }));
const watery = (b: Brain, p: number[]) => fluidOf(b.env.get(p[0], p[1], p[2]) ?? undefined)?.t === 'water';
/** FishSwimGoal: плывёт куда глаза глядят */
function swim(b: Brain, prio: number) {
  let to: number[] | null = null;
  b.goal(prio, MOVE, {
    can: () => { if (led(b) || b.noAction >= 100 || b.rnd.int(20) !== 0) return false; to = b.anywhere(10, 7); for (let i = 0; to && !watery(b, to) && i++ < 10;) to = b.anywhere(10, 7); return !!to; },
    go: () => !b.done(), start: () => { b.moveTo(to!, 1); }, stop: () => { b.path = null; },
  });
}
const led = (b: Brain) => { const l = S(b).lead; return !!l && l.hp > 0 && !l.removed; };
/** FollowFlockLeaderGoal: раз в 10 секунд ищет вожака рядом или становится им */
export const nextFlock = (b: Brain) => Math.ceil((200 + b.rnd.int(200) % 20) / 2);
function flock(b: Brain, prio: number, most: number) {
  const s = S(b), { e, env } = b, of = (o: Mob) => S(env.mind(o)); let t = 0;
  b.goal(prio, 0, {
    can: () => {
      if (s.size > 1) return false; if (led(b)) return true; if (s.next > 0) { s.next--; return false; } s.next = nextFlock(b);
      const free = (o: Mob) => !led(env.mind(o)), room = (o: Mob) => of(o).size > 1 && of(o).size < most, near = env.kin(e, 8, 8).filter(o => room(o) || free(o)), head = near.find(room) ?? e, h = of(head); let n = most - h.size;
      for (const o of near) { if (n <= 0) break; if (!free(o)) continue; n--; if (o === head) continue; of(o).lead = head; h.size++; }
      return led(b);
    },
    go: () => led(b) && b.far(s.lead!) <= 121, start: () => { t = 0; }, stop: () => { of(s.lead!).size--; s.lead = null; }, tick: () => { if (--t <= 0) { t = 5; if (led(b)) b.moveToward(foot(s.lead!), 1); } },
  });
}
/** FishMoveControl */
function steer(b: Brain) {
  const { e, env } = b, h = e.y + b.eye, X = Math.floor(e.x), Y = Math.floor(h), Z = Math.floor(e.z), f = fluidOf(env.get(X, Y, Z) ?? undefined); if (f?.t === 'water' && h < Y + fluidHeight(env.get, X, Y, Z, f)) e.vy += .005;
  if (b.op !== 'move' || b.done()) return b.setSpeed(0); const v = f32(b.wantSpeed * fish.speed); b.setSpeed(b.speed + f32(.125) * f32(v - b.speed));
  const x = b.want[0] - e.x, y = b.want[1] - e.y, z = b.want[2] - e.z; if (y !== 0) e.vy += b.speed * (y / Math.sqrt(x * x + y * y + z * z)) * .1;
  if (x !== 0 || z !== 0) { let r = f32(e.rot + clamp(wrap(f32(yawTo(x, z) - e.rot)), 90)); if (r < 0) r = f32(r + 360); else if (r > 360) r = f32(r - 360); e.rot = e.yaw = r; }
}
const base = (b: Brain) => { panic(b, 1.25); avoid(b, 2, 8, 1.6, 1.4, player(b, 8, true)); swim(b, 4); };
const catchable = (id: string) => [drop(id, 1, 1), drop('bone_meal', 1, 1, { chance: .05 })];
const fish = {
  hp: 3, quiet: 120, xp: 'animal' as const, speed: f32(.7), swims: false, gills: true, steady: true, nav: 'swim' as const, malus: { [PT.WATER]: 0 }, value: () => 0, steer, tread: () => {},
  wake: (w: Mobs, e: Mob, b: Brain) => { // AbstractFish.aiStep: на суше прыгает
    gasp(w, e, b); if (e.water > 0 || !e.onGround) return; const r = b.rnd, q = () => f32(f32(f32(r.float() * 2) - 1) * f32(.05)); e.vx += q(); e.vy += f32(.4); e.vz += q(); e.onGround = false; w.env.sound(e, `entity.${w.kind(e).voice ?? e.type}.flop`, 1, tone(e, r));
  },
  use: (w: Mobs, e: Mob, item: string) => { if (item !== 'water_bucket') return; w.env.sound(e, 'item.bucket.fill_fish', 1, 1); w.remove(e); return 'fish' as const; },
};
const school = (most: number) => ({
  goals: (b: Brain) => { base(b); flock(b, 5, most); }, begin: (_w: Mobs, _e: Mob, b: Brain) => { const s = S(b); if (s.next < 0) s.next = nextFlock(b); },
  tick: (w: Mobs, e: Mob, b: Brain) => { const s = S(b); if (s.size > 1 && Math.floor(w.env.random() * 200) === 1 && b.env.kin(e, 8, 8).length <= 1) s.size = 1; },
});
export const cod: Kind = { ...fish, ...school(8), w: .5, h: .3, eye: f32(.195), loot: catchable('cod') };

/** размер по окрасу или раздутости */
const fit = (e: Mob, k: Kind) => { const s = k.scale!(e); e.wide = f32(f32(k.w) * f32(s)) / 2; e.tall = f32(f32(k.h) * f32(s)); };
const SIZE: Record<string, number> = { small: .5, large: 1.5 }, flocks = school(5);
export const salmon: Kind = {
  ...fish, ...flocks, w: .7, h: .4, eye: f32(.26), loot: catchable('salmon'), scale: e => SIZE[e.skin!] ?? 1, coat: e => e.skin ?? 'medium',
  hatch: (w, e) => { const n = w.env.random() * 95; e.skin = n < 30 ? 'small' : n < 80 ? 'medium' : 'large'; }, begin: (w, e, b) => { fit(e, salmon); flocks.begin(w, e, b); },
};

/** узоры: сначала для мелких (tropical_a), потом для крупных (tropical_b); частые окрасы (TropicalFish.COMMON_VARIANTS): узор, тело, рисунок */
export const PATTERNS = ['kob', 'sunstreak', 'snooper', 'dasher', 'brinely', 'spotty', 'flopper', 'stripey', 'glitter', 'blockfish', 'betty', 'clayfish'];
const COLORS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const COMMON = ('stripey:orange:gray flopper:gray:gray flopper:gray:blue clayfish:white:gray sunstreak:blue:gray kob:orange:white spotty:pink:light_blue blockfish:purple:yellow clayfish:white:red spotty:white:yellow glitter:white:gray ' +
  'clayfish:white:orange dasher:cyan:pink brinely:lime:light_blue betty:red:white snooper:gray:red blockfish:red:white flopper:white:yellow kob:red:white sunstreak:gray:white dasher:cyan:yellow flopper:yellow:yellow').split(' ');
export const tropical_fish: Kind = {
  ...fish, ...school(8), w: .5, h: .4, eye: f32(.26), loot: catchable('tropical_fish'), coat: e => e.skin ?? 'kob:white:white',
  hatch: (w, e) => { const one = <T>(l: T[]) => l[Math.floor(w.env.random() * l.length)]; e.skin = w.env.random() < .9 ? one(COMMON) : [one(PATTERNS), one(COLORS), one(COLORS)].join(':'); },
};

/** кого фугу боится: игрока и всех, кроме водных (NOT_SCARY_FOR_PUFFERFISH) */
const CALM = /^(turtle|(elder_)?guardian|cod|pufferfish|salmon|tropical_fish|dolphin|(glow_)?squid|tadpole|(zombie_)?nautilus)$/;
const scary = (b: Brain, r: number) => b.env.living(b.e, r).filter(o => o.kind === 'mob' ? !CALM.test((o as Mob).type) : !b.env.safe());
const puffed = (w: Mobs, e: Mob, to: number, what: string) => { const h = e.tall!; e.puff = to; fit(e, pufferfish); if (e.tall! > h) { const y = e.y + f32(h) / 2 - f32(e.tall!) / 2, W = e.wide!, a = [e.x - W, y, e.z - W, e.x + W, y + e.tall!, e.z + W]; if (!boxesNear(w.env.get, w.env.minY, a, [0, 0, 0]).some(b => b[0] < a[3] && b[3] > a[0] && b[1] < a[4] && b[4] > a[1] && b[2] < a[5] && b[5] > a[2])) { e.y = y; secTouch(e); } } /* fudgePositionAfterSizeChange: растёт из середины. ponytail: тесно — остаётся на месте */ w.env.sound(e, 'entity.puffer_fish.' + what, 1, tone(e, w.brain(e).rnd)); w.changed.add(e); };
export const pufferfish: Kind = {
  ...fish, voice: 'puffer_fish', w: .7, h: .7, eye: f32(.455), loot: catchable('pufferfish'), scale: e => [.5, .7, 1][e.puff ?? 0], coat: e => String(e.puff ?? 0),
  sound: (_e, _b, what) => what === 'ambient' ? '' : 'puffer_fish.' + what, power: e => 1 + (e.puff ?? 0), baneOf: e => ({ id: 'poison', ticks: [60, 60, 60, 60].map(t => t * (e.puff ?? 0)) }),
  goals: b => { const s = S(b), can = () => scary(b, 2).length > 0; base(b); b.goal(1, 0, { can, go: can, start: () => { s.up = 1; s.down = 0; }, stop: () => { s.up = 0; } }); },
  begin: (w, e, b) => { // Pufferfish.tick
    const s = S(b); if (e.puff === undefined) { e.puff = 0; fit(e, pufferfish); } if (e.hp <= 0) return;
    if (s.up > 0) { if (e.puff === 0) puffed(w, e, 1, 'blow_up'); else if (s.up > 40 && e.puff === 1) puffed(w, e, 2, 'blow_up'); s.up++; }
    else if (e.puff) { if (s.down > 60 && e.puff === 2) puffed(w, e, 1, 'blow_out'); else if (s.down > 100 && e.puff === 1) puffed(w, e, 0, 'blow_out'); s.down++; }
  },
  live: (w, e, b) => { // touch, playerTouch
    if (e.hp <= 0 || !e.puff) return; const sting = () => w.env.sound(e, 'entity.puffer_fish.sting', 1, 1);
    for (const o of scary(b, f32(.3))) if (o.kind === 'mob' && w.hurt(o as Mob, 1 + e.puff, { dir: [e.x - o.x, e.z - o.z], by: e.id })) { (o as Mob).poison = 60 * e.puff; sting(); }
    const p = w.env.player(), W = e.wide!; if (p && !w.env.safe() && w.env.touches([e.x - W - 1, e.y - .5, e.z - W - 1, e.x + W + 1, e.y + e.tall! + .5, e.z + W + 1])) w.env.strike(e, p as Ent);
  },
};

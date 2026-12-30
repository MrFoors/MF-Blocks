// Овца (Sheep): шерсть, краска, ест траву
import { f32, nm } from '../base.ts';
import { griefs, animal, drop, dyeOf, mixed, type Kind } from '../mob.ts';
import { JUMP, LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, stroll } from '../ai/goal/move.ts';

const S = state(() => ({ /** сколько ещё жуёт */ eating: 0 }));
const EDIBLE = /^(short_grass|fern|short_dry_grass|tall_dry_grass)$/;
/** цвета шерсти при появлении из яйца (SheepColorSpawnRules, умеренный климат): вес. ponytail: в тёплых и холодных биомах — свои */
const WOOL: [string, number][] = [['black', 5], ['gray', 5], ['light_gray', 5], ['brown', 3], ['white', 81.836], ['pink', .164]];

/** EatBlockGoal: остановилась, опустила голову, съела — шерсть отросла, ягнёнок подрос */
function eatGrass(b: Brain, prio: number) {
  const { e, env } = b, s = S(b), here = () => EDIBLE.test(nm(b.block(0))), turf = () => nm(b.block(-1)) === 'grass_block';
  b.goal(prio, MOVE | LOOK | JUMP, {
    can: () => b.rnd.int(e.age < 0 ? 25 : 500) === 0 && (here() || turf()), go: () => s.eating > 0, start: () => { s.eating = 20; b.path = null; }, stop: () => { s.eating = 0; },
    tick: () => {
      s.eating = Math.max(0, s.eating - 1); if (s.eating !== 2) return; const [x, y, z] = b.cell();
      const real = griefs(env); if (here()) { if (real) env.eat(x, y, z, false); } else if (turf()) { if (real) env.eat(x, y - 1, z, true); } else return; // правило выключено — трава цела, а шерсть растёт
      e.shorn = false; if (e.age < 0) env.ageUp(e, 60);
    },
  });
}

export const sheep: Kind = {
  ...animal, w: .9, h: 1.3, eye: 1.235, baby: [.45, .65, .65625], hp: 8, speed: f32(.23), food: /^wheat$/, loot: [drop('mutton', 1, 2)],
  goals: b => { float(b); panic(b, 1.25); breed(b, 2); tempt(b, 3, 1.1); followParent(b, 4, 1.1); eatGrass(b, 5); stroll(b, 6); watch(b, 7, 6); idle(b, 8); },
  hatch: (w, e) => { let n = w.env.random() * 100; e.color = WOOL.find(c => (n -= c[1]) < 0)?.[0] ?? 'white'; },
  child: (w, a, b) => ({ color: mixed(a.color, b.color, w.env.random) }),
  use: (w, e, item, b) => {
    const dye = dyeOf(item); if (dye && !e.shorn && e.color !== dye) { e.color = dye; w.env.sound(e, 'item.dye.use', 1, 1); return 'dye'; }
    if (item !== 'shears') return; if (e.shorn || e.age < 0) return null; const r = b.rnd, q = () => f32(f32(r.float() - r.float()) * f32(.1)); w.env.sound(e, 'entity.sheep.shear', 1, 1);
    for (let n = 1 + (w.counts?.shift() ?? Math.floor(w.env.random() * 3)); n > 0; n--) { const i = w.env.drop(e, 1, e.color + '_wool', 1); i.vx += q(); i.vy += f32(r.float() * f32(.05)); i.vz += q(); }
    e.shorn = true; return 'shear';
  },
  dies: (w, e) => { if (!e.shorn) w.env.drop(e, 0, e.color + '_wool', 1); },
  coat: e => (e.shorn ? '-' : '') + e.color, eating: b => S(b).eating,
};

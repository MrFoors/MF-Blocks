// Коза (Goat, GoatAi): ум с памятью — гуляет, прыгает далеко, таранит; врезалась в дерево или камень — теряет рог; изредка (2 %) орущая
import { GameRandom } from '../../random.ts';
import { f32, freePosition, secTouch } from '../base.ts';
import { animal, type Kind, type Mob } from '../mob.ts';
import { bodyOf } from '../kinds.ts';
import { PT } from '../ai/path.ts';
import { state, type Brain } from '../ai/brain.ts';
import { Mind, gate, mindOf, nothing, type Plan } from '../ai/mind.ts';
import { adult, hurt, idleSensor, living, tempting } from '../ai/sensor.ts';
import { countdown, court, followAdult, glance, panic, tempted } from '../ai/behavior/animal.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { fly, leap } from '../ai/behavior/jump.ts';
import { prepare, ram } from '../ai/behavior/ram.ts';
import { stroll, swim, walkOut } from '../ai/behavior/walk.ts';

const S = state(() => ({ /** последняя рана: тик мира, испугала ли */ blow: null as { at: number, scary: boolean } | null, /** опустила голову */ low: false }));
const JUMPS = [600, 1200], RAMS = [600, 6000], WILD = [100, 300], SMALL = f32(.7), HORNS = [['ponder', 'sing', 'seek', 'feel'], ['admire', 'call', 'yearn', 'dream']];
const loud = (e: Mob) => e.skin === 'screaming', voice = (e: Mob, what: string) => `goat.${loud(e) ? 'screaming.' : ''}${what}`;

/** в полёте тело — 0.7 обычного (Pose.LONG_JUMPING); приземлилась — растёт из середины (fudgePositionAfterSizeChange) */
function curl(b: Brain, on: boolean) {
  const { e, env } = b, { w, h } = bodyOf(e.type, e.age < 0), k = on ? SMALL : 1, W = f32(f32(w) * k), H = f32(f32(h) * k), w0 = e.wide! * 2, h0 = e.tall!; e.size = on ? SMALL : undefined; e.wide = W / 2; e.tall = H;
  if (H > h0) { const p = freePosition(env.get, env.minY, [e.x, e.y + h0 / 2, e.z], [f32(W - w0) + 1e-6, f32(H - h0) + 1e-6], [W, H]); if (p) { e.x = p[0]; e.y = p[1] - H / 2; e.z = p[2]; secTouch(e); } }
}
/** Goat.dropHorn */
function snap(b: Brain) {
  const { e, env, rnd: r } = b, had = e.horns ?? 3; if (e.age < 0 || !had) return; const lost = had === 3 ? r.int(2) ? 1 : 2 : had; e.horns = had & ~lost;
  const q = (lo: number, hi: number) => f32(f32(r.float() * f32(f32(hi) - f32(lo))) + f32(lo)), l = HORNS[+loud(e)]; env.toss(`goat_horn#${l[Math.floor(env.random() * 4)]}_goat_horn`, [e.x, e.y, e.z], 0, [q(-.2, .2), q(.3, .7), q(-.2, .2)]); env.sound(e, 'entity.goat.horn_break', 1, 1);
}
function plan(b: Brain): Plan {
  const { e, env } = b, say = (what: string) => what === 'prepare_ram' ? env.say(e, 'entity.' + voice(e, what)) : env.sound(e, 'entity.' + voice(e, what), 1, 1);
  const R = { every: () => loud(e) ? WILD : RAMS, force: () => e.age < 0 ? 1 : 2.5, damage: () => goat.power!(e, b), low: (on: boolean) => { S(b).low = on; }, say, snap: () => snap(b) };
  return {
    sensors: [living(b), idleSensor(), idleSensor(), adult(b), hurt(b, () => { const w = S(b).blow; return w?.scary ? { at: w.at, who: null } : null; }), tempting(b)], needs: {}, day: [[0, 'idle']], // 2-й и 3-й — игроки и предметы: козе не нужны
    first: [['ram', ['!tempt', '!breed', '!ramCd']], ['long_jump', ['!tempt', '!breed', '!walk', '!jumpCd']], ['idle', ['ramCd', 'jumpCd']]],
    acts: [
      ['core', [[0, swim(b)], [1, panic(b, 2)], [2, lookOut(b)], [3, walkOut(b)], [4, countdown(b, 'temptCd')], [5, countdown(b, 'jumpCd')], [6, countdown(b, 'ramCd')]]],
      ['idle', [[0, glance(b, 6, [30, 60])], [0, court(b)], [1, tempted(b, 1.25)], [2, followAdult(b, [5, 16], 1.25)], [3, gate(b, [], [[stroll(b, 1), 2], [follow(b, 1, 3), 2], [nothing(b, 30, 60), 1]])]]],
      ['long_jump', [[0, fly(b, JUMPS, on => curl(b, on))], [1, leap(b, { every: JUMPS, wide: 5, high: 5, power: f32(f32(.42) * f32(3.5714288)), size: () => { const { w, h } = bodyOf(e.type, e.age < 0); return [f32(f32(w) * SMALL), f32(f32(h) * SMALL)]; }, say: () => say('long_jump') })]]],
      ['ram', [[0, ram(b, R)], [1, prepare(b, R)]]],
    ],
  };
}
/** GoatAi.initMemories */
const rest = (pick: (r: number[]) => number) => ({ jumpCd: pick(JUMPS), ramCd: pick(RAMS) });

export const goat: Kind = {
  ...animal, w: .9, h: 1.3, eye: f32(f32(1.3) * f32(.85)), baby: [.45, .65, .59375], hp: 10, speed: f32(.2), neck: 15, pads: 10, food: /^wheat$/, loot: [], malus: { ...animal.malus, [PT.SNOW]: -1, [PT.ON_SNOW]: -1 },
  goals: () => {}, power: e => e.age < 0 ? 1 : 2, scale: e => e.size ?? 1,
  begin: (_w, e, b) => { if (mindOf(b)) return; if (e.size) curl(b, false); new Mind(b, () => plan(b), new GameRandom(BigInt(Math.floor(b.env.random() * 2 ** 48))), b.env.time() - 1); },
  think: b => { const m = mindOf(b); if (b.env.taped()) m.lvl.seed(BigInt(b.e.tickCount * 31 + b.e.id)); m.tick(); m.choose(); },
  hurt: (_e, by, b, harm) => { const ok = harm(); if (ok) S(b).blow = { at: b.env.time(), scary: !by.fall && !by.mild }; return ok; },
  use: (w, e, item) => { if (item !== 'bucket' || e.age < 0) return; w.env.sound(e, 'entity.' + voice(e, 'milk'), 1, 1); return 'milk'; },
  ate: (w, e) => w.env.sound(e, 'entity.' + voice(e, 'eat'), 1, .8 + w.env.random() * .4),
  hatch: (w, e) => { const R = w.env.random; e.mem = rest(([lo, hi]) => lo + Math.floor(R() * (hi - lo + 1))); if (R() < .02) e.skin = 'screaming'; if (R() < .1) e.horns = R() < .5 ? 1 : 2; },
  child: (w, a, o) => { const b = w.brain(a), r = mindOf(b)?.lvl ?? b.rnd, mem = rest(([lo, hi]) => r.int(hi - lo + 1) + lo), wild = loud(r.int(2) ? a : o) || r.double() < .02; return { mem, ...(wild ? { skin: 'screaming' } : {}) }; },
  sound: (e, _b, what) => voice(e, what), coat: e => `${e.skin ?? ''}:${e.horns ?? 3}`, act: (_e, b) => S(b).low ? 64 : 0,
};

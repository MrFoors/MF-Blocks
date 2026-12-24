// Лягушка (Frog, FrogAi): ум с памятью — квакает, прыгает далеко (охотнее на кувшинки), плавает и ищет берег; ловит языком мелких слизней и лавовых кубов
// (из куба — жаброцвет по её окрасу); после любви икру откладывает на воду у берега (block/frogspawn.ts), из икры — головастики (tadpole.ts).
import { GameRandom } from '../../random.ts';
import { f32 } from '../base.ts';
import { FLAG, info } from '../../world/game.ts';
import { fluidOf } from '../../world/fluid.ts';
import { animal, type Kind, type Mob } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { PT, malusOf, pathType } from '../ai/path.ts';
import { swimmer } from '../ai/swim.ts';
import { Mind, gate, mindOf, once, type Plan, type Sensor } from '../ai/mind.ts';
import { hurt, living, soaked, tempting } from '../ai/sensor.ts';
import { countdown, court, glance, panic, tempted } from '../ai/behavior/animal.ts';
import { attack, giveUp } from '../ai/behavior/fight.ts';
import { ashore, croak, lay, sip, tongue } from '../ai/behavior/frog.ts';
import { fly, leap } from '../ai/behavior/jump.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { paddle, stroll, walkOut } from '../ai/behavior/walk.ts';

const JUMPS = [100, 140], PAD = /^minecraft:(lily_pad|big_dripleaf)\b/;
const S = state(() => ({ /** последняя рана: тик мира, испугала ли */ blow: null as { at: number, scary: boolean } | null }));
/** чем занято тело (Pose) — на вид и на прыжок */
export const POSE = state(() => ({ is: 'stand' as 'stand' | 'croak' | 'jump' | 'tongue' }));
/** Frog.canEat: слизень и лавовый куб — только самые мелкие */
export const eats = (o: Mob) => /^(slime|magma_cube)$/.test(o.type) && (o.size ?? 1) === 1;
/** FrogAttackablesSensor */
const bugs = (b: Brain): Sensor => ({ rate: 20, run: () => { const m = mindOf(b); m.set('prey', m.get('seen')?.first(o => eats(o as Mob) && !!b.enemy(o.id) && !m.get('dodged')?.includes(o.id) && b.far(o) < 100)); } });
/** FrogAi.isAcceptableLandingSpot */
function lands(b: Brain, [x, y, z]: number[]) {
  const { get, minY } = b.env, s = get(x, y, z), u = y > minY ? get(x, y - 1, z) : null; for (const q of [s, u, get(x, y + 1, z)]) if (fluidOf(q ?? undefined)) return false;
  if (PAD.test(s ?? '') || PAD.test(u ?? '')) return true; const t = pathType(get, minY, x, y, z); if (t === PT.TRAPDOOR || !s && pathType(get, minY, x, y - 1, z) === PT.TRAPDOOR) return true;
  const i = u ? info(u) : null, o = i && i.flags & FLAG.occlude ? i.occlusion : []; return (y <= minY || o.length === 1 && o[0].every((v, j) => v === (j < 3 ? -.5 : .5))) && malusOf(b.walker(), t) === 0;
}
function plan(b: Brain): Plan {
  const { e, env } = b, look = () => glance(b, 6, [30, 60]), hunt = () => attack(b, () => mindOf(b).has('breed') ? null : mindOf(b).get('prey')), ground = () => once(b, [], () => e.onGround), size = () => [f32(.5), f32(.5)];
  return {
    sensors: [living(b), hurt(b, () => { const w = S(b).blow; return w?.scary ? { at: w.at, who: null } : null; }), bugs(b), tempting(b), soaked(b)], needs: { tongue: 'target' }, day: [[0, 'idle']],
    first: [['tongue', ['target']], ['lay_spawn', ['!air', 'pregnant']], ['long_jump', ['!tempt', '!breed', '!jumpCd', '!wet']], ['swim', ['!air', 'wet']], ['idle', ['!air', '!wet']]],
    acts: [
      ['core', [[0, panic(b, 2)], [0, lookOut(b)], [0, walkOut(b)], [0, countdown(b, 'temptCd')], [0, countdown(b, 'jumpCd')]]],
      ['idle', [[0, look()], [0, court(b)], [1, tempted(b, 1.25)], [2, hunt()], [3, ashore(b, 6, 1)], [4, gate(b, ['!walk'], [[stroll(b, 1), 1], [follow(b, 1, 3), 1], [croak(b), 3], [ground(), 2]])]]],
      ['swim', [[0, look()], [1, tempted(b, 1.25)], [2, hunt()], [3, ashore(b, 8, 1.5)], [5, gate(b, ['!walk'], [[paddle(b, .75), 1], [stroll(b, 1), 1], [follow(b, 1, 3), 1]], false, [], true)]]],
      ['lay_spawn', [[0, look()], [1, hunt()], [2, sip(b, 8, 1)], [3, lay(b)], [4, gate(b, [], [[stroll(b, 1), 2], [follow(b, 1, 3), 1], [croak(b), 2], [ground(), 1]])]]],
      ['long_jump', [[0, fly(b, JUMPS, on => { POSE(b).is = on ? 'jump' : 'stand'; })], [1, leap(b, { every: JUMPS, wide: 4, high: 2, power: f32(f32(.42) * f32(3.5714288)), size, say: () => env.sound(e, 'entity.frog.long_jump', 1, 1), lands: p => lands(b, p), likes: p => PAD.test(env.get(p[0], p[1] - 1, p[2]) ?? '') })]]],
      ['tongue', [[0, giveUp(b)], [0, tongue(b)]]],
    ],
  };
}
const WARM = /^(desert|warm_ocean|(sparse_|bamboo_)?jungle|(windswept_)?savanna(_plateau)?|(eroded_|wooded_)?badlands|nether_wastes|crimson_forest|warped_forest|soul_sand_valley|basalt_deltas|mangrove_swamp)$/;
const COLD = /^(snowy_(plains|slopes|taiga|beach)|ice_spikes|(frozen|jagged)_peaks|(deep_)?frozen_ocean|frozen_river|grove|deep_dark|the_end|end_(highlands|midlands|barrens)|small_end_islands)$/;
/** окрас — по биому (FrogVariants) */
export const frogSkin = (biome: string) => WARM.test(biome) ? 'warm' : COLD.test(biome) ? 'cold' : 'temperate';
const swims = swimmer(1, .02, .1, true);
export const frog: Kind = {
  ...animal, w: .5, h: .5, eye: f32(f32(.5) * f32(.85)), hp: 10, speed: 1, hit: 10, step: 1, swims: false, gills: true, steady: true, nav: 'amphi', breach: true, frogs: true, adults: true, sinks: () => false, neck: 5, quick: 35, pads: 5, food: /^slime_ball$/, loot: [],
  malus: { ...animal.malus, [PT.WATER]: 4, [PT.TRAPDOOR]: -1 }, lands: (b, x, y, z) => !!b.env.get(x, y - 1, z), steer: swims, heads: b => POSE(b).is === 'tongue' || mindOf(b)?.busy('tongue') && mindOf(b).has('bite') ? 'keep' : undefined,
  goals: b => { // первый же путь снимает штраф воды насовсем (AmphibiousNodeEvaluator.prepare)
    const dry = () => { b.malus = { ...b.malus, [PT.WATER]: 0 }; }, one = b.create.bind(b), any = b.createTo.bind(b); b.create = (p, r) => { const n = one(p, r); if (n) dry(); return n; }; b.createTo = (l, r, len) => { const n = any(l, r, len); if (n) dry(); return n; };
  },
  begin: (_w, _e, b) => { if (!mindOf(b)) new Mind(b, () => plan(b), new GameRandom(BigInt(Math.floor(b.env.random() * 2 ** 48))), b.env.time() - 1); },
  think: b => { const m = mindOf(b); if (b.env.taped()) m.lvl.seed(BigInt(b.e.tickCount * 31 + b.e.id)); m.tick(); m.choose(); },
  hurt: (_e, by, b, harm) => { const ok = harm(); if (ok) S(b).blow = { at: b.env.time(), scary: !by.fall && !by.mild }; return ok; },
  bears: (_w, _a, b) => mindOf(b).set('pregnant', true), ate: (w, e) => w.env.sound(e, 'entity.frog.eat', 2, 1), tread: (w, e) => w.env.sound(e, 'entity.frog.step', .15, 1),
  hatch: (w, e) => { e.skin = frogSkin(w.env.biome(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))); e.mem = { jumpCd: 100 + Math.floor(w.env.random() * 41) }; },
  coat: e => e.skin ?? 'temperate', act: (e, b) => ({ stand: 0, jump: 64, croak: 128, tongue: 256 })[POSE(b).is] | (e.water > 0 ? 512 : 0),
};

// Аксолотль (Axolotl, AxolotlAi, PlayDead): ум с памятью — плавает и ходит по дну, на берегу ищет воду, охотится на рыбу и подводных монстров;
// раненый в воде притворяется мёртвым (его не трогают, здоровье растёт); помог добить — игроку восстановление. Окрас и возраст в ведре — client/item/bucket.ts.
// ponytail: сколько ещё сыт после охоты, не сохраняется — после загрузки мира охотится сразу; бутылкой воды не полить (игрок зелья не бросает)
import { GameRandom } from '../../random.ts';
import { f32, type Ent } from '../base.ts';
import { fluidOf } from '../../world/fluid.ts';
import { animal, type Kind, type Mob } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { PT } from '../ai/path.ts';
import { gaze, swimmer } from '../ai/swim.ts';
import { Mind, gate, mindOf, type Plan, type Sensor } from '../ai/mind.ts';
import { adult, hurt, living, tempting } from '../ai/sensor.ts';
import { countdown, court, followAdult, glance, tempted } from '../ai/behavior/animal.ts';
import { attack, chase, drop, giveUp, strike } from '../ai/behavior/fight.ts';
import { limp, limpCount } from '../ai/behavior/limp.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { paddle, seek, stroll, walkOut } from '../ai/behavior/walk.ts';

const LUNGS = 6000, COMMON = ['lucy', 'wild', 'gold', 'cyan'], HOSTILE = /^(drowned|(elder_)?guardian)$/, HUNTED = /^(tropical_fish|pufferfish|salmon|cod|(glow_)?squid|tadpole)$/;
const S = state(() => ({ /** последняя рана: тик мира, кто */ blow: null as { at: number, who: number | null } | null, /** воздух в начале тика */ air: LUNGS }));
const wet = (b: Brain) => b.e.water > 0, sea = (b: Brain, c: number[]) => fluidOf(b.env.get(c[0], c[1], c[2]) ?? undefined)?.t === 'water', swims = swimmer(1, .1, .5, false);
/** AxolotlAttackablesSensor: враги в воде — всегда, рыба — пока не сыт; не дальше 8 блоков */
const quarry = (b: Brain): Sensor => ({ rate: 20, run: () => { const m = mindOf(b); m.set('prey', m.get('seen')?.first(o => b.far(o) <= 64 && (o as Mob).water > 0 && (HOSTILE.test((o as Mob).type) || !m.has('sated') && HUNTED.test((o as Mob).type)) && !!b.enemy(o.id))); } });
/** onStopAttacking: добычу добил игрок рядом — ему восстановление, и усталость проходит */
function thank(b: Brain, o: Ent) { const p = b.env.player(), W = b.e.wide! + 20; if ((o as Mob).hp <= 0 && b.env.mind(o as Mob).hurtBy?.id === -1 && p && b.env.touches([b.e.x - W, b.e.y - 20, b.e.z - W, b.e.x + W, b.e.y + b.e.tall! + 20, b.e.z + W])) b.env.bless('regeneration', 100); }

function plan(b: Brain): Plan {
  const land = f32(.15), pace = (sea: number) => () => wet(b) ? f32(sea) : land, breeds = () => mindOf(b).has('breed');
  return {
    sensors: [living(b), adult(b), hurt(b, () => S(b).blow), quarry(b), tempting(b)], needs: { play_dead: 'limp', fight: 'target' }, day: [[0, 'idle']], first: [['play_dead', ['limp']], ['fight', ['target']], ['idle', []]],
    acts: [
      ['core', [[0, lookOut(b)], [0, walkOut(b)], [0, limpCount(b)], [0, countdown(b, 'temptCd')]]],
      ['idle', [
        [0, glance(b, 6, [30, 60])], [1, court(b, .2)], [2, gate(b, [], [[tempted(b, pace(.5)), 1], [followAdult(b, [5, 16], pace(.6)), 1]])], [3, attack(b, () => breeds() ? null : mindOf(b).get('prey'))], [3, seek(b, 6, .15)],
        [4, gate(b, ['!walk'], [[paddle(b, .5), 2], [stroll(b, .15, () => !wet(b)), 2], [follow(b, pace(.5), 3, () => sea(b, mindOf(b).get('look')!.cell()) === wet(b)), 3]], false, [], true)],
      ]],
      ['fight', [[0, giveUp(b, o => thank(b, o))], [0, chase(b, pace(.6))], [0, strike(b, 20, () => true, o => b.env.strike(b.e, o))], [0, drop(b, 'target', breeds)]]],
      ['play_dead', [[0, limp(b)], [1, drop(b, 'limp', breeds)]]],
    ],
  };
}
export const axolotl: Kind = {
  ...animal, w: .75, h: f32(.42), eye: f32(.2751), baby: [.375, f32(.21), .09375], hp: 14, speed: 1, hit: 2, step: 1, swing: 'axolotl.attack', swims: false, gills: true, lungs: LUNGS, steady: true, nav: 'amphi', breach: true, sinks: () => false, malus: { ...animal.malus, [PT.WATER]: 0 },
  neck: 1, nod: 1, food: /^tropical_fish_bucket$/, loot: [], goals: () => {}, value: () => 0, lands: (b, x, y, z) => !!b.env.get(x, y - 1, z), steer: b => { if (!b.e.limp) swims(b); }, gaze: b => { if (!b.e.limp) gaze(b, 20); },
  begin: (_w, e, b) => { S(b).air = e.air; if (!mindOf(b)) new Mind(b, () => plan(b), new GameRandom(BigInt(Math.floor(b.env.random() * 2 ** 48))), b.env.time() - 1); },
  wake: (w, e, b) => { if (e.hp > 0 && !w.rained(e)) { e.air = S(b).air - 1; if (e.air <= -20) { e.air = 0; w.hurt(e, 2, { fall: true }); } } else e.air = LUNGS; }, // handleAirSupply: на суше сохнет через 5 минут
  think: b => { // customServerAiStep, updateActivity: притворился — пока сам не отомрёт; после боя 2 минуты сыт
    const m = mindOf(b); if (b.env.taped()) m.lvl.seed(BigInt(b.e.tickCount * 31 + b.e.id)); m.tick();
    if (!m.busy('play_dead')) { const fought = m.busy('fight'); m.choose(); if (fought && !m.busy('fight')) m.setFor('sated', true, 2400); }
    b.e.limp = (m.get('limp') ?? 0) > 0;
  },
  hurt: (e, by, b, harm, dmg) => {
    const r = b.rnd, foe = by.player || by.by !== undefined; if (r.int(3) === 0 && (r.int(3) < dmg || f32(e.hp / 14) < .5) && dmg < e.hp && wet(b) && foe && !e.limp) mindOf(b)?.set('limp', 200);
    const ok = harm(); if (ok) S(b).blow = { at: b.env.time(), who: by.player ? -1 : by.by ?? null }; return ok;
  },
  use: (w, e, item) => { if (item !== 'water_bucket') return; w.env.sound(e, 'item.bucket.fill_axolotl', 1, 1); w.remove(e); return 'fish'; },
  child: (_w, a, o, r) => ({ skin: r.int(1200) === 0 ? (r.int(1), 'blue') : (r.int(2) ? a : o).skin ?? 'lucy' }), hatch: (w, e) => { e.skin = COMMON[Math.floor(w.env.random() * 4)]; },
  sound: (e, _b, what) => what === 'ambient' ? e.limp ? '' : `axolotl.idle_${e.water > 0 ? 'water' : 'air'}` : 'axolotl.' + what, coat: e => e.skin ?? 'lucy', act: e => (e.limp ? 128 : 0) | (e.water > 0 ? 256 : 0),
};

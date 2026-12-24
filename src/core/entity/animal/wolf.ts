// Волк (Wolf): приручается костью, заступается за хозяина, просит еду, отряхивается; дикий охотится и злится стаей. ponytail: волчьей брони ещё нет
import { f32 } from '../base.ts';
import { msin } from '../../mth.ts';
import { animal, dyeOf, mixed, shaky, type Kind, type Mob } from '../mob.ts';
import { FOOD } from '../../world/gen/items.ts';
import { LOOK, state, type Brain } from '../ai/brain.ts';
import { atPlayer, isAngry, updateAnger } from '../ai/anger.ts';
import { breed } from '../ai/goal/animal.ts';
import { leap, melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { avoid, float, nearest, panic, stroll } from '../ai/goal/move.ts';
import { followOwner, keepOwner, protect, sit } from '../ai/goal/owner.ts';
import { avenge, hatchling, player, prey, wildPrey } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';
import { hungry, petCoat, petVoice } from './pet.ts';

const S = state(() => ({ /** просит еду, мокрый */ begs: false, soaked: false, /** отряхивается: 0…2, −1 — нет; прошлый тик */ shake: -1, shakeO: 0 }));
const FOODS = /^((cooked_)?(beef|chicken|mutton|porkchop|rabbit|cod|salmon)|rotten_flesh|tropical_fish|pufferfish|rabbit_stew)$/;
/** окрас по биому (WolfVariants), голоса (WolfSoundVariants) */
const PELT: [string, RegExp][] = [['spotted', /savanna/], ['snowy', /^grove$/], ['black', /^old_growth_pine_taiga$/], ['ashen', /^snowy_taiga$/], ['rusty', /jungle/], ['woods', /^forest$/], ['chestnut', /^old_growth_spruce_taiga$/], ['striped', /badlands/]];
const VOICES = ['', 'puglin', 'sad', 'angry', 'grumpy', 'big', 'cute'];

/** BegGoal: у игрока кость или мясо — смотрит, склонив голову */
function beg(b: Brain, prio: number) {
  const s = S(b), { env } = b; let t = 0;
  const asked = () => { const p = env.player(); return p && b.far(p) <= 64 && env.hold().some(h => h === 'bone' || FOODS.test(h)) ? p : null; };
  b.goal(prio, LOOK, {
    can: () => { const p = asked(); return !!p && b.see(p); }, go: () => t > 0 && !!asked(),
    start: () => { s.begs = true; t = Math.ceil((40 + b.rnd.int(40)) / 2); }, stop: () => { s.begs = false; }, tick: () => { const p = env.player(); if (p) b.watch(p); t--; },
  });
}
/** Wolf.aiStep и Wolf.tick: вышел из воды и остановился — отряхивается 2 секунды */
function dry(b: Brain, wet: boolean, shook: (pitch: number) => void) {
  const { e, rnd: r } = b, s = S(b); if (s.soaked && s.shake < 0 && b.done() && e.onGround) s.shake = s.shakeO = 0;
  updateAnger(b); if (e.hp <= 0) { s.soaked = false; s.shake = -1; return; }
  if (wet) { s.soaked = true; s.shake = -1; return; } if (s.shake < 0) return;
  if (s.shake === 0) shook(shaky(r));
  s.shakeO = s.shake; s.shake = f32(s.shake + f32(.05)); if (s.shakeO >= 2) { s.soaked = false; s.shake = -1; s.shakeO = 0; }
  if (s.shake > f32(.4)) for (let n = Math.trunc(f32(msin(f32(f32(s.shake - f32(.4)) * f32(Math.PI))) * 7)); n > 0; n--) { r.float(); r.float(); } // капли
}
/** приручён, сел или встал: путь и цель забыты */
const calm = (b: Brain) => { b.path = null; b.foe = null; b.jumping = false; };

export const wolf: Kind = {
  ...animal, w: .6, h: .85, eye: .68, baby: [.3, .425, .34375], hp: 8, vol: .4, speed: f32(.3), hit: 4, tame: true, food: FOODS, loot: [], malus: { ...animal.malus, [PT.SNOW]: -1, [PT.ON_SNOW]: -1 },
  goals: b => {
    float(b); panic(b, 1.5, keepOwner(b)); sit(b, 2);
    avoid(b, 3, 24, 1.5, 1.5, nearest(b, /^(trader_)?llama$/, 24), undefined, t => !b.e.tame && ((t as Mob).might ?? 3) >= b.rnd.int(5), () => { b.foe = null; }); // чем сильнее лама, тем скорее дикий волк уйдёт
    leap(b, 4); melee(b, 5, { always: true }); followOwner(b, 6, 2); breed(b, 7, 1, o => !!o.tame && !o.pose, () => !!b.e.tame); stroll(b, 8); beg(b, 9); watch(b, 10, 8); idle(b, 10);
    protect(b, 1, 'by'); protect(b, 2, 'hit'); avenge(b, 3, true); player(b, 4, () => false, () => atPlayer(b));
    wildPrey(b, 5, /^(sheep|rabbit|fox)$/); wildPrey(b, 6, /^turtle$/, hatchling); prey(b, 7, /^(skeleton|stray|bogged|parched|wither_skeleton)$/, false);
  },
  maxHp: e => e.tame ? 40 : 8,
  hatch: (w, e, x, y, z) => { e.color = 'red'; e.skin = PELT.find(p => p[1].test(w.env.biome(x, y, z)))?.[0] ?? ''; e.voiced = VOICES[Math.floor(w.env.random() * 7)]; },
  child: (w, a, b, r) => { const skin = (r.int(2) ? a : b).skin, voiced = VOICES[r.int(7)]; return a.tame ? { skin, voiced, tame: true, hp: 40, color: mixed(a.color, b.color, w.env.random) } : { skin, voiced, color: 'red' }; },
  use: (w, e, item, b) => { // Wolf.mobInteract
    const food = FOODS.test(item), dye = dyeOf(item);
    if (!e.tame) {
      if (item !== 'bone' || isAngry(b)) return;
      if (b.rnd.int(3) === 0) { e.tame = e.sit = true; e.hp = 40; calm(b); w.env.hearts(e, 7); } else w.env.smoke(e); return 'fed';
    }
    if (food && e.hp < 40) { e.hp = Math.min(40, e.hp + 2 * (FOOD[item]?.[0] ?? 1)); return 'fed'; }
    if (dye && dye !== e.color) { e.color = dye; return 'dye'; }
    if (food && hungry(e)) return; e.sit = !e.sit; calm(b); return 'sit';
  },
  tick: (w, e, b) => dry(b, w.rained(e), pitch => w.env.sound(e, 'entity.wolf.shake', .4, pitch)),
  hurt: (e, _by, _b, harm) => { e.sit = false; return harm(); }, fears: by => !(by.fall || by.dir || by.blast || by.player || by.by !== undefined), // пугается только огня, лавы и кактуса
  sound: (e, b, what) => `${petVoice(e)}.${what !== 'ambient' ? what : isAngry(b) ? 'growl' : b.rnd.int(3) === 0 ? e.tame && e.hp < 20 ? 'whine' : 'pant' : 'ambient'}`,
  coat: petCoat, act: (_e, b) => { const s = S(b); return (isAngry(b) ? 16 : 0) | (s.begs ? 64 : 0) | (s.shake >= 0 ? 128 : 0) | (s.soaked ? 256 : 0); },
};

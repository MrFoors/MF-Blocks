// Белый медведь (PolarBear): сам не трогает, пока рядом с медвежонком нет игрока; ударили — злится, медвежонка — вступаются взрослые; перед ударом встаёт на дыбы
// ponytail: на лис охотиться не на кого — лисы ещё нет
import { f32 } from '../base.ts';
import { drop, animal, type Kind } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { atPlayer, updateAnger } from '../ai/anger.ts';
import { followParent } from '../ai/goal/animal.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, ramble } from '../ai/goal/move.ts';
import { avenge, keep, nobody, player } from '../ai/goal/target.ts';

const S = state(() => ({ /** на дыбах; через сколько тиков снова зарычит */ up: false, roar: 0 }));

/** PolarBearMeleeAttackGoal: бьёт; рядом — встаёт за полсекунды до удара и рычит */
function maul(b: Brain, prio: number) {
  const s = S(b), { e, env } = b;
  melee(b, prio, {
    always: true, speed: 1.25, over: () => { s.up = false; }, lunge: (t, wait) => {
      if (wait <= 0 && b.near(t) && b.see(t)) { env.strike(e, t); s.up = false; return 20; }
      const r = (t.wide ? t.wide * 2 : .6) + 3; if (!(b.far(t) < r * r)) { s.up = false; return 20; }
      if (wait <= 0) { s.up = false; wait = 20; } if (wait <= 10) { s.up = true; if (s.roar <= 0) { env.say(e, 'entity.polar_bear.warning'); s.roar = 40; } } return wait;
    },
  });
}
/** PolarBearAttackPlayersGoal: игрок ближе 10 блоков, а рядом медвежонок */
function guard(b: Brain, prio: number) {
  const st = { un: 0, lim: 30, id: null }, { e, env } = b;
  b.hunt(prio, {
    can: () => { if (e.age < 0 || b.rnd.int(10) !== 0 || env.safe()) return false; const p = env.player(), h = env.eye(), d = Math.max(10 * (h > 1 && h < 1.5 ? .8 : 1), 2); return !!p && b.far(p) <= d * d && b.see(p) && env.kin(e, 8, 4).some(o => o.age < 0); },
    go: () => keep(b, st, true, 10), start: () => { b.foe = -1; st.un = 0; }, stop: () => { b.foe = null; },
  });
}

export const polar_bear: Kind = {
  ...animal, w: 1.4, h: 1.4, eye: f32(f32(1.4) * f32(.85)), baby: [.7, .7, .34375], hp: 30, speed: .25, range: 20, hit: 6, wade: .98, loot: [drop('cod|cod|cod|salmon', 0, 2)],
  goals: b => {
    float(b); maul(b, 1); panic(b, 2); followParent(b, 4, 1.25); ramble(b, 5); watch(b, 6, 6); idle(b, 7);
    avenge(b, 1, false, () => b.e.age < 0); guard(b, 2); player(b, 3, () => false, () => atPlayer(b)); nobody(b, 4);
  },
  fears: (by, e) => e.age < 0 ? !by.fall : !(by.fall || by.dir || by.blast || by.player || by.by !== undefined), // взрослый пугается только огня, лавы и кактуса
  tick: (_w, _e, b) => { const s = S(b); if (s.roar > 0) s.roar--; updateAnger(b); },
  sound: (e, _b, what) => 'polar_bear.' + (what === 'ambient' && e.age < 0 ? 'ambient_baby' : what), act: (_e, b) => S(b).up ? 64 : 0,
};

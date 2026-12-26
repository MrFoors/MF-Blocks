// Ведьма (Witch): бросает зелья — издалека замедление, потом яд, вблизи слабость, а дальше вред; сама пьёт лечение, огнестойкость, скорость и подводное дыхание.
// В набеге лечит своих (NearestHealableRaiderTargetGoal)
import { brewOf } from '../../world/potion.ts';
import { f32 } from '../base.ts';
import { drop, monster, type Kind, type Mob } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { march } from '../ai/goal/patrol.ts';
import { raid } from '../ai/goal/raid.ts';
import { ranged } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, stroll } from '../ai/goal/move.ts';
import { avenge, find, keep, player, type Memo } from '../ai/goal/target.ts';
import { RAIDER } from './illager.ts';

const S = state(() => ({ /** что пьёт и сколько тиков осталось */ potion: '', left: 0, /** своих лечит не чаще раза в 5 секунд; пока ждёт — на игрока не нападает */ rest: 0 })), SPEED = .25;
const JUNK = ['glowstone_dust', 'sugar', 'spider_eye', 'glass_bottle', 'gunpowder', 'stick', 'stick'];
function heal(b: Brain) {
  const st: Memo = { un: 0, lim: 30, id: null }; let t: Mob | null = null;
  b.hunt(2, { can: () => S(b).rest <= 0 && !!b.rnd.int(2) && !!b.env.raids.active(b.e) && !!(t = find(b, /^(vindicator|pillager|evoker|ravager)$/)), go: () => keep(b, st), start: () => { S(b).rest = 100; b.foe = t!.id; st.un = 0; }, stop: () => { b.foe = null; } });
}
export const witch: Kind = {
  ...monster, raids: true, w: .6, h: 1.95, eye: f32(1.62), hp: 26, speed: SPEED, swims: true, shines: true, ward: f32(.15), loot: [drop('redstone', 4, 8)],
  dies: (w, e) => { const R = w.env.random, n = (k: number) => Math.floor(R() * k); for (let i = 1 + n(3); i > 0; i--) { const id = JUNK[n(7)], k = w.more(e, id, n(3)); if (k) w.env.drop(e, 0, id, k); } },
  goals: b => { march(b); raid(b); float(b); ranged(b, 2, 1, 60, 10); stroll(b, 2); watch(b, 3, 8); idle(b, 3); avenge(b, 1, false, undefined, RAIDER); heal(b); player(b, 3, () => S(b).rest > 0); },
  wake: (w, e, b) => { // Witch.aiStep
    if (e.hp <= 0) return; const s = S(b), r = b.rnd; s.rest--; const has = (id: string) => !!e.fx?.has(id);
    if (s.potion) { if (s.left-- <= 0) { for (const [id, t, a] of brewOf(s.potion).list) w.afflict(e, id, t, a); s.potion = ''; e.speed = undefined; } }
    else {
      const t = b.enemy(), p = r.float() < f32(.15) && w.dunked(e) && !has('water_breathing') ? 'water_breathing' : r.float() < f32(.15) && e.fire! > 0 && !has('fire_resistance') ? 'fire_resistance' : r.float() < f32(.05) && e.hp < 26 ? 'healing' : r.float() < .5 && t && !has('speed') && b.far(t) > 121 ? 'swiftness' : '';
      if (p) { s.potion = p; s.left = 32; e.speed = 0; w.env.sound(e, 'entity.witch.drink', 1, f32(f32(.8) + f32(r.float() * f32(.4)))); }
    }
    if (r.float() < f32(7.5e-4)) w.env.spell(e, 'witch');
  },
  throws: (w, e, t, b) => { // performRangedAttack
    if (S(b).potion) return; const d = Math.sqrt((t.x + t.vx - e.x) ** 2 + (t.z + t.vz - e.z) ** 2), v = w.env.vitals(t);
    if (t.kind === 'mob' && RAIDER.test((t as Mob).type)) { w.env.potion(e, t, v.hp <= 4 ? 'healing' : 'regeneration'); b.foe = null; } else w.env.potion(e, t, d >= 8 && !v.fx('slowness') ? 'slowness' : v.hp >= 8 && !v.fx('poison') ? 'poison' : d <= 3 && !v.fx('weakness') && b.rnd.float() < .25 ? 'weakness' : 'harming');
    w.env.sound(e, 'entity.witch.throw', 1, f32(f32(.8) + f32(b.rnd.float() * f32(.4))));
  },
  act: (_e, b) => S(b).potion ? 512 : 0, coat: (_e, b) => b ? S(b).potion : '',
};

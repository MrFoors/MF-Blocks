// Разбойники (AbstractIllager): поборник (Vindicator) с топором и разбойник (Pillager) с арбалетом. Своих не бьют, маленьких жителей не трогают.
// Патруль — ai/goal/patrol.ts, появляется в special.ts. Набег — ai/goal/raid.ts. ponytail: «Джонни» — когда мобам можно будет давать имена
import { f32 } from '../base.ts';
import { drop, monster, type Kind, type Mob } from '../mob.ts';
import { LOOK, MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { melee } from '../ai/goal/attack.ts';
import { hold, march } from '../ai/goal/patrol.ts';
import { push, raid, smash } from '../ai/goal/raid.ts';
import { OMINOUS, RAIDER, crown } from '../raid.ts';
import { charmsOf } from '../../player/charms.ts';
import { watch, watchMob } from '../ai/goal/look.ts';
import { float, ramble } from '../ai/goal/move.ts';
import { avenge, player, prey } from '../ai/goal/target.ts';

export { OMINOUS, RAIDER, crown };
export const ILLAGER = /^(vindicator|pillager|evoker)$/;
/** свои для вызывателя (considersEntityAsAlly): разбойники и их вредины */
export const allied = (t: Mob, find: (id: number) => Mob | null) => ILLAGER.test(t.type) || t.type === 'vex' && t.mem?.own !== undefined && ILLAGER.test(find(t.mem.own)?.type ?? '');
/** оружие выпадает, только если убил игрок (8,5 %). ponytail: целое, в игре — потрёпанное */
const arms = (id: string) => drop(id, 1, 1, { player: true, chance: .085, gear: true });
/** появился сам, яйцом, из рассадника — каждый семнадцатый с флагом (PatrollingMonster.finalizeSpawn; разоритель и ведьма — нет) */
export const illager: Omit<Kind, 'goals' | 'loot'> = {
  ...monster, raids: true, perch: .6, w: .6, h: 1.95, eye: f32(f32(1.95) * f32(.85)), hp: 24, speed: f32(.35), swims: true, /* скучает и в темноте (Raider.updateNoActionTime) */ shines: true, spares: (_e, _id, o) => o?.type === 'villager' && o.age < 0, hatch: (w, e) => { if (w.env.random() < f32(.06)) crown(e); },
};
export const vindicator: Kind = {
  ...illager, range: 12, hit: 13 /* 5 и железный топор */, loot: [drop('emerald', 0, 1, { player: true }), arms('iron_axe')],
  think: b => { b.doors = !!b.env.raids.near(b.cell()); }, power: e => e.tool ? 5 : 13,
  goals: b => { march(b); raid(b); float(b); smash(b, 2, MOVE, 2, () => !!b.env.raids.active(b.e) && b.rnd.int(5) === 0, () => !!b.env.raids.active(b.e)); push(b, 3); hold(b, 4); melee(b, 5); avenge(b, 1, true, undefined, RAIDER); player(b, 2); prey(b, 3, /^(villager|wandering_trader)$/); prey(b, 3, /^iron_golem$/); ramble(b, 8, .6); watch(b, 9, 3, undefined, 1); watchMob(b, 10, 8, /./, f32(.02)); },
};

const S = state(() => ({ /** сколько тиков натягивает, −1 — нет; заряжен */ pull: -1, loaded: false }));
/** RangedCrossbowAttackGoal: дальше 8 блоков подходит, заряжает 25 тиков, ждёт 1–2 секунды и стреляет */
function crossbow(b: Brain, prio: number) {
  const { e, env, rnd: r } = b, s = S(b), can = () => !!b.enemy(); let now: 'empty' | 'pull' | 'loaded' | 'ready' = 'empty', seen = 0, wait = 0, again = 0; const call = (ev: string) => env.sound(e, 'item.crossbow.loading_' + ev, .5, 1);
  b.goal(prio, MOVE | LOOK, {
    every: true, can, go: can, stop: () => { b.angry = false; b.foe = null; seen = 0; if (s.pull >= 0) { s.pull = -1; s.loaded = false; } },
    tick: () => {
      const t = b.enemy(); if (!t) return; const see = b.see(t); if (see !== seen > 0) seen = 0; if (see) seen++; else seen--;
      const go = (b.far(t) > 64 || seen < 5) && wait === 0; if (go) { if (--again <= 0) { b.moveToward(foot(t), now === 'empty' ? 1 : .5); again = 20 + r.int(21); } } else { again = 0; b.path = null; }
      b.watch(t, 30, 30);
      if (now === 'empty') { if (!go) { s.pull = 0; now = 'pull'; } }
      else if (now === 'pull') {
        if (s.pull < 0) now = 'empty'; const q = charmsOf(e.tool).quick_charge ?? 0, full = 25 - 5 * q; if (s.pull === Math.ceil(full / 5)) { if (q) env.sound(e, 'item.crossbow.quick_charge_' + q, .5, 1); else call('start'); } else if (s.pull === Math.ceil(full / 2) && !q) call('middle');
        if (s.pull >= full) { call('end'); s.pull = -1; s.loaded = true; now = 'loaded'; wait = 20 + r.int(20); }
      } else if (now === 'loaded') { if (--wait === 0) now = 'ready'; }
      else if (see) { env.hurl(e, t, 'bolt'); env.sound(e, 'item.crossbow.shoot', 1, 1); s.loaded = false; b.noAction = 0; now = 'empty'; }
    },
  });
}
export const pillager: Kind = {
  ...illager, range: 32, hit: 5, loot: [arms('crossbow')], value: () => 0,
  goals: b => { march(b); raid(b); float(b); hold(b, 2); crossbow(b, 3); ramble(b, 8, .6); watch(b, 9, 15, undefined, 1); watchMob(b, 10, 15, /./, f32(.02)); avenge(b, 1, true, undefined, RAIDER); player(b, 2); prey(b, 3, /^(villager|wandering_trader)$/, false); prey(b, 3, /^iron_golem$/); },
  dies: (w, e) => { if (!e.patrol?.chief || w.env.raids.near([e.x, e.y, e.z].map(Math.floor))) return; const n = Math.floor(w.env.random() * 5); w.env.toss({ id: 'minecraft:ominous_bottle', count: 1, ...(n ? { components: { 'minecraft:ominous_bottle_amplifier': n } } : {}) }, [e.x, e.y, e.z], 10); },
  wake: (_w, _e, b) => { const s = S(b); if (s.pull >= 0) s.pull++; }, act: (_e, b) => (S(b).pull >= 0 ? 4 : 0) | (S(b).loaded ? 512 : 0),
};

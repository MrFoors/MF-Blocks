// Разбойники (AbstractIllager): поборник (Vindicator) с топором и разбойник (Pillager) с арбалетом. Своих не бьют, маленьких жителей не трогают.
// Патруль — ai/goal/patrol.ts, появляется в special.ts. ponytail: набегов нет — поэтому двери не ломают, по деревне не ходят и не празднуют; «Джонни» — когда мобам можно будет давать имена
import { f32 } from '../base.ts';
import { drop, monster, type Kind, type Mob } from '../mob.ts';
import { LOOK, MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { melee } from '../ai/goal/attack.ts';
import { hold, march } from '../ai/goal/patrol.ts';
import { watch, watchMob } from '../ai/goal/look.ts';
import { float, ramble } from '../ai/goal/move.ts';
import { avenge, player, prey } from '../ai/goal/target.ts';

export const RAIDER = /^(vindicator|pillager|evoker|ravager|witch)$/, ILLAGER = /^(vindicator|pillager|evoker)$/;
/** свои для вызывателя (considersEntityAsAlly): разбойники и их вредины */
export const allied = (t: Mob, find: (id: number) => Mob | null) => ILLAGER.test(t.type) || t.type === 'vex' && t.mem?.own !== undefined && ILLAGER.test(find(t.mem.own)?.type ?? '');
const P = (pattern: string, color: string) => ({ pattern: 'minecraft:' + pattern, color });
/** зловещий флаг (Raid.getOminousBannerInstance) — те же свойства, что в творческом инвентаре (assets/tabs.ts; сверяет tests/special.test.ts) */
export const OMINOUS = { id: 'minecraft:white_banner', count: 1, components: { 'minecraft:banner_patterns': [P('rhombus', 'cyan'), P('stripe_bottom', 'light_gray'), P('stripe_center', 'gray'), P('border', 'light_gray'), P('stripe_middle', 'black'), P('half_horizontal', 'light_gray'), P('circle', 'light_gray'), P('border', 'black')], 'minecraft:tooltip_display': { hidden_components: ['minecraft:banner_patterns'] }, 'minecraft:item_name': { translate: 'block.minecraft.ominous_banner' }, 'minecraft:rarity': 'uncommon' } };
/** главарь: зловещий флаг на голове, выпадает всегда */
export const crown = (e: Mob) => { (e.patrol ??= {}).chief = true; e.worn = [null, null, null, OMINOUS]; e.sure = [3]; };
/** оружие выпадает, только если убил игрок (8,5 %). ponytail: целое, в игре — потрёпанное */
const arms = (id: string) => drop(id, 1, 1, { player: true, chance: .085 });
/** появился сам, яйцом, из рассадника — каждый семнадцатый с флагом (PatrollingMonster.finalizeSpawn; разоритель и ведьма — нет) */
export const illager: Omit<Kind, 'goals' | 'loot'> = {
  ...monster, w: .6, h: 1.95, eye: f32(f32(1.95) * f32(.85)), hp: 24, speed: f32(.35), swims: true, /* скучает и в темноте (Raider.updateNoActionTime) */ shines: true, spares: (_e, _id, o) => o?.type === 'villager' && o.age < 0, hatch: (w, e) => { if (w.env.random() < f32(.06)) crown(e); },
};
export const vindicator: Kind = {
  ...illager, range: 12, hit: 13 /* 5 и железный топор */, loot: [drop('emerald', 0, 1, { player: true }), arms('iron_axe')],
  goals: b => { march(b); float(b); hold(b, 4); melee(b, 5); avenge(b, 1, true, undefined, RAIDER); player(b, 2); prey(b, 3, /^(villager|wandering_trader)$/); prey(b, 3, /^iron_golem$/); ramble(b, 8, .6); watch(b, 9, 3, undefined, 1); watchMob(b, 10, 8, /./, f32(.02)); },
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
        if (s.pull < 0) now = 'empty'; if (s.pull === 5) call('start'); else if (s.pull === 13) call('middle');
        if (s.pull >= 25) { call('end'); s.pull = -1; s.loaded = true; now = 'loaded'; wait = 20 + r.int(20); }
      } else if (now === 'loaded') { if (--wait === 0) now = 'ready'; }
      else if (see) { env.hurl(e, t, 'bolt'); env.sound(e, 'item.crossbow.shoot', 1, 1); s.loaded = false; b.noAction = 0; now = 'empty'; }
    },
  });
}
export const pillager: Kind = {
  ...illager, range: 32, hit: 5, loot: [drop('arrow', 0, 2), arms('crossbow')], value: () => 0,
  goals: b => { march(b); float(b); hold(b, 2); crossbow(b, 3); ramble(b, 8, .6); watch(b, 9, 15, undefined, 1); watchMob(b, 10, 15, /./, f32(.02)); avenge(b, 1, true, undefined, RAIDER); player(b, 2); prey(b, 3, /^(villager|wandering_trader)$/, false); prey(b, 3, /^iron_golem$/); },
  dies: (w, e) => { if (!e.patrol?.chief) return; const n = Math.floor(w.env.random() * 5); w.env.toss({ id: 'minecraft:ominous_bottle', count: 1, ...(n ? { components: { 'minecraft:ominous_bottle_amplifier': n } } : {}) }, [e.x, e.y, e.z], 10); },
  wake: (_w, _e, b) => { const s = S(b); if (s.pull >= 0) s.pull++; }, act: (_e, b) => (S(b).pull >= 0 ? 4 : 0) | (S(b).loaded ? 512 : 0),
};

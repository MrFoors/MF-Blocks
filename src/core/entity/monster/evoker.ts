// Вызыватель (Evoker, SpellcasterIllager): призывает вредин, поднимает из земли клыки, перекрашивает синих овец в красных; от игрока отходит
import { entityOrder, f32 } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { info, sturdy } from '../../world/game.ts';
import { griefs, drop, type Kind, type Mob } from '../mob.ts';
import { LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { atan2 } from '../ai/angles.ts';
import { march } from '../ai/goal/patrol.ts';
import { raid } from '../ai/goal/raid.ts';
import { watch, watchMob } from '../ai/goal/look.ts';
import { avoid, float, player as near, ramble } from '../ai/goal/move.ts';
import { avenge, player, prey } from '../ai/goal/target.ts';
import { RAIDER, illager } from './illager.ts';

const PI = f32(Math.PI);
const S = state(() => ({ /** сколько тиков ещё колдует; что: 512 — призыв, 1024 — клыки, 2048 — овца */ cast: 0, spell: 0, sheep: null as Mob | null }));

/** SpellcasterUseSpellGoal: warm тиков готовится (руки уже подняты), потом срабатывает; всего колдует time, следующий раз — не раньше чем через every */
function spell(b: Brain, prio: number, o: { act: number, time: number, every: number, warm?: number, sound: string, can: () => boolean, go: () => boolean, cast: () => void, over?: () => void }) {
  const { e, env } = b, s = S(b); let wait = 0, next = 0; const call = (ev: string) => env.sound(e, 'entity.evoker.' + ev, 1, 1);
  b.goal(prio, 0, {
    can: () => s.cast === 0 && e.tickCount >= next && o.can(), go: () => o.go() && wait > 0, stop: o.over,
    start: () => { wait = Math.ceil((o.warm ?? 20) / 2); s.cast = o.time; next = e.tickCount + o.every; call('prepare_' + o.sound); s.spell = o.act; },
    tick: () => { if (--wait === 0) { o.cast(); call('cast_spell'); } },
  });
}
/** EvokerAttackSpellGoal: рядом — два кольца клыков вокруг себя, дальше 3 блоков — ряд из 16 к цели */
function fangs(b: Brain) {
  const { e, env } = b, t = b.enemy()!, low = Math.floor(Math.min(t.y, e.y)) - 1, high = Math.max(t.y, e.y) + 1, turn = f32(atan2(t.z - e.z, t.x - e.x));
  const bite = (r: number, a: number, wait: number) => {
    const x = e.x + mcos(a) * r, z = e.z + msin(a) * r, X = Math.floor(x), Z = Math.floor(z), at = (y: number) => { const s = y < env.minY ? null : env.get(X, y, Z); return s ? info(s) : null; };
    for (let y = Math.floor(high); y >= low; y--) { // сверху вниз — первый блок с целым верхом
      const floor = at(y - 1); if (!(y - 1 < env.minY || floor && sturdy(floor, 'up'))) continue;
      env.fangs(e, x, y + Math.max(0, ...at(y)?.collision.map(q => q[4] + .5) ?? []), z, a, wait); return;
    }
  };
  if (b.far(t) < 9) { for (let i = 0; i < 5; i++) bite(1.5, f32(turn + f32(f32(i * PI) * f32(.4))), 0); for (let i = 0; i < 8; i++) bite(2.5, f32(f32(turn + f32(f32(f32(i * PI) * 2) / 8)) + f32(Math.PI * 2 / 5)), 3); }
  else for (let i = 0; i < 16; i++) bite(1.25 * (i + 1), turn, i);
}
/** EvokerSummonSpellGoal: три вредины рядом, живут 30–119 секунд */
function vexes(b: Brain) {
  const { e, env, rnd: r } = b;
  for (let i = 0; i < 3; i++) { const c = b.cell(), x = c[0] - 2 + r.int(5), y = c[1] + 1, z = c[2] - 2 + r.int(5); env.born('vex', x + .5, y, z + .5).mem = { own: e.id, at: [x, y, z], life: 20 * (30 + r.int(90)) }; }
}
export const evoker: Kind = {
  ...illager, range: 12, speed: .5, xp: 10, loot: [drop('totem_of_undying', 1, 1), drop('emerald', 0, 1, { player: true })],
  goals: b => {
    const { e, env, rnd: r } = b, s = S(b), foe = () => !!b.enemy(); march(b); raid(b); float(b);
    b.goal(1, MOVE | LOOK, { can: () => s.cast > 0, go: () => s.cast > 0, start: () => { b.path = null; }, stop: () => { s.spell = 0; }, tick: () => { const t = b.enemy() ?? s.sheep; if (t) b.watch(t, 75, 40); } });
    avoid(b, 2, 8, .6, 1, near(b, 8));
    spell(b, 4, { act: 512, time: 100, every: 340, sound: 'summon', can: () => foe() && r.int(8) + 1 > env.kin(e, 16, 16, /^vex$/).filter(o => o.hp > 0 && b.far(o) <= 256).length, go: foe, cast: () => vexes(b) });
    spell(b, 5, { act: 1024, time: 40, every: 100, sound: 'attack', can: foe, go: foe, cast: () => fangs(b) });
    spell(b, 6, {
      act: 2048, time: 60, every: 140, warm: 40, sound: 'wololo', go: () => !!s.sheep, over: () => { s.sheep = null; }, cast: () => { const o = s.sheep; if (o && o.hp > 0) env.dye(o, 'red'); },
      can: () => { if (foe() || !griefs(env)) return false; const l = entityOrder(env.kin(e, 16, 4, /^sheep$/)).filter(o => o.hp > 0 && o.color === 'blue' && b.far(o) <= 256 && b.see(o)); if (!l.length) return false; s.sheep = l[r.int(l.length)]; return true; },
    });
    ramble(b, 8, .6); watch(b, 9, 3, undefined, 1); watchMob(b, 10, 8, /./, f32(.02));
    avenge(b, 1, true, undefined, RAIDER); player(b, 2, undefined, undefined, 150); prey(b, 3, /^(villager|wandering_trader)$/, false); prey(b, 3, /^iron_golem$/, false);
  },
  think: b => { const s = S(b); if (s.cast > 0) s.cast--; }, act: (_e, b) => S(b).cast > 0 ? S(b).spell : 0,
};

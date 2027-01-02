// Лама (Llama) и лама торговца (TraderLlama): приручается верхом, но управлять нельзя; носит сундук (3 места за каждую силу) и ковёр; обидели или рядом дикий волк — плюёт.
// На поводке — ведёт караван: свободные ламы (до десяти) идут за ней цепочкой. ponytail: лама торговца сама не исчезает — торговец у нас тоже не уходит
import { box, f32 } from '../base.ts';
import { drop, shaky, tone, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { DYES } from '../../world/gen/items.ts';
import { MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { ranged } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, stroll } from '../ai/goal/move.ts';
import { avenge, keep, prey } from '../ai/goal/target.ts';
import { untie } from '../leash.ts';
import { crazy, feed, full, genHp, heal, mad, parent, S as horseS, steed, traits } from './horse.ts';

const S = state(() => ({ /** плюнула — обида прошла */ spat: false, /** караван: за кем идёт, кто за ней */ head: null as Mob | null, tail: null as Mob | null })), HAY = /^hay_block$/, FEED = { wheat: [2, 10, 3], hay_block: [10, 90, 6] }, SKINS = ['creamy', 'white', 'brown', 'gray'], carpet = (item: string) => { const c = /^(\w+)_carpet$/.exec(item)?.[1]; return c && DYES[c + '_dye'] ? c : undefined; };
const might = (e: Mob) => e.might ?? 3;

/** LlamaFollowCaravanGoal: за ламой на поводке — цепочкой, в двух блоках; отстала дальше 26 — быстрее */
function caravan(b: Brain, prio: number) {
  const s = S(b), { e, env } = b, of = (o: Mob) => S(env.mind(o)); let k = f32(2.1), wait = 0;
  const first = (o: Mob, n: number): boolean => { const h = n > 8 ? null : of(o).head; return !!h && (!!h.leash || first(h, n + 1)); };
  b.goal(prio, MOVE, {
    can: () => {
      if (e.leash || s.head) return false; const near = env.kin(e, 9, 4, /^(trader_)?llama$/); let t: Mob | null = null, d = Number.MAX_VALUE;
      for (const ok of [(o: Mob) => !!of(o).head, (o: Mob) => !!o.leash]) if (!t) for (const o of near) if (ok(o) && !of(o).tail && !(b.far(o) > d)) { d = b.far(o); t = o; }
      if (!t || d < 4 || !t.leash && !first(t, 1)) return false; s.head = t; of(t).tail = e; return true;
    },
    go: () => {
      const h = s.head; if (!h || h.hp <= 0 || h.removed || !first(e, 0)) return false;
      if (b.far(h) > 676) { if (k <= 3) { k *= 1.2; wait = 20; return true; } if (wait === 0) return false; } if (wait > 0) wait--; return true;
    },
    stop: () => { if (s.head) of(s.head).tail = null; s.head = null; k = 2.1; },
    tick: () => { const h = s.head; if (!h || Array.isArray(e.leash?.to)) return; const x = h.x - e.x, y = h.y - e.y, z = h.z - e.z, n = Math.sqrt(x * x + y * y + z * z), q = n < 1e-5 ? 0 : Math.max(f32(n) - 2, 0) / n; b.moveTo([e.x + x * q, e.y + y * q, e.z + z * q].map(Math.floor), k); },
  });
}
/** TraderLlamaDefendWanderingTraderGoal: кто ранил торговца, у которого она на поводке, — в того и плюёт */
function guard(b: Brain, prio: number) {
  const st = { un: 0, lim: 60, id: null as number | null }, { env } = b; let at = 0; const blow = () => { const l = b.e.leash?.to, o = typeof l === 'number' ? env.find(l) : null; return o?.type === 'wandering_trader' ? env.mind(o).hurtBy : null; };
  b.hunt(prio, { can: () => { const h = blow(); return !!h && h.at !== at && !!b.enemy(h.id) && b.atHome(foot(b.enemy(h.id)!)); }, go: () => keep(b, st, false), stop: () => { b.foe = st.id = null; }, start: () => { const h = blow()!; b.foe = st.id = h.id; at = h.at; st.un = 0; } });
}

export const llama: Kind = {
  ...steed, tread: undefined, fell: (e, w) => { const n = Math.floor((e.fall + 1e-6 - 6) * .5); if (n > 0 && e.hp > 0) { if (e.rider) w.env.riderFell(n); w.hurt(e, n, { fall: true }); } },
  w: f32(.9), h: f32(1.87), eye: f32(1.7765), baby: [f32(f32(.9) * .5), f32(f32(1.87) * .5), f32(f32(1.7765) * .5)], seat: 1.37, seatBack: .3, speed: f32(.175), leap: .5, trek: 40, loot: [drop('leather', 0, 2)],
  goals: b => {
    const s = S(b), trader = b.e.type === 'trader_llama';
    float(b); crazy(b, 1, 1.2, 30); caravan(b, 2); ranged(b, 3, 1.25, 40, 20); panic(b, 1.2, undefined, undefined, 3); breed(b, 4, 1, o => parent(b.e) && parent(o), undefined, trader ? /^trader_llama$/ : /^(trader_)?llama$/); tempt(b, 5, 1.25, HAY);
    followParent(b, 6, 1, () => !s.head); stroll(b, 7, .7); watch(b, 8, 6); idle(b, 9); if (trader) panic(b, 2);
    avenge(b, 1, false, undefined, undefined, () => s.spat && !(s.spat = false)); if (trader) guard(b, 1); prey(b, 2, /^wolf$/, false, 8, undefined, o => !o.tame, 4);
    if (trader) { prey(b, 2, /^(zombie|husk|drowned|zombie_villager)$/); prey(b, 2, /^(vindicator|pillager)$/); }
  },
  throws: (w, e, t, b) => { w.env.lob(e, t, 'llama_spit'); w.env.sound(e, 'entity.llama.spit', 1, shaky(b.rnd)); S(b).spat = true; },
  use: (w, e, item, b) => {
    if (e.rider) return null; const color = carpet(item);
    if (item === 'shears' && e.barding) { w.env.drop(e, 1.37, e.barding + '_carpet', 1); e.barding = undefined; w.env.sound(e, 'item.llama_carpet.unequip', 1, 1); return 'shear'; }
    if (item in FEED) return feed(w, e, b, item, FEED, HAY, 30) ? 'fed' : null; if (item && !e.tame) { mad(w, e, b); return 'sit'; }
    if (item === 'chest' && !e.pack) { e.pack = []; w.env.sound(e, 'entity.llama.chest', 1, shaky(b.rnd)); return 'fed'; }
    if (e.age < 0) return null; if (color && !e.barding) { e.barding = color; w.env.sound(e, 'entity.llama.swag', 1, 1); b.rnd.double(); return 'fed'; }
    return typeof e.leash?.to === 'number' && w.env.list.some(o => o.id === e.leash!.to && (o as Mob).type === 'wandering_trader') ? null : 'ride'; // лама торговца на поводке не везёт
  },
  live: (_w, e, b) => { if (e.hp > 0 && b.rnd.int(900) === 0) heal(e, 1); },
  hurt: (_e, _by, b, harm) => { const ok = harm(); if (ok) b.rnd.int(3); return ok; },
  dies: (w, e) => { if (e.barding) w.env.drop(e, 0, e.barding + '_carpet', 1); e.barding = undefined; steed.dies!(w, e); },
  hatch: (w, e) => { const R = w.env.random, int = (n: number) => Math.floor(R() * n); e.might = 1 + int(R() < .04 ? 5 : 3); e.skin = SKINS[int(4)]; e.full = e.hp = genHp(int); },
  child: (_w, a, o, r) => { const t = traits(a, o, r); let n = r.int(Math.max(might(a), might(o))) + 1; if (r.float() < f32(.03)) n++; return { ...t, might: Math.min(5, n), skin: (r.int(2) ? a : o).skin }; },
  voice: 'llama', maxHp: full,
};
/** maybeDespawn: на поводке у торговца уходит на тик раньше него, без него — через 40 минут; приручена, привязана к другому, везёт игрока или с именем — остаётся */
export const trader_llama: Kind = { ...llama, tick: (w, e, b) => {
  llama.tick?.(w, e, b); const to = e.leash?.to, o = typeof to === 'number' ? w.env.list.find(q => q.id === to) as Mob | undefined : undefined, his = o?.type === 'wandering_trader'; if (e.tame || e.rider || e.keep || e.leash && !his) return;
  const m = e.mem ??= {}; m.stay = (his ? o!.mem?.stay ?? 0 : m.stay ?? 47999) - 1; if (m.stay <= 0) { untie(w, e, false); w.remove(e); } } };

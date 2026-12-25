// Странствующий торговец (WanderingTrader): свои сделки (три набора), опыта и уровней нет; ночью пьёт невидимость, утром – молоко; уходит от зомби и злыдней.
// ponytail: сам в мире не появляется (WanderingTraderSpawner), поэтому и не уходит через 40 минут, не идёт к колоколу и не держится места; двух лам на поводке приводит яйцо призыва (в игре – только когда он приходит сам)
import { f32 } from '../base.ts';
import { MOBS } from '../kinds.ts';
import { monster, tone, type Bargain, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { JUMP, LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { avoid, float, nearest, panic, stroll } from '../ai/goal/move.ts';
import { watch, watchMob } from '../ai/goal/look.ts';
import { check, deals, folk, quit, tradeOf } from '../ai/behavior/trade.ts';
import { sold } from './trade.ts';
import { PT, pathType } from '../ai/path.ts';

export const TRADER = 'wandering_trader';
const S = state(() => ({ /** сколько тиков ещё пьёт */ left: 0, /** невидим ли: видно только со следующего тика — поэтому пьёт дважды, как в игре */ hid: false })), QUIET = monster.quiet, M = 'minecraft:';

/** UseItemGoal: взял в руку, выпил за 32 тика, убрал */
function drink(b: Brain, item: string, done: string, need: () => boolean) {
  const { e, env } = b;
  b.goal(0, 0, {
    can: need, go: () => S(b).left > 0, start: () => { tradeOf(b).hand = { id: M + item, count: 1, ...(item === 'potion' ? { components: { [M + 'potion_contents']: { potion: M + 'invisibility' } } } : {}) }; S(b).left = 32; },
    stop: () => { tradeOf(b).hand = null; env.sound(e, `entity.${TRADER}.${done}`, 1, f32(f32(b.rnd.float() * f32(.2)) + f32(.9))); },
  });
}
/** Consumable.emitParticlesAndSounds */
function gulp(b: Brain) { const r = b.rnd; r.int(2); r.float(); r.float(); b.env.sound(b.e, `entity.${TRADER}.drink_${tradeOf(b).hand!.id === M + 'potion' ? 'potion' : 'milk'}`, .5, f32(f32(r.float() * f32(1 - f32(.9))) + f32(.9))); }
/** TradeWithPlayerGoal, LookAtTradingPlayerGoal: пока торгует — стоит и смотрит на игрока */
function serve(b: Brain) {
  const { e, env } = b, can = () => { const p = tradeOf(b).open && env.player(); return !!p && e.hp > 0 && !(e.water > 0) && e.onGround && !(e.hurt > 0) && b.far(p) <= 16; };
  b.goal(1, JUMP | MOVE, { can, go: can, start: () => { b.path = null; }, stop: () => quit(b) });
}
function gaze(b: Brain) {
  let t = 0; b.goal(1, LOOK, { can: () => tradeOf(b).open, go: () => { const p = b.env.player(); return !!p && b.far(p) <= 64 && t > 0; }, start: () => { t = Math.ceil((40 + b.rnd.int(40)) / 2); }, tick: () => { const p = b.env.player(); if (p) { b.watch(p); t--; } } });
}
/** что сделали в окне (notifyTrade, rewardTradeXp, notifyTradeUpdated) */
function act(b: Brain, w: Bargain) {
  const { e, env } = b, s = tradeOf(b), say = (what: string) => env.sound(e, `entity.${TRADER}.${what}`, 1, tone(e, b.rnd)); if (w.close) { s.open = false; return; } if (!s.open || e.hp <= 0) return;
  if (w.say !== undefined) { if (e.voice > -QUIET + 20) { e.voice = -QUIET; say(w.say ? 'yes' : 'no'); } return; }
  s.n = w.n ?? s.n; const d = deals(b)[w.buy!]; if (d && !sold(d)) { d.uses++; e.voice = -QUIET; env.xp({ ...e, y: e.y + .5 }, 3 + b.rnd.int(4), true); } env.shop(e, s.n);
}
/** WanderingTraderSpawner.tryToSpawnLlamaFor: 10 попыток найти место в 4 блоках */
function llamas(w: Mobs, e: Mob) {
  const { get, minY, random } = w.env, int = (n: number) => Math.floor(random() * n); for (let n = 0; n < 2; n++) for (let i = 0; i < 10; i++) {
    const x = Math.floor(e.x) + int(8) - 4, z = Math.floor(e.z) + int(8) - 4, y = [0, 1, -1, 2, -2].map(d => Math.floor(e.y) + d).find(y => !get(x, y, z) && !get(x, y + 1, z) && (y === minY || !!get(x, y - 1, z) && pathType(get, minY, x, y, z) === PT.WALKABLE)); if (y === undefined) continue;
    const l = w.appear('trader_llama', x + .5, y, z + .5, random() * 360); MOBS.trader_llama.hatch?.(w, l, x, y, z); l.leash = { to: e.id, spin: 0 }; break; }
}
export const wandering_trader: Kind = {
  hatch: (w, e) => llamas(w, e),
  w: .6, h: 1.95, eye: 1.62, hp: 20, speed: .7, swims: true, malus: { [PT.NEAR_FIRE]: 16, [PT.FIRE]: -1 }, quiet: QUIET, plainSteps: true, loot: [], xp: 0, value: () => 0,
  goals: b => {
    const e = b.e, unseen = () => S(b).hid, foe = (type: RegExp, dist: number) => avoid(b, 1, dist, .5, .5, nearest(b, type, dist)); folk(e).job = TRADER;
    float(b); drink(b, 'potion', 'disappeared', () => b.env.night() && !unseen()); drink(b, 'milk_bucket', 'reappeared', () => !b.env.night() && unseen());
    serve(b); foe(/^(zombie|husk|drowned|zombie_villager|zombified_piglin)$/, 8); foe(/^evoker$/, 12); foe(/^vindicator$/, 8); foe(/^vex$/, 8); foe(/^pillager$/, 15); foe(/^zoglin$/, 10);
    panic(b, .5); gaze(b); stroll(b, 8, .35); watch(b, 9, 3, undefined, 1, false, MOVE | LOOK); watchMob(b, 10, 8, /./, f32(.02));
  },
  wake: (w, e, b) => { // updatingUsingItem: глоток раз в 4 тика, допил — подействовало
    const s = S(b), h = tradeOf(b); s.hid = !!e.fx?.invisibility; if (!(s.left > 0) || !h.hand) return; if (s.left < 25 && s.left % 4 === 0) gulp(b);
    if (--s.left === 0) { gulp(b); const potion = h.hand.id === M + 'potion'; if (potion) w.afflict(e, 'invisibility', 3600); else e.fx = undefined; h.hand = { id: M + (potion ? 'glass_bottle' : 'bucket'), count: 1 }; }
  },
  use: (_w, e, _item, b) => { const s = tradeOf(b); if (s.open || !deals(b).length) return null; s.open = true; s.n = 0; b.env.shop(e, 0); return 'sit'; }, trade: (_w, _e, b, what) => act(b, what),
  tick: (_w, _e, b) => check(b), gone: (_w, _e, b) => quit(b), hurt: (e, _by, b, harm) => { const ok = harm(); if (e.hp <= 0) quit(b); return ok; },
  sound: (_e, b, what) => `${TRADER}.${what === 'ambient' && tradeOf(b).open ? 'trade' : what}`,
  coat: (_e, b) => { const h = b && tradeOf(b).hand; return ['', '', '', '', ...(h ? [JSON.stringify(h)] : [])].join(':'); }, act: e => e.fx?.invisibility ? 64 : 0,
};

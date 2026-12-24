// Торговля жителя с игроком (Villager, AbstractVillager): открыть, купить, новый уровень, пополнить товар; пока торгует — стоит и смотрит; показывает товар в руках.
// Инвентарь игрока и слоты окна — у клиента (core/player/merchant.ts), сделки и счётчики — здесь
import type { Bargain, Mob, Used } from '../../mob.ts';
import { add, reprice } from '../../npc/gossip.ts';
import type { Folk } from '../../npc/job.ts';
import { RANKS, demand, sold, stock, type Good } from '../../npc/trade.ts';
import { GameRandom } from '../../../random.ts';
import { box, f32 } from '../../base.ts';
import { state, type Brain } from '../brain.ts';
import { lasting, mindOf, now, onEnt, type Act } from '../mind.ts';

/** торгует ли; только что купили (lastTradedPlayer); товар в руках */
export const tradeOf = state(() => ({ open: false, /** сколько покупок учтено */ n: 0, bought: false, hand: null as Good | null }));
export const folk = (e: Mob): Folk => e.vil ??= { type: 'plains', job: 'none', rank: 1, xp: 0 };
const QUIET = 80;

/** updateTrades: сделки уровня; в сверке — от зерна «номер × 31 + уровень» */
function more(b: Brain) { const v = folk(b.e); if (v.job === 'wandering_trader') { for (const set of ['buying', 'uncommon', 'common']) v.deals!.push(...stock(v, new GameRandom(b.env.taped() ? BigInt(b.e.id * 31 + v.deals!.length) : BigInt(Math.floor(b.env.random() * 2 ** 48))), 'wandering_trader/' + set)); return; } v.deals!.push(...stock(v, new GameRandom(b.env.taped() ? BigInt(b.e.id * 31 + v.rank) : BigInt(Math.floor(b.env.random() * 2 ** 48))))); }
/** getOffers: придумывает, когда впервые спросили */
export function deals(b: Brain) { const v = folk(b.e); if (!v.deals) { v.deals = []; more(b); } return v.deals; }

/** mobInteract: ребёнок и безработный качают головой */
export function open(b: Brain): Used | null {
  const s = tradeOf(b), e = b.e; if (e.bed || s.open) return null;
  if (e.age < 0 || !deals(b).length) { folk(e).no = 40; b.env.say(e, 'entity.villager.no'); return 'sit'; }
  s.open = true; s.n = 0; reprice(b); b.env.shop(e, 0); return 'sit';
}
/** stopTrading */
export function quit(b: Brain) { const s = tradeOf(b); if (s.open) { s.open = false; b.env.shop(b.e, null); } }
/** stillValid: игрок рядом (3 блока руки + 4), житель жив */
export function check(b: Brain) {
  if (!tradeOf(b).open || b.env.taped()) return; const p = b.env.player(), a = box(b.e), y = p ? p.y + b.env.eye() : 0, d = (v: number, i: number) => Math.max(a[i] - v, 0, v - a[i + 3]);
  if (b.e.hp <= 0 || !p || d(p.x, 0) ** 2 + d(y, 1) ** 2 + d(p.z, 2) ** 2 >= 49) quit(b);
}
/** что сделали в окне */
export function act(b: Brain, w: Bargain) {
  const e = b.e, v = folk(e), s = tradeOf(b); if (w.close) { s.open = false; return; } if (!s.open || e.hp <= 0) return;
  if (w.say !== undefined) { if (e.voice > -QUIET + 20) { e.voice = -QUIET; b.env.say(e, 'entity.villager.' + (w.say ? 'yes' : 'no')); } return; } // notifyTradeUpdated
  s.n = w.n ?? s.n; const d = deals(b)[w.buy!]; if (d && !sold(d)) { // notifyTrade, rewardTradeXp
    d.uses++; e.voice = -QUIET; let xp = 3 + b.rnd.int(4); v.xp += d.xp; s.bought = true;
    if (v.rank < 5 && v.xp >= RANKS[v.rank]) { v.rank++; more(b); reprice(b); v.heal = 200; xp += 5; }
    b.env.xp({ ...e, y: e.y + .5 }, xp, true);
  }
  b.env.shop(e, s.n);
}
/** customServerAiStep: после покупки — зелёные искры и добрая слава */
export function after(b: Brain) { const s = tradeOf(b); if (s.bought) { s.bought = false; add(b.e, -1, 'trading', 2); if (s.open) { reprice(b); b.env.shop(b.e, s.n); } b.env.hearts(b.e, 5, true); } }
/** регенерация после нового уровня: 200 тиков, раз в 50 — по единице */
export function heal(e: Mob) { const v = folk(e); if (!v.heal) return; if (v.heal % 50 === 0 && e.hp > 0) e.hp = Math.min(20, e.hp + 1); v.heal--; }

/** shouldRestock, restock: у рабочего места, если что-то купили, — до двух раз в день, второй — через 2 минуты. Новый день — через полдня после прошлого пополнения.
 *  ponytail: счёта дней в мире нет — только эти полдня; время мира после загрузки идёт с нуля — тоже новый день */
export function restock(b: Brain) {
  const v = folk(b.e), t = b.env.time(), l = deals(b), last = v.stock ?? 0;
  if (t > last + 12000 || t < last) { v.stock = t; const n = 2 - (v.stocked ?? 0); if (n > 0) for (const d of l) d.uses = 0; for (let i = 0; i < n; i++) l.forEach(demand); v.stocked = 0; } // catchUpDemand
  const n = v.stocked ?? 0; if (!(n === 0 || n < 2 && t > v.stock! + 2400) || !l.some(d => d.uses > 0)) return;
  for (const d of l) { demand(d); d.uses = 0; } v.stock = t; v.stocked = n + 1; if (tradeOf(b).open) reprice(b), b.env.shop(b.e, tradeOf(b).n);
}

/** LookAndFollowTradingPlayerSink: пока торгует — рядом с игроком и смотрит на него */
export function serve(b: Brain, speed: number): Act {
  const can = () => { const p = tradeOf(b).open && b.env.player(); return !!p && b.e.hp > 0 && !(b.e.water > 0) && !(b.e.hurt > 0) && b.far(p) <= 16; };
  const go = () => { const p = b.env.player()!, m = mindOf(b); m.set('walk', { to: onEnt(b, p, false), speed: f32(speed), near: 2 }); m.set('look', onEnt(b, p)); };
  return lasting(b, [], { endless: true, can, start: go, keep: can, tick: go, stop: () => mindOf(b).forget('walk', 'look') });
}
/** ShowTradesToPlayer: смотрит на игрока; у того в руке то, что житель берёт, — показывает товар, по 2 секунды каждый */
export function show(b: Brain): Act {
  let left = 0, held: string | null = null, goods: Good[] = [], turn = 0, i = 0; const s = tradeOf(b);
  const can = () => { const o = mindOf(b).get('mate'), p = o && now(b, o); return !!p && p.kind === 'player' && b.e.hp > 0 && b.e.age >= 0 && b.far(p) <= 17; }, look = () => { const o = mindOf(b).get('mate')!; mindOf(b).set('look', onEnt(b, o)); };
  return lasting(b, ['mate'], {
    min: 400, max: 1600, can, start: () => { look(); turn = i = 0; left = 40; }, keep: () => can() && left > 0,
    tick: () => {
      look(); const cur = b.env.hold()[0] ?? '', id = 'minecraft:' + cur;
      if (cur !== held) { held = cur; goods = cur ? deals(b).filter(d => !sold(d) && (d.a.id === id || d.b?.id === id)).map(d => d.out) : []; if (goods.length) { left = 900; s.hand = goods[0]; } }
      if (!goods.length) { s.hand = null; left = Math.min(left, 40); } else if (goods.length > 1 && ++turn >= 40) { turn = 0; i = (i + 1) % goods.length; s.hand = goods[i]; }
      left--;
    },
    stop: () => { mindOf(b).forget('mate'); s.hand = null; held = null; },
  });
}

// Еда и питьё (Consumable, FoodProperties): держишь ПКМ — ест, если не сыт (или еда такая, что можно всегда); в творческом — всегда и не тратится
import { OFFHAND } from '../../core/player/inventory.ts';
import { EATS, FOOD, type Dose } from '../../core/world/gen/items.ts';
import { brewIn } from '../../core/world/potion.ts';
import { edit, sendChorus, sendNoise } from '../../editor/edit.ts';
import { eatParticles } from '../../render/particles.ts';
import { give, own, pinv, toBar } from '../inv.ts';
import { feat } from '../feats.ts';
import { stat } from '../stats.ts';
import { sound, tri } from '../sound.ts';
import { st } from '../state.ts';
import { held, me, offHeld, since, type Item } from './item.ts';

FOOD.milk_bucket ??= [0, 0, 1, 32, 1, 'bucket']; // молоко — не еда (в данных игры его тут нет): пьётся всегда, снимает эффекты
FOOD.potion ??= [0, 0, 1, 32, 1, 'glass_bottle'];
FOOD.ominous_bottle ??= [0, 0, 1, 32, 1]; // зловещая бутылка: дурной знак на 100 минут (OminousBottleAmplifier)
let chorusAt = -1e9; // use_cooldown: 1 секунда
let from = 0, left = false, what = '', done = 0; // done — сколько тиков уже отработано
const can = (n: string | null) => { const f = n && FOOD[n], L = me.w?.life; return !!f && !(n === 'chorus_fruit' && since(chorusAt) < 20) && (!L || !!f[2] || L.food < 20); };
const start = (off: boolean) => { const n = off ? offHeld() : held(); if (!can(n)) return false; what = n!; left = off; done = 0; from = performance.now(); return true; };
function crumbs(n: number) {
  const w = me.w!, drink = FOOD[what][4], r = Math.random;
  sound(what === 'honey_bottle' ? 'item.honey_bottle.drink' : drink ? 'entity.generic.drink' : 'entity.generic.eat', drink ? .5 : r() < .5 ? .5 : 1, drink ? .9 + r() * .1 : 1 + tri() * .2);
  if (!drink) eatParticles(what, w.x + .5, w.y + .5 + w.eye, w.z + .5, w.yaw, w.pitch, n);
}
function finish() {
  feat('consume_item', { item: pinv.items[left ? OFFHAND : st.slot] });
  crumbs(16); sendNoise(FOOD[what][4] ? 'drink' : 'eat'); const f = FOOD[what], slot = left ? OFFHAND : st.slot, L = me.w!.life;
  L?.eat(f[0], f[1]); if (what === 'milk_bucket') me.w!.fx.clear(); else if (what === 'honey_bottle') me.w!.fx.clear('poison');
  for (const [p, ...l] of EATS[what] ?? []) if (Math.random() < p) dose(l); // ApplyStatusEffectsConsumeEffect
  if (what === 'potion') for (const [id, t, a] of brewIn(pinv.items[slot]?.components).list) if (id === 'instant_health') L?.heal(4 << a); else if (id === 'instant_damage') L?.hurt('magic', 6 << a); else me.w!.affect(id, t, a);
  if (what === 'suspicious_stew') dose(((pinv.items[slot]?.components?.['minecraft:suspicious_stew_effects'] ?? []) as { id: string, duration?: number }[]).map(e => [e.id.replace('minecraft:', ''), e.duration ?? 160, 0]));
  if (what === 'ominous_bottle') { me.w!.affect('bad_omen', 120000, Number(pinv.items[slot]?.components?.['minecraft:ominous_bottle_amplifier'] ?? 0)); sound('event.mob_effect.bad_omen'); sound('item.ominous_bottle.dispose'); }
  if (what === 'chorus_fruit') { me.alight(); sendChorus(); chorusAt = performance.now(); } if (!/^(milk_bucket|potion|ominous_bottle)$/.test(what)) sound('entity.player.burp', .5, Math.random() * .1 + .9);
  if (own.survival) { const it = pinv.items[slot]; pinv.shrink(slot, 1); if (f[5]) { const rest = { id: 'minecraft:' + f[5], count: 1 }; if ((it?.count ?? 0) <= 1) pinv.items[slot] = rest; else give(rest); } toBar(); } // UseRemainder: миска, бутылочка
  if (!start(left)) from = 0; // держит дальше — ест следующее
}
const dose = (l: Dose[]) => { for (const e of l) me.w!.affect(...e); };
export const food: Item = {
  off: true, hold: start, release: () => { from = 0; },
  using: () => from && (left ? offHeld() : held()) === what ? { kind: 'eat', t: since(from), n: FOOD[what][3], off: left } : null,
  tick: u => {
    if (u?.kind !== 'eat') return; for (const to = Math.min(u.n, Math.floor(u.t)); done < to;) { done++; if (done > Math.floor(u.n * .21875) && (u.n - done) % 4 === 0) crumbs(5); }
    if (u.t >= u.n) finish();
  },
};
/** торт (CakeBlock.eat): кусок — 2 сытости; со свечой — свеча падает */
export function cake(k: string, s: string) {
  const m = /^minecraft:(?:(\w*candle)_)?cake\[/.exec(s); if (!m) return false; const L = me.w?.life; if (L && L.food >= 20) return false;
  stat('eat_cake_slice'); const b = m[1] ? 0 : +(/bites=(\d)/.exec(s)?.[1] ?? 0); edit([[k, b < 6 ? `minecraft:cake[bites=${b + 1}]` : null]]); if (m[1]) own.drop({ id: 'minecraft:' + m[1], count: 1 }); L?.eat(2, .4); return true;
}

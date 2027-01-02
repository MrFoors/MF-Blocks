// Достижения одиночного мира: что случилось — сюда (feat), что сделано — в записи мира. Правила — core/player/feats.ts, окно и карточки — ui/feats.ts.
// Инвентарь, место и эффекты смотрим сами; нажатие по блоку — по тому, что сменилось рядом сразу после него; о мобах сообщает ядро (событие feat)
import { Feats, type Facts, type Feat, type Place, type Who } from '../core/player/feats.ts';
import { Menu, type It } from '../core/player/inventory.ts';
import { smoky } from '../core/world/block/entity/beehive.ts';
import { coreHooks, ridden, world } from '../editor/edit.ts';
import { beamHooks } from '../render/beams.ts';
import { mobView } from '../render/mobs.ts';
import { bench } from '../render/scene.ts';
import { pinv } from './inv.ts';
import { me } from './item/item.ts';
import { DIM, SOLO, st, store } from './state.ts';
import { within } from './tiles.ts';
import { fact, item } from './stats.ts';
import { bagged, did, didAt, splash } from './recipes.ts';
import { idOf } from '../core/player/recipes.ts';

const KEY = 'mfb-feats';
export const feats = { now: new Feats(), /** выполнено */ earned: (_: Feat) => { } }; let whose = '';
/** мир сменился — и список другой */
export function mine() {
  const id = SOLO?.id ?? ''; if (id === whose) return feats.now; whose = id; let d = {}; try { d = JSON.parse(store.get(KEY) || '{}'); } catch { /* запись испорчена — сначала */ }
  feats.now = new Feats(d); feats.now.earned = f => feats.earned(f); return feats.now;
}
const cell = (w: { x: number, y: number, z: number }) => [w.x + .5, w.y + .5, w.z + .5].map(Math.floor), spot = (x: number, y: number, z: number): Place => ({ at: (a, b, c) => world.at(x + a, y + b, z + c) || null, biome: world.biomeAt(x, y, z).replace('minecraft:', ''), dim: DIM, pos: [x, y, z] });
/** что знают об игроке */
export function you(): Who {
  const w = me.w!, c = cell(w), v = ridden.id === null ? undefined : mobView(ridden.id), g = pinv.items;
  return { type: 'player', place: spot(c[0], c[1], c[2]), on: world.at(c[0], Math.floor(w.y + .5 - 1e-5), c[2]) || null, gear: { mainhand: g[st.slot], head: g[39], chest: g[38], legs: g[37], feet: g[36], offhand: g[40] }, ...(v ? { ride: { type: v.type, others: crew(ridden.id!) } } : {}) };
}
/** кто ещё сидит в этой лодке */ const crew = (boat: number) => boatMates.f(boat); export const boatMates = { f: (_: number): string[] => [] };
export function feat(trigger: string, facts: Facts = {}) {
  if (!SOLO || !me.w || bench.on) return; fact(trigger, facts, pinv.items[st.slot]); const f = mine(); if (!f.wants(trigger)) return; if (f.hit(trigger, { player: you(), ...facts })) store.set(KEY, JSON.stringify(f.done));
}

// ─── НАЖАЛ ПО БЛОКУ ───
let tap: { k: string, was: string | null, at: number[], tool: It | null, t: number } | null = null;
export const tapped = (k: string) => { tap = { k, was: world.get(k) || null, at: k.split(',').map(Number), tool: pinv.items[st.slot], t: performance.now() }; };
/** щелчок сработал, а блок не менялся: компас по магнетиту, светящиеся чернила */ export const tapDone = (tool = pinv.items[st.slot], k = tap?.k) => { if (k) used(k, world.get(k) || null, tool); };
function used(k: string, s: string | null, tool: It | null) {
  const [x, y, z] = k.split(',').map(Number), p = spot(x, y, z); feat('item_used_on_block', { place: { ...p, at: (a, b, c) => a || b || c ? p.at!(a, b, c) : s, tool, smoke: smoky((a, b, c) => world.at(a, b, c), x, y, z) } });
}
const nameOf = (s: string | null | undefined) => s?.split('[')[0];
coreHooks.swap = cells => {
  if (!tap || !SOLO || performance.now() - tap.t > 1000) return; const T = tap, near: [string, string | null, string | null][] = [];
  for (const [k, v] of cells) { const p = k.split(',').map(Number); if (p.length === 3 && p.every((n, i) => Math.abs(n - T.at[i]) < 3)) near.push([k, world.get(k) || null, v]); }
  if (near.length) queueMicrotask(() => { for (const [k, was, v] of near) { if (v === was) continue;
    if (k === T.k) { used(k, T.was, T.tool); used(k, v, T.tool); } // часть правил игра проверяет до перемены, часть после
    if (v && nameOf(v) !== nameOf(was)) { const [x, y, z] = k.split(',').map(Number); feat('placed_block', { place: spot(x, y, z) }); } } });
};
beamHooks.lit = ([x, y, z], n) => { const p = me.w && feet(me.w); if (p && Math.abs(p[0] - x - .5) < 11 && Math.abs(p[2] - z - .5) < 11 && p[1] > y - 10 && p[1] < y + 6) feat('construct_beacon', { n }); };
Menu.crafted = (it, grid, i) => { did(idOf('crafting_table', i)); item('crafted', it, it.count); if (it.id === 'minecraft:decorated_pot') feat('recipe_crafted', { name: 'decorated_pot', grid }); };
coreHooks.feat = (t, f) => { if (t === 'smelted') return didAt(...f.name!.split(' ') as [string, string]); /* забрал из печи: по каким рецептам */ const p = f.entity?.away && me.w ? [me.w.x + .5, me.w.y + .5, me.w.z + .5].map((v, i) => f.entity!.away![i] - v) : undefined; feat(t, p ? { ...f, entity: { ...f.entity!, away: p } } : f); }; // ядро шлёт место моба, а правилам нужно расстояние

// ─── СМОТРИМ САМИ ───
let bag: (It | null)[] = [], n = 0, asked = '', inside: string[] = [], on = '', fx = '';
const HOUSES = ['trial_chambers', 'end_city', 'fortress', 'bastion_remnant', 'stronghold'];
setInterval(() => {
  const w = me.w; if (!w || !SOLO || st.paused || bench.on) return; const f = mine();
  if (pinv.items.some((it, i) => it !== bag[i])) { bag = [...pinv.items]; bagged(bag); feat('inventory_changed', { items: bag }); }
  if (ridden.id !== null && String(ridden.id) !== on) feat('started_riding'); on = String(ridden.id);
  const now = w.fx.list.map(e => e[0]).join(); if (now !== fx) { fx = now; feat('effects_changed', { effects: now.split(',') }); }
  splash(); if (++n % 4) return; const at = cell(w), k = at.join() + DIM; // раз в секунду, как ServerPlayer.tick → LOCATION
  const go = () => { const p = you(); p.place!.in = inside; feat('location', { player: p }); };
  if (k === asked || !f.wants('location')) return go(); asked = k; within(HOUSES, at).then(l => { inside = l; go(); }, go);
}, 250);

// ─── ДВИЖЕНИЕ ─── (ServerPlayer: startingToFallPosition, levitationStartPos, enteredLavaOnVehiclePosition) — каждый тик
type Mark = { at: number[], from: Place } | null; let top: Mark = null, lift: Mark = null, lava: Mark = null; /** где рвануло под ногами */ export const burst = { y: null as number | null };
/** ноги — в координатах игры */ const feet = (w: { x: number, y: number, z: number }) => [w.x + .5, w.y + .5, w.z + .5], since = (m: Mark, now: number[]) => m!.at.map((v, i) => now[i] - v);
export function featStep() {
  const w = me.w; if (!w || !SOLO) return; const at = feet(w);
  if (w.fallDist > 0) { if (!top) { top = { at, from: { ...you().place!, pos: at } }; if (burst.y !== null) { if (burst.y <= at[1]) feat('fall_after_explosion', { way: [0, at[1] - burst.y, 0], entity: { type: 'wind_charge' } }); burst.y = null; } } }
  else { if (top && w.life?.hp !== 0) feat('fall_from_height', { way: since(top, at), start: top.from, player: { ...you(), place: { ...you().place, pos: at } } }); top = null; if (w.onGround && w.vy <= 0) burst.y = null; }
  if (!w.fx.has('levitation')) lift = null; else if (!lift) lift = { at, from: {} }; else feat('levitation', { way: since(lift, at) });
}
/** верхом: в лаве ли скакун */
export function featRide(at: number[], hot: boolean) { if (!hot) lava = null; else if (!lava) lava = { at, from: {} }; else feat('ride_entity_in_lava', { way: since(lava, at) }); }
/** пришёл в другое измерение; из Незера — далеко ли от того места, где вошёл */
export function featTrip(from: string) {
  feat('changed_dimension', { name: DIM }); const p = feet(me.w!), k = 'mfb-hell-from'; if (from === 'the_nether' && DIM === 'overworld') { const a = JSON.parse(store.get(k) || 'null') as number[] | null; if (a) feat('nether_travel', { way: p.map((v, i) => v - a[i]) }); } if (DIM !== 'the_nether') store.set(k, '');
}
/** вошёл в портал Незера: запомнить, где */ export const featLeave = (to: string) => { if (to === 'the_nether' && DIM === 'overworld') store.set('mfb-hell-from', JSON.stringify(feet(me.w!))); };

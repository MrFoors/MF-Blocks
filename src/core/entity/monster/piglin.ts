// Пиглин (Piglin, PiglinAi, AbstractPiglin): ум с памятью. Меняет слиток золота на вещи, подбирает всё золотое, стаей охотится на хоглинов, не трогает игрока в золотой броне,
// боится душевного огня и зомбифицированных. Вне Незера через 15 секунд сам становится зомбифицированным. Громила — piglinBrute.ts.
// ponytail: копья (1 из 20) нет; подобранную броню и оружие не надевает, а носит с собой (выпадут, когда погибнет); маленький не ездит на детёныше хоглина
import { GameRandom } from '../../random.ts';
import { f32, nm, type Ent } from '../base.ts';
import { griefs, monster, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { state, type Brain } from '../ai/brain.ts';
import { gate, lasting, mindOf, nothing, now, onCell, onEnt, once, when, type Act, type Memory, type Plan, type Sensor } from '../ai/mind.ts';
import { idleSensor, living, nearest, prey } from '../ai/sensor.ts';
import { PT } from '../ai/path.ts';
import { between } from '../ai/behavior/animal.ts';
import { attack, chase, drop, giveUp, strike } from '../ai/behavior/fight.ts';
import { follow, greet, kind, lookAt, lookOut, visit } from '../ai/behavior/look.ts';
import { doors } from '../ai/behavior/place.ts';
import { shun, stroll, walkOut } from '../ai/behavior/walk.ts';
import { born, farther, nearer, outside, think } from './hoglin.ts';

/** золотые предметы (piglin_loved) */
const LOVED = /^(gold_(block|ingot)|(deepslate_|nether_)?gold_ore|gilded_blackstone|light_weighted_pressure_plate|bell|clock|(enchanted_)?golden_\w+|glistering_melon_slice|raw_gold(_block)?)$/;
const REPEL = /^minecraft:(soul_(fire|torch|lantern|wall_torch)\b|soul_campfire\[.*lit=true)/, FOOD = /^(cooked_)?porkchop$/;
const S = state(() => ({ /** арбалет: сколько тиков натягивает, −1 — нет; заряжен */ pull: -1, loaded: false }));
const type = (o: Ent) => (o as Mob).type, grown = (o: Ent) => (o as Mob).age >= 0, bow = (b: Brain) => b.e.carry === 'crossbow', any = () => true;
const rich = (b: Brain) => (o: Ent) => o.kind === 'player' && b.env.hold().some(i => LOVED.test(i));

// ─── злость ───
/** isEntityAttackableIgnoringLineOfSight */
const reachable = (b: Brain, o: Ent) => !!b.enemy(o.id) && b.far(o) <= b.range ** 2;
/** getLivingEntityFromUUIDMemory: игрока записи нет в мире — по номеру игра его не находит */
const mad = (b: Brain) => { const o = mindOf(b).get('mad'); return !o || o.removed ? null : o.kind !== 'player' ? o : b.env.taped() ? null : b.env.player(); };
/** на кого зол и до кого достанет */
export const fury = (b: Brain) => { const o = mad(b); return o && reachable(b, o) ? o : null; };
const hunts = (e: Mob) => e.type === 'piglin';
const rest = (b: Brain) => mindOf(b).setFor('sated', true, between(b, [600, 2400]));
/** setAngerTarget */
function rage(b: Brain, o: Ent) { if (!reachable(b, o)) return; const m = mindOf(b); m.forget('lost'); m.setFor('mad', o, 600); if (type(o) === 'hoglin' && hunts(b.e)) rest(b); }
/** broadcastAngerTarget: и все взрослые рядом — если этот ближе того, на кого уже злы */
function rally(b: Brain, o: Ent) {
  for (const p of mindOf(b).get('kin') ?? []) { const q = b.env.mind(p); if (!mindOf(q) || type(o) === 'hoglin' && (!hunts(p) || !grown(o))) continue; const was = mad(q) ?? undefined, n = nearer(q, was, o); if (n !== was) rage(q, n); }
}
/** maybeRetaliate */
export function retaliate(b: Brain, o: Ent) { if (mindOf(b).busy('avoid') || !reachable(b, o) || farther(b, o)) return; rage(b, o); rally(b, o); }
/** angerNearbyPiglins: игрок открыл сундук (seen — злятся, только если видят) или сломал золотой блок */
export function pique(w: Mobs, seen: boolean) {
  const p = w.env.player(); if (!p) return;
  for (const e of w.env.list as Mob[]) if (e.kind === 'mob' && e.type === 'piglin' && e.hp > 0 && Math.abs(e.x - p.x) < 16.6 && Math.abs(e.y - p.y) < 18 && Math.abs(e.z - p.z) < 16.6) { const b = w.brain(e), m = mindOf(b); if (m?.busy('idle') && (!seen || m.get('seen')?.has(p))) rage(b, p); }
}
/** StopBeingAngryIfTargetDead */
export const calmDown = (b: Brain) => once(b, ['mad'], (_t, m) => { const o = mad(b) as Mob | null; if (o && o.kind === 'mob' && o.hp <= 0) m.forget('mad'); return true; });
/** кто из взрослых рядом (findNearbyAdultPiglins) — и за стеной */
export const kinfolk = (b: Brain) => mindOf(b).set('kin', mindOf(b).get('living')?.filter(o => /^piglin(_brute)?$/.test(type(o)) && grown(o)) as Mob[] | undefined);
export const NEMESIS = /^wither(_skeleton)?$/;

// ─── страх ───
const outnumbered = (b: Brain) => (mindOf(b).get('hoglins')?.length ?? 0) > (mindOf(b).get('piglins')?.length ?? 0) + 1;
const nearRotten = (b: Brain) => { const o = mindOf(b).get('rotten'); return !!o && b.far(o) < 36; };
/** setAvoidTargetAndDontHuntForAWhile */
function escape(b: Brain, o: Ent) { const m = mindOf(b); m.forget('mad', 'target', 'walk'); m.setFor('avoid', o, between(b, [100, 400])); rest(b); }
/** CopyMemoryWithExpiry */
const copy = (b: Brain, from: 'nemesis' | 'rotten', ok: () => boolean) => once(b, [from, '!avoid'], (_t, m) => { if (!ok()) return false; m.setFor('avoid', m.get(from)!, between(b, [100, 140])); return true; });
/** wantsToStopFleeing */
const brave = (b: Brain) => { const m = mindOf(b), o = m.get('avoid')!; return type(o) === 'hoglin' ? !outnumbered(b) : /^(zombified_piglin|zoglin)$/.test(type(o)) && m.get('rotten') !== o; };

// ─── золото ───
const loves = (e: Mob) => !!e.mouth && LOVED.test(e.mouth);
const room = (e: Mob, id: string) => (e.pack?.length ?? 0) < 8 || e.pack!.some(s => s.id === id);
/** putInInventory: игра ещё «бросает» пустой остаток куда-нибудь рядом — на это тратится случайное */
function stash(b: Brain, id: string, n = 1) { near(b); const { e } = b, l = e.pack ??= [], s = l.find(s => s.id === id); if (s) s.count += n; else l.push({ Slot: l.length, id, count: n }); }
/** wantsToPickup */
function wants(b: Brain, id: string) {
  const { e } = b, m = mindOf(b); if (m.has('spoiled') && m.has('target')) return false;
  return id === 'gold_ingot' ? !loves(e) : id === 'gold_nugget' ? room(e, id) : FOOD.test(id) ? !m.has('ate') && room(e, id) : LOVED.test(id) && !loves(e) && room(e, id);
}
const halt = (b: Brain) => { mindOf(b).forget('walk'); b.path = null; };
/** взял в левую руку и любуется 6 секунд */
function hold(b: Brain, id: string) { const { e, env } = b; if (e.mouth) env.drop(e, 0, e.mouth, 1); e.mouth = id; mindOf(b).setFor('admire', true, 119); }
/** PiglinAi.pickUpItem */
function take(b: Brain, i: Ent & { item?: { id: string, count: number } }) {
  const m = mindOf(b), { e, env } = b; if ((i as { mine?: boolean }).mine) env.feat?.('thrown_item_picked_up_by_entity', { item: i.item, entity: { type: e.type, baby: e.age < 0 } }); halt(b); const all = nm(i.item!.id) === 'gold_nugget', n = all ? i.item!.count : 1, id = env.grab(e, i, all || 'one');
  if (LOVED.test(id)) { m.forget('reach'); hold(b, id); } else if (FOOD.test(id) && !m.has('ate')) m.setFor('ate', true, 200); else stash(b, id, n);
}
/** stopHoldingOffHandItem: налюбовался — за слиток отдаёт вещи (deal), остальное оставляет себе; маленький берёт в руку */
function done(b: Brain, deal: boolean) {
  const { e, env } = b, id = e.mouth!; e.mouth = undefined;
  if (!grown(e)) { if (e.carry && LOVED.test(e.carry)) stash(b, e.carry); else if (e.carry) env.drop(e, 0, e.carry, 1); e.carry = id; return; }
  if (id !== 'gold_ingot') return stash(b, id); if (!deal) return;
  const l = env.barter(), p = mindOf(b).get('guest'), q = p ? [p.x, p.y, p.z] : near(b); b.swings++; // throwItemsTowardPlayer, throwItemsTowardRandomPos
  const v = [q[0] - e.x, q[1] + 1 - e.y, q[2] - e.z], n = Math.hypot(...v) || 1; for (const it of l) env.toss(it, [e.x, e.y + b.eye - f32(.3), e.z], 10, v.map(c => c / n * f32(.3)) as [number, number, number]);
}
const near = (b: Brain) => { const p = b.land(4, 2); return p ? [p[0] + .5, p[1], p[2] + .5] : [b.e.x, b.e.y, b.e.z]; };
/** NearestItemSensor: ближний нужный предмет на виду — до 32 блоков */
const finds = (b: Brain): Sensor => ({ rate: 20, run: () => mindOf(b).set('item', b.env.loose(b.e, 32, 16, true).sort((p, q) => b.far(p) - b.far(q)).find(i => wants(b, nm((i as any).item.id)) && b.far(i) < 1024 && b.see(i))) });

/** PiglinSpecificSensor */
const around = (b: Brain): Sensor => ({ rate: 20, run: () => {
  const m = mindOf(b), got: Partial<Memory> = {}, hoglins: Mob[] = [], piglins: Mob[] = []; m.set('repel', nearest(b, s => REPEL.test(s)));
  for (const o of m.get('seen')?.all(any) ?? []) {
    const k = type(o); if (k === 'hoglin') { if (grown(o)) { hoglins.push(o as Mob); got.game ??= o; } } else if (k === 'piglin_brute' || k === 'piglin') { if (grown(o)) piglins.push(o as Mob); }
    else if (o.kind === 'player') { if (!b.env.gold() && b.enemy(o.id)) got.naked = o; if (rich(b)(o)) got.rich = o; } else if (!got.nemesis && NEMESIS.test(k)) got.nemesis = o; else if (/^(zombified_piglin|zoglin)$/.test(k)) got.rotten ??= o;
  }
  for (const k of ['game', 'naked', 'rich', 'nemesis', 'rotten'] as const) m.set(k, got[k]); m.set('hoglins', hoglins); m.set('piglins', piglins); kinfolk(b);
} });

// ─── бой ───
/** цель, где она сейчас (игрок в памяти — каким был, когда его заметили) */
const aim = (b: Brain) => { const o = mindOf(b).get('target'); return o && (now(b, o) ?? o); };
const target = (b: Brain) => { const m = mindOf(b), o = m.get('naked'); return nearRotten(b) ? null : fury(b) ?? m.get('nemesis') ?? (o && reachable(b, now(b, o) ?? o) && b.see(o) ? o : null); };
const fight = (b: Brain) => attack(b, () => grown(b.e) ? target(b) : null);
/** StartHuntingHoglin: нашёл хоглина, и никто из своих недавно не охотился */
const hunt = (b: Brain) => once(b, ['game', '!mad', '!sated'], (_t, m) => {
  const l = m.get('piglins') ?? []; if (!grown(b.e) || l.some(p => mindOf(b.env.mind(p))?.has('sated'))) return false;
  const o = m.get('game')!; rage(b, o); rest(b); rally(b, o); for (const p of l) if (mindOf(b.env.mind(p))) rest(b.env.mind(p)); return true;
});
/** BackUpIfTooClose: с арбалетом пятится */
const backUp = (b: Brain) => once(b, ['!walk', 'target', 'seen'], (_t, m) => { const o = aim(b)!; if (!(b.far(o) < 25) || !m.get('seen')!.has(o)) return false; m.set('look', onEnt(b, o)); b.op = 'strafe'; b.side = [-.75, 0]; b.e.rot = b.e.head; return true; });
/** CrossbowAttack: с 8 блоков; заряжает 25 тиков, ждёт 1–2 секунды и стреляет */
function shoot(b: Brain): Act {
  const { e, env } = b, s = S(b), can = () => { const o = aim(b); return !!o && bow(b) && !!mindOf(b).get('seen')?.has(o) && b.far(o) < 64; }, call = (ev: string, vol = .5) => env.sound(e, 'item.crossbow.loading_' + ev, vol, 1); let now: 'empty' | 'pull' | 'loaded' | 'ready' = 'empty', wait = 0;
  return lasting(b, ['target'], {
    min: 1200, can, keep: can, stop: () => { s.pull = -1; },
    tick: () => {
      const o = aim(b)!; mindOf(b).set('look', onEnt(b, o));
      if (now === 'empty') { s.pull = 0; now = 'pull'; }
      else if (now === 'pull') { if (s.pull < 0) now = 'empty'; if (s.pull === 5) call('start'); else if (s.pull === 13) call('middle'); if (s.pull >= 25) { call('end', 1); s.pull = -1; s.loaded = true; now = 'loaded'; wait = 20 + b.rnd.int(20); } }
      else if (now === 'loaded') { if (--wait === 0) now = 'ready'; } else { env.hurl(e, o, 'bolt'); env.sound(e, 'item.crossbow.shoot', 1, 1); s.loaded = false; b.noAction = 0; now = 'empty'; }
    },
  });
}

// ─── праздник ───
const dead = (o: Ent, b: Brain) => o.kind === 'player' ? !b.env.player() : (o as Mob).hp <= 0;
/** StartCelebratingIfTargetDead: победили; хоглина — один раз из десяти танцуют */
const cheer = (b: Brain) => once(b, ['target', '!party'], (t, m) => {
  const o = m.get('target')!; if (!dead(o, b)) return false; if (type(o) === 'hoglin' && new GameRandom(BigInt(t)).float() < f32(.1)) m.setFor('dance', true, 300);
  m.setFor('party', [Math.floor(o.x), Math.floor(o.y), Math.floor(o.z)], 300); m.forget('target', 'mad'); return true;
});
/** GoToTargetLocation */
const gather = (b: Brain, close: number, speed: number) => once(b, ['party', '!target', '!walk'], (_t, m) => {
  const p = m.get('party')!, c = b.cell(), at = () => m.lvl.int(3) - 1; if (!((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2 < close * close)) { const x = at(), to = onCell([p[0] + x, p[1], p[2] + at()]); m.set('look', to); m.set('walk', { to, speed: f32(speed), near: close }); } return true;
});

const gawk = (b: Brain) => lookAt(b, rich(b), 14);
/** createIdleLookBehaviors, createIdleMovementBehaviors */
const gaze = (b: Brain) => gate(b, [], [[lookAt(b, kind('player')), 1], [lookAt(b, kind('piglin')), 1], [lookAt(b, any), 1], [nothing(b, 30, 60), 1]]);
const roam = (b: Brain) => gate(b, [], [[stroll(b, .6), 2], [visit(b, kind('piglin'), .6, 2), 2], [when(() => !mindOf(b).has('rich'), follow(b, .6, 3)), 2], [nothing(b, 30, 60), 1]]);
const dances = (b: Brain) => mindOf(b).has('dance');
const plan = (b: Brain): Plan => ({
  sensors: [living(b), prey(b), finds(b), idleSensor(), around(b)], needs: { admire_item: 'admire', fight: 'target', avoid: 'avoid', celebrate: 'party' }, day: [[0, 'idle']],
  first: [['admire_item', ['admire']], ['fight', ['target']], ['avoid', ['avoid']], ['celebrate', ['party']], ['idle', []]],
  acts: [
    ['core', [
      [0, lookOut(b)], [1, walkOut(b)], [2, doors(b)], [3, copy(b, 'nemesis', () => !grown(b.e))], [4, copy(b, 'rotten', () => nearRotten(b))], [5, once(b, ['!admire'], () => { if (!b.e.mouth) return false; done(b, true); return true; })],
      [6, once(b, ['item', '!admire', '!spoiled', '!dull'], (_t, m) => { const i = m.get('item')! as any; if (i.removed || !LOVED.test(nm(i.item.id))) return false; m.setFor('admire', true, 119); return true; })], [7, cheer(b)], [8, calmDown(b)],
    ]],
    ['idle', [[10, gawk(b)], [11, fight(b)], [12, hunt(b)], [13, shun(b, 'repel', 1, 8)], [15, gaze(b)], [16, roam(b)], [17, greet(b, kind('player'), 4)]]],
    ['fight', [[10, giveUp(b, o => target(b)?.id !== o.id)], [11, when(() => bow(b), backUp(b))], [12, chase(b, 1, o => bow(b) ? b.far(o) < 49 : b.near(o))], [16, strike(b, 20, () => !bow(b), o => b.env.strike(b.e, o))], [17, shoot(b)],
      [18, once(b, ['target'], (_t, m) => { const o = m.get('target')!; if (type(o) === 'hoglin' && dead(o, b)) rest(b); return true; })], [19, drop(b, 'target', () => nearRotten(b))]]],
    ['celebrate', [[10, shun(b, 'repel', 1, 8)], [11, gawk(b)], [12, fight(b)], [13, when(() => !dances(b), gather(b, 2, 1))], [14, when(() => dances(b), gather(b, 4, .6))], [15, gate(b, [], [[lookAt(b, kind('piglin')), 1], [stroll(b, .6, 2, 1), 1], [nothing(b, 10, 20), 1]])]]],
    ['admire_item', [ // GoToWantedItem, StopAdmiringIfItemTooFarAway, StopAdmiringIfTiredOfTryingToReachItem
      [10, once(b, ['item'], (_t, m) => { const i = m.get('item')!; if (loves(b.e) || !(b.far(i) < 81)) return false; m.set('look', onEnt(b, i)); m.set('walk', { to: onEnt(b, i, false), speed: 1, near: 0 }); return true; })],
      [11, once(b, ['admire'], (_t, m) => { const i = m.get('item'); if (b.e.mouth || i && b.far(i) < 81) return false; m.forget('admire'); return true; })],
      [12, once(b, ['admire', 'item'], (_t, m) => { if (b.e.mouth) return false; const n = m.get('reach'); if (n === undefined) m.set('reach', 0); else if (n > 200) { m.forget('admire', 'reach'); m.setFor('dull', true, 200); } else m.set('reach', n + 1); return true; })]]],
    ['avoid', [[10, shun(b, 'avoid', 1, 12, true)], [11, gaze(b)], [12, roam(b)], [13, drop(b, 'avoid', () => brave(b))]]],
  ],
});
/** getSoundForCurrentActivity */
function mood(b: Brain) {
  const m = mindOf(b), a = m.doing, o = m.get('avoid');
  return a === 'fight' ? 'angry' : outside(b) || a === 'avoid' && o && b.far(o) < 144 ? 'retreat' : a === 'admire_item' ? 'admiring_item' : a === 'celebrate' ? 'celebrate' : m.has('rich') ? 'jealous' : m.has('repel') ? 'retreat' : 'ambient';
}
const empty = (b: Brain) => { const { e, env } = b; if (e.mouth) env.drop(e, 0, e.mouth, 1); e.mouth = undefined; for (const s of e.pack ?? []) env.drop(e, 0, s.id, s.count); e.pack = undefined; };
/** AbstractPiglin.customServerAiStep: вне Незера — 15 секунд, и зомбифицированный */
export function rots(b: Brain, before?: () => void) { const { e, env } = b; if (!outside(b)) e.life = 0; else if ((e.life = (e.life ?? 0) + 1) > 300) { env.say(e, `entity.${e.type}.converted_to_zombified`); before?.(); env.convert(e, 'zombified_piglin'); } }
/** кто ранил */
export const who = (b: Brain, by: { by?: number, player?: boolean }) => by.player || by.by! < 0 ? b.env.player() : by.by === undefined ? null : b.env.find(by.by);

export const pigman = { ...monster, w: .6, h: 1.95, eye: 1.79, swims: false, doors: true, nudges: true, speed: f32(.35), malus: { [PT.NEAR_FIRE]: 16, [PT.FIRE]: -1 }, loot: [], goals: () => {} } satisfies Partial<Kind>;
/** оружие выпадает, если убил игрок (8,5 %) */
export const arms = (w: Mobs, e: Mob) => { if (e.carry && (LOVED.test(e.carry) && e.age < 0 || w.env.time() - (e.byPlayer ?? -1e9) < 100 && w.env.random() < .085 + .01 * w.looting)) w.env.drop(e, 0, e.carry, 1); };
export const piglin: Kind = {
  ...pigman, baby: [.49, .98, .78], ageless: 'slow', hasty: 1 + f32(.2), hp: 16, hit: 8 /* 5 и золотой меч */,
  begin: (w, e, b) => { const fresh = !mindOf(b); born(plan)!(w, e, b); if (fresh && !b.env.taped()) rest(b); }, // initMemories: первая охота — через 30–120 секунд
  think: b => {
    const m = think(b), was = m.doing, { e, env } = b; m.choose(); if (m.doing !== was) env.say(e, 'entity.piglin.' + mood(b)); b.angry = m.has('target'); if (!m.has('party')) m.forget('dance');
    rots(b, () => empty(b));
  },
  live: (w, e, b) => { if (e.hp > 0 && mindOf(b) && griefs(w.env)) for (const i of w.env.loose(e, 1, 0)) if (!i.removed && wants(b, nm((i as any).item.id))) { take(b, i); w.changed.add(e); } },
  hurt: (e, by, b, harm) => { // wasHurtBy
    const ok = harm(), m = mindOf(b), o = ok && m && who(b, by); if (!o || type(o) === 'piglin') return ok;
    if (e.mouth) done(b, false); m.forget('party', 'dance', 'admire'); if (o.kind === 'player') m.setFor('spoiled', true, 400); const a = m.get('avoid'); if (a && type(a) !== type(o)) m.forget('avoid');
    if (!grown(e)) { m.setFor('avoid', o, 100); if (reachable(b, o)) rally(b, o); }
    else if (type(o) === 'hoglin' && outnumbered(b)) { escape(b, o); for (const p of m.get('piglins') ?? []) if (p.type === 'piglin') { const q = b.env.mind(p), n = mindOf(q); if (n) escape(q, nearer(q, n.get('target'), nearer(q, n.get('avoid'), o))); } }
    else retaliate(b, o); return ok;
  },
  use: (_w, e, item, b) => { const m = mindOf(b); if (item !== 'gold_ingot' || !m || !grown(e) || m.has('spoiled') || m.has('admire')) return; hold(b, item); halt(b); return 'fed'; },
  hatch: (w, e) => { if (w.env.random() < .2) w.setAge(e, -1); else e.carry = w.env.random() < .5 ? 'crossbow' : 'golden_sword'; },
  sound: (_e, b, what) => what !== 'ambient' ? 'piglin.' + what : mindOf(b)?.busy('idle') ? 'piglin.' + mood(b) : '',
  dies: (w, e) => { arms(w, e); empty(w.brain(e)); }, wake: (_w, _e, b) => { const s = S(b); if (s.pull >= 0) s.pull++; }, coat: e => `${e.carry ?? ''}:${e.mouth ?? ''}`,
  act: (e, b) => (S(b).pull >= 0 ? 4 : 0) | (S(b).loaded ? 512 : 0) | (mindOf(b)?.has('dance') ? 1024 : 0) | (loves(e) ? 2048 : 0) | (mindOf(b) && outside(b) ? 64 : 0),
};

// Житель (Villager): не цели, а ум с памятью (ai/mind.ts) — занятия по расписанию. Чем занят когда — VillagerGoalPackages.
// Торговля — ai/behavior/trade.ts, сделки — trade.ts. Мешок с едой и семенами — bag.ts, работа фермера — ai/behavior/farm.ts. Дети — ai/behavior/family.ts. Набег и колокол — ai/behavior/raid.ts
import { turn } from '../monster/zombie.ts';
import { GameRandom } from '../../random.ts';
import { monster, type Blow, type Kind, type Mob } from '../mob.ts';
import { MOBS } from '../kinds.ts';
import { PT } from '../ai/path.ts';
import { state, type Brain } from '../ai/brain.ts';
import { Mind, either, gate, lasting, mindOf, never, nothing, once, when, type Act, type Plan } from '../ai/mind.ts';
import { beds, fields, hostiles, hurt, golems, idleSensor, kids, living } from '../ai/sensor.ts';
import { chat, follow, greet, kind, lookAt, lookOut, socialize, tag, visit } from '../ai/behavior/look.ts';
import { act as deal, after, check as attend, folk, heal, open, quit, serve, show, tradeOf } from '../ai/behavior/trade.ts';
import { acquire, check, doors, fire, freeBed, goToJob, hire, jumpOnBed, nearHome, noBed, rise, rivals, shuffle, sleep, toVillage, wake, work, yieldJob } from '../ai/behavior/place.ts';
import { love, ready } from '../ai/behavior/family.ts';
import { alarm, allClear, celebrate, gift, hidden, hideIn, raidOn, raidWon, react, ringBell, toSky } from '../ai/behavior/raid.ts';
import { feedCrops, harvest } from '../ai/behavior/farm.ts';
import { flee, release, strollAround, strollFields, strollTo, swim, walkOut, walkTo, wander } from '../ai/behavior/walk.ts';
import { fetch, finds, pick } from './bag.ts';
import { add, callGolem, fade, reprice } from './gossip.ts';
import { clothesOf, jobOf } from './job.ts';

const S = state(() => ({ /** последняя рана: тик мира и кто */ blow: null as { at: number, who: number | null } | null, /** ум собран для ребёнка */ baby: false }));
const SPEED = .5, isHome = (t: string) => t === 'home', isBell = (t: string) => t === 'meeting', isJob = (t: string) => !!jobOf(t);

/** испуг: ранен или рядом зомби (VillagerPanicTrigger) — и успокоился (VillagerCalmDown) */
function panic(b: Brain): Act {
  const bad = () => { const m = mindOf(b); return m.has('hurt') || m.has('hostile'); };
  return lasting(b, [], { start: () => { if (!bad()) return; const m = mindOf(b); if (!m.busy('panic')) m.forget('path', 'walk', 'look', 'mate'); m.begin('panic'); }, keep: bad, tick: t => { if (t % 100 === 0) callGolem(b, t, 3); } });
}
const calm = (b: Brain) => once(b, [], (t, m) => { const o = m.get('hurtBy'); if (!m.has('hurt') && !m.has('hostile') && !(o && b.far(o) <= 36)) { m.forget('hurt', 'hurtBy'); m.schedule(t); } return true; });

/** что житель делает: занятие → [важность, поведение] */
function plan(b: Brain): Plan {
  const v = folk(b.e), baby = b.e.age < 0, free = v.job === 'none', own = (t: string) => t === v.job, want = free ? isJob : own, farmer = v.job === 'farmer', wild = (o: any) => o.kind === 'mob' && !/^(villager|\w+_golem)$/.test(o.type) && !MOBS[o.type].monster, again = () => { v.deals = undefined; renew(b, b.env.time()); };
  const glance = (): [number, Act] => [5, gate(b, [], [[lookAt(b, kind('villager')), 2], [lookAt(b, kind('player')), 2], [nothing(b, 30, 60), 8]])];
  const gaze = (): [number, Act] => [5, gate(b, [], [[lookAt(b, kind('cat')), 8], [lookAt(b, kind('villager')), 2], [lookAt(b, kind('player')), 2], [lookAt(b, wild), 1], [never(), 1], [never(), 1], [never(), 1], [never(), 1], [lookAt(b, o => o.kind === 'mob' && !!MOBS[(o as Mob).type].monster), 1], [nothing(b, 30, 60), 2]])];
  const byDay = (): [number, Act] => [99, once(b, [], (t, m) => { m.schedule(t); return true; })];
  const trade = (): [number, Act] => [10, show(b)], hello = (prio: number): [number, Act] => [prio, greet(b, kind('player'), 4)], meet = (): [number, Act] => [3, gate(b, [], [[chat(b), 1]], false, ['mate'])];
  const acts: Plan['acts'] = [
    baby ? ['play', [[0, walkOut(b, 80, 120)], gaze(), [5, tag(b)],
      [5, gate(b, ['!kids'], [[visit(b, kind('villager'), SPEED, 2), 2], [visit(b, kind('cat'), SPEED, 2), 1], [wander(b, SPEED), 1], [follow(b, SPEED, 2), 1], [jumpOnBed(b, SPEED), 2], [nothing(b, 20, 40), 2]])], byDay()]]
      : ['work', [glance(), [5, gate(b, [], [[work(b), 7], [strollAround(b, 'job', .4, 4), 2], [strollTo(b, 'job', .4, 1, 10), 5], [strollFields(b, SPEED, 1, 6), 5], [harvest(b), farmer ? 2 : 5], [feedCrops(b), farmer ? 4 : 7]])],
        trade(), hello(10), [2, walkTo(b, 'job', SPEED, 9, 100, 1200)], [3, gift(b)], byDay()]],
    ['core', [
      [0, swim(b)], [0, doors(b)], [0, lookOut(b)], [0, panic(b)], [0, wake(b)], [0, react(b)], [0, alarm(b)],
      [0, check(b, own, 'job')], [0, check(b, want, 'maybe')], [1, walkOut(b)], [2, rivals(b)], [3, serve(b, SPEED)], [5, fetch(b, SPEED, 4)], [6, acquire(b, want, 'maybe', { adult: true, unless: 'job' })], [7, goToJob(b, SPEED)], [8, yieldJob(b, SPEED)],
      [10, acquire(b, isHome, 'home', { joy: true, ok: freeBed(b) })], [10, acquire(b, isBell, 'meeting', { adult: true, joy: true })], [10, hire(b, again)], [10, fire(b, again)]]],
    ['meet', [[2, either(b, [[strollAround(b, 'meeting', .4, 40), 2], [socialize(b), 2]])], trade(), hello(10), [2, walkTo(b, 'meeting', SPEED, 6, 100, 200)], [3, gift(b)], [3, check(b, isBell, 'meeting')], meet(), gaze(), byDay()]],
    ['rest', [[2, walkTo(b, 'home', SPEED, 1, 150, 1200)], [3, check(b, isHome, 'home')], [3, sleep(b)], [5, gate(b, ['!home'], [[nearHome(b, SPEED), 1], [shuffle(b, SPEED), 4], [toVillage(b, SPEED, 4), 2], [nothing(b, 20, 40), 2]])], glance(), byDay()]],
    ['idle', [[2, gate(b, [], [[visit(b, kind('villager'), SPEED, 2), 2], [visit(b, o => kind('villager')(o) && ready(o as Mob), SPEED, 2, 'breed', () => ready(b.e)), 1], [visit(b, kind('cat'), SPEED, 2), 1], [wander(b, SPEED), 1], [follow(b, SPEED, 2), 1], [jumpOnBed(b, SPEED), 1], [nothing(b, 30, 60), 1]])],
      [3, gift(b)], hello(3), [3, show(b)], meet(), [3, gate(b, [], [[love(b), 1]], false, ['breed'])], gaze(), byDay()]],
    ['pre_raid', [[0, ringBell(b)], [0, either(b, [[walkTo(b, 'meeting', SPEED * 1.5, 2, 150, 200), 6], [wander(b, SPEED * 1.5), 2]])], glance(), [99, allClear(b)]]],
    ['raid', [[0, when(() => raidWon(b), either(b, [[toSky(b, SPEED), 5], [wander(b, SPEED * 1.1), 2]]))], [0, celebrate(b)], [2, when(() => raidOn(b), hideIn(b, 24, SPEED * 1.4, 1))], glance(), [99, allClear(b)]]],
    ['hide', [[0, hidden(b, 15, 3)], [1, hideIn(b, 32, SPEED * 1.25, 2)], glance()]],
    ['panic', [[0, calm(b)], [1, flee(b, 'hostile', SPEED * 1.5, 6)], [1, flee(b, 'hurtBy', SPEED * 1.5, 6)], [3, wander(b, SPEED * 1.5, 2, 2)], glance()]],
  ];
  return {
    acts, needs: { work: 'job', meet: 'meeting' }, sensors: [living(b), idleSensor(), finds(b), beds(b), hurt(b, () => S(b).blow), hostiles(b), kids(b), fields(b, () => folk(b.e).job === 'farmer' ? 'farmland' : null), golems(b)], // 2-й — игрок для подарков
    day: baby ? [[0, 'rest'], [10, 'idle'], [3000, 'play'], [6000, 'idle'], [10000, 'play'], [12000, 'rest']] : [[0, 'rest'], [10, 'idle'], [2000, 'work'], [9000, 'meet'], [11000, 'idle'], [12000, 'rest']],
  };
}
/** Villager.refreshBrain: новая профессия или возраст — новые поведения, память остаётся */
function renew(b: Brain, time: number) { const old = mindOf(b), lvl = old?.lvl ?? new GameRandom(BigInt(Math.floor(b.env.random() * 2 ** 48))); old?.stopAll(); S(b).baby = b.e.age < 0; new Mind(b, () => plan(b), lvl, time).set('golem', old?.get('golem')); }

export const villager: Kind = {
  zapped: (w, e) => { if (!w.env.diff()) return; const c = turn(w, e, 'witch'); c.age = 0; c.vil = undefined; c.keep = true; w.places.stale = true; return true; },
  w: .6, h: 1.95, eye: 1.62, baby: [.49, .98, .63], hp: 20, speed: .5, trek: 48, doors: true, swims: true, malus: { [PT.NEAR_FIRE]: 16, [PT.FIRE]: -1 }, quiet: monster.quiet, plainSteps: true, loot: [], xp: 0,
  goals: () => {}, value: () => 0,
  begin: (_w, e, b) => { heal(e); if (!mindOf(b) || S(b).baby !== e.age < 0) { if (!mindOf(b) && !b.env.list.some(o => o !== e && (o as Mob).type === 'villager')) b.env.places.stale = true; renew(b, b.env.time() - 1); } if (e.bed && noBed(b)) rise(b); },
  think: b => { const m = mindOf(b); if (b.env.taped()) m.lvl.seed(BigInt(b.e.tickCount * 31 + b.e.id)); m.tick(); after(b); b.rnd.int(100); },
  live: (w, e) => pick(w, e),
  tick: (_w, e, b) => { if (e.bed) e.pitch = 0; const v = folk(e); if (v.no) v.no--; fade(b); attend(b); },
  hatch: (w, e, x, y, z) => { folk(e).type = clothesOf(w.env.biome(x, y, z)); },
  child: (w, a, b, r) => { const n = r.double(), type = n < .5 ? clothesOf(w.env.biome(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z))) : folk(n < .75 ? a : b).type; return { vil: { type, job: 'none', rank: 1, xp: 0 } }; },
  use: (_w, _e, _item, b) => open(b), trade: (_w, _e, b, what) => deal(b, what),
  hurt: (e: Mob, by: Blow, b: Brain, harm: () => boolean) => {
    if (e.hp > 0 && e.bed) rise(b); const who = by.by ?? (by.player ? -1 : null), ok = harm(); if (ok) S(b).blow = { at: b.env.time(), who };
    if (ok && who !== null) { if (!by.mild) add(e, who, 'minor_negative', 25); if (who < 0 && e.hp > 0) b.env.hearts(e, 5, 'angry'); if (e.hp <= 0) for (const o of mindOf(b)?.get('seen')?.all(o => (o as Mob).type === 'villager') ?? []) add(o as Mob, who, 'major_negative', 25); if (tradeOf(b).open) reprice(b); } // setLastHurtByMob, tellWitnessesThatIWasMurdered
    if (e.hp <= 0) leave(b); return ok;
  },
  gone: (_w, e, b) => { quit(b); if (e.bed) rise(b); leave(b); },
  sound: (e, b, what) => what !== 'ambient' ? 'villager.' + what : e.bed ? '' : tradeOf(b).open ? 'villager.trade' : 'villager.ambient',
  coat: (e, b) => { const v = folk(e), h = b && tradeOf(b).hand; return [v.type, v.job, v.rank, e.bed ? e.bedSide ?? '' : '', ...(h ? [JSON.stringify(h)] : [])].join(':'); }, act: e => folk(e).no ? 4096 : 0,
};
/** releaseAllPois */
function leave(b: Brain) { for (const k of ['home', 'job', 'maybe', 'meeting'] as const) { release(b, k); const m = mindOf(b); if (m) m.forget(k); else delete b.e.mem?.[k]; } }

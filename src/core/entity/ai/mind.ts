// Ум с памятью (Brain): память, датчики и поведения по занятиям — у жителя (потом и у других мобов с Brain). Обычные цели — brain.ts, поверх него
// и работает: путь, руль и взгляд — его. Порядок тика — как в игре: забыть старое → датчики → начать, что можно → продолжить начатое.
// Поведения — в behavior/, датчики — sensor.ts, какие из них у моба — в его файле (npc/).
import { GameRandom } from '../../random.ts';
import { f32, type Ent } from '../base.ts';
import type { Mob } from '../mob.ts';
import type { Brain } from './brain.ts';
import type { Path } from './path.ts';

/** куда смотреть или идти (PositionTracker): точка, клетка, видно ли; who — если это кто-то */
export type Spot = { at: () => number[], cell: () => number[], seen: () => boolean, who?: Ent };
/** скорость: число или по обстановке */
export type Pace = number | (() => number);
export const paceOf = (v: Pace) => typeof v === 'number' ? v : v();
export type Walk = { to: Spot, speed: number, /** насколько близко подойти (клеток по осям) */ near: number };
/** память (MemoryModuleType) */
export type Memory = {
  home: number[], job: number[], /** присмотрел рабочее место, ещё не дошёл */ maybe: number[], meeting: number[], woken: number, // сохраняются
  /** живые рядом — от ближнего; видимые; дети; враг; блоки для работы (грядки) */ living: Ent[], seen: Seen, kids: Mob[], hostile: Ent, fields: number[][], bed: number[],
  /** бой: на кого напал, от кого убегает, перезарядка удара; присмирел; ближний отпугивающий блок; игрок, на которого можно напасть; хоглины и пиглины рядом */ target: Ent, avoid: Ent, cool: boolean, calm: boolean, repel: number[], prey: Ent, /** сколько ещё притворяется мёртвым */ limp: number, /** лягушка: в воде ли, ждёт икру, на кого язык, до кого не добраться */ wet: boolean, pregnant: boolean, bite: Ent, dodged: number[], /** броненосец: рядом опасно; сколько ещё не оглядываться */ danger: boolean, gazeCd: number, hoglins: Mob[], piglins: Mob[],
  /** пиглины: на кого зол; недавно охотился; рассматривает золото, обижен — не берёт; какой предмет хочет, сколько тиков к нему идёт, надоело; где празднует, танцует; недавно ел; кто рядом: игрок на виду, иссушитель, зомбифицированный, хоглин для охоты, игрок без золота, игрок с золотом в руке, взрослые пиглины */
  mad: Ent, sated: boolean, admire: boolean, spoiled: boolean, item: Ent, reach: number, dull: boolean, party: number[], dance: boolean, ate: boolean, guest: Ent, nemesis: Ent, rotten: Ent, game: Ent, naked: Ent, rich: Ent, kin: Mob[],
  /** вихрь: куда прыгнет, набирает воздух, отдых от прыжка, прыгнул из воды; пора бросать ветер, замах, после броска, отдых от броска */
  spot: number[], inhale: boolean, jumpRest: boolean, leaving: boolean, gust: boolean, gustUp: boolean, gustDown: boolean, gustRest: boolean,
  /** хранитель: на кого ревёт, где шумело, кто ближний; принюхивается, вылезает; отдых — от принюхивания (sniffCd — у нюхача), от слуха, от касаний, от удара звуком; скоро не уйдёт в землю; недавно в него стреляли; рёв и удар звуком: ждёт звука, звук был */
  roar: Ent, trail: number[], close: Ent, sniffing: boolean, emerging: boolean, hushed: boolean, touched: boolean, boomCd: boolean, digCd: boolean, shotAt: boolean, roarWait: boolean, roarRest: boolean, boomWait: boolean, boomRest: boolean,
  /** ранен (DamageSource), кем */ hurt: boolean, hurtBy: Ent,
  /** нюхач: копает, куда идёт копать, отдыхает от раскопок, доволен, где уже копал */ digs: boolean, sniffAt: number[], sniffCd: boolean, happy: boolean, dug: number[][],
  /** тихоня: кто-то дал предмет; любимый нотный блок и сколько ещё о нём помнит; сколько не подбирать */ liked: boolean, noteAt: number[], noteCd: number, grabCd: number,
  /** медный голем: сундуки, где уже был и куда не дойти; отдых */ visited: number[][], cutOff: number[][], haulCd: number, /** наутилус: отдых от рывка; когда снова искать фугу */ chargeCd: number, foeCd: number,
  /** услышал колокол — когда; где прячется */ heard: number, hide: number[],
  look: Spot, walk: Walk, path: Path, /** двери, которые открыл */ doors: Set<string>, /** с кем занят */ mate: Ent, /** с какого тика не дойти */ lost: number, slept: number, /** до какого тика помнит голема */ golem: number,
  /** животные: игрок с кормом, пара, ближний взрослый, испуган, в прыжке, куда таранит; отсчёты — корм, прыжок, таран */ tempt: Ent, breed: Ent, adult: Ent, panic: boolean, air: boolean, ram: number[], temptCd: number, jumpCd: number, ramCd: number,
};
export type Key = keyof Memory;
export type Activity = 'emerge' | 'dig' | 'roar' | 'investigate' | 'sniff' // хранитель
  | 'pre_raid' | 'raid' | 'hide' // жители в набеге и от колокола
  | 'core' | 'idle' | 'work' | 'play' | 'rest' | 'meet' | 'panic' | 'long_jump' | 'ram' | 'fight' | 'avoid' | 'admire_item' | 'celebrate' | 'play_dead' | 'sniff' | 'dig' | 'swim' | 'lay_spawn' | 'tongue';
/** что остаётся после перезахода и смены профессии (canSerialize) */
const KEEP = new Set<Key>(['home', 'job', 'maybe', 'meeting', 'woken', 'slept', 'panic', 'temptCd', 'jumpCd', 'ramCd', 'dug', 'pregnant', 'liked', 'noteAt', 'noteCd', 'grabCd', 'visited', 'haulCd', 'foeCd']);
/** порядок занятий при равной важности — как в HashMap игры (hashCode имени) */
const slot = (s: string) => { let h = 0; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return (h ^ h >>> 16) & 15; };

/** поведение (BehaviorControl) */
export type Act = { on: boolean, go: (t: number) => boolean, tick: (t: number) => void, stop: (t: number) => void, /** сработать разом, без «начато» (Trigger) */ fire?: (t: number) => boolean, /** без этого go точно ответит «нет» и ничего не сделает (codes) */ need?: number[] };
/** условие: память есть; «!» — нет */
export type Need = Key | `!${Key}`;
/** номера памяти: есть ли она, поведения спрашивают десятки раз за тик — таблицей это втрое дешевле, чем по имени */ const IDS = new Map<string, number>(), ROOM = 256;
const idOf = (k: string) => { let i = IDS.get(k); if (i === undefined) { i = IDS.size; if (i >= ROOM) throw new Error('видов памяти больше ' + ROOM); IDS.set(k, i); } return i; };
/** условия числами: номер — память должна быть, ~номер — её быть не должно */ const codes = (need: Need[]) => need.map(n => n[0] === '!' ? ~idOf(n.slice(1)) : idOf(n));
const NEEDS = new WeakMap<Need[], number[]>();
export type Sensor = { rate: number, run: () => void };
export type Plan = { sensors: Sensor[], acts: [Activity, [number, Act][]][], /** без какой памяти занятие невозможно */ needs: Partial<Record<Activity, Key>>, /** расписание: с какого времени суток что делать */ day: [number, Activity][], /** вместо расписания: первое, чьи условия выполнены (setActiveActivityToFirstValid) */ first?: [Activity, Need[]][] };

/** ум моба; после смены профессии — уже новый, поэтому поведения спрашивают его каждый раз */
export const mindOf = (b: Brain) => b.mind!;

export class Mind {
  private b: Brain; private mem = new Map<Key, unknown>(); private plan: Plan; private left: number[]; private order: [number, Activity, Act[]][] = []; /** какая память есть — по номерам */ private on = new Uint8Array(ROOM); private acts: Act[] = [];
  /** условия всех поведений подряд (codes) и где чьи начинаются; какие, может быть, идут. Поведений у жителя под сотню, начинается из них почти никакое, а сами они разбросаны по памяти */
  private codes: Int16Array; private from: Uint16Array; private live: Uint8Array;
  /** сколько тиков ещё помнит (setMemoryWithExpiry) */ private ttl = new Map<Key, number>();
  private active = new Set<Activity>(['core', 'idle']); private checked = -1e9; /** чем занят, если больше нечем (setDefaultActivity) */ base: Activity = 'idle';
  /** случайное мира (level.random); перемешивание списков — своё у каждого списка */ lvl: GameRandom;

  constructor(b: Brain, make: () => Plan, lvl: GameRandom, time: number) {
    this.b = b; this.lvl = lvl; this.plan = make(); this.left = this.plan.sensors.map(s => b.rnd.int(s.rate)); // randomlyDelayStart
    for (const [a, list] of this.plan.acts) for (const [prio, act] of list) { let l = this.order.find(o => o[0] === prio && o[1] === a); if (!l) this.order.push(l = [prio, a, []]); l[2].push(act); }
    this.order.sort((p, q) => p[0] - q[0] || slot(p[1]) - slot(q[1]));
    for (const [k, v] of Object.entries(b.e.mem ?? {})) { this.mem.set(k as Key, v); this.on[idOf(k)] = 1; } this.acts = this.order.flatMap(o => o[2]); this.codes = Int16Array.from(this.acts.flatMap(a => a.need ?? [])); this.live = new Uint8Array(this.acts.length); this.from = new Uint16Array(this.acts.length + 1); this.acts.forEach((a, i) => { this.from[i + 1] = this.from[i] + (a.need?.length ?? 0); });
    b.mind = this; this.schedule(time);
  }

  // ─── память ───
  has(k: Key) { return this.mem.has(k); }
  get<K extends Key>(k: K) { return this.mem.get(k) as Memory[K] | undefined; }
  set<K extends Key>(k: K, v: Memory[K] | null | undefined) {
    if (v === null || v === undefined || Array.isArray(v) && !v.length) { if (this.mem.delete(k)) this.on[idOf(k)] = 0; } else { this.mem.set(k, v); this.on[idOf(k)] = 1; }
    this.ttl.delete(k); if (k === 'target') this.b.foe = (v as Ent | null)?.id ?? null;
    if (KEEP.has(k)) { const m = this.b.e.mem ??= {}; if (this.mem.has(k)) m[k] = v; else delete m[k]; }
  }
  /** запомнить на ttl тиков */
  setFor<K extends Key>(k: K, v: Memory[K], ttl: number) { this.set(k, v); this.ttl.set(k, ttl); }
  /** сколько тиков ещё помнит (getTimeUntilExpiry); бессрочно или нет такой памяти — Infinity */
  lasts(k: Key) { return this.ttl.get(k) ?? Infinity; }
  forget(...ks: Key[]) { for (const k of ks) this.set(k, null); }
  met(need: Need[]) { let l = NEEDS.get(need); if (!l) NEEDS.set(need, l = codes(need)); return this.fits(l); }
  /** выполнены ли условия (codes) */
  fits(l: number[]) { const { on } = this; for (let i = 0; i < l.length; i++) { const c = l[i]; if (c < 0 ? on[~c] : !on[c]) return false; } return true; }

  // ─── занятия ───
  busy(a: Activity) { return this.active.has(a); }
  /** чем занят, кроме основного */
  get doing() { return [...this.active].find(a => a !== 'core'); }
  /** setActiveActivityIfPossible: нельзя — просто гуляет */
  begin(a: Activity) { const n = this.plan.needs[a], ok = this.plan.acts.some(p => p[0] === a) && (!n || this.has(n)); if (!ok) a = this.base; if (!this.busy(a)) this.active = new Set(['core', a]); }
  /** занятие — первое подходящее; ни одно — остаётся прежнее */
  choose() {
    const f = this.plan.first?.find(([, need]) => this.met(need)); if (!f || this.busy(f[0])) return;
    for (const a of this.active) { const k = a !== 'core' && this.plan.needs[a]; if (k) this.forget(k); } this.active = new Set(['core', f[0]]); // memoriesToEraseWhenStopped
  }
  /** updateActivityFromSchedule: не чаще раза в секунду */
  schedule(t: number) {
    if (t - this.checked <= 20) return; this.checked = t; const day = this.plan.day, now = this.b.env.clock(); let a = day[day.length - 1][1];
    for (const [from, what] of day) if (now >= from) a = what; if (!this.busy(a)) this.begin(a);
  }

  // ─── тик ───
  tick() {
    const t = this.b.env.time(); for (const [k, n] of this.ttl) if (n <= 0) this.forget(k); else this.ttl.set(k, n - 1);
    const { sensors } = this.plan; for (let i = 0; i < sensors.length; i++) if (--this.left[i] <= 0) { this.left[i] = sensors[i].rate; sensors[i].run(); }
    const { acts, codes, from, live, on } = this; let i = 0;
    for (const o of this.order) { const end = i + o[2].length; if (!this.active.has(o[1])) { i = end; continue; }
      next: for (; i < end; i++) { for (let j = from[i], e = from[i + 1]; j < e; j++) { const c = codes[j]; if (c < 0 ? on[~c] : !on[c]) continue next; } const act = acts[i]; if (!act.on) { act.go(t); if (act.on) live[i] = 1; } } }
    for (const act of this.running()) act.tick(t);
  }
  private running() { const l: Act[] = [], { live, acts } = this; for (let i = 0; i < live.length; i++) if (live[i]) { if (acts[i].on) l.push(acts[i]); else live[i] = 0; } return l; }
  stopAll() { const t = this.b.env.time(); for (const a of this.running()) a.stop(t); }
}

/** живые вокруг, которых видно (NearestVisibleLivingEntities): видно ли — смотрит, когда спросят, и помнит до следующего обхода датчика */
export class Seen {
  private b: Brain; private list: Ent[]; private memo = new Map<number, boolean>();
  constructor(b: Brain, list: Ent[]) { this.b = b; this.list = list; }
  /** Sensor.isEntityTargetable: ближе 16 (присевший игрок — на 20 % ближе), не за стеной */
  private sees(o: Ent) {
    let v = this.memo.get(o.id); if (v !== undefined) return v; const b = this.b, n = now(b, o), h = b.env.eye(), k = o.kind === 'player' && h > 1 && h < 1.5 ? .8 : 1;
    v = !!n && b.far(n) <= Math.max(b.range * k, 2) ** 2 && b.see(n); this.memo.set(o.id, v); return v;
  }
  all(ok: (o: Ent) => boolean) { return this.list.filter(o => ok(o) && this.sees(o)); }
  first(ok: (o: Ent) => boolean) { return this.list.find(o => ok(o) && this.sees(o)); }
  has(o: Ent) { return this.list.some(q => q.id === o.id) && this.sees(o); }
}

/** кто это сейчас: игрок каждый раз новый; мёртв или пропал — null */
export const now = (b: Brain, o: Ent): Ent | null => o.kind === 'player' ? b.env.player() : o.removed || (o as Mob).hp <= 0 ? null : o;
/** EntityTracker: следит за живым; eyes — за глазами */
export function onEnt(b: Brain, o: Ent, eyes = true, /** идёт к глазам, а не к ногам (targetEyeHeight) */ high = false): Spot {
  const p = () => now(b, o) ?? o;
  return { who: o, at: () => { const q = p(); return [q.x, eyes ? b.eyesOf(q) : q.y, q.z]; }, cell: () => { const q = p(); return [Math.floor(q.x), Math.floor(high ? b.eyesOf(q) : q.y), Math.floor(q.z)]; }, seen: () => o.kind === 'item' || !!now(b, o) && !!mindOf(b).get('seen')?.has(o) };
}
/** BlockPosTracker */
export const onCell = (c: number[]): Spot => ({ at: () => [c[0] + .5, c[1] + .5, c[2] + .5], cell: () => c, seen: () => true });
/** closerToCenterThan: середина клетки ближе d */
export const within = (b: Brain, c: number[], d: number) => (c[0] + .5 - b.e.x) ** 2 + (c[1] + .5 - b.e.y) ** 2 + (c[2] + .5 - b.e.z) ** 2 < d * d;
/** distManhattan */
export const steps = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

// ─── из чего собраны поведения ───
/** Behavior: длится от min до max тиков, пока keep */
export function lasting(b: Brain, need: Need[], o: { min?: number, max?: number, /** без срока */ endless?: boolean, can?: (t: number) => boolean, start?: (t: number) => void, keep?: (t: number) => boolean, tick?: (t: number) => void, stop?: (t: number, /** вышел срок (timedOut) */ late: boolean) => void }): Act {
  const min = o.min ?? 60, max = o.max ?? min, l = codes(need); let end = 0;
  const act: Act = {
    on: false, need: l,
    go: t => { const m = mindOf(b); if (!m.fits(l) || o.can && !o.can(t)) return false; act.on = true; end = t + min + m.lvl.int(max + 1 - min); o.start?.(t); return true; },
    tick: t => { if ((o.endless || t <= end) && o.keep?.(t)) o.tick?.(t); else act.stop(t); },
    stop: t => { act.on = false; o.stop?.(t, t > end); },
  };
  return act;
}
/** OneShot (BehaviorBuilder): срабатывает разом */
export function once(b: Brain, need: Need[], run: (t: number, m: Mind) => boolean): Act {
  const l = codes(need), fire = (t: number) => { const m = mindOf(b); return m.fits(l) && run(t, m); };
  const act: Act = { on: false, need: l, fire, go: t => act.on = fire(t), tick: () => { act.on = false; }, stop: () => { act.on = false; } }; return act;
}
/** BehaviorBuilder.triggerIf: только если ok */
export const when = <A extends Pick<Act, 'go' | 'need'>>(ok: () => boolean, a: A): A => { const go = a.go; a.need = undefined; /* ok спрашивают всегда */ a.go = t => ok() && go(t); return a; };
/** DoNothing */
export function nothing(b: Brain, min: number, max: number): Act {
  let end = 0; const act: Act = { on: false, go: t => { act.on = true; end = t + min + mindOf(b).lvl.int(max + 1 - min); return true; }, tick: t => { if (t > end) act.on = false; }, stop: () => { act.on = false; } }; return act;
}
/** чего ещё нет: не начинается, но место в списке (и его случайное) занимает */
export const never: () => Act = () => ({ on: false, go: () => false, fire: () => false, tick: () => {}, stop: () => {} });

/** ShufflingList: порядок — случайный, чем больше вес, тем чаще раньше; перемешивает прошлый порядок */
function shuffler(b: Brain, list: [Act, number][]) {
  const r = new GameRandom(b.env.taped() ? 0n : BigInt(Math.floor(b.env.random() * 2 ** 48))); const l = list.map(([act, w]) => ({ act, w, k: 0 })); let acts = list.map(e => e[0]);
  return { all: () => acts, mix: () => { for (const e of l) e.k = -Math.pow(r.float(), f32(1 / e.w)); l.sort((p, q) => p.k - q.k); acts = l.map(e => e.act); } };
}
/** GateBehavior, RunOne: одно из списка — первое, что смогло начаться (all — все, что смогли: TRY_ALL); shuffled — вразнобой; drop — что забыть в конце */
export function gate(b: Brain, need: Need[], list: [Act, number][], shuffled = true, drop: Key[] = [], all = false): Act {
  const l = shuffler(b, list), q = codes(need);
  const act: Act = {
    on: false, need: q, go: t => { if (!mindOf(b).fits(q)) return false; act.on = true; if (shuffled) l.mix(); l.all().filter(a => !a.on).find(a => a.go(t) && !all); return true; },
    tick: t => { for (const a of l.all()) if (a.on) a.tick(t); if (!l.all().some(a => a.on)) act.stop(t); },
    stop: t => { act.on = false; for (const a of l.all()) if (a.on) a.stop(t); mindOf(b).forget(...drop); },
  };
  return act;
}
/** TriggerGate.triggerOneShuffled */
export function either(b: Brain, list: [Act, number][]) { const l = shuffler(b, list); return once(b, [], t => { l.mix(); l.all().find(a => a.fire!(t)); return true; }); }

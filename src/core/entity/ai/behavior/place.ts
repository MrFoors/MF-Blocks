// Поведения у мест деревни: занять кровать, работу, колокол; работать; спать; двери
import { boxesNear, f32, nm, secTouch, type Ent } from '../../base.ts';
import { info } from '../../../world/game.ts';
import { msin, mcos } from '../../../mth.ts';
import type { Mob } from '../../mob.ts';
import { JOBS, jobOf, type Job } from '../../npc/job.ts';
import { reachOf } from '../poi.ts';
import { atan2 } from '../angles.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, onCell, once, within, type Act, type Key } from '../mind.ts';
import type { Node, Path } from '../path.ts';
import { release } from './walk.ts';
import { compost } from './farm.ts';
import { restock } from './trade.ts';

const isBed = (s?: string | null) => !!s && /_bed\[/.test(s) && !s.startsWith('minecraft:straw'), taken = (s?: string | null) => isBed(s) && /occupied=true/.test(s!);
const SIDE: Record<string, number[]> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
/** дверь или кровать — обе половины (вторая повторяет первую: updateShape) */
function setBoth(b: Brain, c: number[], prop: string, on: boolean) {
  const { get, set } = b.env, s = get(c[0], c[1], c[2])!, f = SIDE[/facing=(\w+)/.exec(s)![1]], d = /part=head/.test(s) ? [-f[0], 0, -f[1]] : /part=foot/.test(s) ? [f[0], 0, f[1]] : [0, /half=lower/.test(s) ? 1 : -1, 0], o = [c[0] + d[0], c[1] + d[1], c[2] + d[2]], t = get(o[0], o[1], o[2]);
  const flip = (q: string) => q.replace(RegExp(prop + '=\\w+'), prop + '=' + on); set(c[0], c[1], c[2], flip(s)); if (t && nm(t) === nm(s)) set(o[0], o[1], o[2], flip(t));
}
const happy = (b: Brain) => b.env.hearts(b.e, 5, true);
const data = (e: Mob) => e.vil!;

// ─── двери (InteractWithDoor) ───
const isDoor = (s?: string | null) => /_door$/.test(nm(s ?? undefined)) && nm(s!) !== 'iron_door', opened = (s: string) => /open=true/.test(s);
function setDoor(b: Brain, c: number[], open: boolean) {
  setBoth(b, c, 'open', open); mindOf(b).lvl.float(); // высота звука; сам звук — у клиента, по смене состояния (stateSound.ts)
}
const cellOf = (n?: Node | null) => n ? [n.x, n.y, n.z] : null, same = (a: number[] | null, c: number[]) => !!a && a[0] === c[0] && a[1] === c[1] && a[2] === c[2];
/** closeDoorsThatIHaveOpenedOrPassedThrough: прошёл — закрыл; далеко, сломана или кто-то идёт следом — забыл */
function closeDoors(b: Brain, from: number[] | null, to: number[] | null) {
  const m = mindOf(b), doors = m.get('doors'); if (!doors) return;
  const coming = (c: number[]) => (m.get('living') ?? []).some((o: Ent) => { if ((o as Mob).type !== b.e.type || (c[0] + .5 - o.x) ** 2 + (c[1] + .5 - o.y) ** 2 + (c[2] + .5 - o.z) ** 2 >= 4) return false; const p = mindOf(b.env.mind(o as Mob))?.get('path'); return !!p && p.next > 0 && p.next < p.nodes.length && (same(cellOf(p.nodes[p.next - 1]), c) || same(cellOf(p.nodes[p.next]), c)); });
  for (const k of [...doors]) { const c = k.split(',').map(Number); if (same(from, c) || same(to, c)) continue; const s = b.env.get(c[0], c[1], c[2]); doors.delete(k); if (within(b, c, 3) && isDoor(s) && opened(s!) && !coming(c)) setDoor(b, c, false); }
}
export function doors(b: Brain): Act {
  let last: Node | null = null, wait = 0;
  return once(b, ['path'], (_t, m) => {
    const p = m.get('path') as Path; if (p.next <= 0 || p.next >= p.nodes.length) return false; const to = p.nodes[p.next], a = cellOf(p.nodes[p.next - 1])!, c = cellOf(to)!;
    if (last && same(cellOf(last), c)) wait = 20; else if (--wait > 0) return false; last = to;
    const keep = (q: number[]) => { const d = m.get('doors'); if (d) d.add(q.join()); else m.set('doors', new Set([q.join()])); };
    const s = b.env.get(a[0], a[1], a[2]); if (isDoor(s)) { if (!opened(s!)) setDoor(b, a, true); keep(a); }
    const s2 = b.env.get(c[0], c[1], c[2]); if (isDoor(s2) && !opened(s2!)) { setDoor(b, c, true); keep(c); }
    closeDoors(b, a, c); return true;
  });
}

// ─── сон ───
const sized = (b: Brain) => { const e = b.e, s = e.bed ? [.2, .2] : e.age < 0 ? b.m.baby! : [b.m.w, b.m.h]; e.wide = f32(s[0]) / 2; e.tall = f32(s[1]); };
/** LivingEntity.startSleeping */
function lie(b: Brain, c: number[]) {
  const e = b.e, s = b.env.get(c[0], c[1], c[2]); if (!isBed(s)) return false; const top = Math.max(...info(s!)!.outline.map(q => q[4])) + .5;
  e.x = c[0] + .5; e.y = c[1] + top + .125; e.z = c[2] + .5; setBoth(b, c, 'occupied', true); e.bed = c; e.bedSide = /facing=(\w+)/.exec(s!)![1]; sized(b); e.vx = e.vy = e.vz = 0; secTouch(e); return true;
}
/** LivingEntity.stopSleeping: встаёт рядом с кроватью, где свободно (AbstractBedBlock.findStandUpPosition). ponytail: двухъярусная кровать — как обычная; опасные клетки не отличает */
export function rise(b: Brain) {
  const e = b.e, c = e.bed; if (!c) return; const { get, minY } = b.env, s = get(c[0], c[1], c[2]); e.bed = undefined; sized(b);
  if (isBed(s)) {
    const f = SIDE[/facing=(\w+)/.exec(s!)![1]], right = [-f[1], f[0]], a = f32(e.rot * f32(Math.PI / 180)), d = f32(f32(right[0] * -msin(a)) + f32(right[1] * mcos(a))) > 0 ? [-right[0], -right[1]] : right;
    setBoth(b, c, 'occupied', false);
    const at = [[1, 0], [1, -1], [1, -2], [0, -2], [-1, -2], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [0, 0], [0, -1]].map(([p, q]) => [c[0] + d[0] * p + f[0] * q, c[2] + d[1] * p + f[1] * q]);
    const spot = ([x, z]: number[]) => { // DismountHelper.findSafeDismountLocation
      const y = c[1], top = (h: number) => { const q = h < minY ? null : get(x, h, z); return h < minY ? 1 : q ? Math.max(-Infinity, ...info(q)?.collision.map(v => v[4] + .5) ?? []) : -Infinity; }; let h = top(y);
      if (h === -Infinity) { h = top(y - 1) - 1; if (!(h >= 0)) return null; } if (!(h < 1)) return null; const w = e.wide!, q = [x + .5 - w, y + h, z + .5 - w, x + .5 + w, y + h + e.tall!, z + .5 + w];
      return boxesNear(get, minY, q, [0, 0, 0]).some(v => v[0] < q[3] - 1e-7 && v[3] > q[0] + 1e-7 && v[1] < q[4] - 1e-7 && v[4] > q[1] + 1e-7 && v[2] < q[5] - 1e-7 && v[5] > q[2] + 1e-7) ? null : [x + .5, y + h, z + .5];
    };
    let p: number[] | null = null; for (const q of at) if (p = spot(q)) break; p ??= [c[0] + .5, c[1] + 1.1, c[2] + .5];
    const X = c[0] + .5 - p[0], Y = c[1] - p[1], Z = c[2] + .5 - p[2], l = Math.sqrt(X * X + Y * Y + Z * Z), k = l < f32(1e-5) ? 0 : 1 / l;
    e.x = p[0]; e.y = p[1]; e.z = p[2]; e.rot = wrapD(atan2(Z * k, X * k) * 180 / f32(Math.PI) - 90); e.pitch = 0; secTouch(e);
  }
  mindOf(b)?.set('woken', b.env.time());
}
const wrapD = (a: number) => { a %= 360; if (a >= 180) a -= 360; if (a < -180) a += 360; return f32(a); };
/** кровати не стало — встаёт (checkBedExists) */
export const noBed = (b: Brain) => { const c = b.e.bed!; return !isBed(b.env.get(c[0], c[1], c[2])); };
/** SleepInBed */
export function sleep(b: Brain): Act {
  let next = -1;
  return lasting(b, ['home'], {
    endless: true, can: t => { const m = mindOf(b), c = m.get('home')!, w = m.get('woken'), s = b.env.get(c[0], c[1], c[2]); return !(w !== undefined && t - w > 0 && t - w < 100) && within(b, c, 2) && isBed(s) && !taken(s); },
    start: t => { if (t <= next) return; const m = mindOf(b); closeDoors(b, null, null); if (lie(b, m.get('home')!)) m.set('slept', t); m.forget('walk', 'lost'); },
    keep: () => { const m = mindOf(b), c = m.get('home'); return !!c && m.busy('rest') && b.e.y > c[1] + .4 && within(b, c, 1.14); },
    stop: t => { if (b.e.bed) { rise(b); next = t + 40; } },
  });
}
/** WakeUp */
export const wake = (b: Brain) => once(b, [], (_t, m) => { if (m.busy('rest') || !b.e.bed) return false; rise(b); return true; });
/** JumpOnBed: ребёнок бежит к кровати и прыгает 3–6 раз */
export function jumpOnBed(b: Brain, speed: number): Act {
  let at: number[] | null = null, walk = 0, jumps = 0, rest = 0; const bed = (dy: number) => isBed(b.block(dy)), over = () => bed(0) || bed(-1);
  return lasting(b, ['bed', '!walk'], {
    endless: true, can: () => b.e.age < 0,
    start: () => { const m = mindOf(b); at = m.get('bed')!; walk = 100; jumps = 3 + m.lvl.int(4); rest = 0; m.set('walk', { to: onCell(at), speed: f32(speed), near: 0 }); },
    keep: () => b.e.age < 0 && !!at && isBed(b.env.get(at[0], at[1], at[2])) && (over() ? jumps > 0 : walk > 0),
    tick: () => { if (!over()) walk--; else if (rest > 0) rest--; else if (bed(0)) { b.jump = true; jumps--; rest = 5; } }, stop: () => { at = null; },
  });
}

// ─── места ───
type Memo = 'home' | 'job' | 'maybe' | 'meeting';
type Fit = (type: string) => boolean;
/** ValidateNearbyPoi: рядом, а места уже нет или в кровати спит другой — забыл */
export const check = (b: Brain, fit: Fit, key: Memo) => once(b, [key], (_t, m) => {
  const c = m.get(key)!, p = b.env.places, type = p.type(c); if (!within(b, c, 16)) return false;
  if (!type || !fit(type)) m.forget(key);
  else if (taken(b.env.get(c[0], c[1], c[2])) && !b.e.bed) { m.forget(key); if (!b.env.living(b.e, 48).some(o => { const q = (o as Mob).bed; return !!q && same(q, c); })) p.release(c); }
  return true;
});
/** AcquirePoi: раз в 1–2 секунды смотрит 5 ближайших свободных мест в 48 блоках; дойти можно — занимает. Не дошёл — эти места пробует всё реже */
export function acquire(b: Brain, fit: Fit, key: Memo, o: { adult?: boolean, joy?: boolean, unless?: Key, ok?: (c: number[]) => boolean } = {}): Act {
  let next: number | null = null; const tried = new Map<string, { at: number, wait: number, next: number }>();
  const mark = (q: { at: number, wait: number, next: number }, t: number) => { q.at = t; q.wait = Math.min(q.wait + mindOf(b).lvl.int(40) + 40, 400); q.next = t + q.wait; };
  return once(b, o.unless ? [`!${o.unless}`, `!${key}`] : [`!${key}`], (t, m) => {
    if (o.adult && b.e.age < 0) return false; if (next === null) { next = t + m.lvl.int(20); return false; } if (t < next) return false; next = t + 20 + m.lvl.int(20);
    for (const [k, q] of tried) if (t - q.at >= 400) tried.delete(k);
    const l = b.env.places.near(b.cell(), 48, fit, 'free').filter(p => { const q = tried.get(p.at.join()); if (!q) return true; if (t < q.next) return false; mark(q, t); return true; }).slice(0, 5).filter(p => o.ok?.(p.at) ?? true);
    const path = l.length ? b.createTo(l.map(p => p.at), Math.max(...l.map(p => reachOf(p.type)))) : null;
    if (path?.ok) { b.env.places.take(path.target); m.set(key, path.target); if (o.joy) happy(b); tried.clear(); }
    else for (const p of l) { const k = p.at.join(); if (!tried.has(k)) { const q = { at: 0, wait: 0, next: 0 }; mark(q, t); tried.set(k, q); } }
    return true;
  });
}
/** validateBedPoi */
export const freeBed = (b: Brain) => (c: number[]) => { const s = b.env.get(c[0], c[1], c[2]); return isBed(s) && !taken(s); };
/** SetClosestHomeAsWalkTarget, NearestBedSensor: до какой кровати дойти (за раз — не больше 4 непроверенных) */
export function ownPath(b: Brain, type: string, tried: Map<string, number>, t: number) {
  let n = 0; const l = b.env.places.near(b.cell(), 48, q => q === type).filter(p => { const k = p.at.join(); if (tried.has(k) || ++n >= 5) return false; tried.set(k, t + 40); return true; });
  const path = l.length ? b.createTo(l.map(p => p.at), 1) : null; if (path?.ok) return path.target; if (n < 5) for (const [k, till] of tried) if (till < t) tried.delete(k); return null;
}
/** SetClosestHomeAsWalkTarget: своей кровати нет — к ближайшей */
export function nearHome(b: Brain, speed: number): Act {
  const tried = new Map<string, number>(); let last = -1e9;
  return once(b, ['!walk', '!home'], (t, m) => {
    if (t - last < 20) return false; const c = b.cell(), p = b.env.places.near(c, 48, q => q === 'home')[0]; if (!p || (p.at[0] - c[0]) ** 2 + (p.at[1] - c[1]) ** 2 + (p.at[2] - c[2]) ** 2 <= 4) return false;
    last = t + m.lvl.int(20); const to = ownPath(b, 'home', tried, last); if (to) m.set('walk', { to: onCell(to), speed: f32(speed), near: 1 }); return true;
  });
}
/** InsideBrownianWalk: под крышей топчется по соседним клеткам */
export const shuffle = (b: Brain, speed: number) => once(b, ['!walk'], (_t, m) => {
  const { env } = b, [x, y, z] = b.cell(); if (env.sky(x, y, z)) return false; const l: number[][] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) l.push([x + i, y + j, z + k]);
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(env.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  const c = l.find(c => !env.sky(c[0], c[1], c[2]) && b.solidUnder(c[0], c[1] + 1, c[2])); if (c) m.set('walk', { to: onCell(c), speed: f32(speed), near: 0 }); return true; // стоять можно на самом блоке (entityCanStandOn)
});
/** GoToClosestVillage */
export const toVillage = (b: Brain, speed: number, near: number) => once(b, ['!walk'], (_t, m) => {
  const pl = b.env.places, c = b.cell(), d = pl.far(c); if (d <= 1) return false; let to: number[] | null = null;
  for (let i = 0; i < 5; i++) { const p = b.pick(15, 7, true, q => -pl.far(q)); if (!p) continue; const n = pl.far(p); if (n < d) { to = p; break; } if (n === d) to = p; }
  if (to) m.set('walk', { to: onCell(to), speed: f32(speed), near }); return true;
});

// ─── работа ───
const villagers = (b: Brain, l: Ent[]) => l.filter(o => (o as Mob).type === 'villager' && o.id !== b.e.id && !o.removed && (o as Mob).hp > 0) as Mob[];
/** PoiCompetitorScan: одно место у двоих — остаётся у того, кто опытнее */
export const rivals = (b: Brain) => once(b, ['job', 'living'], (_t, m) => {
  const c = m.get('job')!, type = b.env.places.type(c); if (!type) return true; let best = b.e;
  for (const o of villagers(b, m.get('living')!)) { const q = mindOf(b.env.mind(o)), j = q?.get('job'); if (!j || !same(j, c) || data(o).job !== type) continue; const [win, lose] = data(best).xp > data(o).xp ? [best, o] : [o, best]; mindOf(b.env.mind(lose)).forget('job'); best = win; }
  return true;
});
/** GoToPotentialJobSite */
export const goToJob = (b: Brain, speed: number) => lasting(b, ['maybe'], {
  min: 1200, can: () => { const a = mindOf(b).doing; return !a || a === 'idle' || a === 'work' || a === 'play'; }, keep: () => mindOf(b).has('maybe'),
  tick: () => { const m = mindOf(b), to = onCell(m.get('maybe')!); m.set('look', to); m.set('walk', { to, speed: f32(speed), near: 1 }); }, stop: () => { release(b, 'maybe'); mindOf(b).forget('maybe'); },
});
/** YieldJobSite: рядом мастер этого дела без места — уступает */
export const yieldJob = (b: Brain, speed: number) => once(b, ['maybe', '!job', 'living'], (_t, m) => {
  if (b.e.age < 0 || data(b.e).job !== 'none') return false; const c = m.get('maybe')!, type = b.env.places.type(c); if (!type) return true;
  const o = villagers(b, m.get('living')!).find(o => { const q = b.env.mind(o), n = mindOf(q); if (!n || n.has('maybe') || data(o).job !== type) return false; const j = n.get('job'); return j ? same(j, c) : !!q.create(c, reachOf(type))?.ok; }); if (!o) return true;
  m.forget('walk', 'look', 'maybe'); const n = mindOf(b.env.mind(o)); if (!n.has('job')) { const to = onCell(c); n.set('look', to); n.set('walk', { to, speed: f32(speed), near: 1 }); n.set('maybe', c); } return true;
});
/** AssignProfessionFromJobSite: дошёл до места — оно его; безработный получает профессию */
export const hire = (b: Brain, changed: () => void) => once(b, ['maybe'], (_t, m) => {
  const c = m.get('maybe')!; if (!within(b, c, 2)) return false; m.forget('maybe'); m.set('job', c); happy(b); const j = jobOf(b.env.places.type(c)); if (data(b.e).job === 'none' && j) { data(b.e).job = j; changed(); } return true;
});
/** ResetProfession: места нет, а торговать ещё не начал — снова безработный */
export const fire = (b: Brain, changed: () => void) => once(b, ['!job'], () => { const v = data(b.e); if (v.job === 'none' || v.job === 'nitwit' || v.xp || v.rank > 1) return false; v.job = 'none'; changed(); return true; });
/** WorkAtPoi: раз в 15 секунд и реже — работает. Пополняет товар. ponytail: фермер не печёт хлеб и не компостирует — вместе с инвентарём */
export function work(b: Brain): Act {
  let last = -1e9; const at = () => { const c = mindOf(b).get('job'); return !!c && within(b, c, 1.73); };
  return lasting(b, ['job'], { can: t => { if (t - last < 300 || mindOf(b).lvl.int(2) !== 0) return false; last = t; return at(); }, start: () => { const m = mindOf(b); m.set('look', onCell(m.get('job')!)); const j = data(b.e).job as Job; if (JOBS.includes(j)) b.env.say(b.e, 'entity.villager.work_' + j); if (j === 'farmer') compost(b, m.get('job')!); restock(b); }, keep: at });
}

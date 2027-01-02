// Портал Незера для мобов, предметов, вагонеток, снарядов (Entity.setAsInsidePortal, handlePortal, teleportCrossDimension).
// Открыт один мир из двух, поэтому ушедший ждёт игрока на той стороне: в записи того мира (в игре — замирает вместе с куском, если рядом никого).
// Портал Края — тут же: туда — на площадку, оттуда — к точке появления мира (EndPortalBlock.getPortalDestination).
// Правила рамки и выхода — core/world/portal.ts; сам игрок — client/gate.ts
import { box, dims, freePosition, sweptHits, type Ent, type Get } from '../core/entity/base.ts';
import { gateAt, out, within, type Axis, type Gate } from '../core/world/portal.ts';
import type { Dim } from '../core/worldgen/dims.ts';
type Pos = [number, number, number];
/** ушедшие: кто (первый — на ком сидят), куда; at — точка на той стороне, rel — место в портале; cell — портал, к которому решили выйти; with — вместе с игроком: под седлом, на плечах или его жемчуг; n — номер, только растёт */
export type Guest = { n: number, to: Dim, ents: Ent[], at: Pos, axis: Axis, rel: Pos, cell?: Pos, with?: 'ride' | 'birds' | 'pearl', /** портал Края: на той стороне портала нет, место известно */ end?: boolean, /** через врата: мир тот же */ rift?: boolean };
type Traveller = Ent & { type?: string, what?: string, hp?: number, aboard?: number, crew?: number[], rider?: unknown, bed?: unknown, heart?: unknown, leash?: unknown, raid?: unknown, yaw?: number, rot?: number, head?: number,
  /** вошёл в портал: клетка; сколько тиков после перехода ждать (portalCooldown) */ warpIn?: Pos, warpWait?: number };
type Env = {
  dim: () => Dim, sim: () => Ent[], get: Get, minY: () => number, id: (x: number, y: number, z: number) => number, pal: () => (string | null)[],
  /** убрать из мира живым: что от него сохранить */ take: (e: Ent) => Ent, /** вернуть в мир */ put: (l: Ent[]) => Ent[], awake: (x: number, z: number) => boolean,
  /** портал у клетки cell или новый рядом с at */ forge: (at: Pos, axis: Axis, cell?: Pos) => Gate, open: (to: Dim) => boolean,
  /** точка появления мира, площадка Края, клетка над верхним блоком столбца */ home: () => number[], landing: () => void, /** врата в клетке: куда ведут (null — закрыты или дороги ещё нет); жемчуг — вместе с хозяином; где у выхода встать */ rift: (at: Pos) => number[] | null, pearl: (at: Pos) => void, spot: (w: number[]) => number[], top: (x: number, z: number) => number, /** есть ли портал рядом с at: ответ — answer() */ ask: (at: Pos, r: number) => void, /** игрок верхом вошёл в портал */ carry: (g: Guest) => void };
/** getDimensionChangingDelay */ const DELAY = (e: Traveller) => e.rider || e.kind === 'minecart' || /_(boat|raft)$/.test(e.type ?? '') ? 10 : e.kind === 'arrow' || e.kind === 'bottle' ? 2 : 300;
/** canUsePortal */
const may = (e: Traveller) => !e.removed && e.kind !== 'hook' && e.aboard === undefined && (e.kind !== 'mob' || e.hp! > 0 && !e.bed && !e.heart) && !/^(wither|ender_dragon)$/.test(e.type ?? '') && !/^(area_effect_cloud|evoker_fangs)$/.test(e.what ?? '');

export class Passage {
  /** пришли сюда и ждут места; ушли отсюда и ждут, пока откроют тот мир */ guests: Guest[] = []; gone: Guest[] = []; /** номер последнего, кого взяли из записи */ seen = 0;
  /** в этом мире есть куда идти */ on = false; private env: Env; private asked: Guest | null = null; /** порталы, построенные только что: в записях их ещё нет */ private fresh: Pos[] = []; private late = 0;
  private ids = new Set<number>(); private ends = new Set<number>(); private rifts = new Set<number>(); private known = 0;
  constructor(env: Env) { this.env = env; }
  load(on: boolean, l?: { guests?: Guest[], gone?: Guest[], seen?: number }) { this.on = on; this.guests = [...l?.guests ?? []]; this.gone = [...l?.gone ?? []]; this.seen = Math.max(l?.seen ?? 0, ...this.guests.map(g => g.n)); this.asked = null; this.fresh = []; this.late = this.known = 0; this.ids.clear(); this.ends.clear(); this.rifts.clear(); }
  save() { return { guests: this.guests, gone: this.gone, seen: this.seen }; }

  /** начало тика сущности: вошла тиком раньше — уходит. true — её здесь больше нет */
  before(e: Traveller) { if (!this.on) return false; if (e.warpWait) e.warpWait--; if (!e.warpIn) return false; const at = e.warpIn; e.warpIn = undefined; return this.leave(e, at); }
  /** конец тика: задела портал по пути из from */
  after(e: Traveller, from: number[]) {
    if (!this.on) return; const pal = this.env.pal(); for (; this.known < pal.length; this.known++) { if (pal[this.known]?.startsWith('minecraft:nether_portal')) this.ids.add(this.known); if (pal[this.known] === 'minecraft:end_portal') this.ends.add(this.known); if (pal[this.known] === 'minecraft:end_gateway') this.rifts.add(this.known); }
    if (!this.ids.size && !this.ends.size && !this.rifts.size || !may(e)) return; const at = this.touched(e, from); if (!at) return;
    if (e.warpWait) { e.warpWait = DELAY(e); return; } if (e.kind === 'falling' || e.kind === 'arrow' || e.kind === 'bottle' && e.what !== 'firework_rocket') this.leave(e, at); else e.warpIn = at; // эти зовут handlePortal после движения, остальные — в начале следующего тика
  }
  private touched(e: Traveller, from: number[]): Pos | null {
    const b = box(e), d = [from[0] - e.x, from[1] - e.y, from[2] - e.z]; if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) > 16) d.fill(0); // перенёсся, а не прошёл
    const lo = [0, 1, 2].map(i => Math.floor(b[i] + Math.min(0, d[i]))), hi = [3, 4, 5].map((i, j) => Math.floor(b[i] + Math.max(0, d[j])));
    for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) for (let z = lo[2]; z <= hi[2]; z++) { const n = this.env.id(x, y, z); const end = this.ends.has(n); if (!end && !this.ids.has(n) && !this.rifts.has(n)) continue;
      if (sweptHits(e, [e.x + d[0], e.y + d[1], e.z + d[2]], [e.x, e.y, e.z], [x, y + (end ? .375 : 0), z, x + 1, y + (end ? .75 : 1), z + 1])) return [x, y, z]; } // вся клетка, а не тонкое полотно: своей формы для вошедших у портала нет (сцена nether-go)
    return null;
  }
  private leave(e: Traveller, at: Pos) {
    if (!may(e)) return false; const here = this.env.dim(); if (this.env.get(...at) === 'minecraft:end_gateway') return here === 'the_end' && this.slip(e, at); if (this.env.get(...at) === 'minecraft:end_portal') return this.fall(e, here === 'the_end' ? 'overworld' : 'the_end'); if (here === 'the_end') return false; e.warpWait = DELAY(e); const to: Dim = this.env.dim() === 'the_nether' ? 'overworld' : 'the_nether'; if (!this.env.open(to)) return false;
    const g = gateAt(this.env.get, at), k = to === 'the_nether' ? 1 / 8 : 8, [h, tall] = dims(e);
    return this.send(e, { n: this.next(), to, at: [Math.floor(e.x * k), Math.floor(e.y), Math.floor(e.z * k)], axis: g?.axis ?? 'x', rel: g ? within(g, [e.x, e.y, e.z], h * 2, tall) : [.5, 0, 0], ents: [] });
  }
  /** в портал Края. С игроком верхом или по его жемчугу из Края не выпускает: сперва — титры (canTeleport, seenCredits). ponytail: титров у нас нет, поэтому не выпускает и потом */
  private fall(e: Traveller, to: Dim) {
    if (to === 'overworld' && (e.rider || e.what === 'ender_pearl')) return false; e.warpWait = DELAY(e);
    return this.send(e, { n: this.next(), to, at: to === 'the_end' ? [100, 50, 0] : this.env.home().map(Math.floor) as Pos, axis: 'x', rel: [.5, 0, 0], ents: [], end: true });
  }
  /** врата Края. ponytail: верхом не проходит; пока дорогу ищут в первый раз, моб ждёт у врат, а не исчезает */
  private slip(e: Traveller, at: Pos) {
    if (e.rider) return false; if (e.what === 'ender_pearl') { this.env.pearl(at); this.env.take(e); return true; } const w = this.env.rift(at); if (!w) return false; e.warpWait = DELAY(e);
    this.send(e, { n: this.next(), to: 'the_end', at: w.map(Math.floor) as Pos, axis: 'x', rel: [.5, 0, 0], ents: [], end: true, rift: true }); this.guests.push(this.gone.pop()!); return true;
  }
  private send(e: Traveller, guest: Guest) {
    const crew: Ent[] = [], add = (v: Traveller) => { for (const o of this.env.sim() as Traveller[]) if (!o.removed && o.aboard === v.id) { crew.push(o); add(o); } }; add(e); if (e.rider) guest.with = 'ride'; else if (e.what === 'ender_pearl') guest.with = 'pearl'; // ponytail: игрок ждёт жемчуг у выхода: мир открыт один. В игре — на прежнем месте, пока тот не упал
    guest.ents = [e, ...crew].map(o => { const s = this.env.take(o) as Traveller; s.leash = s.raid = undefined; return s; }); this.gone.push(guest); if (guest.with) this.env.carry(guest); return true;
  }
  /** попугаи с плеч — за игроком */
  birds(to: Dim, l: Ent[], at: Pos) { if (l.length) this.gone.push({ n: this.next(), to, ents: l, at, axis: 'x', rel: [.5, 0, 0], with: 'birds', end: to === 'the_end' || this.env.dim() === 'the_end' || undefined }); }
  /** растёт и после перезагрузки: по нему видно, кого уже приняли */ private next() { return Math.max(Date.now() * 1000, (this.gone.at(-1)?.n ?? 0) + 1); }

  /** раз в секунду: чей кусок проснулся — поставить. Спутники игрока ждут его самого, но не вечно: вкладку могли закрыть посреди перехода */
  greet() {
    if (this.asked || !this.guests.length) return; this.late++; const g = this.guests.find(g => (!g.with || this.late > 10) && this.env.awake(...this.spot(g))); if (!g) return;
    if (g.end) { if (this.env.dim() === 'the_end' && !g.rift) this.env.landing(); return void this.settle(g, null); } if (g.cell) return void this.land(g, g.cell); this.asked = g; this.env.ask(g.at, this.env.dim() === 'the_nether' ? 16 : 128);
  }
  private spot(g: Guest): [number, number] { const p = g.cell ?? g.at; return [p[0], p[2]]; }
  /** ответ на ask: ближайший портал из записей */
  answer(cell?: Pos) {
    const g = this.asked; this.asked = null; if (!g) return; const r = this.env.dim() === 'the_nether' ? 16 : 128, far = (p: Pos) => (p[0] - g.at[0]) ** 2 + (p[1] - g.at[1]) ** 2 + (p[2] - g.at[2]) ** 2;
    for (const p of this.fresh) if (Math.abs(p[0] - g.at[0]) <= r && Math.abs(p[2] - g.at[2]) <= r && (!cell || far(p) < far(cell)) && gateAt(this.env.get, p)) cell = p;
    for (const q of this.guests.filter(q => q === g || !q.with && q.at.join() === g.at.join())) { q.cell = cell; this.land(q, cell); cell ??= this.fresh.at(-1); } // толпа — в один портал
  }
  private land(g: Guest, cell?: Pos) {
    if (!this.env.awake(...this.spot(g))) return; if (cell && !gateAt(this.env.get, cell) && !this.env.awake(g.at[0], g.at[2])) { g.cell = undefined; return; } // портал погас, а на месте нового земли ещё нет
    const gate = this.env.forge(g.at, g.axis, cell); this.settle(g, gate);
  }
  /** только что встал новый портал */ made(g: Gate) { this.fresh.push(g.at); }
  /** поставить у выхода (createDimensionTransition): скорость и взгляд поворачиваются вместе с порталом */
  settle(g: Guest, /** нет — пришёл через портал Края */ gate: Gate | null): Ent[] {
    this.guests.splice(this.guests.indexOf(g), 1); const lead = g.ents[0], [h, tall] = dims(lead), { at, turn } = gate ? out(gate, g.axis, g.rel, h * 2, tall) : g.rift ? { at: this.env.spot(g.at), turn: 0 } : this.place(lead as Traveller);
    const p = !gate || h > 2 || tall > 4 ? null : freePosition(this.env.get, this.env.minY(), [at[0], at[1] + tall / 2 + .5, at[2]], [h * 2 + 2e-6, 1 + 2e-6], [h * 2, tall], [at[0], at[1] + tall / 2, at[2]]), to = p ? [p[0], p[1] - tall / 2, p[2]] : at, from = [lead.x, lead.y, lead.z];
    return this.env.put(g.ents.map(s => { const e = { ...s } as Traveller, v = [e.x, e.y, e.z].map((v, i) => v - from[i] + to[i]); e.x = e.xo = v[0]; e.y = e.yo = v[1]; e.z = e.zo = v[2]; e.path = []; e.warpIn = undefined;
      if (turn) { const a = turn * Math.PI / 180, s = turn === 90 ? 1 : Math.sin(a), c = turn === 90 ? 0 : Math.cos(a); [e.vx, e.vz] = [e.vx * c - e.vz * s, e.vx * s + e.vz * c]; if (e.kind === 'mob') for (const f of ['yaw', 'rot', 'head'] as const) e[f] = (e[f] ?? 0) + turn; } return e; }));
  }
  /** в Край — на площадку лицом на запад; из Края — на верх столбца у точки появления. ponytail: у предмета своего поворота нет, и летит он, как летел, — в игре его развернёт от случайного угла */
  private place(e: Traveller): { at: number[], turn: number } {
    if (this.env.dim() === 'the_end') { const yaw = e.rot ?? e.yaw; return { at: [100.5, 50, .5], turn: yaw === undefined ? 0 : 90 - yaw }; }
    const [x, , z] = this.env.home().map(Math.floor); return { at: [x + .5, this.env.top(x, z), z + .5], turn: 0 };
  }
  /** игрок вышел из портала: с ним — его спутники */
  follow(gate: Gate | null) { return this.guests.filter(g => g.with).map(g => ({ with: g.with!, ents: this.settle(g, gate) })); }
}

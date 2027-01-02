// Бой с драконом (EnderDragonFight, DragonRespawnStage): где центр, жив ли дракон, сколько кристаллов, портал, яйцо, врата, возрождение четырьмя кристаллами.
// Хранится в зоне острова (world.zones) — вместе с ней сохраняется и отменяется. Центр — из записи, а не 0, 0: в свой мир остров переедет с ним же
import { box, type Ent } from '../base.ts';
import type { Ways } from '../../../server/rifts.ts';
import type { Bout, Mob } from '../mob.ts';
import { gate, pillar, pillars, podium, type Pillar, type Put } from '../../structure/endIsland.ts';

export type Fight = {
  /** центр боя: у острова игры — 0, 0, 0 */ at: number[], seed: string, /** высота портала выхода от центра; −1 — ещё не искали */ portal: number,
  /** дракон убит; убивали хоть раз (яйцо и большой опыт — только первый) */ killed: boolean, before: boolean,
  /** возрождение: шаг (STAGE) и тик шага */ stage?: number, time?: number, /** какие врата ещё не открыты */ gates: number[], /** куда ведут открытые (server/rifts.ts) */ rifts?: Ways };
export const STAGE = { start: 0, prepare: 1, pillars: 2, dragon: 3 };
export type Arena = {
  get: (x: number, y: number, z: number) => string | null | undefined, /** как у игры: соседи узнают */ set: Put, /** сломать с добычей, потом поставить */ swap: Put,
  /** клетка над верхним блоком, который держит */ top: (x: number, z: number) => number,
  /** остров вокруг загружен */ ready: () => boolean, /** дракон остался там, где земли уже нет, — вернуть */ recall: () => void,
  mobs: () => Mob[], /** дракон кружит */ fly: (e: Mob) => void, spawn: (type: string, x: number, y: number, z: number, yaw?: number) => Mob, remove: (e: Mob) => void, changed: (e: Mob) => void,
  explode: (e: Mob | null, x: number, y: number, z: number, r: number, blocks: boolean) => void, roar: (x: number, y: number, z: number) => void, gateway: (x: number, y: number, z: number) => void,
  random: () => number, /** можно ломать чужое */ wreck: () => boolean, /** кристалл лечил дракона боя */ shattered: (d: Mob, gem: Mob, byPlayer: boolean) => void, save: () => void, /** дракона вернули кристаллами */ risen?: () => void };

export class DragonFight implements Bout {
  /** не сохраняется, как в игре: дракон пропал столько тиков назад, проверка кристаллов */
  private seen = 0; private scan = 0; private look = 21; private near = false; gems = 0; private list: Pillar[];
  private a: Arena; readonly st: Fight;
  constructor(st: Fight, a: Arena) { this.st = st; this.a = a; this.list = pillars(BigInt(st.seed)); }
  get at() { return this.st.at; } get fresh() { return !this.st.before; }
  private put = (f: Put): Put => { const [x, y, z] = this.st.at; return (a, b, c, s) => f(x + a, y + b, z + c, s); };
  /** своё ли это место боя */
  holds(e: Ent) { const [x, y, z] = this.st.at; return Math.abs(e.x - x) <= 192 && Math.abs(e.z - z) <= 192 && e.y >= y; }
  get dragon() { return this.a.mobs().find(e => e.type === 'ender_dragon' && !e.removed && !!e.mem?.boss && String(e.mem.den) === String(this.st.at)) ?? null; }
  private crystals() { return this.a.mobs().filter(e => e.type === 'end_crystal' && !e.removed && this.holds(e)); }
  /** кристаллы над столбом (по высоте — любые) */
  private onPillar({ x, z, r }: Pillar) { const [X, , Z] = this.st.at; return this.crystals().filter(e => { const b = box(e); return b[0] < X + x + r && b[3] > X + x - r && b[2] < Z + z + r && b[5] > Z + z - r; }); }
  private count() { this.scan = 0; this.gems = this.list.reduce((n, p) => n + this.onPillar(p).length, 0); }
  private aim(e: Mob, to: number[] | null) { const m = (e.mem ??= {}); if (to) m.beam = to; else delete m.beam; this.a.changed(e); }
  private sky() { const [x, y, z] = this.st.at; return [x, y + 128, z]; }
  /** портал заново: открытый или закрытый */
  exit(open: boolean) { podium(this.st.portal, open, this.put(this.a.set), this.put(this.a.swap)); }

  /** раз в тик, до сущностей. hero — игрок: без него рядом бой стоит */
  tick(hero: { x: number, y: number, z: number } | null, always = false) {
    const { st, a } = this, [x, y, z] = st.at;
    if (++this.look >= 20) { this.look = 0; this.near = always || !!hero && (hero.x - x) ** 2 + (hero.y - y - 128) ** 2 + (hero.z - z) ** 2 < 192 ** 2; }
    if (!this.near || !a.ready()) return;
    if (st.portal < 0) { let p = a.top(x, z) - 1; while (p > 63 && a.get(x, p, z)?.startsWith('minecraft:bedrock')) p--; st.portal = Math.max(1, p - y); this.exit(false); } // первый вход: закрытый портал — на верху острова (spawnExitPortal)
    if (st.stage !== undefined) { const calls = this.crystals().filter(e => e.mem?.call); if (!calls.length) return this.abort(); const t = st.time ?? 0; st.time = t + 1; this.stage(st.stage, t, calls); if (st.time % 20 === 0) a.save(); }
    if (st.killed) return;
    if (this.dragon) { this.seen = 0; this.born = true; } else if (!this.born || ++this.seen >= 1200) { this.create(); this.seen = 0; }
    if (++this.scan >= 100) this.count();
  }
  /** дракон боя уже был в этом заходе; из сохранения — он среди мобов */
  private born = false;
  private create() {
    this.born = true; this.a.recall(); const [x, y, z] = this.st.at, other = this.a.mobs().find(e => e.type === 'ender_dragon' && !e.removed && String(e.mem?.den) === String(this.st.at)); if (other) { other.mem!.boss = true; return; }
    const e = this.a.spawn('ender_dragon', x, y + 128, z, Math.fround(Math.fround(this.a.random()) * 360)); e.mem = { ...e.mem, den: [...this.st.at], boss: true }; this.a.fly(e);
  }
  private to(stage: number) { this.st.stage = stage; this.st.time = 0; this.a.save(); }
  private stage(stage: number, t: number, calls: Mob[]) {
    const { a } = this, [X, Y, Z] = this.st.at, roar = () => a.roar(...this.sky() as [number, number, number]);
    if (stage === STAGE.start) { for (const e of calls) this.aim(e, this.sky()); return this.to(STAGE.prepare); }
    if (stage === STAGE.prepare) { if (t >= 100) return this.to(STAGE.pillars); if (t === 0 || t >= 50 && t <= 52 || t >= 95) roar(); return; }
    if (stage === STAGE.pillars) {
      const p = this.list[Math.floor(t / 40)], k = t % 40; if (k && k !== 39) return; if (!p) { if (!k) this.to(STAGE.dragon); return; }
      if (!k) { for (const e of calls) this.aim(e, [X + p.x, Y + p.top + 1, Z + p.z]); return; }
      return this.raise(p);
    }
    if (t >= 100) {
      delete this.st.stage; delete this.st.time; this.st.killed = false; this.create(); a.risen?.(); a.save(); this.calm();
      for (const e of calls) { this.aim(e, null); a.explode(e, e.x, e.y, e.z, 6, false); a.remove(e); }
    } else if (t >= 80 || t > 0 && t < 5) roar(); else if (t === 0) for (const e of calls) this.aim(e, this.sky());
  }
  /** столб встаёт заново: место вокруг верха расчищается взрывом (чужое — только если дракону можно ломать) */
  private raise(p: Pillar) {
    const { a } = this, [X, Y, Z] = this.st.at, wreck = a.wreck(), set = this.put(a.set);
    if (wreck) for (let z = -10; z <= 10; z++) for (let y = -10; y <= 10; y++) for (let x = -10; x <= 10; x++) if (a.get(X + p.x + x, Y + p.top + y, Z + p.z + z)) a.set(X + p.x + x, Y + p.top + y, Z + p.z + z, '');
    a.explode(null, X + p.x + .5, Y + p.top, Z + p.z + .5, 5, wreck);
    pillar(p, (x, y, z, s) => { const was = a.get(X + x, Y + y, Z + z); if (wreck || !was || OWN.test(was)) set(x, y, z, s); });
    const e = a.spawn('end_crystal', X + p.x + .5, Y + p.top + 1, Z + p.z + .5); e.mem = { safe: true, beam: this.sky() }; a.changed(e);
  }
  /** кристаллы столбов снова обычные */
  private calm() { for (const p of this.list) for (const e of this.onPillar(p)) { delete e.mem?.safe; this.aim(e, null); } }
  private abort() { delete this.st.stage; delete this.st.time; this.calm(); this.exit(true); this.a.save(); }

  /** игрок поставил кристалл: по одному с четырёх сторон портала — возрождение */
  call() {
    const { st } = this, [x, y, z] = st.at; if (!st.killed || st.stage !== undefined) return; const all: Mob[] = [];
    for (const [a, c] of [[0, -3], [3, 0], [0, 3], [-3, 0]]) { const X = x + a, Y = y + st.portal + 1, Z = z + c, l = this.crystals().filter(e => { const b = box(e); return b[0] < X + 1 && b[3] > X && b[1] < Y + 1 && b[4] > Y && b[2] < Z + 1 && b[5] > Z; }); if (!l.length) return; all.push(...l); }
    for (const e of all) (e.mem ??= {}).call = true; st.stage = STAGE.start; st.time = 0; this.exit(false); this.a.save();
  }
  killed(e: Mob) {
    if (!e.mem?.boss) return; const { st, a } = this, [x, y, z] = st.at; this.exit(true);
    const n = st.gates.pop(); if (n !== undefined) gate(n, (p, q, r, s) => { a.set(x + p, y + q, z + r, s); if (s === 'minecraft:end_gateway') a.gateway(x + p, y + q, z + r); });
    if (!st.before) a.set(x, a.top(x, z), z, 'minecraft:dragon_egg'); st.before = st.killed = true; a.save();
  }
  broke(gem: Mob, byPlayer: boolean) {
    if (this.st.stage !== undefined && gem.mem?.call) return this.abort();
    this.count(); const d = this.dragon; if (d) this.a.shattered(d, gem, byPlayer);
  }
  /** остров отменяют: дракон, кристаллы и всё, что бой построил сам, — прочь */
  clear() {
    for (const e of this.a.mobs().filter(e => !e.removed && (e.type === 'ender_dragon' && String(e.mem?.den) === String(this.st.at) || e.type === 'end_crystal' && this.holds(e)))) this.a.remove(e);
    const wipe = this.put((x, y, z) => { const s = this.a.get(x, y, z); if (s && OWN.test(s)) this.a.set(x, y, z, ''); }); podium(this.st.portal, true, wipe); wipe(0, this.st.portal + 4, 0, '');
    for (let n = 0; n < 20; n++) if (!this.st.gates.includes(n)) gate(n, wipe);
  }
}
/** из чего строит сам бой: при запрете ломать чужое меняется только это */
const OWN = /^minecraft:(obsidian|bedrock|iron_bars|fire|end_stone|end_portal|end_gateway|wall_torch|dragon_egg)\b/;

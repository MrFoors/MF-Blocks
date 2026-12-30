// Сон игрока (ServerPlayer.startSleepInBed, Player.tick, ServerLevel.tick) и точка возрождения (findRespawnAndUseSpawnBlock, RespawnAnchorBlock.useWithoutItem). Где встать — ../world/bed.ts.
// Точку возрождения помнит клиент (у каждого мира своя): ядро говорит, когда она сменилась, и ищет место, когда пора возродиться
import type { Get } from '../entity/base.ts';
import { FLAG, info } from '../world/game.ts';
import { END, NETHER, beside, charges, facing, headAt, headed, isAnchor, isBed, isStraw, lieAt, mateOf, sideOf, standUp } from '../world/bed.ts';

export type Tell = { /** строка игры */ what: 'say', key: string } | { what: 'lie', pos: number[], side: string } | { /** встал; ночь прошла — skip */ what: 'up', pos: number[] | null, yaw: number, skip?: boolean }
  | { /** новая точка возрождения */ what: 'home', k: string, yaw: number } | { /** возродился здесь; null — блока больше нет */ what: 'born', pos: number[] | null, yaw: number };
export type SleepEnv = {
  get: Get, min: () => number, set: (x: number, y: number, z: number, s: string | null) => void, biome: (x: number, y: number, z: number) => string, dark: () => boolean,
  hero: () => { x: number, y: number, z: number } | null, creative: () => boolean, /** монстр в коробке, при котором не уснуть */ foe: (b: number[]) => boolean, /** согнать жителя */ kick: (c: number[]) => boolean,
  boom: (c: number[], soft: boolean) => void, sound: (c: number[], ev: string) => void, tell: (e: Tell) => void, /** ночь пропущена: часы — на рассвет, дождь кончился */ skip: () => void, /** проспать ночь можно (players_sleeping_percentage не больше 100) */ able?: () => boolean };
const SIZE = { wide: Math.fround(.6) / 2, tall: Math.fround(1.8) }, B = 'block.minecraft.bed.';

export class Sleep {
  /** где лежит и сколько тиков (sleepCounter) */ bed: number[] | null = null; n = 0; private env: SleepEnv;
  constructor(env: SleepEnv) { this.env = env; }
  private hell([x, y, z]: number[]) { return NETHER.test(this.env.biome(x, y, z)); }
  private odd(c: number[]) { return this.hell(c) || END.test(this.env.biome(c[0], c[1], c[2])); }
  private both(c: number[], f: (s: string) => string | null) { const { get, set } = this.env, s = get(c[0], c[1], c[2]); if (!isBed(s)) return; const m = mateOf(s, c); set(c[0], c[1], c[2], f(s)); const o = get(m[0], m[1], m[2]); if (isBed(o)) set(m[0], m[1], m[2], f(o)); }
  private crush(c: number[]) { this.env.sound(c, 'block.straw_bed.break_leave'); this.both(c, () => null); }

  /** нажал на кровать (AbstractBedBlock.useWithoutItem); home — нынешняя точка возрождения, yaw — куда смотрит */
  use(at: number[], yaw: number, home?: string) {
    const env = this.env, c = headAt(env.get, at), p = env.hero(); if (!c || !p) return; const s = env.get(c[0], c[1], c[2])!, straw = isStraw(s);
    if (this.odd(c)) { if (straw) return this.crush(c); this.both(c, () => null); return env.boom(c, false); }
    if (this.bed || /occupied=true/.test(s) && env.kick(c)) return; // житель встаёт, ложиться — вторым нажатием. ponytail: игрок один — «занята» без жителя бывает, только если вкладку закрыли во сне: ложимся
    const near = (q: number[]) => Math.abs(p.x - q[0] - .5) <= 3 && Math.abs(p.y - q[1]) <= 2 && Math.abs(p.z - q[2] - .5) <= 3, foot = mateOf(s, c), no = (key: string) => env.tell({ what: 'say', key: B + key });
    if (!near(c) && !near(foot)) return no('too_far_away'); const free = (q: number[]) => { const t = env.get(q[0], q[1] + 1, q[2]); const f = info(t ?? '')?.flags ?? 0; return !(f & FLAG.conductor && f & FLAG.collisionFull); }; if (!free(c) || !free(foot)) return no('obstructed');
    if (!straw && home !== c.join()) env.tell({ what: 'home', k: c.join(), yaw }); if (!env.dark()) return no('no_sleep');
    if (!env.creative() && env.foe([c[0] - 7.5, c[1] - 5, c[2] - 7.5, c[0] + 8.5, c[1] + 5, c[2] + 8.5])) return no('not_safe');
    const lie = lieAt(env.get, c); if (!lie) return; this.bed = c; this.n = 0; this.both(c, q => q.replace('occupied=false', 'occupied=true')); env.tell({ what: 'lie', pos: lie, side: sideOf(s) }); if (env.able?.() === false) env.tell({ what: 'say', key: 'sleep.not_possible' });
  }
  /** LivingEntity.stopSleeping */
  wake(yaw = 0, skip = false) {
    const c = this.bed, env = this.env; if (!c) return; this.bed = null; this.n = 0; const s = env.get(c[0], c[1], c[2]); if (!isBed(s)) return env.tell({ what: 'up', pos: null, yaw: 0 });
    this.both(c, q => q.replace('occupied=true', 'occupied=false')); const straw = isStraw(s); if (straw) this.crush(c); const p = (straw ? null : standUp(env.get, env.min(), c, sideOf(s), yaw, SIZE)) ?? /* с соломенной — где лежал (в записи игры всегда так) */ [c[0] + .5, c[1] + 1.1, c[2] + .5]; env.tell({ what: 'up', pos: p, yaw: facing(p, c), ...(skip ? { skip } : {}) });
  }
  /** начало тика мира: все спят достаточно — ночь прошла */
  dawn(yaw: number) { if (this.bed && this.n >= 100 && this.env.able?.() !== false) { this.env.skip(); this.wake(yaw, true); } }
  /** тик игрока */
  tick(yaw: number) { const c = this.bed; if (!c) return; if (!lieAt(this.env.get, c)) return this.wake(); this.n = Math.min(100, this.n + 1); if (!this.env.dark()) this.wake(yaw); }

  /** нажал на якорь; item — что в руке. false — нажатие не для него */
  anchor([x, y, z]: number[], item: string, home?: string) {
    const env = this.env, c = [x, y, z], s = env.get(x, y, z); if (!isAnchor(s)) return; const n = charges(s); if (item === 'glowstone' && n < 4) return env.set(x, y, z, s.replace(/charges=\d/, 'charges=' + (n + 1))); if (!n || !env.hero()) return;
    if (this.hell(c)) { if (home !== c.join()) { env.tell({ what: 'home', k: c.join(), yaw: 0 }); env.sound(c, 'block.respawn_anchor.set_spawn'); } return; }
    env.set(x, y, z, null); const wet = (q: number[]) => /^minecraft:(water\b|kelp|seagrass|tall_seagrass|bubble_column)|waterlogged=true/.test(env.get(q[0], q[1], q[2]) ?? ''), flows = (q: number[]) => { const t = env.get(q[0], q[1], q[2]), l = +(/^minecraft:water\[.*level=(\d+)/.exec(t ?? '')?.[1] ?? 0); return wet(q) && (l === 0 || l !== 7 && !wet([q[0], q[1] - 1, q[2]])); }; // isWaterThatWouldFlow
    env.boom(c, wet([x, y + 1, z]) || [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([a, b]) => flows([x + a, y, z + b]))); // вода рядом гасит: блоки целы, огня нет
  }
  /** findRespawnAndUseSpawnBlock */
  respawn(k: string, yaw: number) {
    const env = this.env, c = k.split(',').map(Number), s = env.get(c[0], c[1], c[2]); let p: number[] | null = null;
    if (isAnchor(s) && charges(s) > 0 && this.hell(c)) { p = beside(env.get, env.min(), c, SIZE); if (p) { env.set(c[0], c[1], c[2], s.replace(/charges=\d/, 'charges=' + (charges(s) - 1))); env.sound(c, 'block.respawn_anchor.deplete'); } }
    else if (isBed(s) && !isStraw(s) && !this.odd(c)) p = standUp(env.get, env.min(), c, sideOf(s), yaw, SIZE);
    env.tell({ what: 'born', pos: p, yaw: p ? facing(p, c) : 0 });
  }
}

// Колокол (BellBlockEntity): зазвонил — жители в 32 блоках слышат и прячутся; рядом разбойники — гудит, и через две секунды они светятся сквозь стены
import type { Ent } from '../../../entity/base.ts';
import type { Mob } from '../../../entity/mob.ts';
import { RAIDER } from '../../../entity/raid.ts';

export type BellEnv = { time: () => number, /** это ещё колокол */ here: (c: number[]) => boolean, /** живые в коробке */ near: (box: number[]) => Ent[], /** услышал */ heard: (e: Mob) => void, glow: (e: Mob) => void, sound: (c: number[], ev: string, vol: number) => void };
type Bell = { c: number[], /** качается: сколько тиков; −1 — нет */ ticks: number, hum: number, humming: boolean, last: number, folk: Ent[] };
export class Bells {
  private all = new Map<string, Bell>(); private rung: number[][] = []; private env: BellEnv;
  constructor(env: BellEnv) { this.env = env; }
  get busy() { return this.rung.length > 0 || this.all.size > 0; }
  clear() { this.all.clear(); this.rung = []; }
  /** attemptToRing: звук сразу (тихо — если его уже сыграл клиент), остальное — событием блока */
  ring(c: number[], quiet = false) { if (!this.env.here(c)) return; if (!quiet) this.env.sound(c, 'block.bell.use', 2); this.rung.push(c); }
  /** события блоков (triggerEvent) */
  hear() {
    const { env } = this, t = env.time(); for (const c of this.rung.splice(0)) {
      if (!env.here(c)) continue; const k = c.join(); let b = this.all.get(k); if (!b) this.all.set(k, b = { c, ticks: 0, hum: 0, humming: false, last: -1e9, folk: [] });
      if (t > b.last + 60) { b.last = t; b.folk = env.near([c[0] - 48, c[1] - 48, c[2] - 48, c[0] + 49, c[1] + 49, c[2] + 49]); } for (const e of b.folk) if (this.close(b, e, 32)) env.heard(e as Mob); b.hum = 0; b.ticks = 0;
    }
  }
  private close(b: Bell, e: Ent, d: number) { return !e.removed && (e as Mob).hp > 0 && (b.c[0] + .5 - e.x) ** 2 + (b.c[1] + .5 - e.y) ** 2 + (b.c[2] + .5 - e.z) ** 2 < d * d; }
  private foes(b: Bell, d: number) { return b.folk.filter(e => RAIDER.test((e as Mob).type) && this.close(b, e, d)) as Mob[]; }
  /** serverTick */
  tick() {
    for (const [k, b] of this.all) {
      if (!this.env.here(b.c)) { this.all.delete(k); continue; } if (b.ticks >= 0 && ++b.ticks >= 50) b.ticks = -1;
      if (b.ticks >= 5 && !b.hum && this.foes(b, 32).length) { b.humming = true; this.env.sound(b.c, 'block.bell.resonate', 1); }
      if (b.humming) { if (b.hum < 40) b.hum++; else { for (const e of this.foes(b, 48)) this.env.glow(e); b.humming = false; } }
      if (b.ticks < 0 && !b.humming && this.env.time() > b.last + 60) this.all.delete(k);
    }
  }
}

// Главный остров Края в ядре: постановка (миллион с лишним блоков — слоями, понемногу, одной отменой) и бои с драконом (зоны с fight)
import { ck, type World, type Zone } from '../core/world/world.ts';
import type { Mob } from '../core/entity/mob.ts';
import { DragonFight, type Arena, type Fight } from '../core/entity/monster/dragonFight.ts';
import { gateOrder, gems, island, REACH } from '../core/structure/endIsland.ts';
import type { Cell, Change } from './protocol.ts';

/** ключ слоя в шаге истории: «l:cx,cz,y» — [сколько клеток, номер, …] и имена; номер 0 — клетку не трогать */
export const isL = (k: string) => k.startsWith('l:');
export function patch(w: World, k: string, v: string) { const [x, z, y] = k.slice(2).split(',').map(Number), [runs, pal] = JSON.parse(v); w.patch(x, z, y, runs, pal); }

/** бой настоящего Края: сам остров — земля, а ход боя лежит в записи мира (Live.dragon), а не в зоне */ export const HOME = 'end';

export class Ends {
  readonly fights = new Map<string, DragonFight>(); private job: Generator<number> | null = null; private writing = false; private timer: any = 0;
  private w: World; private arena: Omit<Arena, 'save'>; private out: { cells: (c: Cell[]) => void, zone: (k: string, v: string) => void, step: (ch: Change[]) => void, told: (p: number, done?: number[]) => void };
  constructor(w: World, arena: Omit<Arena, 'save'>, out: Ends['out']) { this.w = w; this.arena = arena; this.out = out; }

  // ─── бой ───
  /** зона появилась, пропала (отмена) */
  zone(n: string, z: Zone | undefined) { const f = this.fights.get(n); if (f) { this.fights.delete(n); if (!z) f.clear(); } if (z?.fight) this.start(n, z.fight as Fight, z); }
  start(n: string, st: Fight, z?: Zone) { const f = new DragonFight(structuredClone(st), { ...this.arena, save: () => { if (z) this.out.zone('v:s:' + n, JSON.stringify({ ...z, fight: f.st })); } }); this.fights.set(n, f); return f; }
  ready() { return this.arena.ready(); } top(x: number, z: number) { return this.arena.top(x, z); }
  /** другой мир: остановить постановку, бои — из его зон */
  load() { this.drop(); this.fights.clear(); for (const [n, z] of this.w.zones) if (z.fight) this.start(n, z.fight as Fight, z); }
  of(e: Mob) { for (const f of this.fights.values()) if (f.holds(e)) return f; return null; }

  // ─── постановка ───
  get busy() { return !!this.job; }
  put(x: number, z: number, seed: bigint) { if (this.job) return; this.job = this.build(x, z, seed); this.work(); }
  /** понемногу: между порциями ядро отвечает на правки и тикает */
  private work() { this.timer = setTimeout(() => { const t = performance.now(); while (this.job && performance.now() - t < 12) if (!this.next()) return; this.work(); }, 0); }
  private next() { const r = this.job!.next(); if (!r.done) { this.out.told(r.value); return true; } this.job = null; this.writing = false; return false; }
  /** досчитать сейчас (тесты; правка истории во время записи) */
  finish() { clearTimeout(this.timer); while (this.job && this.next()); }
  private drop() { clearTimeout(this.timer); if (this.job) this.out.told(1, []); this.job = null; this.writing = false; }
  /** передумали: пока остров считается, мир не тронут; уже встаёт — дождаться */
  cancel() { if (this.writing) this.finish(); else this.drop(); }

  /** над самым высоким, что есть под островом: чужие постройки он не задевает */
  private base(x: number, z: number) { let top = -1; for (const c of this.w.chunks.values()) if (Math.abs(c.x * 64 + 32 - x) < REACH + 32 && Math.abs(c.z * 64 + 32 - z) < REACH + 32) for (const y of c.layers.keys()) if (y > top) top = y; return top + 1; }
  private *build(X: number, Z: number, seed: bigint): Generator<number, void> {
    const pal: string[] = [], ids = new Map<string, number>(), sheets = new Map<number, { x: number, z: number, ys: Map<number, Uint8Array> }>();
    let last: { x: number, z: number, ys: Map<number, Uint8Array> } | null = null, name = '', id = 0;
    const g = island(seed, (a, y, c, s) => {
      const x = a + X, z = c + Z, cx = x >> 6, cz = z >> 6; if (s !== name || !id) { name = s; id = ids.get(s) ?? 0; if (!id) { pal.push(s); ids.set(s, id = pal.length); } }
      if (!last || last.x !== cx || last.z !== cz) { const k = ck(cx, cz); last = sheets.get(k) ?? null; if (!last) sheets.set(k, last = { x: cx, z: cz, ys: new Map() }); }
      let l = last.ys.get(y); if (!l) last.ys.set(y, l = new Uint8Array(4096)); l[(z & 63) << 6 | (x & 63)] = id;
    });
    let r = g.next(); while (!r.done) { yield r.value * .85; r = g.next(); }
    // встаёт на место: высота — по миру, каким он стал к этому времени
    this.writing = true; const Y = this.base(X, Z), at = [X, Y, Z], ch: Change[] = [], order = [...sheets.values()].sort((a, b) => Math.hypot(a.x * 64 + 32 - X, a.z * 64 + 32 - Z) - Math.hypot(b.x * 64 + 32 - X, b.z * 64 + 32 - Z)); let n = 0;
    for (const s of order) {
      const cells: Cell[] = [], c = this.w.chunks.get(ck(s.x, s.z));
      for (const [y, l] of [...s.ys].sort((a, b) => a[0] - b[0])) {
        const was = c?.layers.get(y + Y), names = [''], num = new Map<string, number>([['', 1]]), before: number[] = [], after: number[] = []; const code = (v: string) => { let q = num.get(v); if (!q) { names.push(v); num.set(v, q = names.length); } return q; };
        const add = (r: number[], v: number) => { if (r[r.length - 1] === v && r.length) r[r.length - 2]++; else r.push(1, v); }; let any = false;
        for (let i = 0; i < 4096; i++) { const old = was ? this.w.pal[was[i]] : '', now = l[i] ? pal[l[i] - 1] : old, same = now === old; if (!same) any = true; add(before, same ? 0 : code(old)); add(after, same ? 0 : code(now)); }
        if (any) { const k = `l:${s.x},${s.z},${y + Y}`, v = JSON.stringify([after, names]); ch.push([k, JSON.stringify([before, names]), v]); cells.push([k, v]); }
      }
      for (const [k, v] of cells) patch(this.w, k, v!); this.out.cells(cells); yield .85 + .15 * ++n / order.length;
    }
    let q = 1; while (this.w.zones.has(String(q))) q++;
    const fight: Fight = { at, seed: String(seed), portal: r.value, killed: false, before: false, gates: gateOrder(seed) }, mobs = gems(seed).map(([x, y, z]) => ({ type: 'end_crystal', x: x + X, y: y + Y, z: z + Z, yaw: 0 }));
    this.out.step([...ch, ['v:s:' + q, null, JSON.stringify({ id: 'end_island', seed: String(seed), boxes: [box(at)], fight, mobs })]]); this.out.told(1, at);
  }
}
/** коробка острова: земля и столбы */
export const box = ([x, y, z]: number[]) => [x - 150, y, z - 150, x + 150, y + 114, z + 150];

// Толща чанков — в нескольких одинаковых потоках: чанк соседей не требует, один чанк — один поток. Украшает по-прежнему один поток (Endless).
// Что такое поток, здесь не важно: браузер даёт Worker, сервер — worker_threads. Результат от числа потоков не зависит: номера палитры у каждого свои, пул переводит их в общие
import { Chunk, Palette } from './chunk.ts';
import type { Beard } from './beard.ts';
import type { Files } from './density.ts';
import type { LandSource } from './endless.ts';
import { landFor } from './flat.ts';
import type { WorldOpts } from '../world/opts.ts';
import { DIMS, type Dim } from './dims.ts';
import { Zoom } from './zoom.ts';
import { DECOR, drain, spend } from '../tally.ts';

export type Ask = { id: number, x?: number, z?: number, beard?: Beard }; export type Reply = { id: number, ids?: Uint16Array, /** биомы чанка */ zones?: Uint8Array, names?: string[], marks?: Chunk['marks'], pal?: string[], spawn?: [number, number], error?: string, /** на что ушло время, мс */ cost?: Record<string, number> };
/** сколько потоков: половина ядер, от 1 до 4 — остальные нужны картинке, ядру игры и сборке */
export const threads = (cores = 2) => Math.max(1, Math.min(4, cores >> 1));

/** сторона потока: просьба → ответ и что передать без копии */
export function serve(seed: bigint, get: Files, gen: number, dim?: Dim, opts?: WorldOpts): (m: Ask) => Promise<[Reply, ArrayBuffer[]]> {
  const ready = landFor(seed, get, gen, dim, opts); ready.catch(() => { }); let sent = 0;
  return async m => { try { const l = await ready; if (m.x === undefined) return [{ id: m.id, spawn: l.spawn() }, []];
    const c = l.chunk(m.x, m.z!, m.beard), pal = l.pal.list.slice(sent); sent += pal.length; return [{ id: m.id, ids: c.ids, zones: c.zones?.ids, names: c.zones?.names, marks: c.marks, pal, cost: drain() }, [c.ids.buffer as ArrayBuffer]]; }
  catch (e) { return [{ id: m.id, error: String((e as Error)?.message ?? e) }, []]; } };
}

type Job = { m: Ask, ok: (r: any) => void, no: (e: Error) => void };
/** общая очередь: по две просьбы на поток, чтобы он не ждал следующую. Порядок — как просили: сначала ближние */
export class Pool implements LandSource {
  readonly pal = new Palette(); private lines: { send: (m: Ask) => void, map: number[], jobs: Map<number, Job>, dead?: boolean }[]; private queue: Job[] = []; private n = 0;
  private zoom: Zoom; private dim: Dim; constructor(seed: bigint, send: ((m: Ask) => void)[], dim: Dim = 'overworld') { this.dim = dim; this.zoom = new Zoom(seed); this.lines = send.map(send => ({ send, map: [], jobs: new Map() })); }
  private ask(m: Omit<Ask, 'id'>) { return new Promise<any>((ok, no) => { this.queue.push({ m: { id: this.n++, ...m }, ok, no }); this.pump(); }); }
  private pump() { if (this.lines.every(l => l.dead)) { for (const j of this.queue.splice(0)) j.no(Error(this.why)); return; }
    for (let full = 0; full < 2; full++) for (const l of this.lines) if (!l.dead && l.jobs.size <= full && this.queue.length) { const j = this.queue.shift()!; l.jobs.set(j.m.id, j); l.send(j.m); } }
  chunk = (x: number, z: number, beard?: Beard): Promise<Chunk> => this.ask({ x, z, beard }); spawn = (): Promise<[number, number]> => this.ask({});
  /** ответ потока i */
  got(i: number, r: Reply) {
    const l = this.lines[i], j = l.jobs.get(r.id); if (!j) return; l.jobs.delete(r.id); this.pump();
    for (const [k, v] of Object.entries(r.cost ?? {})) spend(k, v); if (r.error) return j.no(Error(r.error)); if (r.spawn) return j.ok(r.spawn);
    const t0 = performance.now(); for (const s of r.pal!) l.map.push(this.pal.id(s)); const ids = r.ids!, { map } = l; for (let q = 0; q < ids.length; q++) ids[q] = map[ids[q]];
    const { min, height, deep } = DIMS[this.dim], c = new Chunk(j.m.x!, j.m.z!, this.pal, min, height, ids as Uint16Array<ArrayBuffer>, deep); c.marks.push(...r.marks!); if (r.zones) c.zones = { ids: r.zones, names: r.names!, zoom: this.zoom }; c.freeze(); spend(DECOR + 'приём толщи', performance.now() - t0); j.ok(c);
  }
  /** поток упал: его просьбы — остальным; остальных нет — ошибка */
  lost(i: number, why: string) { const l = this.lines[i]; if (l.dead) return; l.dead = true; this.queue.unshift(...l.jobs.values()); l.jobs.clear(); this.why = why; this.pump(); }
  private why = '';
}

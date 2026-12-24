// Злость хранителя (AngerManagement, AngerLevel): у каждого подозреваемого своя, не больше 150, раз в секунду на 1 меньше. Первый в списке — на кого злится:
// сначала те, на кого зол (80), среди них — игроки, дальше — у кого больше
import type { Ent } from '../base.ts';

export const TENSE = 40, ANGRY = 80; const MOST = 150;
export class Suspects {
  private all = new Map<number, number>(); private list: number[] = []; private most = 0; private ok: (id: number) => boolean;
  /** ok — можно ли его трогать (номер моба, −1 — игрок); was — из сохранения */
  constructor(ok: (id: number) => boolean, was: [number, number][] = []) { this.ok = ok; for (const [id, n] of was) { this.all.set(id, n); this.list.push(id); } this.sort(); }
  private sort() {
    const n = (id: number) => this.all.get(id) ?? 0; this.list.sort((a, b) => Number(n(b) >= ANGRY) - Number(n(a) >= ANGRY) || Number(b < 0) - Number(a < 0) || n(b) - n(a)); this.most = Math.max(0, ...this.list.map(n));
  }
  /** раз в секунду: все немного остывают, пропавших забывает */
  cool() { for (const [id, n] of [...this.all]) if (n > 1 && this.ok(id)) this.all.set(id, n - 1); else this.drop(id); this.sort(); }
  private drop(id: number) { this.all.delete(id); this.list = this.list.filter(o => o !== id); }
  add(o: Ent, more: number) { const n = Math.min(MOST, (this.all.get(o.id) ?? 0) + more); if (!this.all.has(o.id)) this.list.push(o.id); this.all.set(o.id, n); this.sort(); return n; }
  forget(id: number) { this.drop(id); this.sort(); }
  /** насколько зол: на того, с кем дерётся; ни с кем — на кого больше всего */
  now(target?: number) { return target === undefined ? this.most : this.all.get(target) ?? 0; }
  first() { return this.list.find(this.ok) ?? null; }
  save(): [number, number][] { return this.list.map(id => [id, this.all.get(id)!]); }
}

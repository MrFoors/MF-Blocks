// Эффекты игрока (MobEffectInstance): сколько тиков осталось и какой уровень (0 — первый). Как в игре: сильнее — вытесняет, но более долгий слабый ждёт под ним
// и возвращается; такой же — только если дольше. Числа — MobEffects: атрибуты умножаются по очереди (ADD_MULTIPLIED_TOTAL). Без браузера; сверка — tests/effects.test.ts
const f = Math.fround;
export type Fx = { t: number, a: number, /** от маяка: светлая рамка, не мигает */ soft?: boolean, /** слабее, но дольше */ under?: Fx };
/** полезные (MobEffectCategory.BENEFICIAL) — верхний ряд значков */
export const GOOD = new Set(['speed', 'haste', 'strength', 'instant_health', 'jump_boost', 'regeneration', 'resistance', 'fire_resistance', 'water_breathing', 'invisibility', 'night_vision', 'health_boost', 'absorption', 'saturation', 'luck', 'slow_falling', 'conduit_power', 'dolphins_grace', 'hero_of_the_village', 'breath_of_the_nautilus']);

export class Effects {
  private on = new Map<string, Fx>();
  has(id: string) { return this.on.has(id); }
  /** сколько тиков осталось; 0 — нет */ left(id: string) { return this.on.get(id)?.t ?? 0; }
  /** уровень: 0 — нет, 1 — первый */ level(id: string) { const e = this.on.get(id); return e ? e.a + 1 : 0; }
  get list(): [string, Fx][] { return [...this.on]; }
  /** снять один или все */ clear(id?: string) { if (id) this.on.delete(id); else this.on.clear(); }
  /** addEffect; a — усилитель: 0 — первый уровень; true — что-то сменилось */
  add(id: string, t: number, a = 0, soft = false) {
    if (id === 'wither2') { id = 'wither'; a = 1; } // так иссушение II зовётся у мобов
    if (!(t > 0)) return false; const n: Fx = { t, a, soft }, e = this.on.get(id); if (e) return over(e, n); this.on.set(id, n); return true;
  }
  /** tickEffects: act — что делает эффект в этот тик; false — кончился раньше срока */
  tick(act?: (id: string, e: Fx) => boolean | void) {
    for (const [id, e] of this.on) {
      if (act?.(id, e) === false) { this.on.delete(id); continue; } for (let u: Fx | undefined = e; u; u = u.under) u.t--;
      if (e.t <= 0 && e.under) { const u = e.under; e.t = u.t; e.a = u.a; e.soft = u.soft; e.under = u.under; }
      if (e.t <= 0) this.on.delete(id);
    }
  }
  /** скорость шага: +20 % за уровень скорости, −15 % — замедления */
  get pace() { return Math.max(0, (1 + f(.2) * this.level('speed')) * (1 - f(.15) * this.level('slowness'))); }
  /** скорость удара: +10 % за уровень спешки, −10 % — усталости */
  get swift() { return Math.max(0, (1 + f(.1) * this.level('haste')) * (1 - f(.1) * this.level('mining_fatigue'))); }
  /** прибавка к урону: сила +3, слабость −4 за уровень */
  get might() { return 3 * this.level('strength') - 4 * this.level('weakness'); }
  /** прибавка к прыжку (getJumpBoostPower); на столько же блоков безопаснее падать — уровень */
  get spring() { return f(f(.1) * this.level('jump_boost')); }
  /** сколько урона пройдёт: сопротивление −20 % за уровень (getDamageAfterMagicAbsorb) */
  soak(dmg: number) { const n = this.level('resistance'); return n ? Math.max(0, f(f(f(dmg) * (25 - n * 5)) / 25)) : dmg; }
  /** ради памяти: [тики, уровень, …] — и спрятанные */
  save() { const o: Record<string, number[]> = {}; for (const [id, e] of this.on) { const l: number[] = []; for (let u: Fx | undefined = e; u; u = u.under) l.push(u.t, u.a); o[id] = l; } return o; }
  /** раньше было просто число тиков */
  load(o: Record<string, number | number[]> | undefined) {
    this.on.clear(); const n = (v: unknown, m: number) => typeof v === 'number' && v > 0 ? Math.min(m, Math.floor(v)) : 0;
    for (const [id, v] of Object.entries(o ?? {})) { const l = Array.isArray(v) ? v : [v]; if (/^[a-z_]+2?$/.test(id)) for (let i = l.length & ~1; i >= 0; i -= 2) this.add(id, n(l[i], 1e6), n(l[i + 1], 255)); }
  }
}
/** MobEffectInstance.update */
function over(e: Fx, n: Fx) {
  let changed = false;
  if (n.a > e.a) { if (n.t < e.t) e.under = { ...e }; e.a = n.a; e.t = n.t; changed = true; }
  else if (e.t < n.t) { if (n.a === e.a) { e.t = n.t; changed = true; } else if (e.under) over(e.under, n); else e.under = { ...n }; }
  if (!n.soft && e.soft || changed) e.soft = n.soft; return changed;
}
/** раз в сколько тиков действует: яд 25, иссушение 40, регенерация 50 — каждый уровень вдвое чаще */
export const beats = (e: Fx, every: number) => { const n = every >> e.a; return n <= 0 || e.t % n === 0; };

// Вибрации (GameEvent, VibrationSystem): что случилось в мире — слышно тем, кто слушает. Слушают хранитель (entity/monster/warden.ts), тихоня, датчики и крикуны скалка
// (block/entity/sculk.ts): у каждого свой Ear — радиус, какие события, что делать с услышанным. Порядок игры: событие → слышно ли (радиус, присед, шерсть) → ближайшее за тик →
// летит по тику на блок → услышал.
import type { Ent, Get } from '../entity/base.ts';

/** частота события (VIBRATION_FREQUENCY_FOR_EVENT): при равном расстоянии слышно то, у которого больше; скалковый датчик столько и покажет. Нет в списке — не вибрация */
export const FREQ = {
  step: 1, swim: 1, flap: 1, projectile_land: 2, hit_ground: 2, splash: 2, bounce: 2, item_interact_finish: 3, projectile_shoot: 3, instrument_play: 3, entity_action: 4, elytra_glide: 4, unequip: 4,
  entity_dismount: 5, equip: 5, entity_interact: 6, shear: 6, entity_mount: 6, entity_damage: 7, drink: 8, eat: 8, container_close: 9, block_close: 9, block_deactivate: 9, block_detach: 9,
  container_open: 10, block_open: 10, block_activate: 10, block_attach: 10, prime_fuse: 10, note_block_play: 10, block_change: 11, block_destroy: 12, fluid_pickup: 12, block_place: 13, fluid_place: 13,
  entity_place: 14, lightning_strike: 14, teleport: 14, entity_die: 15, explode: 15,
  // аметист повторил датчику вибрацию этой частоты; щёлкнул датчик, закричал крикун — это не вибрации (0): слышат только крикун и хранитель
  resonate_1: 1, resonate_2: 2, resonate_3: 3, resonate_4: 4, resonate_5: 5, resonate_6: 6, resonate_7: 7, resonate_8: 8, resonate_9: 9, resonate_10: 10, resonate_11: 11, resonate_12: 12, resonate_13: 13, resonate_14: 14, resonate_15: 15,
  sculk_sensor_tendrils_clicking: 0, shriek: 0,
} as const;
export type Noise = keyof typeof FREQ;
/** крадучись этого не слышно (IGNORE_VIBRATIONS_SNEAKING) */
const QUIET = /^(hit_ground|projectile_shoot|step|swim|item_interact_finish)$/;
/** шерсть (WOOL) загораживает; она же, ковры, плиты и ступени из неё не шумят (DAMPENS_VIBRATIONS) */
const WOOL = /^minecraft:\w+_wool\b(?!_)/, SOFT = /^(minecraft:)?(?!moss_|pale_moss_)\w+_(wool|carpet|wool_slab|wool_stairs)(?![a-z_])/;
export const muffles = (id: string | null | undefined) => !!id && SOFT.test(id);

/** вибрация в пути: что, где, сколько блоков лететь, кто шумел и чей это снаряд */
export type Wave = { ev: Noise, at: number[], far: number, who: Ent | null, owner: Ent | null };
/** кто слушает (VibrationSystem.User и Data) */
export type Ear = {
  /** где слушает; радиус в блоках; больше не слушает */ at: () => number[], range: number, gone: () => boolean,
  /** какие события слышит; сможет ли услышать сейчас (canReceiveVibration); услышал (onReceiveVibration): клетка шума */ hears?: (ev: Noise) => boolean, /** датчик или хранитель: прокрался мимо — достижение */ wary?: () => void, can: (ev: Noise, cell: number[], who: Ent | null) => boolean, got: (w: Wave, cell: number[]) => void,
  /** отправилась — показать, как летит: откуда и сколько тиков */ flies?: (from: number[], ticks: number) => void,
  // состояние: летящая, сколько тиков осталось; лучшая за тик, в который услышал
  wave?: Wave | null, left?: number, best?: { w: Wave, t: number } | null,
};
const cellOf = (p: number[]) => p.map(Math.floor);

export class Vibrations {
  private ears = new Set<Ear>(); private get: Get; private time: () => number;
  constructor(get: Get, time: () => number) { this.get = get; this.time = time; }
  listen(e: Ear) { this.ears.add(e); if (++this.news > 256) { this.news = 0; for (const q of this.ears) if (q !== e && q.gone()) this.ears.delete(q); } } private news = 0; // датчики ушедших кусков — забыть
  clear() { this.ears.clear(); }
  /** есть ли кому слушать — иначе и считать нечего */
  get any() { return this.ears.size > 0; }

  /** Level.gameEvent (true — кто-то услышал): who — кто шумел, owner — чей это снаряд, state — блок, которого касалось; sneaks — игрок крадётся */
  post(ev: Noise, at: number[], who: Ent | null = null, o: { state?: string | null, owner?: Ent | null, sneaks?: boolean, /** шумел мягкий: сам хранитель, предмет из шерсти */ soft?: boolean } = {}) {
    let heard = false; if (!this.ears.size || !(ev in FREQ)) return heard; const c = cellOf(at);
    for (const e of this.ears) {
      const to = e.at(), d0 = to[0] - at[0], d1 = to[1] - at[1], d2 = to[2] - at[2], far = e.range + 2; if (d0 * d0 + d1 * d1 + d2 * d2 > far * far) continue; // заведомо далеко — сотни датчиков в глубокой тьме
      if (e.gone()) { this.ears.delete(e); continue; } if (o.sneaks && e.wary && !e.wave && (e.hears?.(ev) ?? true) && QUIET.test(ev) && cellOf(to).reduce((n, v, i) => n + (v - c[i]) ** 2, 0) <= e.range ** 2) e.wary(); if (e.wave || !(e.hears?.(ev) ?? true) || o.sneaks && QUIET.test(ev) || o.soft || muffles(o.state)) continue;
      const d = cellOf(to); if ((c[0] - d[0]) ** 2 + (c[1] - d[1]) ** 2 + (c[2] - d[2]) ** 2 > e.range ** 2 || !e.can(ev, c, who) || this.blocked(at, to)) continue;
      this.keep(e, ev, at, to, who, o.owner ?? null); heard = true;
    }
    return heard;
  }
  /** наступили прямо на датчик (forceScheduleVibration): слышно без проверок */
  force(e: Ear, ev: Noise, at: number[], who: Ent | null) { this.keep(e, ev, at, e.at(), who, null); }
  /** VibrationSelector: за тик остаётся ближайшая, при равном расстоянии — с большей частотой */
  private keep(e: Ear, ev: Noise, at: number[], to: number[], who: Ent | null, owner: Ent | null) {
    const far = Math.fround(Math.sqrt((at[0] - to[0]) ** 2 + (at[1] - to[1]) ** 2 + (at[2] - to[2]) ** 2)), t = this.time(), b = e.best;
      if (!b || b.t === t && (far < b.w.far || far === b.w.far && FREQ[ev] > FREQ[b.w.ev])) e.best = { w: { ev, at: [...at], far, who, owner }, t };
  }
  /** VibrationSystem.Ticker: раз в тик у каждого, кто слушает */
  tick(e: Ear) {
    if (!e.wave && e.best && e.best.t < this.time()) { e.wave = e.best.w; e.best = null; e.left = Math.floor(e.wave.far); e.flies?.(e.wave.at, e.left); }
    if (!e.wave) return; e.left = Math.max(0, e.left! - 1); if (e.left > 0) return; const w = e.wave; e.got(w, cellOf(w.at)); e.wave = null;
  }
  /** isOccluded: шерсть на всех шести лучах от середины клетки шума к середине клетки слушающего */
  private blocked(a: number[], b: number[]) {
    const from = cellOf(a).map(v => v + .5), to = cellOf(b).map(v => v + .5), n = Math.fround(1e-5);
    for (const [i, s] of [[1, -1], [1, 1], [2, -1], [2, 1], [0, -1], [0, 1]]) { const p = [...from]; p[i] += s * n; if (!this.wool(p, to)) return false; } return true;
  }
  /** isBlockInLine: есть ли шерсть в клетках по отрезку (BlockGetter.traverseBlocks) */
  private wool(f: number[], t: number[]) {
    const lerp = (k: number, a: number, b: number) => a + k * (b - a), T = f.map((v, i) => lerp(-1e-7, t[i], v)), F = f.map((v, i) => lerp(-1e-7, v, t[i])), c = cellOf(F), hit = () => WOOL.test(this.get(c[0], c[1], c[2]) ?? '');
    if (hit()) return true; const d = T.map((v, i) => v - F[i]), s = d.map(Math.sign), step = d.map((v, i) => s[i] ? s[i] / v : Number.MAX_VALUE), at = F.map((v, i) => step[i] * (s[i] > 0 ? 1 - (v - Math.floor(v)) : v - Math.floor(v)));
    while (at[0] <= 1 || at[1] <= 1 || at[2] <= 1) { const i = at[0] < at[1] ? at[0] < at[2] ? 0 : 2 : at[1] < at[2] ? 1 : 2; c[i] += s[i]; at[i] += step[i]; if (hit()) return true; }
    return false;
  }
}

const prop = (s: string, k: string) => RegExp(`[\\[,]${k}=(\\w+)`).exec(s)?.[1];
/** блок сменил состояние — что при этом слышно: дверь открылась, рычаг нажат, поршень выдвинулся… ponytail: по было → стало, а не из каждого блока, как в игре */
export function blockNoise(was: string, s: string): Noise | null {
  const name = (q: string) => q.replace(/^minecraft:|\[.*$/g, ''), n = name(s); if (name(was) !== n) return /^(water_|lava_|powder_snow_)?cauldron$/.test(n) && /cauldron$/.test(name(was)) ? 'block_change' : null;
  const turned = (k: string) => { const v = prop(s, k); return v !== prop(was, k) ? v : undefined; };
  if (/_(door|trapdoor|fence_gate)$/.test(n)) { const v = turned('open'); return v && prop(s, 'half') !== 'upper' ? v === 'true' ? 'block_open' : 'block_close' : null; }
  if (n === 'lever' || /_(button|pressure_plate)$/.test(n)) { const v = turned('powered') ?? turned('power'); return v === undefined ? null : v === 'false' || v === '0' ? 'block_deactivate' : prop(was, 'power') === undefined || prop(was, 'power') === '0' ? 'block_activate' : null; }
  if (n === 'tripwire_hook') { const p = turned('powered'), a = turned('attached'); return p ? p === 'true' ? 'block_activate' : 'block_deactivate' : a ? a === 'true' ? 'block_attach' : 'block_detach' : null; }
  if (n === 'potent_sulfur') { const v = turned('potent_sulfur_state'); return v === 'erupting' || v === 'continuous' ? 'block_activate' : v === 'dormant' && prop(was, 'potent_sulfur_state') === 'erupting' ? 'block_deactivate' : null; }
  if (/^(sticky_)?piston$/.test(n)) { const v = turned('extended'); return v ? v === 'true' ? 'block_activate' : 'block_deactivate' : null; }
  if (/candle(_cake)?$|campfire$/.test(n)) return turned('lit') ? 'block_change' : null;
  if (/^(composter|\w*cauldron|cake|sweet_berry_bush|respawn_anchor)$/.test(n)) return turned('level') || turned('bites') || turned('charges') || n === 'sweet_berry_bush' && turned('age') === '1' ? 'block_change' : null;
  return null;
}

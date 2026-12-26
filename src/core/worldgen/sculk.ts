// Скалк (SculkSpreader): заряды ползут от точки, превращают камень в скалк, растят прожилки, датчики и крикунов. Ход заряда один и тот же, числа разные:
// глубокая тьма при создании мира (Sculk, SculkPatchFeature) и рост от катализатора в живом мире (world/block/entity/sculkCatalyst.ts)
import type { GameRandom } from '../random.ts';
import { attaches } from '../world/support.ts';
import { faceFull } from '../world/shapes.ts';
import { fluidOf } from '../world/fluid.ts';
import { FLAG, info } from '../world/game.ts';
import { state } from '../structure/site.ts';
import type { Region } from './chunk.ts';
import type { Feature } from './features.ts';
import { name, oneOf, type Spot, type Tags } from './blocks.ts';
import { ON, creep, spring } from './caves.ts';
import { ALL, OPP, go, shuffled, up, type Dir, type V } from './trees.ts';

const VEIN = 'sculk_vein', SCULK = 'minecraft:sculk', WATER = 'minecraft:water[level=0]', f = Math.fround, IDS = new Map<string, string>(), id = (s: string | undefined) => { if (!s) return 'air'; let n = IDS.get(s); if (!n) IDS.set(s, n = s.replace('minecraft:', '').replace(/\[.*/, '')); return n; };
/** соседи без углов куба */ const NEAR: V[] = []; for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if ((!x || !y || !z) && (x || y || z)) NEAR.push([x, y, z]);
const faces = (s: string | undefined) => ALL.filter(d => s!.includes(ON[d[0]]));
/** заряд: где, сколько осталось, пауза, сколько ещё протянет вне скалка, грани последней прожилки (null — ещё не был) */ export type Charge = { p: V, n: number, wait: number, life: number, faces: Dir[] | null };

/** чем рост отличается: цена датчика, где он не вырастет (от начала), как часто заряд тает и ещё реже, не дальше скольких блоков (в квадрате), что превращается, что считается едой, может ли крикун звать хранителя */
export type Rules = { cost: number, quiet: number, decay: number, more: number, far: number, eats: Set<string>, any: Set<string>, calm: Set<string>, calls: boolean,
  /** живой мир: заряду некуда идти — остаётся на месте; прожилки ставятся тише (флаг 2) */ live?: { creep: Spot, /** звук роста, выросло новое, что стало скалком */ spread: (p: V) => void, grown: (p: V, s: string) => void, eaten: (p: V, was: string) => void } };
export class Spreader {
  private k: Rules; constructor(k: Rules) { this.k = k; }
  /** ChargeCursor.update */
  step(w: Spot, r: GameRandom, c: Charge, o: V, spread: boolean) {
    if (c.wait > 0) { c.wait--; return; } let s = w.get(...c.p), n = id(s);
    const at = c.p; if (spread && this.veins(w, c, s, n)) { if (n !== 'sculk') { s = w.get(...c.p); n = id(s); } this.k.live?.spread(at); }
    c.n = n === 'sculk' ? this.bloom(w, r, c, o) : n === VEIN ? spread && this.eat(w, r, c.p) ? c.n - 1 : r.int(this.k.decay) === 0 ? Math.floor(c.n * .5) : c.n : c.life > 0 ? c.n : 0;
    const leave = () => { if (n === VEIN) this.trim(w, s!, c.p); }; if (c.n <= 0) { leave(); return; }
    const to = this.next(w, r, c.p, o); if (to || !this.k.live) leave(); if (!to && !this.k.live) { c.n = 0; return; }
    if (to) c.p = to; const t = to ? w.get(...to) : s, k = id(t); if (k === VEIN) c.faces = faces(t); else if (k === 'sculk') c.faces = [];
    c.life = n === 'sculk' || n === VEIN ? 1 : Math.max(c.life - 1, 0); c.wait = 1;
  }
  /** attemptSpreadVein: новые прожилки вокруг; true — что-то выросло */
  private veins(w: Spot, c: Charge, s: string | undefined, n: string) {
    const all = (ways = 3) => { let any = false; for (const d of ALL) if (n !== VEIN || s!.includes(ON[d[0]])) for (const e of ALL) any = creep(this.k.live?.creep ?? w, VEIN, s, c.p, d, e, ways) || any; return any; };
    if (n === 'sculk' || n === VEIN || c.faces && !c.faces.length) return all(); if (!c.faces) return all(1); if (s && !spring(s)) return false; // regrow: та же прожилка заново
    const l = c.faces.filter(d => attaches(w.get(...go(c.p, d)), OPP[d[0]])); if (!l.length) return false; w.set(...c.p, state(VEIN, { waterlogged: String(!!fluidOf(s)), ...Object.fromEntries(l.map(d => [d[0], 'true'])) })); return true;
  }
  /** SculkBlock.attemptUseCharge: вырастить датчик или крикуна, иначе заряд тает — чем дальше, тем быстрее */
  private bloom(w: Spot, r: GameRandom, c: Charge, o: V) {
    const { cost, quiet, decay, more, live, calls } = this.k; if (r.int(decay)) return c.n; const far = (c.p[0] - o[0]) ** 2 + (c.p[1] - o[1]) ** 2 + (c.p[2] - o[2]) ** 2, close = far < quiet * quiet;
    if (!close && this.free(w, c.p)) { if (r.int(cost) < c.n) { const p = up(c.p), wet = String(!!fluidOf(w.get(...p))), s = r.int(11) === 0 ? state('sculk_shrieker', { can_summon: String(calls), waterlogged: wet }) : state('sculk_sensor', { waterlogged: wet }); w.set(...p, s); live?.grown(c.p, s); } return Math.max(0, c.n - cost); }
    if (r.int(more)) return c.n; if (close) return c.n - 1; const q = f(f(Math.sqrt(far)) - quiet); return c.n - Math.max(1, Math.trunc(f(f(c.n * Math.min(1, f(f(q * q) / (24 - quiet) ** 2))) * .5)));
  }
  private free(w: Spot, [x, y, z]: V) { const s = w.get(x, y + 1, z); if (s && s !== WATER) return false; let n = 0; for (let b = 0; b <= 2; b++) for (let c = -4; c <= 4; c++) for (let a = -4; a <= 4; a++) if (this.k.calm.has(name(w, x + a, y + b, z + c)) && ++n > 2) return false; return true; }
  /** attemptPlaceSculk: камень под прожилкой становится скалком, вокруг него — новые прожилки */
  private eat(w: Spot, r: GameRandom, p: V) {
    const s = w.get(...p); for (const d of shuffled(ALL, r)) { if (!s!.includes(ON[d[0]])) continue; const q = go(p, d); if (!this.k.eats.has(name(w, ...q))) continue; const was = w.get(...q)!; w.set(...q, SCULK); this.k.live?.eaten(q, was);
      for (const a of ALL) for (const b of ALL) creep(this.k.live?.creep ?? w, VEIN, SCULK, q, a, b); for (const e of ALL) if (e[0] !== OPP[d[0]]) { const v = go(q, e), t = w.get(...v); if (id(t) === VEIN) this.trim(w, t!, v); } return true; }
    return false;
  }
  /** onDischarged: грань, что смотрит на скалк, прожилке не нужна */
  private trim(w: Spot, s: string, p: V) { for (const d of ALL) if (s.includes(ON[d[0]]) && name(w, ...go(p, d)) === 'sculk') s = s.replace(d[0] + '=true', d[0] + '=false'); w.set(...p, faces(s).length ? s : fluidOf(w.get(...p)) ? WATER : null); }
  /** getValidMovementPos: к соседнему скалку, лучше — к прожилке, под которой есть что превратить */
  private next(w: Spot, r: GameRandom, p: V, o: V): V | null {
    let to: V | null = null; for (const [a, b, c] of shuffled(NEAR, r)) { const q: V = [p[0] + a, p[1] + b, p[2] + c]; if ((o[0] - q[0]) ** 2 + (o[2] - q[2]) ** 2 > this.k.far) continue; const s = w.get(...q), n = id(s); if (n !== 'sculk' && n !== VEIN || !this.clear(w, p, a, b, c)) continue;
      to = q; if (n === VEIN && faces(s).some(d => this.k.any.has(name(w, ...go(q, d))))) break; } return to;
  }
  private clear(w: Spot, p: V, a: number, b: number, c: number) {
    if (Math.abs(a) + Math.abs(b) + Math.abs(c) === 1) return true; const no = (d: string) => !faceFull(w.get(...go(p, ALL.find(e => e[0] === d)!)), OPP[d]), x = a < 0 ? 'west' : 'east', y = b < 0 ? 'down' : 'up', z = c < 0 ? 'north' : 'south';
    return !a ? no(y) || no(z) : !b ? no(x) || no(z) : no(x) || no(y);
  }
}

/** глубокая тьма */
export class Sculk implements Feature {
  private o: any; private s: Spreader; 
  constructor(o: any, tags: Tags) { this.o = o; this.s = new Spreader({ cost: 50, quiet: 1, decay: 5, more: 10, far: 144, eats: oneOf('#sculk_replaceable_world_gen', tags), any: oneOf('#sculk_replaceable', tags), calm: oneOf('#sculk_growth_inhibitors', tags), calls: true }); }
  /** теги, которых нет в самом файле украшения */ static need = ['#sculk_replaceable_world_gen', '#sculk_replaceable', '#sculk_growth_inhibitors'];
  place(w: Region, r: GameRandom, ...o: V) {
    const { o: j } = this, s = w.get(...o); if (id(s) !== 'sculk' && id(s) !== VEIN && (s && s !== WATER || !ALL.some(d => { const t = w.get(...go(o, d)); return t && (info(t)?.flags ?? 0) & FLAG.collisionFull; }))) return false;
    for (let round = 0; round < j.spread_rounds + j.growth_rounds; round++) {
      let l: Charge[] = []; for (let i = 0; i < Math.min(32, j.charge_count); i++) l.push({ p: o, n: j.amount_per_charge, wait: 0, life: 1, faces: null });
      for (let i = 0; i < j.spread_attempts && l.length; i++) { for (const c of l) this.s.step(w, r, c, o, round < j.spread_rounds); l = l.filter(c => c.n > 0); }
    }
    return true;
  }
}

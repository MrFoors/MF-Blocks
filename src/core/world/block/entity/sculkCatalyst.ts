// Катализатор скалка (SculkCatalystBlockEntity): рядом умер моб — его опыт достаётся не игроку, а скалку: заряд ползёт от места смерти и растёт, как в глубокой тьме (worldgen/sculk.ts),
// только числа другие (createLevelSpreader). Заряды — в данных клетки, как в файле игры: cursors.
import type { GameRandom } from '../../../random.ts';
import { nameOf, type Spot } from '../../../worldgen/blocks.ts';
import { Spreader, type Charge } from '../../../worldgen/sculk.ts';
import { ALL, type V } from '../../../worldgen/trees.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import type { Container } from '../../containers.ts';
import { put, type Box, type Entry, type Part } from './box.ts';

/** что даёт ядро: случайное тика; звук; заряд в клетке (частицы): сколько и на каких гранях, 0 — кончился; вспышка; блок стал выше — поднять стоящих */
export type BloomEnv = { dice: () => GameRandom, sound: (x: number, y: number, z: number, ev: string, vol: number, pitch: number) => void, charge: (x: number, y: number, z: number, n: number, faces: string[]) => void, souls: (x: number, y: number, z: number) => void, lift: (x: number, y: number, z: number, was: string) => void };
const list = (s: string) => new Set(s.split(' ')), CLAY = 'white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ').map(c => c + '_terracotta').join(' ');
/** тег sculk_replaceable; сверен с файлом игры (tests/sculk.test.ts) */
export const EATS = list('stone granite diorite andesite tuff deepslate dirt coarse_dirt rooted_dirt mud muddy_mangrove_roots moss_block pale_moss_block grass_block podzol mycelium crimson_nylium warped_nylium netherrack basalt blackstone sand red_sand gravel soul_sand soul_soil calcite smooth_basalt clay dripstone_block end_stone red_sandstone sandstone sulfur cinnabar terracotta ' + CLAY);
const CALM = list('sculk_sensor sculk_shrieker'), MAX = 1000, SAVE = 20;
type Own = { l: Charge[], n: number };

const own = (h: Entry | undefined) => h?.own as Own | undefined;
/** запомнить заряды в данных клетки. ponytail: раз в секунду, а не каждый тик — после перезахода рост продолжится на секунду раньше */
function save(r: BlockEntities, k: string, { l }: Own) { r.env.setData(k, l.length ? { cursors: l.map(c => ({ pos: c.p, charge: c.n, decay_delay: c.life, update_delay: c.wait, ...c.faces && { facings: c.faces.map(d => d[0]) } })) } as unknown as Container : null); }
/** умер кто-то с опытом xp в клетке at (−1 — опыта нет вовсе): заряды и вспышка */
export function feed(r: BlockEntities, p: Part, at: V, xp: number) {
  const o = own(r.entry(p.k)), e = r.env.bloom; if (!o || !e) return; for (let n = xp; n > 0; n -= MAX) if (o.l.length < 32) o.l.push({ p: at, n: Math.min(n, MAX), wait: 0, life: 1, faces: null });
  const s = r.env.get(p.x, p.y, p.z)!; if (o.l.length) save(r, p.k, o); r.env.place(p.x, p.y, p.z, put(s, 'bloom', true)); r.env.schedule(p.x, p.y, p.z, 8); e.souls(p.x, p.y, p.z); e.sound(p.x, p.y, p.z, 'block.sculk_catalyst.bloom', 2, .6 + r.env.random() * .4);
}
/** SculkSpreader.updateCursors: каждый заряд делает шаг, встретившиеся сливаются */
function grow(r: BlockEntities, p: Part, o: Own) {
  const { env } = r, e = env.bloom!, get = env.get, name = (x: number, y: number, z: number) => { const s = get(x, y, z); return s ? nameOf(s) : 'air'; }, w: Spot = { get, name, set: (x, y, z, s) => env.place(x, y, z, s) }, home: V = [p.x, p.y, p.z];
  const s = new Spreader({ cost: 10, quiet: 4, decay: 10, more: 5, far: Infinity, eats: EATS, any: EATS, calm: CALM, calls: false, live: { creep: { get, name, set: (x, y, z, s) => env.quiet(x, y, z, s!) }, spread: q => e.sound(...q, 'block.sculk.spread', 1, 1),
    grown: (q, s) => e.sound(...q, `block.${nameOf(s)}.place`, 1, 1), eaten: (q, was) => { e.lift(...q, was); e.sound(...q, 'block.sculk.spread', 1, 1); } } });
  const next: Charge[] = [], meet = new Map<string, Charge>(), sum = new Map<string, number>(), rnd = e.dice();
  for (const c of o.l) { if (Math.max(...home.map((v, i) => Math.abs(v - c.p[i]))) > 1024) continue; s.step(w, rnd, c, home, true); if (c.n <= 0) { e.charge(...c.p, 0, []); continue; }
    const k = c.p.join(), was = meet.get(k); sum.set(k, (sum.get(k) ?? 0) + c.n); if (!was) { meet.set(k, c); next.push(c); } else if (c.n + was.n <= MAX) { was.n += c.n; c.n = 0; was.wait = Math.min(was.wait, c.wait); } else { next.push(c); if (c.n < was.n) meet.set(k, c); } }
  for (const [k, n] of sum) { const c = meet.get(k)!; if (c.faces) e.charge(...c.p, Math.trunc(Math.log1p(n) / 2.3) + 1, c.faces.map(d => d[0])); } // levelEvent 3006
  o.l = next; if (!next.length || ++o.n % SAVE === 0) save(r, p.k, o);
}
const busy = (h: Entry) => !!own(h)?.l.length;
export const sculkCatalyst: Box = {
  load: (r, p): Own => ({ n: 0, l: ((r.env.data(p.k) as any)?.cursors ?? []).map((c: any): Charge => ({ p: [...c.pos] as V, n: Number(c.charge ?? 0), life: Number(c.decay_delay ?? 1), wait: Number(c.update_delay ?? 0), faces: c.facings ? ALL.filter(d => c.facings.includes(d[0])) : null })) }),
  busy, idle: h => !busy(h), tick: (r, p, _s, h) => { grow(r, p, own(h)!); return busy(h); },
};

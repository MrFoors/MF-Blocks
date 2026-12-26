// Места деревни (PoiManager): кровати, рабочие блоки, колокола — где они и сколько на них свободных мест. Ищет по миру один раз, когда появился первый
// житель, дальше следит за правками. Деревня — не дальше участка 16×16×16 от занятого места (ServerLevel.isVillage).
import type { World } from '../../world/world.ts';
import { CH } from '../../world/world.ts';
import type { Ent } from '../base.ts';
import type { Mob } from '../mob.ts';

const JOBS: Record<string, string> = {
  blast_furnace: 'armorer', smoker: 'butcher', cartography_table: 'cartographer', brewing_stand: 'cleric', composter: 'farmer', barrel: 'fisherman', fletching_table: 'fletcher', cauldron: 'leatherworker', lava_cauldron: 'leatherworker',
  water_cauldron: 'leatherworker', powder_snow_cauldron: 'leatherworker', lectern: 'librarian', stonecutter: 'mason', loom: 'shepherd', smithing_table: 'toolsmith', grindstone: 'weaponsmith',
};
/** что за место: профессия, home, meeting; undefined — обычный блок */
const types = new Map<string, string | undefined>();
export function placeType(s: string | null | undefined) {
  if (!s) return undefined; if (types.has(s)) return types.get(s); const n = s.replace(/^minecraft:|\[.*/g, '');
  const t = /_bed$/.test(n) && n !== 'straw_bed' ? /part=head/.test(s) ? 'home' : undefined : n === 'bell' ? 'meeting' : n === 'beehive' || n === 'bee_nest' ? 'hive' : JOBS[n]; types.set(s, t); return t;
}
export type Place = { at: number[], type: string, free: number };
const room = (t: string) => t === 'meeting' ? 32 : 1, K = (c: number[]) => c.join();
/** насколько близко надо подойти, чтобы занять (validRange) */
export const reachOf = (t: string) => t === 'meeting' ? 6 : 1;
const sq = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** что занимает житель */ const OWN = ['home', 'job', 'maybe', 'meeting'];
export class Places {
  private world: World; private list: Ent[]; private all = new Map<string, Place>(); /** искать заново */ stale = true;
  constructor(world: World, list: Ent[]) { this.world = world; this.list = list; }
  private find() {
    if (!this.stale) return this.all; this.stale = false; this.all.clear(); const w = this.world, want = w.pal.map((s, i) => w.cnt[i] > 0 && !!placeType(s));
    if (want.some(Boolean)) for (const c of w.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (want[l[i]]) this.put(c.x * CH + (i & 63), y, c.z * CH + (i >> 6), w.pal[l[i]]);
    for (const e of this.list) { const m = (e as Mob).mem; if (m) for (const k of OWN) { const p = m[k] && this.all.get(K(m[k])); if (p && p.free > 0) p.free--; } }
    return this.all;
  }
  /** блок поменялся */
  put(x: number, y: number, z: number, s: string | null | undefined) {
    if (this.stale) return; const t = placeType(s), k = x + ',' + y + ',' + z, was = this.all.get(k); if (was?.type === t) return; this.all.delete(k); if (t) this.all.set(k, { at: [x, y, z], type: t, free: room(t) });
  }
  type(c: number[]) { return this.find().get(K(c))?.type; }
  /** места не дальше d — от ближнего */
  near(c: number[], d: number, ok: (type: string) => boolean, want?: 'free' | 'taken') { return [...this.find().values()].filter(p => ok(p.type) && (!want || (want === 'free' ? p.free > 0 : p.free < room(p.type))) && sq(p.at, c) <= d * d).sort((a, b) => sq(a.at, c) - sq(b.at, c)); }
  /** места вида не дальше d — по чанкам, как перебирает их игра (getInRange) */
  within(c: number[], d: number, type: string) { const s = (v: number) => v >> 4; return [...this.find().values()].filter(p => p.type === type && sq(p.at, c) <= d * d).map(p => p.at).sort((a, b) => s(a[2]) - s(b[2]) || s(a[0]) - s(b[0]) || s(a[1]) - s(b[1])); }
  take(c: number[]) { const p = this.find().get(K(c)); if (p && p.free > 0) p.free--; }
  release(c: number[]) { const p = this.find().get(K(c)); if (p && p.free < room(p.type)) p.free++; }
  /** сколько участков до деревни (sectionsToVillage): 0…6, 7 — далеко */
  far(c: number[]) {
    if (this.stale && !this.list.some(e => { const m = (e as Mob).mem; return m && OWN.some(k => m[k]); })) return 7; // занимать некому — мир не перебираем
    let d = 7; for (const p of this.find().values()) if (p.free < room(p.type)) d = Math.min(d, Math.max(...c.map((v, i) => Math.abs((v >> 4) - (p.at[i] >> 4))))); return d;
  }
  village(c: number[]) { return this.far(c) <= 1; }
}

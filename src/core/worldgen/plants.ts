// Украшения поверхности без деревьев: одиночные растения, столбики (тростник, кактус, ламинария), пятна песка и глины, лианы, родники, лёд и снег.
import type { GameRandom } from '../random.ts';
import { cold } from '../world/cold.ts';
import { fluidOf } from '../world/fluid.ts';
import { faceFull } from '../world/shapes.ts';
import { attaches } from '../world/support.ts';
import { state } from '../structure/site.ts';
import type { Region } from './chunk.ts';
import type { Feature } from './features.ts';
import { holds, int, name, oneOf, pick, soft, test, type Pick, type Tags, type Test } from './blocks.ts';

const TALL = /^minecraft:(sunflower|lilac|rose_bush|peony|tall_grass|large_fern|pitcher_plant|small_dripleaf|tall_seagrass)\b/;
const half = (w: Region, s: string, h: string, x: number, y: number, z: number) => { s = s.replace(/half=\w+/, 'half=' + h); return s.includes('waterlogged=') ? s.replace(/waterlogged=\w+/, 'waterlogged=' + (fluidOf(w.get(x, y, z))?.t === 'water')) : s; };

/** MossyCarpetBlock: бледный ковёр залезает на стены вокруг — в своей клетке и клеткой выше. Стороны заново: у нижнего и у нового — где есть опора, у верхнего — только прежние */
const SIDE4 = ['north', 'east', 'south', 'west'], CARPET = 'minecraft:pale_moss_carpet', part = (s: string | undefined, d: string) => s?.startsWith(CARPET) ? RegExp(d + '=(\\w+)').exec(s)![1] : '';
export function carpetAt(w: Region, x: number, y: number, z: number, base: boolean, was?: string): string | null {
  const over = w.get(x, y + 1, z), under = w.get(x, y - 1, z), o: Record<string, string> = { bottom: String(base) };
  for (const d of SIDE4) { const [a, b, c] = WAY[d]; let s = attaches(w.get(x + a, y + b, z + c), OPP[d]) ? was && !base ? part(was, d) : 'low' : 'none'; if (s === 'low') { if (over?.includes('bottom=false') && !/^(|none)$/.test(part(over, d))) s = 'tall'; if (!base && part(under, d) === 'none') s = 'none'; } o[d] = s; }
  return base || SIDE4.some(d => o[d] !== 'none') ? state('pale_moss_carpet', o) : null;
}
function carpet(w: Region, x: number, y: number, z: number) {
  const r = w.random; w.set(x, y, z, carpetAt(w, x, y, z, true)); const over = w.get(x, y + 1, z); if (over?.startsWith(CARPET) ? over.includes('bottom=true') : !soft(over)) return; let top = carpetAt(w, x, y + 1, z, false); if (!top) return;
  for (const d of SIDE4) if (part(top, d) !== 'none' && !r.bool()) top = top.replace(RegExp(d + '=\\w+'), d + '=none'); if (SIDE4.some(d => part(top!, d) !== 'none') && top !== over) { w.set(x, y + 1, z, top); w.set(x, y, z, carpetAt(w, x, y, z, true)); }
}
/** SimpleBlockFeature: блок, если он здесь удержится; высокому растению нужна и клетка сверху */
export class One implements Feature {
  private what: Pick; constructor(o: any, tags: Tags) { this.what = pick(o.to_place, tags); }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const s = this.what(w, r, x, y, z); if (!s || !holds(w, s, x, y, z)) return false; if (s.startsWith('minecraft:pale_moss_carpet')) { carpet(w, x, y, z); return true; } if (!TALL.test(s)) { w.set(x, y, z, s); return true; }
    const up = w.get(x, y + 1, z), a = fluidOf(up), b = fluidOf(s); if (up && (a?.t !== b?.t || a?.a !== b?.a || !soft(up))) return false;
    w.set(x, y, z, half(w, s, 'lower', x, y, z)); w.set(x, y + 1, z, half(w, s, 'upper', x, y + 1, z)); return true;
  }
}
/** BlockPileFeature: стог, куча тыкв, льда — неровный круг в два слоя; на дорожке — через раз */
export class Pile implements Feature {
  private what: Pick; constructor(o: any, tags: Tags) { this.what = pick(o.state_provider, tags); }
  place(w: Region, r: GameRandom, X: number, Y: number, Z: number) {
    if (Y < w.chunk(X, Z)!.min + 5) return false; const a = 2 + r.int(2), b = 2 + r.int(2), f = Math.fround;
    for (let z = Z - b; z <= Z + b; z++) for (let y = Y; y <= Y + 1; y++) for (let x = X - a; x <= X + a; x++) { if (!((X - x) ** 2 + (Z - z) ** 2 <= f(f(r.float() * 10) - f(r.float() * 6))) && !(r.float() < .031)) continue;
      if (w.get(x, y, z) || !(name(w, x, y - 1, z) === 'dirt_path' ? r.bool() : faceFull(w.get(x, y - 1, z), 'up'))) continue; const s = this.what(w, r, x, y, z); if (s) w.set(x, y, z, s); }
    return true;
  }
}
/** DiskFeature: круг песка, глины, гравия; столбцы — сверху вниз */
export class Disk implements Feature {
  private what: Pick; private on: Test; private o: any; constructor(o: any, tags: Tags) { this.o = o; this.what = pick(o.state_provider, tags); this.on = test(o.target, tags); }
  place(w: Region, r: GameRandom, X: number, Y: number, Z: number) {
    const n = int(this.o.radius, r), h = this.o.half_height; let any = false;
    for (let z = Z - n; z <= Z + n; z++) for (let x = X - n; x <= X + n; x++) { if ((x - X) ** 2 + (z - Z) ** 2 > n * n) continue;
      for (let y = Y + h; y > Y - h - 1; y--) { if (!this.on(w, x, y, z)) continue; const s = this.what(w, r, x, y, z); if (s) { w.set(x, y, z, s); any = true; } } } // ponytail: игра ещё помечает клетки над пятном, чтобы подстроить; над ним в это время только вода
    return any;
  }
}
const WAY: Record<string, [number, number, number]> = { up: [0, 1, 0], down: [0, -1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
/** BlockColumnFeature: столбик из слоёв; не хватило места — укорачивается с того конца, который не важен */
export class Column implements Feature {
  private layers: { height: any, what: Pick }[]; private d: [number, number, number]; private free: Test; private tip: boolean;
  constructor(o: any, tags: Tags) { this.layers = o.layers.map((l: any) => ({ height: l.height, what: pick(l.provider, tags) })); this.d = WAY[o.direction]; this.free = test(o.allowed_placement, tags); this.tip = o.prioritize_tip; }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) {
    const n = this.layers.map(l => int(l.height, r)), sum = n.reduce((a, b) => a + b, 0), [a, b, c] = this.d; if (!sum) return false;
    let k = 0; while (k < sum && this.free(w, x + a * (k + 1), y + b * (k + 1), z + c * (k + 1))) k++;
    let cut = sum - k; for (let i = 0; i < n.length && cut > 0; i++) { const j = this.tip ? i : n.length - 1 - i, q = Math.min(n[j], cut); n[j] -= q; cut -= q; }
    this.layers.forEach((l, i) => { for (let q = 0; q < n[i]; q++) { w.set(x, y, z, l.what(w, r, x, y, z)); x += a; y += b; z += c; } }); return true;
  }
}
/** VinesFeature: лиана на первой подходящей стене */
export class Vines implements Feature {
  place(w: Region, _r: GameRandom, x: number, y: number, z: number) {
    if (w.get(x, y, z)) return false;
    for (const d of ['up', 'north', 'south', 'west', 'east']) { const [a, b, c] = WAY[d]; if (attaches(w.get(x + a, y + b, z + c), OPP[d])) { w.set(x, y, z, state('vine', { [d]: 'true' })); return true; } } return false;
  }
}
const OPP: Record<string, string> = { up: 'up', north: 'south', south: 'north', west: 'east', east: 'west' }; // сверху игра спрашивает верхнюю грань — как в settle()
/** SpringFeature: источник в стене — вокруг ровно столько камня и столько пустоты, сколько велено */
export class Spring implements Feature {
  private on: Set<string>; private o: any; private s: string; constructor(on: Set<string>, o: any) { this.on = on; this.o = o; this.s = state((o.state.id ?? o.state).replace('minecraft:', ''), { level: '0' }); }
  place(w: Region, _r: GameRandom, x: number, y: number, z: number) {
    const { on, o } = this, rock = (a: number, b: number, c: number) => on.has(name(w, x + a, y + b, z + c)); if (!rock(0, 1, 0) || (o.requires_block_below ?? true) && !rock(0, -1, 0) || w.get(x, y, z) && !rock(0, 0, 0)) return false;
    let full = 0, hole = 0; for (const [a, b, c] of [[-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1], [0, -1, 0]]) { if (rock(a, b, c)) full++; if (!w.get(x + a, y + b, z + c)) hole++; }
    if (full !== (o.rock_count ?? 4) || hole !== (o.hole_count ?? 1)) return false; w.set(x, y, z, this.s); w.chunk(x, z)?.marks.push([x, y, z]); return true;
  }
}
/** одно из нескольких — по одному броску */
export class Choice implements Feature {
  private l: Feature[]; private one: (r: GameRandom) => number; constructor(l: Feature[], one: (r: GameRandom) => number) { this.l = l; this.one = one; }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) { return this.l[this.one(r)].place(w, r, x, y, z); }
}
/** OverlayFeature — ставит всё; SequenceFeature — пока ставится */
export class Several implements Feature {
  private l: Feature[]; private all: boolean; constructor(l: Feature[], all: boolean) { this.l = l; this.all = all; }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) { if (this.all) return this.l.every(q => q.place(w, r, x, y, z)); let any = false; for (const q of this.l) any = q.place(w, r, x, y, z) || any; return any; }
}
/** RandomSelectorFeature: по очереди — выпал ли шанс; никто — обычное */
export class Chance implements Feature {
  private l: { data: Feature, chance: number }[]; private rest: Feature; constructor(l: { data: Feature, chance: number }[], rest: Feature) { this.l = l.map(q => ({ ...q, chance: Math.fround(q.chance) })); this.rest = rest; }
  place(w: Region, r: GameRandom, x: number, y: number, z: number) { for (const q of this.l) if (r.float() < q.chance) return q.data.place(w, r, x, y, z); return this.rest.place(w, r, x, y, z); }
}
export type Warm = { t: number, patches: boolean, /** бывают осадки */ wet: boolean };
/** SnowAndFreezeFeature: последний шаг — лёд на воде и слой снега там, где холодно */
export class Freeze implements Feature {
  private warm: Record<string, Warm>; constructor(warm: Record<string, Warm>) { this.warm = warm; }
  place(w: Region, _r: GameRandom, X: number, _y: number, Z: number) {
    for (let x = X; x < X + 16; x++) for (let z = Z; z < Z + 16; z++) {
      const y = w.top('MOTION_BLOCKING', x, z), b = this.warm[w.biome(x, y, z)]; if (!b) continue; const is = (h: number) => cold(b.t, b.patches, x, h, z), low = w.get(x, y - 1, z);
      if (/^minecraft:water\[level=0\]/.test(low ?? '') && is(y - 1)) w.set(x, y - 1, z, 'minecraft:ice');
      if (!b.wet || !is(y)) continue; const here = w.get(x, y, z); if (here && !here.startsWith('minecraft:snow[') || !holds(w, SNOW, x, y, z)) continue;
      w.set(x, y, z, SNOW); const s = w.get(x, y - 1, z); if (s?.includes('snowy=false')) w.set(x, y - 1, z, s.replace('snowy=false', 'snowy=true'));
    }
    return true;
  }
}
const SNOW = 'minecraft:snow[layers=1]';

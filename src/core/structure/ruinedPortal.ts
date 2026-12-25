// Разрушенный портал (RuinedPortalStructure, RuinedPortalPiece): один шаблон, но семь мест и порча блоков — мох, трещины, плачущий обсидиан,
// пропавшее золото, магма, в Незере — чернит. Вокруг и под ним расползается незерак, в джунглях и на болоте — лианы.
import type { GameRandom } from '../random.ts';
import * as B from '../world/blocks.ts';
import { FLAG, info } from '../world/game.ts';
import { HORIZONTAL, inside, type Dir, type Piece } from './piece.ts';
import { legacyAt } from './random.ts';
import { state, type Box, type Land, type Site } from './site.ts';
import { boxOf, stamp, type Template } from './template.ts';
import type { Mirror } from './turn.ts';

type Pos = [number, number, number];
type Where = 'land' | 'buried' | 'ocean' | 'mountain' | 'under' | 'nether';
/** pocket — воздух шаблона ставится (портал в пещерке); chill — бывает холодным: без лавы и магмы */
type Setup = { where: Where, moss: number, pocket?: boolean, leaves?: boolean, vines?: boolean, chill?: boolean, black?: boolean };
const LAND: Setup = { where: 'land', moss: .2, chill: true };
/** настройки из данных игры (worldgen/structure/ruined_portal*): где две — выбирается пополам */
export const PORTALS: Record<string, Setup[]> = {
  ruined_portal: [{ where: 'under', moss: .2, pocket: true, chill: true }, LAND],
  ruined_portal_desert: [{ where: 'buried', moss: 0 }],
  ruined_portal_jungle: [{ where: 'land', moss: .8, leaves: true, vines: true }],
  ruined_portal_mountain: [{ where: 'mountain', moss: .2, pocket: true, chill: true }, LAND],
  ruined_portal_nether: [{ where: 'nether', moss: 0, black: true }],
  ruined_portal_ocean: [{ where: 'ocean', moss: .8, chill: true }],
  ruined_portal_swamp: [{ where: 'ocean', moss: .5, vines: true }],
};
const SMALL = Array.from({ length: 10 }, (_, i) => 'ruined_portal/portal_' + (i + 1)), GIANT = [1, 2, 3].map(i => 'ruined_portal/giant_portal_' + i);
export const PORTAL_FILES = [...SMALL, ...GIANT];

const f = Math.fround, is = (s: string | undefined | null, ...n: string[]) => !!s && n.includes(B.parse(s).name), mid = (b: Box, i: number) => b[i] + (b[i + 3] - b[i] + 1 >> 1);
/** тег features_cannot_replace */
const KEEP = ['bedrock', 'spawner', 'chest', 'end_portal_frame', 'reinforced_deepslate', 'trial_spawner', 'vault'];

/** порча камня временем (BlockAgeProcessor) */
function age(s: string, r: GameRandom, moss: number): string {
  const { name, props } = B.parse(s), stairs = (n: string) => state(n, { facing: HORIZONTAL[r.int(4)], half: ['top', 'bottom'][r.int(2)] }), one = (plain: string[], mossy: string[]) => (r.float() < f(moss) ? mossy : plain)[r.int(2)];
  if (name === 'stone_bricks' || name === 'stone' || name === 'chiseled_stone_bricks') {
    if (r.float() >= .5) return s; const plain = [state('cracked_stone_bricks'), stairs('stone_brick_stairs')], mossy = [state('mossy_stone_bricks'), stairs('mossy_stone_brick_stairs')]; return one(plain, mossy); }
  if (name.endsWith('_stairs')) return r.float() >= .5 ? s : one([state('stone_slab'), state('stone_brick_slab')], [state('mossy_stone_brick_stairs', props), state('mossy_stone_brick_slab')]);
  if (name.endsWith('_slab')) return r.float() < f(moss) ? state('mossy_stone_brick_slab', props) : s;
  if (name.endsWith('_wall')) return r.float() < f(moss) ? state('mossy_stone_brick_wall', props) : s;
  if (name === 'obsidian') return r.float() < f(.15) ? state('crying_obsidian') : s;
  return s;
}
/** в Незере камень — чернит (BlackstoneReplaceProcessor); от старого состояния остаются сторона, половина и вид плиты */
const BLACK: Record<string, string> = { stone: 'polished_blackstone', smooth_stone_slab: 'polished_blackstone_slab', chiseled_stone_bricks: 'chiseled_polished_blackstone', cracked_stone_bricks: 'cracked_polished_blackstone_bricks', stone_bricks: 'polished_blackstone_bricks', mossy_stone_bricks: 'polished_blackstone_bricks', cobblestone: 'blackstone', mossy_cobblestone: 'blackstone', iron_bars: 'iron_chain' };
for (const k of ['stairs', 'slab']) BLACK['stone_' + k] = 'polished_blackstone_' + k;
for (const k of ['stairs', 'slab', 'wall']) for (const m of ['', 'mossy_']) { BLACK[m + 'cobblestone_' + k] = 'blackstone_' + k; BLACK[m + 'stone_brick_' + k] = 'polished_blackstone_brick_' + k; }
const blacken = (s: string) => { const { name, props } = B.parse(s), n = BLACK[name]; return n ? state(n, Object.fromEntries(['facing', 'half', 'type'].filter(k => k in props).map(k => [k, props[k]]))) : s; };

/** грань коробки столкновения целая (Block.isFaceFull): листва — да, хотя опорой она не считается */
const full = new Map<string, boolean>();
function faceFull(s: string, d: Dir): boolean {
  const k = s + d, had = full.get(k); if (had !== undefined) return had; const side = d === 'west' || d === 'north' ? -.5 : .5, i = d === 'west' || d === 'east' ? 0 : 2, j = 2 - i;
  const on = (info(s)?.collision ?? []).filter(b => Math.abs((side < 0 ? b[i] : b[i + 3]) - side) < 1e-6); let v = on.length > 0;
  for (let a = 0; v && a < 16; a++) for (let h = 0; v && h < 16; h++) { const u = (a + .5) / 16 - .5, y = (h + .5) / 16 - .5; v = on.some(b => b[j] <= u && u <= b[j + 3] && b[1] <= y && y <= b[4]); }
  full.set(k, v); return v;
}
/** шанс незерака по удалению от середины */
const SPREAD = [1, 1, 1, 1, 1, 1, 1, .9, .9, .8, .7, .6, .4, .2];

class Portal implements Piece {
  box: Box; private t: Template; private at: Pos; private r: number; private flip: Mirror; private o: Setup; private cold: boolean;
  constructor(t: Template, at: Pos, r: number, flip: Mirror, o: Setup, cold: boolean) { this.t = t; this.at = at; this.r = r; this.flip = flip; this.o = o; this.cold = cold; this.box = boxOf(t, at, r, pivot(t), flip); }
  place(w: Site, rnd: GameRandom, c: Box) {
    const b = this.box; if (!inside(c, mid(b, 0), Math.max(mid(b, 1), c[1]), mid(b, 2))) return; // целиком — в чанке, где середина
    w.anchor(b[1]); const { o, cold } = this;
    const turn = (s: string | null, x: number, y: number, z: number) => {
      const was = w.get(x, y, z), rule = legacyAt(0n, x, w.ry(y), z);
      if (is(s, 'gold_block')) { if (rule.float() < f(.3)) s = null; }
      else if (is(s, 'lava')) { if (o.where === 'ocean') s = state('magma_block'); else if (cold) s = state('netherrack'); else if (rule.float() < f(.2)) s = state('magma_block'); }
      else if (!cold && is(s, 'netherrack') && rule.float() < f(.07)) s = state('magma_block');
      if (s) s = age(s, legacyAt(0n, x, w.ry(y), z), o.moss);
      if (is(was, ...KEEP)) return undefined;
      if (is(was, 'lava') && !(s && info(s)!.flags & FLAG.collisionFull)) s = state('lava');
      return s && o.black ? blacken(s) : s;
    };
    stamp(w, this.t, this.at, this.r, pivot(this.t), [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.min(b[2], c[2]), Math.max(b[3], c[3]), Math.max(b[4], c[4]), Math.max(b[5], c[5])], rnd, { air: !!o.pocket, flip: this.flip, turn });
    this.spread(w, rnd);
    for (let x = b[0] + 1; x < b[3]; x++) for (let z = b[2] + 1; z < b[5]; z++) if (is(w.get(x, b[1], z), 'netherrack')) this.drip(w, rnd, x, b[1] - 1, z);
    if (!o.vines && !o.leaves) return;
    for (let z = b[2]; z <= b[5]; z++) for (let y = b[1]; y <= b[4]; y++) for (let x = b[0]; x <= b[3]; x++) { if (o.vines) this.vine(w, rnd, x, y, z); if (o.leaves) this.leaf(w, rnd, x, y, z); }
  }
  private soft(s: string | undefined) { return !!s && !is(s, 'obsidian', ...KEEP) && (this.o.where === 'nether' || !is(s, 'lava')); }
  private rack(w: Site, rnd: GameRandom, x: number, y: number, z: number) { if (this.soft(w.get(x, y, z))) w.set(x, y, z, state(!this.cold && rnd.float() < f(.07) ? 'magma_block' : 'netherrack')); }
  /** столбик незерака вниз */
  private drip(w: Site, rnd: GameRandom, x: number, y: number, z: number) { this.rack(w, rnd, x, y, z); for (let n = 8; n > 0 && rnd.float() < .5; n--) this.rack(w, rnd, x, --y, z); }
  private spread(w: Site, rnd: GameRandom) {
    const b = this.box, cx = mid(b, 0), cz = mid(b, 2), ocean = this.o.where === 'ocean', follow = ocean || this.o.where === 'land', far = SPREAD.length;
    const near = rnd.int(Math.max(1, 8 - ((b[3] - b[0] + 1 + b[5] - b[2] + 1 >> 1) >> 1)));
    for (let x = cx - far; x <= cx + far; x++) for (let z = cz - far; z <= cz + far; z++) {
      const d = Math.abs(x - cx) + Math.abs(z - cz) + near; if (d >= far || !(rnd.double() < f(SPREAD[d]))) continue;
      const top = w.height(x, z, ocean ? 'floor' : 'ground') - 1, y = follow ? top : Math.min(b[1], top); if (Math.abs(y - b[1]) > 3 || !this.soft(w.get(x, y, z))) continue;
      this.rack(w, rnd, x, y, z); if (this.o.leaves) this.leaf(w, rnd, x, y, z); this.drip(w, rnd, x, y - 1, z);
    }
  }
  private vine(w: Site, rnd: GameRandom, x: number, y: number, z: number) {
    const s = w.get(x, y, z); if (!s || is(s, 'vine')) return; const k = rnd.int(4), d = HORIZONTAL[k], nx = x + (d === 'east' ? 1 : d === 'west' ? -1 : 0), nz = z + (d === 'south' ? 1 : d === 'north' ? -1 : 0);
    if (!w.get(nx, y, nz) && faceFull(s, d)) w.set(nx, y, nz, state('vine', { [HORIZONTAL[(k + 2) % 4]]: 'true' }));
  }
  private leaf(w: Site, rnd: GameRandom, x: number, y: number, z: number) { if (rnd.float() < .5 && is(w.get(x, y, z), 'netherrack') && !w.get(x, y + 1, z)) w.set(x, y + 1, z, state('jungle_leaves', { persistent: 'true' })); }
}
const pivot = (t: Template): Pos => [t.size[0] >> 1, 0, t.size[2] >> 1];

export const portal = (kind: string) => (rnd: GameRandom, x: number, z: number, t: Record<string, Template>, _seed: bigint, land?: Land): Piece[] => {
  const l = PORTALS[kind], o = l.length > 1 && rnd.float() >= .5 ? l[1] : l[0], file = rnd.float() < f(.05) ? GIANT[rnd.int(3)] : SMALL[rnd.int(10)], r = rnd.int(4), flip: Mirror = rnd.float() < .5 ? null : 'fb', tpl = t[file];
  const b = boxOf(tpl, [x, 0, z], r, pivot(tpl), flip), tall = b[4] - b[1] + 1, game = land?.sea !== undefined, range = (a: number, b: number) => a >= b ? b : a + rnd.int(b - a + 1);
  const taken = (x: number, y: number, z: number) => { const s = land!.at(x, y, z); return !!s && (o.where !== 'ocean' || !!info(s)?.collision.length); };
  let low = 0, top = 64; // верх земли посередине
  if (land) { low = game ? land.empty + 15 : land.min; const cx = mid(b, 0), cz = mid(b, 2); for (top = land.top(cx, cz); top >= land.min && !taken(cx, top, cz); top--); }
  let y = o.where === 'nether' ? (rnd.float() < .5 ? range(27, 29) : range(29, 100)) : o.where === 'mountain' ? range(game ? 70 : low, top - tall) : o.where === 'under' ? range(low, top - tall) : o.where === 'buried' ? top - tall + range(2, 8) : top;
  if (o.where === 'nether' && !game) y = top; // в редакторе — туда, куда нажали; игра берёт случайную высоту
  const corner = [[b[0], b[2]], [b[3], b[2]], [b[0], b[5]], [b[3], b[5]]];
  if (land) for (; y > low && corner.filter(([x, z]) => taken(x, y, z)).length < 3; y--); // опускается, пока не обопрётся на три угла
  return [new Portal(tpl, [x, y, z], r, flip, o, !!o.chill && !!land?.cold?.(x, y, z))];
};

// Блоки, которые меняются со временем (случайный тик, как рост — grow.ts): медь зеленеет (ChangeOverTimeBlock, WeatheringCopper), цветущий аметист
// растит почки (BuddingAmethystBlock), лоза, грибы, хорус, кувшинница расползаются и растут (VineBlock, MushroomBlock, ChorusFlowerBlock, PitcherCropBlock).
// Опора и форма — в block/ (vines.ts, chorus.ts); кораллы сохнут запланированным тиком — block/coral.ts
import { bothHalves, parse, str } from './blocks.ts';
import { COPPER } from '../entity/lightning.ts';
import { attaches, opaque } from './support.ts';
import { turn } from './block/eyeblossom.ts';
import { chorusLinks } from './block/chorus.ts';
import { D, DIRS, HORIZ, OPP, type Dir } from './block/block.ts';

/** случайное, как RandomSource игры: порядок и вид вызовов — как у неё (сцены сверяются с её же зерном) */
export type Dice = { int: (n: number) => number, float: () => number, double: () => number, bool: () => boolean };
export type Ager = { get: (x: number, y: number, z: number) => string | undefined, set: (x: number, y: number, z: number, s: string | null) => void, dice: Dice,
  /** свет не меньше need */ light: (x: number, y: number, z: number, need: number) => boolean, /** как быстро растут посевы (CropBlock.getGrowthSpeed) */ pace: (x: number, y: number, z: number, n: string) => number,
  /** ночь ли для глазалии */ night: (x: number, y: number, z: number) => boolean, /** блоку — тик через delay */ wait: (x: number, y: number, z: number, delay: number) => void, /** глазалия раскрылась, закрылась */ bloomed: (x: number, y: number, z: number, what: 'open' | 'close') => void,
  /** сундук сейчас открыт */ open: (x: number, y: number, z: number) => boolean };
type Props = Record<string, string>;

const MUSHROOM = /^(red|brown)_mushroom$/, NEXT: Props = { '': 'exposed_', exposed_: 'weathered_', weathered_: 'oxidized_' }, STAGES = ['', 'exposed_', 'weathered_', 'oxidized_'];
const RUST = /^(exposed_|weathered_|oxidized_)?/, stage = (n: string) => STAGES.indexOf(RUST.exec(n)![1] ?? '');
/** медь на ступень зеленее (WeatheringCopper.getNext) */
export const greener = (n: string) => { const m = RUST.exec(n)![1] ?? '', rest = n.slice(m.length); return NEXT[m] + (rest === 'copper_block' ? 'copper' : rest); };
const EYES = /^(potted_)?(open|closed)_eyeblossom$/;
/** нужен ли блоку случайный тик (isRandomlyTicking) */
export function ages(n: string, p: Props) {
  if (n === 'vine' || n === 'budding_amethyst' || MUSHROOM.test(n)) return true;
  if (EYES.test(n) || n.endsWith('redstone_ore') && p.lit === 'true') return true;
  if (n === 'chorus_flower') return +p.age < 5;
  if (n === 'pitcher_crop') return p.half !== 'upper' && (+p.age || 0) < 4;
  return n.includes('copper') || n.endsWith('lightning_rod') ? COPPER.test(n) && !n.startsWith('oxidized_') && !(p.half === 'upper' && n.endsWith('_door')) && p.type !== 'right' : false;
}
const void_ = /^minecraft:(cave_air|void_air|air)$/, empty = (s: string | undefined) => !s || void_.test(s);
/** один случайный тик; false — блок не из этих */
export function age(g: Ager, x: number, y: number, z: number, s: string): boolean {
  const { name: n, props: p } = parse(s);
  if (n === 'vine') vine(g, x, y, z, s); else if (n === 'budding_amethyst') amethyst(g, x, y, z); else if (MUSHROOM.test(n)) mushroom(g, x, y, z, n, s);
  else if (n === 'chorus_flower') chorus(g, x, y, z, +p.age || 0); else if (n === 'pitcher_crop') { if (g.dice.int(Math.floor(25 / g.pace(x, y, z, n)) + 1) === 0) pitcher(g, x, y, z, s); }
  else if (EYES.test(n)) { const t = turn({ ...g, dice: () => g.dice }, x, y, z, g.night(x, y, z)); if (t) g.bloomed(x, y, z, t); } else if (n.endsWith('redstone_ore')) { if (p.lit === 'true') g.set(x, y, z, str(n, { ...p, lit: 'false' })); }
  else if (ages(n, p)) copper(g, x, y, z, s, n, p); else return false;
  return true;
}

/** ChangeOverTimeBlock: 1 из ~17 случайных тиков — попытка; моложе в 4 клетках нет — тем вероятнее, чем больше вокруг тех, кто старше */
function copper(g: Ager, x: number, y: number, z: number, s: string, n: string, p: Props) {
  if (!(g.dice.float() < Math.fround(.05688889))) return; if (n.endsWith('_chest') && g.open(x, y, z)) return;
  const own = stage(n); let same = 0, older = 0;
  for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) for (let a = -4; a <= 4; a++) {
    if (Math.abs(a) + Math.abs(b) + Math.abs(c) > 4 || !a && !b && !c) continue; const q = g.get(x + a, y + b, z + c); if (!q || !/copper|lightning_rod/.test(q)) continue;
    const m = parse(q).name; if (!COPPER.test(m)) continue; const t = stage(m); if (t < own) return; if (t > own) older++; else same++;
  }
  const c = Math.fround((older + 1) / (older + same + 1)); if (!(g.dice.float() < Math.fround(Math.fround(c * c) * (own ? 1 : .75)))) return;
  for (const [k, v] of bothHalves(g.get, x, y, z, str(greener(n), p))) { const [a, b, c] = k.split(',').map(Number); g.set(a, b, c, v); }
}

const BUDS = ['small_amethyst_bud', 'medium_amethyst_bud', 'large_amethyst_bud', 'amethyst_cluster'];
function amethyst(g: Ager, x: number, y: number, z: number) {
  if (g.dice.int(5) !== 0) return; const d = DIRS[g.dice.int(6)], v = D[d], X = x + v[0], Y = y + v[1], Z = z + v[2], q = g.get(X, Y, Z), w = !!q && /^minecraft:water(\[level=0\])?$/.test(q);
  const was = q ? parse(q) : null, i = empty(q) || w ? 0 : was!.props.facing === d ? BUDS.indexOf(was!.name) + 1 : 0;
  if (i > 3 || !i && !empty(q) && !w) return; g.set(X, Y, Z, str(BUDS[i], { facing: d, waterlogged: String(w || was?.props.waterlogged === 'true') }));
}

/** не больше max таких же в коробке ±4, ±1, ±4 */
function crowded(g: Ager, x: number, y: number, z: number, n: string, max: number) {
  for (let b = -1; b <= 1; b++) for (let c = -4; c <= 4; c++) for (let a = -4; a <= 4; a++) { const q = g.get(x + a, y + b, z + c); if (q && q.startsWith('minecraft:' + n) && parse(q).name === n && --max < 0) return true; }
  return false;
}
const ANY_LIGHT = /^minecraft:(mycelium|podzol|crimson_nylium|warped_nylium)\b/;
function mushroom(g: Ager, x: number, y: number, z: number, n: string, s: string) {
  const r = g.dice; if (r.int(25) !== 0 || crowded(g, x, y, z, n, 4)) return;
  const near = () => [x + r.int(3) - 1, y + r.int(2) - r.int(2), z + r.int(3) - 1] as const;
  const fits = ([a, b, c]: readonly [number, number, number]) => { if (!empty(g.get(a, b, c))) return false; const q = g.get(a, b - 1, c); return !!q && (ANY_LIGHT.test(q) || !g.light(a, b, c, 13) && opaque(q)); };
  let to = near(); for (let i = 0; i < 4; i++) { if (fits(to)) [x, y, z] = to; to = near(); }
  if (fits(to)) g.set(...to, s);
}

const STONE = 'minecraft:end_stone', stem = (s: string | undefined) => !!s && s.startsWith('minecraft:chorus_plant');
function chorus(g: Ager, x: number, y: number, z: number, a: number) {
  const r = g.dice, at = (dx: number, dy: number, dz: number) => g.get(x + dx, y + dy, z + dz), lone = (X: number, Y: number, Z: number, but?: Dir) => HORIZ.every(d => d === but || empty(g.get(X + D[d][0], Y, Z + D[d][2])));
  if (!empty(at(0, 1, 0))) return; const below = at(0, -1, 0); let up = false, pillar = false;
  if (below === STONE || empty(below)) up = true;
  else if (stem(below)) { let h = 1; for (let i = 0; i < 4; i++) { const q = at(0, -h - 1, 0); if (!stem(q)) { pillar = q === STONE; break; } h++; } up = h < 2 || h <= r.int(pillar ? 5 : 4); }
  const flower = (n: number) => `minecraft:chorus_flower[age=${n}]`, stalk = () => g.set(x, y, z, chorusLinks((dx, dy, dz) => at(dx, dy, dz)));
  if (up && lone(x, y + 1, z) && empty(at(0, 2, 0))) { g.set(x, y + 1, z, flower(a)); stalk(); return; }
  if (a >= 4) { g.set(x, y, z, flower(5)); return; }
  let grew = false; for (let i = r.int(4) + (pillar ? 1 : 0); i > 0; i--) {
    const d = HORIZ[r.int(4)], X = x + D[d][0], Z = z + D[d][2]; if (empty(g.get(X, y, Z)) && empty(g.get(X, y - 1, Z)) && lone(X, y, Z, OPP[d])) { g.set(X, y, Z, flower(a + 1)); grew = true; }
  }
  if (grew) stalk(); else g.set(x, y, z, flower(5));
}

/** PitcherCropBlock.grow: с третьей ступени — в два блока; света нужно 8 */
export function pitcher(g: Pick<Ager, 'get' | 'set' | 'light'>, x: number, y: number, z: number, s: string) {
  if (parse(s).props.half === 'upper') { y--; s = g.get(x, y, z) ?? ''; } const { name: n, props: p } = parse(s || 'minecraft:air'); if (n !== 'pitcher_crop' || p.half === 'upper') return false;
  const to = (+p.age || 0) + 1, over = g.get(x, y + 1, z); if (to > 4 || !g.light(x, y, z, 8) || to >= 3 && !empty(over) && !over!.startsWith('minecraft:pitcher_crop')) return false;
  g.set(x, y, z, str(n, { ...p, age: String(to), half: 'lower' })); if (to >= 3) g.set(x, y + 1, z, str(n, { ...p, age: String(to), half: 'upper' })); return true;
}

const TURN: Record<string, [Dir, Dir]> = { north: ['east', 'west'], east: ['south', 'north'], south: ['west', 'east'], west: ['north', 'south'] }; // по часовой и против
const BARE = { east: 'false', north: 'false', south: 'false', up: 'false', west: 'false' };
/** VineBlock.randomTick: в сторону (за угол, вокруг угла, под потолок), вверх, вниз */
function vine(g: Ager, x: number, y: number, z: number, s: string) {
  const r = g.dice; if (r.int(4) !== 0) return; const d = DIRS[r.int(6)], p = { ...BARE, ...parse(s).props } as Props, at = (c: readonly number[]) => g.get(c[0], c[1], c[2]);
  const go = (c: readonly number[], q: Dir) => [c[0] + D[q][0], c[1] + D[q][1], c[2] + D[q][2]] as [number, number, number], holds = (c: readonly number[], q: Dir) => attaches(at(c), OPP[q]), put = (c: [number, number, number], q: Props) => g.set(...c, str('vine', q)), one = (q: Dir) => ({ ...BARE, [q]: 'true' });
  const me: [number, number, number] = [x, y, z], side = (q: Props) => HORIZ.some(h => q[h] === 'true'), full = () => crowded(g, x, y, z, 'vine', 4);
  if (d !== 'up' && d !== 'down' && p[d] !== 'true') {
    if (full()) return; const to = go(me, d);
    if (!empty(at(to))) { if (holds(to, d)) put(me, { ...p, [d]: 'true' }); return; }
    const [cw, ccw] = TURN[d], a = p[cw] === 'true', b = p[ccw] === 'true', A = go(to, cw), B = go(to, ccw);
    if (a && holds(A, cw)) put(to, one(cw)); else if (b && holds(B, ccw)) put(to, one(ccw));
    else if (a && empty(at(A)) && holds(go(me, cw), OPP[d])) put(A, one(OPP[d])); else if (b && empty(at(B)) && holds(go(me, ccw), OPP[d])) put(B, one(OPP[d]));
    else if (r.float() < .05 && holds(go(to, 'up'), 'up')) put(to, one('up'));
    return;
  }
  if (d === 'up') {
    const up = go(me, 'up'); if (holds(up, 'up')) { put(me, { ...p, up: 'true' }); return; }
    if (empty(at(up))) { if (full()) return; const q = { ...p }; for (const h of HORIZ) if (r.bool() || !holds(go(up, h), h)) q[h] = 'false'; if (side(q)) put(up, q); return; }
  }
  const down = go(me, 'down'), under = at(down); if (!empty(under) && parse(under!).name !== 'vine') return;
  const was = empty(under) ? BARE : { ...BARE, ...parse(under!).props } as Props, q: Props = { ...was }; for (const h of HORIZ) if (r.bool() && p[h] === 'true') q[h] = 'true';
  if (HORIZ.some(h => q[h] !== (was as Props)[h]) && side(q)) put(down, q);
}

// Опора блоков (canSurvive / updateShape в коде игры): что держится, что отпадает. Без браузера и three.js.
import { chorusHolds } from './block/chorus.ts';
import { parse, peek, str } from './blocks.ts';
import { FV, centerSupport, faceFull, shapeOf } from './shapes.ts';
import { FLAG, info } from './game.ts';
import { fluidOf } from './fluid.ts';
import { holds } from './portal.ts';


export const needsFloor = (n: string) => /_door$/.test(n); // ставится только на целый верх (в игре — дверь)
// ─── ФОНАРЬ (LanternBlock) ───────────────────────────────────────────────
// фонарь (обычный, душ, медные): стоит на блоке или висит под ним — только если грань опоры закрывает середину
// (Block.canSupportCenter, середина 2×2 пикселя): забор, стена, панель, цепь — да; нижняя плита, воздух, вода — нет. Убрали опору — ломается
export const isLantern = (n: string) => /^(soul_|(waxed_)?((exposed|weathered|oxidized)_)?copper_)?lantern$/.test(n);
// Пол сцены (сетка под y = 0): растения на нём не растут (решение пользователя 2026-12-07 — трава, цветы, посевы…), а остальное стоит,
// как на блоке: рельсы, провод, факелы, плиты, ковры… (уточнено пользователем 2026-12-09)
const PLANTISH = /^(short_grass|grass|fern|tall_grass|large_fern|bamboo|bamboo_sapling|red_mushroom|brown_mushroom|sugar_cane|cactus|nether_wart|vine|azalea|flowering_azalea|mangrove_propagule|dead_bush|short_dry_grass|tall_dry_grass|seagrass|tall_seagrass|sea_pickle|kelp|kelp_plant|spore_blossom|hanging_roots|pale_hanging_moss|(weeping|twisting|cave)_vines(_plant)?|(crimson|warped)_(fungus|roots)|nether_sprouts)$|coral|_sapling$/;
const floorOk = (n: string, y: number) => y === 0 && !PLANTISH.test(n) && !PLANT.test(n) && !CROP.test(n);
/** фонарь держится: висящий — на низе блока сверху, стоящий — на верхе блока снизу */
export function lanternHolds(state: string, below: string | undefined, above: string | undefined, y: number) {
  return parse(state).props.hanging === 'true' ? centerSupport(above, 'down') : y === 0 || centerSupport(below, 'up');
}
// ─── ОПОРА БЛОКОВ (canSurvive в коде игры) ──────────────────────────────
// факел, кнопка, рычаг, табличка, рельсы, провод, ковёр, лестница, растения… держатся на соседнем блоке: без опоры не ставятся,
// убрали опору — ломаются (edit.ts). Пол сцены (y = 0) держит всё
const solidB = (state: string | undefined) => { if (!state) return false; const bs = shapeOf(state); return !bs || bs.length > 0; }; // твёрдый (isSolid): есть столкновение
const OPPD: Record<string, string> = { north: 'south', south: 'north', west: 'east', east: 'west', up: 'down', down: 'up' };
const DIRT = /^(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|mycelium|moss_block|pale_moss_block|mud|muddy_mangrove_roots|farmland)$/;
const SANDY = /^(sand|red_sand|suspicious_sand|terracotta|[a-z_]+_terracotta)$/;
const PLANT = /^(short_grass|grass|fern|tall_grass|large_fern|dandelion|golden_dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z]+_tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|rose_bush|peony|pitcher_plant|[a-z_]+_sapling|sweet_berry_bush|bush|firefly_bush|pink_petals|wildflowers|open_eyeblossom|closed_eyeblossom|azalea|flowering_azalea|red_shrub)$/;
const CROP = /^(wheat|carrots|potatoes|beetroots|torchflower_crop|pitcher_crop|melon_stem|pumpkin_stem|attached_melon_stem|attached_pumpkin_stem)$/;
const NEEDS = /lantern$|torch$|_button$|^lever$|^ladder$|_sign$|(^|_)rail$|^(repeater|comparator|redstone_wire|nether_wart|sugar_cane|cactus|dead_bush|short_dry_grass|tall_dry_grass|nether_sprouts)$|_pressure_plate$|_carpet$|^(crimson|warped)_(fungus|roots)$/;
// лианы, лишайник, корни, мох, кораллы, бамбук, грибы, снег слоем, ламинария, морская трава… (код 26.3 — ниже, в survives / settle)
const NEEDS2 = /^(chorus_plant|chorus_flower|(small|medium|large)_amethyst_bud|amethyst_cluster|vine|glow_lichen|sculk_vein|resin_clump|hanging_roots|pale_hanging_moss|spore_blossom|(weeping|twisting|cave)_vines(_plant)?|kelp(_plant)?|bamboo|bamboo_sapling|red_mushroom|brown_mushroom|snow|mangrove_propagule|sea_pickle|seagrass|tall_seagrass|lily_pad)$|^(dead_)?(tube|brain|bubble|fire|horn)_coral(_fan|_wall_fan)?$/;
const TICKED = /^((weeping|twisting|cave)_vines|kelp)(_plant)?$|^chorus_(plant|flower)$|^(scaffolding|big_dripleaf_stem)$/;
/** торт, флаги, какао, колокол, подмостки, капельницы, трутовик, опавшая листва, крюк */
const NEEDS3 = /_door$|_banner$|(^|_)cake$|^(cocoa|bell|scaffolding|(big|small)_dripleaf|big_dripleaf_stem|leaf_litter|shelf_mushroom|tripwire_hook|cactus_flower|frogspawn)$/, LEAF_ON = /^(clay|moss_block|dirt|grass_block|podzol|coarse_dirt|mycelium|rooted_dirt|mud|muddy_mangrove_roots|farmland|big_dripleaf(_stem)?)$/;
/** isSolid по данным игры */
const hard = (s: string | undefined) => !!s && !!((info(s)?.flags ?? 0) & FLAG.solid);
/** подмостки: сколько до опоры (getDistance), 7 — не держатся */
export function reach(nb: (dx: number, dy: number, dz: number) => string | undefined): number {
  const of = (s: string | undefined) => /^minecraft:scaffolding\[.*distance=(\d)/.exec(s ?? '')?.[1], below = nb(0, -1, 0), own = of(below); if (!own && faceFull(below, 'up')) return 0;
  let n = own ? +own : 7; for (const [x, z] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const o = of(nb(x, 0, z)); if (o) n = Math.min(n, +o + 1); if (o && n === 1) break; } return n;
}
const SUBSTRATE = /^(dirt|coarse_dirt|rooted_dirt|mud|muddy_mangrove_roots|moss_block|pale_moss_block|grass_block|podzol|mycelium)$/; // тег substrate_overworld
const BAMBOO_ON = /^(sand|red_sand|suspicious_sand|gravel|suspicious_gravel|bamboo|bamboo_sapling)$/; // supports_bamboo (+ substrate)
export const MULTIFACE = /^(glow_lichen|sculk_vein|resin_clump)$/;
/** MultifaceBlock.canAttachTo: грань целая — у опоры или у столкновения (у листвы опоры нет, а столкновение полное) */
export const attaches = (s: string | undefined, face: string) => faceFull(s, face) || !!s && !!((info(s)?.flags ?? 0) & FLAG.collisionFull);
// капельник и серный шип (SpeleothemBlock): куда остриём и какой толщины
export const SPIKE = /^(pointed_dripstone|sulfur_spike)$/;
const tipOf = (s: string | undefined) => { const q = s && parse(s); return q && SPIKE.test(q.name) ? { name: q.name, tip: q.props.vertical_direction, size: q.props.thickness } : null; };
type Near = (dx: number, dy: number, dz: number) => string | undefined;
/** isValidSpeleothemPlacement: на целой грани или на таком же шипе */
export function spikeHolds(name: string, tip: string, nb: Near, y: number) { const s = nb(0, tip === 'up' ? -1 : 1, 0), q = tipOf(s); return tip === 'up' && y === 0 || faceFull(s, tip) || q?.name === name && q.tip === tip; }
/** calculateSpeleothemThickness: кончик, под ним — потоньше, основание — у опоры, между ними — середина; два острия навстречу — срастаются (merge) */
export function spike(name: string, tip: string, nb: Near, merge: boolean) {
  const d = tip === 'up' ? 1 : -1, front = tipOf(nb(0, d, 0)); if (front && front.tip !== tip && front.name === name) return merge || front.size === 'tip_merge' ? 'tip_merge' : 'tip';
  if (front?.tip !== tip) return 'tip'; if (front.size === 'tip' || front.size === 'tip_merge') return 'frustum'; return tipOf(nb(0, -d, 0))?.tip === tip ? 'middle' : 'base';
}
// свет для грибов (MushroomBlock: getRawBrightness < 13): светит сам блок (Blocks: lightLevel ≥ 13) или небо. Важно только «≥ 13» —
// значит, источник не дальше 2 клеток: проверяем соседей, а не считаем свет по всему миру
export function emits(state: string | undefined): number {
  if (!state) return 0; const g = info(state); if (g) return g.light & 15; /* getLightEmission — данные игры; правила ниже — для чужих блоков */ const { name: n, props: p } = parse(state), lit = p.lit === 'true';
  if (/^(lava|fire|glowstone|jack_o_lantern|lava_cauldron|end_portal|end_gateway|beacon|sea_lantern|conduit|shroomlight|(ochre|verdant|pearlescent)_froglight)$/.test(n) || isLantern(n) && !/^soul_/.test(n)) return 15;
  if (/^(redstone_lamp|campfire|(waxed_)?copper_bulb)$/.test(n)) return lit ? 15 : 0;
  if (/^(torch|wall_torch|copper_torch|copper_wall_torch|end_rod)$/.test(n)) return 14;
  if (/^(furnace|smoker|blast_furnace)$/.test(n)) return lit ? 13 : 0;
  if (/^cave_vines(_plant)?$/.test(n)) return p.berries === 'true' ? 14 : 0;
  if (n === 'sea_pickle') return p.waterlogged === 'true' ? 3 + 3 * +p.pickles : 0;
  if (n === 'respawn_anchor') return Math.floor(+p.charges / 4 * 15);
  if (n === 'light') return +p.level || 0;
  return 0;
}
const CLEAR = /glass|leaves|^ice$|slime_block|honey_block|barrier|spawner|copper_grate|mangrove_roots/; // целые, но свет пропускают
// свет — по данным игры (LightEngine): гасит getLightDampening (15 — не пропускает), небо идёт вниз без потерь через
// propagatesSkylightDown, иначе −max(1, гасит); грани (плита, ступенька) закрывают свет формой затенения (shapeOccludes)
export const damp = (state: string | undefined) => { if (!state) return 0; const g = info(state); return g ? g.light >> 4 : opaqueOld(state) ? 15 : dimsOld(state) ? 1 : 0; };
export const opaque = (state: string | undefined) => damp(state) >= 15;
const skyDown = (state: string | undefined) => { if (!state) return true; const g = info(state); return g ? !!(g.flags & FLAG.skylight) : !opaqueOld(state) && !dimsOld(state); };
const OPP: Record<string, string> = { up: 'down', down: 'up', north: 'south', south: 'north', west: 'east', east: 'west' };
/** грань dir формы затенения — только у блоков, что затеняют формой (LightEngine.isEmptyShape: canOcclude и useShapeForLightOcclusion — плиты, ступеньки…) */
const occFace = (state: string | undefined, dir: string) => { const g = state ? info(state) : null; if (!g || !(g.flags & FLAG.occlude) || !(g.flags & FLAG.lightShape)) return []; const v = FV[dir], ax = v.findIndex(c => c !== 0); return g.occlusion.filter(b => v[ax] > 0 ? b[ax + 3] >= .4999 : b[ax] <= -.4999); };
/** Shapes.faceShapeOccludes: две соприкасающиеся грани вместе закрывают всю сторону — свет не проходит */
export function occludes(from: string | undefined, to: string | undefined, dir: string) {
  const f = [...occFace(from, dir), ...occFace(to, OPP[dir])]; if (!f.length) return false;
  const ax = FV[dir].findIndex(c => c !== 0), u = (ax + 1) % 3, w = (ax + 2) % 3;
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const p = -.5 + (i + .5) / 16, q = -.5 + (j + .5) / 16; /* по пикселям: у тропинки щель в 1/16 */ if (!f.some(b => b[u] <= p && p <= b[u + 3] && b[w] <= q && q <= b[w + 3])) return false; }
  return true;
}
const opaqueOld = (state: string | undefined) => { if (!state) return false; const bs = shapeOf(state); if (CLEAR.test(parse(state).name)) return false; if (!bs) return !/^minecraft:(water|lava|air)\b/.test(state); // модель ещё не загружена — как целый (так же считает faceFull)
  return bs.some((b: number[]) => b[0] <= -.4999 && b[1] <= -.4999 && b[2] <= -.4999 && b[3] >= .4999 && b[4] >= .4999 && b[5] >= .4999); };
const dimsOld = (state: string | undefined) => !!state && (/^minecraft:(water|bubble_column)\b/.test(state) || /waterlogged=true|_leaves\b/.test(state)); // небо гасят на 1
/** свет в клетке (getRawBrightness без смены дня) не меньше need: с неба или от блока; top — до какой высоты есть блоки.
 *  Источник дальше 15 − need клеток не дотянется — смотрим только эту окрестность (свет обходит непрозрачные блоки) */
const DIR6: Record<string, string> = { '1,0,0': 'east', '-1,0,0': 'west', '0,1,0': 'up', '0,-1,0': 'down', '0,0,1': 'south', '0,0,-1': 'north' };
/** SpreadingSnowyBlock.canStayAlive: над дёрном или мицелием светло — не вода и не то, что закрывает его верх или совсем не пускает свет; один слой снега — можно */
export const airy = (over: string | undefined) => !over || /^minecraft:snow\[layers=1\]/.test(over) || !((fluidOf(over)?.a ?? 0) >= 8) && !opaque(over) && !occludes(over, 'minecraft:grass_block[snowy=false]', 'down');
export function bright(nb: (dx: number, dy: number, dz: number) => string | undefined, y: number, top: number, need = 13, skyOn = true) { // skyOn: false — только свет блоков (LightLayer.BLOCK)
  const sky = (dx: number, dy: number, dz: number) => { if (!skyOn) return 0; let l = 15, below = nb(dx, dy, dz); for (let h = dy + 1; y + h <= top; h++) { const a = nb(dx, h, dz); if (opaque(a) || occludes(a, below, 'down')) return 0; if (!skyDown(a)) l -= Math.max(1, damp(a)); if (l <= 0) return 0; below = a; } return l; };
  const seen = new Set(['0,0,0']); let front = [[0, 0, 0]];
  for (let d = 0; d <= 15 - need && front.length; d++) {
    const next: number[][] = [];
    for (const [x, yy, z] of front) {
      if (emits(nb(x, yy, z)) - d >= need || sky(x, yy, z) - d >= need) return true;
      for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const q = [x + a, yy + b, z + c], k = q.join(); if (seen.has(k) || y + q[1] < 0) continue; /* под полом сцены света нет: пол — не пустота (иначе свет заходит в коробку снизу через дыру в полу) */ seen.add(k); const st = nb(q[0], q[1], q[2]); if ((!opaque(st) || emits(st)) && !occludes(nb(x, yy, z), st, DIR6[a + ',' + b + ',' + c])) next.push(q); }
    }
    front = next;
  }
  return false;
}
/**
 * блок после обновления соседей (updateShape): то же состояние, другое (у лиан и лишайника отпадают грани без опоры) или null — ломается.
 * Лианы (VineBlock): грань держится за целую грань соседа, боковая — ещё и за такую же лиану сверху; верх — за блок сверху; граней нет — ломается.
 * Лишайник, жилка скалка, смола (MultifaceBlock): грань без целой грани соседа отпадает
 */
export function settle(state: string, nb: (dx: number, dy: number, dz: number) => string | undefined, y: number, top = y + 64): string | null {
  const { name: n, props: p } = parse(state), at = (d: string) => nb(FV[d][0], FV[d][1], FV[d][2]);
  if (n === 'nether_portal') return holds(nb, p.axis) ? state : null; // рамка цела; поставить портал сам по себе можно — рассыплется, когда рядом что-то сменится
  if (n === 'vine') {
    const q = { ...p }; if (q.up === 'true') q.up = String(attaches(at('up'), 'up')); // так в коде игры: isAcceptableNeighbour(сверху, DOWN) — грань, обращённая вверх
    const above = at('up'), ap = above && parse(above).name === 'vine' ? parse(above).props : null;
    for (const d of ['north', 'south', 'west', 'east']) if (q[d] === 'true') q[d] = String(attaches(at(d), OPPD[d]) || ap?.[d] === 'true');
    return ['up', 'north', 'south', 'west', 'east'].some(d => q[d] === 'true') ? str(n, q) : null;
  }
  if (MULTIFACE.test(n)) {
    const q = { ...p }; let any = false;
    for (const d of ['north', 'south', 'west', 'east', 'up', 'down']) if (q[d] === 'true') { if (d === 'down' && y === 0 || attaches(at(d), OPPD[d])) any = true; else q[d] = 'false'; }
    return any ? str(n, q) : null;
  }
  // толщина — по соседям сверху и снизу; без опоры ломается и падает своим тиком (block/spike.ts)
  // лозы, ламинария и хорус ломаются своим тиком, по блоку (block/vines.ts, block/chorus.ts)
  if (TICKED.test(n)) return state;
  if (SPIKE.test(n)) return spikeHolds(n, p.vertical_direction, nb, y) ? str(n, { ...p, thickness: spike(n, p.vertical_direction, nb, p.thickness === 'tip_merge') }) : state;
  return survives(state, nb, y, top) ? state : null;
}
const needC = new Map<string, boolean>();
/** у блока есть правило опоры (быстро, по имени — для больших правок) */
export function needsSupport(state: string) { let r = needC.get(state); if (r === undefined) { const n = parse(state).name; r = NEEDS.test(n) && n !== 'sea_lantern' && n !== 'jack_o_lantern' || NEEDS2.test(n) || n === 'nether_portal' || NEEDS3.test(n) || SPIKE.test(n) || PLANT.test(n) || CROP.test(n); needC.set(state, r); } return r; }
/** опавшие листья и низкая трава — четыре пятых всех вопросов об опоре при создании мира: им нужен только блок снизу, остальные правила для них не перебираем */
export const LITTER = new Set(['leaf_litter', 'short_grass']);
export const lies = (n: string, below: string | undefined, y = 1) => n === 'leaf_litter' ? floorOk(n, y) || faceFull(below, 'up') : !!below && DIRT.test(peek(below).name);
/** блок держится на месте (nb(dx,dy,dz) — соседи; y — высота: 0 — на полу сцены). Блоки без такого правила — всегда да */
export function survives(state: string, nb: (dx: number, dy: number, dz: number) => string | undefined, y: number, topY = y + 64): boolean {
  const { name: n, props: p } = peek(state); if (LITTER.has(n)) return lies(n, nb(0, -1, 0), y); const at = (d: string) => nb(FV[d][0], FV[d][1], FV[d][2]);
  const floor = floorOk(n, y), below = at('down'), bn = below ? peek(below).name : '', top = () => floor || faceFull(below, 'up');
  if (isLantern(n)) return p.hanging === 'true' ? centerSupport(at('up'), 'down') : floor || centerSupport(below, 'up');
  if (/^(torch|soul_torch|redstone_torch|copper_torch)$/.test(n)) return floor || centerSupport(below, 'up'); // TorchBlock: середина верха
  if (/_wall_torch$|^wall_torch$/.test(n)) return faceFull(at(OPPD[p.facing]), p.facing); // WallTorchBlock: целая грань стены
  if (/_button$|^lever$/.test(n)) { const d = p.face === 'floor' ? 'down' : p.face === 'ceiling' ? 'up' : OPPD[p.facing]; return d === 'down' && floor || faceFull(at(d), OPPD[d]); }
  if (/_wall_banner$/.test(n)) return hard(at(OPPD[p.facing])); if (/_banner$|(^|_)cake$/.test(n)) return floor || hard(below); // BannerBlock, CakeBlock, CandleCakeBlock
  if (/_door$/.test(n)) return p.half === 'upper' ? !!below && bn === n && peek(below).props.half === 'lower' : top(); // DoorBlock
  if (n === 'cocoa') return /^minecraft:(stripped_)?jungle_(log|wood)\b/.test(at(p.facing) ?? '');
  if (n === 'bell') return p.attachment === 'double_wall' || (p.attachment === 'ceiling' ? centerSupport(at('up'), 'down') : p.attachment === 'floor' ? top() : faceFull(at(p.facing), OPPD[p.facing]));
  if (n === 'scaffolding') return floor || reach(nb) < 7;
  if (n === 'shelf_mushroom' || n === 'tripwire_hook') return faceFull(at(OPPD[p.facing]), p.facing);
  if (n === 'cactus_flower') return floor || /^(cactus|farmland)$/.test(bn) || centerSupport(below, 'up');
  if (n === 'big_dripleaf') return floor || LEAF_ON.test(bn); if (n === 'big_dripleaf_stem') return (floor || LEAF_ON.test(bn) && bn !== 'big_dripleaf') && /^minecraft:big_dripleaf/.test(at('up') ?? '');
  if (n === 'small_dripleaf') return p.half === 'upper' ? /^minecraft:small_dripleaf\[.*half=lower/.test(below ?? '') : floor || /^(clay|moss_block)$/.test(bn) || p.waterlogged === 'true' && DIRT.test(bn);
  if (n === 'ladder') return faceFull(at(OPPD[p.facing]), p.facing);
  if (/_wall_sign$/.test(n)) return solidB(at(OPPD[p.facing]));
  if (/_sign$/.test(n) && !/hanging/.test(n)) return floor || solidB(below);
  if (/_hanging_sign$/.test(n) && !/_wall_/.test(n)) return centerSupport(at('up'), 'down') || faceFull(at('up'), 'down');
  if (/(^|_)rail$/.test(n) || /^(repeater|comparator)$/.test(n)) return top(); // canSupportRigidBlock
  if (n === 'redstone_wire') return top() || bn === 'hopper';
  if (/_pressure_plate$/.test(n)) return floor || faceFull(below, 'up') || centerSupport(below, 'up');
  if (/_carpet$/.test(n)) return floor || !!below; // ковёр — на чём угодно
  if (n === 'vine') return settle(state, nb, y, topY) !== null; // VineBlock.canSurvive: хоть одна грань держится
  if (MULTIFACE.test(n)) return ['north', 'south', 'west', 'east', 'up', 'down'].filter(d => p[d] === 'true').every(d => d === 'down' && floor || attaches(at(d), OPPD[d])) && ['north', 'south', 'west', 'east', 'up', 'down'].some(d => p[d] === 'true');
  if (/amethyst_(bud|cluster)$/.test(n)) return p.facing === 'up' && floor || faceFull(at(OPPD[p.facing]), p.facing); // AmethystClusterBlock
  if (n === 'chorus_plant' || n === 'chorus_flower') return chorusHolds(n, nb);
  if (n === 'hanging_roots') return faceFull(at('up'), 'down');
  if (n === 'pale_hanging_moss') { const a = at('up'); return faceFull(a, 'down') || !!a && peek(a).name === n; }
  if (n === 'spore_blossom') return centerSupport(at('up'), 'down');
  { const g = /^(weeping|twisting|cave)_vines(_plant)?$|^kelp(_plant)?$/.exec(n); if (g) { // GrowingPlantBlock: на своём стебле или на целой грани (ламинария — не на магме)
    const up = /^(twisting|kelp)/.test(n), d = up ? 'down' : 'up', a = at(d), an = a ? peek(a).name : '', fam = n.replace(/_plant$/, '');
    if (fam === 'kelp' && an === 'magma_block') return false;
    return up && floor || an === fam || an === fam + '_plant' || faceFull(a, up ? 'up' : 'down'); } }
  if (n === 'bamboo' || n === 'bamboo_sapling') return floor || BAMBOO_ON.test(bn) || SUBSTRATE.test(bn);
  if (/coral_wall_fan$/.test(n)) return faceFull(at(OPPD[p.facing]), p.facing); // BaseCoralWallFanBlock
  if (/coral(_fan)?$/.test(n)) return top(); // BaseCoralPlantTypeBlock: целый верх снизу
  if (n === 'red_mushroom' || n === 'brown_mushroom') return /^(mycelium|podzol|crimson_nylium|warped_nylium)$/.test(bn) || !bright(nb, y, topY) && (floor || opaque(below)); // MushroomBlock: при свете < 13 на целом непрозрачном
  if (n === 'snow') { if (floor) return true; if (/^(ice|packed_ice|barrier)$/.test(bn)) return false; if (/^(honey_block|soul_sand|mud)$/.test(bn)) return true; // SnowLayerBlock
    return bn === 'snow' ? peek(below!).props.layers === '8' : attaches(below, 'up'); } // по столкновению: на листве снег лежит
  if (n === 'mangrove_propagule') return p.hanging === 'true' ? peek(at('up') || 'minecraft:air').name === 'mangrove_leaves' : floor || DIRT.test(bn) || bn === 'clay';
  if (n === 'lily_pad' || n === 'frogspawn') return fluidOf(below)?.t === 'water' || n === 'lily_pad' && /^(ice|frosted_ice)$/.test(bn); // LilyPadBlock, FrogspawnBlock.mayPlaceOn
  if (n === 'azalea' || n === 'flowering_azalea') return floor || DIRT.test(bn) || bn === 'clay'; // supports_azalea
  if (n === 'sea_pickle') return floor || !!below && (shapeOf(below) ?? [[0, 0, 0, 0, .5, 0]]).some((b: number[]) => b[4] >= .4999); // верх коробки — у самого верха клетки
  if (n === 'seagrass' || n === 'tall_seagrass' && p.half !== 'upper') return floor || faceFull(below, 'up') && bn !== 'magma_block';
  if (n === 'tall_seagrass') return !!below && bn === n && peek(below).props.half === 'lower';
  if (p.half === 'upper' && (PLANT.test(n) || n === 'pitcher_crop')) return !!below && peek(below).name === n && peek(below).props.half === 'lower'; // верх высокого растения — на своём низе
  if (CROP.test(n)) return floor || bn === 'farmland';
  if (PLANT.test(n)) return floor || DIRT.test(bn) || n === 'wither_rose' && /^(netherrack|soul_sand|soul_soil)$/.test(bn);
  if (/^(dead_bush|short_dry_grass|tall_dry_grass)$/.test(n)) return floor || DIRT.test(bn) || SANDY.test(bn);
  if (n === 'nether_wart') return floor || bn === 'soul_sand';
  if (/^(crimson|warped)_(fungus|roots)$|^nether_sprouts$/.test(n)) return floor || /nylium$|^soul_soil$/.test(bn) || DIRT.test(bn);
  if (n === 'sugar_cane') { if (floor || bn === 'sugar_cane') return true; if (!DIRT.test(bn) && !SANDY.test(bn)) return false; // у воды
    return ['north', 'south', 'west', 'east'].some(d => { const w = nb(FV[d][0], -1, FV[d][2]); return !!w && (/^minecraft:frosted_ice\b/.test(w) || fluidOf(w)?.t === 'water'); }); }
  if (n === 'cactus') return (floor || /^(cactus|sand|red_sand|suspicious_sand)$/.test(bn)) && ['north', 'south', 'west', 'east'].every(d => { const o = at(d); return !o || !solidB(o) || /^minecraft:(water|lava)\b/.test(o); });
  return true;
}

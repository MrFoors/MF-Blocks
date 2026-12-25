// Таблица «климат → биом» обычного мира (OverworldBiomeBuilder): собирается по правилам, а не хранится — её сумма сверена с игрой (tests/worldgen-climate.test.ts).
// Устройство: суша делится по «странности» на 13 полос (долина — низ — середина — верх — пик и обратно), в каждой полосе — по удалённости от моря и по эрозии.
// Числа — целые, ×10000, как в Climate.quantizeCoord.

/** строка: [t0, t1, h0, h1, c0, c1, e0, e1, d0, d1, w0, w1, смещение (всегда 0), номер биома] */
export type Row = number[];
type Span = readonly [number, number];
const q = (v: number) => Math.trunc(Math.fround(Math.fround(v) * 10000)), span = (a: number, b: number): Span => [q(a), q(b)], cuts = (v: number[]) => v.slice(1).map((b, i) => span(v[i], b));
const join = (a: Span, b: Span): Span => [a[0], b[1]];
const ALL = span(-1, 1), T = cuts([-1, -.45, -.15, .2, .55, 1]), H = cuts([-1, -.35, -.1, .1, .3, 1]), E = cuts([-1, -.78, -.375, -.2225, .05, .45, .55, 1]);
/** берег, у берега, в глубине, далеко от моря */
const C = cuts([-.19, -.11, .03, .3, 1]);

// по температуре (строки) и влажности (столбцы); «-» — особого варианта нет
const grid = (s: string) => s.trim().split('\n').map(l => l.trim().split(/\s+/).map(v => v === '-' ? null : v));
const MIDDLE = grid(`
  snowy_plains  snowy_plains snowy_plains snowy_taiga  taiga
  plains        plains       forest       taiga        old_growth_spruce_taiga
  flower_forest plains       forest       birch_forest dark_forest
  savanna       savanna      forest       jungle       jungle
  desert        desert       desert       desert       desert`);
const MIDDLE_ODD = grid(`
  ice_spikes       - snowy_taiga -                       -
  dappled_forest   - -           -                       old_growth_pine_taiga
  sunflower_plains - -           old_growth_birch_forest -
  -                - plains      sparse_jungle           bamboo_jungle
  -                - -           -                       -`);
const PLATEAU = grid(`
  snowy_plains    snowy_plains    snowy_plains snowy_taiga     snowy_taiga
  meadow          meadow          forest       taiga           old_growth_spruce_taiga
  meadow          meadow          meadow       meadow          pale_garden
  savanna_plateau savanna_plateau forest       forest          jungle
  badlands        badlands        badlands     wooded_badlands wooded_badlands`);
const PLATEAU_ODD = grid(`
  ice_spikes      -               -      -            -
  cherry_grove    -               meadow meadow       old_growth_pine_taiga
  cherry_grove    cherry_grove    forest birch_forest -
  -               -               -      -            -
  eroded_badlands eroded_badlands -      -            -`);
const OCEAN = ['frozen_ocean', 'cold_ocean', 'ocean', 'lukewarm_ocean', 'warm_ocean'], DEEP = ['deep_frozen_ocean', 'deep_cold_ocean', 'deep_ocean', 'deep_lukewarm_ocean', 'warm_ocean'];

/** t и h — номера полос температуры и влажности, odd — «странность» выше нуля: берутся особые варианты */
type Pick = (t: number, h: number, odd: boolean) => string;
const middle: Pick = (t, h, odd) => (odd && MIDDLE_ODD[t][h]) || MIDDLE[t][h]!, plateau: Pick = (t, h, odd) => (odd && PLATEAU_ODD[t][h]) || PLATEAU[t][h]!;
const badlands: Pick = (_t, h, odd) => h > 2 ? 'wooded_badlands' : h < 2 && odd ? 'eroded_badlands' : 'badlands';
/** жарко — бедленд */ const hot: Pick = (t, h, odd) => t === 4 ? badlands(t, h, odd) : middle(t, h, odd);
const slope: Pick = (t, h, odd) => t > 2 ? plateau(t, h, odd) : h < 2 ? 'snowy_slopes' : 'grove';
/** жарко — бедленд, морозно — склон */ const edge: Pick = (t, h, odd) => t ? hot(t, h, odd) : slope(t, h, odd);
const peak: Pick = (t, h, odd) => t < 3 ? odd ? 'frozen_peaks' : 'jagged_peaks' : t === 3 ? 'stony_peaks' : badlands(t, h, odd);
const beach: Pick = t => t === 0 ? 'snowy_beach' : t === 4 ? 'desert' : 'beach', shore: Pick = (t, h, odd) => (odd ? middle : beach)(t, h, odd);
const windswept: Pick = (t, h, odd) => t > 2 ? middle(t, h, odd) : h > 2 ? 'windswept_forest' : h < 2 && t < 2 ? 'windswept_gravelly_hills' : 'windswept_hills';
/** в тёплых и не самых влажных местах — обдуваемая саванна */ const gusty = (p: Pick): Pick => (t, h, odd) => odd && t > 1 && h < 4 ? 'windswept_savanna' : p(t, h, odd);
const far: Pick = (t, h, odd) => (t ? plateau : slope)(t, h, odd);

/** правило полосы: удалённость от–до, эрозия от–до, что выбрать, только ли в мороз */
type Rule = [string, string, Pick, cold?: boolean];
const PEAK: Rule[] = [['03', '0', peak], ['01', '1', edge], ['23', '1', peak], ['01', '23', middle], ['23', '2', plateau], ['2', '3', hot], ['3', '3', plateau], ['03', '4', middle], ['01', '5', gusty(windswept)], ['23', '5', windswept], ['03', '6', middle]];
const HIGH: Rule[] = [['0', '01', middle], ['1', '0', slope], ['23', '0', peak], ['1', '1', edge], ['23', '1', slope], ['01', '23', middle], ['23', '2', plateau], ['2', '3', hot], ['3', '3', plateau], ['03', '4', middle], ['01', '5', gusty(middle)], ['23', '5', windswept], ['03', '6', middle]];
const MID = (odd: boolean): Rule[] => [['13', '0', slope], ['12', '1', edge], ['3', '1', far], ['1', '2', middle], ['2', '2', hot], ['3', '2', plateau], ['01', '3', middle], ['23', '3', hot], ...(odd ? [['03', '4', middle]] : [['0', '4', beach], ['13', '4', middle]]) as Rule[],
  ['0', '5', gusty(shore)], ['1', '5', gusty(middle)], ['23', '5', windswept], ['0', '6', shore], ['13', '6', middle, true]];
const LOW: Rule[] = [['1', '01', hot], ['23', '01', edge], ['1', '23', middle], ['23', '23', hot], ['0', '34', beach], ['13', '4', middle], ['0', '5', gusty(shore)], ['1', '5', gusty(middle)], ['23', '5', middle], ['0', '6', beach], ['13', '6', middle, true]];

/** вся таблица в порядке игры */
export function climateTable(): { biomes: string[], rows: Row[] } {
  const biomes: string[] = [], rows: Row[] = [], of = (l: Span[], s: string) => join(l[+s[0]], l[+s.at(-1)!]), WARM = join(T[1], T[4]);
  const put = (t: Span, h: Span, c: Span, e: Span, d: Span, w: Span, b: string) => { let n = biomes.indexOf(b); if (n < 0) n = biomes.push(b) - 1; rows.push([...t, ...h, ...c, ...e, ...d, ...w, 0, n]); };
  /** на поверхности: глубина 0 и 1 */ const land = (t: Span, h: Span, c: Span, e: Span, w: Span, b: string) => { put(t, h, c, e, span(0, 0), w, b); put(t, h, c, e, span(1, 1), w, b); };
  const each = (rules: Rule[], w: Span) => T.forEach((t, i) => H.forEach((h, j) => { for (const [c, e, p, cold] of rules) if (!cold || !i) land(t, h, of(C, c), of(E, e), w, p(i, j, w[1] >= 0)); }));
  const swamps = (w: Span) => { land(join(T[1], T[2]), ALL, of(C, '13'), E[6], w, 'swamp'); land(join(T[3], T[4]), ALL, of(C, '13'), E[6], w, 'mangrove_swamp'); };
  const river = (c: string, e: string, w: Span, stony = false) => { land(T[0], ALL, of(C, c), of(E, e), w, stony ? 'stony_shore' : 'frozen_river'); land(WARM, ALL, of(C, c), of(E, e), w, stony ? 'stony_shore' : 'river'); };

  land(ALL, ALL, span(-1.2, -1.05), ALL, ALL, 'mushroom_fields');
  T.forEach((t, i) => { land(t, ALL, span(-1.05, -.455), ALL, ALL, DEEP[i]); land(t, ALL, span(-.455, -.19), ALL, ALL, OCEAN[i]); });

  const [v, lo, mi, hi, pk, top] = [.05, .26666668, .4, .56666666, .7666667, .93333334];
  for (const [kind, a, b] of [['mid', -1, -top], ['high', -top, -pk], ['peak', -pk, -hi], ['high', -hi, -mi], ['mid', -mi, -lo], ['low', -lo, -v], ['valley', -v, v], ['low', v, lo], ['mid', lo, mi], ['high', mi, hi], ['peak', hi, pk], ['high', pk, top], ['mid', top, 1]] as const) {
    const w = span(a, b), odd = w[1] >= 0;
    if (kind === 'peak') each(PEAK, w); else if (kind === 'high') each(HIGH, w);
    else if (kind === 'valley') { river('0', '01', w, !odd); river('1', '01', w); river('03', '25', w); river('0', '6', w); swamps(w); land(T[0], ALL, of(C, '13'), E[6], w, 'frozen_river'); each([['23', '01', hot]], w); }
    else { land(ALL, ALL, C[0], of(E, '02'), w, 'stony_shore'); swamps(w); each(kind === 'mid' ? MID(odd) : LOW, w); }
  }

  const cave = span(.2, .9); put(ALL, ALL, span(.8, 1), ALL, cave, ALL, 'dripstone_caves'); put(ALL, span(.7, 1), ALL, ALL, cave, ALL, 'lush_caves');
  put(ALL, ALL, span(-.19, .55), of(E, '56'), cave, span(-1.1, -.85), 'sulfur_caves'); put(ALL, ALL, ALL, of(E, '01'), span(1.1, 1.1), ALL, 'deep_dark');
  return { biomes, rows };
}

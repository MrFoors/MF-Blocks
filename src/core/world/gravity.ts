// Сыпучие блоки (FallingBlock): песок, красный песок, гравий, сухой бетон, наковальни, яйцо дракона — и что под ними «свободно»:
// воздух, вода, лава, огонь и то, что заменяется (трава, лозы…). Проверка: npm test (tests/gravity.test.ts).

const NM = new Map<string, string>();
const nm = (s: string | undefined) => { if (!s) return ''; let n = NM.get(s); if (n === undefined) { n = s.replace('minecraft:', '').split('[')[0]; if (NM.size > 100000) NM.clear(); NM.set(s, n); } return n; }; // один раз на строку
export const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|[a-z_]+_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg)$/;
const FREE = /^(air|cave_air|void_air|water|lava|fire|soul_fire|bubble_column|short_grass|grass|tall_grass|fern|large_fern|dead_bush|bush|red_shrub|leaf_litter|resin_clump|short_dry_grass|tall_dry_grass|seagrass|tall_seagrass|vine|glow_lichen|crimson_roots|warped_roots|nether_sprouts|hanging_roots|structure_void|light)$/;
const FA = new Map<string, boolean>(), FR = new Map<string, boolean>(); // один раз на строку состояния
export const falls = (s: string | undefined) => { if (!s) return false; let v = FA.get(s); if (v === undefined) { v = FALLS.test(nm(s)); FA.set(s, v); } return v; };
export const free = (s: string | undefined) => { if (!s) return true; let v = FR.get(s); if (v === undefined) { v = FREE.test(nm(s)) || (nm(s) === 'snow' && /layers=1\b/.test(s)); FR.set(s, v); } return v; };

// Падение — сущностями, как в игре: core/entity/falling.ts (Э7). Здесь — что падает и что «свободно» (для клиента и опоры)

// Рассадники испытаний и хранилища: настройки и таблицы вещей — из открытых данных игры (оттуда же, откуда их берёт сайт) → src/core/world/gen/trials.ts.
// Запуск: node tools/trials.ts
import { writeFileSync } from 'node:fs';
const BASE = 'https://raw.githubusercontent.com/misode/mcmeta/26.3-data/data/minecraft/', get = async (p: string) => { const r = await fetch(BASE + p + '.json'); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json() as Promise<any>; };
const bare = (v: any): any => typeof v === 'string' ? v.replace(/^(#?)minecraft:/, '$1') : Array.isArray(v) ? v.map(bare) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'random_sequence').map(([k, q]) => [bare(k), k === 'components' ? q : bare(q)])) : v;
const KINDS = ['breeze', 'melee/husk', 'melee/spider', 'melee/zombie', 'ranged/poison_skeleton', 'ranged/skeleton', 'ranged/stray', 'slow_ranged/poison_skeleton', 'slow_ranged/skeleton', 'slow_ranged/stray', 'small_melee/baby_zombie', 'small_melee/cave_spider', 'small_melee/silverfish', 'small_melee/slime'];
const configs: Record<string, any> = {}; for (const k of KINDS) for (const o of ['normal', 'ominous']) configs[`trial_chamber/${k}/${o}`] = bare(await get(`trial_spawner/trial_chamber/${k}/${o}`));
const tables: Record<string, any> = {}, take = async (n: string) => { if (tables[n]) return; const t = tables[n] = bare(await get('loot_table/' + n)); const go = async (v: any): Promise<void> => { if (Array.isArray(v)) { for (const q of v) await go(q); return; } if (!v || typeof v !== 'object') return; if (v.type === 'loot_table' && typeof v.value === 'string') await take(v.value); for (const q of Object.values(v)) await go(q); }; await go(t); };
for (const n of ['spawners/trial_chamber/consumables', 'spawners/trial_chamber/key', 'spawners/ominous/trial_chamber/consumables', 'spawners/ominous/trial_chamber/key', 'spawners/trial_chamber/items_to_drop_when_ominous', 'equipment/trial_chamber_melee', 'equipment/trial_chamber_ranged', 'chests/trial_chambers/reward', 'chests/trial_chambers/reward_ominous']) await take(n);
writeFileSync(new URL('../src/core/world/gen/trials.ts', import.meta.url), `// Сгенерировано tools/trials.ts из данных игры 26.3 — не править руками.
/** настройки рассадников испытаний (trial_spawner/*.json) */
export const CONFIGS: Record<string, any> = ${JSON.stringify(configs)};
/** таблицы вещей: награды рассадника и хранилища, снаряжение мобов, что падает в зловещем испытании */
export const TABLES: Record<string, any> = ${JSON.stringify(tables)};
`);

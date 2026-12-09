// Проверка: npm test — сыпучие блоки (песок, гравий, сухой бетон…) как в Minecraft
import { falls, free } from '../src/core/world/gravity.ts';

const fail = (...m) => { console.error('FAIL', ...m); process.exit(1); };
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(what, JSON.stringify(a), '≠', JSON.stringify(b)); };

eq([falls('minecraft:sand'), falls('minecraft:stone'), falls('minecraft:red_concrete_powder'), falls('minecraft:anvil[facing=north]')], [true, false, true, true], 'что падает');
eq([free(undefined), free('minecraft:water[level=0]'), free('minecraft:short_grass'), free('minecraft:torch'), free('minecraft:oak_slab[type=bottom]')], [true, true, true, false, false], 'что свободно');

// само падение — сущностями (core/entity/falling.ts), сверяется сценами из игры: falling-blocks, falling-blocks-2, sand-fall

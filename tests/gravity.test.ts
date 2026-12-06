// Проверка: npm test — сыпучие блоки (песок, гравий, сухой бетон…) как в Minecraft
import { settle, falls, free } from '../src/core/world/gravity.ts';

const fail = (...m) => { console.error('FAIL', ...m); process.exit(1); };
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(what, JSON.stringify(a), '≠', JSON.stringify(b)); };
// мир — словарь; правка — поменяли клетки keys; ответ — каким стал мир
function run(w: Record<string, string>, keys: string[]) {
  const { set, moves } = settle((x, y, z) => w[x + ',' + y + ',' + z], keys);
  const out = { ...w }; for (const [k, v] of set) if (v) out[k] = v; else delete out[k];
  return { out, moves };
}
const S = 'minecraft:sand';

eq([falls(S), falls('minecraft:stone'), falls('minecraft:red_concrete_powder'), falls('minecraft:anvil[facing=north]')], [true, false, true, true], 'что падает');
eq([free(undefined), free('minecraft:water[level=0]'), free('minecraft:short_grass'), free('minecraft:torch'), free('minecraft:oak_slab[type=bottom]')], [true, true, true, false, false], 'что свободно');

// поставил песок в воздухе — упал на пол (y=0)
eq(run({ '0,5,0': S }, ['0,5,0']).out, { '0,0,0': S }, 'на пол');
// на камень
eq(run({ '0,1,0': 'minecraft:stone', '0,5,0': S }, ['0,5,0']).out, { '0,1,0': 'minecraft:stone', '0,2,0': S }, 'на камень');
// сломал камень под столбом песка — упал весь столб, по порядку
const col = run({ '0,3,0': S, '0,4,0': 'minecraft:gravel', '0,5,0': S }, ['0,2,0']);
eq(col.out, { '0,0,0': S, '0,1,0': 'minecraft:gravel', '0,2,0': S }, 'столб');
eq(col.moves.length, 3, 'столб: три падения');
// на факеле и полублоке стоит (не падает)
eq(run({ '0,0,0': 'minecraft:torch', '0,1,0': S }, ['0,1,0']).moves.length, 0, 'на факеле стоит');
// траву заменяет
eq(run({ '0,0,0': 'minecraft:short_grass', '0,3,0': S }, ['0,3,0']).out, { '0,0,0': S }, 'трава заменилась');
// камень не падает
eq(run({ '0,3,0': 'minecraft:stone' }, ['0,3,0']).moves.length, 0, 'камень висит');
// сухой бетон: падает в воду — останавливается в первой воде и застывает
eq(run({ '0,0,0': 'minecraft:water[level=0]', '0,1,0': 'minecraft:water[level=0]', '0,4,0': 'minecraft:red_concrete_powder' }, ['0,4,0']).out,
  { '0,0,0': 'minecraft:water[level=0]', '0,1,0': 'minecraft:red_concrete' }, 'бетон в воде');
// поставил рядом с водой — застыл на месте
eq(run({ '0,0,0': 'minecraft:stone', '1,1,0': 'minecraft:water[level=0]', '0,1,0': 'minecraft:blue_concrete_powder' }, ['0,1,0']).out['0,1,0'], 'minecraft:blue_concrete', 'бетон у воды');
console.log('gravity ok');

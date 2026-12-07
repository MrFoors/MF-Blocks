// Проверка: npm test — деревья из саженцев как в игре (26.3: TreeGrower, TreeFeature, TreeFeatures).
import assert from 'node:assert/strict';
import { growTree } from '../src/core/world/trees.ts';

let seed = 99; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const ground = () => { const w = new Map<string, string>(); for (let x = -10; x <= 10; x++) for (let z = -10; z <= 10; z++) w.set(`${x},0,${z}`, 'minecraft:grass_block[snowy=false]'); return w; };
for (const sp of ['oak', 'birch', 'spruce', 'jungle', 'acacia', 'cherry', 'poplar']) for (let i = 0; i < 20; i++) {
  const w = ground(); w.set('0,1,0', `minecraft:${sp}_sapling[stage=1]`);
  const r = growTree((x, y, z) => w.get(`${x},${y},${z}`), rnd, 0, 1, 0); assert.ok(r, sp + ' выросло');
  const vals = [...r.values()], log = sp === 'oak' ? 'oak_log' : sp + '_log';
  assert.match(r.get('0,1,0')!, new RegExp('^minecraft:' + log + '\\['), sp + ': ствол на месте саженца');
  assert.ok(vals.filter(v => v.includes('_leaves[')).length > 20, sp + ': есть крона');
  for (const v of vals) { const d = /distance=(\d)/.exec(v); if (d) assert.ok(+d[1] >= 1 && +d[1] <= 7); }
  assert.equal(r.get('0,0,0'), undefined, sp + ': трава под стволом остаётся (как в игре — земля не меняется)');
}
// мало места (блок над саженцем) — не растёт
{ const w = ground(); w.set('0,1,0', 'minecraft:birch_sapling[stage=1]'); w.set('0,4,0', 'minecraft:stone');
  assert.equal(growTree((x, y, z) => w.get(`${x},${y},${z}`), rnd, 0, 1, 0), null, 'камень над саженцем'); }
// на пашне — под стволом земля (SOIL_BENEATH_TREE)
{ const w = ground(); w.set('0,0,0', 'minecraft:farmland[moisture=0]'); w.set('0,1,0', 'minecraft:oak_sapling[stage=1]');
  assert.equal(growTree((x, y, z) => w.get(`${x},${y},${z}`), rnd, 0, 1, 0)!.get('0,0,0'), 'minecraft:dirt'); }
// большие из 4 саженцев: тёмный дуб один не растёт; квадрат 2×2 — растёт с любого угла, все 4 саженца уходят
{ const w = ground(); w.set('0,1,0', 'minecraft:dark_oak_sapling[stage=1]');
  assert.equal(growTree((x, y, z) => w.get(`${x},${y},${z}`), rnd, 0, 1, 0), null, 'один тёмный дуб не растёт'); }
for (const [sp, log] of [['dark_oak', 'dark_oak_log'], ['pale_oak', 'pale_oak_log'], ['spruce', 'spruce_log'], ['jungle', 'jungle_log']]) for (const [cx, cz] of [[0, 0], [1, 1]]) {
  const w = ground(); for (const [a, c] of [[0, 0], [1, 0], [0, 1], [1, 1]]) w.set(`${a},1,${c}`, `minecraft:${sp}_sapling[stage=1]`);
  const r = growTree((x, y, z) => w.get(`${x},${y},${z}`), rnd, cx, 1, cz); assert.ok(r, sp + ' 2×2 выросло');
  for (const k of ['0,1,0', '1,1,0', '0,1,1', '1,1,1']) assert.ok(r.get(k)?.startsWith('minecraft:' + log) || (r.has(k) && r.get(k) === ''), sp + ': саженец ' + k + ' убран или стал стволом');
  assert.ok([...r.values()].filter(v => v.startsWith('minecraft:' + log)).length > 20, sp + ': толстый ствол');
  if (sp === 'spruce') assert.ok([...r.values()].some(v => v.startsWith('minecraft:podzol')), 'подзол под большой елью');
  if (sp === 'jungle') assert.ok([...r.values()].some(v => v.startsWith('minecraft:vine')), 'лианы на больших джунглях');
}
// азалия (костной мукой) — дерево из дуба с листвой азалии, под ним корнистая земля
{ const w = ground(); w.set('0,1,0', 'minecraft:azalea'); const r = growTree((x, y, z) => w.get(`${x},${y},${z}`), rnd, 0, 1, 0)!;
  assert.equal(r.get('0,0,0'), 'minecraft:rooted_dirt'); assert.ok([...r.values()].some(v => /azalea_leaves/.test(v))); }
// мангровое из ростка: ствол поднят на корнях, корни мангра, иногда висящие ростки на листве
{ let grown = 0, props = 0;
  for (let i = 0; i < 30; i++) { const w = ground(); w.set('0,1,0', 'minecraft:mangrove_propagule[age=0,hanging=false,stage=1,waterlogged=false]');
    const r = growTree((x, y, z) => w.get(`${x},${y},${z}`), rnd, 0, 1, 0); if (!r) continue; grown++;
    const v = [...r.values()]; assert.ok(v.some(s => s.startsWith('minecraft:mangrove_roots')), 'корни'); assert.ok(v.filter(s => s.startsWith('minecraft:mangrove_log')).length >= 3, 'ствол');
    assert.ok(v.some(s => s.startsWith('minecraft:mangrove_leaves')), 'листва'); if (v.some(s => s.includes('hanging=true'))) props++; }
  assert.ok(grown >= 15, 'мангровое растёт: ' + grown); assert.ok(props >= 1, 'висящие ростки'); }
console.log('trees ok');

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
console.log('trees ok');

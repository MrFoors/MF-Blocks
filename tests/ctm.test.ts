import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matches, parseRule, pick } from '../src/engine/ctm.ts';

test('CTM: repeat — большая картинка по миру, random — варианты', () => {
  const rep = parseRule('method=repeat\nwidth=6\nheight=6\ntiles=1-36\nmatchTiles=grass_block_top\n', 'optifine/ctm/p/grass')!;
  assert.equal(rep.tiles.length, 36); assert.equal(rep.tiles[0], 'optifine/ctm/p/grass/1');
  assert.ok(matches(rep, 'block/grass_block_top', 'grass_block', {}, 'up'));
  assert.equal(pick(rep, 0, 0, 0, 'up'), 0); assert.equal(pick(rep, 7, 0, 1, 'up'), 7); assert.equal(pick(rep, -1, 0, 0, 'up'), 5); // x=-1 — последний столбец
  const rnd = parseRule('method=random\ntiles=<default> 2-4\nmatchBlocks=minecraft:stone:snowy=true\nfaces=top', 'optifine/ctm/p/stone')!;
  assert.deepEqual(rnd.tiles, ['<default>', 'optifine/ctm/p/stone/2', 'optifine/ctm/p/stone/3', 'optifine/ctm/p/stone/4']);
  assert.ok(matches(rnd, 'block/stone', 'stone', { snowy: 'true' }, 'up'));
  assert.ok(!matches(rnd, 'block/stone', 'stone', { snowy: 'false' }, 'up'));
  assert.ok(!matches(rnd, 'block/stone', 'stone', { snowy: 'true' }, 'north'));
  const seen = new Set<number>(); for (let x = 0; x < 50; x++) { const i = pick(rnd, x, 3, 7, 'up'); assert.ok(i >= 0 && i < 4); seen.add(i); }
  assert.equal(seen.size, 4); // все варианты встречаются
  assert.equal(pick(rnd, 5, 3, 7, 'up'), pick(rnd, 5, 3, 7, 'up')); // одно место — один вариант
  assert.equal(parseRule('method=ctm\ntiles=0-46\nmatchTiles=glass', 'x'), null); // этап 1 — только random/repeat
});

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
  assert.equal(parseRule('method=ctm\ntiles=0-10\nmatchTiles=glass', 'x'), null); // ctm без 47 плиток — не применяем
  assert.equal(parseRule('method=compact\ntiles=0-4\nmatchTiles=glass', 'x'), null);
});

test('CTM: horizontal / vertical / ctm — по соседям', () => {
  const at = (set: string[]) => (dx: number, dy: number, dz: number) => set.includes(dx + ',' + dy + ',' + dz);
  const hz = parseRule('method=horizontal\ntiles=0-3\nmatchBlocks=bookshelf', 'd')!;
  assert.equal(pick(hz, 0, 0, 0, 'south', at([])), 3); // один
  assert.equal(pick(hz, 0, 0, 0, 'south', at(['-1,0,0'])), 2); // сосед слева (запад, если смотреть на юг)
  assert.equal(pick(hz, 0, 0, 0, 'south', at(['1,0,0'])), 0); // справа
  assert.equal(pick(hz, 0, 0, 0, 'south', at(['1,0,0', '-1,0,0'])), 1); // в середине
  assert.equal(pick(hz, 0, 0, 0, 'north', at(['1,0,0'])), 2); // с севера восток — слева
  const vt = parseRule('method=vertical\ntiles=0-3\nmatchBlocks=vine', 'd')!;
  assert.equal(pick(vt, 0, 0, 0, 'east', at(['0,1,0'])), 0); assert.equal(pick(vt, 0, 0, 0, 'east', at(['0,-1,0'])), 2);
  const ct = parseRule('method=ctm\ntiles=0-46\nmatchBlocks=glass', 'd')!;
  assert.equal(pick(ct, 0, 0, 0, 'south', at([])), 0); // одно стекло — рамка со всех сторон
  const all = at(['-1,0,0', '1,0,0', '0,1,0', '0,-1,0', '-1,1,0', '1,1,0', '-1,-1,0', '1,-1,0']);
  assert.equal(pick(ct, 0, 0, 0, 'south', all), 26); // в середине стены — без рамки
  assert.equal(pick(parseRule('method=fixed\ntiles=5\nmatchBlocks=ice', 'd')!, 3, 4, 5, 'up'), 0);
});

test('CTM: цепочка — matchTiles=./13.png рядом с .properties', () => {
  const r = parseRule('method=repeat\nwidth=2\nheight=1\ntiles=1 2\nmatchTiles=./13.png', 'optifine/ctm/p/bookshelf')!;
  assert.ok(matches(r, 'optifine/ctm/p/bookshelf/13', 'bookshelf', {}, 'north'));
  assert.ok(!matches(r, 'block/bookshelf', 'bookshelf', {}, 'north'));
});

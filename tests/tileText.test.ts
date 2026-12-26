// Созданный кусок → текст → кусок: земля и биомы те же, слои — снова числами подряд
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pack, unpack } from '../src/client/tileText.ts';
test('кусок после хранения такой же', () => {
  const t: any = { pal: ['', 'minecraft:stone'], data: [2, -1, [[-64, Uint16Array.from([4096, 1])], [5, Uint16Array.from([10, 0, 4086, 1])]]], bes: [], flow: [], area: { names: ['plains', 'desert'], ids: Uint8Array.from({ length: 512 }, (_, i) => i > 300 ? 1 : 0) } };
  assert.deepEqual(unpack(pack(t)), t);
});

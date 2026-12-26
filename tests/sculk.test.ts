// Скалк: список того, что превращается в скалк от катализатора, — тот же, что в файле игры (тег sculk_replaceable)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EATS } from '../src/core/world/block/entity/sculkCatalyst.ts';
import { gameFile } from './worldgenData.ts';

test('что превращается в скалк — как в игре', async t => {
  const tag = async (n: string): Promise<string[]> => (await Promise.all((await gameFile(`tags/block/${n}.json`)).values.map((v: string) => v[0] === '#' ? tag(v.slice(11)) : [v.slice(10)]))).flat();
  let l: string[]; try { l = await tag('sculk_replaceable'); } catch (e) { console.error(String(e)); return t.skip('нет сети'); } assert.deepEqual([...EATS].sort(), [...new Set(l)].sort());
});

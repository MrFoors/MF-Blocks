// Проверка: npm test — сообщения между редактором и ядром (src/server/protocol.ts) — простые данные:
// проходят в поток (structuredClone) и по сети (JSON) без потерь. Мир (World.dump) — тоже.
import assert from 'node:assert/strict';
import { plain, type Action, type Event } from '../src/server/protocol.ts';
import { World } from '../src/core/world/world.ts';

const w = new World(); w.set('0,0,0', 'minecraft:stone'); w.set('1,2,3', 'minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]');
const acts: Action[] = [
  { t: 'load', world: w.dump(), bes: [['0,1,0', { item: 'minecraft:poppy' }]], ents: [] },
  { t: 'edit', cells: [['0,1,0', 'minecraft:torch'], ['0,0,0', null]] },
  { t: 'edit', cells: [['5,0,5', 'minecraft:oak_fence']], raw: true },
  { t: 'apply', changes: [['e:7', null, JSON.stringify({ id: 7, type: 'painting' })]] },
  { t: 'undo' }, { t: 'redo' }, { t: 'flowDump' }, { t: 'drop', k: 5 }, { t: 'chunk', pal: ['', 'minecraft:stone'], data: w.dump().c[0] },
  { t: 'rules', rules: { flow: true, fire: false, gravity: true, redstone: true } },
];
const evs: Event[] = [
  { t: 'cells', cells: [['0,1,0', 'minecraft:torch'], ['0,0,0', null]] },
  { t: 'data', changes: [['b:0,1,0', null]] },
  { t: 'moves', moves: [{ from: [0, 5, 0], to: [0, 1, 0], state: 'minecraft:sand' }] },
  { t: 'hist', undo: 3, redo: 0 }, { t: 'busy', busy: true }, { t: 'flow', dump: [['0,1,0', 5]] },
];
for (const m of [...acts, ...evs]) {
  assert.ok(plain(m), 'не простые данные: ' + m.t);
  assert.deepEqual(structuredClone(m), m);
  assert.deepEqual(JSON.parse(JSON.stringify(m)), m);
}
// мир из сообщения — тот же мир
const w2 = new World(); w2.load(JSON.parse(JSON.stringify(acts[0])).world);
assert.equal(w2.get('1,2,3'), w.get('1,2,3')); assert.equal(w2.get('0,0,0'), 'minecraft:stone'); assert.equal(w2.size, 2);
// не данные — не пройдут
assert.ok(!plain({ t: 'x', f: () => 1 })); assert.ok(!plain({ a: new Map() })); assert.ok(!plain(NaN)); assert.ok(!plain(new Uint16Array(2)));
console.log('protocol ok');

// Блок-сущности дальше дальности симуляции не тикают (Level.tickBlockEntities, shouldTickBlocksAt), рядом — тикают; вернулся — снова тикают
import test from 'node:test'; import assert from 'node:assert/strict'; import { BlockEntities } from '../src/core/world/blockEntities.ts';
test('далеко — не тикает', () => {
  const S = 'minecraft:potent_sulfur[potent_sulfur_state=wet]', b = new BlockEntities({ get: () => S, data: () => undefined, time: () => 1 } as any); let edge = 80;
  b.far = x => x > edge; for (const x of [0, 1, 200]) b.sync(`${x},5,0`, S);
  const seen = () => { const l: number[] = []; for (const x of [0, 1, 200]) b.entry(`${x},5,0`)!.box = { tick: (_r, p) => { l.push(p.x); } } as any; b.tick(); return l; };
  assert.deepEqual(seen(), [0, 1]); edge = 300; assert.deepEqual(seen(), [0, 1, 200]); b.sync('1,5,0', null); b.far = undefined; const l: number[] = []; for (const x of [0, 200]) b.entry(`${x},5,0`)!.box = { tick: (_r, p) => { l.push(p.x); } } as any; b.tick(); assert.deepEqual(l, [0, 200]);
});

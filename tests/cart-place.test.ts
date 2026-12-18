// Игрок ставит вагонетку (MinecartItem.useOn): только на рельс — над серединой клетки на 0.0625, на склоне ещё на 0.5; не рельс — ничего. Проверка: npm test
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { World } from '../src/core/world/world.ts';

const core = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: () => .5 }, () => {});
const w = new World();
for (let x = -2; x <= 4; x++) w.set(`${x},-1,0`, 'minecraft:stone');
w.set('0,0,0', 'minecraft:rail[shape=east_west,waterlogged=false]');
w.set('2,0,0', 'minecraft:powered_rail[powered=false,shape=ascending_east,waterlogged=false]');
w.set('-2,0,0', 'minecraft:stone');
core.handle({ t: 'load', world: w.dump() } as any); core.stop();
const carts = () => core.sim.filter(e => e.kind === 'minecart' && !e.removed) as any[];
core.handle({ t: 'cart', k: '-2,0,0', what: 'minecart' });
assert.equal(carts().length, 0, 'на камень — не ставится');
core.handle({ t: 'cart', k: '0,0,0', what: 'chest_minecart' });
assert.equal(carts().length, 1, 'на рельс — встала');
assert.deepEqual([carts()[0].x, carts()[0].y, carts()[0].z, carts()[0].type], [.5, .0625, .5, 'chest_minecart'], 'над серединой, +0.0625');
core.handle({ t: 'cart', k: '2,0,0', what: 'minecart' });
assert.equal(carts()[1].y, .5625, 'на склоне — ещё +0.5');
core.stop(); console.log('ok — вагонетка на рельс'); process.exit(0); // load запускает часы ядра

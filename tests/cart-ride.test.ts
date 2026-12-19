// Езда в вагонетке (Minecart.interact, AbstractMinecart.getDismountLocationForPassenger): садится только в обычную; слезает сбоку от направления
// движения (справа, потом слева…), стена — на другую сторону, со всех сторон стены — на крышу; вагонетку сломали — слезает на месте. Проверка: npm test
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { World } from '../src/core/world/world.ts';

const sent: any[] = [];
const core = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: () => .5 }, m => sent.push(m));
const w = new World();
for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) w.set(`${x},-1,${z}`, 'minecraft:stone');
w.set('0,0,0', 'minecraft:rail[shape=north_south,waterlogged=false]');
core.handle({ t: 'load', world: w.dump() } as any); core.stop();
core.handle({ t: 'player', box: [1.2, 0, 1.2, 1.8, 1.8, 1.8] });
core.handle({ t: 'cart', k: '0,0,0', what: 'minecart' });
const cart = core.sim.find(e => e.kind === 'minecart') as any;
const tp = () => sent.filter(m => m.t === 'teleport').pop()?.pos;
core.handle({ t: 'ride', id: cart.id, yaw: 0 }); assert.ok(cart.rider, 'сел');
sent.length = 0; core.handle({ t: 'dismount' }); assert.equal(cart.rider, undefined, 'слез');
// стоит, поворот 0 (юг) → направление движения — запад (getMotionDirection: по часовой), справа от него — север
assert.deepEqual(tp(), [.5, 0, -.5], 'справа от хода — с севера');
core.handle({ t: 'apply', changes: [['0,0,-1', null, 'minecraft:stone'], ['0,1,-1', null, 'minecraft:stone']] });
core.handle({ t: 'ride', id: cart.id, yaw: 0 }); sent.length = 0; core.handle({ t: 'dismount' });
assert.deepEqual(tp(), [.5, 0, 1.5], 'стена — на другую сторону (юг)');
// со всех сторон стены в два блока — на крышу
const ch: any[] = []; for (const [x, z] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) for (const y of [0, 1, 2]) ch.push([`${x},${y},${z}`, w.get(`${x},${y},${z}`) ?? null, 'minecraft:stone']);
core.handle({ t: 'apply', changes: ch.filter(c => c[1] !== 'minecraft:stone') });
core.handle({ t: 'ride', id: cart.id, yaw: 0 }); sent.length = 0; core.handle({ t: 'dismount' });
const r = tp(); assert.deepEqual([r[0], r[2]], [cart.x, cart.z], 'на крышу'); assert.ok(Math.abs(r[1] - (cart.y + Math.fround(.7))) < 1e-9);
// вагонетку сломали с седоком — слезает на месте (не ниже вагонетки)
core.handle({ t: 'ride', id: cart.id, yaw: 0 }); sent.length = 0; core.handle({ t: 'cartHit', id: cart.id, dmg: 1, creative: true });
assert.deepEqual(tp(), [1.5, Math.max(0, cart.y), 1.5], 'сломали — на месте');
// в вагонетку с сундуком не сесть
core.handle({ t: 'cart', k: '0,0,0', what: 'chest_minecart' }); const chest = core.sim.find(e => e.kind === 'minecart' && !e.removed) as any;
core.handle({ t: 'ride', id: chest.id, yaw: 0 }); assert.equal(chest.rider, undefined, 'с сундуком — не садится');
core.stop(); console.log('ok — езда в вагонетке: посадка и слезание'); process.exit(0);

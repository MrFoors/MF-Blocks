// Игрок ставит вагонетку (MinecartItem.useOn): только на рельс — над серединой клетки на 0.0625, на склоне ещё на 0.5; не рельс — ничего. Проверка: npm test
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { World } from '../src/core/world/world.ts';

const core = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: () => .5 }, m => sent.push(m));
const sent: any[] = [];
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
// поворот стоящей — вдоль рельса, на склоне — с наклоном, а не «как получится» (Minecarts.pose)
w.set('0,0,3', 'minecraft:rail[shape=north_south,waterlogged=false]'); w.set('3,0,3', 'minecraft:rail[shape=south_east,waterlogged=false]');
core.handle({ t: 'edit', cells: [['0,0,3', w.get('0,0,3')], ['3,0,3', w.get('3,0,3')]], raw: true } as any);
const pose = (x: number, y: number, z: number) => core.carts.pose({ x, y, z } as any).map(v => Math.round(v)), along = (v: number) => ((v % 180) + 180) % 180;
assert.equal(along(pose(.5, .0625, .5)[0]), 0, 'восток-запад'); assert.equal(along(pose(.5, .0625, 3.5)[0]), 90, 'север-юг'); assert.equal(along(pose(3.7, .0625, 3.7)[0]), 135, 'поворот');
assert.equal(Math.abs(pose(2.5, .5625, .5)[1]), 45, 'склон'); assert.equal(pose(.5, .0625, .5)[1], 0, 'ровно — без наклона');
// окно вагонетки с сундуком: открыли — ядро присылает предметы; положили (шаг истории «b:cart:<номер>») — у вагонетки; отмена — пусто
const cart = carts()[0], key = 'b:cart:' + cart.id, got = () => sent.filter(m => m.t === 'data').flatMap(m => m.changes).filter(([k]: [string]) => k === key).pop();
core.handle({ t: 'cartOpen', id: cart.id }); assert.deepEqual(got(), [key, null], 'открыли пустую — пусто');
const items = { Items: [{ Slot: 3, id: 'minecraft:stone', count: 64 }] };
core.handle({ t: 'apply', changes: [[key, null, JSON.stringify(items)]] }); assert.deepEqual(cart.cont, items, 'положили — у вагонетки');
core.handle({ t: 'undo' }); assert.equal(cart.cont, undefined, 'отмена — пусто');
sent.length = 0; core.handle({ t: 'redo' }); core.flushNow(); assert.deepEqual(JSON.parse(got()[1]), items, 'повтор — снова, клиенту тоже');
core.stop(); console.log('ok — вагонетка на рельс, окно вагонетки'); process.exit(0); // load запускает часы ядра

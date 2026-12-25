// Проверка: npm test — ядро (src/server/core.ts) без браузера: правила игры и то, что копия мира, собранная только
// из ответов ядра (как у клиента), совпадает с миром ядра.
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import type { Event } from '../src/server/protocol.ts';
import { setBlocks } from '../src/core/world/blocks.ts';
// данные блоков игры (в браузере их загружает core/assets/mc.ts): забору — его свойства
const tf = ['true', 'false'];
setBlocks({ oak_fence: { props: { north: tf, south: tf, east: tf, west: tf, waterlogged: tf }, def: { north: 'false', south: 'false', east: 'false', west: 'false', waterlogged: 'false' } } }, ['oak_fence'], 1);

const mirror = new World(); let moves: any[] = [], hist = { undo: 0, redo: 0 }, data = new Map<string, string | null>();
const core = new Core({ boxes: s => collisionOf(s) ?? null, full: s => !/torch|wire|lever|button|door/.test(s), variants: () => new Map(), random: () => .5 }, (e: Event) => {
  if (e.t === 'cells') for (const [k, v] of e.cells) v ? mirror.set(k, v) : mirror.delete(k);
  if (e.t === 'falls') moves.push(...e.add.map(a => ({ add: a })), ...e.gone.map(g => ({ gone: g })));
  if (e.t === 'hist') hist = { undo: e.undo, redo: e.redo };
  if (e.t === 'data') for (const [k, v] of e.changes) data.set(k, v);
});
const same = () => assert.equal(JSON.stringify(mirror.dump()), JSON.stringify(core.world.dump()), 'копия клиента разошлась с миром ядра');
const floor: [string, string][] = []; for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) floor.push([`${x},0,${z}`, 'minecraft:stone']);
const empty = new World(); core.handle({ t: 'load', world: empty.dump() });
core.handle({ t: 'edit', cells: floor }); same();

// сундук Края рядом с таким же — не пара (раньше правка падала с ошибкой)
core.handle({ t: 'edit', cells: [['5,1,5', 'minecraft:ender_chest[facing=south,waterlogged=false]'], ['4,1,5', 'minecraft:ender_chest[facing=south,waterlogged=false]']] }); same();
assert.equal(core.world.get('5,1,5'), 'minecraft:ender_chest[facing=south,waterlogged=false]'); core.handle({ t: 'undo' }); same();

// песок падает, как в игре: через 2 тика — сущность (клетка пустеет, клиенту — «появился»), долетел — встал блоком («пропал»)
core.handle({ t: 'edit', cells: [['3,5,3', 'minecraft:sand']] }); core.stop();
assert.equal(core.world.get('3,5,3'), 'minecraft:sand', 'сразу ещё висит');
core.tick(2); assert.equal(core.world.get('3,5,3'), undefined, 'через 2 тика — сущность');
core.tick(20); core.flushNow(); assert.equal(core.world.get('3,1,3'), 'minecraft:sand');
assert.deepEqual(moves.map(m => m.add ? ['+', m.add[2]] : ['-']), [['+', 5], ['-']]); same();

// факел без опоры ломается тем же шагом; отмена возвращает оба
core.handle({ t: 'edit', cells: [['0,1,0', 'minecraft:stone']] });
core.handle({ t: 'edit', cells: [['0,2,0', 'minecraft:torch']] });
const n = hist.undo;
core.handle({ t: 'edit', cells: [['0,1,0', null]] });
assert.equal(core.world.get('0,2,0'), undefined, 'факел должен отвалиться'); assert.equal(hist.undo, n + 1); same();
core.handle({ t: 'undo' });
assert.equal(core.world.get('0,1,0'), 'minecraft:stone'); assert.equal(core.world.get('0,2,0'), 'minecraft:torch'); assert.equal(hist.redo, 1); same();
core.handle({ t: 'redo' }); assert.equal(core.world.get('0,2,0'), undefined); same();

// заборы соединяются
core.handle({ t: 'edit', cells: [['-3,1,-3', 'minecraft:oak_fence'], ['-2,1,-3', 'minecraft:oak_fence']] });
assert.match(core.world.get('-3,1,-3')!, /east=true/); assert.match(core.world.get('-2,1,-3')!, /west=true/); same();

// вода течёт тиками (в историю не пишется)
const u = hist.undo;
core.handle({ t: 'edit', cells: [['-2,1,2', 'minecraft:water[level=0]']] });
core.tickFluids(40); core.stop();
assert.match(core.world.get('-3,1,2') || '', /^minecraft:water\[level=1\]/, 'вода не растеклась'); assert.equal(hist.undo, u + 1);
// тики шлют клетки только через таймер — прогоняем flush вручную через пустое действие
core.handle({ t: 'rules', rules: { flow: false, fire: true, gravity: true, redstone: true } }); same();

// рамка: данные — отдельным сообщением, отмена тоже
core.handle({ t: 'apply', changes: [['e:1', null, JSON.stringify({ id: 1, type: 'item_frame', pos: [0, 3, 2], facing: 'south' })]] });
assert.ok(data.get('e:1')); core.handle({ t: 'undo' }); assert.equal(data.get('e:1'), null);
core.stop();
console.log('core ok');

// взрыв ломает половину двойного сундука — вторая половина становится одиночной (ChestBlock.updateShape), как в игре
{
  // пара, смотрят на юг: правая половина — западная, левая — восточная (getConnectedDirection)
  core.handle({ t: 'edit', cells: [['-4,1,-4', 'minecraft:chest[facing=south,type=right,waterlogged=false]'], ['-3,1,-4', 'minecraft:chest[facing=south,type=left,waterlogged=false]']], raw: true });
  core.red.setBlockAndUpdate(-3, 1, -4, null); core.red.take();
  assert.match(core.world.get('-4,1,-4')!, /type=single/, 'оставшаяся половина — одиночный сундук');
}

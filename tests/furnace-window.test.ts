// Печь через окно (данные «b:x,y,z»): сырьё положили рукой — плавится свои 200 тиков, сменили — заново, добавили того же — не сбивается
// (AbstractFurnaceBlockEntity.setItem). Проверка: npm test
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';

const used: string[] = [], c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map() }, m => { if (m.t === 'feat' && m.k === 'smelted') used.push(m.f.name!); });
const w = new World(); w.set('0,0,0', 'minecraft:furnace[facing=north,lit=false]');
c.handle({ t: 'load', world: w.dump() }); c.stop();
type It = { Slot: number, id: string, count: number };
const items = () => ((c.bes.get('0,0,0') as { Items?: It[] } | undefined)?.Items || []);
const put = (slot: number, id: string | null, count = 64) => { // как окно: было → стало
  const was = c.bes.get('0,0,0'), rest = items().filter(i => i.Slot !== slot); if (id) rest.push({ Slot: slot, id: 'minecraft:' + id, count });
  c.handle({ t: 'apply', changes: [['b:0,0,0', was ? JSON.stringify(was) : null, rest.length ? JSON.stringify({ Items: rest }) : null]], hand: true }); c.stop(); };
const run = (n: number) => { for (let i = 0; i < n; i++) c.hop.tick(); }, out = () => items().find(i => i.Slot === 2)?.count || 0, cook = () => c.hop.furnaceState('0,0,0')![2];

put(1, 'coal'); put(0, 'iron_ingot'); run(50); assert.equal(out(), 0, 'слиток не плавится'); assert.equal(items().find(i => i.Slot === 1)!.count, 64, 'и топливо не тратит');
put(0, null); put(0, 'oak_log'); run(199); assert.equal(out(), 0, 'брёвна: до 200 тиков угля нет');
run(1); assert.equal(out(), 1, '200 тиков — один уголь');
run(100); put(0, 'oak_log', 10); assert.equal(cook(), 100, 'то же сырьё — не сбивается');
put(0, 'birch_log'); assert.equal(cook(), 0, 'другое сырьё — заново'); run(199); assert.equal(out(), 1); run(1); assert.equal(out(), 2);
(c as unknown as { player: number[] }).player = [2, 0, 2, 2.6, 1.8, 2.6]; put(2, null); assert.deepEqual(used, ['furnace oak_log', 'furnace birch_log'], 'забрал — ядро сообщило, по каким рецептам (player/recipes.ts)');
console.log('ok — печь через окно'); process.exit(0);

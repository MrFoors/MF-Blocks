// События для частиц (Event fx): ядро сообщает о взрыве, шипении лавы, перегоревшем факеле и выстреле раздатчика. Проверка: npm test
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';

const M = (s: string) => 'minecraft:' + s;
function run(cells: Record<string, string>, edit: [string, string][], ticks: number, be?: [string, unknown][]) {
  const fx: any[] = [], full = (s: string) => { const b = collisionOf(s); return !!b && b.length === 1 && b[0].every((v, i) => v === (i < 3 ? -.5 : .5)); };
  const c = new Core({ boxes: s => collisionOf(s) ?? null, full, variants: () => new Map() }, e => { if (e.t === 'fx') fx.push(...e.list); });
  const w = new World(); for (const k in cells) w.set(k, M(cells[k])); c.handle({ t: 'load', world: w.dump(), bes: be }); c.stop();
  c.handle({ t: 'edit', cells: edit.map(([k, s]) => [k, M(s)]) }); c.stop();
  for (let i = 0; i < ticks; i++) c.tick(1); c.stop(); c.flushNow(); return fx;
}
const boom = run({ '0,0,0': 'stone', '0,1,0': 'tnt[unstable=false]' }, [['1,1,0', 'redstone_block']], 90);
assert.equal(boom.filter(f => f[0] === 'boom').length, 1, 'один взрыв'); assert.equal(boom[0][4], 4, 'сила 4'); assert.ok(boom[0][5] > 50, 'задетые клетки');
assert.deepEqual(run({ '0,0,0': 'stone', '1,0,0': 'stone', '0,1,0': 'lava[level=0]' }, [['1,1,0', 'water[level=0]']], 5)[0], ['fizz', 0, 1, 0]);
const shot = run({ '0,1,0': 'dispenser[facing=east,triggered=false]' }, [['0,2,0', 'redstone_block']], 6, [['0,1,0', { Items: [{ Slot: 0, id: 'minecraft:stone', count: 1 }] }]]);
assert.deepEqual(shot, [['shoot', 0, 1, 0, 1, 0, 0], ['sound', .5, 1.5, .5, 'block.dispenser.dispense', 1, 1]], 'раздатчик — дымок на восток');
assert.deepEqual(run({ '0,1,0': 'dispenser[facing=east,triggered=false]' }, [['0,2,0', 'redstone_block']], 6), [['sound', .5, 1.5, .5, 'block.dispenser.fail', 1, 1.2]], 'пустой — без дымка, только щелчок');
console.log('ok — события для частиц'); process.exit(0);

// Проверка: npm test — список предметов творческого (PALETTE) собирается из блоков ЭТОЙ загрузки и предметов игры.
// Ошибка из #210: брались блоки из старой (пустой) таблицы — во вкладках пропали все блоки.
import assert from 'node:assert/strict';
const files: Record<string, unknown> = {
  'blocks/data.min.json': { stone: [{}, {}], oak_log: [{ axis: ['x', 'y', 'z'] }, { axis: 'y' }], air: [{}, {}], fire: [{}, {}] },
  'item/data.min.json': ['air', 'stone', 'oak_log', 'apple'],
  'version.json': { data_version: 4321 },
  'lang/en_us.json': {},
};
(globalThis as any).fetch = async (u: string) => { const k = Object.keys(files).find(f => u.endsWith(f)); return new Response(JSON.stringify(k ? files[k] : null), { status: k ? 200 : 404 }); };
const mc = await import('../src/core/assets/mc.ts');
await mc.load('test', 'en');
assert.deepEqual(mc.PALETTE, ['stone', 'oak_log', 'apple']); // блоки с предметом, потом остальные предметы; без воздуха и огня (у огня нет предмета)
assert.equal(mc.DATA_VERSION, 4321);
assert.ok(mc.BLOCKS.oak_log && mc.parse('minecraft:oak_log').props.axis === 'y');
console.log('palette ok');

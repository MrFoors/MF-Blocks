// Редстоун (код игры 26.3). Проверка: npm test
import assert from 'node:assert';
import { Redstone } from '../src/core/world/redstone.ts';
import { parse, str } from '../src/core/assets/mc.ts';

function make(blocks: Record<string, string>) {
  const w = new Map(Object.entries(blocks));
  const full = (s: string) => /stone$|_planks$|redstone_lamp/.test(parse(s).name) && !/button|torch|pressure/.test(s);
  const r = new Redstone((x, y, z) => w.get(`${x},${y},${z}`), (x, y, z, s) => w.set(`${x},${y},${z}`, s), full);
  const prop = (k: string, p: string) => parse(w.get(k)!).props[p];
  const set = (k: string, name: string, props: Record<string, string>) => { w.set(k, str(name, props)); r.touch([k]); };
  const ticks = (n: number) => { for (let i = 0; i < n; i++) r.tick(); };
  return { w, r, prop, set, ticks };
}
const WIRE = (p: Partial<Record<string, string>> = {}) => str('redstone_wire', { east: 'side', north: 'none', power: '0', south: 'none', west: 'side', ...p });
const LEVER = (on: boolean, face = 'floor', facing = 'north') => ({ face, facing, powered: String(on) });
const floor = (b: Record<string, string>, n = 20) => { for (let x = -2; x <= n; x++) for (let z = -2; z <= 2; z++) b[`${x},0,${z}`] = 'minecraft:stone'; return b; };

// 1. провод: от рычага 15, дальше −1 за блок, через 15 блоков — 0
{ const b = floor({}); b['0,1,0'] = str('lever', LEVER(false)); for (let x = 1; x <= 16; x++) b[`${x},1,0`] = WIRE();
  const t = make(b); t.set('0,1,0', 'lever', LEVER(true));
  assert.deepStrictEqual([1, 2, 8, 15, 16].map(x => t.prop(`${x},1,0`, 'power')), ['15', '14', '8', '1', '0'], 'сила по проводу');
  t.set('0,1,0', 'lever', LEVER(false)); assert.strictEqual(t.prop('1,1,0', 'power'), '0', 'рычаг выключен — провод погас'); }
// 2. лампа: загорается сразу, гаснет через 4 тика
{ const b = floor({}); b['0,1,0'] = str('lever', LEVER(false)); for (let x = 1; x <= 3; x++) b[`${x},1,0`] = WIRE(); b['4,1,0'] = str('redstone_lamp', { lit: 'false' });
  const t = make(b); t.set('0,1,0', 'lever', LEVER(true)); assert.strictEqual(t.prop('4,1,0', 'lit'), 'true', 'лампа загорелась сразу');
  t.set('0,1,0', 'lever', LEVER(false)); t.ticks(3); assert.strictEqual(t.prop('4,1,0', 'lit'), 'true', 'ещё горит (3 тика)'); t.ticks(1); assert.strictEqual(t.prop('4,1,0', 'lit'), 'false', 'погасла через 4 тика'); }
// 3. факел на заряженном блоке гаснет через 2 тика (рычаг на стене блока заряжает его сильно)
{ const b = floor({}); b['0,1,0'] = 'minecraft:stone'; b['1,1,0'] = str('lever', LEVER(false, 'wall', 'east')); b['0,2,0'] = str('redstone_torch', { lit: 'true' });
  const t = make(b); t.set('1,1,0', 'lever', LEVER(true, 'wall', 'east'));
  t.ticks(1); assert.strictEqual(t.prop('0,2,0', 'lit'), 'true', 'через тик ещё горит'); t.ticks(1); assert.strictEqual(t.prop('0,2,0', 'lit'), 'false', 'погас через 2 тика');
  t.set('1,1,0', 'lever', LEVER(false, 'wall', 'east')); t.ticks(2); assert.strictEqual(t.prop('0,2,0', 'lit'), 'true', 'снова горит'); }
// 4. повторитель (задержка 2 = 4 тика) включает лампу
{ const b = floor({}); b['0,1,0'] = str('lever', LEVER(false)); b['1,1,0'] = str('repeater', { delay: '2', facing: 'west', locked: 'false', powered: 'false' }); b['2,1,0'] = str('redstone_lamp', { lit: 'false' });
  const t = make(b); t.set('0,1,0', 'lever', LEVER(true));
  t.ticks(3); assert.strictEqual(t.prop('2,1,0', 'lit'), 'false', 'через 3 тика — ещё нет'); t.ticks(1); assert.strictEqual(t.prop('1,1,0', 'powered'), 'true'); assert.strictEqual(t.prop('2,1,0', 'lit'), 'true', 'через 4 тика — горит'); }
// 5. дверь открывается обеими половинами
{ const b = floor({}); b['0,1,0'] = str('lever', LEVER(false)); const D = (h: string) => str('iron_door', { facing: 'north', half: h, hinge: 'left', open: 'false', powered: 'false' });
  b['1,1,0'] = D('lower'); b['1,2,0'] = D('upper');
  const t = make(b); t.set('0,1,0', 'lever', LEVER(true)); assert.deepStrictEqual([t.prop('1,1,0', 'open'), t.prop('1,2,0', 'open')], ['true', 'true'], 'дверь открыта'); }
// 6. каменная кнопка отжимается через 20 тиков, деревянная — через 30
{ const b = floor({}); b['0,1,0'] = str('stone_button', { face: 'floor', facing: 'north', powered: 'false' }); b['1,1,0'] = str('redstone_lamp', { lit: 'false' });
  const t = make(b); t.set('0,1,0', 'stone_button', { face: 'floor', facing: 'north', powered: 'true' }); assert.strictEqual(t.prop('1,1,0', 'lit'), 'true');
  t.ticks(19); assert.strictEqual(t.prop('0,1,0', 'powered'), 'true'); t.ticks(1); assert.strictEqual(t.prop('0,1,0', 'powered'), 'false', 'отжалась через 20'); }
// 7. компаратор вычитает боковой сигнал
{ const b = floor({}); b['0,1,0'] = 'minecraft:redstone_block'; b['1,1,0'] = str('comparator', { facing: 'west', mode: 'subtract', powered: 'false' });
  for (let x = 2; x <= 6; x++) b[`${x},1,0`] = WIRE(); b['1,1,1'] = WIRE({ east: 'none', west: 'none', north: 'side', south: 'side' }); b['1,1,2'] = WIRE({ east: 'none', west: 'none', north: 'side', south: 'side' }); b['1,1,3'] = str('lever', LEVER(false));
  const t = make(b); t.r.touch(['0,1,0']); t.ticks(2);
  assert.strictEqual(t.prop('2,1,0', 'power'), '15', 'компаратор пропускает 15');
  t.set('1,1,3', 'lever', LEVER(true)); t.ticks(2); assert.strictEqual(t.prop('2,1,0', 'power'), '1', '15 − 14 = 1'); }
// 8. провод без соединения вбок не питает (точка), но питает блок под собой
{ const b = floor({}); b['0,1,0'] = 'minecraft:redstone_block'; b['1,1,0'] = WIRE({ east: 'none', west: 'side' }); b['1,1,1'] = str('redstone_lamp', { lit: 'false' });
  const t = make(b); t.r.touch(['0,1,0']); assert.strictEqual(t.prop('1,1,0', 'power'), '15'); assert.strictEqual(t.prop('1,1,1', 'lit'), 'false', 'вбок без соединения — не питает'); }
console.log('redstone ok');

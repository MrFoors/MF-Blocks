// Замер ядра (Э2, docs/core-plan.md): кисть, вода, редстоун — одно и то же в node (bench/core.bench.ts) и на телефоне
// (настройки → «Замер скорости», в отдельном потоке: render/bench.ts → benchWorker.ts). Мир — свой, проект не трогает.
import { Core } from './core.ts';
import { World } from '../core/world/world.ts';
import { collisionOf } from '../core/world/collision.ts';
import { FLAG, info } from '../core/world/game.ts';

type Cell = [string, string | null];
const mk = () => {
  let x = 7; const random = () => (x = x * 16807 % 2147483647) / 2147483647;
  const c = new Core({ boxes: s => collisionOf(s) ?? null, full: s => !!((info(s)?.flags ?? FLAG.conductor) & FLAG.conductor), variants: () => new Map(), random } as any, () => {});
  c.handle({ t: 'load', world: new World().dump() }); return c;
};
const ball = (cx: number, cz: number, r: number, s: string, out: Map<string, string>) => {
  for (let x = -r; x <= r; x++) for (let y = 0; y <= r; y++) for (let z = -r; z <= r; z++) if (x * x + y * y + z * z <= r * r + 1) out.set(`${cx + x},${y},${cz + z}`, s);
  return out;
};
export type Row = { k: 'brush' | 'water' | 'red', ms: number, per: number, n: number };

/** кисть: 30 мазков шаром 5 (~6000 блоков); вода: 9 источников, 200 тиков; редстоун: 20 раз вкл/выкл линии */
export function coreBench(only?: Row['k']): Row[] {
  const out: Row[] = [], T = (k: Row['k'], n: number, f: () => void) => { const t = performance.now(); f(); const ms = performance.now() - t; out.push({ k, ms, per: ms / n, n }); };
  if (!only || only === 'brush') {
    const c = mk(), strokes: Cell[][] = [];
    for (let r = 0; r < 30; r++) { const m = new Map<string, string>(); for (let i = 0; i < 80; i++) ball(-60 + (i * 1.5 | 0), -300 + r * 14, 5, 'minecraft:grass_block[snowy=false]', m); strokes.push([...m]); }
    T('brush', strokes.length, () => { for (const s of strokes) c.handle({ t: 'edit', cells: s }); }); c.stop();
  }
  if (!only || only === 'water') {
    const c = mk(), cells: Cell[] = [];
    for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) cells.push([`${x},0,${z}`, 'minecraft:stone']);
    for (let i = 0; i < 9; i++) cells.push([`${(i % 3) * 20 - 20},5,${Math.floor(i / 3) * 20 - 20}`, 'minecraft:water[level=0]']);
    c.handle({ t: 'edit', cells }); c.stop(); T('water', 200, () => c.tickFluids(200));
  }
  if (!only || only === 'red') {
    const c = mk(), cells: Cell[] = [];
    for (let x = 0; x < 400; x++) { cells.push([`${x},0,0`, 'minecraft:stone']); cells.push([`${x},1,0`, 'minecraft:redstone_wire[east=side,north=none,power=0,south=none,west=side]']); }
    c.handle({ t: 'edit', cells }); c.tickRedstone(5);
    T('red', 20, () => { for (let i = 0; i < 20; i++) { c.handle({ t: 'edit', cells: [['-1,1,0', i % 2 ? null : 'minecraft:redstone_block']] }); c.tickRedstone(4); } }); c.stop();
  }
  return out;
}

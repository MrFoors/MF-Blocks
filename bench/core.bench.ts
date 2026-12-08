// Замер ядра (Э2, docs/core-plan.md): node bench/core.bench.ts [brush|water|red] — кисть, вода, редстоун; профиль: node --cpu-prof bench/core.bench.ts water
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { info, FLAG } from '../src/core/world/game.ts';
const env = { boxes: (s: string) => collisionOf(s) ?? null, full: (s: string) => !!((info(s)?.flags ?? 256) & FLAG.conductor), variants: () => new Map(), random: (() => { let x = 7; return () => (x = x * 16807 % 2147483647) / 2147483647; })() };
const mk = () => { const c = new Core(env as any, () => {}); c.handle({ t: 'load', world: new World().dump() }); return c; };
const T = (name: string, f: () => void) => { const t = performance.now(); f(); console.log(name.padEnd(40), Math.round(performance.now() - t), 'мс'); };
const ball = (cx: number, cz: number, r: number, s: string, out: Map<string, string>) => { for (let x = -r; x <= r; x++) for (let y = 0; y <= r; y++) for (let z = -r; z <= r; z++) if (x * x + y * y + z * z <= r * r + 1) out.set(`${cx + x},${y},${cz + z}`, s); return out; };
const mode = process.argv[2] || 'all';
if (mode === 'all' || mode === 'brush') { const c = mk(); const strokes: [string, string][][] = []; for (let r = 0; r < 30; r++) { const m = new Map<string, string>(); for (let i = 0; i < 80; i++) ball(-60 + (i * 1.5 | 0), -300 + r * 14, 5, 'minecraft:grass_block[snowy=false]', m); strokes.push([...m]); }
  T('кисть: 30 мазков по ~6000', () => { for (const s of strokes) c.handle({ t: 'edit', cells: s as any }); }); c.stop(); }
if (mode === 'all' || mode === 'water') { const c = mk(); const cells: [string, string][] = []; for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) cells.push([`${x},0,${z}`, 'minecraft:stone']);
  for (let i = 0; i < 9; i++) cells.push([`${(i % 3) * 20 - 20},5,${Math.floor(i / 3) * 20 - 20}`, 'minecraft:water[level=0]']);
  c.handle({ t: 'edit', cells }); c.stop(); T('вода: 9 источников, 200 тиков', () => c.tickFluids(200)); }
if (mode === 'all' || mode === 'red') { const c = mk(); const cells: [string, string][] = []; for (let x = 0; x < 400; x++) { cells.push([`${x},0,0`, 'minecraft:stone']); cells.push([`${x},1,0`, 'minecraft:redstone_wire[east=side,north=none,power=0,south=none,west=side]']); }
  c.handle({ t: 'edit', cells }); c.tickRedstone(5);
  T('редстоун: 20 раз вкл/выкл линии 400', () => { for (let i = 0; i < 20; i++) { c.handle({ t: 'edit', cells: [['-1,1,0', i % 2 ? null : 'minecraft:redstone_block']] as any }); c.tickRedstone(4); } }); c.stop(); }
process.exit(0);

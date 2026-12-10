import { readFileSync, readdirSync } from 'node:fs';
import { loadArea } from '/home/claude/mf-blocks/src/formats/anvil.ts';
const dir = '/tmp/moss/world/region/';
const regions = new Map<string, () => Promise<Uint8Array>>();
for (const f of readdirSync(dir)) if (f.endsWith('.mca') && !f.startsWith('._')) { const m = f.match(/r\.(-?\d+)\.(-?\d+)\.mca/)!; regions.set(`${m[1]},${m[2]}`, async () => new Uint8Array(readFileSync(dir + f))); }
const [x0, z0, x1, z1] = process.argv.slice(2).map(Number);
const bes = new Map<string, any>();
const main = async () => { const w: any = await loadArea({ regions, level: null } as any, { x0, z0, x1, z1, y0: -64, abs: true }, new Map(), undefined, bes);
const hits: Record<string, number[][]> = {};
for (const [k, s] of w) { const n = s.replace(/minecraft:|\[.*/g, ''); if (/composter|moss_block|lever|chest/.test(n)) { (hits[n] ??= []).push(k.split(',').map(Number)); } }
console.log(JSON.stringify(hits.moss_block), JSON.stringify(hits.lever));
for (const [n, l] of Object.entries(hits)) { const xs = l.map(p => p[0]), ys = l.map(p => p[1]), zs = l.map(p => p[2]); console.log(n, l.length, 'x', Math.min(...xs), Math.max(...xs), 'y', Math.min(...ys), Math.max(...ys), 'z', Math.min(...zs), Math.max(...zs)); }
console.log('блоков всего', w.size, 'данных', bes.size); }; main();

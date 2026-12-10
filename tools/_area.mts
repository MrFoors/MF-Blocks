import { readFileSync, readdirSync } from 'node:fs';
import { loadArea } from '../src/formats/anvil.ts';
const dir = '/tmp/moss/world/region/';
const regions = new Map<string, () => Promise<Uint8Array>>();
for (const f of readdirSync(dir)) if (f.endsWith('.mca') && !f.startsWith('._')) { const m = f.match(/r\.(-?\d+)\.(-?\d+)\.mca/)!; regions.set(`${m[1]},${m[2]}`, async () => new Uint8Array(readFileSync(dir + f))); }
const [x0, y0, z0, x1, y1, z1] = process.argv.slice(2).map(Number);
const main = async () => {
  const bes = new Map<string, any>();
  const w: any = await loadArea({ regions, level: null } as any, { x0, z0, x1, z1, y0: -64, abs: true }, new Map(), undefined, bes);
  let n = 0; const names: Record<string, number> = {};
  for (const [k, s] of w) { const [x, y, z] = k.split(',').map(Number); if (y < y0 || y > y1) continue; n++; const m = s.replace(/minecraft:|\[.*/g, ''); names[m] = (names[m] ?? 0) + 1; }
  console.log('блоков', n, JSON.stringify(names));
  for (const [k, d] of bes) { const [x, y, z] = k.split(',').map(Number); if (y < y0 || y > y1) continue; if ((d as any).Items?.length) console.log(k, w.get(k)?.replace('minecraft:', '').slice(0, 30), JSON.stringify((d as any).Items.map((i: any) => i.id.replace('minecraft:', '') + ':' + i.count))); }
};
main();

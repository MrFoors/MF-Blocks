import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { loadArea } from '../src/formats/anvil.ts';
const dir = '/tmp/moss/world/region/';
const regions = new Map<string, () => Promise<Uint8Array>>();
for (const f of readdirSync(dir)) if (f.endsWith('.mca') && !f.startsWith('._')) { const m = f.match(/r\.(-?\d+)\.(-?\d+)\.mca/)!; regions.set(`${m[1]},${m[2]}`, async () => new Uint8Array(readFileSync(dir + f))); }
const [x0, y0, z0, x1, y1, z1] = process.argv.slice(2, 8).map(Number), name = process.argv[8];
const main = async () => {
  const bes = new Map<string, any>();
  const w: any = await loadArea({ regions, level: null } as any, { x0, z0, x1, z1, y0: -64, abs: true }, new Map(), undefined, bes);
  const setup: any[] = [];
  const snbt = (d: any) => '{Items:[' + (d.Items ?? []).map((it: any) => `{Slot:${it.Slot}b,id:"${it.id}",count:${it.count}}`).join(',') + ']}';
  for (const [k, s] of w) { const [x, y, z] = k.split(',').map(Number); if (y < y0 || y > y1) continue; const d = bes.get(k), c: any[] = [x - x0, y - y0 + 100, z - z0, s]; if (d?.Items?.length) c.push(snbt(d)); setup.push(c);
    if (/button|lever|target/.test(s)) console.log('  ', c.slice(0, 4).join(' ')); }
  const sc = { _: name, ticks: 1200, area: [-1, 99, -1, x1 - x0 + 1, y1 - y0 + 101, z1 - z0 + 1], setup, actions: [] };
  writeFileSync(`tests/scenes/${name}.json`, JSON.stringify(sc)); console.log(name, setup.length);
};
main();

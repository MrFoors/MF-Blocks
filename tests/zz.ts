import { rift } from '../src/core/worldgen/rift.ts'; import { Endless } from '../src/core/worldgen/endless.ts'; import { D, gameFile, read } from './worldgenData.ts';
const g = read(new URL('end-gates.json', D)), e = await Endless.load(BigInt(g.seed), gameFile, undefined, undefined, undefined, 'the_end'), known = new Map<string, any>(), tile = async (x: number, z: number) => { const k = x + ',' + z; if (!known.has(k)) known.set(k, await e.tile(x, z)); return known.get(k); };
for (const q of g.gates) { const r = await rift(q.gate, tile); console.log(r.exit.join() === q.exit.join() ? 'ok' : 'НЕТ', r.exit.join(), q.exit.join()); }
process.exit();

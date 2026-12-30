// Сборка кусков в потоке — замер и след. Нужны настоящие задания: записанные в браузере посылки страницы потоку (строка — «номер порта JSON», массивы — base64): node bench/mesh.ts jobs.jsonl [повторов]
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { meshServer } from '../src/render/meshPort.ts';

const [file, times = '4'] = process.argv.slice(2), dec = (_: string, v: any) => { if (!v?.$) return v; if (v.$ === 'u') return undefined; if (v.$ === 'Map') return new Map(v.e); const b = Uint8Array.from(Buffer.from(v.b, 'base64')); return new (globalThis as any)[v.$](b.buffer); };
const all: [string, any][] = []; for await (const l of createInterface({ input: createReadStream(file) })) { const i = l.indexOf(' '); all.push([l.slice(0, i), JSON.parse(l.slice(i + 1), dec)]); }
const own = new Map<string, any[]>(); for (const [k, m] of all) { if (!own.has(k)) own.set(k, []); own.get(k)!.push(m); }
let best = Infinity, sum = 0, cells = 0, v = 0; const h = createHash('sha1');
for (let r = 0; r < +times; r++) { let ms = 0; for (const list of own.values()) { const work = meshServer(); for (const m of list) { const t = performance.now(), a = work(m)?.[0]; ms += performance.now() - t;
  if (!r && a) { cells += a.cells?.length ?? 0; v += (a.p?.length ?? 0) / 4; h.update(JSON.stringify([a.cells?.map(([q, see, i]) => [q, see, [...i]]), a.parts, a.odd])); for (const b of [a.p, a.u, a.c, a.n, a.d]) if (b) h.update(Buffer.from(b.buffer, b.byteOffset, b.byteLength)); } } } if (ms < best) best = ms; sum += ms; }
console.log(`заданий ${all.length}, клеток ${cells}, вершин ${v}; лучший прогон ${best.toFixed(0)} мс, средний ${(sum / +times).toFixed(0)}; след ${h.digest('hex').slice(0, 10)}`);

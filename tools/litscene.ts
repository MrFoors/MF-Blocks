// Сцена из чужой постройки .litematic (фермы, механизмы из интернета): блоки и данные контейнеров — setup сцены (угол схемы — в
// точку x0, y0, z0), рамка вокруг. Действия и тики — дописать в JSON руками (рычаги, кнопки).
// Запуск: npx tsx tools/litscene.ts <файл.litematic> <имя сцены> [x0 y0 z0] [тиков]
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readNBT, parseLitematic } from '../src/formats/nbt.ts';

const [file, name, X = '0', Y = '100', Z = '0', T = '200'] = process.argv.slice(2);
const b = gunzipSync(readFileSync(file)), root: any = readNBT(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const o: any = parseLitematic(root.value ?? root), [x0, y0, z0] = [+X, +Y, +Z];
const snbt = (d: any) => '{Items:[' + (d.Items ?? []).map((it: any) => `{Slot:${it.Slot}b,id:"${it.id}",count:${it.count}}`).join(',') + ']}';
const be = new Map<string, any>((o.bes ?? []).map(([x, y, z, d]: any) => [`${x},${y},${z}`, d]));
const setup = o.blocks.map(([x, y, z, s]: any) => { const d = be.get(`${x},${y},${z}`); return d?.Items ? [x + x0, y + y0, z + z0, s, snbt(d)] : [x + x0, y + y0, z + z0, s]; });
const sc = { _: `${root.Metadata?.Name ?? file} (${file.split('/').pop()})`, ticks: +T, area: [x0 - 1, y0 - 1, z0 - 1, x0 + o.W, y0 + o.H, z0 + o.L], setup, actions: [] };
writeFileSync(new URL(`../tests/scenes/${name}.json`, import.meta.url), JSON.stringify(sc));
console.log(name, 'блоков', setup.length, 'рамка', sc.area.join(' '));

// Проверка: npm test
import { deflateSync } from 'node:zlib';
import { decodePNG } from '../src/core/assets/png.ts';

const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const png = (w: number, h: number, ct: number, rows: number[][], extra: Buffer[] = [], depth = 8) => {
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w); ih.writeUInt32BE(h, 4); ih[8] = depth; ih[9] = ct;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), ...extra, chunk('IDAT', deflateSync(Buffer.from(rows.flat()))), chunk('IEND', Buffer.alloc(0))]);
};
const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;
const fail = (m: string) => { console.error('FAIL', m); process.exit(1); };

// RGBA 2×2, строки с фильтрами Sub и Up (как у настоящих PNG)
const a = await decodePNG(ab(png(2, 2, 6, [[1, 10, 20, 30, 255, 5, 5, 5, 0], [2, 1, 1, 1, 0, 0, 0, 0, 0]])));
if (a.w !== 2 || [...a.data].join() !== '10,20,30,255,15,25,35,255,11,21,31,255,15,25,35,255') fail('rgba ' + [...a.data]);
// палитра с прозрачностью (так сохранены многие текстуры Minecraft)
const p = await decodePNG(ab(png(2, 1, 3, [[0, 0, 1]], [chunk('PLTE', Buffer.from([255, 0, 0, 0, 255, 0])), chunk('tRNS', Buffer.from([0]))])));
if ([...p.data].join() !== '255,0,0,0,0,255,0,255') fail('palette ' + [...p.data]);
// 4 бита на пиксель в палитре (так сохранён, например, oak_log.png): 3 пикселя = 0x12, 0x30
const q = await decodePNG(ab(png(3, 1, 3, [[0, 0x12, 0x30]], [chunk('PLTE', Buffer.from([0, 0, 0, 10, 10, 10, 20, 20, 20, 30, 30, 30]))], 4)));
if ([...q.data].join() !== '10,10,10,255,20,20,20,255,30,30,30,255') fail('4 bit ' + [...q.data]);
console.log('png ok');

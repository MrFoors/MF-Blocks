// Проверка: npm test
import { cutoutMips, type Mip } from '../src/core/assets/mips.ts';

const w = 16, d = new Uint8Array(w * w * 4); // разбросанные травинки, ~30% закрыто
for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if ((x * 7 + y * 3 + (x * y) % 5) % 10 < 3) d.set([60, 160, 40, 255], (y * w + x) * 4);
const m = cutoutMips(d, w, w), cov = (q: Mip) => { let n = 0; for (let i = 3; i < q.data.length; i += 4) if (q.data[i] >= 128) n++; return n / (q.width * q.height); };
if (m.length !== 5 || m[4].width !== 1) { console.error('FAIL уровни', m.length); process.exit(1); }
for (const l of [1, 2]) if (!cov(m[l]) || Math.abs(cov(m[l]) - cov(m[0])) > .25) { console.error('FAIL доля', l, cov(m[l]), cov(m[0])); process.exit(1); } // обычное усреднение отрезало бы почти всё (на 4×4 точнее не выйти)
if (m[1].data.some((v, i) => i % 4 === 1 && m[1].data[i + 2] && v !== 160)) { console.error('FAIL цвет без каймы'); process.exit(1); }
const o = cutoutMips(new Uint8Array(4 * 4 * 4).fill(200), 4, 4, false); // сплошная: прозрачность не трогаем
if (o.length !== 3 || o.some(l => l.data.some((v, i) => v !== 200))) { console.error('FAIL сплошная'); process.exit(1); }
console.log('mips ok', m.map(cov));

// Проверка: npm test — кисти: прямая без сдвига, волна в пределах размаха, молния доходит до краёв, река мельчает к берегу
import { PRESETS, path, disk, riverDepth, offset } from '../src/engine/brush.ts';

const fail = (...m) => { console.error('FAIL', ...m); process.exit(1); };
const walk = (id: string) => { const b = PRESETS.find(p => p.id === id)!, f = path(b), pts = []; for (let x = 0; x <= 40; x += 1.3) pts.push(...f(x, 0)); return pts; };
if (walk('plain').some(p => Math.abs(p[1]) > 1e-9)) fail('прямая');
const w = walk('wave').map(p => p[1]);
if (Math.max(...w) < 2.5 || Math.min(...w) > -2.5 || w.some(v => Math.abs(v) > 3.01)) fail('волна', Math.min(...w), Math.max(...w));
const bolt = PRESETS.find(p => p.id === 'bolt')!, bv = Array.from({ length: 40 }, (_, i) => offset(bolt, i * 1.5));
if (bv.some(v => Math.abs(v) > bolt.amp) || !bv.some(v => v > 1) || !bv.some(v => v < -1)) fail('молния', bv);
const pts = walk('wave'); for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - pts[i-1][0], pts[i][1] - pts[i-1][1]) > 2) fail('разрыв', i);
if (disk(2.4, 3.6, 1).length !== 1 || disk(0, 0, 5).length < 15) fail('отпечаток', disk(0, 0, 5).length);
const river = PRESETS.find(p => p.id === 'river')!;
if (riverDepth(river, 0) !== river.height || riverDepth(river, 1) !== 1) fail('река');
console.log('brush ok');

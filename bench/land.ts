// Создание земли: девять участков 64×64 подряд, время и след (до и после ускорения след должен совпасть). node bench/land.ts
import { createHash } from 'node:crypto'; import { Endless } from '../src/core/worldgen/endless.ts'; import { gameFile } from '../tests/worldgenData.ts';
const e = await Endless.load(20261225n, gameFile), h = createHash('md5'), L: number[] = []; await e.tile(-9, 9); await e.tile(-9, 12);
for (let i = 0; i < 9; i++) { const t = performance.now(), r = await e.tile(20 + i, 3 + i % 3); L.push(performance.now() - t); h.update(JSON.stringify([r.pal, r.area]) + JSON.stringify(r.data)); }
L.sort((a, b) => a - b); console.log(Math.round(L.reduce((a, b) => a + b)), 'мс, худший участок', Math.round(L[8]), 'след', h.digest('hex').slice(0, 10)); process.exit();

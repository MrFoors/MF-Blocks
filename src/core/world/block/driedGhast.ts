// Высушенный гаст (DriedGhastBlock): в воде оживает – три шага примерно по 5 минут, потом вместо него появляется гастёнок; без воды снова сохнет. Как и в игре, шаг – 5000 тиков после случайного тика
import { K, quiet, type Block, type Info } from './block.ts';
import type { Redstone } from '../redstone.ts';

const wet = (i: Info) => i.p.waterlogged === 'true';
function wait(r: Redstone, x: number, y: number, z: number, i: Info) { if (wet(i) || +i.p.hydration > 0) r.schedule(K(x, y, z), 5000 + Math.floor(-Math.log(1 - Math.random()) * 1365)); } // случайный тик клетки — в среднем раз в 1365 тиков
export const driedGhast: Block = {
  notify: quiet, arrive: (r, x, y, z, i) => wait(r, x, y, z, i), shaped: (r, x, y, z, i) => wait(r, x, y, z, i),
  tick: (r, x, y, z, i) => { const n = +i.p.hydration; if (wet(i) && n === 3) return r.onSpawn?.(x, y, z); if (!wet(i) && !n) return; const next = { hydration: String(wet(i) ? n + 1 : n - 1) }; r.setState(x, y, z, i, next); wait(r, x, y, z, { ...i, p: { ...i.p, ...next } }); },
};

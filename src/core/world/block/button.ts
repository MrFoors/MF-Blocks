// Кнопка (ButtonBlock): каменная отжимается через 20 тиков, деревянная — через 30 и держится, пока в ней стрела
import type { Redstone } from '../redstone.ts';
import { K, type Block, type Info } from './block.ts';
import { lever } from './lever.ts';

const on = (i: Info) => i.p.powered === 'true';
/** форма (makeShapes): 6×4 пикселя, толщина 2 (нажата — 1); на стене — у грани напротив facing, на полу/потолке — длинной стороной по facing */
function shape(x: number, y: number, z: number, p: Record<string, string>) {
  const t = (p.powered === 'true' ? 1 : 2) / 16, ns = p.facing === 'north' || p.facing === 'south', a = 5 / 16, b = 11 / 16, c = 6 / 16, d = 10 / 16;
  if (p.face === 'floor' || p.face === 'ceiling') { const y0 = p.face === 'floor' ? 0 : 1 - t; return ns ? [x + a, y + y0, z + c, x + b, y + y0 + t, z + d] : [x + c, y + y0, z + a, x + d, y + y0 + t, z + b]; }
  const f = p.facing; return f === 'north' ? [x + a, y + c, z + 1 - t, x + b, y + d, z + 1] : f === 'south' ? [x + a, y + c, z, x + b, y + d, z + t]
    : f === 'west' ? [x + 1 - t, y + c, z + a, x + 1, y + d, z + b] : [x, y + c, z + a, x + t, y + d, z + b];
}
/** checkPressed: стрела в форме кнопки — нажата и проверка через 30 тиков, нет — отжата */
function check(r: Redstone, x: number, y: number, z: number, i: Info) {
  const hit = (r.arrows?.(shape(x, y, z, i.p)) ?? 0) > 0; if (hit !== on(i)) r.setState(x, y, z, i, { powered: String(hit) }); if (hit) r.schedule(K(x, y, z), 30);
}
export const stoneButton: Block = { ...lever, arrive: (r, _x, _y, _z, i, k) => { if (on(i)) r.schedule(k, 20); }, tick: (r, x, y, z, i) => { if (on(i)) r.setState(x, y, z, i, { powered: 'false' }); } };
export const woodButton: Block = {
  ...lever, arrive: (r, _x, _y, _z, i, k) => { if (on(i)) r.schedule(k, 30); }, tick: (r, x, y, z, i) => { if (on(i)) check(r, x, y, z, i); }, inside: (r, x, y, z, i) => { if (!on(i)) check(r, x, y, z, i); },
};

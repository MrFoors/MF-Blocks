// Датчик дневного света (DaylightDetectorBlockEntity): меряет небо раз в секунду. Сила — ../daylight.ts
import type { Box } from './box.ts';
export const daylight: Box = { busy: () => true, tick: (r, p) => { if (r.env.time() % 20 === 0) r.env.measure?.(p.x, p.y, p.z); return true; } };

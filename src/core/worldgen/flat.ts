// Пробная ровная земля одиночного мира: пока нет генерации (docs/worldgen.md, шаг 2). Высоты — как в обычном мире: трава на 63, сланец ниже нуля
import type { Dump } from '../world/world.ts';
import { HEIGHT, MIN_Y } from './chunk.ts';

const PAL = ['', 'minecraft:bedrock', 'minecraft:deepslate[axis=y]', 'minecraft:stone', 'minecraft:dirt', 'minecraft:grass_block[snowy=false]'];
/** квадрат size×size вокруг начала (size делится на 128) */
export function flatWorld(size: number): Dump {
  const c: Dump['c'] = [], n = size / 128, id = (y: number) => y === MIN_Y ? 1 : y < 0 ? 2 : y < 60 ? 3 : y < 63 ? 4 : 5;
  for (let x = -n; x < n; x++) for (let z = -n; z < n; z++) c.push([x, z, Array.from({ length: 64 - MIN_Y }, (_, i) => [i + MIN_Y, [64 * 64, id(i + MIN_Y)]])]);
  return { pal: PAL, c, h: [MIN_Y, MIN_Y + HEIGHT - 1] };
}

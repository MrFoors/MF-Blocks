// Хижина ведьмы (SwampHutPiece): 7×7×9, случайна только сторона. Столбы — до твёрдого. Внутри ведьма и чёрная кошка.
import type { GameRandom } from '../random.ts';
import { HORIZONTAL, Scattered, inside } from './piece.ts';
import { state, type Box, type Site } from './site.ts';

export class SwampHut extends Scattered {
  private folk = false;
  constructor(rnd: GameRandom, x: number, z: number) { super(x, 64, z, 7, 7, 9, HORIZONTAL[rnd.int(4)]); }
  place(w: Site, _: GameRandom, c: Box) {
    if (!this.settleOnGround(w, c)) return;
    const planks = state('spruce_planks'), log = state('oak_log'), fence = state('oak_fence'), stairs = (facing: string, shape = 'straight') => state('spruce_stairs', { facing, shape });
    for (const [x0, y0, z0, x1, y1, z1] of [[1, 1, 1, 5, 1, 7], [1, 4, 2, 5, 4, 7], [2, 1, 0, 4, 1, 0], [2, 2, 2, 3, 3, 2], [1, 2, 3, 1, 3, 6], [5, 2, 3, 5, 3, 6], [2, 2, 7, 4, 3, 7]]) this.fill(w, c, x0, y0, z0, x1, y1, z1, planks);
    for (const z of [2, 7]) for (const x of [1, 5]) this.fill(w, c, x, 0, z, x, 3, z, log); // углы
    this.put(w, c, fence, 2, 3, 2); this.put(w, c, fence, 3, 3, 7); // окна
    this.put(w, c, null, 1, 3, 4); this.put(w, c, null, 5, 3, 4); this.put(w, c, null, 5, 3, 5);
    this.put(w, c, state('potted_red_mushroom'), 1, 3, 5); this.put(w, c, state('crafting_table'), 3, 2, 6); this.put(w, c, state('cauldron'), 4, 2, 6);
    this.put(w, c, fence, 1, 2, 1); this.put(w, c, fence, 5, 2, 1);
    this.fill(w, c, 0, 4, 1, 6, 4, 1, stairs('north')); this.fill(w, c, 0, 4, 2, 0, 4, 7, stairs('east')); this.fill(w, c, 6, 4, 2, 6, 4, 7, stairs('west')); this.fill(w, c, 0, 4, 8, 6, 4, 8, stairs('south')); // свес крыши
    this.put(w, c, stairs('north', 'outer_right'), 0, 4, 1); this.put(w, c, stairs('north', 'outer_left'), 6, 4, 1); this.put(w, c, stairs('south', 'outer_left'), 0, 4, 8); this.put(w, c, stairs('south', 'outer_right'), 6, 4, 8);
    for (const z of [2, 7]) for (const x of [1, 5]) this.down(w, c, log, x, -1, z);
    const p = this.at(2, 2, 5); if (this.folk || !inside(c, ...p)) return; this.folk = true;
    const at = { x: p[0] + .5, y: p[1], z: p[2] + .5, yaw: 0 };
    w.mobs.push({ type: 'witch', ...at }, { type: 'cat', ...at, skin: 'all_black' });
  }
}

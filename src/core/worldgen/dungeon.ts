// Подземелье (MonsterRoomFeature): комната из булыжника с рассадником и сундуками. Ставится только у пустоты: пол и потолок целые, а в стенах от одного до пяти проходов.
import type { GameRandom } from '../random.ts';
import { HORIZONTAL, STEP, chestSide } from '../structure/piece.ts';
import { CAVE, state } from '../structure/site.ts';
import { FLAG, info } from '../world/game.ts';
import type { Region } from './chunk.ts';

const MOBS = ['skeleton', 'zombie', 'zombie', 'spider'], bare = (s: string) => s.replace('minecraft:', '').replace(/\[.*/, '');
/** BlockState.isSolid */
const solid = (s: string | undefined) => !!s && !!((info(s)?.flags ?? 0) & FLAG.solid);

export class Dungeon {
  private keep: Set<string>; constructor(tags: Record<string, Set<string>>) { this.keep = tags.features_cannot_replace; }
  private put(w: Region, x: number, y: number, z: number, s: string) { const was = w.get(x, y, z); if (!was || !this.keep.has(bare(was))) w.set(x, y, z, s); }
  place(w: Region, rnd: GameRandom, ox: number, oy: number, oz: number): boolean {
    const rx = rnd.int(2) + 2, rz = rnd.int(2) + 2, edge = (x: number, z: number) => Math.abs(x) === rx + 1 || Math.abs(z) === rz + 1, is = (s: string | undefined, n: string) => !!s && bare(s) === n, min = w.chunk(ox, oz)!.min; let doors = 0;
    for (let x = -rx - 1; x <= rx + 1; x++) for (let y = -1; y <= 4; y++) for (let z = -rz - 1; z <= rz + 1; z++) {
      if ((y === -1 || y === 4) && !solid(w.get(ox + x, oy + y, oz + z))) return false;
      if (y === 0 && edge(x, z) && !w.get(ox + x, oy, oz + z) && !w.get(ox + x, oy + 1, oz + z)) doors++;
    }
    if (doors < 1 || doors > 5) return false;
    for (let x = -rx - 1; x <= rx + 1; x++) for (let y = 3; y >= -1; y--) for (let z = -rz - 1; z <= rz + 1; z++) { const X = ox + x, Y = oy + y, Z = oz + z, s = w.get(X, Y, Z);
      if (y === -1 || edge(x, z)) {
        if (Y >= min && !solid(w.get(X, Y - 1, Z))) w.set(X, Y, Z, CAVE); // стена над пустотой не держится — проход до самого пола
        else if (solid(s) && !is(s, 'chest')) this.put(w, X, Y, Z, y === -1 && rnd.int(4) !== 0 ? 'minecraft:mossy_cobblestone' : 'minecraft:cobblestone');
      } else if (!is(s, 'chest') && !is(s, 'spawner')) this.put(w, X, Y, Z, CAVE); }
    for (let n = 0; n < 2; n++) for (let i = 0; i < 3; i++) { // два сундука, по три попытки: место у одной стены
      const x = ox + rnd.int(rx * 2 + 1) - rx, z = oz + rnd.int(rz * 2 + 1) - rz, near = (d: number) => { const [a, b] = STEP[HORIZONTAL[d]]; return w.get(x + a, oy, z + b); }; if (w.get(x, oy, z) || [0, 1, 2, 3].filter(d => solid(near(d))).length !== 1) continue;
      this.put(w, x, oy, z, state('chest', { facing: HORIZONTAL[chestSide(near)] })); w.chunk(x, z)!.data.set(`${x},${oy},${z}`, { id: 'minecraft:chest', LootTable: 'minecraft:chests/simple_dungeon', LootTableSeed: String(rnd.long()) }); break; }
    this.put(w, ox, oy, oz, state('spawner')); if (is(w.get(ox, oy, oz), 'spawner')) w.chunk(ox, oz)!.data.set(`${ox},${oy},${oz}`, { id: 'minecraft:mob_spawner', spawn: MOBS[rnd.int(4)] });
    return true;
  }
}

// Чешуйница (Silverfish): прячется в камень, раненая будит соседок из заражённых блоков
import { griefs } from '../mob.ts';
import { nm } from '../base.ts';
import type { Kind } from '../mob.ts';
import { MOVE, state, type Brain } from '../ai/brain.ts';
import { melee } from '../ai/goal/attack.ts';
import { float } from '../ai/goal/move.ts';
import { avenge, player } from '../ai/goal/target.ts';
import { bug } from './endermite.ts';

const S = state(() => ({ /** через сколько проверок разбудит соседок */ friends: 0 }));
/** камни, в которых живут чешуйницы (InfestedBlock) */
const HOST = /^(stone|cobblestone|stone_bricks|mossy_stone_bricks|cracked_stone_bricks|chiseled_stone_bricks|deepslate)$/;
const SIDES = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];

/** SilverfishWakeUpFriendsGoal: ломает заражённые блоки вокруг — оттуда вылезают другие */
function wakeFriends(b: Brain, prio: number) {
  const s = S(b), { env } = b, next = (o: number) => (o <= 0 ? 1 : 0) - o; // 0, 1, −1, 2, −2…
  b.goal(prio, 0, {
    can: () => s.friends > 0, go: () => s.friends > 0,
    tick: () => {
      if (--s.friends > 0) return; const c = b.cell();
      for (let y = 0; y <= 5 && y >= -5; y = next(y)) for (let x = 0; x <= 10 && x >= -10; x = next(x)) for (let z = 0; z <= 10 && z >= -10; z = next(z))
        if (/^infested_/.test(nm(env.get(c[0] + x, c[1] + y, c[2] + z)))) { if (griefs(env)) env.destroy(c[0] + x, c[1] + y, c[2] + z); else env.set(c[0] + x, c[1] + y, c[2] + z, env.get(c[0] + x, c[1] + y, c[2] + z)!.replace('infested_', '')); if (b.rnd.int(2)) return; }
    },
  });
}
/** SilverfishMergeWithStoneGoal: гуляет или прячется в соседний камень */
function hide(b: Brain, prio: number) {
  const { e, env, rnd: r } = b; let at: number[] | null = null, to: number[] | null = null;
  b.goal(prio, MOVE, {
    can: () => {
      if (b.enemy() || !b.done()) return false; at = null;
      if (griefs(env) && r.int(5) === 0) { const d = SIDES[r.int(6)], q = [Math.floor(e.x) + d[0], Math.floor(e.y + .5) + d[1], Math.floor(e.z) + d[2]]; if (HOST.test(nm(env.get(q[0], q[1], q[2])))) { at = q; return true; } }
      return b.noAction < 100 && r.int(5) === 0 && !!(to = b.anywhere(10, 7));
    },
    go: () => !at && !b.done(), stop: () => { b.path = null; },
    start: () => { if (!at) return b.moveTo(to!, 1); const s = env.get(at[0], at[1], at[2]); if (!s) return; env.set(at[0], at[1], at[2], s.replace('minecraft:', 'minecraft:infested_')); env.poof(e); env.remove(e); },
  });
}
export const silverfish: Kind = {
  ...bug, hit: 1,
  goals: b => { float(b); wakeFriends(b, 3); melee(b, 4); hide(b, 5); avenge(b, 1, true); player(b, 2); },
  value: (b, x, y, z) => HOST.test(nm(b.env.get(x, y - 1, z))) ? 10 : undefined,
  hurt: (e, by, b, harm) => { const s = S(b); if (e.hp > 0 && !e.removed && (by.player || by.by !== undefined) && !s.friends) s.friends = 10; return harm(); },
};

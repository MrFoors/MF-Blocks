// Как блоки ведут себя под поршнем — по данным игры (gen/push.ts, tools/gamedata.ts: PushReaction, твёрдость −1, блок-сущности).
import { BLOCK, DESTROY, ENTITY, PUSH_ONLY } from './gen/push.ts';
export type Push = 'normal' | 'destroy' | 'block' | 'push_only';
/** реакция на поршень по имени блока (без minecraft:) */
export function pushReaction(n: string): Push {
  if (BLOCK.has(n)) return 'block';
  if (DESTROY.has(n)) return 'destroy';
  if (PUSH_ONLY.has(n)) return 'push_only';
  return 'normal';
}
export const hasEntity = (n: string) => ENTITY.has(n);

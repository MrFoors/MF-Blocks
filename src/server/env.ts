// Формы блоков для ядра (Env): по готовым формам моделей «состояние → коробки, целый ли». В том же потоке — из моделей клиента
// (mc.READY), в фоновом потоке — из того, что клиент прислал сообщением assets (форму каждой модели, как только её собрал).
// Позже, для облака, — из файлов моделей игры (JSON) прямо в ядре.
import { collisionOf } from '../core/world/collision.ts';
import { FLAG, info } from '../core/world/game.ts';
import type { Variant } from '../core/world/entities.ts';
import type { Env } from './core.ts';

export type Shape = { boxes: number[][], full?: boolean };
export function makeEnv(get: (s: string) => Shape | undefined, all: () => Iterable<[string, Shape]>, variants: () => Map<string, Variant>): Env {
  // целая ли форма (проводит ли сигнал). Нового состояния (провод с другой силой) в моделях ещё может не быть —
  // тогда по любому уже готовому состоянию того же блока: форма от силы сигнала не зависит (иначе провод на миг «проводил», как камень)
  const byName = new Map<string, boolean>();
  const isFull = (bs: number[][]) => bs.some(b => b[0] <= -.4999 && b[1] <= -.4999 && b[2] <= -.4999 && b[3] >= .4999 && b[4] >= .4999 && b[5] >= .4999);
  const full = (s: string) => {
    const g = info(s); if (g) return !!(g.flags & FLAG.conductor); // isRedstoneConductor — из данных игры
    const own = collisionOf(s) ?? get(s)?.boxes ?? null; if (own) return isFull(own);
    const n = s.replace(/\[.*$/, ''); if (byName.has(n)) return byName.get(n)!;
    for (const [k, t] of all()) if ((k === n || k.startsWith(n + '[')) && t?.boxes) { const f = isFull(t.boxes); byName.set(n, f); return f; }
    return !/^minecraft:(redstone_wire|lever|repeater|comparator|.*_(button|door|trapdoor|fence_gate|torch|pressure_plate))\b/.test(s); // совсем неизвестный — целый, кроме редстоуна и тонкого
  };
  // формы — как столкновения в игре (забор и стена — 1.5): сквозь ступеньку и плиту вода идёт только через открытую грань
  return { boxes: s => collisionOf(s) ?? get(s)?.boxes ?? null, full, variants };
}

// Яйца черепахи (TurtleEggBlock): до четырёх в клетке; на песке ночью трескаются дважды и лопаются (случайный тик — grow.ts); под ногами бьются по одному (entity/body.ts, core.ts)
import { parse, str } from './blocks.ts';

export const EGGS = /^minecraft:turtle_egg\b/;
/** когда вылупляются: перед рассветом (21062…21904) — почти сразу, в остальное время — раз в 500 случайных тиков (TURTLE_EGG_HATCH_CHANCE) */
export const hatches = (clock: number) => clock >= 21062 && clock < 21905 ? 1 : .002;
/** ponytail: ночь у нас стоит на месте — предрассветная доля размазана на всю ночь (843 тика из 10918) */
export const NIGHT = .079, DAY = .002;
/** decreaseEggs: на одно меньше; было последнее — пусто */
export const fewer = (s: string) => { const { name, props } = parse(s), n = +(props.eggs ?? 1); return n > 1 ? str(name, { ...props, eggs: String(n - 1) }) : null; };

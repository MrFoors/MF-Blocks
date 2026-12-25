// Поведения: притвориться мёртвым (аксолотль)
import { Effects } from '../../../player/effects.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, once } from '../mind.ts';

/** ValidatePlayDead: отсчёт; вышел — отмер */
export const limpCount = (b: Brain) => once(b, ['limp'], (_t, m) => { const n = m.get('limp')!; if (n <= 0) { m.forget('limp', 'hurtBy'); m.begin('idle'); } else m.set('limp', n - 1); return true; });
/** PlayDead: лежит 10 секунд, пока в воде, и лечится */
export const limp = (b: Brain) => lasting(b, ['limp', 'hurtBy'], {
  min: 200, can: () => b.e.water > 0, keep: () => b.e.water > 0 && mindOf(b).has('limp'), start: () => { mindOf(b).forget('walk', 'look'); (b.e.fx ??= new Effects()).add('regeneration', 200); },
});

// Часы мира на экране: ядро присылает время при перемене и раз в 10 секунд, между сообщениями считаем сами — 20 тиков в секунду (sunClock.ts)
import { beat } from '../render/prof.ts';
import { gameNow } from './state.ts';
import { coreHooks } from '../editor/edit.ts';
import { SunClock } from './sunClock.ts';

const clock = new SunClock(), seen = new Set<() => void>();
export const dayTime = () => clock.now(gameNow(), beat.ms);
/** часы переставили или остановили */ export const onDay = (f: () => void) => { seen.add(f); };
coreHooks.time = d => { if (clock.set(d.t, d.run, gameNow(), beat.ms)) for (const f of seen) f(); };

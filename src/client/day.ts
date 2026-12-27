// Часы мира на экране: ядро присылает время при перемене и раз в 10 секунд, между сообщениями считаем сами — 20 тиков в секунду
import { beat } from '../render/prof.ts';
import { gameNow } from './state.ts';
import { coreHooks } from '../editor/edit.ts';
import type { Clock } from '../core/world/day.ts';

let day: Clock = { t: 1000, run: false }, got = gameNow(); const seen = new Set<() => void>();
export const dayTime = () => day.run ? day.t + (gameNow() - got) / beat.ms : day.t;
/** часы переставили или остановили */ export const onDay = (f: () => void) => { seen.add(f); };
coreHooks.time = d => { const jump = Math.abs(d.t - dayTime()) > 40 || d.run !== day.run; day = d; got = gameNow(); if (jump) for (const f of seen) f(); };

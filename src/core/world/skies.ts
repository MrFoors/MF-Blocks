// Погода меняется сама (ServerLevel.advanceWeatherCycle, WeatherData, WeatherCommand): ясно 10–150 минут, дождь 10–20, гроза 3–13 — если выпала на дождь.
// Осадки усиливаются и стихают за 5 секунд (по 0,01 за тик); «идёт дождь» — с силы 0,2, «гроза» — с 0,9. Сверка — сцены sky-*, tests/skies.test.ts
import type { Sky } from './day.ts';

const f = Math.fround, STEP = f(.01), clamp = (v: number) => Math.max(0, Math.min(1, v));
/** промежутки в тиках: [от, до] */
export const SPANS = { clear: [12000, 180000], rain: [12000, 24000], calm: [12000, 180000], storm: [3600, 15600] } as const;
/** clearT — сколько ещё точно ясно (/weather clear); rainT, stormT — до перемены, 0 — срок ещё не выпал */
export type Skies = { rain: boolean, storm: boolean, clearT: number, rainT: number, stormT: number, /** сила осадков и грозы, 0…1 */ wet: number, gloom: number };
export const calm = (): Skies => ({ rain: false, storm: false, clearT: 0, rainT: 0, stormT: 0, wet: 0, gloom: 0 });
const span = (int: (n: number) => number, [a, b]: readonly [number, number]) => a + int(b - a + 1);

/** один тик; int — случайное целое от 0 до n−1 */
export function turn(s: Skies, int: (n: number) => number) {
  if (s.clearT > 0) { s.clearT--; s.stormT = s.storm ? 0 : 1; s.rainT = s.rain ? 0 : 1; s.storm = s.rain = false; }
  else {
    if (s.stormT > 0) { if (--s.stormT === 0) s.storm = !s.storm; } else s.stormT = span(int, s.storm ? SPANS.storm : SPANS.calm);
    if (s.rainT > 0) { if (--s.rainT === 0) s.rain = !s.rain; } else s.rainT = span(int, s.rain ? SPANS.rain : SPANS.clear);
  }
  s.gloom = f(clamp(f(s.gloom + (s.storm ? STEP : -STEP)))); s.wet = f(clamp(f(s.wet + (s.rain ? STEP : -STEP))));
}
/** погоду выбрали (/weather): срок — как у игры, без него — случайный */
export function choose(s: Skies, to: Sky, int: (n: number) => number, ticks?: number) {
  const t = ticks ?? span(int, to === 'storm' ? SPANS.storm : to ? SPANS.rain : SPANS.clear); s.clearT = to ? 0 : t; s.rainT = s.stormT = to ? t : 0; s.rain = !!to; s.storm = to === 'storm';
}
/** проснулись под дождём — небо чистое (resetWeatherCycle) */
export const reset = (s: Skies) => { s.rain = s.storm = false; s.rainT = s.stormT = 0; };
/** что сейчас на самом деле (isRaining, isThundering) */
export const skyOf = (s: Skies): Sky => s.wet > .2 ? f(s.gloom * s.wet) > .9 ? 'storm' : true : false;
/** что идёт или начинается — для неба на экране: силу оно ведёт само */
export const heading = (s: Skies): Sky => s.rain ? s.storm ? 'storm' : true : false;

// Сутки (Timelines, ServerClockManager, WeatherAttributes): по часам мира — где солнце, луна и звёзды, цвет неба, тумана, облаков и заката, насколько
// темнее небо и что в это время делают мобы. Сутки — 24000 тиков, 0 — рассвет; часы общие: день и фаза луны — из них же. Сверка — tests/day.test.ts
import { GameRandom } from '../random.ts';
export const DAY = 24000;
type RGB = number[];
/** часы мира: тиков от начала; run — идут ли (правило игры advance_time) */
export type Clock = { t: number, run: boolean };
/** метки времени для настроек (как /time set). «Вечер» — своя: солнце у горизонта */
export const MARKS = { morning: 1000, noon: 6000, evening: 12000, night: 13000, midnight: 18000 };
export type Mark = keyof typeof MARKS;
/** переставить часы: только вперёд, до ближайшего такого времени (moveToTimeMarker) — дни и луна не откатываются */
export const moveTo = (t: number, mark: number) => { const at = Math.floor(t) % DAY; return at === mark ? Math.floor(t) : Math.floor(t) + (mark > at ? mark - at : DAY + mark - at); };
export const at = (t: number) => (t % DAY + DAY) % DAY;
export const dayOf = (t: number) => Math.floor(t / DAY) + 1;
/** часы и минуты, как у часов на стене: 0 тиков — 6:00 */
export const wall = (t: number) => { const m = Math.floor((at(t) / 1000 + 6) % 24 * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const moonPhase = (t: number) => Math.floor(t / DAY) % 8;

/** между ключами — прямая; последний ключ переходит в первый через полночь суток */
function track(...keys: [number, ...number[]][]) {
  const n = keys.length, w = keys[0].length - 1;
  return (t: number): number[] => {
    t = at(t); let i = keys.findIndex(k => t < k[0]); const b = keys[i < 0 ? 0 : i], a = keys[(i < 0 ? n : i || n) - 1], from = i === 0 ? a[0] - DAY : a[0], to = i < 0 ? b[0] + DAY : b[0], k = (t - from) / (to - from);
    return Array.from({ length: w }, (_, j) => a[j + 1] + (b[j + 1] - a[j + 1]) * k);
  };
}
/** ход неба: у горизонта солнце идёт быстрее, чем в зените, — кривая Безье (.362, .241) */
function ease(x: number) {
  const cur = (a: number, b: number) => (t: number) => ((3 * a - 3 * b + 1) * t + 3 * b - 6 * a) * t * t + 3 * a * t, X = cur(.362, 1 - .362), Y = cur(.241, 1 - .241);
  let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (X(m) < x) lo = m; else hi = m; } return Y((lo + hi) / 2);
}
/** угол солнца и звёзд: полдень — 0, полночь — 180 */
export const sunAngle = (t: number) => ease(at(t - 6000) / DAY) * 360;
const argb = (v: number) => [(v >>> 16 & 255) / 255, (v >>> 8 & 255) / 255, (v & 255) / 255, (v >>> 24) / 255];
const night = (r: number, g: number, b: number) => track([133, 1, 1, 1], [11867, 1, 1, 1], [13670, r, g, b], [22330, r, g, b]), byte = (v: number) => Math.floor(v * 255) / 255;
const SKY = night(0, 0, 0), FOG = night(byte(.06), byte(.06), byte(.09)), CLOUD = night(byte(.1), byte(.1), byte(.15)), LEVEL = track([133, 1], [11867, 1], [13670, 4 / 15], [22330, 4 / 15]);
const STARS = track([92, .037], [627, 0], [11373, 0], [11732, .016], [11959, .044], [12399, .143], [12729, .258], [13228, .5], [22772, .5], [23032, .364], [23356, .225], [23758, .101]);
const GLOW = track(...([[71, 1609540403], [310, 703969843], [565, 117167155], [730, 16770355], [11270, 16770355], [11397, 83679283], [11522, 268028723], [11690, 703969843], [11929, 1609540403], [12243, -1310226637], [12358, -857440717],
  [12512, -371166669], [12613, -153261261], [12732, -19242189], [12841, -19440589], [13035, -321760973], [13252, -1043577037], [13775, 918435635], [13888, 532362547], [14039, 163001139], [14192, 11744051], [21807, 11678515], [21961, 163001139],
  [22112, 532362547], [22225, 918435635], [22748, -1043577037], [22965, -321760973], [23159, -19440589], [23272, -19242189], [23488, -371166669], [23642, -857440717], [23757, -1310226637]] as [number, number][]).map(([t, c]) => [t, ...argb(c)] as [number, ...number[]]));

const mix = (k: number, a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * k), rgb = (v: number) => argb(v).slice(0, 3);
const gray = (c: number[], bright: number, k: number) => { const g = Math.min(1, (c[0] * .3 + c[1] * .59 + c[2] * .11) * bright); return [...mix(k, c.slice(0, 3), [g, g, g]), ...c.slice(3)]; };
/** цвет ясного неба биома по его температуре (calculateSkyColor) */
export function skyColor(temp: number): RGB { const t = Math.max(-1, Math.min(1, temp / 3)), h = (.62222224 - t * .05) * 6, s = .5 + t * .1, i = Math.floor(h), f = h - i; return ([[1, 1 - s * (1 - f), 1 - s], [1 - s * f, 1, 1 - s], [1 - s, 1, 1 - s * (1 - f)], [1 - s, 1 - s * f, 1], [1 - s * (1 - f), 1 - s, 1], [1, 1 - s, 1 - s * f]][i % 6]).map(v => Math.trunc(v * 255) / 255); }
/** Край (DimensionTypes.END): дымка, свет неба и свет, что есть всегда; небо чёрное, видно его только в цвете дымки */
export const END_LOOK = { fog: rgb(0x181318), shine: rgb(0xac60cd), dim: rgb(0x3f473f) };
/** вспышка в небе Края (EndFlashState): раз в 600 тиков, своя по времени и месту; сила 0…1, углы в градусах, на каком тике началась */
export function endFlash(t: number) {
  const n = Math.floor(t / 600), r = new GameRandom(BigInt(n)); r.float(); const from = r.int(201), long = 100 + r.int(Math.min(380, 600 - from) - 99), pitch = r.float() * 70 - 60, yaw = r.float() * 360 - 180, at = t - n * 600 - from;
  return { k: at >= 0 && at <= long ? Math.sin(at * Math.PI / long) : 0, pitch, yaw, start: n * 600 + from, long };
}
export const FOG_COLOR = 0xc0d8ff, CLOUD_Y = 192.33;
export type Look = { sun: number, moon: number, stars: number, sky: RGB, fog: RGB, /** с прозрачностью */ cloud: number[], glow: number[] };
/** вид неба: sky, fog — цвета биома; rain — 0…1, storm — сколько в этом грозы */
export function look(t: number, rain = 0, sky: RGB = skyColor(.8), fog: RGB = rgb(FOG_COLOR), storm = 0): Look {
  const sun = sunAngle(t), mul = (a: number[], b: number[]) => a.map((v, i) => v * b[i]); let S = mul(sky, SKY(t)), F = mul(fog, FOG(t)), C = [...CLOUD(t).map(v => v), Math.floor(.8 * 255) / 255], G = GLOW(t), B = STARS(t)[0];
  const soak = (k: number, wet: number[], sb: number, sk: number, cb: number, ck: number) => { if (k <= 0) return; S = mix(k, S, gray(S, sb, sk)); F = mix(k, F, mul(F, wet)); C = mix(k, C, gray(C, cb, ck)); G = mix(k, G, [...mul(G.slice(0, 3), wet), G[3]]); B *= 1 - k; };
  soak(rain - storm, [byte(.5), byte(.5), byte(.6)], .6, .75, .24, .5); soak(storm, [byte(.25), byte(.25), byte(.3)], .24, .94, .095, .94); // WeatherAttributes: сначала дождь, потом гроза
  return { sun, moon: (sun + 180) % 360, stars: B, sky: S, fog: F, cloud: C, glow: G };
}
const MOON = Math.floor(.48 * 255) / 255, SHINE = track([730, 1, 1, 1], [11270, 1, 1, 1], [13140, MOON, .24, 0], [22860, MOON, .24, 0]);
/** чем небо освещает блоки на экране: цвет, сила 0,24…1 и сколько в этом солнца (SKY_LIGHT_COLOR, SKY_LIGHT_FACTOR); дождь — на треть ближе к ночи */
export function skyShine(t: number, rain = 0, storm = 0): { rgb: RGB, k: number, sun: number } {
  let [c, k, sun] = SHINE(t); for (const w of [(rain - storm) * .3125, storm * DIM]) { c += (MOON - c) * w; k += (.24 - k) * w; } return { rgb: [c, c, 1], k, sun: sun * (1 - rain) };
}
/** погода: осадки, гроза */ export type Sky = boolean | 'storm'; const DIM = 135 / 256;
/** свет неба, 4…15 (SKY_LIGHT_LEVEL); дождь — темнее, гроза — ещё темнее */
export const skyLevel = (t: number, rain: Sky = false) => { const l = 15 * LEVEL(t)[0]; return rain ? l + (4 - l) * (rain === 'storm' ? DIM : .3125) : l; };
/** на сколько небо светит слабее, 0…11 (skyDarken) */
let asked: [number, Sky, number] = [-1, false, 0]; // спрашивают на каждую клетку света, а меняется раз в тик
export const darken = (t: number, rain: Sky = false) => { if (asked[0] !== t || asked[1] !== rain) asked = [t, rain, Math.floor(15 - skyLevel(t, rain) + 1e-6)]; return asked[2]; };
/** isDarkOutside: ночь для мобов — примерно с 12523 по 23477 */
export const dark = (t: number, rain: Sky = false) => darken(t, rain) >= 4;
const during = (a: number, b: number) => (t: number) => at(t) >= a && at(t) < b;
/** нежить не горит (наоборот к MONSTERS_BURN); пчёлы сидят в улье; скрипун проснулся */
export const unburnt = during(12542, 23460), hiveTime = unburnt, creaks = during(12600, 23401);

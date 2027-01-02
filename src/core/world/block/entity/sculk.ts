// Датчики и крикун скалка (SculkSensorBlockEntity, CalibratedSculkSensorBlockEntity, SculkShriekerBlockEntity): слушают вибрации (../../vibrations.ts) и говорят о них миру.
// Датчик: услышал → сигнал тем сильнее, чем ближе шумело, аметист рядом повторяет вибрацию дальше. Крикун слышит только датчики и только если шумел игрок:
// кричит 90 тиков и предупреждает; на четвёртое предупреждение из земли вылезает хранитель. Данные клетки — как в файле игры: last_vibration_frequency, warning_level
import type { Ent } from '../../../entity/base.ts';
import type { GameRandom } from '../../../random.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import type { Container } from '../../containers.ts';
import { FREQ, type Ear, type Noise, type Wave } from '../../vibrations.ts';
import { seek } from './creakingHeart.ts';
import { D, OPP, put, type Box, type Entry, type Part } from './box.ts';

/** что даёт ядро: слушать; шумнуть; вибрация летит к клетке; сигнал в клетку сзади; игрок ли это (сам, верхом, его снаряд или предмет); может ли хранитель прийти (не мирная сложность);
 *  предупредить — какое по счёту (0 — рано или хранитель уже рядом); хранитель вылезает; тьма вокруг; звук; крик (частицы); случайное (в сверке — от зерна 0) */
export type SculkEnv = {
  listen: (e: Ear) => void, /** тик слушающего */ pass: (e: Ear) => void, noise: (ev: Noise, at: number[], who: Ent | null, state?: string) => void, flies: (from: number[], to: number[], ticks: number) => void, back: (x: number, y: number, z: number, side: string) => number,
  player: (who: Ent | null) => boolean, harsh: () => boolean, warn: (at: number[]) => number, warden: (at: number[], yaw: number) => boolean, dark: (at: number[]) => void, sound: (x: number, y: number, z: number, ev: string, vol: number, pitch: number) => void, shriek: (x: number, y: number, z: number) => void, dice: () => GameRandom,
};
export type Listens = { ear: Ear, /** крикун: какое предупреждение; кричит и может звать (null — не кричит) */ warn: number, loud: boolean | null };
const prop = (s: string | undefined, k: string) => RegExp(`[\\[,]${k}=(\\w+)`).exec(s ?? '')?.[1], mid = (p: Part) => [p.x + .5, p.y + .5, p.z + .5];
const SIDES = ['down', 'up', 'north', 'south', 'west', 'east'], REPLY = ['', 'nearby_close', 'nearby_closer', 'nearby_closest', 'listening_angry'];
/** высота резонанса по частоте (RESONANCE_PITCH_BEND) */ const TONES = [0, 0, 2, 4, 6, 7, 9, 10, 12, 14, 15, 18, 19, 21, 22, 24];
/** getRedstoneStrengthForDistance */ export const strength = (far: number, range: number) => Math.max(1, 15 - Math.floor(15 / range * far));
const own = (r: BlockEntities, k: string) => r.entry(k)?.own as Listens | undefined, busy = (h: Entry) => { const { ear } = h.own as Listens; return !!(ear.wave || ear.best); };
/** общее: слушает, пока блок стоит и его кусок не спит */
function hear(r: BlockEntities, p: Part, range: number, more: Pick<Ear, 'hears' | 'can' | 'got' | 'wary'>): Listens {
  const at = mid(p), o: Listens = { warn: 0, loud: null, ear: { at: () => at, range, gone: () => own(r, p.k) !== o, flies: (from, ticks) => r.env.sculk?.flies(from, at, ticks), ...more } }; r.env.sculk?.listen(o.ear); return o;
}
const ticks = (r: BlockEntities, h: Entry) => { r.env.sculk?.pass((h.own as Listens).ear); return busy(h); };

/** SculkSensorBlock.activate */
function activate(r: BlockEntities, p: Part, w: Wave, cell: number[], range: number) {
  const env = r.env.sculk!, s = r.env.get(p.x, p.y, p.z); if (prop(s, 'sculk_sensor_phase') !== 'inactive') return; const n = FREQ[w.ev]; r.env.setData(p.k, { last_vibration_frequency: n } as Container);
  const far = Math.fround(Math.sqrt((cell[0] - p.x) ** 2 + (cell[1] - p.y) ** 2 + (cell[2] - p.z) ** 2)); r.env.place(p.x, p.y, p.z, put(put(s!, 'sculk_sensor_phase', 'active'), 'power', strength(far, range)));
  r.env.schedule(p.x, p.y, p.z, range === 16 ? 10 : 30); r.env.neighbors(p.x, p.y, p.z); r.env.neighbors(p.x, p.y - 1, p.z);
  for (const d of SIDES) { const x = p.x + D[d][0], y = p.y + D[d][1], z = p.z + D[d][2], q = r.env.get(x, y, z); if (!q || !/^minecraft:amethyst_block\b/.test(q)) continue; env.noise(`resonate_${n}` as Noise, [x + .5, y + .5, z + .5], w.who, q); env.sound(x, y, z, 'block.amethyst_block.resonate', 1, 2 ** ((TONES[n] - 12) / 12)); }
  env.noise('sculk_sensor_tendrils_clicking', mid(p), w.who);
}
const sense = (range: number): Box => ({
  load: (r, p) => hear(r, p, range, { wary: () => r.env.feat?.('avoid_vibration', {}),
    hears: ev => FREQ[ev] > 0, got: (w, cell) => activate(r, p, w, cell, range),
    can: (ev, c) => { const s = r.env.get(p.x, p.y, p.z); if ((ev === 'block_destroy' || ev === 'block_place') && c[0] === p.x && c[1] === p.y && c[2] === p.z || prop(s, 'sculk_sensor_phase') !== 'inactive') return false;
      if (range !== 16) return true; const side = OPP[prop(s, 'facing')!], only = r.env.sculk!.back(p.x + D[side][0], p.y + D[side][1], p.z + D[side][2], side); return !only || FREQ[ev] === only; }, // калиброванный: сигнал сзади — какую частоту слушать
  }),
  busy, idle: h => !busy(h), again: (r, h) => r.env.sculk?.listen((h.own as Listens).ear), tick: (_r, _p, _s, h) => ticks(_r, h),
});
export const sensor = sense(8), calibrated = sense(16);

/** canRespond */ const calls = (r: BlockEntities, s: string | undefined) => prop(s, 'can_summon') === 'true' && r.env.sculk!.harsh();
/** tryShriek: рядом с тем, кто может звать хранителя, — только если предупреждение засчитано */
export function shriek(r: BlockEntities, p: Part, who: Ent | null) {
  const o = own(r, p.k), env = r.env.sculk, s = r.env.get(p.x, p.y, p.z); if (!o || !env || !env.player(who) || prop(s, 'shrieking') !== 'false') return; o.warn = 0; const can = calls(r, s);
  if (can && !(o.warn = env.warn([p.x, p.y, p.z]))) return; r.env.setData(p.k, o.warn ? { warning_level: o.warn } as Container : null); o.loud = prop(s, 'can_summon') === 'true';
  r.env.quiet(p.x, p.y, p.z, put(s!, 'shrieking', true)); r.env.schedule(p.x, p.y, p.z, 90); env.shriek(p.x, p.y, p.z); env.noise('shriek', mid(p), who);
}
/** tryRespond: крик кончился (или крикуна сломали) — хранитель или его голос из глубины, и тьма */
export function respond(r: BlockEntities, p: Part, o = own(r, p.k)) {
  const env = r.env.sculk; if (!o || !env) return; const can = o.loud && env.harsh(); o.loud = null; if (!can || !o.warn) return; const dice = env.dice();
  if (o.warn < 4 || !seek(r, p, dice, 20, 5, 6, true, (at, yaw) => env.warden(at, yaw))) { const at = [p.x, p.y, p.z].map(v => v + dice.int(21) - 10); env.sound(at[0] - .5, at[1] - .5, at[2] - .5, 'entity.warden.' + REPLY[o.warn], 5, 1); } env.dark(mid(p));
}
export const shrieker: Box = {
  load: (r, p) => { const s = r.env.get(p.x, p.y, p.z), o = hear(r, p, 8, { hears: ev => ev === 'sculk_sensor_tendrils_clicking', can: (_ev, _c, who) => prop(r.env.get(p.x, p.y, p.z), 'shrieking') === 'false' && r.env.sculk!.player(who), got: w => shriek(r, p, w.owner ?? w.who) });
    o.warn = +((r.env.data(p.k) as { warning_level?: number } | undefined)?.warning_level ?? 0); if (prop(s, 'shrieking') === 'true') o.loud = prop(s, 'can_summon') === 'true'; return o; },
  busy, idle: h => !busy(h), again: (r, h) => r.env.sculk?.listen((h.own as Listens).ear), tick: (r, _p, _s, h) => ticks(r, h), gone: (r, p, o) => respond(r, p, o as Listens),
};

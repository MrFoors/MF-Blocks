// Головастик (Tadpole, TadpoleAi): рыба с памятью — плавает, идёт за комком слизи, через 20 минут (от слизи быстрее) — лягушка; водой из ведра — поймать, возраст в ведре остаётся
import { GameRandom } from '../../random.ts';
import { f32, freePosition, secTouch } from '../base.ts';
import type { Kind, Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { state, type Brain } from '../ai/brain.ts';
import { gaze, swimmer } from '../ai/swim.ts';
import { Mind, gate, mindOf, type Plan } from '../ai/mind.ts';
import { hurt, idleSensor, living, tempting } from '../ai/sensor.ts';
import { countdown, glance, panic, tempted } from '../ai/behavior/animal.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { paddle, walkOut } from '../ai/behavior/walk.ts';
import { turn } from '../monster/zombie.ts';
import { base, fish } from './fish.ts';
import { frogSkin } from './frog.ts';

const GROWS = 24000, S = state(() => ({ blow: null as { at: number, scary: boolean } | null })), ageOf = (e: Mob): number => e.mem?.age ?? 0;
const plan = (b: Brain): Plan => ({
  sensors: [living(b), idleSensor(), hurt(b, () => { const w = S(b).blow; return w?.scary ? { at: w.at, who: null } : null; }), tempting(b)], needs: {}, day: [[0, 'idle']], first: [['idle', []]],
  acts: [
    ['core', [[0, panic(b, 2)], [1, lookOut(b)], [2, walkOut(b)], [3, countdown(b, 'temptCd')]]],
    ['idle', [[0, glance(b, 6, [30, 60])], [1, tempted(b, 1.25)], [2, gate(b, ['!walk'], [[paddle(b, .5), 2], [follow(b, .5, 3), 3]], false, [], true)]]],
  ],
});
/** Tadpole.setAge: дорос — лягушка по биому; растёт из середины (fudgePositionAfterSizeChange) */
function age(w: Mobs, e: Mob, n: number) {
  (e.mem ??= {}).age = n; if (n < GROWS) return; const m = mindOf(w.brain(e)), r = m?.lvl, any = (k: number) => r && w.replay ? r.int(k) : Math.floor(w.env.random() * k), h = e.tall!, W = f32(e.wide! * 2);
  const f = turn(w, e, 'frog'), { get, minY, biome, sound } = w.env; any(1); f.skin = frogSkin(biome(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))); f.mem = { jumpCd: 100 + any(41) }; const FW = f32(f.wide! * 2), H = f32(f.tall!);
  const p = freePosition(get, minY, [f.x, f.y + h / 2, f.z], [f32(FW - W) + 1e-6, f32(H - h) + 1e-6], [FW, H]); if (p) { f.x = p[0]; f.y = p[1] - H / 2; f.z = p[2]; secTouch(f); } sound(f, 'entity.tadpole.grow_up', .15, 1);
}
export const tadpole: Kind = {
  ...fish, w: f32(.4), h: f32(.3), eye: f32(.19500001), hp: 6, speed: 1, xp: 0, loot: [], food: /^slime_ball$/, neck: 75, goals: base, steer: swimmer(1, .02, .1, true), gaze: b => gaze(b, 10),
  begin: (_w, _e, b) => { if (!mindOf(b)) new Mind(b, () => plan(b), new GameRandom(BigInt(Math.floor(b.env.random() * 2 ** 48))), b.env.time() - 1); },
  think: b => { const m = mindOf(b); if (b.env.taped()) m.lvl.seed(BigInt(b.e.tickCount * 31 + b.e.id)); m.tick(); m.choose(); },
  hurt: (_e, by, b, harm) => { const ok = harm(); if (ok) S(b).blow = { at: b.env.time(), scary: !by.fall && !by.mild }; return ok; },
  live: (w, e) => age(w, e, ageOf(e) + 1),
  use: (w, e, item, b) => {
    if (item === 'water_bucket') { w.env.sound(e, 'item.bucket.fill_tadpole', 1, 1); w.remove(e); return 'fish'; } if (item !== 'slime_ball') return null;
    for (let i = 0; i < 3; i++) b.rnd.double(); w.env.hearts(e, 1, true); age(w, e, ageOf(e) + Math.trunc(f32(Math.trunc(Math.max(0, GROWS - ageOf(e)) / 20) * f32(.1))) * 20); return 'fed';
  },
  sound: (_e, _b, what) => what === 'ambient' ? '' : 'tadpole.' + what, act: e => e.water > 0 ? 512 : 0,
};

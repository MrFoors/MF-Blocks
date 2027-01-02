// Зомби (Zombie), кадавр (Husk) и зомби-житель (ZombieVillager). Под водой зомби становится утопленником, кадавр — зомби. ponytail: маленький зомби не ездит на курице
import { f32, nm } from '../base.ts';
import { griefs, drop, monster, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { add } from '../npc/gossip.ts';
import { JOBS, clothesOf } from '../npc/job.ts';
import { MOVE, dist2, state, type Brain } from '../ai/brain.ts';
import type { Path } from '../ai/path.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { stroll, visit } from '../ai/goal/move.ts';
import { EGGS } from '../../world/turtleEgg.ts';
import { axe } from '../ai/goal/raid.ts';
import { avenge, eggling, player, prey } from '../ai/goal/target.ts';

/** ZombieAttackTurtleEggGoal (RemoveBlockGoal): видит яйца черепахи в 24 блоках — идёт и топчет: три секунды прыгает на них, и нет всей кладки */
export function turtleEggs(b: Brain, prio: number) {
  const { e, env, rnd: r } = b, is = (p: number[]) => EGGS.test(env.get(p[0], p[1], p[2]) ?? ''); let t = 0;
  visit(b, prio, { speed: 1, range: 24, high: 3, near: 1.14, every: 40, again: 10, may: () => true, start: () => { t = 0; }, stop: () => { e.fall = 1; }, at: () => {}, any: () => griefs(env) && env.eggs(), fits: (x, y, z) => is([x, y, z]) && !env.get(x, y + 1, z) && !env.get(x, y + 2, z),
    then: there => {
      if (!there) return; const [x, y, z] = b.cell(), p = [[x, y, z], [x, y - 1, z], [x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y - 2, z]].find(is); if (!p) return;
      if (t > 0) { e.vy = .3; r.float(); r.float(); r.float(); }
      if (t % 2 === 0) { e.vy = -.3; if (t % 6 === 0) { env.sound(e, 'entity.zombie.destroy_egg', .5, .9 + r.float() * .2); env.dig(p[0], p[1], p[2], env.get(p[0], p[1], p[2])!); } }
      if (t > 60) { env.set(p[0], p[1], p[2], null); for (let i = 0; i < 60; i++) r.gauss(); env.puff(p[0] + .5, p[1], p[2] + .5); env.sound(e, 'entity.turtle.egg_break', .7, .9 + env.random() * .2); }
      t++;
    } });
}
/** MoveThroughVillageGoal: ночью идёт по деревне от одного занятого места (кровати, рабочего блока, колокола) к другому. Кто ломает двери — идёт и через закрытые */
function prowl(b: Brain, prio: number) {
  const { env } = b, seen: string[] = []; let to = [0, 0, 0], path: Path | null = null; const near = (d: number) => dist2(b.e, to[0] + .5, to[1] + .5, to[2] + .5) < d * d;
  const spot = (c: number[]) => env.places.near(c, 10, () => true, 'taken').find(p => !seen.includes(p.at.join()))?.at;
  b.goal(prio, MOVE, {
    can: () => {
      if (seen.length > 15) seen.shift(); const c = b.cell(); if (!env.night() || env.places.far(c) > 6) return false;
      const p = b.pick(15, 7, true, q => { const s = env.places.village(q) && spot(q); return s ? -((s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2) : -Infinity; }), s = p && spot(p); if (!s) return false;
      to = s; b.doors = !!b.e.rams; path = b.create(s, 0); b.doors = true; // дальше в игре он так и считает двери проходимыми: стоит у закрытой
      if (!path) { const q = b.toward(s[0] + .5 - b.e.x, s[2] + .5 - b.e.z, 10, 7); if (!q) return false; b.doors = !!b.e.rams; path = b.create(q, 0); b.doors = true; }
      const door = path?.nodes.find(n => /(?<!iron)_door$/.test(nm(env.get(n.x, n.y + 1, n.z)))); if (door) path = b.create([door.x, door.y, door.z], 0); return !!path;
    },
    go: () => !b.done() && !near(b.e.wide! * 2 + 4), start: () => { b.walkOn(path, 1); }, stop: () => { if (b.done() || near(4)) seen.push(to.join()); },
  });
}

/** killedEntity: убил жителя — на сложной всегда, на нормальной через раз тот становится зомби-жителем: одежда, профессия, сделки и сплетни — те же (Mob.convertTo) */
function infect(w: Mobs, e: Mob, o: Mob, b: Brain) {
  const hard = w.env.diff(); if (o.type !== 'villager' || hard < 2 || hard < 3 && b.rnd.int(2) === 1) return;
  turn(w, o, 'zombie_villager'); w.env.sound(e, 'entity.zombie.infect', 2, 1 + (w.env.random() - w.env.random()) * .2);
}
/** Mob.convertTo: стал другим мобом */
export function turn(w: Mobs, o: Mob, type: string) {
  const c = w.born(type, o.x, o.y, o.z); for (const k of ['rot', 'yaw', 'pitch', 'vx', 'vy', 'vz', 'fall', 'onGround', 'hurt', 'cd', 'byPlayer', 'vil', 'fx', 'leash', 'name', 'worn', 'tool', 'picks', 'sure', 'keep'] as const) (c as any)[k] = o[k];
  if (o.age < 0) w.setAge(c, type === 'villager' ? -24000 : -1); w.temper(c, true); if (o.rams && type === 'zombie') w.ram(c); w.remove(o); return c;
}
/** глаза под водой: сейчас и тик назад (wasEyeInWater); был ли в воде в начале тика */
export const SOAK = state(() => ({ eye: false, was: false, wet: false }));
export const soak = (w: Mobs, e: Mob, b: Brain) => { const s = SOAK(b), now = w.dunked(e); s.was = s.wet ? s.eye : now; s.eye = now; };
/** ConversionTracker: 30 секунд с головой под водой, потом 15 секунд трясётся — и превратился */
const drowns = (type: string, ev: string) => (w: Mobs, e: Mob, b: Brain) => {
  const s = SOAK(b); if (e.hp <= 0) return; if (!(s.wet ? s.eye : w.dunked(e))) { e.life = -1; return; }
  e.life = (e.life ?? 0) + 1; if (e.life > 900) w.env.sound(turn(w, e, type), 'entity.' + ev, 2, 1 + (w.env.random() - w.env.random()) * .2);
};

export const zombie: Kind = {
  ...monster, w: .6, h: 1.95, eye: 1.74, hp: 20, armor: 2, swims: false, gills: true, undead: true, ignites: true, speed: f32(.23), range: 35, hit: 3,
  baby: [.49, .98, .775], ageless: true, xp: e => e.age < 0 ? 12 : 5, slew: infect,
  loot: [drop('rotten_flesh', 0, 2), drop('iron_ingot|carrot|potato', 1, 1, { player: true, chance: .025 })],
  begin: soak, wake: (_w, e, b) => { SOAK(b).wet = e.water > 0; }, tick: drowns('drowned', 'zombie.converted_to_drowned'), act: e => (e.life ?? 0) > 599 ? 64 : 0,
  goals: b => { turtleEggs(b, 4); watch(b, 8, 8); idle(b, 8); melee(b, 3, { arms: true }); prowl(b, 6); stroll(b, 7); avenge(b, 1, true); player(b, 2); prey(b, 3, /^(villager|wandering_trader)$/, false); prey(b, 3, /^iron_golem$/); eggling(b, 5); axe(b); }, maxHp: e => e.full ?? 20,
};
export const husk: Kind = { ...zombie, undead: false, baby: [.49, .98, .825], bane: { id: 'hunger', ticks: [0, 0, 140, 280] }, tick: drowns('zombie', 'husk.converted_to_zombie') };
/** ZombieVillager.tick: лечится; рядом кровати и железные решётки — изредка чуть быстрее. Вылечен — житель с той же одеждой, сделками и славой, а игроку благодарен */
function heal(w: Mobs, e: Mob, b: Brain) {
  if (!(e.cure! > 0) || e.hp <= 0) return; let n = 1; const [x, y, z] = [e.x, e.y, e.z].map(v => Math.trunc(v) - 4), r = b.rnd; // (int) — к нулю
  if (r.float() < f32(.01)) for (let i = 0, k = 0; i < 512 && k < 14; i++) if (/^iron_bars$|_bed$/.test(nm(w.env.get(x + (i >> 6), y + (i >> 3 & 7), z + (i & 7))))) { if (r.float() < f32(.3)) n++; k++; }
  e.cure! -= n; if (e.cure! > 0) return; const c = turn(w, e, 'villager'); add(c, -1, 'major_positive', 20); add(c, -1, 'minor_positive', 25); w.env.feat?.('cured_zombie_villager', {}); w.afflict(c, 'nausea', 200); w.env.sound(c, 'entity.zombie_villager.converted', 2, 1 + (w.env.random() - w.env.random()) * .2); return true; // 1027
}
export const zombie_villager: Kind = {
  ...zombie, tick: undefined, begin: (w, e, b) => { if (heal(w, e, b)) return true; soak(w, e, b); }, act: e => e.cure! > 0 ? 64 : 0,
  use: (w, e, item, b) => { if (item !== 'golden_apple') return undefined; if (!e.fx?.has('weakness')) return null; e.cure = b.rnd.int(2401) + 3600; e.fx.clear('weakness'); w.afflict(e, 'strength', e.cure); w.env.sound(e, 'entity.zombie_villager.cure', 1 + Math.random(), Math.random() * .7 + .3); w.changed.add(e); return 'fed'; },
  baby: [.49, .98, .67], tone: (e, r) => f32(f32(f32(r.float() - r.float()) * f32(.2)) + (e.age < 0 ? 2 : 1)),
  hatch: (w, e, x, y, z) => { const l = ['none', ...JOBS, 'nitwit']; e.vil = { type: clothesOf(w.env.biome(x, y, z)), job: l[Math.floor(w.env.random() * l.length)], rank: 1, xp: 0 }; },
  coat: e => { const v = e.vil; return v ? [v.type, v.job, v.rank].join(':') : 'plains:none:1'; },
};

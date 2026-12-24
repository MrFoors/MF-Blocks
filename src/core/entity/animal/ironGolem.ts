// Железный голем (IronGolem): бьёт монстров, подбрасывая; бродит по деревне, дарит мак; ранят его медленно, чинится слитком. Собирают — block/pumpkin.ts
// В деревне его зовут жители — npc/gossip.ts
import { box, f32, onPos } from '../base.ts';
import { opinion, wantsGolem } from '../npc/gossip.ts';
import { GameRandom } from '../../random.ts';
import { ENEMY, drop, shaky, type Ent, type Kind, type Mob } from '../mob.ts';
import { LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { atPlayer, updateAnger } from '../ai/anger.ts';
import { chase, melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { avenge, keep, player, prey } from '../ai/goal/target.ts';

const S = state(() => ({ /** протягивает мак */ flower: false }));
/** SectionPos.cube: участки 16×16×16 вокруг (на 2 в каждую сторону) — угол каждого; x меняется первым */
const sections = (b: Brain) => { const c = b.cell().map(v => v >> 4), l: number[][] = []; for (let z = -2; z <= 2; z++) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) l.push([(c[0] + x) * 16, (c[1] + y) * 16, (c[2] + z) * 16]); return l; };
const toward = (b: Brain, c: number[], land = false) => b.toward(c[0] + .5 - b.e.x, c[2] + .5 - b.e.z, 10, 7, land);
/** RandomStrollGoal без проверки, далеко ли игрок */
function roam(b: Brain, prio: number, odds: number, spot: () => number[] | null | undefined, ok: () => boolean = () => true) {
  let to: number[] | null | undefined; b.goal(prio, MOVE, { can: () => ok() && b.rnd.int(odds) === 0 && !!(to = spot()), go: () => !b.done(), start: () => { b.moveTo(to!, .6); }, stop: () => { b.path = null; } });
}
/** MoveBackToVillageGoal: вышел из деревни — к ближайшему её участку */
const goBack = (b: Brain, prio: number) => roam(b, prio, 5, () => {
  const { places } = b.env, here = places.far(b.cell()); let best: number[] | null = null, d = here; for (const s of sections(b)) { const f = places.far(s); if (f < d) { d = f; best = s; } } return best && toward(b, [best[0] + 8, best[1] + 8, best[2] + 8]);
}, () => !b.env.places.village(b.cell()));
/** GolemRandomStrollInVillageGoal: 30 % — куда угодно, иначе к занятому месту деревни (кровать, рабочий блок) или к жителю, который хочет голема */
const patrol = (b: Brain, prio: number) => roam(b, prio, 120, () => {
  const { env } = b, r = new GameRandom(BigInt(env.taped() ? b.e.tickCount * 31 + b.e.id : Math.floor(env.random() * 2 ** 48))), any = () => b.land(10, 7); // случайное — мира, а не моба
  if (r.float() < f32(.3)) return any(); const folkFirst = r.float() < f32(.7);
  const folk = () => { const l = env.kin(b.e, 32, 32, /^villager$/).filter(o => wantsGolem(env.mind(o))); if (!l.length) return null; const o = l[r.int(l.length)]; return b.toward(o.x - b.e.x, o.z - b.e.z, 10, 7, true); };
  const work = () => { const l = sections(b).filter(s => env.places.far(s) === 0); if (!l.length) return null;
    const s = l[r.int(l.length)], p = env.places.near([s[0] + 8, s[1] + 8, s[2] + 8], 8, () => true, 'taken'); return p.length ? toward(b, p[r.int(p.length)].at, true) : null; };
  return (folkFirst ? folk() ?? work() : work() ?? folk()) ?? any();
});
/** OfferFlowerGoal: днём изредка протягивает мак жителю или медному голему (тот носит его на макушке) — 20 секунд */
function offer(b: Brain, prio: number) {
  let t: Mob | null = null, n = 0; const s = S(b);
  b.goal(prio, MOVE | LOOK, {
    can: () => { if (b.env.night() || b.rnd.int(8000) !== 0) return false; t = null; for (const o of b.env.kin(b.e, 6, 2, /^(villager|copper_golem)$/)) if (o.hp > 0 && b.far(o) <= 36 && b.see(o) && (!t || b.far(o) < b.far(t))) t = o; return !!t; },
    go: () => n > 0, start: () => { n = 200; s.flower = true; }, stop: () => { s.flower = false; if (n === 0 && t?.type === 'copper_golem' && !t.bloom && b.env.kin(b.e, 6, 2, /^copper_golem$/).includes(t)) t.bloom = true; t = null; }, tick: () => { if (t) b.watch(t, 30, 30); n--; },
  });
}
/** DefendVillageTargetGoal: игрок обидел жителя, которого голем видит, — враг, и насовсем */
function defend(b: Brain, prio: number) {
  let mad = false; const st = { un: 0, lim: 30, id: null };
  b.hunt(prio, {
    can: () => { const p = b.enemy(-1); if (!mad && p && b.far(p) <= 4096) { const a = box(b.e); mad = p.x >= a[0] - 10 && p.x < a[3] + 10 && p.y >= a[1] - 8 && p.y < a[4] + 8 && p.z >= a[2] - 10 && p.z < a[5] + 10 && b.see(p) && b.env.kin(b.e, 10, 8, /^villager$/).some(o => o.hp > 0 && opinion(o) <= -100 && b.see(o)); } return mad && !!p; },
    go: () => keep(b, st, false), start: () => { b.foe = -1; }, stop: () => { b.foe = null; },
  });
}
/** Crackiness: 0 — цел, 1…3 — трещины */
const cracks = (e: Mob) => { const k = e.hp / 100; return k < .25 ? 3 : k < .5 ? 2 : k < .75 ? 1 : 0; };

export const iron_golem: Kind = {
  w: 1.4, h: 2.7, eye: f32(f32(2.7) * f32(.85)), hp: 100, step: 1, quiet: 120, mute: true, xp: 0, swims: false, gills: true, noFall: true, heavy: 1, speed: .25, loot: [drop('poppy', 0, 2), drop('iron_ingot', 3, 5)],
  value: () => 0,
  goals: b => {
    melee(b, 1, { always: true }); chase(b, 2, .9, 32); goBack(b, 2); patrol(b, 4); offer(b, 5); watch(b, 7, 6); idle(b, 8);
    defend(b, 1); avenge(b, 2); player(b, 3, () => false, () => !b.e.made && atPlayer(b)); prey(b, 3, ENEMY, false, 3);
  },
  spares: (e, id, o) => id < 0 ? !!e.made : o?.type === 'creeper', // canAttack: собранный игроком его не тронет, крипера — никто из них
  begin: (w, e, b) => { // canSpawnSprintParticle: на ходу изредка крошки из-под ног. ponytail: только тратит случайное, крошек пока не видно
    if (e.vx * e.vx + e.vz * e.vz > f32(2.5000003e-7) && b.rnd.int(5) === 0) { const s = w.env.get(...onPos(e, f32(.2), w.env.get)); if (s && !/^(minecraft:)?(air|water|lava|barrier|light|structure_void)\b/.test(s)) { b.rnd.double(); b.rnd.double(); } }
    return false;
  },
  power: (_e, b) => 7.5 + b.rnd.int(15), lift: f32(.4), swing: 'iron_golem.attack',
  bumps: (w, e, o, b) => { if (ENEMY.test(o.type) && b.rnd.int(20) === 0) b.foe = o.id; w.kind(o).bumped?.(w, o, e as Ent, w.brain(o)); }, // doPush
  live: (_w, _e, b) => updateAnger(b), tread: (w, e) => w.env.sound(e, 'entity.iron_golem.step', 1, 1),
  use: (w, e, item, b) => { if (item !== 'iron_ingot' || e.hp >= 100) return null; e.hp = Math.min(100, e.hp + 25); w.env.sound(e, 'entity.iron_golem.repair', 1, shaky(b.rnd)); return 'fed'; },
  hurt: (e, _by, b, harm) => { const was = cracks(e), ok = harm(); if (ok && cracks(e) !== was) b.env.sound(e, 'entity.iron_golem.damage', 1, 1); return ok; },
  coat: e => String(cracks(e)), act: (_e, b) => S(b).flower ? 64 : 0,
};

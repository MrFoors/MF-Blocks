// Цели приручённых (TamableAnimal): сидеть, идти за хозяином, заступаться. Хозяин — всегда игрок
import { box, boxesNear, nm, secTouch } from '../../base.ts';
import { JUMP, LOOK, MOVE, foot, type Brain } from '../brain.ts';
import { owned } from '../../mob.ts';
import { keep } from './target.ts';
import { PT, pathType } from '../path.ts';

const owner = (b: Brain) => b.e.tame ? b.env.player() : null;
const farOwner = (b: Brain) => { const o = owner(b); return !!o && b.far(o) >= 144; };

/** TamableAnimal.tryToTeleportToOwner: 10 попыток встать в 2–3 блоках от него */
function toOwner(b: Brain) {
  const o = owner(b), { e, rnd: r } = b, { get, minY } = b.env; if (!o) return; const c = foot(o);
  for (let i = 0; i < 10; i++) {
    const X = r.int(7) - 3, Z = r.int(7) - 3; if (Math.abs(X) < 2 && Math.abs(Z) < 2) continue; const x = c[0] + X, y = c[1] + r.int(3) - 1, z = c[2] + Z;
    if (pathType(get, minY, x, y, z) !== PT.WALKABLE || b.m.nav !== 'fly' && /_leaves$/.test(nm(get(x, y - 1, z)))) continue; const q = b.cell(), a = box(e).map((v, k) => v + [x, y, z][k % 3] - q[k % 3]);
    if (boxesNear(get, minY, a, [0, 0, 0]).some(b => b[0] < a[3] - 1e-7 && b[3] > a[0] + 1e-7 && b[1] < a[4] - 1e-7 && b[4] > a[1] + 1e-7 && b[2] < a[5] - 1e-7 && b[5] > a[2] + 1e-7)) continue;
    e.x = e.xo = x + .5; e.y = e.yo = y; e.z = e.zo = z + .5; e.path = []; secTouch(e); b.path = null; return;
  }
}
/** TamableAnimalPanicGoal: убегая, не теряет хозяина */
export const keepOwner = (b: Brain) => () => { if (!b.e.sit && farOwner(b)) toOwner(b); };

/** SitWhenOrderedToGoal: велено сидеть — сидит; хозяина ранили рядом — встаёт */
export function sit(b: Brain, prio: number) {
  const { e } = b;
  b.goal(prio, JUMP | MOVE, {
    can: () => { if (!e.sit && !e.tame || e.water > 0 || !e.onGround) return false; const o = owner(b); return !o ? true : b.far(o) < 144 && b.env.feud().by ? false : !!e.sit; },
    go: () => !!e.sit, start: () => { b.path = null; e.pose = true; }, stop: () => { e.pose = false; },
  });
}

/** FollowOwnerGoal: дальше 10 блоков — идёт (вода не помеха), пока не ближе near; дальше 12 — переносится */
export function followOwner(b: Brain, prio: number, near: number, from = 10) {
  const { e } = b; let t = 0;
  b.goal(prio, MOVE | LOOK, {
    can: () => { const o = owner(b); return !!o && !e.sit && !e.leash && b.far(o) >= from * from; }, go: () => { const o = owner(b); return !b.done() && !e.sit && !e.leash && !!o && b.far(o) > near * near; },
    start: () => { t = 0; b.malus = { ...b.m.malus, [PT.WATER]: 0 }; }, stop: () => { b.path = null; b.malus = b.m.malus; },
    tick: () => { const o = owner(b); if (!o) return; const gone = farOwner(b); if (!gone) b.watch(o); if (--t <= 0) { t = 5; if (gone) toOwner(b); else b.moveToward(foot(o), 1); } },
  });
}

/** OwnerHurtByTargetGoal ('by') и OwnerHurtTargetGoal ('hit'): нападает на того, кто ранил хозяина или кого ударил он; криперов и чужих питомцев не трогает */
export function protect(b: Brain, prio: number, who: 'by' | 'hit') {
  const { e, env } = b, st = { un: 0, lim: 0, id: null as number | null }; let at = 0;
  b.hunt(prio, {
    can: () => { if (!e.tame || e.sit || !owner(b)) return false; const f = env.feud()[who], t = f && env.find(f.id); return !!f && f.at !== at && !!t && t !== e && b.see(t) && t.type !== 'creeper' && !owned(t); },
    go: () => keep(b, st, false), stop: () => { b.foe = st.id = null; }, start: () => { const f = env.feud()[who]!; b.foe = st.id = f.id; at = f.at; },
  });
}

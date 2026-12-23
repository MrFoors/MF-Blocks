// Пузырёк опыта (ThrownExperienceBottle): разбивается — шарики опыта
import { f32 } from '../base.ts';
import { award, type Orb } from '../experienceOrb.ts';
import type { Shots } from './projectile.ts';
import type { Throw, Thrown } from './throw.ts';

/** ThrownExperienceBottle.onHit: 3…11 очков, шары по ExperienceOrb.awardWithDirection — от грани наружу */
/** dir: грань блока (номер 0…5) или направление (в сущность — против скорости пузырька, awardWithDirection) */
function smash(w: Shots, e: Thrown, p: number[], face: number | number[]) {
  w.env.sound?.(e, 'entity.splash_potion.break', 1, Math.random() * .1 + .9); // 1053
  if (w.orbs) { // сверка: шары этого пузырька — в первом тике записи с шарами, рядом с точкой удара
    const g = w.orbs.find(t => t.length); if (!g) return;
    const mine = g.filter(q => Math.abs(q[2] - p[0]) < 1 && Math.abs(q[3] - p[1]) < 1 && Math.abs(q[4] - p[2]) < 1); for (const q of mine) g.splice(g.indexOf(q), 1);
    for (const s of mine) { // по порядку записи: шар может влиться в шар этого же пузырька
      if (s[1] === 'experience_orb_merge') { const o = w.env.list.find(q => q.id === s[0] && q.kind === 'xp') as Orb | undefined; if (o) { o.count++; o.age = 0; w.changed.add(o); } } // tryMergeToExisting
      else if (s[1] === 'experience_orb') { const [v, c] = (s[8] ?? '1:1').split(':').map(Number); w.add<Orb>({ ...w.base(s[0], s[2], s[3], s[4], [s[5], s[6], s[7]]), kind: 'xp', value: v, count: c || 1, age: 0 }); } }
    return;
  }
  const R = w.env.random, n = [0, 0, 0]; if (Array.isArray(face)) n.splice(0, 3, ...face); else n[face >> 1] = face & 1 ? 1 : -1;
  award(w, p[0] + n[0] * .25, p[1] + n[1] * .25, p[2] + n[2] * .25, 3 + Math.floor(R() * 5) + Math.floor(R() * 5), n);
}
export const experience_bottle: Throw = { gravity: .07, power: f32(.7), lift: -20, spread: 3, jet: f32(f32(1.1) * f32(1.25)), hit: (w, e, _from, at, out) => smash(w, e, at, out) };

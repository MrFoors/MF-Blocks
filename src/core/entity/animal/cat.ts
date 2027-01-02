// Кошка (Cat): приманивается рыбой, садится на сундук, ложится на кровать; бродячая боится игрока.
// ponytail: спать у хозяина — когда он сможет лечь в кровать
import { f32, nm } from '../base.ts';
import { animal, drop, dyeOf, mixed, type Kind } from '../mob.ts';
import { FOOD } from '../../world/gen/items.ts';
import { JUMP, LOOK, MOVE, dist2, foot, state, type Brain } from '../ai/brain.ts';
import { breed } from '../ai/goal/animal.ts';
import { watch } from '../ai/goal/look.ts';
import { avoid, float, panic, player, stroll } from '../ai/goal/move.ts';
import { followOwner, keepOwner, sit } from '../ai/goal/owner.ts';
import { hatchling, wildPrey } from '../ai/goal/target.ts';
import { leap, pounce } from '../ai/goal/attack.ts';
import { hungry, petCoat, petVoice, prowls } from './pet.ts';

const S = state(() => ({ /** лежит, крадётся, идёт за рыбой */ lying: false, sneaks: false, lured: false }));
const FISH = /^(cod|salmon)$/, SNEAK = .6, WALK = .8, RUN = 1.33;
/** окрасы (CatVariants; полностью чёрная — у хижины ведьмы и в полнолуние) */
const CATS = ['tabby', 'black', 'red', 'siamese', 'british_shorthair', 'calico', 'persian', 'ragdoll', 'white', 'jellie'];

/** CatTemptGoal: рыба в руке; ближе 6 блоков пугается, если игрок шевельнулся или повернулся, — пока не привыкла */
function lure(b: Brain, prio: number) {
  const { e, env, rnd: r } = b, s = S(b); let calm = 0, at = [0, 0, 0], rot = [0, 0], trust = false;
  const near = () => { if (calm > 0) { calm--; return false; } const p = env.player(); return !!p && b.far(p) <= 100 && env.hold().some(h => FISH.test(h)) && !e.tame; };
  b.goal(prio, MOVE | LOOK, {
    can: near,
    go: () => {
      const p = env.player(); if (!p) return false;
      if (!trust) {
        const g = env.gaze() ?? rot;
        if (b.far(p) >= 36) at = [p.x, p.y, p.z]; else if (dist2(p, at[0], at[1], at[2]) > .010000000000000002 || Math.abs(g[1] - rot[1]) > 5 || Math.abs(g[0] - rot[0]) > 5) return false;
        rot = [...g];
      }
      return near();
    },
    start: () => { const p = env.player()!; at = [p.x, p.y, p.z]; s.lured = true; }, stop: () => { b.path = null; calm = 50; s.lured = false; },
    tick: () => {
      const p = env.player(); if (!p) return; b.watch(p, 95); if (b.far(p) < 6.25) b.path = null; else b.moveToward(foot(p), SNEAK);
      if (!trust && r.int(300) === 0) trust = true; else if (r.int(250) === 0) trust = false;
    },
  });
}
/** MoveToBlockGoal: ищет блок в 8 клетках, идёт на него и сидит (CatSitOnBlockGoal) или лежит (bed — CatLieOnBlockGoal) минуту-другую */
function perch(b: Brain, prio: number, speed: number, from: number, high: number, bed: boolean) {
  const { e, env, rnd: r } = b, s = S(b); let next = 0, tries = 0, stay = 0, at = [0, 0, 0];
  const fits = (x: number, y: number, z: number) => {
    const q = env.get(x, y, z), n = nm(q); if (env.get(x, y + 1, z)) return false;
    return /_bed$/.test(n) ? bed || !/part=head/.test(q!) : !bed && (n === 'chest' || n === 'furnace' && /lit=true/.test(q!));
  };
  const turn = (v: number) => v > 0 ? -v : 1 - v; // 0, 1, −1, 2, −2…
  const find = () => {
    const c = b.cell();
    for (let y = from; y <= high; y = turn(y)) for (let q = 0; q < 8; q++) for (let x = 0; x <= q; x = turn(x)) for (let z = x < q && x > -q ? q : 0; z <= q; z = turn(z))
      if (fits(c[0] + x, c[1] + y - 1, c[2] + z)) { at = [c[0] + x, c[1] + y - 1, c[2] + z]; return true; }
    return false;
  };
  const walk = () => b.moveTo([at[0], at[1] + 1, at[2]], speed), rest = (on: boolean) => { if (bed) { e.pose = false; s.lying = on; } else e.pose = on; };
  b.goal(prio, JUMP | MOVE, {
    every: true, can: () => { if (!e.tame || e.sit || bed && s.lying) return false; if (next > 0) { next--; return false; } next = bed ? 40 : Math.ceil((200 + r.int(200)) / 2); return find(); },
    go: () => tries >= -stay && tries <= 1200 && fits(at[0], at[1], at[2]),
    start: () => { walk(); tries = 0; stay = r.int(r.int(1200) + 1200) + 1200; e.pose = false; }, stop: () => { if (bed) s.lying = false; else e.pose = false; },
    tick: () => { const on = dist2(e, at[0] + .5, at[1] + 1.5, at[2] + .5) < 1; if (on) tries--; else if (++tries % 40 === 0) walk(); rest(on); },
  });
}

export const cat: Kind = {
  ...animal, w: .6, h: .7, eye: .35, baby: [.3, .35, .34375], hp: 10, speed: f32(.3), hit: 3, noFall: true, plainSteps: true, tame: true, food: FISH, loot: [drop('string', 0, 2)],
  goals: b => {
    float(b); panic(b, 1.5, keepOwner(b)); sit(b, 2); lure(b, 4); perch(b, 5, 1.1, -2, 6, true); followOwner(b, 6, 5); perch(b, 7, WALK, 0, 1, false); leap(b, 8, f32(.3)); pounce(b, 9);
    breed(b, 10, WALK, o => !!o.tame && !o.pose, () => !!b.e.tame); stroll(b, 11, WALK, f32(1.0000001e-5)); watch(b, 12, 10);
    const near = player(b, 16); avoid(b, 4, 16, WALK, RUN, () => b.e.tame ? null : near(), () => !!b.e.tame);
    wildPrey(b, 1, /^rabbit$/); wildPrey(b, 1, /^turtle$/, hatchling);
  },
  think: b => { S(b).sneaks = prowls(b); }, // customServerAiStep
  hatch: (w, e) => { e.color = 'red'; const l = w.env.full?.() ? [...CATS, 'all_black'] : CATS; e.skin = l[Math.floor(w.env.random() * l.length)]; /* ponytail: в хижине ведьмы — как везде, а в игре там всегда чёрная */ e.voiced = w.env.random() < .5 ? '' : 'royal'; },
  child: (w, a, b, r) => { const skin = (r.int(2) ? a : b).skin; return a.tame ? { skin, tame: true, color: mixed(a.color, b.color, w.env.random) } : { skin, color: 'red' }; },
  ate: (w, e) => w.env.sound(e, `entity.${petVoice(e)}.eat`, 1, 1),
  use: (w, e, item, b) => { // Cat.mobInteract
    const food = FISH.test(item), dye = dyeOf(item);
    if (!e.tame) { if (!food) return; if (b.rnd.int(3) === 0) { e.tame = e.sit = true; w.env.hearts(e, 7); } else w.env.smoke(e); cat.ate!(w, e); return 'fed'; }
    if (dye && dye !== e.color) { e.color = dye; return 'dye'; }
    if (food && e.hp < cat.hp) { e.hp = Math.min(cat.hp, e.hp + (FOOD[item]?.[0] ?? 1)); cat.ate!(w, e); return 'fed'; }
    if (food && hungry(e)) return; e.sit = !e.sit; return 'sit';
  },
  tick: (w, e, b) => { // выпрашивает рыбу; мурлычет, пока лежит
    if (e.hp <= 0) return; const s = S(b), r = b.rnd;
    if (s.lured && !e.tame && e.tickCount % 100 === 0) w.env.sound(e, `entity.${petVoice(e)}.beg_for_food`, 1, 1);
    if (s.lying && e.tickCount % 5 === 0) w.env.sound(e, `entity.${petVoice(e)}.purr`, f32(f32(.6) + f32(f32(.4) * f32(r.float() - r.float()))), 1);
  },
  sound: (e, b, what) => `${petVoice(e)}.${what !== 'ambient' ? what : !e.tame ? 'stray_ambient' : e.love > 0 ? 'purr' : b.rnd.int(4) === 0 ? 'purreow' : 'ambient'}`,
  coat: petCoat, act: (_e, b) => { const s = S(b); return (s.lying ? 512 : 0) | (s.sneaks ? 1024 : 0) | (b.sprint ? 2048 : 0); },
};

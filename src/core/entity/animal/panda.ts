// Панда (Panda): гены решают характер — ленивая, пугливая, игривая, бурая, слабая, злая; сидит и ест бамбук, кувыркается, чихает; без бамбука рядом не разводится, а сердится.
// ponytail: грозы в мире нет — пугливая от грома не прячется; торт с земли ест целиком, как в игре
import { f32 } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { griefs, spills, MONSTER, animal, drop, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import type { ItemEnt } from '../items.ts';
import { JUMP, LOOK, MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle } from '../ai/goal/look.ts';
import { avoid, float, nearest, panic, player, stroll } from '../ai/goal/move.ts';
import { avenge } from '../ai/goal/target.ts';

const S = state(() => ({ sits: false, back: false, rolls: false, sneezes: false, /** тиков: ест, кувыркается, чихает, сердится (сколько ещё) */ eat: 0, roll: 0, sneeze: 0, sulk: 0, /** скорость кувырка */ go: [0, 0], /** задобрили бамбуком; укусила — хватит */ bribed: false, bit: false, /** на кого посмотреть */ glance: false }));
const GENES = ['lazy', 'worried', 'playful', 'weak', 'aggressive', 'weak', 'weak', 'weak', 'weak', 'brown', 'brown'], D = f32(Math.PI / 180), EDIBLE = /^(bamboo|cake)$/;
const gene = (n: number) => GENES[n] ?? 'normal';
/** гены «главный:скрытый» → какая она: бурая и слабая — только если совпали оба */
export const nature = (e: Pick<Mob, 'skin'>) => { const [a = 'normal', b] = (e.skin ?? 'normal:normal').split(':'); return /^(brown|weak)$/.test(a) && a !== b ? 'normal' : a; };
const is = (e: Mob, v: string) => nature(e) === v;
/** canPerformAction */
const idles = (b: Brain) => { const s = S(b); return !s.back && !s.eat && !s.rolls && !s.sits; };
/** setAttributes: слабая — вдвое меньше здоровья, ленивая — вдвое медленнее */
const build = (e: Partial<Mob> & Pick<Mob, 'skin'>) => { if (nature(e) === 'weak') e.full = e.hp = 10; if (nature(e) === 'lazy') e.speed = f32(.07); return e; };
const sitDown = (b: Brain) => { if (b.e.water > 0) return; b.zza = 0; b.path = null; S(b).sits = true; };
const lying = (b: Brain, w: number) => b.env.loose(b.e, w, w).filter(i => EDIBLE.test((i as ItemEnt).item.id.replace('minecraft:', '')));

/** canFindBamboo: бамбук в 7 блоках, на 3 уровнях вверх */
function bamboo(b: Brain) { const [X, Y, Z] = b.cell(); for (let y = 0; y < 3; y++) for (let x = -7; x < 8; x++) for (let z = -7; z < 8; z++) if (/^minecraft:bamboo\[/.test(b.env.get(X + x, Y + y, Z + z) ?? '')) return true; return false; }
function mate(b: Brain, prio: number) { // PandaBreedGoal
  const s = S(b), { e, env } = b; let again = 0; const loves = (o: Mob) => o !== e && o.hp > 0 && o.love > 0 && b.far(o) <= 64 && !env.panics(o);
  breed(b, prio, 1, undefined, () => {
    if (s.sulk || !env.kin(e, 8, 8).some(loves)) return false; if (bamboo(b)) return true;
    if (again <= e.tickCount) { s.sulk = 32; again = e.tickCount + 600; const p = env.player(); s.glance = !!p && b.far(p) <= 64; } return false;
  });
}
function sit(b: Brain, prio: number) { // PandaSitGoal
  const s = S(b), { e, env, rnd: r } = b; let next = 0;
  b.goal(prio, MOVE, {
    can: () => !(next > e.tickCount || e.age < 0 || e.water > 0 || !idles(b) || s.sulk > 0) && (!!e.mouth || lying(b, 6).length > 0),
    go: () => !(e.water > 0) && (is(e, 'lazy') || r.int(300) !== 1) && r.int(1000) !== 1,
    start: () => { if (e.mouth) sitDown(b); else { const l = lying(b, 8); if (l.length) b.moveToward(foot(l[0]), f32(1.2)); } next = 0; },
    tick: () => { if (!s.sits && e.mouth) sitDown(b); },
    stop: () => { if (e.mouth) { env.drop(e, 0, e.mouth, e.stack ?? 1); e.mouth = undefined; next = e.tickCount + (r.int(is(e, 'lazy') ? 50 : 150) + 10) * 20; } s.sits = false; },
  });
}
function lie(b: Brain, prio: number) { // PandaLieOnBackGoal
  const s = S(b), { e, rnd: r } = b; let next = 0;
  b.goal(prio, 0, {
    can: () => next < e.tickCount && is(e, 'lazy') && idles(b) && r.int(200) === 1, go: () => !(e.water > 0) && (is(e, 'lazy') || r.int(300) !== 1) && r.int(1000) !== 1,
    start: () => { s.back = true; next = 0; }, stop: () => { s.back = false; next = e.tickCount + 200; },
  });
}
function tumble(b: Brain, prio: number) { // PandaRollGoal: у обрыва — всегда
  const s = S(b), { e, env, rnd: r } = b;
  b.goal(prio, MOVE | LOOK | JUMP, {
    firm: true, go: () => false, start: () => { s.rolls = true; }, can: () => {
      if (!(e.age < 0 || is(e, 'playful')) || !e.onGround || !idles(b)) return false; const a = f32(e.rot * D), x = -msin(a), z = mcos(a), c = b.cell(), step = (v: number) => Math.abs(v) > .5 ? Math.sign(v) : 0;
      return !env.get(c[0] + step(x), c[1] - 1, c[2] + step(z)) && c[1] - 1 >= env.minY || is(e, 'playful') && r.int(30) === 1 || r.int(250) === 1;
    },
  });
}
function glance(b: Brain, prio: number) { // PandaLookAtPlayerGoal: рассердилась — на кого смотреть, решено заранее
  const s = S(b), { env } = b; let t = 0; const near = () => { const p = env.player(); return p && b.far(p) <= 36 ? p : null; };
  b.goal(prio, LOOK, {
    can: () => { if (b.rnd.float() >= f32(.02)) return false; if (!s.glance) { const p = near(); s.glance = !!p && !env.blocked([b.e.x, b.e.y + b.eye, b.e.z], [p.x, p.y + env.eye(), p.z]); } return idles(b) && s.glance; },
    go: () => s.glance && !!near() && t > 0, start: () => { t = Math.ceil((40 + b.rnd.int(40)) / 2); }, stop: () => { s.glance = false; }, tick: () => { const p = env.player(); if (p && s.glance) { b.watch(p); t--; } },
  });
}
/** handleRoll: три подскока вперёд через голову */
function rolling(e: Mob, s: ReturnType<typeof S>) {
  if (++s.roll > 32) { s.rolls = false; return; }
  if (s.roll === 1) { const a = f32(e.rot * D), k = f32(e.age < 0 ? .1 : .2); s.go = [e.vx + f32(-msin(a) * k), e.vz + f32(mcos(a) * k)]; [e.vx, e.vz] = s.go; e.vy = .27; }
  else if (s.roll !== 7 && s.roll !== 15 && s.roll !== 23) [e.vx, e.vz] = s.go; else { e.vx = e.vz = 0; if (e.onGround) e.vy = .27; }
}
/** handleEating */
function eating(w: Mobs, e: Mob, b: Brain) {
  const s = S(b), r = b.rnd; if (!s.eat && s.sits && e.mouth && r.int(80) === 1) s.eat = 1; else if (!e.mouth || !s.sits) s.eat = 0; if (!s.eat) return;
  if (s.eat % 5 === 0) { const vol = f32(.5) + f32(.5) * r.int(2); w.env.sound(e, 'entity.panda.eat', vol, f32(f32(f32(r.float() - r.float()) * f32(.2)) + 1)); if (e.mouth) for (let i = 0; i < 36; i++) r.float(); } // крошки — отрисовка
  if (s.eat > 80 && r.int(20) === 1) { if (s.eat > 100 && EDIBLE.test(e.mouth ?? '')) { e.mouth = undefined; s.sits = false; } s.eat = 0; return; } s.eat++;
}
/** afterSneeze: взрослые рядом подпрыгивают; изредка — слизь */
function sneezed(w: Mobs, e: Mob) {
  w.env.sound(e, 'entity.panda.sneeze', 1, 1); for (const o of [e, ...w.env.list.filter(o => o !== e && o.kind === 'mob' && (o as Mob).type === 'panda') as Mob[]]) if (o.age >= 0 && o.onGround && !(o.water > 0) && Math.abs(o.x - e.x) < 11.3 && Math.abs(o.y - e.y) < 11.3 && Math.abs(o.z - e.z) < 11.3 && idles(w.brain(o))) o.vy = Math.max(f32(.42), o.vy);
  if (spills(w.env) && w.env.random() < 1 / 700) w.env.drop(e, 0, 'slime_ball', 1);
}

export const panda: Kind = {
  ...animal, w: f32(1.3), h: 1.25, eye: f32(1.25 * f32(.85)), baby: [f32(f32(1.3) * .5), .625, .28125], hp: 20, speed: f32(.15), hit: 6, food: /^bamboo$/, swing: 'panda.bite', loot: [drop('bamboo', 1, 1)],
  goals: b => {
    const s = S(b), { e } = b, shy = player(b, 8), foe = nearest(b, MONSTER, 4), timid = () => is(e, 'worried') && idles(b);
    float(b); panic(b, 2, undefined, undefined, 2); mate(b, 2);
    melee(b, 3, { always: true, speed: f32(1.2), may: () => idles(b), lunge: (t, wait) => { if (wait > 0 || !b.near(t) || !b.see(t)) return wait; b.swings++; if (!is(e, 'aggressive')) s.bit = true; b.env.strike(e, t); return 20; } });
    tempt(b, 4, 1); avoid(b, 6, 8, 2, 2, () => timid() ? shy() : null); avoid(b, 6, 4, 2, 2, () => timid() ? foe() : null); sit(b, 7); lie(b, 8);
    b.goal(8, 0, { can: () => e.age < 0 && idles(b) && (is(e, 'weak') && b.rnd.int(250) === 1 || b.rnd.int(3000) === 1), go: () => false, start: () => { s.sneezes = true; } }); // PandaSneezeGoal
    glance(b, 9); idle(b, 10); tumble(b, 12); followParent(b, 13, 1.25); stroll(b, 14);
    avenge(b, 1, true, undefined, undefined, () => s.bribed || s.bit);
  },
  heeds: e => is(e, 'aggressive'), steer: b => { if (idles(b)) b.steer(); }, maxHp: e => e.full ?? 20,
  fears: by => !(by.fall || by.dir || by.blast || by.player || by.by !== undefined), // пугается только огня, лавы, кактуса
  hurt: (_e, _by, b, harm) => { S(b).sits = false; return harm(); },
  live: (w, e) => { if (e.hp > 0 && griefs(w.env)) for (const i of w.env.loose(e, 1, 0) as ItemEnt[]) if (!e.mouth && !i.removed && EDIBLE.test(i.item.id.replace('minecraft:', ''))) { e.stack = i.item.count; e.mouth = w.env.grab(e, i, true); } }, // pickUpItem: всю стопку
  tick: (w, e, b) => {
    const s = S(b), t = b.enemy(); if (is(e, 'worried') && !s.eat) s.sits = false; if (!t) s.bribed = s.bit = false;
    if (s.sulk > 0) { if (t) b.face(t, 90); if (s.sulk === 29 || s.sulk === 14) w.env.sound(e, 'entity.panda.cant_breed', 1, 1); s.sulk--; }
    if (s.sneezes) { if (++s.sneeze > 20) { s.sneezes = false; s.sneeze = 0; sneezed(w, e); } else if (s.sneeze === 1) w.env.sound(e, 'entity.panda.pre_sneeze', 1, 1); }
    if (s.rolls) rolling(e, s); else s.roll = 0; if (s.sits) e.pitch = 0; eating(w, e, b);
  },
  use: (w, e, item, b) => { // mobInteract
    const s = S(b); if (s.back) { s.back = false; return 'sit'; } if (item !== 'bamboo') return null; if (b.enemy()) s.bribed = true;
    if (e.age < 0 || e.age === 0 && e.love <= 0) return undefined; if (s.sits || e.water > 0) return null;
    sitDown(b); s.eat = 1; if (e.mouth) w.env.drop(e, 0, e.mouth, e.stack ?? 1); e.mouth = 'bamboo'; e.stack = 1; return 'fed';
  },
  hatch: (w, e) => { const g = () => gene(Math.floor(w.env.random() * 16)); e.skin = g() + ':' + g(); build(e); },
  child: (w, a, o) => { // setGeneFromParents: какой ген отдать, решает родитель, остальное — случайное самого детёныша
    const int = (n: number) => Math.floor(w.env.random() * n), one = (p: Mob) => (p.skin ?? 'normal:normal').split(':')[w.brain(p).rnd.int(2) ? 0 : 1], [p, q] = int(2) ? [a, o] : [o, a]; let m = one(p), h = one(q); if (int(32) === 0) m = gene(int(16)); if (int(32) === 0) h = gene(int(16)); return build({ skin: m + ':' + h });
  },
  dies: (w, e) => { if (e.mouth) { w.env.drop(e, 0, e.mouth, e.stack ?? 1); e.mouth = undefined; } },
  sound: (e, _b, what) => 'panda.' + (what !== 'ambient' ? what : is(e, 'aggressive') ? 'aggressive_ambient' : is(e, 'worried') ? 'worried_ambient' : what),
  /** «какая:что в лапах» */ coat: e => nature(e) + ':' + (e.mouth ?? ''),
  act: (_e, b) => { const s = S(b); return (s.sits ? 32 : 0) | (s.eat ? 64 : 0) | (s.back ? 128 : 0) | (s.rolls ? 256 : 0) | (s.sneezes ? 512 : 0) | (s.sulk ? 1024 : 0); },
};

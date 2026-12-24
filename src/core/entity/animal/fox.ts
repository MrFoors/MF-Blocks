// Лиса (Fox): ночью охотится — крадётся и прыгает на добычу; днём спит в тени; носит в пасти найденное, ест ягоды; людей боится, выросшая при игроке — доверяет.
// ponytail: доверие — поле tame (игрок один); на черепах охотиться не на кого; с пещерных лоз ягоды не рвёт
import { SNOWY, f32, nm, type Ent } from '../base.ts';
import { info, FLAG } from '../../world/game.ts';
import { FOOD } from '../../world/gen/items.ts';
import { animal, type Kind, type Mob } from '../mob.ts';
import { JUMP, LOOK, MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { DEG, wrap } from '../ai/angles.ts';
import { breed, followParent } from '../ai/goal/animal.ts';
import { leap, melee } from '../ai/goal/attack.ts';
import { watch } from '../ai/goal/look.ts';
import { avoid, hide, nearest, panic, player, stroll, visit } from '../ai/goal/move.ts';
import { nobody, prey } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';

const S = state(() => ({ sits: false, crouch: false, keen: false, pounce: false, sleeps: false, stuck: false, /** заступается */ guards: false, /** насколько пригнулась 0…5; тиков с еды; через сколько уснёт (−1 — ещё не решено) */ low: 0, ate: 0, nap: -1 }));
type St = ReturnType<typeof S>;
const clear = (s: St) => { s.keen = s.crouch = s.sits = s.sleeps = s.guards = s.stuck = false; };
const free = (s: St) => !s.sleeps && !s.sits && !s.stuck, tasty = (id?: string) => !!id && !!FOOD[id];
/** isPathClear: до цели — три блока свободной высоты */
function clearTo(b: Brain, t: Ent) {
  const { e, env } = b, zd = t.z - e.z, xd = t.x - e.x, k = zd / xd;
  for (let i = 0; i < 6; i++) { const q = f32(i / 6), z = k === 0 ? 0 : zd * q, x = k === 0 ? xd * q : z / k; for (let j = 1; j < 4; j++) { const s = env.get(Math.floor(e.x + x), Math.floor(e.y + j), Math.floor(e.z + z)); if (s && !((info(s)?.flags ?? 0) & FLAG.replaceable)) return false; } }
  return true;
}
/** alertable: рядом тот, при ком не спит и не сидит */
function wary(b: Brain) {
  const { e, env } = b; if (env.kin(e, 12, 6, /^(chicken|rabbit|wolf|cat|parrot|zombie|zombie_villager|husk|zombified_piglin|skeleton|stray|bogged|parched|wither_skeleton|creeper|spider|cave_spider|enderman|silverfish|endermite)$/).some(o => o.hp > 0 && !o.tame && b.far(o) <= 144)) return true;
  const p = env.safe() || e.tame || sneaks(b) ? null : env.player(); return !!p && b.far(p) <= 144 && env.touches([e.x - e.wide! - 12, e.y - 6, e.z - e.wide! - 12, e.x + e.wide! + 12, e.y + e.tall! + 6, e.z + e.wide! + 12]);
}
const sneaks = (b: Brain) => { const h = b.env.eye(); return h > 1 && h < 1.5; };
const quarry = (b: Brain) => { const t = b.enemy(); return t && t.kind === 'mob' && /^(chicken|rabbit)$/.test((t as Mob).type) ? t : null; };

function stalk(b: Brain, prio: number) { // StalkPreyGoal
  const s = S(b), can = () => { const t = s.sleeps ? null : quarry(b); return !!t && b.far(t) > 36 && !s.crouch && !s.keen && !b.jumping; };
  b.goal(prio, MOVE | LOOK, {
    can, go: can, start: () => { s.sits = s.stuck = false; }, stop: () => { const t = b.enemy(); if (t && clearTo(b, t)) { s.keen = s.crouch = true; b.path = null; b.watch(t, 75, 40); } else s.keen = s.crouch = false; },
    tick: () => { const t = b.enemy(); if (!t) return; b.watch(t, 75, 40); if (b.far(t) <= 36) { s.keen = s.crouch = true; b.path = null; } else b.moveToward(foot(t), 1.5); },
  });
}
function pounce(b: Brain, prio: number) { // FoxPounceGoal
  const s = S(b), { e, env } = b;
  b.goal(prio, JUMP | MOVE, {
    firm: true, can: () => { const t = s.low === 5 ? b.enemy() : null; if (!t) return false; const ok = clearTo(b, t); if (!ok) { b.create(foot(t), 0); s.crouch = s.keen = false; } return ok; },
    go: () => !!b.enemy() && (!(e.vy * e.vy < f32(.05)) || !(Math.abs(e.pitch) < 15) || !e.onGround) && !s.stuck,
    start: () => { b.jumping = true; s.pounce = true; s.keen = false; const t = b.enemy(); if (t) { b.watch(t, 60, 30); const x = t.x - e.x, y = t.y - e.y, z = t.z - e.z, l = Math.sqrt(x * x + y * y + z * z); if (l >= 1e-5) { e.vx += x / l * .8; e.vz += z / l * .8; } e.vy += .9; } b.path = null; },
    stop: () => { s.crouch = s.keen = s.pounce = false; s.low = 0; },
    tick: () => {
      const t = b.enemy(); if (t) b.watch(t, 60, 30);
      if (!s.stuck) { if (e.vy * e.vy < f32(.03) && e.pitch !== 0) e.pitch = f32(e.pitch + f32(f32(.2) * wrap(f32(0 - e.pitch)))); else { const d = Math.sqrt(e.vx * e.vx + e.vz * e.vz), y = e.vy * (b.jumping && e.vy > 0 ? 6.5 : 1), l = Math.sqrt(d * d + y * y); if (l > f32(1e-5)) e.pitch = f32(Math.sign(-y) * Math.acos(d / l) * DEG); } }
      if (t && f32(Math.sqrt(b.far(t))) <= 2) env.strike(e, t); else if (e.pitch > 0 && e.onGround && f32(e.vy) !== 0 && nm(b.block(0)) === 'snow') { e.pitch = 60; b.foe = null; s.stuck = true; } // носом в снег
    },
  });
}
function nap(b: Brain, prio: number) { // SleepGoal
  const s = S(b), { e, env } = b, can = () => { if (s.nap > 0) { s.nap--; return false; } const x = Math.floor(e.x), y = Math.floor(e.y + e.tall!), z = Math.floor(e.z); return !env.night() && !env.sky(x, y, z) && b.value(x, y, z) >= 0 && !wary(b); };
  b.goal(prio, MOVE | LOOK | JUMP, {
    can: () => b.xxa === 0 && b.zza === 0 && (can() || s.sleeps), go: can, stop: () => { s.nap = b.rnd.int(70); clear(s); },
    start: () => { s.sits = s.crouch = s.keen = false; b.jumping = false; s.sleeps = true; b.path = null; b.aimAt([e.x, e.y, e.z], 0); },
  });
}
function perch(b: Brain, prio: number) { // PerchAndSearchGoal
  const s = S(b), { e, rnd: r } = b; let x = 0, z = 0, t = 0, left = 0; const turn = () => { const a = Math.PI * 2 * r.double(); x = Math.cos(a); z = Math.sin(a); t = Math.ceil((80 + r.int(20)) / 2); };
  b.goal(prio, MOVE | LOOK, {
    can: () => !b.hurtBy && r.float() < f32(.02) && !s.sleeps && !b.enemy() && b.done() && !wary(b) && !s.pounce && !s.crouch, go: () => left > 0,
    start: () => { turn(); left = 2 + r.int(3); s.sits = true; b.path = null; }, stop: () => { s.sits = false; }, tick: () => { if (--t <= 0) { left--; turn(); } b.lookAt(e.x + x, e.y + b.eye, e.z + z, 75, 40); },
  });
}
function shelter(b: Brain, prio: number) { // SeekShelterGoal
  const s = S(b), { env } = b; let wait = 50, to: number[] | null = null;
  b.goal(prio, MOVE, {
    can: () => { if (s.sleeps || b.enemy()) return false; if (wait > 0) { wait--; return false; } wait = 100; const c = b.cell(); return !env.night() && env.sky(c[0], c[1], c[2]) && !env.places.village(c) && !!(to = hide(b)); },
    go: () => !b.done(), start: () => { clear(s); b.moveTo(to!, 1.25); },
  });
}
function prowl(b: Brain, prio: number) { // FoxStrollThroughVillageGoal. ponytail: дошла до конца пути, а до места далеко — дальше сама не ищет
  const s = S(b), { env } = b, may = () => !s.sleeps && !s.sits && !s.guards && !b.enemy(); let to: number[] | null = null;
  b.goal(prio, MOVE, { can: () => { if (!env.night() || b.rnd.int(100) !== 0 || env.places.far(b.cell()) > 6) return false; to = b.pick(15, 7, true, q => -env.places.far(q)); return !!to && may(); }, go: () => !b.done() && may(), start: () => { clear(s); b.moveTo(to!, 1); } });
}
function fetch(b: Brain, prio: number) { // FoxSearchForItemsGoal
  const s = S(b), { e, env } = b, look = () => env.loose(e, 8, 8), can = () => !e.mouth && !b.enemy() && !b.hurtBy && free(s) && b.rnd.int(5) === 0 && look().length > 0, go = () => { const l = look(); if (l.length) b.moveToward(foot(l[0]), f32(1.2)); };
  b.goal(prio, MOVE, { can, go: can, start: go, tick: () => { if (!e.mouth) go(); } });
}
function berries(b: Brain, prio: number) { // FoxEatBerriesGoal
  const s = S(b), { e, env, rnd: r } = b; let waited = 0; const age = (c: number[]) => +(/sweet_berry_bush\[age=(\d)/.exec(env.get(c[0], c[1], c[2]) ?? '')?.[1] ?? 0);
  visit(b, prio, {
    speed: f32(1.2), range: 12, high: 1, near: 2, every: 100, fits: (x, y, z) => age([x, y, z]) >= 2, may: () => !s.sleeps, start: () => { waited = 0; s.sits = false; },
    at: (there, c) => {
      if (!there) { if (r.float() < f32(.05)) env.sound(e, 'entity.fox.sniff', 1, 1); return; } if (waited < 40) { waited++; return; }
      const a = age(c); if (!a) return; let n = 1 + Math.floor(env.random() * 2) + (a === 3 ? 1 : 0); if (!e.mouth) { e.mouth = 'sweet_berries'; n--; }
      while (n-- > 0 && env.spills()) env.toss('sweet_berries', [c[0] + .5, c[1] + .5, c[2] + .5], 10); env.sound(e, 'block.sweet_berry_bush.pick_berries', 1, 1); env.set(c[0], c[1], c[2], 'minecraft:sweet_berry_bush[age=1]');
    },
  });
}
/** DefendTrustedTargetGoal: ударили игрока, которому доверяет */
function defend(b: Brain, prio: number) {
  const s = S(b), { e, env } = b; let at = 0;
  b.hunt(prio, {
    can: () => { if (b.rnd.int(5) !== 0 || !e.tame) return false; const f = env.feud().by; return !!f && f.at !== at && !!env.find(f.id); }, go: () => { const t = b.enemy(); return !!t && b.far(t) <= b.range * b.range; },
    start: () => { const f = env.feud().by!; b.foe = f.id; at = f.at; env.sound(e, 'entity.fox.aggro', 1, 1); s.guards = true; s.sleeps = false; }, stop: () => { b.foe = null; },
  });
}

export const fox: Kind = {
  ...animal, w: .6, h: .7, eye: f32(.4), baby: [f32(f32(.6) * f32(.6)), f32(f32(.7) * f32(.6)), .34375], hp: 10, speed: f32(.3), hit: 2, range: 32, soft: 2, food: /^(sweet|glow)_berries$/, loot: [], malus: { ...animal.malus, [PT.NEAR_DAMAGE]: 0, [PT.DAMAGE]: 0 },
  goals: b => {
    const s = S(b), { e } = b; let t = 0, shy = player(b, 16);
    b.goal(0, JUMP, { every: true, can: () => e.water > .25 || e.lava > 0, go: () => e.water > .25 || e.lava > 0, start: () => clear(s), tick: () => { if (b.rnd.float() < f32(.8)) b.jump = true; } }); // FoxFloatGoal
    b.goal(1, LOOK | JUMP | MOVE, { can: () => s.stuck, go: () => s.stuck && t > 0, start: () => { t = 20; }, stop: () => { s.stuck = false; }, tick: () => { t--; } }); // FaceplantGoal
    panic(b, 2.2, undefined, () => !s.guards); breed(b, 3, 1, undefined, undefined, undefined, o => { clear(s); clear(S(b.env.mind(o))); });
    avoid(b, 4, 16, 1.6, 1.4, () => e.tame || s.guards || sneaks(b) ? null : shy()); avoid(b, 4, 8, 1.6, 1.4, nearest(b, /^wolf$/, 8, o => !o.tame && !s.guards)); avoid(b, 4, 8, 1.6, 1.4, nearest(b, /^polar_bear$/, 8, () => !s.guards));
    stalk(b, 5); pounce(b, 6); shelter(b, 6);
    melee(b, 7, { always: true, speed: f32(1.2), may: () => !s.sits && !s.sleeps && !s.crouch && !s.stuck, begin: () => { s.keen = false; }, lunge: (o, wait) => { if (wait > 0 || !b.near(o) || !b.see(o)) return wait; b.env.strike(e, o); b.env.sound(e, 'entity.fox.bite', 1, 1); return 20; } });
    nap(b, 7); followParent(b, 8, 1.25, () => !s.guards, () => clear(s)); prowl(b, 9); berries(b, 10); leap(b, 10); stroll(b, 11); fetch(b, 11); watch(b, 12, 24, () => !s.stuck && !s.keen); perch(b, 13);
    defend(b, 3); const land = (p: number) => { prey(b, p, /^(chicken|rabbit)$/, false); nobody(b, p); }, fish = (p: number) => prey(b, p, /^(cod|salmon|tropical_fish)$/, false, 10);
    if (e.skin === 'snow') { fish(4); land(6); } else { land(4); fish(6); }
  },
  target: (b, v) => { if (v === null) S(b).guards = false; },
  heads: b => { const s = S(b); return s.sleeps ? 'still' : s.pounce || s.crouch || s.keen || s.stuck ? 'keep' : undefined; }, steer: b => { if (free(S(b))) b.steer(); },
  begin: (_w, _e, b) => { const s = S(b); if (s.nap < 0) s.nap = b.rnd.int(70); },
  wake: (w, e, b) => { // Fox.aiStep: ест найденное через полминуты
    const s = S(b); if (e.hp > 0) {
      s.ate++; if (tasty(e.mouth) && !b.enemy() && e.onGround && !s.sleeps) { if (s.ate > 600) { const bad = /^(chicken|rotten_flesh|poisonous_potato|spider_eye|pufferfish|(enchanted_)?golden_apple)$/.test(e.mouth!); e.mouth = undefined; s.ate = 0; w.env.sound(e, 'entity.fox.eat', 1, 1); for (let i = bad ? 71 : 70; i > 0; i--) b.rnd.float(); /* крошки, звук, вероятность отравиться */ } else if (s.ate > 560 && b.rnd.float() < f32(.1)) w.env.sound(e, 'entity.fox.eat', 1, 1); }
      if (!b.enemy()) s.crouch = s.keen = false;
    }
    if (s.sleeps || e.hp <= 0) { b.jumping = false; b.xxa = b.zza = 0; }
  },
  live: (w, e, b) => { // Mob.aiStep: подбирает; если во рту не еда, а нашла еду — меняет
    const s = S(b), { env } = b; if (e.hp > 0) for (const i of env.loose(e, 1, 0)) {
      const id = (i as any).item.id.replace('minecraft:', ''); if (i.removed || e.mouth && !(s.ate > 0 && tasty(id) && !tasty(e.mouth))) continue; const old = e.mouth; e.mouth = env.grab(e, i); s.ate = 0; w.changed.add(e);
      if (old) { const a = e.rot * Math.PI / 180, p = Math.cos(e.pitch * Math.PI / 180); env.toss(old, [e.x - Math.sin(a) * p, e.y + 1, e.z + Math.cos(a) * p], 40); env.sound(e, 'entity.fox.spit', 1, 1); }
    }
    if (s.guards && b.rnd.float() < f32(.05)) env.sound(e, 'entity.fox.aggro', 1, 1);
  },
  tick: (_w, e, b) => { const s = S(b), wet = e.water > 0; if (wet || b.enemy()) s.sleeps = false; if (wet || s.sleeps) s.sits = false; if (s.crouch) s.low = Math.min(5, f32(s.low + f32(.2))); else s.low = 0; },
  hatch: (w, e, x, y, z) => { // populateDefaultEquipmentSlots
    e.skin = SNOWY.test(w.env.biome(x, y, z)) ? 'snow' : 'red'; const r = w.env.random; if (r() >= .2) return; const o = r(); e.mouth = o < .05 ? 'emerald' : o < .2 ? 'egg' : o < .4 ? r() < .5 ? 'rabbit_foot' : 'rabbit_hide' : o < .6 ? 'wheat' : o < .8 ? 'leather' : 'feather';
  },
  child: (_w, a, o, r) => ({ skin: (r.int(2) ? a : o).skin, tame: true }), dies: (w, e) => { if (e.mouth) { w.env.toss(e.mouth, [e.x, e.y, e.z], 10); e.mouth = undefined; } },
  sound: (e, b, what) => { if (what !== 'ambient') return 'fox.' + what; if (S(b).sleeps) return 'fox.sleep'; const cry = () => b.env.night() && b.rnd.float() < f32(.1) && !b.env.touches([e.x - 16.3, e.y - 16, e.z - 16.3, e.x + 16.3, e.y + 16.7, e.z + 16.3]); return cry() || cry() ? 'fox.screech' : 'fox.ambient'; },
  coat: e => `${e.skin ?? 'red'}:${e.mouth ?? ''}`, act: (_e, b) => { const s = S(b); return (s.sits ? 32 : 0) | (s.keen ? 64 : 0) | (s.pounce ? 128 : 0) | (s.stuck ? 256 : 0) | (s.sleeps ? 512 : 0) | (s.crouch ? 1024 : 0); },
};

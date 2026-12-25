// Вихрь (Breeze, BreezeAi): ум с памятью. Скользит вокруг цели, прыгает ей за спину и бросает заряды ветра (projectile/windCharge.ts); обычные снаряды отражает. Нападает на игрока и железного голема
import { f32, nm, type Ent } from '../base.ts';
import { drop, monster, type Kind, type Mob } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { atan2, wrap } from '../ai/angles.ts';
import { gate, lasting, mindOf, nothing, now, onCell, type Act, type Plan } from '../ai/mind.ts';
import { hurt, living, prey } from '../ai/sensor.ts';
import { PT } from '../ai/path.ts';
import { arc } from '../ai/behavior/jump.ts';
import { attack, giveUp } from '../ai/behavior/fight.ts';
import { lookOut } from '../ai/behavior/look.ts';
import { stroll, swim, walkOut } from '../ai/behavior/walk.ts';
import { mcos, msin } from '../../mth.ts';
import { born, think } from './hoglin.ts';

export const SHOOTS = 512, INHALES = 1024, SLIDES = 2048, JUMPS = 4096;
const PIF = f32(Math.PI), ANGLES = [40, 55, 60, 75, 80];
const S = state(() => ({ /** поза: 0 — стоит */ pose: 0, /** сколько тиков до гула */ hum: 0, /** последняя рана: тик мира и кто */ blow: null as { at: number, who: number | null } | null, /** сколько ещё помнит цель, которую не видно */ left: 0 }));
const foe = (b: Brain) => { const o = mindOf(b).get('target'); return o ? now(b, o) ?? o : null; };
/** Sensor.isEntityAttackable */
const seen = (b: Brain, o: Ent) => { const n = now(b, o); return !!n && !!b.enemy(o.id) && b.far(n) <= b.range ** 2 && b.see(n); };
/** wasEntityAttackableLastNTicks: не видно уже 5 секунд — забыл */
const lost = (b: Brain) => (o: Ent) => { const s = S(b); if (seen(b, o)) { s.left = 100; return false; } return --s.left < 0; };
/** LivingEntity.lookAt: повернулся сразу весь */
function stare({ e, eye }: Brain, x: number, y: number, z: number) {
  const X = x - e.x, Y = y - (e.y + eye), Z = z - e.z; e.pitch = f32(wrap(f32(-(atan2(Y, Math.sqrt(X * X + Z * Z)) * 180 / PIF)))); e.yaw = e.head = e.rot = f32(wrap(f32(f32(atan2(Z, X) * 180 / PIF) - 90)));
}
/** hasLineOfSight: от ног до точки, не дальше 50 */
const clear = ({ e, env }: Brain, p: number[]) => Math.hypot(p[0] - e.x, p[1] - e.y, p[2] - e.z) <= 50 && !env.clip([e.x, e.y, e.z], p);
const say = (b: Brain, ev: string, vol = 1) => b.env.sound(b.e, 'entity.breeze.' + ev, vol, 1);
/** randomPointBehindTarget: за спиной, в 4–8 блоках */
function behind({ rnd: r, env }: Brain, o: Ent) {
  const head = o.kind === 'mob' ? (o as Mob).head : env.gaze()?.[0] ?? 0, a = f32(f32(head + 180) + f32(f32(f32(r.gauss()) * 90) / 2)), d = f32(4 + f32(r.float() * 4)), q = f32(f32(-a * f32(PIF / 180)) - PIF), x = f32(-mcos(0));
  return [o.x + f32(msin(q) * x) * d, o.y + f32(msin(0)) * d, o.z + f32(mcos(q) * x) * d];
}
const cellOf = (p: number[]) => p.map(Math.floor);
const DANGER = /^minecraft:((soul_)?fire|lava|magma_block|(soul_)?campfire\[.*lit=true|lava_cauldron|wither_rose|sweet_berry_bush|cactus|powder_snow)/;

// ─── бросок ───
/** Shoot: набирает воздух 15 тиков и бросает; цель дальше 16 — не выходит */
function shoot(b: Brain): Act {
  const s = S(b), { e, env } = b;
  return lasting(b, ['target', '!gustRest', '!gustUp', '!gustDown', 'gust', '!walk', '!spot'], {
    min: 20, can: () => { if (s.pose) return false; const ok = b.far(foe(b)!) < 256; if (!ok) mindOf(b).forget('gust'); return ok; }, keep: () => mindOf(b).met(['target', 'gust']),
    start: () => { s.pose = SHOOTS; mindOf(b).setFor('gustUp', true, 15); say(b, 'inhale'); },
    tick: () => {
      const m = mindOf(b), t = foe(b)!; stare(b, t.x, t.y, t.z); if (m.has('gustUp') || m.has('gustDown')) return; m.setFor('gustDown', true, 4);
      const y = e.y + f32(f32(e.tall! / 2) + f32(.3)); env.gust(e, [e.x, y, e.z], [t.x - e.x, t.y + (t.tall ?? 1.8) * .3 - y, t.z - e.z]); say(b, 'shoot', 1.5);
    },
    stop: () => { if (s.pose === SHOOTS) s.pose = 0; const m = mindOf(b); m.setFor('gustRest', true, 10); m.forget('gust'); },
  });
}
/** ShootWhenStuck: в воде или в воздухе не попрыгаешь — бросает */
const stuck = (b: Brain) => lasting(b, ['target', '!inhale', '!spot', '!walk', '!gust'], { can: () => b.e.water > 0 || !!b.e.fx?.has('levitation'), start: () => mindOf(b).setFor('gust', true, 60) });

// ─── прыжок ───
/** snapToSurface: на поверхность под точкой или над ней — до 10 блоков */
const land = ({ env }: Brain, p: number[]) => { const h = env.clip(p, [p[0], p[1] - 10, p[2]]) ?? env.clip(p, [p[0], p[1] + 10, p[2]]); if (!h) return null; const c = cellOf(h.slice(0, 3)); c[1]++; return c; };
const deep = (b: Brain) => b.e.water > b.eye || b.e.lava > 0, center = (c: number[], up = 0) => [c[0] + .5, c[1] + up + .5, c[2] + .5];
/** LongJump: присел на полсекунды и прыгнул за спину цели */
function jump(b: Brain): Act {
  const s = S(b), { e, env, rnd: r } = b;
  return lasting(b, ['target', '!jumpRest', '!gust', '!walk'], {
    min: 200,
    can: () => {
      const m = mindOf(b); if (!e.onGround && !(e.water > 0) || deep(b)) return false; if (m.has('spot')) return true; const t = foe(b)!, d = Math.sqrt(b.far(t));
      if (!(d < b.range)) { m.forget('target'); return false; } if (f32(d) - 4 <= 0 || nm(b.block(0)) === 'honey_block') return false;
      for (let i = 1; i <= 4; i++) { const q = b.block(i); if (q && !/^minecraft:(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b|waterlogged=true/.test(q)) return false; }
      const c = land(b, behind(b, t)); if (!c || DANGER.test(env.get(c[0], c[1] - 1, c[2]) ?? '') || !clear(b, center(c)) && !clear(b, center(c, 4))) return false; m.set('spot', c); return true;
    },
    keep: () => !!s.pose && !mindOf(b).has('jumpRest'),
    start: () => { const m = mindOf(b); if (!m.has('inhale')) m.setFor('inhale', true, 10); s.pose = INHALES; say(b, 'charge'); const c = m.get('spot')!, p = center(c); stare(b, p[0], p[1], p[2]); },
    tick: () => {
      const m = mindOf(b), wet = e.water > 0; if (!wet) m.forget('leaving');
      if (s.pose === INHALES && !m.has('inhale')) {
        const c = m.get('spot'), l = [...ANGLES]; let v: number[] | null = null;
        if (c) { for (let i = l.length; i > 1; i--) { const j = r.int(i); [l[i - 1], l[j]] = [l[j], l[i - 1]]; } for (const a of l) if (v = arc(b, [c[0] + .5, c[1], c[2] + .5], f32(f32(.058333334) * b.range), a)) break; }
        if (!v) { s.pose = 0; return; } if (wet) m.set('leaving', true); say(b, 'jump'); s.pose = JUMPS; e.rot = e.yaw; b.slick = true; [e.vx, e.vy, e.vz] = v;
      } else if (s.pose === JUMPS && (e.onGround || wet && !m.has('leaving'))) { say(b, 'land'); s.pose = 0; b.slick = false; m.setFor('jumpRest', true, m.has('hurt') ? 2 : 10); m.setFor('gust', true, 100); }
    },
    stop: () => { if (s.pose === JUMPS || s.pose === INHALES) s.pose = 0; mindOf(b).forget('spot', 'inhale', 'leaving'); },
  });
}
/** Slide: цель вплотную — прочь, иначе — за спину или поближе */
function slide(b: Brain): Act {
  const s = S(b), { e, rnd: r } = b;
  return lasting(b, ['target', '!walk', '!jumpRest', '!gust'], { can: () => e.onGround && !(e.water > 0) && !s.pose, start: () => {
    const t = foe(b)!, c = b.cell(), far = (p: number[]) => (p[0] - t.x) ** 2 + (p[1] - t.y) ** 2 + (p[2] - t.z) ** 2; let p: number[] | null = null;
    if ((t.x - c[0] - .5) ** 2 + (t.z - c[2] - .5) ** 2 < 16 && Math.abs(t.y - c[1] - .5) < 10) { const q = b.away(t, 5, 5), at = q && [q[0] + .5, q[1], q[2] + .5]; if (at && clear(b, at) && far(at) > far([e.x, e.y, e.z])) p = at; }
    if (!p) { if (r.bool()) p = behind(b, t); else { const d = [t.x - e.x, t.y - e.y, t.z - e.z], l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), k = l - (8 + r.double() * -4); p = [e.x, e.y, e.z].map((v, i) => v + (l < f32(1e-5) ? 0 : d[i] / l) * k); } }
    mindOf(b).set('walk', { to: onCell(cellOf(p)), speed: f32(.6), near: 1 });
  } });
}
/** SlideToTargetSink: едет, куда задумал; приехал — бросит заряд */
const glide = (b: Brain) => walkOut(b, 20, 40, { start: () => { say(b, 'slide'); S(b).pose = SLIDES; }, stop: () => { S(b).pose = 0; const m = mindOf(b); if (m.has('target')) m.setFor('gust', true, 60); } });

const plan = (b: Brain): Plan => ({
  sensors: [living(b), hurt(b, () => S(b).blow), prey(b), { rate: 20, run: () => { living(b).run(); const m = mindOf(b); m.set('nemesis', m.get('living')?.find(o => seen(b, o))); } }],
  needs: {}, day: [[0, 'fight']], first: [['fight', ['target', '!walk']], ['idle', []]],
  acts: [
    ['core', [[0, swim(b, () => deep(b))], [1, lookOut(b)]]],
    ['idle', [[0, attack(b, () => mindOf(b).get('nemesis'))], [1, attack(b, () => { const m = mindOf(b); return m.has('hurt') ? m.get('hurtBy') : null; })], [2, glide(b)], [3, gate(b, [], [[nothing(b, 20, 100), 1], [stroll(b, .6), 2]])]]],
    ['fight', [[0, giveUp(b, lost(b))], [1, shoot(b)], [2, jump(b)], [3, stuck(b)], [4, slide(b)]]],
  ],
});
export const breeze: Kind = {
  ...monster, w: .6, h: 1.77, eye: f32(1.3452), hp: 30, speed: f32(.63), range: 24, hit: 3, xp: 10, swims: false, dip: f32(1.3452), noFall: true, silent: true, neck: 30, malus: { [PT.ON_TRAPDOOR]: -1, [PT.FIRE]: -1 }, loot: [drop('breeze_rod', 1, 2, { player: true })],
  goals: () => {}, spares: (_e, id, o) => id >= 0 && o?.type !== 'iron_golem',
  begin: (w, e, b) => { // Breeze.tick: гудит раз в 0–4 секунды
    born(plan)!(w, e, b); const s = S(b), r = b.rnd; if (s.pose !== SLIDES && s.pose !== JUMPS) r.int(1); s.hum = s.hum === 0 ? 1 + r.int(80) : s.hum - 1;
    if (s.hum === 0) { const tone = f32(f32(.7) + f32(f32(.4) * r.float())), vol = f32(f32(.8) + f32(f32(.2) * r.float())); if (e.hp > 0) b.env.sound(e, 'entity.breeze.whirl', vol, tone); }
  },
  think: b => { think(b).choose(); },
  hurt: (_e, by, b, harm) => { if (by.by! >= 0 && b.env.find(by.by!)?.type === 'breeze') return false; const ok = harm(); if (ok) S(b).blow = { at: b.env.time(), who: by.player ? -1 : by.by ?? null }; return ok; },
  sound: (e, b, what) => { if (what !== 'ambient') return 'breeze.' + what; if (!mindOf(b)?.has('target') || !e.onGround) b.env.sound(e, 'entity.breeze.idle_' + (e.onGround ? 'ground' : 'air'), 1, 1); return ''; }, // звучит у клиента: высоту голоса не выбирает
  act: (_e, b) => S(b).pose,
};

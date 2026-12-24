// Броненосец (Armadillo, ArmadilloAi): ум с памятью – испугался (нежить, бегущий или едущий игрок, обидчик) – сворачивается клубком, выглядывает и через 4 секунды покоя разворачивается;
// клубку достаётся меньше половины урона; кисточкой или сам по себе роняет щиток
import { box, f32, type Ent } from '../base.ts';
import { UNDEAD, animal, shaky, type Kind, type Mob } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { wrap } from '../ai/angles.ts';
import { gate, lasting, mindOf, nothing, now, once, when, type Act, type Plan, type Sensor } from '../ai/mind.ts';
import { adult, hurt, living, tempting } from '../ai/sensor.ts';
import { born, think } from '../monster/hoglin.ts';
import { countdown, court, followAdult, glance, panic, tempted } from '../ai/behavior/animal.ts';
import { follow, gaze, lookOut } from '../ai/behavior/look.ts';
import { stroll, swim, walkOut } from '../ai/behavior/walk.ts';

type Curl = NonNullable<Mob['curl']>;
const LASTS: Record<Curl, number> = { rolling: 10, scared: 50, unrolling: 30 }, TINY = f32(.6);
const S = state(() => ({ /** сколько тиков в этом состоянии */ t: 0, /** сколько раз выглянул */ peeks: 0, /** последняя рана: тик мира, от огня ли, лавы, кактуса (PANIC_ENVIRONMENTAL_CAUSES) */ blow: null as { at: number, burns: boolean } | null }));
const turnTo = (b: Brain, to: Curl | undefined) => { b.e.curl = to; S(b).t = 0; };
/** canStayRolledUp */
const may = (b: Brain) => !b.panicking && !(b.e.water > 0) && !(b.e.lava > 0);
function rollUp(b: Brain) { const { e } = b; if (e.curl) return; b.path = null; b.xxa = b.yya = 0; b.setSpeed(0); e.vx = e.vy = e.vz = 0; e.love = 0; b.env.say(e, 'entity.armadillo.roll'); turnTo(b, 'rolling'); }
function rollOut(b: Brain) { if (!b.e.curl) return; b.env.say(b.e, 'entity.armadillo.unroll_finish'); turnTo(b, undefined); }
/** isScaredBy: кто-то страшный ближе 7 блоков вбок и 2 вверх или вниз */
function dreads(b: Brain, o: Ent) {
  const q = now(b, o) ?? o, p = box(b.e), a = box(q); if (!(p[0] - 7 < a[3] && p[3] + 7 > a[0] && p[1] - 2 < a[4] && p[4] + 2 > a[1] && p[2] - 7 < a[5] && p[5] + 7 > a[2])) return false;
  return o.kind === 'player' ? b.hurtBy?.id === -1 || b.env.rushes() : UNDEAD.test((o as Mob).type) || (o as Mob).type === 'zoglin' || b.hurtBy?.id === o.id;
}
/** ARMADILLO_SCARE_DETECTED: раз в 5 тиков */
const scare = (b: Brain): Sensor => ({ rate: 5, run: () => { const m = mindOf(b); if (!may(b)) m.forget('danger'); else if (m.get('living')?.some(o => dreads(b, o))) m.setFor('danger', true, 80); } });
/** ArmadilloBallUp */
function ballUp(b: Brain): Act {
  const { e, env } = b, s = S(b); let peek = 0, was = false; const later = () => 50 + b.rnd.int(301) + 100;
  return lasting(b, [], {
    min: 6000, can: () => e.onGround && !(e.water > 0) && !(e.lava > 0), keep: () => !!e.curl, start: () => rollUp(b), stop: () => { if (!may(b)) rollOut(b); },
    tick: () => {
      if (peek > 0) peek--; if (e.curl === 'rolling' && s.t > LASTS.rolling) { turnTo(b, 'scared'); if (e.onGround) env.sound(e, 'entity.armadillo.land', 1, 1); return; }
      const left = mindOf(b).lasts('danger'), near = left > 75; if (near !== was) peek = later(); was = near;
      if (e.curl === 'scared') { if (peek === 0 && e.onGround && near) { s.peeks++; env.sound(e, 'entity.armadillo.peek', 1, 1); peek = later(); } if (left < LASTS.unrolling) { env.sound(e, 'entity.armadillo.unroll_start', 1, 1); turnTo(b, 'unrolling'); } }
      else if (e.curl === 'unrolling' && left > LASTS.unrolling) turnTo(b, 'scared');
    },
  });
}
function plan(b: Brain): Plan {
  const { e } = b, bolt = panic(b, 2), go = bolt.go, away = () => { const m = mindOf(b); return m.has('hurt') || m.has('panic'); }; bolt.go = t => { if (away()) rollOut(b); return go(t); }; // ArmadilloPanic: сначала развернуться
  return {
    sensors: [living(b), hurt(b, () => { const w = S(b).blow; return w?.burns ? { at: w.at, who: null } : null; }), tempting(b), adult(b), scare(b)], needs: {}, day: [[0, 'idle']], first: [['panic', ['danger', '!panic']], ['idle', []]],
    acts: [
      ['core', [[0, swim(b)], [1, bolt], [2, lookOut(b)], [3, when(() => !e.curl, walkOut(b))], [4, countdown(b, 'temptCd')], [5, countdown(b, 'gazeCd')], [6, once(b, ['!danger'], () => { if (!e.curl) return false; rollOut(b); return true; })]]],
      ['idle', [[0, glance(b, 6, [30, 60])], [1, court(b, 1, 1)], [2, gate(b, [], [[tempted(b, 1.25, () => e.age < 0 ? 1 : 2), 1], [followAdult(b, [5, 16], 1.25), 1]])], [3, gaze(b, [150, 250], 30)], [4, gate(b, ['!walk'], [[stroll(b, 1), 1], [follow(b, 1, 3), 1], [nothing(b, 30, 60), 1]])]]],
      ['panic', [[0, ballUp(b)]]],
    ],
  };
}
export const armadillo: Kind = {
  ...animal, w: f32(.7), h: f32(.65), eye: f32(.26), baby: [f32(f32(.7) * TINY), f32(f32(.65) * TINY), .21875], hp: 12, speed: .14, neck: 32, food: /^spider_eye$/, loot: [], goals: () => {}, begin: born(plan),
  think: b => { // щиток — сам раз в 5–10 минут; время — e.egg, как у курицы
    think(b).choose(); const { e, env, rnd: r } = b; if (e.hp <= 0 || --e.egg > 0 || e.age < 0) return;
    env.toss('armadillo_scute', [e.x, e.y, e.z], 10); env.sound(e, 'entity.armadillo.scute_drop', 1, shaky(r)); e.egg = r.int(6000) + 6000;
  },
  hurt: (e, by, b, harm, dmg) => {
    if (e.curl) dmg = Math.max(0, f32(f32(dmg - 1) / 2)); const s = S(b), lands = e.hp > 0 && !e.removed && !(e.cd > 10 && dmg <= e.last), foe = by.player || by.by !== undefined, lives = f32(e.hp - (e.cd > 10 ? dmg - e.last : dmg)) > 0;
    const burns = !foe && !by.fall && !by.blast && !by.magic; if (lands) { if (lives && foe) { mindOf(b)?.setFor('danger', true, 80); if (may(b)) rollUp(b); } else if (lives && burns) rollOut(b); } // actuallyHurt: раньше толчка
    const ok = harm(dmg); if (ok) s.blow = { at: b.env.time(), burns }; return ok;
  },
  use: (w, e, item, b) => {
    if (item === 'brush' && !(e.age < 0)) { w.env.toss('armadillo_scute', [e.x, e.y, e.z], 10); w.env.sound(e, 'entity.armadillo.brush', 1, 1); return 'shear'; } return e.curl ? null : undefined;
  },
  ate: (w, e) => w.env.sound(e, 'entity.armadillo.eat', 1, w.pitch(e)), tread: (w, e) => w.env.sound(e, 'entity.armadillo.step', .15, 1), child: () => ({}),
  tick: (_w, e, b) => { if (e.curl) e.head = f32(e.head + wrap(f32(e.yaw - e.head))); S(b).t++; }, turn: b => { if (!b.e.curl) b.turnBody(); },
  sound: (e, _b, what) => what === 'ambient' && e.curl ? '' : what === 'hurt' && e.curl ? 'armadillo.hurt_reduced' : 'armadillo.' + what,
  act: (e, b) => { const s = S(b), c = e.curl; return (c ? { rolling: 64, scared: 128, unrolling: 256 }[c] : 0) | (s.peeks & 1 ? 512 : 0) | (c === 'scared' || c === 'rolling' && s.t > 5 || c === 'unrolling' && s.t < 26 ? 1024 : 0); },
};

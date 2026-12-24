// Фантом (Phantom): кружит в небе над игроком и пикирует; днём горит, кошек боится
import { box, f32, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { drop, monster, type Kind } from '../mob.ts';
import { MOVE, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2, towards, wrap } from '../ai/angles.ts';

const D = f32(Math.PI / 180), AUTO = f32(1.8), dist2 = (a: number[], x: number, y: number, z: number) => (a[0] - x) ** 2 + (a[1] - y) ** 2 + (a[2] - z) ** 2;
const S = state(() => ({ /** куда летит; вокруг чего кружит; пикирует ли; скорость */ to: [0, 0, 0], hub: null as number[] | null, swoop: false, v: f32(.1) }));
/** Mth.approach */
const near = (a: number, b: number, k: number) => a < b ? Math.min(f32(a + k), b) : Math.max(f32(a - k), b);
/** цель, если её видно (TargetingConditions.DEFAULT) */
const seen = (b: Brain) => { const t = b.enemy(); return t && b.see(t) ? t : null; };

/** PhantomAttackStrategyGoal: раз в 8–12 секунд — пикировать */
function strategy(b: Brain) {
  const s = S(b), { env, rnd: r } = b; let next = 0;
  const above = (t: Ent) => { if (s.hub) s.hub = [Math.floor(t.x), Math.floor(t.y) + 20 + r.int(20), Math.floor(t.z)]; }; // ponytail: «не ниже уровня моря» — моря в мире нет
  b.goal(1, 0, {
    can: () => !!seen(b), go: () => !!seen(b), start: () => { next = 5; s.swoop = false; above(b.enemy()!); },
    stop: () => { if (s.hub) s.hub = [s.hub[0], env.roof(s.hub[0], s.hub[2]) + 10 + r.int(20), s.hub[2]]; },
    tick: () => { if (s.swoop || --next > 0) return; s.swoop = true; above(b.enemy()!); next = (8 + r.int(4)) * 10; env.sound(b.e, 'entity.phantom.swoop', 10, f32(f32(.95) + f32(r.float() * f32(.1)))); },
  });
}
/** PhantomSweepAttackGoal: пикирует, кусает; кошка рядом — шипит, и он бросает цель */
function sweep(b: Brain) {
  const s = S(b), { e, env } = b; let look = 0, scared = false; const can = () => !!b.enemy() && s.swoop;
  b.goal(2, MOVE, {
    can, stop: () => { b.foe = null; s.swoop = false; },
    go: () => { if (!can()) return false; if (e.tickCount > look) { look = e.tickCount + 20; const l = env.kin(e, 16, 16, /^cat$/).filter(c => c.hp > 0); for (const c of l) env.say(c, 'entity.cat.hiss'); scared = l.length > 0; } return !scared; },
    tick: () => {
      const t = b.enemy(); if (!t) return; const a = box(e), q = box(t), k = f32(.2); s.to = [t.x, t.y + (q[4] - q[1]) * .5, t.z];
      if (a[0] - k < q[3] && a[3] + k > q[0] && a[1] - k < q[4] && a[4] + k > q[1] && a[2] - k < q[5] && a[5] + k > q[2]) { env.strike(e, t); s.swoop = false; env.sound(e, 'entity.phantom.bite', .3, env.random() * .1 + .9); }
      else if (e.hcol || e.hurt > 0) s.swoop = false;
    },
  });
}
/** PhantomCircleAroundAnchorGoal */
function circle(b: Brain) {
  const s = S(b), { e, env, rnd: r } = b; let angle = 0, far = 0, high = 0, way = 1; const lift = () => { high = f32(-4 + f32(r.float() * 9)); };
  const next = () => { s.hub ??= b.cell(); angle = f32(angle + f32(f32(way * 15) * D)); s.to = [s.hub[0] + f32(far * mcos(angle)), s.hub[1] + f32(-4 + high), s.hub[2] + f32(far * msin(angle))]; };
  const can = () => !b.enemy() || !s.swoop;
  b.goal(3, MOVE, {
    can, go: can, start: () => { far = f32(5 + f32(r.float() * 10)); lift(); way = r.int(2) ? 1 : -1; next(); },
    tick: () => {
      if (r.int(175) === 0) lift(); if (r.int(125) === 0 && ++far > 15) { far = 5; way = -way; } if (r.int(225) === 0) { angle = f32(f32(r.float() * 2) * f32(Math.PI)); next(); }
      if (dist2(s.to, e.x, e.y, e.z) < 4) next(); const c = b.cell(), solid = (dy: number) => c[1] + dy < env.minY || !!env.get(c[0], c[1] + dy, c[2]);
      if (s.to[1] < e.y && solid(-1)) { high = Math.max(1, high); next(); } if (s.to[1] > e.y && solid(1)) { high = Math.min(-1, high); next(); }
    },
  });
}
/** PhantomMoveControl: поворачивает не больше 4° за тик, по прямой разгоняется */
function steer(b: Brain) {
  const { e } = b, s = S(b); if (e.hcol) { e.rot = f32(e.rot + 180); s.v = f32(.1); }
  let x = s.to[0] - e.x, z = s.to[2] - e.z; const y = s.to[1] - e.y; let h = Math.sqrt(x * x + z * z); if (!(Math.abs(h) > f32(1e-5))) return;
  const k = 1 - Math.abs(y * f32(.7)) / h; x *= k; z *= k; h = Math.sqrt(x * x + z * z); const l = Math.sqrt(x * x + z * z + y * y), was = e.rot;
  e.rot = e.yaw = f32(towards(wrap(f32(e.rot + 90)), wrap(f32(f32(atan2(z, x)) * DEG)), 4) - 90);
  s.v = Math.abs(wrap(f32(e.rot - was))) < 3 ? near(s.v, AUTO, f32(f32(.005) * f32(AUTO / s.v))) : near(s.v, f32(.2), f32(.025));
  e.pitch = f32(-(atan2(-y, h) * 180 / f32(Math.PI))); const a = f32(f32(e.rot + 90) * D), p = f32(e.pitch * D);
  const v = [f32(s.v * mcos(a)) * Math.abs(x / l), f32(s.v * msin(p)) * Math.abs(y / l), f32(s.v * msin(a)) * Math.abs(z / l)];
  e.vx += (v[0] - e.vx) * .2; e.vy += (v[1] - e.vy) * .2; e.vz += (v[2] - e.vz) * .2;
}
/** ponytail: сам не прилетает к тем, кто три ночи не спал, — мобы сами пока не появляются */
export const phantom: Kind = {
  ...monster, w: .9, h: .5, eye: f32(.175), hp: 20, speed: f32(.7), range: 64, hit: 6, swims: false, noFall: true, silent: true, drifts: true, glides: true, undead: true, loot: [drop('phantom_membrane', 0, 1, { player: true })],
  heads: () => 'still', turn: ({ e }) => { e.head = e.yaw; e.yaw = e.rot; }, steer, value: () => 0, hatch: (w, e) => { S(w.brain(e)).hub = [Math.floor(e.x), Math.floor(e.y) + 5, Math.floor(e.z)]; },
  goals: b => {
    strategy(b); sweep(b); circle(b); let scan = 10;
    b.hunt(1, { // PhantomAttackPlayerTargetGoal: раз в 3 секунды ищет игрока под собой
      can: () => {
        if (scan > 0) { scan--; return false; } scan = 30; const p = b.env.safe() ? null : b.env.player(); if (!p) return false; const a = box(b.e), q = box(p), h = b.env.eye();
        if (!(a[0] - 16 < q[3] && a[3] + 16 > q[0] && a[1] - 64 < q[4] && a[4] + 64 > q[1] && a[2] - 16 < q[5] && a[5] + 16 > q[2]) || b.far(p) > (h > 1 && h < 1.5 ? 64 * .8 : 64) ** 2 || !b.see(p)) return false; b.foe = -1; return true;
      },
      go: () => !!seen(b),
    });
  },
};

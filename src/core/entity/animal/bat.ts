// Летучая мышь (Bat): висит под блоком вниз головой; спугнули — порхает к случайным точкам рядом. ponytail: плиты и нить задевает, как все
import { f32 } from '../base.ts';
import { info, FLAG } from '../../world/game.ts';
import type { Kind } from '../mob.ts';
import { dist2, state, type Brain } from '../ai/brain.ts';
import { wrap, yawTo } from '../ai/angles.ts';

const S = state(() => ({ rests: true, to: null as number[] | null })), K = f32(.1), sign = Math.sign;
const hook = (b: Brain) => { const s = b.block(1); return !!s && !!((info(s)?.flags ?? 0) & FLAG.conductor); };
const wakes = (b: Brain) => { S(b).rests = false; b.env.sound(b.e, 'entity.bat.takeoff', .05, 1 + (Math.random() - Math.random()) * .2); };

export const bat: Kind = {
  w: .5, h: .9, eye: .45, hp: 6, quiet: 80, vol: .1, xp: 0, loot: [], speed: .7, swims: false, noFall: true, airy: true, silent: true, goals: () => {},
  tone: (_e, r) => f32(f32(f32(f32(r.float() - r.float()) * f32(.2)) + 1) * f32(.95)),
  think: b => { // customServerAiStep
    const s = S(b), { e, env, rnd: r } = b;
    if (s.rests) {
      if (!hook(b)) return wakes(b); if (r.int(200) === 0) e.head = r.int(360);
      const p = env.player(), h = env.eye(), d = h > 1 && h < 1.5 ? 3.2 : 4; if (p && b.far(p) <= d * d && b.see(p)) wakes(b); return;
    }
    if (s.to && (env.get(s.to[0], s.to[1], s.to[2]) || s.to[1] <= env.minY)) s.to = null;
    if (!s.to || r.int(30) === 0 || dist2(e, s.to[0] + .5, s.to[1] + .5, s.to[2] + .5) < 4) { const x = e.x + r.int(7) - r.int(7), y = e.y + r.int(6) - 2, z = e.z + r.int(7) - r.int(7); s.to = [Math.floor(x), Math.floor(y), Math.floor(z)]; }
    const dx = s.to[0] + .5 - e.x, dy = s.to[1] + .1 - e.y, dz = s.to[2] + .5 - e.z;
    e.vx += (sign(dx) * .5 - e.vx) * K; e.vy += (sign(dy) * f32(.7) - e.vy) * K; e.vz += (sign(dz) * .5 - e.vz) * K; b.zza = .5; e.rot = f32(e.rot + wrap(f32(yawTo(e.vx, e.vz) - e.rot)));
    if (r.int(100) === 0 && hook(b)) s.rests = true;
  },
  tick: (_w, e, b) => { if (S(b).rests) { e.vx = e.vy = e.vz = 0; e.y = Math.floor(e.y) + 1 - f32(.9); } else e.vy *= .6; },
  hurt: (_e, _by, b, harm) => { S(b).rests = false; return harm(); },
  sound: (_e, b, what) => what === 'ambient' && S(b).rests && b.rnd.int(4) !== 0 ? '' : 'bat.' + what, act: (_e, b) => S(b).rests ? 64 : 0,
};

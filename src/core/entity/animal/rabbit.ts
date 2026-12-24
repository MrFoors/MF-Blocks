// Кролик (Rabbit): ходит только прыжками, боится игрока, волков и монстров, ест морковь с грядки. ponytail: злого кролика (только командой) и рыхлого снега нет
import { f32, nm } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { animal, drop, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { JUMP, MOVE, dist2, state, type Brain } from '../ai/brain.ts';
import { yawTo } from '../ai/angles.ts';
import { breed, tempt } from '../ai/goal/animal.ts';
import { watch } from '../ai/goal/look.ts';
import { avoid, float, nearest, panic, player, stroll } from '../ai/goal/move.ts';

const S = state(() => ({ /** прыжок: тик и длина, сколько стоять после, стоял ли на земле, можно ли прыгать (canJump); скорость следующего прыжка; сыт морковью; прыжков всего */ t: 0, len: 0, wait: 0, ground: false, may: false, next: 0, full: 0, hops: 0 }));
const FLEE = 2.2, FOES = /^(zombie|zombie_villager|husk|zombified_piglin|skeleton|stray|bogged|parched|wither_skeleton|creeper|spider|cave_spider|enderman|silverfish|endermite)$/, SNOWY = /^(snowy_plains|ice_spikes|(deep_)?frozen_ocean|snowy_taiga|frozen_river|snowy_beach|frozen_peaks|jagged_peaks|snowy_slopes|grove)$/;

function jumping(b: Brain, on: boolean) { b.jumping = on; if (on) { const r = b.rnd; b.env.sound(b.e, 'entity.rabbit.jump', 1, f32(f32(f32(f32(r.float() - r.float()) * f32(.2)) + 1) * f32(.8))); } }
function spring(b: Brain) { const s = S(b); jumping(b, true); s.len = 15; s.t = 0; }
const pace = (b: Brain, v: number) => { b.sm = v; b.aimAt(b.want, v); }; // setSpeedModifier

/** RaidGardenGoal: спелая морковь в 16 клетках — идёт и откусывает. Как в игре, цель живёт один заход: дошёл — кусает в следующий раз */
function raid(b: Brain, prio: number) {
  const { e, env, rnd: r } = b, s = S(b); let next = 0, can = false, wants = false, near = false, tries = 0, at = [0, 0, 0]; const turn = (v: number) => v > 0 ? -v : 1 - v;
  const fits = (x: number, y: number, z: number) => nm(env.get(x, y, z)) === 'farmland' && wants && !can && /carrots\[age=7\]/.test(env.get(x, y + 1, z) ?? '') && (can = true);
  const find = () => { const c = b.cell(); for (let y = 0; y <= 1; y = turn(y)) for (let q = 0; q < 16; q++) for (let x = 0; x <= q; x = turn(x)) for (let z = x < q && x > -q ? q : 0; z <= q; z = turn(z)) if (fits(c[0] + x, c[1] + y - 1, c[2] + z)) { at = [c[0] + x, c[1] + y - 1, c[2] + z]; return true; } return false; };
  const walk = () => b.moveTo([at[0], at[1] + 1, at[2]], f32(.7));
  b.goal(prio, MOVE | JUMP, {
    every: true, can: () => { if (next <= 0) { can = false; wants = s.full <= 0; } if (next > 0) { next--; return false; } next = Math.ceil((200 + r.int(200)) / 2); return find(); },
    go: () => can && fits(at[0], at[1], at[2]), start: () => { walk(); tries = 0; r.int(r.int(1200) + 1200); },
    tick: () => {
      near = dist2(e, at[0] + .5, at[1] + 1.5, at[2] + .5) < 1; if (near) tries--; else if (++tries % 40 === 0) walk(); b.lookAt(at[0] + .5, at[1] + 1, at[2] + .5); if (!near) return;
      const age = /carrots\[age=(\d)\]/.exec(env.get(at[0], at[1] + 1, at[2]) ?? '')?.[1]; if (can && age) { if (+age === 0) env.destroy(at[0], at[1] + 1, at[2]); else env.nibble(at[0], at[1] + 1, at[2], `minecraft:carrots[age=${+age - 1}]`); s.full = 40; } can = false; next = 10;
    },
  });
}
/** getRandomRabbitVariant */
const fur = (w: Mobs, x: number, y: number, z: number) => { const n = Math.floor(w.env.random() * 100), at = w.env.biome(x, y, z); return SNOWY.test(at) ? n < 80 ? 'white' : 'white_splotched' : at === 'desert' ? 'gold' : n < 50 ? 'brown' : n < 90 ? 'salt' : 'black'; };

export const rabbit: Kind = {
  ...animal, w: .49, h: .6, eye: .59, baby: [.24, .4, .39], hp: 3, speed: f32(.3), food: /^((golden_)?carrot|dandelion|golden_dandelion)$/, loot: [drop('rabbit_hide', 0, 1), drop('rabbit', 0, 1), drop('rabbit_foot', 1, 1, { player: true, chance: .1 })],
  goals: b => {
    b.op = 'move'; float(b); panic(b, FLEE, () => pace(b, FLEE)); breed(b, 2, .8); tempt(b, 3, 1);
    avoid(b, 4, 8, FLEE, FLEE, player(b, 8)); avoid(b, 4, 10, FLEE, FLEE, nearest(b, /^wolf$/, 10)); avoid(b, 4, 4, FLEE, FLEE, nearest(b, FOES, 4)); raid(b, 5); stroll(b, 6, .6); watch(b, 11, 10);
  },
  think: b => { // customServerAiStep: приземлился — передышка; есть куда идти — повернулся и прыгнул
    const s = S(b), { e } = b; if (s.wait > 0) s.wait--; if (s.full > 0) s.full = Math.max(0, s.full - b.rnd.int(3));
    if (e.onGround) {
      if (!s.ground) { jumping(b, false); s.wait = b.wantSpeed < FLEE ? 10 : 3; s.may = false; }
      if (!b.jump) { if (b.op === 'move' && s.wait === 0) { const p = b.done() ? b.want : b.at(b.path!.next); e.rot = yawTo(p[0] - e.x, p[2] - e.z); spring(b); } } else if (!s.may) s.may = true;
    }
    s.ground = e.onGround;
  },
  pace: (b, v) => { if (b.e.water > 0) v = 1.5; if (v > 0) S(b).next = v; return v; },
  steer: b => { if (b.e.onGround && !b.jumping && !b.jump) pace(b, 0); else if (b.op === 'move' || b.op === 'jump') pace(b, S(b).next); b.steer(); },
  springs: b => { if (b.jump) { spring(b); b.jump = false; } },
  spring: (e, b) => { let p = b.wantSpeed <= .6 ? .2 : .3; if (!b.done() && b.at(b.path!.next)[1] > e.y + .5) p = .5; if (e.hcol || b.jumping && b.want[1] > e.y + .5) p = .5; return f32(f32(.42) * f32(f32(p) / f32(.42))); },
  sprung: (e, b) => { // jumpFromGround: с места — толчок вперёд и вверх
    S(b).hops++; if (!(b.wantSpeed > 0) || e.vx * e.vx + e.vz * e.vz >= .01) return; const y = e.age < 0 ? .5 : 1.5, l = Math.sqrt(y * y + 1), k = f32(.1), a = f32(e.rot * f32(Math.PI / 180)), z = 1 / l * k; e.vx -= z * msin(a); e.vy += y / l * k; e.vz += z * mcos(a);
  },
  live: (_w, _e, b) => { const s = S(b); if (s.t !== s.len) s.t++; else if (s.len) { s.t = s.len = 0; b.jumping = false; } },
  hatch: (w, e, x, y, z) => { e.skin = fur(w, x, y, z); },
  child: (w, a: Mob, o: Mob, r) => { const own = fur(w, Math.floor(a.x), Math.floor(a.y), Math.floor(a.z)); return { skin: r.int(20) !== 0 ? (r.int(2) ? o : a).skin : own }; },
  coat: e => e.skin ?? 'brown', act: (_e, b) => S(b).hops & 1 ? 64 : 0,
};

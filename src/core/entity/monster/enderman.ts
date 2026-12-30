// Эндермен (Enderman): злится от взгляда в глаза, перемещается, носит блоки, боится воды
import { box, boxesNear, clipBox, dims, f32, nm, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { griefs, drop, monster, type Kind } from '../mob.ts';
import { JUMP, MOVE, foot, state, type Brain } from '../ai/brain.ts';
import { atPlayer, updateAnger } from '../ai/anger.ts';
import { melee } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, stroll } from '../ai/goal/move.ts';
import { avenge, prey } from '../ai/goal/target.ts';
import { PT } from '../ai/path.ts';

const S = state(() => ({ /** злой (рот открыт), на него смотрели, когда сменил цель, когда кричал */ creepy: false, stared: false, changed: 0, cried: -1e9 }));
/** что берёт (тег enderman_holdable) и как этот блок стоит по умолчанию */
const HOLDABLE = /^(dandelion|(open|closed)_eyeblossom|golden_dandelion|poppy|blue_orchid|allium|azure_bluet|(red|orange|white|pink)_tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|dirt|coarse_dirt|rooted_dirt|mud|muddy_mangrove_roots|moss_block|pale_moss_block|grass_block|podzol|mycelium|sand|red_sand|gravel|brown_mushroom|red_mushroom|tnt|cactus|cactus_flower|clay|pumpkin|carved_pumpkin|melon|(crimson|warped)_(fungus|nylium|roots))$/;
const HELD: Record<string, string> = { grass_block: '[snowy=false]', podzol: '[snowy=false]', mycelium: '[snowy=false]', cactus: '[age=0]', carved_pumpkin: '[facing=north]', tnt: '[unstable=false]', muddy_mangrove_roots: '[axis=y]' };

/** isBeingStaredBy (isLookingAtMe): игрок смотрит ему в глаза */
function staredAt(b: Brain, p: Ent) {
  const g = b.env.gaze(); if (!g) return false; const R = f32(Math.PI / 180), a = f32(g[1] * R), c = f32(-f32(g[0]) * R), k = mcos(a), v = [f32(msin(c) * k), -msin(a), f32(mcos(c) * k)];
  const { e } = b, o = [p.x, b.eyesOf(p), p.z], to = [e.x, e.y + b.eye, e.z], d = to.map((q, i) => q - o[i]), l = Math.hypot(d[0], d[1], d[2]), n = Math.hypot(v[0], v[1], v[2]);
  return (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l / n > 1 - .025 / l && l <= 128 && !b.env.blocked(o, to);
}
const warp = (b: Brain, x: number, y: number, z: number) => { if (b.e.aboard !== undefined /* сидит в лодке */ || !b.env.warp(b.e, x, y, z)) return false; b.path = null; return true; };
/** teleport: наугад до 32 блоков */
function teleport(b: Brain) {
  const { e, rnd: r } = b; if (e.hp <= 0) return false;
  const x = e.x + (r.double() - .5) * 64, y = e.y + (r.int(64) - 32), z = e.z + (r.double() - .5) * 64; return warp(b, x, y, z);
}
/** teleportTowards: на 16 блоков к цели */
function teleportTo(b: Brain, t: Ent) {
  const { e, rnd: r } = b, d = [e.x - t.x, e.y + dims(e)[1] * .5 - b.eyesOf(t), e.z - t.z], l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
  const x = e.x + (r.double() - .5) * 8 - d[0] / l * 16, y = e.y + (r.int(16) - 8) - d[1] / l * 16, z = e.z + (r.double() - .5) * 8 - d[2] / l * 16; return warp(b, x, y, z);
}
/** EndermanFreezeWhenLookedAt: смотришь — стоит */
function freeze(b: Brain, prio: number) {
  let t: Ent | null = null; const can = () => { t = b.foe === -1 ? b.enemy() : null; return !!t && b.far(t) <= 256 && staredAt(b, t); };
  b.goal(prio, JUMP | MOVE, { can, go: can, start: () => { b.path = null; }, tick: () => { b.watch(t!); } });
}
/** взять блок из клетки, если его видно от себя */
export function grab(b: Brain, x: number, y: number, z: number) {
  const { e, env } = b, n = nm(env.get(x, y, z)); if (!HOLDABLE.test(n)) return; const from = [Math.floor(e.x) + .5, y + .5, Math.floor(e.z) + .5], to = [x + .5, y + .5, z + .5];
  const hides = (c: number[]) => !(c[6] === x && c[7] === y && c[8] === z) && (clipBox(c, from, to) || from.every((v, i) => v > c[i] && v < c[i + 3]));
  if (boxesNear(env.get, env.minY, [...from, ...from], [to[0] - from[0], 0, to[2] - from[2]]).some(hides)) return;
  env.set(x, y, z, null); e.carry = 'minecraft:' + n + (HELD[n] ?? '');
}
/** поставить свой блок: в пустую клетку на целый блок */
export const put = (b: Brain, x: number, y: number, z: number) => { if (b.e.carry && b.env.place(b.e, x, y, z, b.e.carry)) b.e.carry = undefined; };
/** EndermanLeaveBlockGoal, EndermanTakeBlockGoal */
function blocks(b: Brain, leave: number, take: number) {
  const { e, rnd: r } = b, may = () => griefs(b.env) && !!e.carry && r.int(1000) === 0, want = () => griefs(b.env) && !e.carry && r.int(10) === 0;
  b.goal(leave, 0, { can: may, go: may, tick: () => { const x = Math.floor(e.x - 1 + r.double() * 2), y = Math.floor(e.y + r.double() * 2), z = Math.floor(e.z - 1 + r.double() * 2); put(b, x, y, z); } });
  b.goal(take, 0, { can: want, go: want, tick: () => { const x = Math.floor(e.x - 2 + r.double() * 4), y = Math.floor(e.y + r.double() * 3), z = Math.floor(e.z - 2 + r.double() * 4); grab(b, x, y, z); } });
}
/** EndermanLookForPlayerGoal: посмотрел в глаза — через 5 тиков нападает; смотришь вблизи — переносится, далеко ушёл — переносится к тебе */
function lookForPlayer(b: Brain, prio: number) {
  const { env } = b, s = S(b); let wait = false, on = false, aggro = 0, tp = 0; const mad = (p: Ent) => !env.safe() && (staredAt(b, p) || atPlayer(b));
  b.hunt(prio, {
    can: () => { const p = env.player(); return wait = !!p && mad(p) && b.far(p) <= b.range * b.range && b.see(p); },
    go: () => { const p = env.player(); if (wait) { if (!p || !mad(p)) return false; b.face(p, 10); return true; } return on && !!p && !env.safe(); },
    start: () => { aggro = 3; tp = 0; s.stared = true; }, stop: () => { wait = on = false; b.foe = null; },
    tick: () => {
      if (!b.enemy()) on = false; const p = env.player();
      if (wait) { if (--aggro <= 0) { wait = false; on = true; b.foe = -1; } }
      else if (on && p) { if (staredAt(b, p)) { if (b.far(p) < 16) teleport(b); tp = 0; } else if (b.far(p) > 256 && tp++ >= 15 && teleportTo(b, p)) tp = 0; }
    },
  });
}
export const enderman: Kind = {
  ...monster, w: .6, h: 2.9, eye: 2.55, hp: 40, step: 1, swims: true, plainSteps: true, speed: f32(.3), range: 64, hit: 7, malus: { [PT.WATER]: -1 }, loot: [drop('ender_pearl', 0, 1)],
  goals: b => { float(b); freeze(b, 1); melee(b, 2); stroll(b, 7, 1, 0); watch(b, 8, 8); idle(b, 8); blocks(b, 10, 11); lookForPlayer(b, 1); avenge(b, 2); prey(b, 3, /^endermite$/); },
  value: () => 0,
  target: (b, v) => { // setTarget: злой — быстрее; от взгляда — кричит, не чаще раза в 20 секунд
    const s = S(b), t = b.e.tickCount; b.bonus = v === null ? 0 : f32(.15); if (v === null) { s.changed = 0; s.creepy = s.stared = false; return; }
    s.changed = t; if (s.creepy) return; s.creepy = true; if (s.stared && t >= s.cried + 400) { s.cried = t; b.env.sound(b.e, 'entity.enderman.stare', 2.5, 1); }
  },
  wake: (_w, _e, b) => updateAnger(b),
  think: b => { // customServerAiStep: днём под открытым небом успокаивается и перемещается
    const { e, env } = b; if (env.night() || e.tickCount < S(b).changed + 600) return; const br = b.magic(), c = foot(e);
    if (br > .5 && env.sky(c[0], c[1], c[2]) && f32(b.rnd.float() * 30) < f32(f32(br - f32(.4)) * 2)) { b.foe = null; teleport(b); }
  },
  live: (w, e) => { if (w.rained(e)) w.hurt(e, 1, { fall: true }); }, // isSensitiveToWater
  hurt: (_e, by, b, harm) => { // от снаряда уходит, от всего, кроме чужого удара, — чаще всего тоже
    if (by.shot && _e.aboard === undefined) { for (let i = 0; i < 64 && !teleport(b); i++); return false; }
    const ok = harm(); if (!by.player && by.by === undefined && b.rnd.int(10) !== 0) teleport(b); return ok;
  },
  dies: (w, e) => { if (e.carry) w.env.drop(e, 0, nm(e.carry), 1); }, // блок из рук — целым (как «Шёлковым касанием»)
  sound: (_e, b, what) => `enderman.${what === 'ambient' && S(b).creepy ? 'scream' : what}`,
  coat: e => e.carry ?? '', act: (_e, b) => S(b).creepy ? 16 : 0,
};
/** злой ли — для тестов */
export const isCreepy = (b: Brain) => S(b).creepy;

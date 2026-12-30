// Иссушитель (WitherBoss): три головы — средняя гонится за целью, боковые выбирают свои; стреляют черепами. Собрали — 11 секунд неуязвим, растёт и взрывается.
// Здоровья меньше половины — в броне: стрелы и ветер не берут. Ранили — через секунду ломает блоки вокруг. Собирают — block/witherSkull.ts
import { dims, entityOrder, f32, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { griefs, UNDEAD, drop, monster, type Kind, type Mob } from '../mob.ts';
import { JUMP, LOOK, MOVE, state, type Brain } from '../ai/brain.ts';
import { DEG, atan2, wrap } from '../ai/angles.ts';
import { ranged } from '../ai/goal/attack.ts';
import { air, glide, hover } from '../ai/goal/fly.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { avenge, keep, type Memo } from '../ai/goal/target.ts';
import { GameRandom } from '../../random.ts';
import { fluidOf } from '../../world/fluid.ts';

const FLY = f32(.6), D = f32(Math.PI / 180), PI = f32(Math.PI), HOLD = 220;
/** WITHER_IMMUNE */
const TOUGH = /^minecraft:(barrier|bedrock|end_portal|end_portal_frame|end_gateway|(repeating_|chain_)?command_block|structure_block|jigsaw|moving_piston|light|reinforced_deepslate)\b/;
export const breaks = (s: string | null | undefined) => !!s && !TOUGH.test(s);
const S = state(() => ({ /** за кем: средняя голова, боковые (номера) */ who: [null, null, null] as (number | null)[], /** боковые: когда снова решать, сколько уже без дела, поворот и наклон */ next: [0, 0], bored: [0, 0], yaw: [0, 0], pitch: [0, 0], /** сколько до слома блоков */ smash: 0 }));
export const powered = (e: Mob) => e.hp <= 150;
const held = (e: Mob) => (e.life ?? 0) > 0;
/** getEntity: и умирающий; игрока записи (FakePlayer) по номеру не найти */
const seek = (b: Brain, id: number | null) => id === null ? null : id === -1 ? b.env.taped() ? null : b.env.player() : b.env.list.find(o => o.id === id && !o.removed) ?? null;
const prey = (o: Ent) => o.kind === 'player' || !UNDEAD.test((o as Mob).type) && (o as Mob).hp > 0 && !(o as Mob).limp;
/** живые, которых видно и можно трогать, в порядке участков игры (боковые головы берут случайного из списка); w, h — насколько шире и выше своей коробки, r — дальность */
function near(b: Brain, w: number, h: number, r: number) {
  const { e, env } = b, l = entityOrder(env.living(e, w)).filter(o => prey(o) && !(o.kind === 'player' && env.safe())), hidden = (o: Ent) => (o as Mob).fx?.has('invisibility') ? Math.max(r * .07, 2) : r;
  return l.filter(o => o.y < e.y + 3.5 + h && o.y + dims(o)[1] > e.y - h && !(b.far(o) > hidden(o) ** 2) && b.see(o));
}
/** голова: 0 — средняя, 1 и дальше — сбоку */
function skull(e: Mob, i: number) { const a = f32(f32(e.yaw + 180 * (i - 1)) * D); return i <= 0 ? [e.x, e.y + 3, e.z] : [e.x + mcos(a) * 1.3, e.y + f32(2.2), e.z + msin(a) * 1.3]; }
function spit(b: Brain, i: number, to: number[], blue: boolean) {
  const { e, env } = b, h = skull(e, i), R = env.random; env.sound(e, 'entity.wither.shoot', 2, (R() - R()) * .2 + 1); env.spit(e, h, [to[0] - h[0], to[1] - h[1], to[2] - h[2]], blue ? 'blue_skull' : 'wither_skull');
}
const at = (b: Brain, i: number, t: Ent) => spit(b, i, [t.x, t.y + (b.eyesOf(t) - t.y) * .5, t.z], i === 0 && b.rnd.float() < f32(.001));
const turn = (a: number, to: number, max: number) => f32(a + Math.max(-max, Math.min(max, wrap(f32(to - a)))));

/** WaterAvoidingRandomFlyingGoal */
function drift(b: Brain, prio: number) {
  const { e } = b; let to: number[] | null = null;
  const pick = () => { const a = f32(-e.head * D), c = mcos(f32(e.pitch * D)), x = f32(msin(a) * c), z = f32(mcos(a) * c); return hover(b, { x, z, h: 8, v: 7 }) ?? air(b, { x, z, h: 8, v: 4, up: -2 }); };
  b.goal(prio, MOVE, { can: () => b.noAction < 100 && b.rnd.int(60) === 0 && !!(to = pick()), go: () => !b.done(), start: () => { b.moveTo(to!, 1); }, stop: () => { b.path = null; } });
}
/** NearestAttackableTargetGoal<LivingEntity>: любой живой, кроме нежити; ищет каждый раз */
function anyone(b: Brain, prio: number) {
  const st: Memo = { un: 0, lim: 30, id: null }, { e } = b; let t: Ent | null = null;
  const pick = () => { let m = Infinity; t = null; for (const o of near(b, b.range, b.range, b.range)) { const d = (o.x - e.x) ** 2 + (o.y - e.y - b.eye) ** 2 + (o.z - e.z) ** 2; if (d < m) { m = d; t = o; } } return !!t; };
  b.hunt(prio, { can: pick, go: () => keep(b, st, false), start: () => { b.foe = t!.kind === 'player' ? -1 : t!.id; st.un = 0; }, stop: () => { b.foe = null; } });
}
/** aiStep до движения: зависает, летит за целью средней головы (в броне — не выше неё) */
function chase(b: Brain) {
  const { e } = b, t = seek(b, S(b).who[0]); e.vy *= .6; b.noAction = 0; // checkDespawn: гуляет и вдали от игрока
  if (t) {
    if (e.y < t.y || !powered(e) && e.y < t.y + 5) { const y = Math.max(0, e.vy); e.vy = y + (.3 - y * f32(.6)); }
    const x = t.x - e.x, z = t.z - e.z, d = x * x + z * z; if (d > 9) { const l = Math.sqrt(d); e.vx += x / l * .3 - e.vx * .6; e.vz += z / l * .3 - e.vz * .6; }
  }
  if (e.vx * e.vx + e.vz * e.vz > .05) e.rot = f32(f32(f32(atan2(e.vz, e.vx)) * DEG) - 90);
}
/** aiStep после движения: боковые головы поворачиваются; дым — случайное тратится, рисует клиент */
function look(b: Brain) {
  const { e, rnd: r } = b, s = S(b);
  for (const i of [0, 1]) {
    const t = seek(b, s.who[i + 1]); if (!t) { s.yaw[i] = turn(s.yaw[i], e.yaw, 10); continue; }
    const h = skull(e, i + 1), x = t.x - h[0], y = b.eyesOf(t) - h[1], z = t.z - h[2]; s.pitch[i] = turn(s.pitch[i], f32(-(atan2(y, Math.sqrt(x * x + z * z)) * 180 / PI)), 40); s.yaw[i] = turn(s.yaw[i], f32(f32(atan2(z, x) * 180 / PI) - 90), 10);
  }
  const luck = powered(e) ? new GameRandom(BigInt(e.tickCount * 31 + e.id)) : null, g = () => { r.gauss(); r.gauss(); r.gauss(); };
  for (let i = 0; i < 3; i++) { g(); if (luck?.int(4) === 0) g(); } if (held(e)) for (let i = 0; i < 3; i++) { r.gauss(); r.float(); r.gauss(); }
}
/** customServerAiStep */
function think(b: Brain) {
  const { e, env, rnd: r } = b, s = S(b), heal = (n: number) => { e.hp = Math.min(300, e.hp + n); };
  if (held(e)) { if (--e.life! <= 0) { env.explode(e, 7, e.y + b.eye); env.sound(e, 'entity.wither.spawn', 10, 1); } if (e.tickCount % 10 === 0) heal(10); return; }
  for (const i of [0, 1]) {
    if (e.tickCount < s.next[i]) continue; s.next[i] = e.tickCount + 10 + r.int(10);
    if (env.diff() >= 2 && s.bored[i]++ > 15) { const k = (v: number, d: number) => r.double() * (v + d - (v - d)) + (v - d), to = [k(e.x, 10), k(e.y, 5), k(e.z, 10)]; spit(b, i + 2, to, true); s.bored[i] = 0; }
    const id = s.who[i + 1];
    if (id === null) { const l = near(b, 20, 8, 20); if (l.length) { const t = l[r.int(l.length)]; s.who[i + 1] = t.kind === 'player' ? -1 : t.id; } continue; }
    const t = b.enemy(id); if (t && !(b.far(t) > 900) && b.see(t)) { at(b, i + 2, t); s.next[i] = e.tickCount + 40 + r.int(20); s.bored[i] = 0; } else s.who[i + 1] = null;
  }
  s.who[0] = b.foe;
  if (s.smash > 0 && --s.smash === 0 && griefs(env)) {
    const [X, Y, Z] = [e.x, e.y, e.z].map(Math.floor); let any = false;
    for (let z = Z - 1; z <= Z + 1; z++) for (let y = Y; y <= Y + 3; y++) for (let x = X - 1; x <= X + 1; x++) { const q = env.get(x, y, z); if (breaks(q) && !/^minecraft:(water|lava)\b/.test(q!)) { env.destroy(x, y, z); any = true; } }
    if (any) env.sound(e, 'entity.wither.break_block', 2, (env.random() - env.random()) * .2 + 1);
  }
  if (e.tickCount % 20 === 0) heal(1);
}
/** WitherSkullBlock.checkSpawn → makeInvulnerable */
export function summoned(e: Mob, yaw: number) { e.rot = e.yaw = yaw; e.life = HOLD; e.hp = 100; }

export const wither: Kind = {
  ...monster, w: .9, h: 3.5, eye: f32(3.5 * f32(.85)), hp: 300, armor: 4, speed: FLY, range: 40, xp: 50, loot: [drop('nether_star', 1, 1)], swims: false, gills: true, fireproof: true, noFall: true, nav: 'fly', dense: true, unstuck: true, spares: (_e, _id, o) => !!o && UNDEAD.test(o.type),
  bane: { id: 'wither2', ticks: [0, 0, 200, 800] },
  goals: b => { b.goal(0, MOVE | JUMP | LOOK, { can: () => held(b.e), go: () => held(b.e) }); ranged(b, 2, 1, 40, 20); drift(b, 5); watch(b, 6, 8); idle(b, 7); avenge(b, 1); anyone(b, 2); },
  steer: b => glide(b, 10, FLY, FLY, true), wake: (_w, _e, b) => chase(b), think, live: (_w, _e, b) => look(b), throws: (_w, _e, t, b) => at(b, 0, t),
  hurt: (e, by, b, harm) => {
    if (held(e) || powered(e) && by.arrow) return false; const o = by.by !== undefined && by.by >= 0 ? b.env.find(by.by) : null; if (o && UNDEAD.test(o.type)) return false;
    const s = S(b); if (s.smash <= 0) s.smash = 20; s.bored[0] += 3; s.bored[1] += 3; return harm();
  },
  bar: e => ({ name: 'entity.minecraft.wither', color: 'purple', left: held(e) ? 1 - e.life! / HOLD : e.hp / 300, dark: true }),
  act: e => powered(e) ? 512 : 0, coat: (e, b) => [e.life ?? 0, ...b ? [...S(b).yaw, ...S(b).pitch].map(Math.round) : [e.yaw, e.yaw, 0, 0]].join(),
};

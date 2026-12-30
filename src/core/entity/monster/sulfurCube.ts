// Серный куб (SulfurCube, SulfurCubeArchetypes): безобидный, прыгает, как слизень; большой глотает блок – из рук или с земли – и становится мячом: от удара и толчка игрока летит, скачет,
// скользит, липнет или плавает – смотря какой блок внутри (gen/cubes.ts). С динамитом – взрывается (огниво, огонь, соседний взрыв, редстоун), с магмой – жжётся. Ножницы вынимают блок, ведро забирает куб.
// Погиб – двое маленьких; маленький растёт, от слизи – быстрее.
// ponytail: поводка нет; у проглоченного блока теряются его свойства (имя); раздатчик с огнивом динамит в кубе не поджигает; когда едешь верхом, кубы не пинаешь
import { box, f32, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { CUBES, CUBE_OF, type CubeKind } from '../../world/gen/cubes.ts';
import { griefs, tone, type Blow, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { LOOK, state, type Brain } from '../ai/brain.ts';
import { rub } from '../body.ts';
import { eyeH } from '../kinds.ts';
import { S as C, cube, go, hops, setSize, sizeOf, split, steer, tick, voice } from './cubemob.ts';

const S = state(() => ({ /** какой блок внутри был в прошлом тике; его нрав */ had: '', kind: null as CubeKind | null, /** через сколько тиков снова подберёт блок; когда слышно следующий толчок */ rest: 0, quiet: 0, /** где был игрок */ was: null as number[] | null, /** последний удар: сила, кто */ blow: null as { dmg: number, from: number[] } | null }));
const bare = (id: string) => id.replace('minecraft:', ''), eats = (id: string) => bare(id) in CUBE_OF, inside = (e: Mob) => e.grip ? bare(e.grip.id) : '', say = (b: Brain, what: string, vol = 1, pitch = 1) => b.env.sound(b.e, 'entity.' + what, vol, pitch), D = f32(Math.PI / 180);
const lit = (e: Mob) => (e.fuse ?? -1) >= 0, ripe = (e: Mob, b: Brain) => !!S(b).kind?.boom && b.env.on?.('tnt_explodes') !== false && e.hp > 0 && !lit(e);

/** collectEquipmentChanges: проглотил – цели забыл и катается, вынули – снова прыгает */
function turn(b: Brain) {
  const { e } = b, s = S(b), now = inside(e); if (s.had === now) return; s.had = now; const k = s.kind = now ? CUBES[CUBE_OF[now]] ?? null : null; b.wipe();
  if (now) b.setSpeed(0); else hunger(b); e.step = now ? 0 : .6; e.bounce = k?.bounce; e.slip = k ? f32(k.slip) : undefined; e.drag = k ? rub(.91, k.drag) : undefined; e.firm = k ? Math.max(0, Math.min(1, k.heavy)) : undefined;
}
/** primeTime: зажгли; soon – от взрыва рядом, сразу */
function prime(e: Mob, b: Brain, soon: boolean) { const n = S(b).kind!.boom![1]; e.fuse = soon ? b.rnd.int(Math.max(1, Math.trunc(n / 4))) + Math.trunc(n / 8) : n; say(b, 'tnt.primed', f32(f32(.4) * sizeOf(e)), tone(e, b.rnd)); }
const unit = (v: number[]) => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return l < f32(1e-5) ? [0, 0, 0] : v.map(q => q / l); };
const spin = ([x, y]: number[], a: number) => { const c = mcos(a), s = msin(a); return [f32(f32(x * c) - f32(y * s)), f32(f32(y * c) + f32(x * s))]; };
/** knockback с блоком внутри: куда попал – туда и летит: сбоку – вбок, снизу – вверх; soft – добавка бегущего игрока */
function kick(b: Brain, dir: number[], soft?: number) {
  const { e } = b, s = S(b), k = s.kind; if (!k || !s.blow) return; const { dmg, from } = s.blow, H = f32(k.kick[0]), V = f32(k.kick[1]), yr = f32(-from[4] * D), xr = f32(from[5] * D), xc = mcos(xr);
  const aim = unit([f32(msin(yr) * xc), -msin(xr), f32(mcos(yr) * xc)]), eye = [from[0], from[1] + f32(from[3]), from[2]], a = box(e), mid = [(a[0] + a[3]) / 2, (a[1] + a[4]) / 2, (a[2] + a[5]) / 2], to = (dy: number) => unit([mid[0] - eye[0], mid[1] + dy - eye[1], mid[2] - eye[2]]);
  const t = to(0), way = spin([f32(dir[0]), f32(dir[1])], f32(f32(Math.atan2(aim[0] * t[2] - aim[2] * t[0], aim[0] * t[0] + aim[2] * t[2])) * f32(1.6)));
  const half = f32(.5 * f32(e.tall!)), top = to(half)[1], low = to(-half)[1], q = (aim[1] - top) / (low - top), f = f32(q < 0 ? -1 : q > 1 ? 1 : -1 + q * 2), part = Math.abs(f32(f * .5)) * (f < 0 ? -1 : 1);
  const p = [f32(H * f32(1 - part)), f32(V * f32(1 + part))], dx = e.x - from[0], dy = e.y - from[1], dz = e.z - from[2], up = f32(Math.atan2(-dy, Math.sqrt(dx * dx + dz * dz)));
  let r = spin(p, f32(-up * f32(.8))); const most = Math.max(H > 0 ? f32(Math.abs(r[0]) / H) : 0, V > 0 ? f32(Math.abs(r[1]) / V) : 0); if (most > 1) r = r.map(v => f32(v * f32(1 / most)));
  const m = f32(f32(Math.sqrt(dmg)) * (soft === undefined ? 1 : f32(f32(soft) * .25))), give = f32(1 - Math.max(-2, Math.min(1, k.heavy))), lim = (v: number) => Math.max(-128, Math.min(128, v)), h = lim(f32(f32(f32(r[0] * m) * give) * f32(.4))), v = lim(f32(f32(r[1] * m) * give)), w = unit([way[0], 0, way[1]]);
  e.vx -= w[0] * h; e.vy += v * 1.2; e.vz -= w[2] * h; say(b, k.hit.replace('entity.', ''));
}
/** ноги, высота глаз и взгляд того, кто ударил */
function striker(b: Brain, by: Blow) {
  if (by.from) return by.from; const { env } = b, id = by.player ? -1 : by.by; if (id === undefined || id === null) return null;
  if (id < 0) { const p = env.player(), g = env.gaze() ?? [0, 0]; return p && [p.x, p.y, p.z, env.eye(), g[0], g[1]]; } const o = env.find(id) as Mob | null; return o && [o.x, o.y, o.z, eyeH(o), o.rot, o.pitch];
}
/** hurtServer: с блоком внутри удары не ранят, а толкают; огонь и взрыв зажигают динамит */
const hurt: Kind['hurt'] = (e, by, b, harm, dmg) => {
  if (!e.grip) return !lit(e) && harm(); const s = S(b), burns = !by.fall && !by.dir && !by.player && !by.blast && !by.magic && (e.fire! > 0 || e.lava > 0);
  if (ripe(e, b)) { if (burns || by.arrow && (b.env.list.some(q => q.kind === 'arrow' && (q as Ent & { fire?: number }).fire! > 0 && b.far(q) < 9))) prime(e, b, false); else if (by.blast) prime(e, b, true); }
  if (burns || by.magic) return !lit(e) && harm(); const from = by.dir && !by.blast && striker(b, by); if (from) { s.blow = { dmg, from }; kick(b, by.dir!); } return true;
};
/** берёт блок (equipItem, pickUpItem) */
function swallow(e: Mob, b: Brain, id: string) { e.grip = { id: 'minecraft:' + bare(id), count: 1 }; say(b, 'sulfur_cube.absorb'); }
const spit = (w: Mobs, e: Mob) => { if (e.grip) w.env.drop(e, e.tall!, bare(e.grip.id), 1); e.grip = undefined; };

/** SulfurCubeTemptGoal, SulfurCubeSearchForItemsGoal: за слизью или блоком в руке, к брошенному блоку */
function hunger(b: Brain) {
  hops(b); const { e, env } = b, c = C(b); let calm = 0, item: Ent | null = null; const wants = (id: string) => e.age < 0 ? bare(id) === 'slime_ball' : eats(id), at = (o: Ent) => { b.face(o, 10); c.dir = e.rot; c.mad = true; };
  const near = () => { if (calm > 0) { calm--; return false; } const p = env.player(), h = env.eye(), d = h > 1 && h < 1.5 ? 6.4 : 8; return !!p && b.far(p) <= d * d && env.hold().some(wants); };
  b.goal(2, LOOK, { can: near, go: near, stop: () => { go(b, 0); calm = 50; }, tick: () => { const p = env.player(); if (!p) return; b.watch(p, 95, 0); if (b.far(p) < 1) go(b, 0); else at(p); } });
  const find = () => { item = null; if (e.age < 0 || S(b).rest > 0) return false; let d = Infinity; for (const i of env.loose(e, 8, 8)) if (eats((i as Ent & { item: { id: string } }).item.id) && b.far(i) < d) { d = b.far(i); item = i; } return !!item; };
  b.goal(3, LOOK, { can: find, go: find, tick: () => { if (item) at(item); } });
}
/** playerPush: игрок идёт в куб с блоком – толкает его, тем сильнее, чем быстрее */
function shove(w: Mobs, e: Mob, b: Brain) {
  const s = S(b), p = w.env.player(), was = s.was; s.was = p && [p.x, p.y, p.z]; if (!p || !e.grip || e.hp <= 0) return; const a = box(e), dx = e.x - p.x, dz = e.z - p.z, k = s.kind;
  if (!w.env.touches([a[0] - 1, a[1] - .5, a[2] - 1, a[3] + 1, a[4] + .5, a[5] + 1]) || !(Math.sqrt(dx * dx + dz * dz) < f32(1.3)) || p.y > e.y + e.tall! || p.y + (p.tall ?? 1.8) <= e.y) return;
  const power = Math.max(0, 1 - Math.max(-2, Math.min(1, k?.heavy ?? 0))), u = unit([dx, 0, dz]), v = was ? Math.sqrt((p.x - was[0]) ** 2 + (p.y - was[1]) ** 2 + (p.z - was[2]) ** 2) : 0, sp = Math.min(.5, v * 2 * f32(.3)), d = [u[0] * power * sp, e.onGround ? power * f32(.3) * sp : 0, u[2] * power * sp];
  if (k && d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > k.loud * k.loud && s.quiet <= 0) { s.quiet = Math.trunc(k.rest * 20); say(b, k.push.replace('entity.', '')); }
  e.vx += d[0]; e.vy += d[1]; e.vz += d[2]; if (k?.hot && !w.env.safe()) w.env.zap(e, p, 1, true, undefined, true);
}
const jumps = steer(1);
export const sulfur_cube: Kind = {
  ...cube, w: f32(f32(.49) * 2), h: f32(f32(.49) * 2), eye: f32(f32(.175) * 2), baby: [.49, .49, .175], hp: 8, speed: f32(f32(.2) + f32(f32(.1) * 2)), maxHp: e => 4 * sizeOf(e), food: /^slime_ball$/, scale: undefined, power: undefined, bumped: undefined, goals: hunger, dip: e => f32(e.tall!) * .2,
  xp: (e, b) => e.age < 0 ? 0 : 1 + b.rnd.int(2), gills: e => !!e.grip, tread: (w, e, _b, on) => { if (!e.grip) w.env.step(e, on); },
  hatch: (w, e) => { setSize(e, 2, sulfur_cube); C(w.brain(e)).dir = w.env.random() * 360; }, grew: (_w, e) => { setSize(e, 2, sulfur_cube); }, child: () => ({}),
  begin: (w, e, b) => { // tick: фитиль, сигнал редстоуна
    if (e.size === undefined || e.age < 0 && e.size > 1) { const hp = e.hp; setSize(e, e.age < 0 ? 1 : 2, sulfur_cube); if (e.age >= 0) e.hp = Math.min(8, hp); }
    const k = S(b).kind; if (e.fuse! > 0) e.fuse!--; if (k?.boom && e.fuse === 0) { w.remove(e); if (w.env.on?.('tnt_explodes') !== false) w.env.explode(e, k.boom[0], e.y + e.tall! * .0625); return true; }
    if (ripe(e, b) && w.env.powered(...b.cell() as [number, number, number])) prime(e, b, false);
  },
  wake: (_w, _e, b) => turn(b), think: b => { const s = S(b); if (s.rest > 0) s.rest--; if (s.quiet > 0) s.quiet--; },
  steer: b => { if (!b.e.grip) jumps(b); }, heads: b => { const { e } = b; if (!e.grip) return undefined; let a = f32(e.rot % 90); if (a >= 45) a = f32(a - 90); if (a < -45) a = f32(a + 90); e.rot = e.head = f32(e.rot - a); return 'still'; },
  bobs: (e, b) => { if (!e.grip || !S(b).kind?.floats) return; const n = (e.water > 0 ? e.water : e.lava) - f32(e.tall!) * .2 + f32(f32(.2) * msin(f32(e.tickCount * f32(.4)))); if (n > 0) e.vy += Math.min(1, n) * f32(.04); }, // travelInFluid
  live: (w, e, b) => { if (e.hp <= 0 || !griefs(w.env) || e.age < 0 || e.grip || S(b).rest > 0) return; const i = w.env.loose(e, 1, 0).find(q => eats((q as Ent & { item: { id: string } }).item.id)); if (i) swallow(e, b, w.env.grab(e, i, 'one')); },
  tick: (w, e, b) => { tick(w, e, b); shove(w, e, b); },
  bumps: (w, e, o, b) => { if (e.grip && S(b).kind?.hot && e.hp > 0) w.hurt(o, 1, {}); }, kicked: (b, power) => { if (!b.e.grip) return false; const f = S(b).blow?.from; if (f) kick(b, [msin(f32(f[4] * D)), -mcos(f32(f[4] * D))], power); return true; },
  hurt, gone: (w, e, b) => split(w, e, b, () => lit(e) ? 0 : 2), dies: (w, e) => { if (e.grip) w.brain(e).rnd.float(); /* шанс выпасть – всегда */ if (e.grip) w.env.drop(e, 0, bare(e.grip.id), 1); e.grip = undefined; },
  use: (w, e, item, b) => {
    if (e.age < 0) return item === 'slime_ball' ? undefined : null; if (lit(e)) return null; const { env } = w;
    if (ripe(e, b) && /^(flint_and_steel|fire_charge)$/.test(item)) { prime(e, b, false); return 'lit'; }
    if (item === 'shears' && e.grip) { spit(w, e); say(b, 'sulfur_cube.eject'); S(b).rest = 100; return 'shear'; }
    if (eats(item)) { if (inside(e) === item) return null; spit(w, e); swallow(e, b, item); return 'fed'; }
    if (item !== 'bucket') return null; env.sound(e, 'item.bucket.fill_sulfur_cube', 1, 1); w.remove(e); return 'fish';
  },
  ate: (w, e) => w.env.sound(e, 'entity.small_sulfur_cube.eat', f32(f32(.4) * sizeOf(e)), w.pitch(e)), sound: (e, _b, what) => voice(e, what), tone: undefined, coat: e => `${sizeOf(e)}:${inside(e)}`, act: e => lit(e) ? (e.fuse! + 1) * 256 : 0,
};

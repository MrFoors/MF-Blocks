// Дракон Края (EnderDragon, enderdragon/phases): летает кругами по точкам вокруг центра боя, пикирует, садится на портал, дышит, умирает в небе.
// Своё всё: aiStep не обычный (ни целей, ни тяжести, ни стен), поэтому тик — целиком здесь. Бьют его по частям тела, полный урон — только в голову и шею.
// Центр боя (den) помнит сам дракон; у острова он будет из мира. Высоты точек — от него: в Крае остров стоит на высоте ~60, центр — 0.
import { FLAG, info } from '../../world/game.ts';
import { box, f32, moveRelative, nm, secTouch, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { state, type Brain } from '../ai/brain.ts';
import { DEG, atan2, wrap } from '../ai/angles.ts';
import { spills, monster, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';

/** фаза — номером, как в игре (EnderDragonPhase) */
export const PHASE = { hold: 0, strafe: 1, approach: 2, landing: 3, takeoff: 4, flame: 5, scan: 6, roar: 7, charge: 8, dying: 9, hover: 10 } as const;
export type Phase = typeof PHASE[keyof typeof PHASE];
const SITS = new Set<number>([PHASE.flame, PHASE.scan, PHASE.roar, PHASE.hover]);
export const sits = (p: number) => SITS.has(p);
/** части: ширина, высота; порядок — как в игре */
export const PARTS: readonly (readonly [string, number, number])[] = [['head', 1, 1], ['neck', 3, 3], ['body', 5, 3], ['tail', 2, 2], ['tail', 2, 2], ['tail', 2, 2], ['wing', 4, 2], ['wing', 4, 2]];
const HEAD = 0, NECK = 1, BODY = 2, TAIL = 3, WING = 6, D = f32(Math.PI / 180), PI = f32(Math.PI), HP = 200;
/** сквозь что пролетает, что сломать не может (dragon_transparent, dragon_immune) */
const THRU = /^(light|fire|soul_fire|air|cave_air|void_air)$/, FIRM = /^(barrier|bedrock|end_portal|end_portal_frame|end_gateway|(repeating_|chain_)?command_block|structure_block|jigsaw|moving_piston|obsidian|crying_obsidian|end_stone|iron_bars|respawn_anchor|reinforced_deepslate|test_block|test_instance_block)$/;
const near2 = (p: number[], e: Ent) => (p[0] - e.x) ** 2 + (p[1] - e.y) ** 2 + (p[2] - e.z) ** 2;
const unit = (v: number[]) => { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return l < 1e-5 ? [0, 0, 0] : v.map(q => q / l); };

type Node = { x: number, y: number, z: number, f: number, g: number, h: number, i: number, closed: boolean, from: Node | null };
const node = (x: number, y: number, z: number): Node => ({ x, y, z, f: 0, g: 0, h: 0, i: -1, closed: false, from: null });
const dist = (a: Node, b: Node) => { const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z; return f32(Math.sqrt(f32(x * x + y * y + z * z))); };
type Way = { l: Node[], i: number };
const done = (w: Way) => w.i >= w.l.length;

const S = state(() => ({
  /** через сколько тиков зарычит на лету */ growl: 100,
  phase: PHASE.hover as Phase, /** куда летит; путь по точкам; против часовой ли */ to: null as number[] | null, way: null as Way | null, clock: [false, false],
  /** у фазы: сколько тиков, сколько раз дышал, заряд огненного шара, облако перед ним, первый ли тик */ t: 0, flames: 0, load: 0, prey: null as number | null, cloud: null as Ent | null, first: false,
  /** поворачивает (yRotA); упёрся в стену; урон, пока сидит */ turn: 0, wall: false, sat: 0, /** последние 64 тика: высота и поворот (DragonFlightHistory) */ past: [] as [number, number][], at: -1,
  parts: PARTS.map(() => [0, 0, 0]), /** кристалл, что лечит */ gem: null as number | null, nodes: null as Node[] | null, /** когда последний раз сбил игрока крылом */ bat: -1e9, dying: 0,
}));
export const dragonPhase = (b: Brain) => S(b).phase;

// ─── точки полёта ───
const LINKS = [6146, 8197, 8202, 16404, 32808, 32848, 65696, 131392, 131712, 263424, 526848, 525313, 1581057, 3166214, 2138120, 6373424, 4358208, 12910976, 9044480, 9706496, 15216640, 13688832, 11763712, 8257536];
const den = (b: Brain): number[] => b.e.mem?.den ?? [0, 0, 0];
/** живых кристаллов на столбах; null — боя нет */
const gems = (b: Brain) => b.env.bout?.(b.e)?.gems ?? null;
/** getHeightmapPos: над верхним блоком, который держит или с водой */
export function crown(b: Brain, x: number, z: number) {
  let y = b.env.roof(x, z) - 1; for (; y >= b.env.minY; y--) { const s = b.env.get(x, y, z), i = s ? info(s) : null; if (i && (i.collision?.length || /^(water|lava)$/.test(nm(s))) && !/_leaves$/.test(nm(s))) break; } return y + 1;
}
const podium = (b: Brain) => { const c = den(b); return [c[0], crown(b, c[0], c[2]), c[2]]; };
function nodes(b: Brain) {
  const s = S(b); if (s.nodes) return s.nodes; const c = den(b), l: Node[] = [];
  for (let i = 0; i < 24; i++) {
    const [r, k, n, up] = i < 12 ? [60, f32(PI / 12), i, 5] : i < 20 ? [40, f32(PI / 8), i - 12, 15] : [20, f32(PI / 4), i - 20, 5], a = f32(2 * f32(-PI + f32(k * n)));
    const x = c[0] + Math.floor(f32(r * mcos(a))), z = c[2] + Math.floor(f32(r * msin(a))); l.push(node(x, Math.max(c[1] + 73, crown(b, x, z) + up), z));
  }
  return s.nodes = l;
}
/** ближайшая точка; кристаллов нет — только внутренние круги */
function closest(b: Brain, x = b.e.x, y = b.e.y, z = b.e.z) {
  const l = nodes(b); let best = 0, d = 10000; x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
  for (let i = gems(b) ? 0 : 12; i < 24; i++) { const n = l[i], q = f32((x - n.x) ** 2 + (y - n.y) ** 2 + (z - n.z) ** 2); if (q < d) { d = q; best = i; } } return best;
}
/** EnderDragon.findPath: A* по точкам; куча — как в игре (при равной цене важен порядок) */
function route(b: Brain, a: number, z: number, end: Node | null): Way | null {
  const l = nodes(b), heap: Node[] = []; for (const n of l) { n.closed = false; n.f = n.g = n.h = 0; n.from = null; n.i = -1; }
  const up = (i: number) => { const n = heap[i]; while (i > 0) { const p = i - 1 >> 1; if (!(n.f < heap[p].f)) break; heap[i] = heap[p]; heap[i].i = i; i = p; } heap[i] = n; n.i = i; };
  const down = (i: number) => { const n = heap[i]; for (;;) { const p = 1 + (i << 1), r = p + 1; if (p >= heap.length) break; const lf = heap[p].f, rf = r < heap.length ? heap[r].f : Infinity, c = lf < rf ? p : r; if (!(Math.min(lf, rf) < n.f)) break; heap[i] = heap[c]; heap[i].i = i; i = c; } heap[i] = n; n.i = i; };
  const put = (n: Node) => { heap.push(n); up(heap.length - 1); }, from = l[a], to = l[z]; from.h = from.f = dist(from, to); put(from); let near = from, ok = false; const least = gems(b) ? 0 : 12;
  while (heap.length) {
    const n = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; down(0); } n.i = -1; if (n.x === to.x && n.y === to.y && n.z === to.z) { ok = true; break; }
    if (dist(n, to) < dist(near, to)) near = n; n.closed = true; const xi = l.indexOf(n);
    for (let i = least; i < 24; i++) if (LINKS[xi] & 1 << i) { const q = l[i]; if (q.closed) continue; const g = f32(n.g + dist(n, q)); if (q.i >= 0 && !(g < q.g)) continue; q.from = n; q.g = g; q.h = dist(q, to); const f = f32(q.g + q.h); if (q.i >= 0) { const was = q.f; q.f = f; if (f < was) up(q.i); else down(q.i); } else { q.f = f; put(q); } }
  }
  let tail = ok ? to : near; if (!ok && near === from) return null; if (end) { end.from = tail; tail = end; }
  const out: Node[] = []; for (let n: Node | null = tail; n; n = n.from) out.unshift(n); return { l: out, i: 0 };
}
/** следующая точка пути — и до 20 блоков выше */
function next(b: Brain) { const s = S(b), w = s.way; if (!w || done(w)) return; const n = w.l[w.i++]; let y: number; do y = f32(n.y + f32(b.rnd.float() * 20)); while (y < n.y); s.to = [n.x, y, n.z]; }
/** соседняя точка круга: раз в 8 — разворот и через полкруга */
function around(b: Brain, k: 0 | 1, all: boolean) {
  const s = S(b), i = closest(b); let j = i; if (b.rnd.int(8) === 0) { s.clock[k] = !s.clock[k]; j = i + 6; } j += s.clock[k] ? 1 : -1;
  j = all ? (j % 12 + 12) % 12 : (j - 12 & 7) + 12; s.way = route(b, i, j, null); if (s.way) s.way.i++;
}

// ─── фазы ───
/** игрок, которого можно бить: ближайший к точке (игрок один) */
const prey = (b: Brain) => b.env.safe() ? null : b.env.player();
/** setPhase: прошлая кончается, новая — с чистого листа */
export function setPhase(b: Brain, p: Phase) {
  const s = S(b); if (s.phase === p) return; if (s.phase === PHASE.flame && s.cloud) { b.env.clear(s.cloud); s.cloud = null; }
  s.phase = p; (b.e.mem ??= {}).phase = p; s.t = 0; s.to = null; s.way = null; if (p === PHASE.flame) s.flames++; if (p === PHASE.takeoff) s.first = true; if (p === PHASE.strafe) { s.load = 0; s.prey = null; }
}
const far = (b: Brain) => { const s = S(b), d = s.to ? near2(s.to, b.e) : 0; return d < 100 || d > 22500; };
/** летит на игрока — плюнуть огнём */
function strafe(b: Brain, t: Ent) {
  setPhase(b, PHASE.strafe); const s = S(b), { e } = b; s.prey = t.id; const X = Math.floor(t.x), Z = Math.floor(t.z), i = closest(b), j = closest(b, t.x, t.y, t.z), d = Math.sqrt((X - e.x) ** 2 + (Z - e.z) ** 2);
  s.way = route(b, i, j, node(X, Math.floor(t.y + Math.min(f32(.4) + d / 80 - 1, 10)), Z)); if (s.way) { s.way.i++; next(b); }
}
/** куда смотрит голова (getHeadLookVector) */
function gaze(b: Brain) {
  const s = S(b), { e } = b; let pitch = e.pitch; if (s.phase === PHASE.landing || s.phase === PHASE.takeoff) { const p = podium(b), d = Math.max(f32(f32(Math.sqrt((p[0] + .5 - e.x) ** 2 + (p[1] + .5 - e.y) ** 2 + (p[2] + .5 - e.z) ** 2)) / 4), 1); pitch = f32(f32(-f32(6 / d) * 1.5) * 5); } else if (sits(s.phase)) pitch = -45;
  const p = f32(pitch * D), y = f32(-e.head * D), c = mcos(p); return [f32(msin(y) * c), -msin(p), f32(mcos(y) * c)];
}
const angle = (e: Mob, t: Ent) => { const aim = unit([t.x - e.x, 0, t.z - e.z]), dir = unit([msin(f32(e.rot * D)), 0, -mcos(f32(e.rot * D))]); return f32(f32(Math.acos(f32(dir[0] * aim[0] + dir[2] * aim[2])) * f32(180) / PI) + .5); };
const DO: Record<number, (b: Brain, w: Mobs) => void> = {
  [PHASE.hold]: b => {
    if (!far(b)) return; const s = S(b), { rnd: r } = b, n = gems(b);
    if (s.way && done(s.way)) {
      const p = podium(b); if (r.int((n ?? 0) + 3) === 0) return setPhase(b, PHASE.approach);
      const t = prey(b), d = t ? ((p[0] + .5 - t.x) ** 2 + (p[1] + .5 - t.y) ** 2 + (p[2] + .5 - t.z) ** 2) / 512 : 64;
      if (t && (r.int(Math.trunc(d + 2)) === 0 || r.int((n ?? 0) + 2) === 0)) return strafe(b, t);
    }
    if (!s.way || done(s.way)) around(b, 0, n !== null); next(b);
  },
  [PHASE.strafe]: b => {
    const s = S(b), { e, env } = b, t = s.prey === -1 ? env.player() : s.prey === null ? null : env.find(s.prey); if (!t) return setPhase(b, PHASE.hold);
    if (s.way && done(s.way)) { const x = t.x - e.x, z = t.z - e.z; s.to = [t.x, t.y + Math.min(f32(.4) + Math.sqrt(x * x + z * z) / 80 - 1, 10), t.z]; }
    if (far(b)) { if (!s.way || done(s.way)) around(b, 1, (gems(b) ?? 0) > 0); next(b); }
    if (!(b.far(t) < 4096 && b.see(t))) { if (s.load > 0) s.load--; return; }
    s.load++; const a = angle(e, t); if (!(s.load >= 5 && a >= 0 && a < 10)) return;
    const v = (() => { const p = f32(e.pitch * D), y = f32(-e.head * D), c = mcos(p); return [f32(msin(y) * c), 0, f32(mcos(y) * c)]; })(), h = s.parts[HEAD], at = [h[0] - v[0], h[1] + .5 + .5, h[2] - v[2]], tall = f32(t.tall ?? 1.8);
    env.sound(e, 'entity.ender_dragon.shoot', 10, f32(f32(f32(env.random() - env.random()) * f32(.2)) + 1)); env.breathe(e, at, [t.x - at[0], t.y + tall * .5 - at[1], t.z - at[2]]); s.load = 0; if (s.way) s.way.i = s.way.l.length; setPhase(b, PHASE.hold);
  },
  [PHASE.approach]: b => {
    if (!far(b)) return; const s = S(b);
    if (!s.way || done(s.way)) {
      const i = closest(b), p = podium(b), c = den(b), t = prey(b), a = t && unit([t.x - c[0], 0, t.z - c[2]]); // центр боя у игры — всегда 0, 0
      s.way = route(b, i, a ? closest(b, c[0] - a[0] * 40, c[1] + 105, c[2] - a[2] * 40) : closest(b, c[0] + 40, p[1], c[2]), node(p[0], p[1], p[2])); if (s.way) s.way.i++;
    }
    next(b); if (s.way && done(s.way)) setPhase(b, PHASE.landing);
  },
  [PHASE.landing]: b => { const s = S(b); if (!s.to) { const p = podium(b); s.to = [p[0] + .5, p[1], p[2] + .5]; } if (near2(s.to, b.e) < 1) { s.flames = 0; setPhase(b, PHASE.scan); } },
  [PHASE.takeoff]: b => {
    const s = S(b), { e } = b; if (!s.first && s.way) { const p = podium(b); if (!((p[0] + .5 - e.x) ** 2 + (p[1] + .5 - e.y) ** 2 + (p[2] + .5 - e.z) ** 2 < 100)) setPhase(b, PHASE.hold); return; }
    s.first = false; const c = den(b), i = closest(b), v = gaze(b); let j = closest(b, c[0] - v[0] * 40, c[1] + 105, c[2] - v[2] * 40); j = (gems(b) ?? 0) > 0 ? j % 12 : (j - 12 & 7) + 12;
    s.way = route(b, i, j, null); if (s.way) { s.way.i++; next(b); }
  },
  [PHASE.flame]: b => {
    const s = S(b), { e, env } = b; if (++s.t >= 200) return setPhase(b, s.flames >= 4 ? PHASE.takeoff : PHASE.scan); if (s.t !== 10) return;
    const h = s.parts[HEAD], v = unit([h[0] - e.x, 0, h[2] - e.z]), x = h[0] + v[0] * 5 / 2, z = h[2] + v[2] * 5 / 2, y0 = h[1] + .5; let y = y0; const cell = [Math.floor(x), Math.floor(y), Math.floor(z)];
    while (!env.get(cell[0], cell[1], cell[2])) { if (--y < env.minY) { y = y0; break; } cell[1] = Math.floor(y); }
    s.cloud = env.cloud(e, [x, Math.floor(y) + 1, z], 5, 200, 0, 0);
  },
  [PHASE.scan]: b => {
    const s = S(b), { e } = b, t = prey(b), seen = (r: number) => t && b.far(t) <= r * r && b.see(t); s.t++;
    if (seen(20) && Math.abs(t!.y - e.y) <= 10) {
      if (s.t > 25) return setPhase(b, PHASE.roar); const a = angle(e, t!); if (!(a < 0 || a > 10)) return;
      const h = s.parts[HEAD], x = t!.x - h[0], z = t!.z - h[2], d = Math.max(-100, Math.min(100, ((v: number) => { v %= 360; return v >= 180 ? v - 360 : v < -180 ? v + 360 : v; })(180 - atan2(x, z) * 180 / PI - e.rot)));
      s.turn = f32(s.turn * f32(.8)); const l = f32(f32(Math.sqrt(x * x + z * z)) + 1); s.turn = f32(s.turn + f32(f32(d) * f32(f32(f32(.7) / Math.min(l, 40)) / l))); e.rot = f32(e.rot + s.turn);
    } else if (s.t >= 100) { const q = seen(150) ? [t!.x, t!.y, t!.z] : null; setPhase(b, PHASE.takeoff); if (q) { setPhase(b, PHASE.charge); s.to = q; } }
  },
  [PHASE.roar]: b => { const s = S(b); if (s.t === 0) b.env.sound(b.e, 'entity.ender_dragon.growl', 2.5, .8 + b.env.random() * .3); if (s.t++ >= 40) setPhase(b, PHASE.flame); },
  [PHASE.charge]: b => { const s = S(b); if (!s.to || s.t > 0 && s.t++ >= 10) return setPhase(b, PHASE.hold); if (far(b)) s.t++; },
  [PHASE.dying]: b => { const s = S(b); if (!s.to) { const p = podium(b); s.to = [p[0] + .5, p[1], p[2] + .5]; } b.e.hp = far(b) ? 0 : 1; },
  [PHASE.hover]: b => { const s = S(b); s.to ??= [b.e.x, b.e.y, b.e.z]; },
};
/** быстрота (вверх-вниз) и поворот */
const pace = (p: number) => p === PHASE.landing ? 1.5 : p === PHASE.charge || p === PHASE.dying ? 3 : p === PHASE.hover ? 1 : f32(.6);
function agile(e: Mob, p: number) { const v = f32(f32(Math.sqrt(e.vx * e.vx + e.vz * e.vz)) + 1), d = Math.min(v, 40); return p === PHASE.landing ? f32(d / v) : f32(f32(f32(.7) / d) / v); }

// ─── полёт и тело ───
const past = (s: ReturnType<typeof S>, n: number) => s.past[s.at - n & 63];
function fly(b: Brain) {
  const s = S(b), { e } = b, to = s.to; if (!to) return; const x = to[0] - e.x, z = to[2] - e.z, y0 = to[1] - e.y, d = x * x + y0 * y0 + z * z, max = pace(s.phase), h = Math.sqrt(x * x + z * z); let y = y0; if (h > 0) y = Math.max(-max, Math.min(max, y / h));
  e.vy += y * .01; e.rot = wrap(e.rot); const aim = unit([to[0] - e.x, to[1] - e.y, to[2] - e.z]), r0 = f32(e.rot * D), dir = unit([msin(r0), e.vy, -mcos(r0)]), dot = Math.max(f32(f32(f32(dir[0] * aim[0] + dir[1] * aim[1] + dir[2] * aim[2]) + .5) / 1.5), 0);
  if (Math.abs(x) > f32(1e-5) || Math.abs(z) > f32(1e-5)) { const q = Math.max(-50, Math.min(50, wrap(f32(f32(180 - f32(f32(atan2(x, z)) * DEG)) - e.rot)))); s.turn = f32(s.turn * f32(.8)); s.turn = f32(s.turn + f32(q * agile(e, s.phase))); e.rot = f32(e.rot + f32(s.turn * f32(.1))); }
  const span = f32(2 / (d + 1)); moveRelative(e, 0, 0, -1, f32(f32(.06) * f32(f32(dot * span) + f32(1 - span)))); const k = s.wall ? f32(.8) : 1; e.x += e.vx * k; e.y += e.vy * k; e.z += e.vz * k; secTouch(e);
  const v = unit([e.vx, e.vy, e.vz]), slide = .8 + .15 * (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2] + 1) / 2; e.vx *= slide; e.vy *= f32(.91); e.vz *= slide;
}
const partBox = (s: ReturnType<typeof S>, i: number) => { const p = s.parts[i], w = f32(PARTS[i][1]) / 2; return [p[0] - w, p[1], p[2] - w, p[0] + w, p[1] + PARTS[i][2], p[2] + w]; };
/** крыльями сбивает, головой и шеей кусает — всех живых рядом */
function reach(b: Brain) {
  const s = S(b), { e, env } = b, c = partBox(s, BODY), xm = (c[0] + c[3]) / 2, zm = (c[2] + c[5]) / 2, grow = (a: number[], x: number, y: number, dy = 0) => [a[0] - x, a[1] - y + dy, a[2] - x, a[3] + x, a[4] + y + dy, a[5] + x];
  for (const i of [WING, WING + 1]) for (const t of env.around(grow(partBox(s, i), 4, 2, -2), e)) {
    const x = t.x - xm, z = t.z - zm, d = Math.max(x * x + z * z, .1), push = [x / d * 4, f32(.2), z / d * 4], mob = t.kind === 'mob', bit = !sits(s.phase) && (mob ? (env.mind(t as Mob).hurtBy?.at ?? 0) < t.tickCount - 2 : s.bat < env.time() - 2);
    if (mob) { t.vx += push[0]; t.vy += push[1]; t.vz += push[2]; if (bit) env.zap(e, t, 5, true); } else { if (bit) s.bat = env.time(); env.zap(e, t, bit ? 5 : 0, true, push); }
  }
  for (const i of [HEAD, NECK]) for (const t of env.around(grow(partBox(s, i), 1, 1), e)) env.zap(e, t, 10, true);
}
/** checkWalls: ломает блоки на пути, если разрешено; иначе — летит медленнее */
function walls(b: Brain, i: number) {
  const { env, rnd: r } = b, a = partBox(S(b), i).map(Math.floor); let hit = false, broke = false;
  for (let x = a[0]; x <= a[3]; x++) for (let y = a[1]; y <= a[4]; y++) for (let z = a[2]; z <= a[5]; z++) { const s = env.get(x, y, z), n = nm(s); if (!s || THRU.test(n)) continue; if (env.wreck() && !FIRM.test(n) && y >= env.minY) { env.set(x, y, z, null); broke = true; } else hit = true; }
  if (broke) env.boomlet(a[0] + r.int(a[3] - a[0] + 1), a[1] + r.int(a[4] - a[1] + 1), a[2] + r.int(a[5] - a[2] + 1)); return hit;
}
/** где части тела от места дракона (tickPart): rot — куда летит, turn — как поворачивает, past(n) — высота и поворот n тиков назад */
export function bones(rot: number, turn: number, past: (n: number) => [number, number], sitting: boolean): number[][] {
  const p5 = past(5), tilt = f32(f32(f32(p5[0] - past(10)[0]) * 10) * D), ct = mcos(tilt), st = msin(tilt), a = f32(rot * D), s1 = msin(a), c1 = mcos(a), a2 = f32(a - f32(turn * f32(.01))), s2 = msin(a2), c2 = mcos(a2), up = sitting ? -1 : f32(p5[0] - past(0)[0]);
  return [[f32(f32(s2 * 6.5) * ct), f32(up + f32(st * 6.5)), f32(f32(-c2 * 6.5) * ct)], [f32(f32(s2 * 5.5) * ct), f32(up + f32(st * 5.5)), f32(f32(-c2 * 5.5) * ct)], [f32(s1 * .5), 0, f32(-c1 * .5)],
    ...[0, 1, 2].map(i => { const p = past(12 + i * 2), t = f32(a + f32(wrap(f32(p[1] - p5[1])) * D)), l = (i + 1) * 2; return [f32(-f32(f32(s1 * 1.5) + f32(msin(t) * l)) * ct), p[0] - p5[0] - f32(f32(l + 1.5) * st) + 1.5, f32(f32(f32(c1 * 1.5) + f32(mcos(t) * l)) * ct)]; }),
    [f32(c1 * 4.5), 2, f32(s1 * 4.5)], [f32(c1 * -4.5), 2, f32(s1 * -4.5)]];
}
function body(b: Brain) {
  const s = S(b), { e } = b, l = bones(e.rot, s.turn, n => past(s, n), sits(s.phase)).map(v => [e.x + v[0], e.y + v[1], e.z + v[2]]);
  for (const i of [BODY, WING, WING + 1]) s.parts[i] = l[i]; if (!(e.hurt > 0)) reach(b); s.parts = l; // бьёт головой там, где она была тик назад, — как в игре
  s.wall = [HEAD, NECK, BODY].map(i => walls(b, i)).some(Boolean);
}
/** кристалл рядом лечит: 1 за полсекунды; ищет ближайший в 32 блоках примерно раз в 10 тиков */
function heal(b: Brain) {
  const s = S(b), { e, env } = b; if (s.gem !== null) { if (!env.find(s.gem)) s.gem = null; else if (e.tickCount % 10 === 0 && e.hp < HP) e.hp = f32(e.hp + 1); }
  if (b.rnd.int(10) !== 0) return; let best: Mob | null = null, d = Infinity; for (const c of env.kin(e, 32, 32, /^end_crystal$/)) { const q = b.far(c); if (q < d) { d = q; best = c; } } s.gem = best?.id ?? null;
}
/** умирает: 10 секунд поднимается и рассыпается опытом (tickDeath). Первого дракона боя — 12000, остальных — 500 */
function die(w: Mobs, e: Mob, b: Brain) {
  const s = S(b), { env } = b, all = env.bout?.(e)?.fresh ? 12000 : 500; s.dying++; (e.mem ??= {}).dying = s.dying; if (s.dying === 1) env.sound(e, 'entity.ender_dragon.death', 5, 1);
  if (s.dying >= 180) { b.rnd.float(); b.rnd.float(); b.rnd.float(); } // место большого взрыва
  if (s.dying > 150 && s.dying % 5 === 0 && spills(env)) env.xp(e, Math.floor(f32(all * f32(.08)))); e.y += f32(.1); for (const p of s.parts) p[1] += f32(.1); secTouch(e);
  if (s.dying >= 200) { if (spills(env)) env.xp(e, Math.floor(f32(all * f32(.2)))); env.bout?.(e)?.killed(e); env.noise('entity_die', [e.x, e.y, e.z], e); w.remove(e); }
}
function begin(w: Mobs, e: Mob, b: Brain) {
  const s = S(b), { env, rnd: r } = b; if (e.mem?.phase !== undefined && s.at < 0) { s.phase = e.mem.phase; s.dying = e.mem.dying ?? 0; s.sat = e.mem.sat ?? 0; } // после загрузки: фаза та же, цель — заново
  if (e.hurt > 0) e.hurt--; if (e.cd > 0) e.cd--; b.first = false; w.changed.add(e);
  if (e.hp <= 0) { die(w, e, b); if (e.removed) return true; } else if (r.int(1000) < e.voice++) { e.voice = -monster.quiet; env.sound(e, 'entity.ender_dragon.ambient', 5, f32(f32(f32(r.float() - r.float()) * f32(.2)) + 1)); }
  if (e.hp <= 0) { r.float(); r.float(); r.float(); b.turnBody(); return true; } // место искры взрыва
  if (!sits(s.phase) && --s.growl < 0) { env.sound(e, 'entity.ender_dragon.growl', 2.5, .8 + env.random() * .3); s.growl = 200 + Math.floor(env.random() * 200); }
  heal(b); e.rot = wrap(e.rot); if (s.at < 0) s.past = Array.from({ length: 64 }, () => [e.y, e.rot]); s.at = s.at + 1 & 63; s.past[s.at] = [e.y, e.rot];
  const p = s.phase; DO[p](b, w); if (s.phase !== p) DO[s.phase](b, w); fly(b); e.yaw = e.rot; body(b); b.turnBody(); return true;
}

/** часть тела, как отдельная цель: снарядам, взрывам, копью. Всё остальное — у самого дракона */
export type Limb = Ent & { host: Mob, limb: number };
export const limbs = (b: Brain): Limb[] => { const s = S(b); if (s.at < 0 || b.e.hp <= 0) return []; return PARTS.map(([, w, h], i) => Object.assign(Object.create(b.e), { x: s.parts[i][0], y: s.parts[i][1], z: s.parts[i][2], wide: w / 2, tall: h, host: b.e, limb: i, path: [], vx: 0, vy: 0, vz: 0 })); };
export const whole = (e: Ent): [Ent, number | undefined] => (e as Limb).host ? [(e as Limb).host, (e as Limb).limb] : [e, undefined];
/** кристалл разрушен: лечил его — 10 урона в голову; кружил — летит на виновника */
export function shattered(w: Mobs, e: Mob, gem: Mob, byPlayer: boolean) { const b = w.brain(e), s = S(b), t = prey(b); if (s.gem === gem.id) w.hurt(e, 10, { limb: HEAD, blast: true, player: byPlayer }); if (s.phase === PHASE.hold && t && (byPlayer || near2([gem.x, gem.y, gem.z], t) < 4096)) strafe(b, t); }

export const ender_dragon: Kind = {
  ...monster, w: 16, h: 8, eye: f32(6.8), hp: HP, speed: f32(.7), swims: false, noFall: true, silent: true, aloof: true, fireproof: true, ghostly: true, airy: true, heavy: 0, vol: 5, xp: 0, loot: [], goals: () => {}, begin,
  hatch: (w, e) => { const b = w.brain(e), x = Math.floor(e.x), z = Math.floor(e.z); e.mem = { den: b.env.bout?.(e)?.at ?? [x, Math.floor(e.y) - 60, z] }; e.y += 20; setPhase(b, PHASE.hold); }, // ponytail: из яйца в игре он висит на месте; у нас — кружит над местом призыва, как в бою
  kicked: b => sits(S(b).phase), sound: (_e, _b, what) => what === 'death' ? 'generic.death' : 'ender_dragon.' + what,
  /** не голова и не шея — четверть урона; ранят только игрок и взрывы; сидит — стрелы отскакивают; четверть здоровья за посадку — взлетает */
  hurt: (e, by, b, harm, dmg) => {
    const s = S(b); if (s.phase === PHASE.dying) return false; if (sits(s.phase) && by.arrow) dmg = 0;
    const limb = by.limb ?? BODY; if (limb !== HEAD && limb !== NECK) dmg = f32(f32(dmg / 4) + Math.min(dmg, 1)); if (dmg < f32(.01)) return false; if (!by.player && !by.blast) return true;
    const was = e.hp; harm(dmg); if (sits(s.phase)) { s.sat = f32(s.sat + was - e.hp); if (s.sat > .25 * HP) { s.sat = 0; setPhase(b, PHASE.takeoff); } (e.mem ??= {}).sat = s.sat; } return true;
  },
  /** смертельный удар в полёте: летит к порталу и умирает там */ spared: (e, b) => { if (!sits(S(b).phase)) { e.hp = 1; setPhase(b, PHASE.dying); } },
  bar: e => ({ name: 'entity.minecraft.ender_dragon', color: 'pink', left: Math.max(0, e.hp) / HP, fog: true, reach: 192, from: e.mem?.den ? [e.mem.den[0], e.mem.den[1] + 128, e.mem.den[2]] : undefined }),
  /** фаза, упёрся ли в стену */ act: (_e, b) => S(b).phase * 1024 + (S(b).wall ? 512 : 0), /** «кристалл:умирает:портал (садится или взлетает)» */ coat: (_e, b) => { const s = b && S(b); return s ? `${s.gem ?? ''}:${s.dying}:${s.phase === PHASE.landing || s.phase === PHASE.takeoff ? podium(b) : ''}` : ':0:'; },
};

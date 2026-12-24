// Пчела (Bee): собирает пыльцу с цветов, носит её в улей (block/entity/beehive.ts), по дороге растит посевы; обидели — жалит всем роем и умирает.
// Что помнит после перезахода и в улье — mem: улей, цветок, пыльца, ужалила ли, сколько тиков без пыльцы, сколько не заходить в улей, сколько вырастила.
import { f32, nm, box, type Ent } from '../base.ts';
import { animal, type Kind, type Mob } from '../mob.ts';
import { MOVE, foot, state, type Brain, type GoalDef } from '../ai/brain.ts';
import { isAngry, atPlayer, calm, updateAnger } from '../ai/anger.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { melee } from '../ai/goal/attack.ts';
import { air, glide, hover } from '../ai/goal/fly.ts';
import { float } from '../ai/goal/move.ts';
import { keep, player, type Memo } from '../ai/goal/target.ts';
import { PT, type Path } from '../ai/path.ts';
import { mcos, msin } from '../../mth.ts';
import type { Mobs } from '../mobs.ts';

const WALK = f32(.3), FLY = f32(.6), D = f32(Math.PI / 180);
/** #bee_food: что едят и на что летят */
export const FLOWER = /^(dandelion|open_eyeblossom|poppy|blue_orchid|allium|azure_bluet|(red|orange|white|pink)_tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|peony|rose_bush|pitcher_plant|flowering_azalea(_leaves)?|mangrove_propagule|cherry_leaves|pink_petals|wildflowers|chorus_flower|spore_blossom|cactus_flower)$/;
/** attractsBees: не залитый водой, подсолнух — верхняя половина */
export const attracts = (s: string | null | undefined) => { const n = nm(s ?? undefined); return FLOWER.test(n) && !/waterlogged=true/.test(s!) && (n !== 'sunflower' || /half=upper/.test(s!)); };
export type BeeMem = { hive?: number[], flower?: number[], nectar?: boolean, stung?: boolean, /** ticksWithoutNectarSinceExitingHive, stayOutOfHiveCountdown, numCropsGrownSincePollination */ dry: number, out: number, crops: number };
export const memOf = (e: Mob) => (e.mem ??= { dry: 0, out: 0, crops: 0 }) as BeeMem;
const S = state(() => ({ w: null as Mobs | null, /** опыляет сейчас; кувырок перед уколом */ busy: false, rolls: false, /** сколько тиков не искать улей и цветок (−1 — ещё не решено); раз в сколько проверять, на месте ли они */ hiveWait: 0, flowerWait: -1, hiveEvery: 0, flowerEvery: 0,
  /** сколько в воде; сколько прошло с укола; во сколько раз больше клеток перебирать, ища путь */ wet: 0, since: 0, effort: 1, /** куда не долететь */ shun: [] as string[] }));
type At = number[];
/** Vec3i.closerThan от клетки пчелы */
const within = (b: Brain, p: At, d: number) => { const c = b.cell(); return (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2 < d * d; };
const hiveOf = (b: Brain) => { const h = memOf(b.e).hive; return h && within(b, h, 48) ? b.env.hive(h[0], h[1], h[2]) : null; };
const dropHive = (b: Brain) => { memOf(b.e).hive = undefined; S(b).hiveWait = 200; };
const span = (b: Brain, a: number, z: number) => a + b.rnd.int(z - a + 1); // Mth.nextInt
const dropFlower = (b: Brain) => { memOf(b.e).flower = undefined; S(b).flowerWait = span(b, 20, 60); };
/** wantsToEnterHive: с пыльцой, устала искать, ночь или дождь */
const homing = (b: Brain) => { const m = memOf(b.e); return m.out <= 0 && !S(b).busy && !m.stung && !b.enemy() && (!!m.nectar || m.dry > 3600 || b.env.dusk()) && !hiveOf(b)?.fire; };
/** pathfindRandomlyTowards: далеко — летит кусками примерно в ту сторону */
function drift(b: Brain, p: At) {
  const { e } = b, c = b.cell(), dy = Math.trunc(p[1]) - c[1], far = Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) + Math.abs(p[2] - c[2]), half = Math.trunc(far / 2);
  const to = air(b, { x: p[0] + .5 - e.x, z: p[2] + .5 - e.z, h: far < 15 ? half : 6, v: far < 15 ? half : 8, up: dy > 2 ? 4 : dy < -2 ? -4 : 0, wide: f32(Math.PI / 10) }, true); if (to) { S(b).effort = .5; b.moveTo(to, 1); }
}
const same = (a: Path, b: Path | null) => !!b && a.nodes.length === b.nodes.length && a.nodes.every((n, i) => n.x === b.nodes[i].x && n.y === b.nodes[i].y && n.z === b.nodes[i].z);
/** BlockPos.withinBoxByManhattanDistance: от ближних клеток к дальним */
function* around(c: At, r: number) {
  for (let d = 0; d <= r * 3; d++) for (let x = -Math.min(r, d); x <= Math.min(r, d); x++) { const m = Math.min(r, d - Math.abs(x)); for (let y = -m; y <= m; y++) { const z = d - Math.abs(x) - Math.abs(y); if (z <= r) for (const q of z ? [z, -z] : [0]) yield [c[0] + x, c[1] + y, c[2] + q]; } }
}

/** BeePollinateGoal: висит над цветком, пока не наберёт пыльцы (400 тиков), перелетая с места на место */
function pollinate(b: Brain, calmGoal: Calm) {
  const { e, env, rnd: r } = b, s = S(b), m = memOf(e); let got = 0, said = 0, t = 0, at: At | null = null, shut = new Map<string, number>(); const full = () => got > 400;
  const find = () => { const next = new Map<string, number>(), time = env.time(); let to: At | null = null;
    for (const p of around(b.cell(), 5)) { if (!attracts(env.get(p[0], p[1], p[2]))) continue; const k = p.join(), till = shut.get(k); if (till !== undefined && time < till) { next.set(k, till); continue; } if (b.create(p, 1)?.ok) { to = p; break; } next.set(k, time + 600); }
    shut = next; return to; };
  const off = () => (f32(f32(r.float() * 2) - 1)) * f32(.33333334), fly = () => b.aimAt(at!, f32(.35)), dist = (p: At) => Math.sqrt((p[0] - e.x) ** 2 + (p[1] - e.y) ** 2 + (p[2] - e.z) ** 2);
  calmGoal(4, MOVE, {
    every: true, can: () => { if (s.flowerWait > 0 || m.nectar || env.rain()) return false; const p = find(); if (!p) { s.flowerWait = span(b, 20, 60); return false; } m.flower = p; b.moveTo(p, f32(1.2)); return true; },
    go: () => s.busy && !!m.flower && !env.rain() && (!full() || r.float() < f32(.2)),
    start: () => { got = t = said = 0; s.busy = true; m.dry = 0; }, stop: () => { if (full()) { m.nectar = true; m.dry = 0; } s.busy = false; b.path = null; s.flowerWait = 200; },
    tick: () => {
      if (!m.flower) return; if (++t > 600) { dropFlower(b); s.busy = false; s.flowerWait = 200; return; }
      const c = [m.flower[0] + .5, m.flower[1] + f32(.6), m.flower[2] + .5]; if (dist(c) > 1) { at = c; fly(); return; }
      at ??= c; let move = true; if (dist(at) <= .1) { if (r.int(25) === 0) { at = [c[0] + f32(off()), c[1], 0]; at[2] = c[2] + f32(off()); b.path = null; } else move = false; b.lookAt(c[0], c[1], c[2]); }
      if (move) fly(); got++; if (r.float() < f32(.05) && got > said + 60) { said = got; env.sound(e, 'entity.bee.pollinate', 1, 1); }
    },
  });
}
/** BeeGoToHiveGoal */
function goHome(b: Brain, calmGoal: Calm) {
  const s = S(b), m = memOf(b.e); let t = 0, stuck = 0, last: Path | null = null;
  const there = (h: At) => within(b, h, 2) || !!b.path && b.path.ok && b.done() && b.path.target.every((v, i) => v === h[i]), ban = () => { if (m.hive) { s.shun.push(m.hive.join()); while (s.shun.length > 3) s.shun.shift(); } dropHive(b); };
  const can = () => !!m.hive && within(b, m.hive, 48) && homing(b) && !there(m.hive) && /^(beehive|bee_nest)$/.test(nm(b.env.get(m.hive[0], m.hive[1], m.hive[2])));
  calmGoal(5, MOVE, {
    can, go: can, start: () => { t = stuck = 0; }, stop: () => { t = stuck = 0; b.path = null; s.effort = 1; },
    tick: () => {
      const h = m.hive; if (!h) return; if (++t > 1200) return ban(); if (!b.done()) return;
      if (!within(b, h, 16)) { if (within(b, h, 48)) drift(b, h); else dropHive(b); return; }
      s.effort = 10; b.walkOn(b.create(h, within(b, h, 3) ? 1 : 2), 1); if (!b.path?.ok) return ban();
      if (last && same(b.path, last)) { if (++stuck > 60) { dropHive(b); stuck = 0; } } else last = b.path;
    },
  });
}
/** BeeGoToKnownFlowerGoal: полминуты без пыльцы — к знакомому цветку */
function goFlower(b: Brain, calmGoal: Calm) {
  const m = memOf(b.e), can = () => !!m.flower && m.dry > 600 && !within(b, m.flower, 2); let t = 0;
  calmGoal(6, MOVE, { can, go: can, start: () => { t = 0; }, stop: () => { t = 0; b.path = null; S(b).effort = 1; }, tick: () => { if (!m.flower) return; if (++t > 1200) dropFlower(b); else if (b.done()) { if (within(b, m.flower, 48)) drift(b, m.flower); else dropFlower(b); } } });
}
/** на стадию старше (BeeGrowCropGoal); нет — не растёт */
export function riper(s: string | null | undefined) {
  const n = nm(s ?? undefined), age = +(/[[,]age=(\d+)/.exec(s ?? '')?.[1] ?? -1), max = /^(wheat|carrots|potatoes|(melon|pumpkin)_stem)$/.test(n) ? 7 : /^(beetroots|sweet_berry_bush)$/.test(n) ? 3 : n === 'torchflower_crop' ? 2 : -1;
  if (/^cave_vines(_plant)?$/.test(n)) return /berries=false/.test(s!) ? s!.replace('berries=false', 'berries=true') : null;
  if (max < 0 || age < 0 || age >= max) return null; return n === 'torchflower_crop' && age === 1 ? 'minecraft:torchflower' : s!.replace(/age=\d+/, 'age=' + (age + 1));
}
function growCrops(b: Brain, calmGoal: Calm) {
  const { e, env, rnd: r } = b, m = memOf(e), can = () => m.crops < 10 && !(r.float() < f32(.3)) && !!m.nectar && !!hiveOf(b);
  calmGoal(7, 0, { can, go: can, tick: () => { if (r.int(15) !== 0) return; const [x, y, z] = b.cell(); for (let i = 1; i <= 2; i++) { const s = riper(env.get(x, y - i, z)); if (s) { env.tend(x, y - i, z, s); m.crops++; } } } });
}
function wander(b: Brain) {
  const { e, rnd: r } = b, m = memOf(e); // BeeWanderGoal: далеко от улья — в его сторону, иначе — куда смотрит
  b.goal(8, MOVE, { can: () => b.done() && r.int(10) === 0, go: () => !b.done(), start: () => {
    const h = hiveOf(b) && m.hive, a = f32(-e.head * D), c = mcos(f32(e.pitch * D)); let x = f32(msin(a) * c), z = f32(mcos(a) * c);
    if (h && !within(b, h, m.hive || m.flower ? 24 : 32)) { const v = [h[0] + .5 - e.x, h[1] + .5 - e.y, h[2] + .5 - e.z], l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); [x, z] = l < 1e-5 ? [0, 0] : [v[0] / l, v[2] / l]; }
    const to = hover(b, { x, z, h: 8, v: 7 }) ?? air(b, { x, z, h: 8, v: 4, up: -2 }); if (to) b.moveTo(to, 1);
  } });
}
/** BeeHurtByOtherGoal: обидчик — цель, и для всех пчёл рядом, если он виден */
function avenge(b: Brain) {
  const st: Memo = { un: 0, lim: 150, id: null }; let at = 0;
  b.hunt(1, {
    can: () => { const h = b.hurtBy; return !!h && h.at !== at && !!b.enemy(h.id); }, go: () => isAngry(b) && keep(b, st), stop: () => { b.foe = st.id = null; },
    start: () => { const h = b.hurtBy!, t = b.enemy(h.id); b.foe = st.id = h.id; at = h.at; st.un = 0; if (t && b.see(t)) b.env.alert(b.e, h.id, b.range); },
  });
}
/** doHurtTarget: яд — по сложности; жало одно */
function sting(b: Brain, t: Ent) {
  const o = t as Mob; if (t.kind === 'mob' && !/zombi|husk|drowned|skeleton|stray|bogged|parched|phantom|wither|spider/.test(o.type)) o.poison = Math.max(o.poison ?? 0, [0, 0, 200, 360][b.env.diff()]);
  memOf(b.e).stung = true; calm(b); b.env.sound(b.e, 'entity.bee.sting', 1, 1);
}
type Calm = (prio: number, flags: number, g: GoalDef) => void;

export const bee: Kind = {
  ...animal, w: .55, h: .5, eye: f32(.3), baby: [f32(f32(.55) * .5), .25, f32(f32(.3) * .5)], hp: 10, speed: WALK, trek: 48, hit: 2, bane: { id: 'poison', ticks: [0, 0, 200, 360] }, noFall: true, aloof: true, nudges: true, mute: true, nav: 'fly', vol: .4, buoy: .01, food: FLOWER, loot: [],
  malus: { ...animal.malus, [PT.WATER]: -1, [PT.WATER_BORDER]: 16, [PT.COCOA]: -1, [PT.FENCE]: -1 },
  goals: b => {
    const s = S(b), { e, env } = b, m = memOf(e), walker = b.walker.bind(b), follow = b.navigate.bind(b); let hiveAt = -1, flowerAt = -1;
    b.walker = () => { const w = walker(); return { ...w, range: Math.trunc(w.range * s.effort) }; }; b.navigate = () => { if (!s.busy) follow(); }; // setMaxVisitedNodesMultiplier; опыляет — путь ждёт
    const c: Calm = (prio, flags, g) => b.goal(prio, flags, { ...g, can: () => g.can() && !isAngry(b), go: () => g.go() && !isAngry(b) }); // BaseBeeGoal
    melee(b, 0, { always: true, speed: f32(1.4), holds: () => isAngry(b) && !m.stung, lunge: (t, wait) => { if (wait > 0 || !b.near(t) || !b.see(t)) return wait; b.swings++; if (env.strike(e, t)) sting(b, t); return 20; } });
    c(1, 0, { can: () => { const h = m.hive; if (!h || !homing(b) || !((h[0] + .5 - e.x) ** 2 + (h[1] + .5 - e.y) ** 2 + (h[2] + .5 - e.z) ** 2 < 4)) return false; const q = hiveOf(b); if (q && !q.full) return true; if (q) m.hive = undefined; return false; }, go: () => false, start: () => { hiveOf(b)?.enter(e); } }); // BeeEnterHiveGoal
    breed(b, 2); tempt(b, 3, 1.25);
    c(3, 0, { can: () => env.time() > hiveAt + s.hiveEvery, go: () => false, start: () => { if (m.hive && !hiveOf(b)) dropHive(b); hiveAt = env.time(); } });
    c(3, 0, { can: () => env.time() > flowerAt + s.flowerEvery, go: () => false, start: () => { if (m.flower && !attracts(env.get(m.flower[0], m.flower[1], m.flower[2]))) dropFlower(b); flowerAt = env.time(); } });
    pollinate(b, c); followParent(b, 5, 1.25);
    c(5, 0, { can: () => s.hiveWait === 0 && !m.hive && homing(b), go: () => false, start: () => { // BeeLocateHiveGoal
      s.hiveWait = 200; const l = env.places.near(b.cell(), 20, t => t === 'hive').map(p => p.at).filter(p => env.hive(p[0], p[1], p[2])?.full === false); if (!l.length) return; let to = l.find(p => !s.shun.includes(p.join())); if (!to) { s.shun.length = 0; to = l[0]; } m.hive = [...to]; } });
    goHome(b, c); goFlower(b, c); growCrops(b, c); wander(b); float(b, 9);
    avenge(b); player(b, 2, () => !isAngry(b) || !!m.stung, () => atPlayer(b), 30, () => isAngry(b) && !m.stung && !!b.enemy());
  },
  lands: (b, x, y, z) => y - 1 < b.env.minY || !!b.env.get(x, y - 1, z), value: (b, x, y, z) => b.env.get(x, y, z) ? 0 : 10,
  steer: b => glide(b, 20, WALK, FLY), heads: b => isAngry(b) ? 'still' : S(b).busy ? 'keep' : undefined,
  begin: (w, _e, b) => { const s = S(b); s.w = w; if (s.flowerWait < 0) { s.flowerWait = span(b, 20, 60); s.hiveEvery = span(b, 20, 40); s.flowerEvery = span(b, 20, 40); } },
  think: b => { // customServerAiStep: тонет через секунду в воде; ужалила — недолго проживёт
    const s = S(b), { e } = b, m = memOf(e); s.wet = e.water > 0 ? s.wet + 1 : 0; if (s.wet > 20) s.w!.hurt(e, 1, { fall: true });
    if (m.stung) { s.since++; if (s.since % 5 === 0 && b.rnd.int(Math.max(1, Math.min(1200, 1200 - s.since))) === 0) s.w!.hurt(e, e.hp, { fall: true }); } if (!m.nectar) m.dry++; updateAnger(b, false);
  },
  live: (_w, e, b) => {
    const s = S(b), m = memOf(e), t = b.enemy(); if (m.out > 0) m.out--; if (s.hiveWait > 0) s.hiveWait--; if (s.flowerWait > 0) s.flowerWait--; s.rolls = isAngry(b) && !m.stung && !!t && b.far(t) < 4;
    if (e.tickCount % 20 === 0 && !hiveOf(b)) m.hive = undefined; if (e.hp <= 0 || !b.env.diff()) return;
    const a = box(e).map((v, i) => v + (i < 3 ? 1e-5 : -1e-5)); for (let x = Math.floor(a[0]); x <= Math.floor(a[3]); x++) for (let y = Math.floor(a[1]); y <= Math.floor(a[4]); y++) for (let z = Math.floor(a[2]); z <= Math.floor(a[5]); z++) { const n = nm(b.env.get(x, y, z)); // EyeblossomBlock, WitherRoseBlock.entityInside
      if (n === 'open_eyeblossom' && !(e.poison! > 0)) e.poison = 25; else if (n === 'wither_rose') e.wither = Math.max(e.wither ?? 0, 40); }
  },
  tick: (_w, e, b) => { const m = memOf(e), r = b.rnd; if (m.nectar && m.crops < 10 && r.float() < f32(.05)) for (let i = 0; i < r.int(2) + 1; i++); }, // капли пыльцы рисует клиент, случайное тратит ядро
  tread: () => { }, hurt: (_e, _by, b, harm) => { S(b).busy = false; return harm(); }, child: () => ({}),
  use: (w, e, item) => { if (item !== 'wither_rose' && item !== 'open_eyeblossom') return undefined; if (item === 'wither_rose') e.wither = Math.max(e.wither ?? 0, 40); else e.poison = Math.max(e.poison ?? 0, 25); w.changed.add(e); return 'fed'; }, // getBeeInteractionEffect
  coat: (e, b) => (memOf(e).nectar ? 'nectar' : '') + ':' + (b && isAngry(b) ? 'angry' : ''), act: (e, b) => (S(b).rolls ? 64 : 0) | (memOf(e).stung ? 128 : 0),
};

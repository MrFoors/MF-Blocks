// Хоглин и зоглин (Hoglin, HoglinAi, Zoglin, HoglinBase): ум с памятью; удар подбрасывает. Хоглин боится искажённых грибов, порталов и якоря, от стаи пиглинов отступает;
// вне Незера через 15 секунд становится зоглином, а тот нападает на всех, кроме своих и криперов.
// ponytail: Незера как отдельного мира нет — Незером считается его биом под ногами
import { GameRandom } from '../../random.ts';
import { f32, nm, type Ent } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { animal, drop as loot, monster, type Kind, type Mob } from '../mob.ts';
import type { Brain } from '../ai/brain.ts';
import { Mind, gate, mindOf, nothing, type Plan, type Sensor } from '../ai/mind.ts';
import { adult, idleSensor, living, prey } from '../ai/sensor.ts';
import { between, court, followAdult, glance } from '../ai/behavior/animal.ts';
import { attack, chase, drop, giveUp, soothe, strike } from '../ai/behavior/fight.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { shun, stroll, walkOut } from '../ai/behavior/walk.ts';

const NETHER = /^(nether_wastes|crimson_forest|warped_forest|soul_sand_valley|basalt_deltas)$/, REPEL = /^(warped_fungus|potted_warped_fungus|nether_portal|respawn_anchor)$/;
const is = (type: string) => (o: Ent) => (o as Mob).type === type, any = () => true, grown = (b: Brain) => b.e.age >= 0;
const roam = (b: Brain) => gate(b, [], [[stroll(b, .4), 2], [follow(b, .4, 3), 2], [nothing(b, 30, 60), 1]]);
const hits = (b: Brain, hit: (o: Ent) => void) => [[10, strike(b, 40, () => grown(b), hit)], [10, strike(b, 15, () => !grown(b), hit)]] as Plan['acts'][number][1];
/** HoglinBase.hurtAndThrowTarget: взрослый бьёт на 3–8 */
const power = (e: Mob, b: Brain) => e.age < 0 ? .5 : 3 + mindOf(b).lvl.int(6);
/** HoglinBase.throwTarget: подбрасывает почти от себя. Угол в игре задан в градусах, а берётся как радианы — летит куда попало */
function toss(e: Mob, t: Ent, b: Brain, heavy = 0) {
  const p = 1 - heavy, r = mindOf(b).lvl; if (e.age < 0 || !(p > 0)) return; let x = t.x - e.x, z = t.z - e.z; const a = f32(r.int(21) - 10), k = p * f32(f32(r.float() * .5) + f32(.2)), l = Math.sqrt(x * x + z * z); x = l < 1e-5 ? 0 : x / l * k; z = l < 1e-5 ? 0 : z / l * k;
  const c = mcos(a), s = msin(a); return [x * c + z * s, p * r.float() * .5, z * c - x * s];
}
/** isOtherTargetMuchFurtherAwayThanCurrentAttackTarget */
const farther = (b: Brain, o: Ent) => { const t = mindOf(b).get('target'); return !!t && b.far(o) > b.far(t) + 16; };
const sees = (b: Brain, o: Ent) => b.far(o) <= b.range ** 2 && b.see(o);
/** Mind — с первого тика; случайное мира в записи — от зерна */
const born = (plan: (b: Brain) => Plan): Kind['begin'] => (_w, _e, b) => { if (!mindOf(b)) new Mind(b, () => plan(b), new GameRandom(BigInt(Math.floor(b.env.random() * 2 ** 48))), b.env.time() - 1); };
const think = (b: Brain) => { const m = mindOf(b); if (b.env.taped()) m.lvl.seed(BigInt(b.e.tickCount * 31 + b.e.id)); m.tick(); return m; };

// ─── хоглин ───
const angry = (b: Brain, o: Ent) => { const m = mindOf(b); m.forget('lost', 'breed'); m.setFor('target', o, 200); };
const nearer = (b: Brain, a: Ent | undefined, o: Ent) => a && b.far(a) < b.far(o) ? a : o;
const rally = (b: Brain, o: Ent) => { for (const h of mindOf(b).get('hoglins') ?? []) { const q = b.env.mind(h), m = mindOf(q); if (m && !m.has('calm')) angry(q, nearer(q, m.get('target'), o)); } };
/** своих (вместе с собой) меньше, чем пиглинов */
const outnumbered = (b: Brain) => grown(b) && (mindOf(b).get('piglins')?.length ?? 0) > (mindOf(b).get('hoglins')?.length ?? 0) + 1;
const retreat = (b: Brain, o: Ent) => { const m = mindOf(b); o = nearer(b, m.get('target'), nearer(b, m.get('avoid'), o)); escape(b, o); };
const escape = (b: Brain, o: Ent) => { const m = mindOf(b); m.forget('target', 'walk'); m.setFor('avoid', o, between(b, [100, 400])); };
function bash(b: Brain, o: Ent) { // Hoglin.doHurtTarget
  b.env.say(b.e, 'entity.hoglin.attack'); if (grown(b)) { if (is('piglin')(o) && outnumbered(b)) { escape(b, o); for (const h of mindOf(b).get('hoglins') ?? []) if (mindOf(b.env.mind(h))) retreat(b.env.mind(h), o); } else rally(b, o); } b.env.strike(b.e, o);
}
/** HoglinSpecificSensor */
const herd = (b: Brain): Sensor => ({ rate: 20, run: () => {
  const m = mindOf(b), l = (m.get('seen')?.all(o => (o as Mob).age >= 0 && /^(hoglin|piglin)$/.test((o as Mob).type)) ?? []) as Mob[], [X, Y, Z] = b.cell(); let spot: number[] | null = null;
  seek: for (let d = 0; d <= 20; d++) for (let x = -Math.min(8, d); x <= Math.min(8, d); x++) { const h = Math.min(4, d - Math.abs(x)); for (let y = -h; y <= h; y++) { const z = d - Math.abs(x) - Math.abs(y); if (z > 8) continue; for (const q of z ? [z, -z] : [0]) if (REPEL.test(nm(b.env.get(X + x, Y + y, Z + q)))) { spot = [X + x, Y + y, Z + q]; break seek; } } }
  m.set('repel', spot); m.set('hoglins', l.filter(is('hoglin'))); m.set('piglins', l.filter(is('piglin')));
} });
const outside = (b: Brain) => !NETHER.test(b.env.biome(...b.cell() as [number, number, number]));
const mood = (b: Brain) => { const m = mindOf(b), a = m?.doing; return a === 'avoid' || outside(b) ? 'retreat' : a === 'fight' ? 'angry' : m?.has('repel') ? 'retreat' : 'ambient'; };
const hoglinPlan = (b: Brain): Plan => ({
  sensors: [living(b), prey(b), adult(b), herd(b)], needs: { fight: 'target', avoid: 'avoid' }, day: [[0, 'idle']], first: [['fight', ['target']], ['avoid', ['avoid']], ['idle', []]],
  acts: [
    ['core', [[0, lookOut(b)], [1, walkOut(b)]]],
    ['idle', [[10, soothe(b, 'repel', 200)], [11, court(b, .6)], [12, shun(b, 'repel', 1, 8, true)], [13, attack(b, () => { const m = mindOf(b); return m.has('calm') || m.has('breed') ? null : m.get('prey'); })], [14, whenGrown(b, shun(b, 'piglins', .4, 8))], [15, glance(b, 8, [30, 60], any)], [16, followAdult(b, [5, 16], .6)], [17, roam(b)]]],
    ['fight', [[10, soothe(b, 'repel', 200)], [11, court(b, .6)], [12, chase(b, 1)], ...hits(b, o => bash(b, o)).map(([, a], i) => [13 + i, a] as [number, typeof a]), [15, giveUp(b)], [16, drop(b, 'target', () => mindOf(b).has('breed'))]]],
    ['avoid', [[10, shun(b, 'avoid', f32(1.3), 15)], [11, roam(b)], [12, glance(b, 8, [30, 60], any)], [13, drop(b, 'avoid', () => grown(b) && !outnumbered(b))]]],
  ],
});
const whenGrown = <A extends { go: (t: number) => boolean }>(b: Brain, a: A): A => { const go = a.go; a.go = t => grown(b) && go(t); return a; };

const hog = { w: f32(1.3964844), h: 1.4, eye: f32(f32(1.4) * f32(.85)), baby: [.75, .85, .625], hp: 40, speed: f32(.3), heavy: f32(.6), goals: () => {}, power, toss, parried: (_w: unknown, e: Mob, t: Ent, b: Brain) => toss(e, t, b) } satisfies Partial<Kind>;
export const hoglin: Kind = {
  ...animal, ...hog, child: () => ({}), xp: e => e.age < 0 ? 3 : 5, pupXp: true, food: /^crimson_fungus$/, loot: [loot('porkchop', 2, 4), loot('leather', 0, 1)], begin: born(hoglinPlan),
  value: (b, x, y, z) => { const r = mindOf(b)?.get('repel'); return r && (r[0] - x) ** 2 + (r[1] - y) ** 2 + (r[2] - z) ** 2 < 64 ? -1 : nm(b.env.get(x, y - 1, z)) === 'crimson_nylium' ? 10 : 0; },
  think: b => {
    const m = think(b), was = m.doing, { e, env } = b; m.choose(); if (m.doing !== was) env.say(e, 'entity.hoglin.' + mood(b)); b.angry = m.has('target');
    if (!outside(b)) e.life = 0; else if ((e.life = (e.life ?? 0) + 1) > 300) { env.say(e, 'entity.hoglin.converted_to_zombified'); env.convert(e, 'zoglin'); }
  },
  hurt: (_e, by, b, harm) => {
    const ok = harm(), m = mindOf(b); if (!ok || !m || by.by === undefined && !by.player) return ok; const o = by.player || by.by! < 0 ? b.env.player() : b.env.find(by.by!); if (!o) return ok; m.forget('calm', 'breed');
    if (!grown(b)) retreat(b, o); else if (!(m.busy('avoid') && is('piglin')(o)) && !is('hoglin')(o) && !farther(b, o) && b.enemy(o.id) && sees(b, o)) { angry(b, o); rally(b, o); } return ok;
  },
  use: (_w, e, item, b) => item === 'crimson_fungus' && e.age === 0 && mindOf(b)?.has('calm') ? null : undefined, sound: (_e, b, what) => 'hoglin.' + (what === 'ambient' ? mood(b) : what), act: (_e, b) => mindOf(b) && outside(b) ? 64 : 0,
  hatch: (w, e) => { if (w.env.random() < .2) w.setAge(e, -24000); },
};
// ─── зоглин ───
const zoglinPlan = (b: Brain): Plan => ({
  sensors: [living(b), idleSensor()], needs: { fight: 'target' }, day: [[0, 'idle']], first: [['fight', ['target']], ['idle', []]],
  acts: [
    ['core', [[0, lookOut(b)], [1, walkOut(b)]]],
    ['idle', [[10, attack(b, () => mindOf(b).get('seen')?.first(o => !/^(zoglin|creeper)$/.test((o as Mob).type ?? '') && !!b.enemy(o.id) && sees(b, o)))], [11, glance(b, 8, [30, 60], any)], [12, roam(b)]]],
    ['fight', [[10, chase(b, 1)], ...hits(b, o => { b.env.say(b.e, 'entity.zoglin.attack'); b.env.strike(b.e, o); }).map(([, a], i) => [11 + i, a] as [number, typeof a]), [13, giveUp(b)]]],
  ],
});
export const zoglin: Kind = {
  ...monster, ...hog, ageless: 'slow', fireproof: true, swims: false, loot: [loot('rotten_flesh', 1, 3)], begin: born(zoglinPlan),
  think: b => { const m = think(b), was = m.doing; m.choose(); if (m.doing === 'fight' && was !== 'fight') b.env.say(b.e, 'entity.zoglin.angry'); b.angry = m.has('target'); },
  hurt: (_e, by, b, harm) => {
    const ok = harm(), m = mindOf(b); if (!ok || !m || by.by === undefined && !by.player) return ok; const o = by.player || by.by! < 0 ? b.env.player() : b.env.find(by.by!);
    if (o && b.enemy(o.id) && !farther(b, o)) { m.forget('lost'); m.setFor('target', o, 200); } return ok;
  },
  sound: (_e, b, what) => 'zoglin.' + (what === 'ambient' && mindOf(b)?.has('target') ? 'angry' : what), hatch: (w, e) => { if (w.env.random() < .2) w.setAge(e, -1); },
};

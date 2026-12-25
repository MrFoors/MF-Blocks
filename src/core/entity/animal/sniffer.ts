// Нюхач (Sniffer, SnifferAi): ум с памятью – принюхивается, выбирает место, идёт к нему носом в землю и выкапывает семя факелоцвета или кувшинницы; там, где копал, больше не роет, отдых – 8 минут.
// От пары – яйцо (world/block/snifferEgg.ts), из него – детёныш; растёт вдвое дольше обычного
// ponytail: отдых после раскопок после загрузки мира забывается (где копал – помнит)
import { f32, moveRelative, nm, onPos, stretch } from '../base.ts';
import { mcos, msin } from '../../mth.ts';
import { animal, type Kind, type Mob } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { PT } from '../ai/path.ts';
import { gate, lasting, mindOf, nothing, onCell, type Act, type Plan } from '../ai/mind.ts';
import { hurt, idleSensor, living, tempting } from '../ai/sensor.ts';
import { born, think } from '../monster/hoglin.ts';
import { countdown, court, panic, tempted } from '../ai/behavior/animal.ts';
import { follow, kind, lookAt, lookOut } from '../ai/behavior/look.ts';
import { stroll, swim, walkOut } from '../ai/behavior/walk.ts';

/** Sniffer.State — номера как в игре */
export const DOES = { idle: 0, happy: 1, scent: 2, sniff: 3, search: 4, dig: 5, rise: 6 } as const;
type Does = keyof typeof DOES;
const S = state(() => ({ does: 'idle' as Does, /** на каком своём тике начал копать */ dug: 0, /** последняя рана: тик мира, испугала ли */ blow: null as { at: number, scary: boolean } | null }));
const W = f32(1.9), H = f32(1.75), LOW = f32(H - f32(.4)), YOUTH = -48000;
/** SNIFFER_DIGGABLE_BLOCK */
const EARTH = /^(dirt|coarse_dirt|rooted_dirt|grass_block|podzol|mud|muddy_mangrove_roots|moss_block|pale_moss_block)$/;
/** transitionTo: копает — пригнулся */
function to(b: Brain, does: Does) {
  const { e, env } = b, s = S(b), kid = e.age < 0, say = (ev: string, pitch = 1) => env.sound(e, 'entity.sniffer.' + ev, 1, pitch);
  if (does === 'happy') say('happy'); else if (does === 'scent') say('scenting', kid ? f32(1.3) : 1); else if (does === 'sniff') say('sniffing'); else if (does === 'rise') say('digging_stop'); else if (does === 'dig') { s.dug = e.tickCount; say('digging'); }
  const was = s.does === 'dig'; s.does = does; e.low = does === 'dig' || undefined; if (was !== (does === 'dig')) stretch(env, e, does === 'dig' ? LOW : kid ? f32(H * f32(.5)) : H);
}
const reset = (b: Brain) => { mindOf(b).forget('digs', 'sniffAt'); to(b, 'idle'); };
/** getHeadBlock: клетка под носом */
function nose(e: Mob) {
  const D = f32(Math.PI / 180), P = f32(Math.PI), a = f32(f32(-e.rot * D) - P), c = f32(-mcos(f32(-e.pitch * D)));
  return [Math.floor(e.x + f32(msin(a) * c) * 2.25), Math.floor(e.y + f32(.2)), Math.floor(e.z + f32(mcos(a) * c) * 2.25)];
}
/** canSniff */
const free = (b: Brain) => { const { e } = b; return !mindOf(b).has('tempt') && !mindOf(b).has('panic') && !(e.water > 0) && !(e.love > 0) && e.onGround && !e.leash; };
/** canDig: годится ли блок — рыхлый, ещё не копаный, и до него можно дойти */
const soft = (b: Brain, p: number[]) => EARTH.test(nm(b.env.get(p[0], p[1], p[2]) ?? undefined)) && !mindOf(b).get('dug')?.some(q => q[0] === p[0] && q[1] === p[1] && q[2] === p[2]) && !!b.create(p, 1)?.ok;
const digs = (b: Brain) => { const { e } = b, m = mindOf(b); if (m.has('panic') || m.has('tempt') || e.age < 0 || e.water > 0 || !e.onGround) return false; const [x, y, z] = nose(e); return soft(b, [x, y - 1, z]); };
/** начал — сделать ещё и это (start у анонимных классов SnifferAi) */
const then = (a: Act, run: () => void): Act => { const go = a.go; a.go = t => { const ok = go(t); if (ok) run(); return ok; }; return a; };
const calm = (o: Mob, b: Brain) => /^(idle|scent|happy)$/.test(S(b.env.mind(o)).does);

function plan(b: Brain): Plan {
  const { e } = b, stop = () => reset(b);
  const sniff = lasting(b, ['!walk', '!sniffAt', '!sniffCd'], { min: 40, max: 80, can: () => !(e.age < 0) && free(b), keep: () => free(b), start: () => to(b, 'sniff'), stop: (_t, late) => { // calculateDigPosition: пять попыток, всё дальше
    to(b, 'idle'); if (late) for (let i = 0; i < 5; i++) { const p = b.land(10 + 2 * i, 3); if (!p) continue; const c = [p[0], p[1] - 1, p[2]]; if (soft(b, c)) { const m = mindOf(b); m.set('sniffAt', c); m.set('walk', { to: onCell(c), speed: 1.25, near: 0 }); break; } }
  } });
  const scent = lasting(b, ['!panic', '!digs', '!sniffAt', '!happy', '!breed'], { min: 40, max: 80, can: () => !mindOf(b).has('tempt'), keep: () => true, start: () => to(b, 'scent'), stop: () => to(b, 'idle') });
  const search = lasting(b, ['walk', '!panic', 'sniffAt'], {
    min: 600, can: () => free(b), start: () => to(b, 'search'),
    keep: () => { if (!free(b)) { to(b, 'idle'); return false; } const m = mindOf(b), w = m.get('walk')?.to.cell(), c = m.get('sniffAt'); return !!w && !!c && w[0] === c[0] && w[1] === c[1] && w[2] === c[2]; },
    stop: () => { const m = mindOf(b); if (digs(b) && free(b)) m.set('digs', true); m.forget('walk', 'sniffAt'); },
  });
  const dig = lasting(b, ['!panic', '!walk', 'digs', '!sniffCd'], { min: 160, max: 180, can: () => free(b), keep: () => mindOf(b).has('digs') && digs(b) && !(e.love > 0), start: () => to(b, 'dig'), stop: (_t, late) => { if (late) mindOf(b).setFor('sniffCd', true, 9600); else reset(b); } });
  const rise = lasting(b, ['!panic', '!walk', 'digs', 'sniffCd'], { min: 40, keep: () => mindOf(b).has('digs'), start: () => to(b, 'rise'), stop: (_t, late) => { // onDiggingComplete: запомнил, где копал (20 последних)
    const m = mindOf(b); to(b, 'idle'); if (late) m.set('dug', [onPos(e, f32(1e-5), b.env.get), ...(m.get('dug') ?? []).slice(0, 20)]); m.forget('digs'); m.set('happy', true);
  } });
  const happy = lasting(b, ['happy'], { min: 40, max: 100, keep: () => true, start: () => to(b, 'happy'), stop: () => { to(b, 'idle'); mindOf(b).forget('happy'); } });
  return {
    sensors: [living(b), hurt(b, () => { const w = S(b).blow; return w?.scary ? { at: w.at, who: null } : null; }), idleSensor(), tempting(b)], needs: {}, day: [[0, 'idle']], // 3-й — игроки: нюхачу не нужны
    first: [['dig', ['!panic', '!walk', 'digs']], ['sniff', ['!panic', 'sniffAt', 'walk']], ['idle', ['!digs']]],
    acts: [
      ['core', [[0, swim(b)], [1, then(panic(b, 2), stop)], [2, walkOut(b, 500, 700)], [3, countdown(b, 'temptCd')]]],
      ['idle', [[0, then(court(b, 1, 2, o => calm(e, b) && calm(o, b)), stop)], [1, then(tempted(b, 1.25, () => e.age < 0 ? 2.5 : 3.5), stop)], [2, lookOut(b)], [3, happy],
        [4, gate(b, [], [[follow(b, 1, 3), 2], [scent, 1], [sniff, 1], [lookAt(b, kind('player'), 6), 1], [stroll(b, 1), 1], [nothing(b, 5, 20), 2]])]]],
      ['sniff', [[0, search]]],
      ['dig', [[0, dig], [0, rise]]],
    ],
  };
}
const start = born(plan)!;
export const sniffer: Kind = {
  ...animal, w: 1.9, h: 1.75, eye: 1.05, baby: [f32(W * f32(.5)), f32(H * f32(.5)), f32(f32(1.05) * f32(.5))], posed: e => e.low ? [W, LOW, f32(.81)] : undefined, youth: YOUTH, hp: 14, speed: f32(.1), neck: 50, food: /^torchflower_seeds$/, loot: [],
  malus: { ...animal.malus, [PT.WATER]: -1, [PT.ON_SNOW]: -1, [PT.CAUTIOUS]: -1 },
  goals: b => { // onPathfindingStart: в воде или горит — путь и через воду
    const wade = <T>(f: () => T) => { if (!(b.e.water > 0) && !(b.e.fire! > 0)) return f(); const was = b.malus; b.malus = { ...was, [PT.WATER]: 0 }; try { return f(); } finally { b.malus = was; } };
    const one = b.create.bind(b), any = b.createTo.bind(b); b.create = (p, r) => wade(() => one(p, r)); b.createTo = (l, r, len) => wade(() => any(l, r, len));
  },
  begin: (w, e, b) => { // начало тика: крошки, стук и семя
    const s = S(b), t = e.tickCount - s.dug;
    if (s.does === 'search' && e.tickCount % 20 === 0) w.env.sound(e, 'entity.sniffer.searching', 1, 1);
    if (s.does === 'dig') { const [x, y, z] = nose(e), under = w.env.get(x, y - 1, z); if (t > 34 && t < 120 && t % 5 === 0 && under) w.env.dig(x, y, z, under); if (t === 120) { w.env.toss(w.env.random() < .5 ? 'torchflower_seeds' : 'pitcher_pod', [x, y, z], 10); w.env.sound(e, 'entity.sniffer.drop_seed', 1, 1); } }
    return start(w, e, b);
  },
  think: b => { think(b).choose(); },
  sprung: (e, b) => { if (b.wantSpeed > 0 && e.vx * e.vx + e.vz * e.vz < .01) moveRelative(e, 0, 0, 1, f32(.1)); }, // jumpFromGround: с места — толчок вперёд
  hurt: (_e, by, b, harm) => { const ok = harm(); if (ok) S(b).blow = { at: b.env.time(), scary: !by.fall && !by.mild }; if (_e.hp <= 0) to(b, 'idle'); return ok; },
  bears: (w, e, b) => { w.env.toss('sniffer_egg', [e.x, e.y, e.z], 10); w.env.sound(e, 'block.sniffer_egg.plop', 1, f32(f32(f32(b.rnd.float() - b.rnd.float()) * f32(.2)) + .5)); },
  ate: (w, e) => w.env.sound(e, 'entity.sniffer.eat', 1, .8 + w.env.random() * .4), tread: (w, e) => w.env.sound(e, 'entity.sniffer.step', .15, 1), child: () => ({}),
  sound: (_e, b, what) => what === 'ambient' ? /^(dig|search)$/.test(S(b).does) ? '' : 'sniffer.idle' : 'sniffer.' + what,
  act: (_e, b) => DOES[S(b).does] * 64,
};

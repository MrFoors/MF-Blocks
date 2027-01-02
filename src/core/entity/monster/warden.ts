// Хранитель (Warden, WardenAi): слепой — слышит вибрации (world/vibrations.ts), чует, злится на каждого отдельно (ai/suspects.ts). Разозлился — ревёт и нападает: бьёт, издали — звуком.
// Минуту тихо — уходит в землю. Игроков рядом накрывает тьмой. ponytail: вибрация, что летит в момент сохранения, забывается
import { f32, freePosition, secTouch, type Ent } from '../base.ts';
import { drop, monster, tone, type Kind } from '../mob.ts';
import { foot, state, type Brain } from '../ai/brain.ts';
import { ANGRY, Suspects, TENSE } from '../ai/suspects.ts';
import { gate, mindOf, never, nothing, now, onCell, once, type Plan, type Sensor } from '../ai/mind.ts';
import { idleSensor, living } from '../ai/sensor.ts';
import { PT } from '../ai/path.ts';
import { chase, strike } from '../ai/behavior/fight.ts';
import { lookAt, lookOut } from '../ai/behavior/look.ts';
import { stroll, swim, walkOut } from '../ai/behavior/walk.ts';
import { boom, dig, emerge, heed, provoke, roar, scent, sniff, track } from '../ai/behavior/warden.ts';
import type { Ear } from '../../world/vibrations.ts';
import { born, think } from './hoglin.ts';

export const EMERGES = 512, DIGS = 1024, ROARS = 2048, SNIFFS = 4096;
const W = .9, H = f32(2.9), EYE = f32(H * f32(.85)), LOW = f32(.85) / EYE, REST = 1200;
export const S = state(() => ({ /** поза: 0 — стоит */ pose: 0, foes: null as Suspects | null, ear: null as Ear | null, /** сколько раз услышал и выстрелил звуком; злость, которую видно (раз в секунду) */ clicks: 0, booms: 0, shown: 0 }));

/** звук своим голосом (getVoicePitch), если высота не дана */
export const say = (b: Brain, ev: string, vol: number, pitch = tone(b.e, b.rnd)) => b.env.sound(b.e, 'entity.warden.' + ev, vol, pitch);
export const canTarget = (b: Brain, o: Ent) => (o.kind === 'mob' || o.kind === 'player') && !!b.enemy(o.id);
const level = (b: Brain) => S(b).foes?.now(mindOf(b)?.get('target')?.id) ?? 0;
/** getEntityAngryAt */
export const angryAt = (b: Brain): Ent | null => { const id = level(b) >= ANGRY ? S(b).foes!.first() : null; return id === null ? null : b.enemy(id); };
const wait = (b: Brain) => { const m = mindOf(b); if (m.has('digCd')) m.setFor('digCd', true, REST); };
/** поза; в земле он по пояс: ниже ростом, его не толкают и не ранят. Встал — растёт из середины (fudgePositionAfterSizeChange) */
export function pose(b: Brain, p: number) {
  const { e, env } = b, h0 = e.tall!, low = p === EMERGES || p === DIGS, h = low ? 1 : H; S(b).pose = p; e.sunk = low || undefined; if (h === h0) return; e.tall = h;
  if (h > h0) { const q = freePosition(env.get, env.minY, [e.x, e.y + h0 / 2, e.z], [1e-6, f32(h - h0) + 1e-6], [e.wide! * 2, h]); if (q) { e.x = q[0]; e.y = q[1] - h / 2; e.z = q[2]; secTouch(e); } }
}
/** increaseAngerAt: разозлился на игрока, пока дрался не с игроком, — бросает того */
export function anger(b: Brain, o: Ent, more = 35, aloud = true) {
  if (!canTarget(b, o)) return; wait(b); const m = mindOf(b), other = m.get('target')?.kind !== 'player', n = S(b).foes!.add(o, more);
  if (o.kind === 'player' && other && n >= ANGRY) m.forget('target'); if (aloud && S(b).pose !== ROARS) say(b, level(b) >= TENSE ? 'listening_angry' : 'listening', 10);
}
/** setDisturbanceLocation */
export function disturb(b: Brain, c: number[]) {
  const m = mindOf(b); if (angryAt(b) || m.has('target')) return; wait(b); m.setFor('sniffCd', true, 100); m.setFor('look', onCell(c), 100); m.setFor('trail', c, 100); m.forget('walk');
}
/** setAttackTarget */
export function charge(b: Brain, o: Ent) { const m = mindOf(b); m.forget('roar'); m.set('target', o); m.forget('lost'); m.setFor('boomCd', true, 200); }

/** Warden.VibrationUser */
const ear = (b: Brain): Ear => {
  const { e } = b;
  return {
    at: () => [e.x, e.y + EYE, e.z], range: 16, gone: () => e.removed, hears: ev => ev !== 'flap', wary: () => b.env.feat?.('avoid_vibration', {}), flies: (from, ticks) => b.env.ripple(from, e, ticks),
    can: (_ev, _c, who) => e.hp > 0 && !e.sunk && !mindOf(b)?.has('hushed') && !(who && (who.kind === 'mob' || who.kind === 'player') && !canTarget(b, who)),
    got: ({ who, owner }, cell) => {
      if (e.hp <= 0) return; const m = mindOf(b); m.setFor('hushed', true, 40); S(b).clicks++; say(b, 'tendril_clicks', 5); let c = cell;
      if (owner) { const o = now(b, owner) ?? owner; if (b.far(o) < 900) { if (m.has('shotAt')) { if (canTarget(b, o)) c = foot(o); anger(b, o); } else anger(b, o, 10); } m.setFor('shotAt', true, 100); } else if (who) anger(b, who);
      if (level(b) >= ANGRY) return; const top = S(b).foes!.first(); if (owner || top === null || top === who?.id) disturb(b, c);
    },
  };
};
/** WardenEntitySensor: ближний, кого можно тронуть, — игрок, а нет — любой */
const closest = (b: Brain): Sensor => { const all = living(b); return { rate: 20, run: () => { all.run(); const m = mindOf(b), l = (m.get('living') ?? []).filter(o => canTarget(b, o)); m.set('close', l.find(o => o.kind === 'player') ?? l[0]); } }; };
function hit(b: Brain, o: Ent) { say(b, 'attack_impact', 10); mindOf(b).setFor('boomCd', true, 40); b.env.strike(b.e, o); }
const plan = (b: Brain): Plan => ({
  sensors: [idleSensor(), closest(b)], needs: { emerge: 'emerging', roar: 'roar', fight: 'target', investigate: 'trail', sniff: 'sniffing' }, day: [[0, 'idle']],
  first: [['emerge', ['emerging']], ['dig', ['!roar', '!digCd']], ['roar', ['roar']], ['fight', ['target']], ['investigate', ['trail']], ['sniff', ['sniffing']], ['idle', []]],
  acts: [
    ['core', [[0, swim(b)], [1, heed(b)], [2, lookOut(b)], [3, walkOut(b)]]],
    ['emerge', [[5, emerge(b)]]],
    ['dig', [[0, never()], [1, dig(b)]]], // 0 — слезть (ForceUnmount): он ни на ком не ездит
    ['idle', [[10, provoke(b)], [11, scent(b)], [12, gate(b, ['!sniffing'], [[stroll(b, .5), 2], [nothing(b, 30, 60), 1]])]]],
    ['investigate', [[5, provoke(b)], [6, track(b, 2, .7)]]],
    ['sniff', [[5, provoke(b)], [6, sniff(b)]]],
    ['roar', [[10, roar(b)]]],
    ['fight', [[10, once(b, [], () => { wait(b); return true; })],
      [11, once(b, ['target'], (_t, m) => { const o = m.get('target')!, ok = canTarget(b, o); if (ok && level(b) >= ANGRY) return true; if (!ok) S(b).foes!.forget(o.id); wait(b); m.forget('target'); return true; })], // StopAttackingIfTargetInvalid
      [12, lookAt(b, o => mindOf(b).get('target')?.id === o.id, 24)], [13, chase(b, f32(1.2))], [14, boom(b)], [15, strike(b, 18, () => true, o => hit(b, o))]]],
  ],
});

export const warden: Kind = {
  ...monster, w: W, h: H, eye: EYE, hp: 500, vol: 4, speed: f32(.3), range: 24, heavy: 1, hit: 30, shove: 1.5, fireproof: true, swims: true, flat: true, stride: f32(.55), loot: [drop('sculk_catalyst', 1, 1)],
  malus: { [PT.NO_RAIL]: 0, [PT.DAMAGE]: 8, [PT.SNOW]: 8, [PT.LAVA]: 8, [PT.FIRE]: 0, [PT.NEAR_FIRE]: 0 }, spares: (_e, _id, o) => o?.type === 'warden', value: () => 0, scale: e => e.sunk ? LOW : 1,
  goals: b => { const s = S(b); s.foes = new Suspects(id => !!b.enemy(id), b.e.mem?.anger); b.env.vibes.listen(s.ear = ear(b)); if (b.e.mem?.rise) pose(b, EMERGES); else pose(b, 0); },
  begin: (w, e, b) => {
    if (!mindOf(b)) { born(plan)!(w, e, b); const m = mindOf(b), was = e.mem ??= {}; m.setFor('digCd', true, was.dig ?? REST); if (was.rise) m.setFor('emerging', true, was.rise); }
    b.env.vibes.tick(S(b).ear!);
  },
  think: b => {
    const m = think(b), s = S(b), { e, env } = b;
    if ((e.tickCount + e.id) % 120 === 0) { const p = env.safe() ? null : env.player(); if (p && b.far(p) < 400) env.bless('darkness', 260); } // applyDarknessAround
    if (e.tickCount % 20 === 0) { s.foes!.cool(); s.shown = level(b); Object.assign(e.mem!, { anger: s.foes!.save(), dig: m.has('digCd') ? m.lasts('digCd') : 0, rise: m.has('emerging') ? m.lasts('emerging') : 0 }); }
    m.choose();
  },
  hurt: (e, by, b, harm) => {
    if (e.sunk) return false; const ok = harm(), m = mindOf(b); if (!m || by.by === undefined && !by.player) return ok; const o = by.player || by.by! < 0 ? b.env.player() : b.env.find(by.by!); if (!o) return ok;
    anger(b, o, ANGRY + 20, false); if (!m.has('target') && b.enemy(o.id) && (!by.shot || b.far(o) < 25)) charge(b, o); return ok;
  },
  rubs: (b, o) => { const m = mindOf(b); if (!m || m.has('touched')) return; m.setFor('touched', true, 20); anger(b, o); disturb(b, foot(o)); },
  tread: (w, e) => w.env.sound(e, 'entity.warden.step', 10, 1),
  sound: (e, b, what) => what !== 'ambient' ? 'warden.' + what : e.sunk || S(b).pose === ROARS ? '' : 'warden.' + (level(b) >= ANGRY ? 'angry' : level(b) >= TENSE ? 'agitated' : 'ambient'),
  coat: (_e, b) => { const s = b && S(b); return s ? `${s.shown}:${s.clicks}:${s.booms}` : '0:0:0'; }, act: (_e, b) => S(b).pose,
};

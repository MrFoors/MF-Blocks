// Разбойники в набеге (Raider, PathfindToRaidGoal): поднимают флаг погибшего главаря, идут к деревне и обходят её дома, ломают и открывают двери; победили — празднуют
import { griefs } from '../../mob.ts';
import { f32, type Ent } from '../../base.ts';
import { LEADS, OMINOUS, RAIDER, crown } from '../../raid.ts';
import type { Mob } from '../../mob.ts';
import { shuffled } from '../../../worldgen/trees.ts';
import { isDoor, opened as open, setBoth } from '../behavior/place.ts';
import { MOVE, foot, type Brain } from '../brain.ts';
import type { Path } from '../path.ts';

const FLAG = JSON.stringify(OMINOUS.components), isFlag = (q?: { id: string, components?: unknown } | null) => q?.id === OMINOUS.id && JSON.stringify(q.components) === FLAG;
const near = (e: Mob, c: number[], d: number) => (c[0] + .5 - e.x) ** 2 + (c[1] + .5 - e.y) ** 2 + (c[2] + .5 - e.z) ** 2 < d * d;
/** Raider.registerGoals — после патруля и раньше своих целей */
export function raid(b: Brain) { banner(b); head(b); ransack(b); party(b); }
/** ObtainRaidLeaderBannerGoal */
function banner(b: Brain) {
  const { e, env } = b; let far = new Map<number, number>(), path: Path | null = null, it: Ent | null = null;
  const no = () => { const r = env.raids.active(e); if (!r || r.over || !LEADS.test(e.type) || isFlag(e.worn?.[3])) return true; const l = r.leaders.get(e.raid!.wave); return !!l && l.hp > 0 && !l.removed; };
  b.goal(1, MOVE, {
    can: () => {
      if (no()) return false; const next = new Map<number, number>();
      for (const o of env.loose(e, b.range, 8)) { if (!isFlag((o as Ent & { item: { id: string, components?: unknown } }).item)) continue; const t = far.get(o.id); if (t !== undefined && env.time() < t) { next.set(o.id, t); continue; } const p = b.create(foot(o), 1); if (p?.ok) { path = p; it = o; return true; } next.set(o.id, env.time() + 600); }
      far = next; return false;
    },
    go: () => !!it && !!path && !it.removed && path.next < path.nodes.length && !no(), start: () => { b.walkOn(path, f32(1.15)); }, stop: () => { path = it = null; },
    tick: () => { if (it && (it.x - e.x) ** 2 + (it.y - e.y) ** 2 + (it.z - e.z) ** 2 < 1.414 * 1.414) { const r = env.raids.active(e); if (!r || r.leaders.get(e.raid!.wave)) return; env.grab(e, it, true); crown(e); e.patrol!.on = true; r.leaders.set(e.raid!.wave, e); } },
  });
}
/** PathfindToRaidGoal: вне деревни — к её середине; по дороге зовёт своих */
function head(b: Brain) {
  const { e, env } = b; let call = 0; const go = () => { const r = env.raids.active(e); return !!r && !r.over && !env.places.village(b.cell()); };
  b.goal(3, MOVE, {
    can: () => b.enemy() === null && !b.driven && go(), go,
    tick: () => {
      const r = env.raids.active(e); if (!r) return; if (e.tickCount > call) { call = e.tickCount + 20; for (const o of env.kin(e, 16, 16, RAIDER)) if (!env.raids.active(o) && env.raids.fit(o)) r.join(o); }
      if (b.done()) { const p = b.toward(r.at[0] + .5 - e.x, r.at[2] + .5 - e.z, 15, 4); if (p) b.moveTo(p, 1); }
    },
  });
}
/** RaiderMoveThroughVillageGoal: от дома к дому; в двух последних не был */
function ransack(b: Brain) {
  const { e, env, rnd: r } = b, seen: number[][] = []; let at = [0, 0, 0], stuck = false; const width = f32(b.m.w);
  b.goal(4, MOVE, {
    can: () => { if (seen.length > 2) seen.shift(); const q = env.raids.active(e); if (!q || q.over) return false; const p = shuffled(env.places.within(b.cell(), 48, 'home'), r).find(c => !seen.some(s => s[0] === c[0] && s[1] === c[1] && s[2] === c[2])); if (!p) return false; at = p; return !b.enemy(); },
    go: () => !b.done() && !b.enemy() && !near(e, at, width + 1) && !stuck, stop: () => { if (near(e, at, 1)) seen.push(at); },
    start: () => { b.noAction = 0; b.moveTo(at, f32(1.05)); stuck = false; },
    tick: () => { if (!b.done()) return; const x = at[0] + .5 - e.x, z = at[2] + .5 - e.z, p = b.toward(x, z, 16, 7, false, f32(Math.PI / 10)) ?? b.toward(x, z, 8, 7); if (p) b.moveTo(p, f32(1.05)); else stuck = true; },
  });
}
/** RaiderCelebration */
function party(b: Brain) {
  const { e, env, rnd: r } = b, on = () => e.hp > 0 && !b.enemy() && env.raids.of(e)?.status === 'lost';
  b.goal(5, MOVE, { can: on, go: on, start: () => { b.glad = true; }, stop: () => { b.glad = false; }, tick: () => { if (r.int(50) === 0) env.say(e, `entity.${e.type}.celebrate`); if (e.aboard === undefined && r.int(25) === 0) b.jump = true; } });
}
/** Raider.aiStep: рядом набег — присоединяется; дерётся с игроком или големом — не скучает */
export function enlist(b: Brain) {
  const { e, env } = b; if (e.hp <= 0 || e.loner) return; if (!e.raid) { if (env.raids.busy && env.time() % 20 === 0) { const r = env.raids.near(b.cell()); if (r && env.raids.fit(e)) r.join(e); } }
  else if (b.foe !== null) { const t = b.enemy(); if (t && (t.kind === 'player' || (t as Mob).type === 'iron_golem')) b.noAction = 0; }
}

/** DoorInteractGoal: упёрся в деревянную (или медную) дверь на своём пути */
function doorway(b: Brain) {
  const { e, env } = b; if (!e.hcol || b.done()) return null; const p = b.path!, door = (c: number[]) => isDoor(env.get(c[0], c[1], c[2])) ? c : null;
  for (let i = 0; i < Math.min(p.next + 2, p.nodes.length); i++) { const n = p.nodes[i]; if ((n.x - e.x) ** 2 + (n.z - e.z) ** 2 > 2.25) continue; const c = door([n.x, n.y + 1, n.z]); if (c) return c; }
  const c = b.cell(); return door([c[0], c[1] + 1, c[2]]);
}
/** BreakDoorGoal: 12 секунд — и двери нет; might — с какой сложности; may — возьмётся ли, still — не передумал ли */
export function smash(b: Brain, prio: number, flags: number, might: number, may: () => boolean, still = () => true) {
  const { e, env, rnd: r } = b; let at = [0, 0, 0], n = 0, shown = -1; const s = () => env.get(at[0], at[1], at[2]), hard = () => env.diff() >= might;
  b.goal(prio, flags, {
    every: true, can: () => { if (!may() || !griefs(env)) return false; const c = doorway(b); if (!c) return false; at = c; return hard() && !open(s()!); },
    go: () => still() && n <= 240 && !(isDoor(s()) && open(s()!)) /* двери уже нет — ещё тик-другой */ && near(e, at, 2) && hard(), start: () => { n = 0; b.noAction = 0; }, stop: () => { shown = -1; env.crack(e, at, -1); },
    tick: () => { if (r.int(20) === 0) { env.noiseAt(at[0] + .5, at[1] + .5, at[2] + .5, 'entity.zombie.attack_wooden_door'); b.swings++; } const k = Math.floor(++n / 24); if (k !== shown) env.crack(e, at, shown = k); if (n === 240 && hard()) { env.set(at[0], at[1], at[2], null); env.noiseAt(at[0] + .5, at[1] + .5, at[2] + .5, 'entity.zombie.break_wooden_door'); } },
  });
}
/** зомби: умеет не каждый, и только на сложной; целей хода, взгляда и прыжка не занимает */
export const axe = (b: Brain) => smash(b, 1, 0, 3, () => !!b.e.rams);
/** RaiderOpenDoorGoal: толкнул дверь — и она тут же закрывается */
export function push(b: Brain, prio: number) {
  const { e, env } = b; let at = [0, 0, 0]; const set = (v: boolean) => { const s = env.get(at[0], at[1], at[2]); if (isDoor(s) && open(s!) !== v) setBoth(b, at, 'open', v); };
  b.goal(prio, 0, { every: true, can: () => { if (!env.raids.active(e)) return false; const c = doorway(b); if (c) at = c; return !!c; }, go: () => false, start: () => set(true), stop: () => set(false) });
}

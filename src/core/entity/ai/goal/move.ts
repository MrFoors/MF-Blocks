// Цели движения: не тонуть, убегать, гулять, держаться подальше
import { box, f32, type Ent } from '../../base.ts';
import { JUMP, MOVE, dist2, type Brain } from '../brain.ts';
import type { Path } from '../path.ts';

/** FloatGoal: всплывает */
export function float(b: Brain) {
  const deep = () => b.e.water > (b.eye < .4 ? 0 : .4) || b.e.lava > 0;
  b.goal(0, JUMP, { every: true, can: deep, go: deep, tick: () => { if (b.rnd.float() < f32(.8)) b.jump = true; } });
}

/** PanicGoal: напугали — 2 секунды ищет, куда убежать; onRun — что ещё делает на бегу */
export function panic(b: Brain, speed: number, onRun?: () => void) {
  let to: number[] | null = null;
  b.goal(1, MOVE, {
    can: () => b.env.time() - b.scared <= 40 && !!(to = b.anywhere(5, 4)), go: () => !b.done(),
    start: () => { b.panicking = true; b.moveTo(to!, speed); }, stop: () => { b.panicking = false; }, tick: onRun,
  });
}

/** WaterAvoidingRandomStrollGoal: гуляет, в среднем раз в 6 секунд; odds — как редко заходит в воду */
export function stroll(b: Brain, prio: number, speed = 1, odds = f32(.001)) {
  const { e, rnd: r } = b; let to: number[] | null = null;
  const pick = () => e.water > 0 ? b.land(15, 7) ?? b.anywhere(10, 7) : r.float() >= odds ? b.land(10, 7) : b.anywhere(10, 7);
  b.goal(prio, MOVE, { can: () => b.noAction < 100 && r.int(60) === 0 && !!(to = pick()), go: () => !b.done(), start: () => { b.moveTo(to!, speed); }, stop: () => { b.path = null; } });
}

/** RandomStrollGoal: гуляет куда угодно, воды не сторонится */
export function ramble(b: Brain, prio: number, speed = 1) {
  let to: number[] | null = null; b.goal(prio, MOVE, { can: () => b.noAction < 100 && b.rnd.int(60) === 0 && !!(to = b.anywhere(10, 7)), go: () => !b.done(), start: () => { b.moveTo(to!, speed); }, stop: () => { b.path = null; } });
}

/** AvoidEntityGoal: увидел ближе dist — уходит (ближе 7 блоков — быстрее); threat — от кого */
export function avoid(b: Brain, prio: number, dist: number, walk: number, run: number, threat: () => Ent | null, brave: () => boolean = () => false) {
  let t: Ent | null = null, path: Path | null = null;
  b.goal(prio, MOVE, {
    can: () => {
      t = threat(); if (!t) return false; const p = b.away(t, 16, 7);
      if (!p || dist2(t, p[0] + .5, p[1], p[2] + .5) < b.far(t)) return false;
      path = b.create(p, 0); return !!path;
    },
    go: () => !brave() && !b.done(), start: () => { b.walkOn(path, walk); }, stop: () => { t = null; }, tick: () => { b.sm = b.far(t!) < 49 ? run : walk; },
  });
}
/** ближайший моб вида, которого видно (для avoid) */
export const nearest = (b: Brain, type: RegExp, dist: number) => () => {
  let t: Ent | null = null; for (const o of b.env.kin(b.e, dist, 3, type)) if (o.hp > 0 && b.far(o) <= dist * dist && b.see(o) && (!t || b.far(o) < b.far(t))) t = o; return t;
};
/** игрок рядом, которого видно (для avoid); присел — заметен на 20 % ближе */
export const player = (b: Brain, dist: number) => () => {
  const p = b.env.safe() ? null : b.env.player(); if (!p) return null; const a = box(b.e), h = b.env.eye(), k = h > 1 && h < 1.5 ? .8 : 1;
  return b.env.touches([a[0] - dist, a[1] - 3, a[2] - dist, a[3] + dist, a[4] + 3, a[5] + dist]) && b.far(p) <= (dist * k) ** 2 && b.see(p) ? p : null;
};

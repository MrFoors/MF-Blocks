// Цели движения: не тонуть, убегать, гулять, держаться подальше
import { box, f32, type Ent } from '../../base.ts';
import { fluidOf } from '../../../world/fluid.ts';
import { JUMP, MOVE, dist2, type Brain } from '../brain.ts';
import type { Path } from '../path.ts';
import type { Mob } from '../../mob.ts';

/** FloatGoal: всплывает */
export function float(b: Brain, prio = 0) {
  const deep = () => b.e.water > (b.eye < .4 ? 0 : .4) || b.e.lava > 0;
  b.goal(prio, JUMP, { every: true, can: deep, go: deep, tick: () => { if (b.rnd.float() < f32(.8)) b.jump = true; } });
}

/** PanicGoal: напугали — 2 секунды ищет, куда убежать; onRun — что ещё делает на бегу */
export function panic(b: Brain, speed: number, onRun?: () => void, may: () => boolean = () => true, prio = 1, /** куда бежать прежде всего (к воде) */ refuge?: () => number[] | null) {
  let to: number[] | null = null;
  b.goal(prio, MOVE, {
    can: () => may() && b.env.time() - b.scared <= 40 && !!(to = refuge?.() ?? b.anywhere(5, 4)), go: () => !b.done(),
    start: () => { b.panicking = true; b.moveTo(to!, speed); }, stop: () => { b.panicking = false; }, tick: onRun,
  });
}

/** MoveTowardsRestrictionGoal: ушёл от дома дальше, чем можно, — назад */
export function goHome(b: Brain, prio: number, speed = 1, flags = MOVE) {
  let to: number[] | null = null; const { e } = b;
  b.goal(prio, flags, { can: () => { const h = e.mem?.home; return !!h && !b.atHome(b.cell()) && !!(to = b.toward(h[0] + .5 - e.x, h[2] + .5 - e.z, 16, 7)); }, go: () => !b.done(), start: () => { b.moveTo(to!, speed); } });
}
/** WaterAvoidingRandomStrollGoal: гуляет, в среднем раз в 6 секунд; odds — как редко заходит в воду */
export function stroll(b: Brain, prio: number, speed = 1, odds = f32(.001)) {
  const { e, rnd: r } = b; let to: number[] | null = null;
  const pick = () => e.water > 0 ? b.land(15, 7) ?? b.anywhere(10, 7) : r.float() >= odds ? b.land(10, 7) : b.anywhere(10, 7);
  b.goal(prio, MOVE, { can: () => !b.led && !b.driven && b.noAction < 100 && r.int(60) === 0 && !!(to = pick()), go: () => !b.done() && !b.led && !b.driven, start: () => { b.moveTo(to!, speed); }, stop: () => { b.path = null; } });
}

/** FleeSunGoal.getHidePos: 10 попыток найти тёмную клетку без неба */
export function hide(b: Brain) {
  const { env, rnd: r } = b, c = b.cell();
  for (let i = 0; i < 10; i++) { const x = c[0] + r.int(20) - 10, y = c[1] + r.int(6) - 3, z = c[2] + r.int(20) - 10; if (!env.sky(x, y, z) && b.value(x, y, z) < 0) return [x, y, z]; } return null;
}
/** MoveToBlockGoal: ищет блок рядом, идёт на него; near — насколько близко — «дошёл», every — раз во сколько тиков путь заново; at — раз в тик: дошёл ли в прошлый раз */
export function visit(b: Brain, prio: number, o: { speed: number, range: number, high: number, near: number, every: number, /** с какой высоты искать; сколько ждёт на месте — случайно (нет — уходит сразу) */ from?: number, waits?: boolean, /** нашёл — в следующий раз искать уже через столько тиков (RemoveBlockGoal); закончил */ again?: number, /** есть ли что искать */ any?: () => boolean, stop?: () => void, /** после тика: дошёл ли теперь */ then?: (there: boolean, c: number[]) => void, /** цель — сам блок, а не над ним; пока можно — не бросает, сколько бы ни шёл */ own?: boolean, stays?: () => boolean, /** место нашлось — идти ли */ found?: () => boolean, fits: (x: number, y: number, z: number) => boolean, may: () => boolean, start: () => void, at: (there: boolean, c: number[]) => void }) {
  const { e, rnd: r } = b; let next = 0, tries = 0, stay = 0, there = false, at = [0, 0, 0]; const turn = (v: number) => v > 0 ? -v : 1 - v, up = o.own ? 0 : 1, walk = (dy = up) => b.moveTo([at[0], at[1] + dy, at[2]], o.speed);
  const find = () => { const c = b.cell(); for (let y = o.from ?? 0; y <= o.high; y = turn(y)) for (let q = 0; q < o.range; q++) for (let x = 0; x <= q; x = turn(x)) for (let z = x < q && x > -q ? q : 0; z <= q; z = turn(z)) if (b.atHome([c[0] + x, c[1] + y - 1, c[2] + z]) && o.fits(c[0] + x, c[1] + y - 1, c[2] + z)) { at = [c[0] + x, c[1] + y - 1, c[2] + z]; return true; } return false; };
  b.goal(prio, MOVE | JUMP, {
    every: true, can: () => { if (!o.may()) return false; if (next > 0) { next--; return false; } if (o.again && (o.any?.() ?? true) && find()) { next = o.again; return true; } next = Math.ceil((200 + r.int(200)) / 2); return !o.again && find() && (o.found?.() ?? true); }, go: () => o.stays ? o.stays() && o.fits(at[0], at[1], at[2]) : (o.waits === false ? !(e.water > 0) : tries >= -stay) && tries <= 1200 && o.fits(at[0], at[1], at[2]),
    stop: o.stop, start: () => { o.start(); walk(1); tries = 0; stay = r.int(r.int(1200) + 1200) + 1200; }, tick: () => { o.at(there, at); there = dist2(e, at[0] + .5, at[1] + .5 + up, at[2] + .5) < o.near * o.near; if (there) tries--; else if (++tries % o.every === 0) walk(); o.then?.(there, at); },
  });
}

/** RandomStrollGoal: гуляет куда угодно, воды не сторонится */
export function ramble(b: Brain, prio: number, speed = 1, odds = 60, may: () => boolean = () => true) {
  let to: number[] | null = null; b.goal(prio, MOVE, { can: () => !b.led && !b.driven && may() && b.noAction < 100 && b.rnd.int(odds) === 0 && !!(to = b.anywhere(10, 7)), go: () => !b.done() && !b.led && !b.driven, start: () => { b.moveTo(to!, speed); }, stop: () => { b.path = null; } });
}
/** RandomSwimmingGoal: плывёт куда глаза глядят */
export function paddle(b: Brain, prio: number, odds: number, may: () => boolean = () => true) {
  let to: number[] | null = null; const wet = (p: number[]) => fluidOf(b.env.get(p[0], p[1], p[2]) ?? undefined)?.t === 'water';
  b.goal(prio, MOVE, {
    can: () => { if (!may() || b.noAction >= 100 || b.rnd.int(odds) !== 0) return false; to = b.anywhere(10, 7); for (let i = 0; to && !wet(to) && i++ < 10;) to = b.anywhere(10, 7); return !!to; },
    go: () => !b.done(), start: () => { b.moveTo(to!, 1); }, stop: () => { b.path = null; },
  });
}

/** AvoidEntityGoal: увидел ближе dist — уходит (ближе 7 блоков — быстрее); threat — от кого */
export function avoid(b: Brain, prio: number, dist: number, walk: number, run: number, threat: () => Ent | null, brave: () => boolean = () => false, /** путь есть — уходить ли; пока уходит */ then: (t: Ent) => boolean = () => true, each?: () => void) {
  let t: Ent | null = null, path: Path | null = null;
  b.goal(prio, MOVE, {
    can: () => {
      t = threat(); if (!t) return false; const p = b.away(t, 16, 7);
      if (!p || dist2(t, p[0] + .5, p[1], p[2] + .5) < b.far(t)) return false;
      path = b.create(p, 0); return !!path && then(t);
    },
    go: () => !brave() && !b.done(), start: () => { each?.(); b.walkOn(path, walk); }, stop: () => { t = null; }, tick: () => { each?.(); if (t!.kind === 'player') t = b.env.player() ?? t; b.sm = b.far(t!) < 49 ? run : walk; },
  });
}
/** ближайший моб вида, которого видно (для avoid) */
export const nearest = (b: Brain, type: RegExp, dist: number, fits: (o: Mob) => boolean = () => true) => () => {
  let t: Ent | null = null; for (const o of b.env.kin(b.e, dist, 3, type)) if (o.hp > 0 && fits(o) && b.far(o) <= dist * dist && b.see(o) && (!t || b.far(o) < b.far(t))) t = o; return t;
};
/** игрок рядом, которого видно (для avoid); присел — заметен на 20 % ближе */
export const player = (b: Brain, dist: number, any = false) => () => { // any — и творческого
  const p = !any && b.env.safe() ? null : b.env.player(); if (!p) return null; const a = box(b.e), h = b.env.eye(), k = h > 1 && h < 1.5 ? .8 : 1;
  return b.env.touches([a[0] - dist, a[1] - 3, a[2] - dist, a[3] + dist, a[4] + 3, a[5] + dist]) && b.far(p) <= (dist * k) ** 2 && b.see(p) ? p : null;
};
/** PanicGoal.lookForWater: ближайшая вода (по сумме сдвигов, выше и ниже — на 1) */
export function water(b: Brain, reach: number): number[] | null {
  const [X, Y, Z] = b.cell(); for (let d = 0; d <= reach * 2 + 1; d++) for (let x = -Math.min(reach, d); x <= Math.min(reach, d); x++) { const m = Math.min(1, d - Math.abs(x)); for (let y = -m; y <= m; y++) { const z = d - Math.abs(x) - Math.abs(y); if (z > reach) continue;
    for (const q of z ? [z, -z] : [0]) if (fluidOf(b.env.get(X + x, Y + y, Z + q) ?? undefined)?.t === 'water') return [X + x, Y + y, Z + q]; } }
  return null;
}

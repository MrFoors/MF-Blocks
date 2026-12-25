// Медный голем (CopperGolem, CopperGolemAi): носит вещи из медных сундуков в обычные – туда, где пусто или уже лежит такое же. Собирают из тыквы на медном блоке (block/pumpkin.ts): блок становится медным сундуком.
// Топором счищают окись, ножницами срезают мак (его дарит железный голем); совсем окисленный застывает статуей
// ponytail: со временем не окисляется и воском не покрывается – окисления меди в мире ещё нет; топор не оживляет статую
import { f32 } from '../base.ts';
import { drop, type Kind, type Mob } from '../mob.ts';
import { state, type Brain } from '../ai/brain.ts';
import { PT } from '../ai/path.ts';
import { gate, mindOf, nothing, type Plan } from '../ai/mind.ts';
import { hurt, living } from '../ai/sensor.ts';
import { born, think } from '../monster/hoglin.ts';
import { countdown, glance, panic } from '../ai/behavior/animal.ts';
import { haul, type Haul } from '../ai/behavior/haul.ts';
import { lookOut } from '../ai/behavior/look.ts';
import { doors } from '../ai/behavior/place.ts';
import { stroll, walkOut } from '../ai/behavior/walk.ts';

const COPPER = /^(waxed_)?((exposed|weathered|oxidized)_)?copper_chest$/, PLAIN = /^(trapped_)?chest$/, FACE = ['south', 'west', 'north', 'east'], POSES = ['standing', 'sitting', 'running', 'star'];
const DOES: Record<Haul, number> = { get: 1, noget: 2, drop: 3, nodrop: 4 }, HEARD: Record<Haul, string> = { get: 'no_item_get', noget: 'no_item_no_get', drop: 'item_drop', nodrop: 'item_no_drop' };
const S = state(() => ({ /** что делает у сундука (CopperGolemState) */ does: 0, /** какой сундук открыл */ open: null as number[] | null, /** до поворота головы: ждёт; крутит */ spin: 0, /** последняя рана */ blow: null as { at: number, scary: boolean } | null }));
/** чей голос: чистая и чуть тронутая медь звучат одинаково */
const voice = (e: Mob) => 'copper_golem' + ['', '', '_weathered', '_oxidized'][e.rust ?? 0];
const shut = (b: Brain) => { const s = S(b); if (s.open) { b.env.chest(s.open)?.lid(false); s.open = null; } };
function act(b: Brain, what: Haul | null, at: number[], t: number) {
  const s = S(b); if (!what) { shut(b); s.does = 0; return; }
  if (t === 1) { b.env.chest(at)?.lid(true); s.open = at; s.does = DOES[what]; } if (t === 9) b.env.sound(b.e, 'entity.copper_golem.' + HEARD[what], 1, 1); if (t === 60) shut(b);
}
function plan(b: Brain): Plan {
  const taken = (cells: number[][]) => b.env.kin(b.e, 40, 16).some(o => { const c = S(b.env.mind(o)).open; return !!c && cells.some(k => k[0] === c[0] && k[1] === c[1] && k[2] === c[2]); });
  return {
    sensors: [living(b), hurt(b, () => { const w = S(b).blow; return w?.scary ? { at: w.at, who: null } : null; })], needs: {}, day: [[0, 'idle']],
    acts: [
      ['core', [[0, panic(b, 1.5)], [1, lookOut(b)], [2, walkOut(b)], [3, doors(b)], [4, countdown(b, 'gazeCd')], [5, countdown(b, 'haulCd')]]],
      ['idle', [[0, haul(b, 1, COPPER, PLAIN, 32, 8, (what, at, t) => act(b, what, at, t), taken)], [1, glance(b, 6, [40, 80])], [2, gate(b, ['!walk', 'haulCd'], [[stroll(b, 1, 2, 2), 1], [nothing(b, 30, 60), 1]])]]],
    ],
  };
}
const start = born(plan)!;
/** turnToStatue */
function freeze(w: Parameters<NonNullable<Kind['tick']>>[0], e: Mob, b: Brain) {
  const [x, y, z] = b.cell(), pose = POSES[b.rnd.int(4)]; w.env.set(x, y, z, `minecraft:oxidized_copper_golem_statue[copper_golem_pose=${pose},facing=${FACE[Math.floor(e.rot / 90 + .5) & 3]},waterlogged=false]`);
  shut(b); copper_golem.dies!(w, e); w.env.sound(e, 'entity.copper_golem_become_statue', 1, 1); w.remove(e);
}

export const copper_golem: Kind = {
  w: f32(.49), h: f32(.98), eye: .8125, hp: 12, speed: f32(.2), step: 1, trek: 48, doors: true, quiet: 120, mute: true, xp: 0, swims: false, malus: { [PT.NEAR_FIRE]: 16, [PT.NEAR_DAMAGE]: 16, [PT.FIRE]: -1 },
  loot: [drop('copper_ingot', 1, 3)], value: () => 0, goals: () => {}, hatch: (w, e) => w.env.sound(e, 'entity.copper_golem.spawn', 1, 1),
  begin: (w, e, b) => { const fresh = !mindOf(b) && !e.mem; start(w, e, b); if (fresh && !b.env.taped()) mindOf(b).set('haulCd', 60 + b.rnd.int(40)); }, think: b => { think(b); },
  tick: (w, e, b) => {
    const s = S(b); if (s.does) s.spin = 0; else if (!s.spin) s.spin = -200 - Math.floor(b.env.random() * 40); else if (++s.spin === 0) s.spin = 1; if (s.spin === 11) b.env.sound(e, `entity.${voice(e)}.spin`, 1, 1); if (s.spin > 70) s.spin = 0; // idleAnimationState
    if (e.rust === 3 && e.hp > 0 && !b.env.taped() && !b.block(0) && b.env.random() <= f32(.0058)) freeze(w, e, b);
  },
  hurt: (e, by, b, harm) => { const ok = harm(); if (ok) { S(b).does = 0; S(b).blow = { at: b.env.time(), scary: true }; if (e.hp <= 0) shut(b); } return ok; }, gone: (_w, _e, b) => shut(b),
  dies: (w, e) => { if (e.grip) w.env.toss(e.grip, [e.x, e.y, e.z], 10); if (e.bloom) w.env.drop(e, 0, 'poppy', 1); e.grip = undefined; e.bloom = false; },
  use: (w, e, item, b) => {
    const { env } = w; if (!item && e.grip) { const p = env.player(), it = e.grip, d = p ? [p.x - e.x, p.y + 1 - e.y, p.z - e.z] : [0, 0, 0], n = Math.hypot(...d) || 1; e.grip = undefined; env.toss(it, [e.x, e.y + b.eye - f32(.3), e.z], 10, d.map(v => v / n * f32(.3)) as [number, number, number]); return 'sit'; } // BehaviorUtils.throwItem
    if (item === 'shears' && e.bloom) { env.sound(e, 'entity.copper_golem.shear', 1, 1); e.bloom = false; env.drop(e, 1.5, 'poppy', 1); return 'shear'; }
    if (/_axe$/.test(item) && e.rust) { e.rust--; env.sound(e, 'item.axe.scrape', 1, 1); return 'shear'; } return null;
  },
  sound: (e, _b, what) => `${voice(e)}.${what}`, tread: (w, e) => w.env.sound(e, `entity.${voice(e)}.step`, 1, 1),
  zapped: (w, e, fresh) => { if (fresh && e.rust) { e.rust--; w.changed.add(e); } },
  coat: e => [e.rust ?? 0, e.bloom ? 1 : 0, e.grip ? JSON.stringify({ id: e.grip.id, ...(e.grip.components ? { components: e.grip.components } : {}) }) : ''].join(':'), act: (_e, b) => S(b).does * 64 | (S(b).spin > 0 ? 512 : 0),
};

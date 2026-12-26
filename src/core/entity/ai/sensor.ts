// Датчики (ai/sensing): раз в секунду обходят окрестности и пишут в память
import type { Ent } from '../base.ts';
import type { Mob } from '../mob.ts';
import { around } from './around.ts';
import type { Brain } from './brain.ts';
import { Seen, mindOf, now, type Sensor } from './mind.ts';
import { ownPath } from './behavior/place.ts';
import { sawGolem } from '../npc/gossip.ts';

const is = (type: string) => (o: Ent) => (o as Mob).type === type;
/** NearestLivingEntitySensor */
export const living = (b: Brain): Sensor => ({ rate: 20, run: () => {
  const l = b.env.living(b.e, b.range).sort((p, q) => b.far(p) - b.far(q)), m = mindOf(b); m.set('living', l); m.set('seen', new Seen(b, l));
} });
/** чего датчик ищет, жителю пока не нужно: только занимает место (первый обход у каждого — со случайной задержкой) */
export const idleSensor = (rate = 20): Sensor => ({ rate, run: () => {} });
/** HurtBySensor: ранен не больше 2 секунд назад; who — номер того, кто ранил */
export const hurt = (b: Brain, last: () => { at: number, who: number | null } | null): Sensor => ({ rate: 20, run: () => {
  const m = mindOf(b), h = last(); if (h && b.env.time() - h.at <= 40) { m.set('hurt', true); const who = h.who === null ? null : h.who < 0 ? b.env.player() : b.env.find(h.who); if (who) m.set('hurtBy', who); } else m.forget('hurt');
  const by = m.get('hurtBy'); if (by && !now(b, by)) m.forget('hurtBy');
} });
/** VillagerHostilesSensor: кого и с какого расстояния боится */
const FEARS: Record<string, number> = { drowned: 8, evoker: 12, husk: 8, illusioner: 12, pillager: 15, ravager: 12, vex: 8, vindicator: 10, zoglin: 10, zombie: 8, zombie_villager: 8 };
export const hostiles = (b: Brain): Sensor => ({ rate: 20, run: () => { const m = mindOf(b); m.set('hostile', m.get('seen')?.first(o => b.far(o) <= (FEARS[(o as Mob).type] ?? -1) ** 2 && (o as Mob).type in FEARS)); } });
/** VillagerBabiesSensor */
export const kids = (b: Brain): Sensor => ({ rate: 20, run: () => { const m = mindOf(b); m.set('kids', m.get('seen')?.all(o => is('villager')(o) && (o as Mob).age < 0) as Mob[] | undefined); } });
/** AdultSensor: ближайший взрослый своего вида */
export const adult = (b: Brain): Sensor => ({ rate: 20, run: () => { const m = mindOf(b), s = m.get('seen'); if (s) m.set('adult', s.first(o => is(b.e.type)(o) && (o as Mob).age >= 0)); } });
/** AdultSensorAnyType: ближний взрослый из дружелюбных (FOLLOWABLE_FRIENDLY_MOBS) */
const PALS = /^(armadillo|bee|camel|cat|chicken|cow|donkey|fox|goat|happy_ghast|horse|skeleton_horse|llama|mule|ocelot|panda|parrot|pig|polar_bear|rabbit|sheep|sniffer|strider|villager|wolf)$/;
export const friends = (b: Brain): Sensor => ({ rate: 20, run: () => { const m = mindOf(b), s = m.get('seen'); if (s) m.set('adult', s.first(o => PALS.test((o as Mob).type) && !((o as Mob).age < 0))); } });
/** TemptingSensor: игрок с кормом ближе 10 (присел — 8), хоть и за стеной */
export const tempting = (b: Brain): Sensor => ({ rate: 20, run: () => {
  const p = b.env.player(), h = b.env.eye(), d = h > 1 && h < 1.5 ? 8 : 10; mindOf(b).set('tempt', p && b.far(p) <= d * d && b.env.hold().some(i => b.m.food!.test(i)) ? p : null);
} });
/** IsInWaterSensor */
export const soaked = (b: Brain): Sensor => ({ rate: 20, run: () => mindOf(b).set('wet', b.e.water > 0 || null) });
/** PlayerSensor: игрок, на которого можно напасть, на виду */
export const prey = (b: Brain): Sensor => ({ rate: 20, run: () => { const m = mindOf(b), h = b.env.eye(), k = h > 1 && h < 1.5 ? .8 : 1, q = b.env.player(), p = q && b.far(q) <= Math.max(b.range * k, 2) ** 2 && b.see(q) ? q : null; m.set('guest', p); m.set('prey', b.env.safe() ? null : p); } });
/** ближайший по клеткам блок вокруг: до 8 вбок, до 4 вверх и вниз (findBlocksInBoxByManhattanDistance) */
const NEAR = [...around([0, 0, 0], 8, 4)], found = new WeakMap<Brain, { c: number[], sum: number, p: number[] | null }>();
export const nearest = (b: Brain, ok: (s: string) => boolean) => {
  const c = b.cell(), [x, y, z] = c, { get } = b.env, sum = get.w?.revOf(x - 8, y - 4, z - 8, x + 8, y + 4, z + 8), was = found.get(b); if (was && was.sum === sum && was.c[0] === x && was.c[1] === y && was.c[2] === z) return was.p; // стоит там же, блоки те же
  const p = NEAR.find(d => { const s = get(x + d[0], y + d[1], z + d[2]); return !!s && ok(s); }), at = p ? [x + p[0], y + p[1], z + p[2]] : null; if (sum !== undefined) found.set(b, { c, sum, p: at }); return at;
};
/** GolemSensor: железный голем рядом — раз в 10 секунд */
export const golems = (b: Brain): Sensor => ({ rate: 200, run: () => { const m = mindOf(b); if (m.get('living')?.some(is('iron_golem'))) sawGolem(m, b.env.time()); } });
/** SecondaryPoiSensor: блоки вокруг, у которых тоже есть работа (у фермера — грядки) */
export const fields = (b: Brain, block: () => string | null): Sensor => ({ rate: 40, run: () => {
  const want = block(), out: number[][] = [], [x, y, z] = b.cell();
  if (want) for (let i = -4; i <= 4; i++) for (let j = -2; j <= 2; j++) for (let k = -4; k <= 4; k++) if (b.env.get(x + i, y + j, z + k)?.startsWith('minecraft:' + want)) out.push([x + i, y + j, z + k]);
  mindOf(b).set('fields', out);
} });
/** NearestBedSensor: детям — попрыгать. Не больше 4 новых кроватей за раз, проверенные — пропускает */
export function beds(b: Brain): Sensor {
  const tried = new Map<string, number>();
  return { rate: 20, run: () => {
    if (b.e.age >= 0) return; const m = mindOf(b), t = b.env.time() + m.lvl.int(20), p = ownPath(b, 'home', tried, t); if (p) m.set('bed', p);
  } };
}

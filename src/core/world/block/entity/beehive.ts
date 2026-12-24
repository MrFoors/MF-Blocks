// Улей и пчелиное гнездо (BeehiveBlock, BeehiveBlockEntity): до трёх пчёл внутри; отсидела своё (с пыльцой — 2 минуты) — вылетает и добавляет мёда.
// Данные клетки — как в игре: { bees: [{ entity_data, ticks_in_hive, min_ticks_in_hive }], flower_pos }. own — то же, разобранное
import type { Container } from '../../containers.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import type { GameRandom } from '../../../random.ts';
import { info } from '../../game.ts';
import { parse } from '../../blocks.ts';
import { D, put, type Box, type Part } from './box.ts';

/** пчела внутри: сколько сидит и сколько надо; данные сущности — как в игре */
export type Lodger = { data: Record<string, any>, ticks: number, min: number };
type Own = { bees: Lodger[], flower?: number[] };
/** honey — принесла пыльцу, free — просто вылетела, rush — выгнали (огонь, забрали мёд, сломали): даже ночью и в стену */
export type Why = 'honey' | 'free' | 'rush';
/** улей для пчелы: полон ли, рядом ли огонь; войти */
export type Hive = { full: boolean, fire: boolean, enter: (data: Record<string, any>, flower?: number[]) => void };
/** что даёт ядро: ночь или дождь (не вылетают); случайное (в сверке — от зерна 0 на каждое действие); выпустить пчелу — true, если вылетела */
export type HiveEnv = { stays: () => boolean, dice: () => GameRandom, release: (at: number[], bee: Lodger, hive: number[], flower?: number[]) => { id: number, x: number, y: number, z: number } | null, hum: (x: number, y: number, z: number, ev: string) => void };

export const isHive = (s: string | null | undefined) => !!s && /^minecraft:(beehive|bee_nest)\[/.test(s);
const ownOf = (r: BlockEntities, p: Part) => r.entry(p.k)?.own as Own | undefined;
const load = (r: BlockEntities, p: Part): Own => { const d = r.env.data(p.k) as Record<string, any> | undefined, l = Array.isArray(d?.bees) ? d!.bees : [];
  return { bees: l.slice(0, 3).map((b: any) => ({ data: { ...b?.entity_data }, ticks: +b?.ticks_in_hive || 0, min: +(b?.min_ticks_in_hive ?? 600) })), flower: Array.isArray(d?.flower_pos) ? d!.flower_pos.map(Number) : undefined }; };
export const packHive = (o: Own) => o.bees.length || o.flower ? { ...(o.bees.length ? { bees: o.bees.map(b => ({ entity_data: { id: 'minecraft:bee', ...b.data }, ticks_in_hive: b.ticks, min_ticks_in_hive: b.min })) } : {}), ...(o.flower ? { flower_pos: o.flower } : {}) } : null;
const save = (r: BlockEntities, p: Part, o: Own) => r.env.setData(p.k, packHive(o) as Container | null);
/** isFireNearby: огонь (не огонь душ) в кубе 3×3×3 */
export const burns = (r: BlockEntities, x: number, y: number, z: number) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) if (/^minecraft:fire\b/.test(r.env.get(x + a, y + b, z + c) ?? '')) return true; return false; };
/** CampfireBlock.isSmokeyPos: под ульем, не дальше 5 блоков, горит костёр и дым не перекрыт */
export function smoky(get: (x: number, y: number, z: number) => string | undefined, x: number, y: number, z: number) {
  const lit = (s: string | undefined) => /campfire\[.*lit=true/.test(s ?? '');
  for (let i = 1; i <= 5; i++) { const s = get(x, y - i, z); if (lit(s)) return true; if (s && info(s)?.collision.some(b => b[0] < .125 && b[3] > -.125 && b[2] < .125 && b[5] > -.125 && b[4] > b[1])) return lit(get(x, y - i - 1, z)); } return false;
}
/** releaseOccupant; s — состояние улья на начало действия */
function release(r: BlockEntities, p: Part, s: string, o: Own, bee: Lodger, why: Why, dice: GameRandom) {
  const h = r.env.hive!; if (why !== 'rush' && h.stays()) return null; const q = parse(s).props, d = D[q.facing] ?? D.north, front = r.env.get(p.x + d[0], p.y, p.z + d[2]), shut = !!front && !!info(front)?.collision.length; if (shut && why !== 'rush') return null;
  const flower = o.flower && !bee.data.flower_pos && dice.float() < Math.fround(.9) ? o.flower : undefined, out = { ...bee, data: { ...bee.data } };
  if (why === 'honey') { out.data.HasNectar = 0; const n = +q.honey_level || 0; if (n < 5) { let up = dice.int(100) === 0 ? 2 : 1; if (n + up > 5) up--; r.env.place(p.x, p.y, p.z, put(s, 'honey_level', n + up)); } }
  const small = bee.data.Age + bee.ticks < 0 ? .5 : 1, w = Math.fround(Math.fround(.55) * small), hgt = .5 * small, k = shut ? 0 : .55 + Math.fround(w / 2);
  const e = h.release([p.x + .5 + k * d[0], p.y + .5 - hgt / 2, p.z + .5 + k * d[2]], out, [p.x, p.y, p.z], flower); if (e) h.hum(p.x, p.y, p.z, 'exit'); return e;
}
/** emptyAllLivingFromHive: выпустить всех; ответ — кто вылетел. own — улья уже нет (сломали), пчёл взяли заранее */
export function empty(r: BlockEntities, p: Part, s: string, why: Why, own = ownOf(r, p)) {
  if (!own?.bees.length || !r.env.hive) return []; const dice = r.env.hive.dice(), out: { id: number, x: number, y: number, z: number }[] = [];
  own.bees = own.bees.filter(b => { const e = release(r, p, s, own, b, why, dice); if (e) out.push(e); return !e; }); if (out.length && r.entry(p.k)?.own === own) changed(r, p, own); return out;
}
/** BlockEntity.setChanged */
function changed(r: BlockEntities, p: Part, o: Own) { save(r, p, o); r.notify(p); }
/** для пчелы: что с ульем и как войти */
export function hiveAt(r: BlockEntities, p: Part): Hive | null {
  const o = ownOf(r, p); if (!o || !isHive(r.env.get(p.x, p.y, p.z))) return null;
  return { full: o.bees.length >= 3, fire: burns(r, p.x, p.y, p.z), enter: (data, flower) => {
    if (o.bees.length >= 3) return; o.bees.push({ data, ticks: 0, min: data.HasNectar ? 2400 : 600 }); if (flower && (!o.flower || r.env.hive!.dice().int(2) === 1)) o.flower = [...flower]; r.env.hive!.hum(p.x, p.y, p.z, 'enter'); changed(r, p, o); } };
}
/** забрали мёд (releaseBeesAndResetHoneyLevel) */
export function drain(r: BlockEntities, p: Part, s: string, why: Why) { const now = put(s, 'honey_level', 0); r.env.place(p.x, p.y, p.z, now); return empty(r, p, now, why); }
export const beehive: Box = {
  load, busy: h => (h.own as Own).bees.length > 0,
  tick: (r, p, s, h) => { // serverTick
    const o = h.own as Own, env = r.env.hive; if (!o.bees.length || !env) return; const dice = env.dice(); let out = false;
    o.bees = o.bees.filter(b => { if (!(b.ticks++ > b.min)) return true; const e = release(r, p, s, o, b, b.data.HasNectar ? 'honey' : 'free', dice); if (e) out = true; return !e; });
    if (out) changed(r, p, o); else if (r.env.time() % 100 === 0) save(r, p, o); // сколько отсидели — в сохранение, но не каждый тик
    if (o.bees.length && dice.double() < .005) env.hum(p.x, p.y, p.z, 'work'); return o.bees.length > 0;
  },
  data: (r, p) => { const h = r.entry(p.k); if (h) h.own = load(r, p); },
};

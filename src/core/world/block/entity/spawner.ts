// Рассадник монстров (SpawnerBlockEntity, BaseSpawner): игрок ближе 16 блоков — раз в 10–40 секунд до четырёх мобов вокруг, пока рядом их меньше шести.
// Данные клетки — как в файлах игры (Delay, SpawnPotentials, MinSpawnDelay…, только то, что отличается от обычного), а кого выпускает — коротко, полем spawn
import type { BlockEntities } from '../../blockEntities.ts';
import type { Dice } from '../../../entity/spawnRules.ts';
import type { Box } from './box.ts';

export type Nest = { /** кого выпускает: 'zombie' */ spawn?: string, /** что ещё задано в SpawnData: теги моба, свой свет, вещи */ SpawnData?: any, SpawnPotentials?: any[],
  Delay?: number, MinSpawnDelay?: number, MaxSpawnDelay?: number, SpawnCount?: number, MaxNearbyEntities?: number, RequiredPlayerRange?: number, SpawnRange?: number };
const USUAL = { Delay: 20, MinSpawnDelay: 200, MaxSpawnDelay: 800, SpawnCount: 4, MaxNearbyEntities: 6, RequiredPlayerRange: 16, SpawnRange: 4 } as const; type Num = keyof typeof USUAL;
export const numOf = (d: Nest | null | undefined, k: Num) => d?.[k] ?? USUAL[k];
export const isNest = (s: string | null | undefined) => /^minecraft:spawner(\[|$)/.test(s ?? '');
const short = (id: unknown) => typeof id === 'string' && id ? id.replace(/^minecraft:/, '') : undefined;
const OLD: Record<string, string> = { PigZombie: 'zombified_piglin', LavaSlime: 'magma_cube', MushroomCow: 'mooshroom', Ozelot: 'ocelot', SnowMan: 'snow_golem', VillagerGolem: 'iron_golem', EntityHorse: 'horse', zombie_pigman: 'zombified_piglin' };
const modern = (id: string | undefined) => id && (OLD[id] ?? id.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase());
/** из файла: 1.18+ — SpawnData.entity, раньше — SpawnData.id, до 1.9 — EntityId; plain — NBT → простые числа */
export function readNest(raw: any, plain: (v: any) => any): Nest | null {
  const id = short(raw.id ?? raw.Id); if (!raw.SpawnData && !raw.SpawnPotentials && !raw.EntityId && !raw.spawn && !/^(mob_)?spawner$/i.test(id ?? '')) return null;
  const whole = (v: any) => { const d = plain(v ?? {}); return d.entity ? d : Object.keys(d).length ? { entity: d } : {}; }, o: Nest = {}, d = whole(raw.SpawnData), who = modern(short(d.entity?.id) ?? short(raw.spawn) ?? short(raw.EntityId));
  if (who) o.spawn = who; if (d.entity) { d.entity.id = 'minecraft:' + who; if (Object.keys(d.entity).length > 1 || Object.keys(d).length > 1) o.SpawnData = d; }
  if (Array.isArray(raw.SpawnPotentials) && raw.SpawnPotentials.length) { const l = plain(raw.SpawnPotentials).map((p: any) => ({ weight: Number(p.weight ?? p.Weight ?? 1), data: whole(p.data ?? p.Entity) })); for (const p of l) if (p.data.entity?.id) p.data.entity.id = 'minecraft:' + modern(short(p.data.entity.id)); if (l.length > 1 || JSON.stringify(l[0].data) !== JSON.stringify(o.SpawnData ?? { entity: { id: 'minecraft:' + who } })) o.SpawnPotentials = l; }
  for (const k in USUAL) if (raw[k] !== undefined && Number(raw[k]) !== USUAL[k as Num]) o[k as Num] = Number(raw[k]); return Object.keys(o).length ? o : null;
}
/** обратно в файл; tag — значение → NBT с типом */
export function nestNBT(d: Nest, tag: (v: any) => any[]): Record<string, any> | null {
  if (!d.spawn && !d.SpawnPotentials) return null; const o: Record<string, any> = {}; for (const k in USUAL) o[k] = [2, numOf(d, k as Num)];
  if (d.spawn) o.SpawnData = tag(d.SpawnData ?? { entity: { id: 'minecraft:' + d.spawn } }); if (d.SpawnPotentials) o.SpawnPotentials = tag(d.SpawnPotentials); return o;
}
/** яйцо призыва по рассаднику (setEntityId): меняется только вид */
export const setNest = (d: Nest | null | undefined, type: string): Nest => ({ ...d, spawn: type, ...(d?.SpawnData ? { SpawnData: { ...d.SpawnData, entity: { ...d.SpawnData.entity, id: 'minecraft:' + type } } } : {}) });

/** что даёт ядро: игрок ближе r от середины; случайное (в сверке — лентой); есть ли место от блоков; можно ли там (свет, опора) и нравится ли мобу; сколько таких рядом; свободно ли от сущностей и жидкости; родить; родился хоть один */
export type NestEnv = {
  near: (x: number, y: number, z: number, r: number) => boolean, dice: (x: number, y: number, z: number) => Dice, known: (type: string) => boolean, room: (type: string, at: number[]) => boolean, allowed: (type: string, at: number[], r: Dice, rules?: any) => boolean,
  crowd: (type: string, b: number[]) => number, fits: (type: string, at: number[], custom: boolean, /** во сколько раз крупнее обычного (слизень, детёныш) */ size?: number) => boolean, bring: (type: string, at: number[], yaw: number, tags: any, x: number, y: number, z: number) => void, sync: (x: number, y: number, z: number, wait: number) => void };
type Own = { wait: number };
export const spawner: Box = {
  load: (r, p): Own => ({ wait: numOf(r.env.data(p.k) as Nest | undefined, 'Delay') }), busy: () => true,
  data: (r, p, _s, _q, _hand) => { const o = r.entry(p.k)?.own as Own | undefined, d = r.env.data(p.k) as Nest | undefined; if (o && d?.Delay !== undefined) o.wait = d.Delay; },
  tick: (r, p, _s, h) => { // serverTick
    const env = r.env.nest, o = h.own as Own, d = r.env.data(p.k) as Nest | undefined; if (!env || !env.near(p.x + .5, p.y + .5, p.z + .5, numOf(d, 'RequiredPlayerRange'))) return;
    if (o.wait === -1) rest(r, p, o, d, env.dice(p.x, p.y, p.z)); if (o.wait > 0) { o.wait--; return; }
    const R = env.dice(p.x, p.y, p.z), type = d?.spawn, tags = d?.SpawnData?.entity, span = numOf(d, 'SpawnRange'); let some = false;
    for (let i = numOf(d, 'SpawnCount'); i > 0; i--) {
      if (!type || !env.known(type)) return rest(r, p, o, d, R); let at = Array.isArray(tags?.Pos) ? tags.Pos as number[] : null;
      if (!at) { const x = p.x + (R.double() - R.double()) * span + .5, y = p.y + R.int(3) - 1; at = [x, y, p.z + (R.double() - R.double()) * span + .5]; }
      if (!env.room(type, at) || !env.allowed(type, at, R, d?.SpawnData?.custom_spawn_rules)) continue;
      if (env.crowd(type, [p.x - span, p.y - span, p.z - span, p.x + 1 + span, p.y + 1 + span, p.z + 1 + span]) >= numOf(d, 'MaxNearbyEntities')) return rest(r, p, o, d, R);
      const yaw = Math.fround(R.float() * 360); if (!env.fits(type, at, !!d?.SpawnData?.custom_spawn_rules)) continue; env.bring(type, at, yaw, tags, p.x, p.y, p.z); some = true;
    }
    if (some) rest(r, p, o, d, R);
  },
};
/** delay: сколько ждать и кто следующий */
function rest(r: BlockEntities, p: { x: number, y: number, z: number, k: string }, o: Own, d: Nest | undefined, R: Dice) {
  const lo = numOf(d, 'MinSpawnDelay'), hi = numOf(d, 'MaxSpawnDelay'); o.wait = hi <= lo ? lo : lo + R.int(hi - lo);
  const l = d?.SpawnPotentials; if (l?.length) { let n = R.int(l.reduce((s, q) => s + q.weight, 0)); const q = l.find(q => (n -= q.weight) < 0)?.data, id = short(q?.entity?.id), { SpawnData: _, ...more } = d!; if (id && (id !== d!.spawn || d!.SpawnData)) r.env.setData(p.k, { ...more, spawn: id, ...(Object.keys(q.entity).length > 1 || Object.keys(q).length > 1 ? { SpawnData: q } : {}) } as any); }
  r.env.nest!.sync(p.x, p.y, p.z, lo);
}

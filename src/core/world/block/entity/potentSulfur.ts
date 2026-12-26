// Активная сера (PotentSulfurBlockEntity): из воды над ней идёт газ — кружится голова; над магмой спит, потом бьёт вверх и подбрасывает всё, что в струе. Сколько спать и бить, решает число мира и клетка
import { XoroRandom } from '../../../structure/random.ts';
import type { Container } from '../../containers.ts';
import { jet, reeks, vent } from '../../geyser.ts';
import { put, type Box, type Entry, type Part } from './box.ts';
import type { BlockEntities } from '../../blockEntities.ts';

/** что даёт ядро: число мира; живые в коробке — глаза и «закружилась голова»; свободен ли отрезок; подбросить всех в коробке, кто медленнее max */
export type GeyserEnv = { seed: () => bigint, living: (box: number[]) => { /** вид */ who: string, eye: number[], sick: () => void }[], clear: (a: number[], b: number[]) => boolean, launch: (box: number[], max: number) => void };
type Own = { wait: number, was: string };
const own = (h: Entry) => h.own as Own, stateOf = (s: string) => /potent_sulfur_state=(\w+)/.exec(s)?.[1] ?? 'dry', SALT = -904011478n;

/** газ — раз в полсекунды */
function gas(r: BlockEntities, p: Part) {
  const top = vent(r.env.get, p.x, p.y, p.z), e = r.env.geyser; if (top === null || !e) return;
  for (const o of e.living([p.x - 2.5, top, p.z - 2.5, p.x + 3.5, top + 1, p.z + 3.5])) if (reeks(r.env.get, p.x, top, p.z, o.eye, e.clear)) o.sick();
}
/** отсчёт — раз в секунду: чем глубже вода, тем дольше спит и бьёт */
function count(r: BlockEntities, p: Part, s: string, st: string, o: Own) {
  const top = vent(r.env.get, p.x, p.y, p.z); if (top === null) return;
  if (o.wait <= 0) { const deep = top - p.y - 1, d = new XoroRandom(BigInt.asIntN(64, (r.env.geyser?.seed() ?? 0n) ^ SALT)).positional().at(p.x, p.y, p.z); if (st === 'dormant') o.wait = 10 * (deep - 1) + 15 + d.int(16); else { d.long(); o.wait = deep - 1 + 1 + d.int(2); } }
  if (o.wait > 0) o.wait--; r.env.setData(p.k, { countdown: o.wait } as unknown as Container); if (o.wait === 0) r.env.place(p.x, p.y, p.z, put(s, 'potent_sulfur_state', st === 'dormant' ? 'erupting' : 'dormant'));
}
export const potentSulfur: Box = {
  load: (r, p): Own => ({ wait: (r.env.data(p.k) as { countdown?: number } | undefined)?.countdown ?? -1, was: '' }), busy: () => true,
  tick: (r, p, s, h) => {
    const o = own(h), st = stateOf(s), t = r.env.time(), dormant = st === 'dormant', on = st === 'erupting' || st === 'continuous'; if (dormant && o.was === 'wet') o.wait = -1; o.was = st;
    if (on) { const j = jet(r.env.get, p.x, p.y, p.z); if (j) r.env.geyser?.launch(j.box, j.max); }
    if ((dormant || st === 'erupting') && t % 20 === 0) count(r, p, s, st, o); if ((dormant || st === 'wet') && t % 10 === 0) gas(r, p); return true;
  },
};

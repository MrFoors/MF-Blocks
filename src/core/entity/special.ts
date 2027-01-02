// Особые появления (PhantomSpawner, PatrolSpawner, CatSpawner, VillageSiege, WanderingTraderSpawner; порядок — как в MinecraftServer.createLevels): фантомы к тем, кто три ночи не спал, патрули разбойников, кошки в деревне и хижине ведьмы, осада деревни зомби, странствующий торговец.
// Только одиночный мир. Кто где может стоять — natural.ts; сам торговец — npc/wanderingTrader.ts. Без браузера
import { f32 } from './base.ts';
import { at as hour } from '../world/day.ts';
import { mcos, msin } from '../mth.ts';
import { empty, leafless, may, placed, type Wild } from './natural.ts';

/** отсчёты; как в игре, не сохраняются — кроме rest: сколько тиков игрок не спал, и торговца: сколько до прихода и шанс из ста (WanderingTraderData) */
export type Odd = { ghost: number, gang: number, cat: number, rest: number, siege: Siege, trader: { tick: number, wait: number, odds: number } };
type Siege = { /** сегодня будет */ on: boolean, /** место уже искали */ set: boolean, left: number, wait: number, at: number[] };
export const calmNight = (): Siege => ({ on: false, set: false, left: 0, wait: 0, at: [0, 0, 0] });
export const odd = (rest = 0, [wait, odds] = [24000, 25]): Odd => ({ ghost: 0, gang: 0, cat: 0, rest, siege: calmNight(), trader: { tick: 1200, wait, odds } });
export type Strange = Wild & {
  /** правила игры: нет — всё как по умолчанию */ rule?: (id: string) => boolean,
  /** клетка игрока */ hero: () => number[] | null, /** сложность 0…3 и местная (getEffectiveDifficulty) */ diff: () => number, hard: () => number, /** часы мира; насколько темно небо (getSkyDarken) */ clock: () => number, dim: () => number,
  /** участков до деревни; занятых кроватей в 48 блоках; кошек в коробке вокруг клетки */ village: (c: number[]) => number, beds: (c: number[]) => number, cats: (c: number[], side: number) => number, /** в хижине ведьмы */ hut: (c: number[]) => boolean,
  /** поставить: chief — главарь патруля, keep — не пропадёт */ born: (type: 'phantom' | 'pillager' | 'cat' | 'zombie' | 'wandering_trader', at: number[], yaw: number, o?: { chief?: boolean, keep?: boolean, /** куда идёт торговец */ to?: number[] }) => void,
  /** колокол деревни не дальше 48 */ bell: (c: number[]) => number[] | null, /** пусто ли в коробке блоков */ free: (a: number[]) => boolean };
/** hasChunksAt: на 10 блоков вокруг всё загружено */
const loaded = (w: Strange, x: number, z: number) => { for (let cx = x - 10 >> 4; cx <= x + 10 >> 4; cx++) for (let cz = z - 10 >> 4; cz <= z + 10 >> 4; cz++) if (!w.live(cx, cz)) return false; return true; };
const day = (w: Strange) => w.dim() < 4;

export function phantoms(w: Strange, s: Odd) {
  const r = w.dice; if (--s.ghost > 0) return; s.ghost += (60 + r.int(60)) * 20; if (w.dim() < 5) return; const p = w.hero(); if (!p || p[1] < w.sea || w.spot(p).sky < 15) return;
  if (!(w.hard() > f32(r.float() * 3)) || r.int(Math.max(1, s.rest)) < 72000) return;
  const y = p[1] + 20 + r.int(15), x = p[0] - 10 + r.int(21), z = p[2] - 10 + r.int(21); if (!empty('phantom', w.get(x, y, z))) return;
  for (let i = 1 + r.int(w.diff() + 1); i > 0; i--) w.born('phantom', [x + .5, y, z + .5], 0);
}
/** с пятого дня; главарь — первый: ему негде встать — патруля нет */
export function patrol(w: Strange, s: Odd) {
  const r = w.dice; if (--s.gang > 0) return; s.gang += 12000 + r.int(1200); if (!day(w) || r.int(5)) return; const p = w.hero(); if (!p) return; r.int(1); if (w.village(p) <= 2) return;
  const off = () => (24 + r.int(24)) * (r.int(2) ? -1 : 1); let x = p[0] + off(), z = p[2] + off(); if (!loaded(w, x, z) || w.clock() < 120000 || w.biome(x, p[1], z) === 'mushroom_fields') return;
  for (let i = 0, n = Math.ceil(w.hard()) + 1; i < n; i++) {
    const y = leafless(w, x, z) + 1; if (empty('pillager', w.get(x, y, z)) && may('pillager', w, x, y, z, r)) w.born('pillager', [x, y, z], 0, { chief: !i }); else if (!i) return;
    x += r.int(5) - r.int(5); z += r.int(5) - r.int(5);
  }
}
export function cats(w: Strange, s: Odd) {
  const r = w.dice; if (--s.cat > 0) return; s.cat = 1200; const p = w.hero(); if (!p) return; r.int(1); const off = () => (8 + r.int(24)) * (r.int(2) ? -1 : 1), x = p[0] + off(), y = p[1], z = p[2] + off(), c = [x, y, z];
  if (!loaded(w, x, z) || !placed('cat', w.get, x, y, z)) return; const town = w.village(c) <= 2;
  if (town ? w.beds(c) > 4 && w.cats(c, 48) < 5 : w.hut(c) && !w.cats(c, 16)) w.born('cat', [x + .5, y, z + .5], 0, { keep: !town });
}
/** в полночь — один раз из десяти; двадцать зомби, по одному в три тика */
export function siege(w: Strange, s: Odd) {
  const r = w.dice, q = s.siege; if (day(w) || !w.diff() || w.rule?.('spawn_monsters') === false) { if (q.on || q.set) s.siege = calmNight(); return; } if (hour(w.clock()) === 18000) q.on = r.int(10) === 0; if (!q.on) return;
  const spot = () => { // findRandomSpawnPos
    for (let i = 0; i < 10; i++) { const x = q.at[0] + r.int(16) - 8, z = q.at[2] + r.int(16) - 8, y = w.top(x, z) + 1; if (w.village([x, y, z]) <= 1 && may('zombie', w, x, y, z, r)) return [x + .5, y, z + .5]; } return null; };
  if (!q.set) {
    const p = w.hero(); if (!p || w.village(p) > 1 || w.biome(p[0], p[1], p[2]) === 'mushroom_fields') return; q.set = true;
    for (let i = 0; i < 10; i++) { const a = f32(r.float() * f32(Math.PI * 2)); q.at = [p[0] + Math.floor(f32(mcos(a) * 32)), p[1], p[2] + Math.floor(f32(msin(a) * 32))]; if (spot()) { q.wait = 0; q.left = 20; break; } }
  }
  if (q.wait > 0) q.wait--; else { q.wait = 2; if (q.left > 0) { const at = spot(); if (at) w.born('zombie', at, f32(r.float() * 360)); q.left--; } else q.on = false; }
}
/** раз в день — жребий: 25, 50, 75 из ста, и ещё один из десяти; приходит в 48 блоках от колокола, нет его — от игрока, с двумя ламами */
export function peddler(w: Strange, s: Odd) {
  const r = w.dice, q = s.trader; if (--q.tick > 0) return; q.tick = 1200; if ((q.wait -= 1200) > 0) return; q.wait = 24000; const odds = q.odds; q.odds = Math.min(75, odds + 25); if (r.int(100) > odds) return;
  const p = w.hero(); if (!p) { q.odds = 25; return; } if (r.int(10)) return; const to = w.bell(p) ?? p;
  for (let i = 0; i < 10; i++) { const x = to[0] + r.int(96) - 48, z = to[2] + r.int(96) - 48, y = leafless(w, x, z) + 1; if (!w.live(x >> 4, z >> 4) || !placed('wandering_trader', w.get, x, y, z)) continue;
    if (w.free([x, y, z, x + 2, y + 3, z + 2])) { w.born('wandering_trader', [x + .5, y, z + .5], f32(r.float() * 360), { to }); q.odds = 25; } return; }
}
/** один тик (tickCustomSpawners); asleep — лежит или мёртв: бессонница заново */
export function strange(w: Strange, s: Odd, asleep: boolean) { s.rest = asleep ? 0 : s.rest + 1; if (w.diff()) { if (w.rule?.('spawn_phantoms') !== false) phantoms(w, s); if (w.rule?.('spawn_patrols') !== false) patrol(w, s); } cats(w, s); siege(w, s); if (w.rule?.('spawn_wandering_traders') !== false) peddler(w, s); }

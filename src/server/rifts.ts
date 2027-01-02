// Врата Края (EndGatewayBlock, TheEndGatewayBlockEntity): главный остров ↔ дальние. Куда ведут — в записи боя (Fight.rifts); искать дальний остров умеет только поток земли — спрашиваем страницу
import { portal } from '../core/structure/endIsland.ts';
import { tallest, type Rift } from '../core/worldgen/rift.ts';
import type { Fight } from '../core/entity/monster/dragonFight.ts';
type Pos = [number, number, number]; const key = (p: number[]) => p.join();
/** ways — врата → клетка, у которой выйти; todo — вторые врата, чей кусок ещё не загружен */
export type Ways = { ways: Record<string, number[]>, todo: (Rift & { back: number[] })[] };
type Env = {
  fight: () => Fight | null, time: () => number, get: (x: number, y: number, z: number) => string | null | undefined, put: (x: number, y: number, z: number, s: string) => void, awake: (x: number, z: number) => boolean,
  /** найти дальний остров: ответ — found() */ ask: (at: number[]) => void, /** игрок — туда, где пока нет земли; потом — на место */ go: (to: number[]) => void, land: (pos: number[], dmg?: number) => void, /** луч над вратами */ flare: (at: number[], born: boolean) => void };
/** врата у дальних островов, созданные с землёй, ведут к площадке прибытия (END_GATEWAY_RETURN) */ const HOME = [100, 50, 0], born = (p: number[]) => Math.hypot(p[0], p[2]) > 500;

export class Rifts {
  private env: Env; private cool = new Map<string, number>(); private asked: number[] | null = null; /** игрок ждёт, пока найдут дорогу от этих врат */ private from: { at: number[], dmg?: number } | null = null; /** и пока загрузится земля */ private to: { at: number[], dmg?: number } | null = null;
  constructor(env: Env) { this.env = env; }
  clear() { this.cool.clear(); this.asked = this.from = this.to = null; }
  private get st(): Ways | null { const f = this.env.fight(); return f && (f.rifts ??= { ways: {}, todo: [] }); }
  /** дорога от врат; null — ещё не искали */ way(at: number[]) { return this.st?.ways[key(at)] ?? (born(at) ? HOME : null); }
  /** вошли: после каждого прохода врата закрыты две секунды. Дороги нет — искать */
  enter(at: number[]): number[] | null {
    const t = this.env.time(); if (!this.st || (this.cool.get(key(at)) ?? 0) > t) return null; const w = this.way(at); if (!w) { if (!this.asked) { this.asked = at; this.env.ask(at); } return null; }
    this.cool.set(key(at), t + 40); this.env.flare(at, false); return w;
  }
  /** игрок вошёл сам (или его жемчуг) */
  player(at: number[], dmg?: number) { if (this.to) return; const w = this.enter(at); if (w) { this.from = null; this.to = { at: w, dmg }; this.env.go(w); } else if (this.asked && key(this.asked) === key(at)) this.from = { at, dmg }; }
  found(at: number[], r: Rift | null) {
    this.asked = null; const from = this.from, st = this.st; this.from = null; if (!r || !st) return; st.ways[key(at)] = r.exit; st.ways[key(r.exit)] = [...at]; st.todo.push({ ...r, back: [...at] }); if (from) this.player(from.at, from.dmg);
  }
  /** где встать у врат (findExitPosition): самый высокий блок рядом, но не сами врата */
  spot(w: number[]): Pos { if (w === HOME || key(w) === key(HOME)) return [100.5, 50, .5]; const p = tallest(this.env.get, [w[0], w[1] + 2, w[2]], 5, false); return [p[0] + .5, p[1] + 1, p[2] + .5]; }
  tick() {
    const st = this.st; if (!st) return; if (st.todo.length) st.todo = st.todo.filter(r => { if (!this.env.awake(r.exit[0], r.exit[2])) return true; for (const c of r.cells) this.env.put(...c); portal(r.exit, this.env.put); this.env.flare(r.exit, true); return false; });
    const to = this.to; if (to && this.env.awake(to.at[0], to.at[2])) { this.to = null; this.env.land(this.spot(to.at), to.dmg); }
  }
}

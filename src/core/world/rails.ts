// Рельсы: как они соединяются при постановке — RailState игры (своими словами).
// Поставили рельс — он смотрит на соседей (на том же уровне, выше и ниже), выбирает форму (прямо, поворот, подъём),
// и соседние рельсы, у которых есть свободный конец, поворачиваются к нему.
import { parse, str } from './blocks.ts';

const RAIL = /^(rail|powered_rail|detector_rail|activator_rail)$/;
type Get = (x: number, y: number, z: number) => string | undefined;
type Set = (x: number, y: number, z: number, s: string) => void;
type P3 = [number, number, number];

export const isRail = (s: string | undefined) => !!s && RAIL.test(parse(s).name);

/** концы рельса формы sh в клетке p (RailState.updateConnections) */
function ends(p: P3, sh: string): P3[] {
  const [x, y, z] = p, N: P3 = [x, y, z - 1], S: P3 = [x, y, z + 1], W: P3 = [x - 1, y, z], E: P3 = [x + 1, y, z], up = (q: P3): P3 => [q[0], q[1] + 1, q[2]];
  switch (sh) {
    case 'north_south': return [N, S]; case 'east_west': return [W, E];
    case 'ascending_east': return [W, up(E)]; case 'ascending_west': return [up(W), E];
    case 'ascending_north': return [up(N), S]; case 'ascending_south': return [N, up(S)];
    case 'south_east': return [E, S]; case 'south_west': return [W, S]; case 'north_west': return [W, N]; case 'north_east': return [E, N];
  }
  return [];
}

class Rail {
  st: string; name: string; straight: boolean; con: P3[]; private get: Get; private set: Set; p: P3;
  constructor(get: Get, set: Set, p: P3, st: string) { this.get = get; this.set = set; this.p = p; this.st = st; this.name = parse(st).name; this.straight = this.name !== 'rail'; this.con = ends(p, parse(st).props.shape); }
  private rail(q: P3): Rail | null { // getRail: в клетке, выше или ниже
    for (const dy of [0, 1, -1]) { const s = this.get(q[0], q[1] + dy, q[2]); if (isRail(s)) return new Rail(this.get, this.set, [q[0], q[1] + dy, q[2]], s!); }
    return null;
  }
  private has(q: P3) { return this.con.some(c => c[0] === q[0] && c[2] === q[2]); } // hasConnection: по x и z
  private connectsTo(r: Rail) { return this.has(r.p); }
  soft() { // removeSoftConnections: оставить концы, где сосед смотрит в ответ
    for (let i = 0; i < this.con.length; i++) { const r = this.rail(this.con[i]); if (r && r.connectsTo(this)) this.con[i] = r.p; else this.con.splice(i--, 1); }
  }
  private canConnectTo(r: Rail) { return this.connectsTo(r) || this.con.length !== 2; }
  private isRailAt(x: number, y: number, z: number) { return isRail(this.get(x, y, z)); }
  private slope(sh: string | null) { // подъём, если рельс выше по линии
    const [x, y, z] = this.p;
    if (sh === 'north_south') { if (this.isRailAt(x, y + 1, z - 1)) sh = 'ascending_north'; if (this.isRailAt(x, y + 1, z + 1)) sh = 'ascending_south'; }
    if (sh === 'east_west') { if (this.isRailAt(x + 1, y + 1, z)) sh = 'ascending_east'; if (this.isRailAt(x - 1, y + 1, z)) sh = 'ascending_west'; }
    return sh;
  }
  private put(sh: string) { this.st = str(this.name, { ...parse(this.st).props, shape: sh }); this.set(this.p[0], this.p[1], this.p[2], this.st); }
  private connectTo(r: Rail) { // RailState.connectTo
    this.con.push(r.p);
    const [x, y, z] = this.p, n = this.has([x, y, z - 1]), s = this.has([x, y, z + 1]), w = this.has([x - 1, y, z]), e = this.has([x + 1, y, z]);
    let sh: string | null = null;
    if (n || s) sh = 'north_south'; if (w || e) sh = 'east_west';
    if (!this.straight) { if (s && e && !n && !w) sh = 'south_east'; if (s && w && !n && !e) sh = 'south_west'; if (n && w && !s && !e) sh = 'north_west'; if (n && e && !s && !w) sh = 'north_east'; }
    this.put(this.slope(sh) ?? 'north_south');
  }
  /** countPotentialConnections: с скольких сторон есть рельс */
  sides() { const [x, y, z] = this.p; return ([[x, y, z - 1], [x, y, z + 1], [x - 1, y, z], [x + 1, y, z]] as P3[]).filter(q => this.rail(q)).length; }
  private neighbor(q: P3) { const r = this.rail(q); if (!r) return false; r.soft(); return r.canConnectTo(this); } // hasNeighborRail
  /** RailState.place: форма по соседям; first — только что поставлен (соседи поворачиваются к нему всегда) */
  place(signal: boolean, first: boolean, def: string) {
    const [x, y, z] = this.p, n = this.neighbor([x, y, z - 1]), s = this.neighbor([x, y, z + 1]), w = this.neighbor([x - 1, y, z]), e = this.neighbor([x + 1, y, z]);
    const ns = n || s, ew = w || e; let sh: string | null = null;
    if (ns && !ew) sh = 'north_south'; if (ew && !ns) sh = 'east_west';
    if (!this.straight) { if (s && e && !n && !w) sh = 'south_east'; if (s && w && !n && !e) sh = 'south_west'; if (n && w && !s && !e) sh = 'north_west'; if (n && e && !s && !w) sh = 'north_east'; }
    if (sh === null) {
      sh = ns && ew ? def : ns ? 'north_south' : ew ? 'east_west' : null;
      if (!this.straight) {
        if (signal) { if (s && e) sh = 'south_east'; if (s && w) sh = 'south_west'; if (n && e) sh = 'north_east'; if (n && w) sh = 'north_west'; }
        else { if (n && w) sh = 'north_west'; if (n && e) sh = 'north_east'; if (s && w) sh = 'south_west'; if (s && e) sh = 'south_east'; }
      }
    }
    sh = this.slope(sh) ?? def;
    this.con = ends(this.p, sh);
    const ns2 = str(this.name, { ...parse(this.st).props, shape: sh });
    if (first || this.get(x, y, z) !== ns2) {
      this.st = ns2; this.set(x, y, z, ns2);
      for (const c of [...this.con]) { const r = this.rail(c); if (r) { r.soft(); if (r.canConnectTo(this)) r.connectTo(this); } }
    }
  }
}

/** рельс в клетке p только что поставлен (BaseRailBlock.onPlace → updateDir): выбрать форму и повернуть соседей */
/** RailState.getConnections: соседние рельсы, соединённые с этим (после removeSoftConnections) */
export function railLinks(get: Get, p: P3, st: string): P3[] { const r = new Rail(get, () => { }, p, st); r.soft(); return r.con; }
export function placeRail(get: Get, set: Set, p: P3, signal = false) {
  const s = get(p[0], p[1], p[2]); if (!isRail(s)) return;
  new Rail(get, set, p, s!).place(signal, true, parse(s!).props.shape);
}
/** развилка (рельсы ровно с трёх сторон): форма заново по сигналу (RailBlock.updateState → updateDir, first = false) */
export function switchRail(get: Get, set: Set, p: P3, signal: boolean) {
  const s = get(p[0], p[1], p[2])!, r = new Rail(get, set, p, s); if (r.sides() === 3) r.place(signal, false, parse(s).props.shape);
}

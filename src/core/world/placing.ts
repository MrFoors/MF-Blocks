// Постановка по соседям (getStateForPlacement): петля двери, листва, лианы, лишайник, капельник. То, что видно по одному взгляду, — в blocks.ts (place)
import { brew } from './geyser.ts';
import { DIR, OPP, dirOf, parse, str } from './blocks.ts';
import { FLAG, info } from './game.ts';
import { distance } from './leaves.ts';
import { MULTIFACE, SPIKE, attaches, reach, spike, spikeHolds, survives } from './support.ts';

export type Cells = [number, number, number, string][];
type Near = (dx: number, dy: number, dz: number) => string | undefined;
/** нажатие: грань, взгляд; hit — где нажали в клетке, куда ставим (x, z от 0 до 1); inside — ставим в саму нажатую клетку (она уступила место); sneak — присел */
export type Tap = { normal: number[], look: number[], hit?: number[], inside?: boolean, sneak?: boolean };

const LEFT: Record<string, string> = { north: 'west', west: 'south', south: 'east', east: 'north' }, at = (nb: Near, d: string, up = 0) => nb((DIR as any)[d][0], (DIR as any)[d][1] + up, (DIR as any)[d][2]);
/** Direction.orderedByNearest: куда смотрит сильнее; getNearestLookingDirections: первой — та сторона, по которой нажали */
export function nearest(c: Tap): string[] {
  const [x, y, z] = c.look, X = x > 0 ? 'east' : 'west', Y = y > 0 ? 'up' : 'down', Z = z > 0 ? 'south' : 'north', a = Math.abs(x), b = Math.abs(y), d = Math.abs(z);
  const three = a > d ? b > a ? [Y, X, Z] : d > b ? [X, Z, Y] : [X, Y, Z] : b > d ? [Y, Z, X] : a > b ? [Z, X, Y] : [Z, Y, X], all = [...three, ...three.map(q => (OPP as any)[q]).reverse()];
  if (c.inside) return all; const face = (OPP as any)[dirOf(c.normal)]; return [face, ...all.filter(q => q !== face)];
}
/** DoorBlock.getHinge: к стене или к соседней двери — чтобы вышла двойная; иначе — по тому, на какую половину нажали */
function hinge(facing: string, c: Tap, nb: Near) {
  const l = LEFT[facing], r = (OPP as any)[l], full = (s?: string) => s && (info(s)?.flags ?? 0) & FLAG.collisionFull ? 1 : 0, door = (s?: string) => !!s && /^minecraft:[a-z_]+_door\[/.test(s) && /half=lower/.test(s);
  const balance = full(at(nb, r)) + full(at(nb, r, 1)) - full(at(nb, l)) - full(at(nb, l, 1)), dl = door(at(nb, l)), dr = door(at(nb, r));
  if (dl && !dr || balance > 0) return 'right'; if (dr && !dl || balance < 0) return 'left';
  const [sx, , sz] = (DIR as any)[facing], [x, z] = c.hit ?? [.5, .5]; return sx < 0 && z < .5 || sx > 0 && z > .5 || sz < 0 && x > .5 || sz > 0 && x < .5 ? 'right' : 'left';
}
/** клетки из place — по соседям; null — здесь не ставится */
export function fit(list: Cells, c: Tap, nb: Near, y: number): Cells | null {
  const { name, props } = parse(list[0][3]), one = (p: Record<string, string>): Cells => [[...list[0].slice(0, 3), str(name, p)] as Cells[0]], own = nb(0, 0, 0), was = own && parse(own).name === name ? parse(own).props : null;
  if (/_door$/.test(name)) { const h = hinge(props.facing, c, nb); return list.map(([a, b, d, s]) => [a, b, d, s.replace(/hinge=\w+/, 'hinge=' + h)]); }
  if (name === 'potent_sulfur') return one(parse(brew(str(name, props), at(nb, 'up'), at(nb, 'down'))).props);
  if (/_leaves$/.test(name)) return one({ ...props, distance: distance(nb) });
  if (name === 'vine') { // VineBlock: держится и за такую же лиану сверху
    const over = at(nb, 'up'), up = over && parse(over).name === name ? parse(over).props : null, d = nearest(c).find(d => d !== 'down' && was?.[d] !== 'true' && (attaches(at(nb, d), (OPP as any)[d]) || d !== 'up' && up?.[d] === 'true'));
    return d ? one({ ...(was ?? props), [d]: 'true' }) : null;
  }
  if (name === 'bell') { // BellBlock: на пол, под потолок, к стене (между двух стен — за обе); к стене не вышло — на пол или потолок
    const n = dirOf(c.normal), ok = (p: Record<string, string>) => survives(str(name, p), nb, y) ? one(p) : null; if (n === 'up' || n === 'down') return ok({ ...props, attachment: n === 'down' ? 'ceiling' : 'floor', facing: (OPP as any)[props.facing] });
    const f = (OPP as any)[n] as string, both = attaches(at(nb, f), n) && attaches(at(nb, n), f); return ok({ ...props, facing: f, attachment: both ? 'double_wall' : 'single_wall' }) ?? ok({ ...props, facing: f, attachment: y === 0 || attaches(at(nb, 'down'), 'up') ? 'floor' : 'ceiling' });
  }
  if (name === 'cocoa' || name === 'shelf_mushroom') { for (const d of nearest(c)) if (d !== 'up' && d !== 'down') { const p = { ...props, facing: name === 'cocoa' ? d : (OPP as any)[d] }; if (survives(str(name, p), nb, y)) return one(p); } return null; }
  if (name === 'scaffolding') { const n = y === 0 ? 0 : reach(nb); return n > 6 ? null : one({ ...props, distance: String(n), bottom: String(n > 0 && !/^minecraft:scaffolding/.test(at(nb, 'down') ?? '')) }); }
  if (/^(dirt_path|farmland)$/.test(name)) { const s = at(nb, 'up'); if (s && (info(s)?.flags ?? 0) & FLAG.solid && !/_fence_gate\[/.test(s)) return [[list[0][0], list[0][1], list[0][2], 'minecraft:dirt']]; } // под блоком — сразу земля
  if (MULTIFACE.test(name)) { const d = nearest(c).find(d => was?.[d] !== 'true' && (d === 'down' && y === 0 || attaches(at(nb, d), (OPP as any)[d]))); return d ? one({ ...(was ?? props), [d]: 'true' }) : null; }
  if (SPIKE.test(name)) { // SpeleothemBlock.calculateTipDirection: смотришь вниз — остриём вверх; не держится — наоборот
    const first = c.look[1] > 0 ? 'down' : 'up', tip = [first, (OPP as any)[first]].find(d => spikeHolds(name, d, nb, y)); if (!tip) return null;
    return one({ ...props, vertical_direction: tip, thickness: spike(name, tip, nb, !c.sneak) });
  }
  return list;
}

// Блок: на что он откликается (Block, BlockBehaviour). Каждый блок — в своём файле, список — list.ts. Мир, очередь оповещений, тики и блоки в пути —
// ../redstone.ts (движок); здесь — крючки и общее: стороны, кто проводит сигнал
import { parse } from '../blocks.ts';
import type { Redstone } from '../redstone.ts';

export type Dir = 'down' | 'up' | 'north' | 'south' | 'west' | 'east';
export const D: Record<Dir, number[]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
export const OPP: Record<Dir, Dir> = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
export const DIRS: Dir[] = ['down', 'up', 'north', 'south', 'west', 'east']; // Direction.values()
export const HORIZ: Dir[] = ['north', 'east', 'south', 'west']; // Direction.Plane.HORIZONTAL
export const AXIS: Record<Dir, string> = { down: 'y', up: 'y', north: 'z', south: 'z', west: 'x', east: 'x' };
export const CW: Record<string, Dir> = { north: 'east', east: 'south', south: 'west', west: 'north' }, CCW: Record<string, Dir> = { north: 'west', west: 'south', south: 'east', east: 'north' };
export const K = (x: number, y: number, z: number) => x + ',' + y + ',' + z, P = (k: string) => k.split(',').map(Number);

/** состояние, разобранное один раз: имя, свойства, блок */
export type Info = { n: string, p: Record<string, string>, b: Block };
export type At<R = void> = (r: Redstone, x: number, y: number, z: number, i: Info, k: string) => R;
type Signal = (r: Redstone, i: Info, k: string, dir: Dir) => number;
type Change = (r: Redstone, x: number, y: number, z: number, i: Info, k: string, /** состояние */ s: string, /** что было до правки */ pre?: Map<string, string | null>) => void;
export type Block = {
  // ─── сигнал (SignalGetter) ───
  /** getSignal: сила, которую блок даёт тому, кто смотрит на него в направлении dir */ signal?: Signal, /** getDirectSignal: сильный — заряжает блок, на который смотрит */ direct?: Signal,
  /** даёт сигнал и сбоку — повторителю, компаратору (isSignalSource) */ side?: boolean, /** повторитель, компаратор (DiodeBlock) */ diode?: boolean,
  // ─── мир ───
  /** сосед сменился (neighborChanged) */ changed?: At, /** запланированный тик */ tick?: At, /** событие блока (triggerEvent) */ event?: (r: Redstone, k: string, i: Info, type: number) => void,
  /** сменил состояние сам — кто узнаёт (флаги setBlock и onPlace); true — формы уже разосланы. Нет — 6 соседей и компараторы */ notify?: At<boolean | void>,
  /** сменился сосед со стороны d (updateShape) */ shaped?: (r: Redstone, x: number, y: number, z: number, i: Info, k: string, d: Dir, s: string) => void,
  // ─── правка снаружи (игрок, вода, поршень сломал) ───
  /** поставили (onPlace), убрали (affectNeighborsAfterRemoval) — до оповещения 6 соседей */ placed?: Change, removed?: Change,
  /** поставили или нажали — раньше всех оповещений: запланировать своё */ arrive?: At,
  /** нажали: тот же блок в другом состоянии; true — дальше обычные оповещения не нужны */ clicked?: At<boolean | void>, /** нажали, а оповещать никого не надо — всё сам */ switched?: At,
  /** щёлкнули — сменились связи (updatesOnShapeChange); was — какие были */ relinked?: (r: Redstone, x: number, y: number, z: number, i: Info, was: Info) => void,
  /** поставили — сам на сигнал не смотрит, пока рядом что-нибудь не сменится */ numb?: boolean, /** поставил игрок (setPlacedBy) */ seated?: At,
  // ─── поршень ───
  /** клетку занял движущийся блок (setBlock «сдвинут поршнем») */ pushed?: At, /** приехал на место; true — встал сам */ landed?: At<boolean | void>,
  // ─── прочее ───
  /** число для компаратора (getAnalogOutputSignal); f — куда он смотрит */ analog?: (r: Redstone, x: number, y: number, z: number, i: Info, s: string, f?: Dir) => number,
  /** сущность внутри (entityInside); standing — стоит сверху */ inside?: (r: Redstone, x: number, y: number, z: number, i: Info, k: string, standing: boolean) => void,
  /** попал снаряд (onProjectileHit): face — 0…5 (−x +x −y +y −z +z), pt — точка */ hit?: (r: Redstone, x: number, y: number, z: number, i: Info, k: string, face: number, pt: number[], arrow: boolean) => void,
};

// не проводят сигнал, хоть и целые (Blocks: isRedstoneConductor(never)); проводят, хоть и не целые (always)
const NEVER = /_leaves$|^(glass|tinted_glass|ice|frosted_ice|glowstone|sea_lantern|beacon|observer|tnt|redstone_block|scaffolding|pointed_dripstone|powder_snow|bamboo|chorus_flower|firefly_bush|moving_piston|piston|sticky_piston|sulfur_spike)$|_stained_glass$|(^|_)copper_bulb$|(^|_)copper_grate$/;
const ALWAYS = /^(mud|soul_sand)$/;
/** isRedstoneConductor; full — целая ли форма столкновения (isCollisionShapeFullBlock) */
export const conductorOf = (s: string | undefined, full: (s: string) => boolean) => { if (!s) return false; const n = parse(s).name; return !NEVER.test(n) && (ALWAYS.test(n) || full(s)); };
/** источники сигнала (isSignalSource): к ним тянется провод, на них смотрит развилка рельсов */
export const SOURCE = /^(redstone_wire|redstone_torch|redstone_wall_torch|lever|[a-z_]+_button|[a-z_]+_pressure_plate|redstone_block|comparator|repeater|observer|target|daylight_detector|tripwire_hook|trapped_chest|detector_rail|lightning_rod|(waxed_)?((exposed|weathered|oxidized)_)?lightning_rod|lectern|jukebox|sculk_sensor|calibrated_sculk_sensor)$/;
/** сменил состояние флагом 2: соседи не узнают (видит наблюдатель) */
export const quiet = () => {};
/** соседи каждой из шести клеток рядом */
export const around: At = (r, x, y, z) => { for (const d of DIRS) r.multi(x + D[d][0], y + D[d][1], z + D[d][2]); };
/** клетка со стороны d */
export const next = (x: number, y: number, z: number, d: Dir, n = 1) => [x + D[d][0] * n, y + D[d][1] * n, z + D[d][2] * n] as [number, number, number];

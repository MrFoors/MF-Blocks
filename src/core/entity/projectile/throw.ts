// Чем одно брошенное отличается от другого (полёт — throwable.ts)
import { f32, type Ent } from '../base.ts';
import type { Brew } from '../../world/potion.ts';
import type { Owned, Shots } from './projectile.ts';

export type Thrown = Ent & { kind: 'bottle', wet: boolean, what: string, /** remainingFireTicks: > 0 — горит */ fire: number, /** вихрь уже отразил */ off?: number, /** синий череп */ blue?: boolean, /** зелье: что внутри (без цвета — дыхание дракона); доля от времени (potion_duration_scale) */ brew?: Omit<Brew, 'color'> & { color?: number }, long?: number } & Owned;
export type Throw = {
  /** тяжесть за тик; сила броска рукой, на сколько градусов выше взгляда */ gravity: number, power: number, lift?: number,
  /** из раздатчика: разброс и сила (ProjectileItem.DispenseConfig) */ spread: number, jet: number,
  /** попав в сущность, задевает её (урон 0 — вагонетка вздрагивает) */ taps?: boolean, /** урон; горит сам и поджигает; скорость за тик — своя (огненный шар) */ dmg?: number, burns?: boolean, speed?: (e: Thrown, k?: number) => void, /** …а меняется после шага (плевок); в воде и в блоке пропадает */ late?: (e: Thrown) => void,
  /** из раздатчика — на столько от центра (0.7), и не выше; бросок рукой — точно из глаз; отбить можно не сразу */ reach?: number, brow?: boolean, tough?: boolean,
  /** попал (onHit): from — где был в начале тика, at — точка, out — наружу: грань блока или направление; потом исчезает */ hit?: (w: Shots, e: Thrown, from: number[], at: number[], out: number | number[], /** в кого */ t?: Ent) => void,
};
/** снежок и яйцо: обычный бросок */
export const plain: Throw = { gravity: .03, power: f32(1.5), spread: 6, jet: f32(1.1), taps: true };

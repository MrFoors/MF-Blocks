// Поза для каждого занятия (Use): новый предмет — новый файл и строчка здесь
import type { Busy, ItemPose, Use } from './pose.ts';
import { bow } from './bow.ts';
import { brush } from './brush.ts';
import { crossbow, loaded } from './crossbow.ts';
import { fishingRod } from './fishingRod.ts';
import { food } from './food.ts';
import { goatHorn } from './goatHorn.ts';
import { shield } from './shield.ts';
import { spear } from './spear.ts';
import { spyglass } from './spyglass.ts';
import { trident } from './trident.ts';

const POSES: Record<Busy['kind'], ItemPose> = { bow, crossbow, loaded, trident, spear, shield, eat: food, cast: fishingRod, spyglass, horn: goatHorn, bundle: {}, brush };
export const poseOf = (u: Use): ItemPose | null => u ? POSES[u.kind] : null;
/** какая модель сейчас */
export const useModel = (u: Use): string | undefined => poseOf(u)?.model?.(u);
/** все модели предмета, пока им заняты, — загрузить заранее */
export const useModels = (n: string): string[] => ({ bow, trident, shield, fishing_rod: fishingRod, goat_horn: goatHorn } as Record<string, ItemPose>)[n]?.models ?? (n === 'crossbow' ? [...crossbow.models!, ...loaded.models!] : []);

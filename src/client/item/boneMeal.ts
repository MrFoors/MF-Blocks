// Костная мука (BoneMealItem): растения подрастают
import { boneMeal as grow } from '../../editor/edit.ts';
import { spend } from '../inv.ts';
import type { Item } from './item.ts';

export const boneMeal: Item = { place: h => { if (h.key) { grow(h.key); spend(); } } };

// Книга с пером и подписанная (WritableBookItem, WrittenBookItem): ПКМ — открыть. ponytail: из левой руки не открывается
import { usedNow } from '../inv.ts';
import { handBook } from '../ui/pages.ts';
import type { Item } from './item.ts';

export const book: Item = { once: true, use: () => { usedNow(); handBook(); return true; }, place: handBook };

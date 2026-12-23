// Жемчуг Края (ThrownEnderpearl): переносит хозяина туда, где был в начале тика, — не в блок
import { plain, type Throw } from './throw.ts';

export const ender_pearl: Throw = { ...plain, hit: (w, _e, from) => w.env.teleport?.(from[0], from[1], from[2]) };

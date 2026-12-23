// Трезубец (ThrownTrident): летит как стрела (arrow.ts), ранит одного и падает рядом
import type { Ent } from '../base.ts';
import type { Arrow } from './arrow.ts';
import type { Shots } from './projectile.ts';

/** onHitEntity: урон 8, отскок REVERSE × (0.02, 0.2, 0.02) */
export function stab(w: Shots, e: Arrow, t: Ent) { e.dealt = true; w.env.sound?.(e, 'item.trident.hit', 1, 1); w.env.hitEntity?.(e, t, 8); e.vx *= -.01; e.vy *= -.1; e.vz *= -.01; }

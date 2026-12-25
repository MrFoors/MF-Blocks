// Соты (HoneycombItem): вощат медь. ponytail: табличку — когда её можно будет править, медного голема — вместе с ним
import { P } from '../../editor/edit.ts';
import { waxParticles } from '../../render/particles.ts';
import { spend } from '../inv.ts';
import type { Item } from './item.ts';
import { turn } from './tool.ts';

export const honeycomb: Item = { place: h => { if (turn(h)) { const [x, y, z] = P(h.key!); waxParticles(x, y, z); spend(); } } };

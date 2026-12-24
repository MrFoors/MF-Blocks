// Оцелот (OcelotRenderer): двигается как кошка
import type { MobLook } from '../view.ts';
import { cat } from './cat.ts';

export const ocelot: MobLook = { layers: v => { const b = v.baby ? '_baby' : ''; return [{ m: 'ocelot' + b, t: 'cat/ocelot' + b }]; }, pose: cat.pose };

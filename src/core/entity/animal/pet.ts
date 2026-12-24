// Общее у приручённых (TamableAnimal): волк и кошка
import type { Mob } from '../mob.ts';
import type { Brain } from '../ai/brain.ts';

/** имя голоса: у детёныша — свой, у взрослого — по разновидности */
export const petVoice = (e: Mob) => e.age < 0 ? 'baby_' + e.type : e.type + (e.voiced ? '_' + e.voiced : '');
/** для показа: окрас:ошейник:здоровье (по нему хвост волка) */
export const petCoat = (e: Mob) => `${e.skin ?? ''}:${e.tame ? e.color + ':' + Math.ceil(e.hp) : ''}`;
/** корм подойдёт для любви или роста — тогда не сажать, а кормить */
export const hungry = (e: Mob) => e.age < 0 || e.age === 0 && e.love <= 0;
/** кошка и оцелот: по скорости — бежит (1.33) или крадётся (0.6); ответ — крадётся ли */
export const prowls = (b: Brain) => { const v = b.op === 'move' ? b.wantSpeed : 0; b.sprint = v === 1.33; return v === .6; };

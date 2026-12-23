// Все виды мобов: новый моб — новый файл и строчка здесь
import { f32 } from './base.ts';
import type { Kind, Mob } from './mob.ts';
import { cat } from './animal/cat.ts';
import { chicken } from './animal/chicken.ts';
import { cow } from './animal/cow.ts';
import { donkey, horse, mule } from './animal/horse.ts';
import { mooshroom } from './animal/mooshroom.ts';
import { pig } from './animal/pig.ts';
import { sheep } from './animal/sheep.ts';
import { wolf } from './animal/wolf.ts';
import { cave_spider, spider } from './monster/spider.ts';
import { creeper } from './monster/creeper.ts';
import { enderman } from './monster/enderman.ts';
import { endermite } from './monster/endermite.ts';
import { bogged, parched, skeleton, stray } from './monster/skeleton.ts';
import { silverfish } from './monster/silverfish.ts';
import { husk, zombie } from './monster/zombie.ts';
import { villager } from './npc/villager.ts';

export const MOBS: Record<string, Kind> = { cow, pig, sheep, chicken, mooshroom, wolf, cat, zombie, husk, skeleton, stray, bogged, parched, creeper, spider, cave_spider, enderman, silverfish, endermite, horse, donkey, mule, villager };
/** размер сейчас: у детёныша — свой */
export const bodyOf = (type: string, baby: boolean) => { const m = MOBS[type], b = baby && m.baby; return b ? { w: b[0], h: b[1], eye: b[2] } : { w: m.w, h: m.h, eye: m.eye }; };
export const eyeH = (e: Mob) => f32(e.bed ? .2 : bodyOf(e.type, e.age < 0).eye);

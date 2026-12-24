// Все виды мобов: новый моб — новый файл и строчка здесь
import { f32 } from './base.ts';
import type { Kind, Mob } from './mob.ts';
import { bat } from './animal/bat.ts';
import { cat } from './animal/cat.ts';
import { chicken } from './animal/chicken.ts';
import { cow } from './animal/cow.ts';
import { cod, pufferfish, salmon, tropical_fish } from './animal/fish.ts';
import { donkey, horse, mule } from './animal/horse.ts';
import { fox } from './animal/fox.ts';
import { iron_golem } from './animal/ironGolem.ts';
import { mooshroom } from './animal/mooshroom.ts';
import { ocelot } from './animal/ocelot.ts';
import { parrot } from './animal/parrot.ts';
import { pig } from './animal/pig.ts';
import { polar_bear } from './animal/polarBear.ts';
import { rabbit } from './animal/rabbit.ts';
import { sheep } from './animal/sheep.ts';
import { snow_golem } from './animal/snowGolem.ts';
import { glow_squid, squid } from './animal/squid.ts';
import { wolf } from './animal/wolf.ts';
import { blaze } from './monster/blaze.ts';
import { cave_spider, spider } from './monster/spider.ts';
import { magma_cube, slime } from './monster/cubemob.ts';
import { creeper } from './monster/creeper.ts';
import { enderman } from './monster/enderman.ts';
import { endermite } from './monster/endermite.ts';
import { phantom } from './monster/phantom.ts';
import { bogged, parched, skeleton, stray, wither_skeleton } from './monster/skeleton.ts';
import { silverfish } from './monster/silverfish.ts';
import { husk, zombie, zombie_villager } from './monster/zombie.ts';
import { zombified_piglin } from './monster/zombifiedPiglin.ts';
import { villager } from './npc/villager.ts';

export const MOBS: Record<string, Kind> = { cow, pig, sheep, chicken, mooshroom, wolf, cat, zombie, husk, skeleton, stray, bogged, parched, creeper, spider, cave_spider, enderman, silverfish, endermite, horse, donkey, mule, villager, slime, magma_cube, iron_golem, snow_golem, zombie_villager, polar_bear, rabbit, ocelot, wither_skeleton, zombified_piglin, blaze, phantom, bat, squid, glow_squid, cod, salmon, tropical_fish, pufferfish, fox, parrot };
/** размер сейчас: у детёныша — свой */
export const bodyOf = (type: string, baby: boolean, size = 1) => { const m = MOBS[type], b = baby && m.baby; return b ? { w: b[0], h: b[1], eye: b[2] } : { w: m.w * size, h: m.h * size, eye: m.eye * size }; };
export const eyeH = (e: Mob) => f32(e.bed ? .2 : f32(bodyOf(e.type, e.age < 0).eye) * (MOBS[e.type].scale?.(e) ?? 1));

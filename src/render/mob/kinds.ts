// Как выглядит каждый вид: новый моб — новый файл и строчка здесь
import type { MobLook } from './view.ts';
import { bat } from './animal/bat.ts';
import { cat } from './animal/cat.ts';
import { chicken } from './animal/chicken.ts';
import { cow } from './animal/cow.ts';
import { iron_golem, snow_golem } from './animal/golem.ts';
import { donkey, horse, mule } from './animal/horse.ts';
import { mooshroom } from './animal/mooshroom.ts';
import { ocelot } from './animal/ocelot.ts';
import { pig } from './animal/pig.ts';
import { polar_bear } from './animal/polarBear.ts';
import { rabbit } from './animal/rabbit.ts';
import { sheep } from './animal/sheep.ts';
import { glow_squid, squid } from './animal/squid.ts';
import { wolf } from './animal/wolf.ts';
import { magma_cube, slime } from './monster/cubemob.ts';
import { creeper } from './monster/creeper.ts';
import { enderman } from './monster/enderman.ts';
import { endermite } from './monster/endermite.ts';
import { silverfish } from './monster/silverfish.ts';
import { bogged, parched, skeleton, stray, wither_skeleton } from './monster/skeleton.ts';
import { cave_spider, spider } from './monster/spider.ts';
import { husk, zombie, zombie_villager, zombified_piglin } from './monster/zombie.ts';
import { villager } from './npc/villager.ts';

export const LOOKS: Record<string, MobLook> = { cow, pig, sheep, chicken, mooshroom, wolf, cat, zombie, husk, skeleton, stray, bogged, parched, creeper, spider, cave_spider, enderman, silverfish, endermite, horse, donkey, mule, villager, slime, magma_cube, iron_golem, snow_golem, zombie_villager, polar_bear, rabbit, ocelot, wither_skeleton, zombified_piglin, bat, squid, glow_squid };

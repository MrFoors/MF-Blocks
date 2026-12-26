// Какая блок-сущность чем отличается от сундука: новая — новый файл и строчка здесь
import { base, type Box } from './box.ts';
import { beacon } from './beacon.ts';
import { beehive } from './beehive.ts';
import { campfire } from './campfire.ts';
import { chiseledBookshelf, lectern } from './bookshelf.ts';
import { brewingStand } from './brewing.ts';
import { conduit } from './conduit.ts';
import { composter } from './composter.ts';
import { creakingHeart } from './creakingHeart.ts';
import { daylight } from './daylight.ts';
import { crafter } from './crafter.ts';
import { furnace } from './furnace.ts';
import { hopper } from './hopper.ts';
import { jukebox } from './jukebox.ts';
import { calibrated, sensor, shrieker } from './sculk.ts';
import { potentSulfur } from './potentSulfur.ts';
import { sculkCatalyst } from './sculkCatalyst.ts';
import { spawner } from './spawner.ts';
import { trialSpawner } from './trialSpawner.ts';
import { vault } from './vault.ts';

const plain: Box = {}, shulkerBox: Box = { canPlace: (_r, _c, _slot, it) => !/(^|:|_)shulker_box$/.test(it.id) }; // шалкер в шалкер — нет
/** вагонетка с предметами: setChanged у неё пустой */ export const cart: Box = { mute: true };
const BOXES: Record<string, Box> = { daylight_detector: daylight, sculk_catalyst: sculkCatalyst, potent_sulfur: potentSulfur, beacon, conduit, hopper, furnace, blast_furnace: furnace, smoker: furnace, brewing_stand: brewingStand, jukebox, crafter, composter, chiseled_bookshelf: chiseledBookshelf, lectern, beehive, bee_nest: beehive, campfire, soul_campfire: campfire, creaking_heart: creakingHeart, spawner, sculk_sensor: sensor, calibrated_sculk_sensor: calibrated, sculk_shrieker: shrieker };
export const boxOf = (n: string): Box => BOXES[base(n)] ?? (/(^|_)shulker_box$/.test(n) ? shulkerBox : plain);
Object.assign(BOXES, { trial_spawner: trialSpawner, vault });

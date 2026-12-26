// Какой блок на что откликается: новый блок — новый файл и строчка здесь. Кого нет в списке — не откликается ни на что
import { CHESTS } from '../containers.ts';
import type { Block } from './block.ts';
import { bookshelf, jukebox, lectern } from './book.ts';
import { stoneButton, woodButton } from './button.ts';
import { cauldron } from './cauldron.ts';
import { comparator } from './comparator.ts';
import { chest, container, pairedChest, trappedChest } from './container.ts';
import { crafter, dispenser } from './dispenser.ts';
import { door, hatch } from './door.ts';
import { bell } from './bell.ts';
import { scaffolding } from './scaffolding.ts';
import { dripleaf, dripleafStem } from './dripleaf.ts';
import { frogspawn } from './frogspawn.ts';
import { creakingHeart } from './creakingHeart.ts';
import { snifferEgg } from './snifferEgg.ts';
import { driedGhast } from './driedGhast.ts';
import { frostedIce } from './frostedIce.ts';
import { hopper } from './hopper.ts';
import { copperBulb, lamp } from './lamp.ts';
import { leaves } from './leaves.ts';
import { lever } from './lever.ts';
import { chorusFlower, chorusPlant } from './chorus.ts';
import { daylightDetector } from './daylight.ts';
import { eyeblossom } from './eyeblossom.ts';
import { coral } from './coral.ts';
import { vineBody, vineHead } from './vines.ts';
import { lightningRod } from './lightningRod.ts';
import { observer } from './observer.ts';
import { piston, pistonHead } from './piston.ts';
import { plate } from './plate.ts';
import { detectorRail, poweredRail, rail } from './rail.ts';
import { potentSulfur } from './potentSulfur.ts';
import { pumpkin } from './pumpkin.ts';
import { repeater } from './repeater.ts';
import { calibrated, catalyst, sensor, shrieker } from './sculk.ts';
import { shelf } from './shelf.ts';
import { suspicious } from './brushable.ts';
import { beehive, cake, candleCake, composter, connected, falling, farmland, golemStatue, lavaCauldron, liquid, noteBlock, path, portalFrame, redstoneBlock, respawnAnchor, silent, silentBox, snowy, tnt } from './simple.ts';
import { spike } from './spike.ts';
import { target } from './target.ts';
import { torch, wallTorch } from './torch.ts';
import { tripwire } from './tripwire.ts';
import { tripwireHook } from './tripwireHook.ts';
import { wire } from './wire.ts';
import { witherSkull } from './witherSkull.ts';

const ONE: Record<string, Block> = {
  chorus_plant: chorusPlant, chorus_flower: chorusFlower,
  carved_pumpkin: pumpkin, jack_o_lantern: pumpkin, wither_skeleton_skull: witherSkull, wither_skeleton_wall_skull: witherSkull, redstone_wire: wire, redstone_torch: torch, redstone_wall_torch: wallTorch, redstone_block: redstoneBlock, redstone_lamp: lamp, repeater, comparator, observer, lever, target, lightning_rod: lightningRod, ...Object.fromEntries(['exposed_', 'weathered_', 'oxidized_', 'waxed_', 'waxed_exposed_', 'waxed_weathered_', 'waxed_oxidized_'].map(p => [p + 'lightning_rod', lightningRod])), tripwire, tripwire_hook: tripwireHook,
  piston, sticky_piston: piston, piston_head: pistonHead, rail, powered_rail: poweredRail, activator_rail: poweredRail, detector_rail: detectorRail,
  chest: pairedChest, trapped_chest: trappedChest(), daylight_detector: daylightDetector, open_eyeblossom: eyeblossom, closed_eyeblossom: eyeblossom, barrel: container, furnace: container, blast_furnace: container, smoker: container, brewing_stand: container, hopper, dispenser, dropper: dispenser, crafter,
  lectern, jukebox, chiseled_bookshelf: bookshelf, decorated_pot: silentBox, creaking_heart: creakingHeart, note_block: noteBlock, tnt, water: liquid, lava: liquid, big_dripleaf: dripleaf, big_dripleaf_stem: dripleafStem, bell, scaffolding, dirt_path: path, frogspawn, frosted_ice: frostedIce, sniffer_egg: snifferEgg, dried_ghast: driedGhast, farmland, composter, grass_block: snowy, podzol: snowy, mycelium: snowy,
  pointed_dripstone: spike, sulfur_spike: spike, cake, cauldron, water_cauldron: cauldron, powder_snow_cauldron: cauldron, lava_cauldron: lavaCauldron, respawn_anchor: respawnAnchor, end_portal_frame: portalFrame, beehive, bee_nest: beehive,
  command_block: silent, chain_command_block: silent, repeating_command_block: silent, sculk_sensor: sensor, calibrated_sculk_sensor: calibrated, sculk_shrieker: shrieker, sculk_catalyst: catalyst, potent_sulfur: potentSulfur, stone_button: stoneButton, polished_blackstone_button: stoneButton,
};
const MANY: [RegExp, Block][] = [
  [/^(tube|brain|bubble|fire|horn)_coral(_block|_fan|_wall_fan)?$/, coral], [/^((weeping|twisting|cave)_vines|kelp)$/, vineHead], [/^((weeping|twisting|cave)_vines|kelp)_plant$/, vineBody],
  [/_button$/, woodButton], [/_pressure_plate$/, plate], [/_trapdoor$|_fence_gate$/, hatch], [/_door$/, door], [/(^|_)copper_bulb$/, copperBulb], [/^[a-z_]+_shelf$/, shelf], [CHESTS, chest], [/(^|_)shulker_box$/, container],
  [/^suspicious_(sand|gravel)$/, suspicious], [/_leaves$/, leaves], [/candle_cake$/, candleCake], [/copper_golem_statue$/, golemStatue], [/^(sand|red_sand|gravel|[a-z_]+_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg)$/, falling], [/(_wall|_fence|_pane|_bars|_stairs)$/, connected],
];
const NONE: Block = {}, known = new Map<string, Block>();
export function blockOf(n: string): Block { let b = known.get(n); if (!b) known.set(n, b = ONE[n] ?? MANY.find(([re]) => re.test(n))?.[1] ?? NONE); return b; }

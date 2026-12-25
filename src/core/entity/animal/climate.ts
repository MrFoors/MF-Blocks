// Тёплые и холодные коровы, свиньи и куры (CowVariants, PigVariants, ChickenVariants): вид — по биому, где появились; детёныш — в одного из родителей.
// ponytail: разных голосов (CowSoundVariants и другие) нет — все говорят обычным
import type { Kind, Mob } from '../mob.ts';
import { frogSkin } from './frog.ts';

/** список холодных биомов у скота шире, чем у лягушек, тёплых — ещё и тёплые океаны (SPAWNS_COLD/WARM_VARIANT_FARM_ANIMALS) */
const WARM = /^(deep_)?lukewarm_ocean$/, COLD = /^((deep_)?cold_ocean|(old_growth_(pine|spruce)_)?taiga|windswept_(forest|gravelly_hills|hills)|stony_peaks|dappled_forest)$/;
export const farmSkin = (biome: string) => WARM.test(biome) ? 'warm' : COLD.test(biome) ? 'cold' : frogSkin(biome);
/** в старых сохранениях вида нет — обычный */
export const kindred = (e: Mob) => e.skin ?? 'temperate';
export const climate: Pick<Kind, 'hatch' | 'child' | 'coat'> = {
  hatch: (w, e) => { e.skin = farmSkin(w.env.biome(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))); },
  child: (_w, a, b, r) => ({ skin: kindred(r.int(2) ? a : b) }),
  coat: kindred,
};

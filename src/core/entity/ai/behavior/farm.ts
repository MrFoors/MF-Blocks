// Работа фермера: собрать созревшее и посадить снова (HarvestFarmland), удобрить (UseBonemeal), у компостера — хлеб из пшеницы и лишние семена в компост (WorkAtComposter)
import { griefs } from '../../mob.ts';
import { nm } from '../../base.ts';
import { count, put, take, type Bag } from '../../npc/bag.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, onCell, within, type Act } from '../mind.ts';
import { tradeOf } from './trade.ts';

/** последний возраст посева (CropBlock.getMaxAge); цветок факела дорастает уже другим блоком */
const RIPE: Record<string, number> = { wheat: 7, carrots: 7, potatoes: 7, beetroots: 3, torchflower_crop: 2 };
/** тег villager_plantable_seeds: что вырастет */
const PLANT: Record<string, string> = { wheat_seeds: 'wheat[age=0]', potato: 'potatoes[age=0]', carrot: 'carrots[age=0]', beetroot_seeds: 'beetroots[age=0]', torchflower_seeds: 'torchflower_crop[age=0]', pitcher_pod: 'pitcher_crop[age=0,half=lower]' };
const crop = (s?: string | null) => { const n = nm(s ?? undefined); return n in RIPE ? +/age=(\d)/.exec(s!)![1] >= RIPE[n] ? 'ripe' : 'green' : null; };
const go = (b: Brain, c: number[]) => { const m = mindOf(b); m.set('walk', { to: onCell(c), speed: .5, near: 1 }); m.set('look', onCell(c)); };
/** клетки 3×3×3 вокруг: по x, потом y, потом z */
const near = (b: Brain, ok: (c: number[]) => boolean) => { const [x, y, z] = b.cell(), out: number[][] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const c = [x + i, y + j, z + k]; if (ok(c)) out.push(c); } return out; };

export function harvest(b: Brain): Act {
  const { env, e } = b, at = (c: number[]) => env.get(c[0], c[1], c[2]), farm = (c: number[]) => nm(env.get(c[0], c[1] - 1, c[2]) ?? undefined) === 'farmland';
  let spots: number[][] = [], to: number[] | null = null, next = 0, worked = 0; const choose = () => to = spots.length ? spots[mindOf(b).lvl.int(spots.length)] : null;
  return lasting(b, ['!look', '!walk', 'fields'], {
    can: () => { if (e.vil!.job !== 'farmer' || !griefs(env)) return false; spots = near(b, c => { const s = at(c); return crop(s) === 'ripe' || !s && farm(c); }); return !!choose(); },
    start: t => { if (t > next && to) go(b, to); }, keep: () => worked < 200,
    tick: t => {
      if (to && !within(b, to, 1)) return;
      if (to && t > next) {
        const s = at(to), c = crop(s); if (c === 'ripe') env.reap(to[0], to[1], to[2]);
        if (!s && farm(to)) { const i = e.pack?.find(q => nm(q.id) in PLANT); if (i) { env.set(to[0], to[1], to[2], 'minecraft:' + PLANT[nm(i.id)]); env.noiseAt(to[0], to[1], to[2], 'item.crop.plant'); take(e as Bag, i, 1); } }
        if (c === 'green') { spots = spots.filter(q => q !== to); if (choose()) { next = t + 20; go(b, to!); } }
      }
      worked++;
    },
    stop: t => { mindOf(b).forget('look', 'walk'); worked = 0; next = t + 40; },
  });
}

export function feedCrops(b: Brain): Act {
  const { env, e } = b, s = tradeOf(b); let to: number[] | null = null, next = 0, last = 0, worked = 0;
  const choose = () => { let n = 0; to = null; for (const c of near(b, c => crop(env.get(c[0], c[1], c[2])) === 'green')) if (mindOf(b).lvl.int(++n) === 0) to = c; return !!to; }, aim = () => { if (to) go(b, to); };
  return lasting(b, ['!look', '!walk'], {
    can: () => e.tickCount % 10 === 0 && (!last || last + 160 <= e.tickCount) && count(e as Bag, 'bone_meal') > 0 && choose(),
    start: t => { aim(); s.hand = { id: 'minecraft:bone_meal', count: 1 }; next = t; worked = 0; }, keep: () => worked < 80 && !!to,
    tick: t => { if (t < next || !within(b, to!, 1)) return; const i = e.pack?.find(q => nm(q.id) === 'bone_meal'); if (i && env.meal(to![0], to![1], to![2], mindOf(b).lvl)) { take(e as Bag, i, 1); choose(); aim(); next = t + 40; } worked++; },
    stop: () => { s.hand = null; last = e.tickCount; },
  });
}

/** WorkAtComposter.useWorkstation */
export function compost(b: Brain, c: number[]) {
  const { env, e } = b, g = e as Bag, s = env.get(c[0], c[1], c[2]); if (nm(s ?? undefined) !== 'composter') return;
  if (count(g, 'bread') <= 36) { const n = Math.min(3, Math.floor(count(g, 'wheat') / 3)); if (n) { let left = n * 3; for (const i of [...g.pack!].reverse()) if (left && nm(i.id) === 'wheat') { const k = Math.min(left, i.count); take(g, i, k); left -= k; } const rest = put(g, { id: 'minecraft:bread', count: n }); if (rest) env.toss({ id: 'minecraft:bread', count: rest }, [e.x, e.y + .5, e.z], 10); } }
  let lv = +/level=(\d)/.exec(s!)![1], use = 20, grew = false; if (lv === 8) lv = env.compost(c, null); const seen: Record<string, number> = {};
  for (const i of [...g.pack ?? []].reverse()) { const id = nm(i.id); if (use <= 0 || !/^(wheat|beetroot)_seeds$/.test(id)) continue; const all = seen[id] = (seen[id] ?? 0) + i.count; let n = Math.min(all - 10, use, i.count); if (n > 0) use -= n;
    for (; n > 0; n--) { if (lv < 7) { const was = lv; lv = env.compost(c, id); grew ||= lv !== was; take(g, i, 1); } if (lv === 7) { env.filled(c, true); return; } } } // десяток семян оставляет себе
  env.filled(c, grew);
}

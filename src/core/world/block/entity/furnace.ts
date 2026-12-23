// Печь, плавильная печь, коптильня (AbstractFurnaceBlockEntity): слоты — сырьё, топливо, результат; сверху воронка кладёт в сырьё, сбоку — в топливо, снизу забирает
// результат (и пустое ведро из топлива). Рецепты и топливо — из игры (COOK, FUEL)
import { maxStack } from '../../containers.ts';
import { BOTTOM_TAKE, COOK, FUEL, REMAINDER } from '../../gen/items.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { base, put, same, type Box, type Cont, type Item, type Part } from './box.ts';

type Own = { /** сколько раз что приготовлено, пока результат не забрали (recipesUsed) — за это опыт. ponytail: после перезагрузки сайта забывается */ used?: Map<string, number>, lit: number, litTotal: number, cook: number, cookTotal: number, speed: number };
type Recipe = [string, number, number, number?];
const BOTTOM = new Set(BOTTOM_TAKE), isBucket = (it: Item | null) => !!it && base(it.id) === 'bucket';
const recipe = (block: string, id: string) => COOK[block]?.[base(id)] as Recipe | undefined, totalTime = (f: Own, c: Recipe) => f.speed > 0 ? Math.ceil(Math.fround(c[2] / Math.fround(f.speed))) : c[2];
/** сырьё сменилось — готовка заново (время — по рецепту) */
function reset(r: BlockEntities, p: Part, it: Item | null) { const f = r.entry(p.k)?.own as Own | undefined; if (!f) return; const c = it ? recipe(p.block, it.id) : undefined; f.cookTotal = c ? totalTime(f, c) : 200; f.cook = 0; }
/** один предмет сырья: зажечь, если погасла, и готовить; true — содержимое сменилось */
function cook(r: BlockEntities, p: Part, f: Own, c: Recipe, ing: Item, fuel: Item | null) {
  const res: Item = { id: 'minecraft:' + c[0], count: c[1] }, out = r.read(p, 2), n = base(ing.id); let changed = false;
  if (out && !(same(out, res) && out.count + res.count <= Math.min(99, maxStack(res.id)))) { f.cook = 0; return false; } // canBurn
  if (!(f.lit > 0)) {
    const [burn, speed] = fuel ? FUEL[p.block]?.[base(fuel.id)] ?? [0, 1] : [0, 1]; f.lit = f.litTotal = burn; f.speed = speed;
    if (f.cookTotal > 0 && f.cook < f.cookTotal) { const ratio = Math.fround(f.cook / f.cookTotal); f.cookTotal = totalTime(f, c); f.cook = Math.ceil(Math.fround(ratio * f.cookTotal)); }
    if (burn <= 0) { f.cook = 0; return false; }
    const left = fuel!.count - 1, rem = REMAINDER[base(fuel!.id)]; r.write(p, 1, left > 0 ? { ...fuel!, count: left } : rem ? { id: 'minecraft:' + rem, count: 1 } : null); changed = true; // consumeFuel: минус одно; кончилось — остаток (ведро от ведра лавы), иначе остаток выпадает (Э7)
  }
  if (++f.cook < f.cookTotal) return changed;
  f.cook = 0; f.cookTotal = totalTime(f, c); (f.used ??= new Map()).set(n, (f.used.get(n) ?? 0) + 1); // burn: результат в слот 2, мокрая губка с ведром в топливе — ведро воды, сырьё − 1
  r.write(p, 2, out ? { ...out, count: out.count + res.count } : res); if (n === 'wet_sponge' && isBucket(r.read(p, 1))) r.write(p, 1, { id: 'minecraft:water_bucket', count: 1 }); r.write(p, 0, { ...ing, count: ing.count - 1 }); return true;
}
export const furnace: Box = {
  load: (): Own => ({ lit: 0, litTotal: 0, cook: 0, cookTotal: 0, speed: 1 }), busy: ({ own: f }) => f.lit > 0 || f.cook > 0,
  tick: (r, p, s, { own }) => { // serverTick
    const f = own as Own, wasLit = f.lit > 0; if (wasLit) f.lit--; const fuel = r.read(p, 1), ing = r.read(p, 0); let changed = false;
    if (f.lit > 0 || fuel && ing) { if (!ing) f.cook = 0; else { const c = recipe(p.block, ing.id); if (c) changed = cook(r, p, f, c, ing, fuel); } } else if (f.cook > 0) f.cook = Math.min(f.cookTotal, Math.max(0, f.cook - 2));
    const lit = f.lit > 0; if (wasLit !== lit) { changed = true; r.env.place(p.x, p.y, p.z, put(s, 'lit', lit)); } if (changed) r.env.changed(p.x, p.y, p.z); return changed || lit;
  },
  slots: (_r, _c, face) => !face ? null : face === 'down' ? [2, 1] : face === 'up' ? [0] : [1],
  canPlace: (r, c, slot, it) => slot === 0 || slot === 1 && (!!FUEL[c.parts[0].block]?.[base(it.id)] || isBucket(it) && !isBucket(r.item(c, 1))), // в результат нельзя, в топливо — топливо или ведро (если там не ведро)
  canTake: (_r, _c, slot, it, face) => !(face === 'down' && slot === 1) || BOTTOM.has(base(it.id)), // из топлива снизу — только пустое ведро и ведро воды
  set: (r, p, slot, it) => { const old = r.read(p, slot); r.write(p, slot, it); if (slot === 0 && !(it && it.count > 0 && old && same(old, it))) { reset(r, p, it); r.notify(p); } },
  data: (r, p, _s, _q, hand) => { // рукой сменили сырьё — готовка заново; загрузка данных время не трогает (load: в /data merge без времени первый предмет готов сразу)
    if (!hand) return; const old = hand.was?.Items?.find(i => i.Slot === 0 && i.count > 0), it = r.read(p, 0); if (!(it && old && same(old, it))) reset(r, p, it);
  },
};
/** опыт за приготовленное (getRecipesToAwardAndPopExperience): по рецептам, дробь — шансом; список сумм, счёт обнуляется */
export function furnaceXp(f: Own | undefined, block: string, rnd: () => number) {
  const out: number[] = []; for (const [id, n] of f?.used ?? []) { const v = Math.fround(n * Math.fround(COOK[block]?.[id]?.[3] ?? 0)), w = Math.floor(v); out.push(w + (v > w && rnd() < v - w ? 1 : 0)); } if (f) f.used = undefined; return out;
}
export type { Own as Furnace, Cont };

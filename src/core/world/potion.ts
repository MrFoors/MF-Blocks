// Что в зелье (PotionContents): эффекты и цвет — из компонентов предмета; таблицы — из игры (gen/items.ts). Пьют, бросают и разливают облаком одно и то же
import { EFFECT_COLORS, POTIONS, type Dose } from './gen/items.ts';

/** вид зелья, эффекты [какой, тиков, усилитель], цвет */
export type Brew = { id: string, list: Dose[], color: number };
/** действуют сразу, а не тиками (isInstantaneous) */
export const INSTANT = /^instant_(health|damage)$/;
const bare = (s: unknown) => String(s ?? '').replace('minecraft:', ''), WATER = 0x385dc6; // BASE_POTION_COLOR
export function brewOf(id: string, more: Dose[] = [], hue?: number): Brew {
  const list = [...((POTIONS[id]?.slice(1) ?? []) as Dose[]), ...more], sum = [0, 0, 0]; let n = 0;
  for (const [e, , a] of list) { [16, 8, 0].forEach((b, i) => { sum[i] += (a + 1) * ((EFFECT_COLORS[e] ?? 0) >> b & 255); }); n += a + 1; } // getColorOptional: смесь по уровням
  return { id, list, color: hue ?? (n ? sum.reduce((c, v) => c << 8 | Math.trunc(v / n), 0) : WATER) };
}
export function brewIn(components: unknown): Brew {
  const p = (components as Record<string, any> | undefined)?.['minecraft:potion_contents']; if (!p || typeof p === 'string') return brewOf(bare(p));
  return brewOf(bare(p.potion), (Array.isArray(p.custom_effects) ? p.custom_effects : []).map((e: any) => [bare(e.id), e.duration ?? 1, e.amplifier ?? 0] as Dose), typeof p.custom_color === 'number' ? p.custom_color & 0xffffff : undefined);
}

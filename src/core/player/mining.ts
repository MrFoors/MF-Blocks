// Ломание блока игроком (Э8) — как в игре: прогресс за тик BlockBehaviour.getDestroyProgress = скорость игрока / твёрдость / (30, если инструмент
// годен для добычи, иначе 100); твёрдость −1 — не ломается. Скорость игрока — Player.getDestroySpeed: скорость предмета (компонент TOOL: первое правило
// со скоростью, где блок подходит, иначе скорость по умолчанию; без TOOL — 1), глаза в воде × 0.2 (атрибут submerged_mining_speed), не на земле — / 5.
// «Спешка» — +20 % за уровень, «Усталость» — × 0.3 за уровень. «Эффективность» — уровень² + 1 к скорости, если предмет этот блок вообще ускоряет. Данные — из игры (MF-GameDump, ItemsDump: hardness, tools).
// Ход ломания — MultiPlayerGameMode: в творческом — сразу и потом раз в 6 тиков (пауза 5); в выживании — копится по тикам, ≥ 1 — сломан, пауза 5;
// стадия трещин — ⌊прогресс × 10⌋ (0…9)
import { HARDNESS, NEEDS_TOOL, TOOLS, TOOL_TAGS } from '../world/gen/items.ts';

const f32 = Math.fround, NEED = new Set(NEEDS_TOOL), TAGS = new Map<string, Set<string>>();
const inRule = (b: string | string[], block: string) => {
  if (Array.isArray(b)) return b.includes(block);
  const t = b.slice(1); let s = TAGS.get(t); if (!s) TAGS.set(t, s = new Set(TOOL_TAGS[t] ?? [])); return s.has(block);
};
const bare = (s: string) => s.replace(/^minecraft:/, '').replace(/\[.*$/, '');
/** ItemStack.getDestroySpeed: скорость предмета по блоку */
export function toolSpeed(item: string, block: string) { const t = TOOLS[bare(item)], b = bare(block); if (!t) return 1; for (const [bl, sp] of t.rules) if (sp !== null && inRule(bl, b)) return sp; return t.def; }
/** Player.hasCorrectToolForDrops: блоку не нужен инструмент или предмет годен (первое правило с «годен», где блок подходит) */
export function correctTool(item: string, block: string) {
  const b = bare(block); if (!NEED.has(b)) return true; const t = TOOLS[bare(item)]; if (!t) return false;
  for (const [bl, , ok] of t.rules) if (ok !== null && inRule(bl, b)) return ok; return false;
}
/** прогресс ломания за тик (0 — не ломается, ≥ 1 — сразу) */
export function destroyProgress(item: string, block: string, onGround: boolean, eyeInWater = false, /** уровни спешки и усталости */ haste = 0, tired = 0, /** уровень «Эффективности» */ eff = 0) {
  const h = f32(HARDNESS[bare(block)] ?? 0); if (h === -1) return 0;
  let sp = f32(toolSpeed(item, block)); if (sp > 1 && eff) sp = f32(sp + eff * eff + 1);
  if (haste) sp = f32(sp * f32(1 + f32(haste * f32(.2)))); if (tired) sp = f32(sp * f32(.3 ** tired));
  if (eyeInWater) sp = f32(sp * f32(.2));
  if (!onGround) sp = f32(sp / 5);
  return f32(f32(sp / h) / (correctTool(item, block) ? 30 : 100));
}

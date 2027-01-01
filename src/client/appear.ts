// Дождаться картинки под экраном загрузки: земля вокруг игрока нарисована и светла, как надо. Общее для входа в мир (start.ts) и перехода между измерениями (gate.ts)
import * as mc from '../core/assets/mc.ts';
import { world } from '../editor/edit.ts';
import { rebuild, setBudget, undone } from '../render/chunks.ts';
import { bare } from '../render/cull.ts';
import { lit } from '../render/lit.ts';
import { gfx, shown, veiled } from '../render/scene.ts';
import { SOLO } from './state.ts';
import { drawn } from './tiles.ts';

/** show — ход работы: доля, сколько сделано, сколько всего */
export async function landDrawn(show: (k: number, n: number, of: number) => void) {
  setBudget(60); rebuild();
  // бесконечный мир: ждём землю вокруг игрока и ещё чуть-чуть — вдруг успеет вся; остальное дорисуется в игре, от ближнего к дальнему
  if (world.endless) for (let t0 = 0, on = 1, end = performance.now() + 60000; on;) { const n = drawn(); if (n === 9) t0 ||= performance.now(); show(n / 9, n, 9); if (t0 && (!undone() || performance.now() - t0 > 700) || performance.now() > end) on = 0; else await new Promise(r => requestAnimationFrame(r)); }
  const total = Math.max(1, undone());
  await new Promise<void>(r => { const chk = () => { show(1 - undone() / total, total - undone(), total); undone() && !world.endless ? requestAnimationFrame(chk) : r(); }; chk(); });
  setBudget(8);
  if (SOLO && gfx.light !== false) await mc.timed((async () => { while (lit.litOn.value < 1) await new Promise(r => setTimeout(r, 30)); })(), 8000); // сперва темнота, потом мир: раньше он показывался светлым и темнел на глазах
}
/** игрок уже на своём месте: всё, что оттуда видно, — у видеокарты. Раньше экран убирали сразу, и земля под ногами ещё секунду, а то и дольше, была прозрачной (заметил пользователь 2026-12-30) */
export async function viewReady() { veiled.on = true; try { await mc.timed((async () => { const n = shown.n; while (shown.n < n + 2 || bare()) await new Promise(r => setTimeout(r, 15)); })(), 5000); } finally { veiled.on = false; } }

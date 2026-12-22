// Шрифт Minecraft для окон игры (инвентарь, верстак, печи, книга рецептов, подсказки, экран смерти). Меню и настройки редактора — обычным шрифтом.
// Не вышло собрать — остаётся запасной. Берётся из версии игры и ресурспаков (core/assets/ttf.ts)
import * as mc from '../../core/assets/mc.ts';
import { decodePNG } from '../../core/assets/png.ts';
import { buildTtf, sheetGlyphs, type Glyph, type Sheet } from '../../core/assets/ttf.ts';

let now: FontFace | null = null;
export async function loadFont() {
  const have = new Map<number, Glyph>([[32, { ch: 32, adv: 4, rects: [] }], [160, { ch: 160, adv: 4, rects: [] }]]); // include/space.json: пробел — 4
  const d = await mc.fontInfo(); // первый, у кого есть знак, — главный (как в игре)
  for (const p of d.providers) if (p.type === 'bitmap') { const r = await mc.cfetch(mc.texUrl(p.file.replace(/^minecraft:/, '').replace(/\.png$/, ''))); if (r.ok) sheetGlyphs(await decodePNG(await r.arrayBuffer()), p, have); }
  const f = new FontFace('MF Minecraft', buildTtf([...have.values()], 'MF Minecraft')); await f.load(); if (now) document.fonts.delete(now); document.fonts.add(now = f);
}

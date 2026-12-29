// Шрифт Minecraft для окон игры (инвентарь, верстак, печи, книга рецептов, подсказки, экран смерти). Меню и настройки редактора — обычным шрифтом.
// Не вышло собрать — остаётся запасной. Берётся из версии игры и ресурспаков (core/assets/ttf.ts)
import * as mc from '../../core/assets/mc.ts';
import { decodePNG } from '../../core/assets/png.ts';
import { dataBox } from '../worlds.ts';
import { buildTtf, sheetGlyphs, type Glyph, type Sheet } from '../../core/assets/ttf.ts';

let now: FontFace | null = null;
/** знаки шрифта пикселями (таблички рисуют сами) */ export let glyphs = new Map<number, Glyph>();
/** сменился ресурспак — шрифт другой */ export const fontReady = new Set<() => void>();
const UNKNOWN: Glyph = { ch: 0, adv: 6, rects: [[0, 0, 5, 1], [0, 6, 5, 1], [0, 1, 1, 5], [4, 1, 1, 5]] };
export const glyph = (c: string) => glyphs.get(c.codePointAt(0)!) ?? UNKNOWN;
/** Font.width */ export const widthOf = (s: string) => { let w = 0; for (const c of s) w += glyph(c).adv; return Math.ceil(w); };
const FONT = 'https://mfb.local/font';
/** шрифт, собранный в прошлый раз, — меню и загрузка мира с ним сразу; настоящий (loadFont) встанет на его место */
export async function quickFont() { try { if (now) return; const r = await (await dataBox)?.match(FONT); if (!r) return; const f = await new FontFace('MF Minecraft', await r.arrayBuffer()).load(); if (!now) document.fonts.add(now = f); } catch { } }
export async function loadFont() {
  const have = new Map<number, Glyph>([[32, { ch: 32, adv: 4, rects: [] }], [160, { ch: 160, adv: 4, rects: [] }]]); // include/space.json: пробел — 4
  const d = await mc.fontInfo(); // первый, у кого есть знак, — главный (как в игре)
  for (const p of d.providers) if (p.type === 'bitmap') { const r = await mc.cfetch(mc.texUrl(p.file.replace(/^minecraft:/, '').replace(/\.png$/, ''))); if (r.ok) sheetGlyphs(await decodePNG(await r.arrayBuffer()), p, have); }
  const ttf = buildTtf([...have.values()], 'MF Minecraft'); dataBox.then(b => b?.put(FONT, new Response(ttf.slice(0)))).catch(() => { }); const f = new FontFace('MF Minecraft', ttf); await f.load(); if (now) document.fonts.delete(now); document.fonts.add(now = f); glyphs = have; for (const g of fontReady) g();
}
/** буквы стола зачарования (font/alt.json): шрифт «MF Runes» и их ширина; собирается при первом окне стола */
let runes: Promise<Map<number, Glyph>> | null = null;
export const loadRunes = () => runes ??= (async () => {
  const have = new Map<number, Glyph>([[32, { ch: 32, adv: 4, rects: [] }]]);
  for (const p of (await mc.runesInfo()).providers) if (p.type === 'bitmap') { const r = await mc.cfetch(mc.texUrl(p.file.replace(/^minecraft:/, '').replace(/\.png$/, ''))); if (r.ok) sheetGlyphs(await decodePNG(await r.arrayBuffer()), p, have); }
  document.fonts.add(await new FontFace('MF Runes', buildTtf([...have.values()], 'MF Runes')).load()); return have;
})().catch(e => { runes = null; throw e; });

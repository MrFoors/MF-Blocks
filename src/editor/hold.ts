import './selection.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { st, store } from '../client/state.ts';
import { $ } from '../client/text.ts';
import { cam, canvas, controls } from '../render/scene.ts';
import { P, edit, redo, undo, world } from './edit.ts';
import { dirtyAll, maxY } from '../render/chunks.ts';
import { cancelBrush, cast, imgAt, pickBlock } from '../client/input.ts';
import { editImg, imgEdit } from './images.ts';
import { closeTools, esc, menu, ui } from './tools.ts';
import { holo, selRange, showSel, tc } from './selection.ts';

// ─── ЗАЖАТИЕ ─────────────────────────────────────────────────────────────
// зажал блок (кроме кисти) — скопировать его в слот, как средняя кнопка мыши; зажал картинку — правка (с любым инструментом, и с кистью)
export let holdT = null, holdE = null;
canvas.addEventListener('pointerdown', e => {
  clearTimeout(holdT);
  if (!e.isPrimary || e.button !== 0) return;
  const brushy = /brush|break/.test(st.tool); // у кисти зажатие — сама кисть; картинку зажать можно и с ней
  holdE = e;
  holdT = setTimeout(() => {
    if (!st.down || st.down.n > 1 || holo || tc.dragging) return;
    const im = !imgEdit && imgAt(holdE); if (im) { cancelBrush(); editImg(im); navigator.vibrate?.(15); st.down = null; return; } // зажал картинку — правка (с любым инструментом)
    if (brushy) return;
    const h = cast(holdE); if (!h?.key) return;
    if ((st.tool === 'select' || st.tool === 'exp') && st.sel?.b) { // выделение дотягивается до зажатого блока (как колёсико по грани на ПК)
      const [mn, mx] = selRange(); st.sel = { a: mn.min(h.pos), b: mx.max(h.pos) }; showSel(); ui(); navigator.vibrate?.(15); st.down = null; return; }
    pickBlock(h.key); navigator.vibrate?.(15); st.down = null;
  }, 550);
});
canvas.addEventListener('pointermove', e => {
  if (holdT && e.isPrimary && st.down && Math.hypot(e.clientX - st.down.x, e.clientY - st.down.y) > 10) { clearTimeout(holdT); holdT = null; }
});
canvas.addEventListener('pointerup', () => { clearTimeout(holdT); holdT = null; });
canvas.addEventListener('pointercancel', () => { clearTimeout(holdT); });
canvas.addEventListener('pointerdown', () => { menu.hidden = true; $('cutW').hidden = true; closeTools(); });
$('menuB').onclick = () => { menu.hidden = !menu.hidden; $('cutW').hidden = true; $('menuP').style.top = document.querySelector('header').getBoundingClientRect().bottom + 8 + 'px'; }; // полоска — сразу под шапкой
menu.onclick = e => { if (e.target === menu) menu.hidden = true; }; // тап мимо полоски — закрыть
$('undo').onclick = undo; $('redo').onclick = redo;
// слои: тянешь ручку в колбе (или тапаешь по колбе) — верх = все слои, ниже — срезано сверху; стрелки ↑↓ — по одному
const cutW = $('cutW'), setCut = (v: number) => { const n = v >= maxY ? Infinity : Math.max(0, v); if (n !== st.cutY) { st.cutY = n; dirtyAll(); ui(); } };
const cutAt = (e: PointerEvent) => { const r = $('cutT').getBoundingClientRect(); setCut(Math.round(Math.min(1, Math.max(0, (r.bottom - e.clientY) / r.height)) * maxY)); };
cutW.onpointerdown = e => { cutW.setPointerCapture(e.pointerId); cutAt(e); };
cutW.onpointermove = e => { if (cutW.hasPointerCapture(e.pointerId)) cutAt(e); };
cutW.onkeydown = e => { const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; if (d) { e.preventDefault(); setCut((st.cutY === Infinity ? maxY : st.cutY) + d); } };

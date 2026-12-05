import './selection.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import * as mc from '../engine/mc.ts';
import { st, store } from '../app/state.ts';
import { $ } from '../app/text.ts';
import { cam, canvas, controls } from '../app/scene.ts';
import { P, edit, redo, undo, world } from '../app/edit.ts';
import { dirtyAll, maxY } from '../app/chunks.ts';
import { cast, imgAt, pickBlock } from '../app/input.ts';
import { editImg, imgEdit } from '../modes/images.ts';
import { closeTools, esc, menu, ui } from './tools.ts';
import { holo, tc } from './selection.ts';

// ─── ПАЛОЧКА: РАДИАЛЬНОЕ МЕНЮ ───────────────────────────────────────────
// зажал блок → вокруг пальца стороны (где они в мире с этого ракурса), ведёшь, отпускаешь
export const PN = {
  ru: { half:'Половина', shape:'Форма', type:'Тип', open:'Открыто', hinge:'Петли', powered:'Запитан', face:'Крепление', attachment:'Крепление', lit:'Горит', hanging:'Висит', part:'Часть', age:'Возраст', snowy:'Снег', level:'Уровень', occupied:'Занято', inverted:'Инверсия', mode:'Режим', delay:'Задержка', locked:'Заблокирован', extended:'Выдвинут', triggered:'Сработал', enabled:'Включён', bottom:'Низ', candles:'Свечи', layers:'Слои', bites:'Кусочки', rotation:'Поворот' },
  uk: { half:'Половина', shape:'Форма', type:'Тип', open:'Відчинено', hinge:'Завіси', powered:'Живлення', face:'Кріплення', attachment:'Кріплення', lit:'Горить', hanging:'Висить', part:'Частина', age:'Вік', snowy:'Сніг', level:'Рівень', occupied:'Зайнято', inverted:'Інверсія', mode:'Режим', delay:'Затримка', locked:'Заблоковано', extended:'Висунуто', triggered:'Спрацював', enabled:'Увімкнено', bottom:'Низ', candles:'Свічки', layers:'Шари', bites:'Шматочки', rotation:'Поворот' },
  en: {},
};
export const VN = {
  ru: { top:'Верх', bottom:'Низ', upper:'Верх', lower:'Низ', left:'Слева', right:'Справа', straight:'Прямая', inner_left:'Внутр. ←', inner_right:'Внутр. →', outer_left:'Внешн. ←', outer_right:'Внешн. →', double:'Двойная', floor:'Пол', wall:'Стена', ceiling:'Потолок', single:'Один', head:'Голова', foot:'Ноги', low:'Низко', tall:'Высоко', none:'Нет', single_wall:'Стена', double_wall:'Две стены' },
  uk: { top:'Верх', bottom:'Низ', upper:'Верх', lower:'Низ', left:'Ліворуч', right:'Праворуч', straight:'Пряма', inner_left:'Внутр. ←', inner_right:'Внутр. →', outer_left:'Зовн. ←', outer_right:'Зовн. →', double:'Подвійна', floor:'Підлога', wall:'Стіна', ceiling:'Стеля', single:'Один', head:'Голова', foot:'Ноги', low:'Низько', tall:'Високо', none:'Ні', single_wall:'Стіна', double_wall:'Дві стіни' },
  en: {},
};
export const SHORT = { ru:{ north:'С', south:'Ю', west:'З', east:'В', up:'↑', down:'↓' }, uk:{ north:'Пн', south:'Пд', west:'Зх', east:'Сх', up:'↑', down:'↓' }, en:{ north:'N', south:'S', west:'W', east:'E', up:'↑', down:'↓' } };
export const SKIP = /^(waterlogged|distance|persistent)$/;
export const val = (p, v) => v === 'true' ? (PN[st.lang][p] || p) + ' ✓' : v === 'false' ? (PN[st.lang][p] || p) + ' ✗' : VN[st.lang][v] || v;
export let rad = null;
export function screen(v) { const q = v.clone().project(cam), r = canvas.getBoundingClientRect(); return [(q.x + 1) / 2 * r.width + r.left, (1 - q.y) / 2 * r.height + r.top]; }
export function openRadial(key, cx, cy) {
  const { name, props } = mc.parse(world.get(key)), V = mc.BLOCKS[name]?.props || {};
  const c = new THREE.Vector3(...P(key)), [bx, by] = screen(c), el = $('radial'), items = [];
  el.innerHTML = `<div class="rt">${esc(mc.nameOf(name))}</div><div class="rc" style="left:${cx}px;top:${cy}px"></div>`;
  const item = (label, on, change, small?) => { const d = document.createElement('div'); d.className = 'ri' + (on ? ' on' : '') + (small ? ' sm' : ''); d.textContent = label; items.push({ d, change }); return d; };
  const at = (d, v, R) => { // ставим кнопку в ту сторону, куда смотрит направление на экране
    const [ex, ey] = screen(c.clone().add(v)); let dx = ex - bx, dy = ey - by; const L = Math.hypot(dx, dy) || 1;
    d.style.left = cx + dx / L * R + 'px'; d.style.top = cy + dy / L * R + 'px'; el.append(d);
  };
  const dv = n => new THREE.Vector3(...mc.DIR[n]), R = n => n === 'up' || n === 'down' ? 125 : 95;
  const rows = [];
  for (const [p, vs] of Object.entries(V)) {
    if (SKIP.test(p)) continue;
    if (mc.DIR[p]) { // стороны забора/стены/панели/лозы
      const on = props[p] !== 'false' && props[p] !== 'none';
      at(item(SHORT[st.lang][p], on, { [p]: vs.includes('true') ? String(!on) : on ? 'none' : (vs.includes('low') ? 'low' : vs[1]) }), dv(p), R(p));
    } else if (p === 'facing') for (const v of vs) at(item(SHORT[st.lang][v], props[p] === v, { [p]: v }), dv(v), R(v));
    else if (p === 'axis') for (const v of vs) { const d = { x:'east', y:'up', z:'south' }[v]; at(item(v.toUpperCase(), props[p] === v, { [p]: v }), dv(d), R(d)); }
    else if (p === 'rotation') for (const v of vs) { const a = +v * Math.PI / 8; at(item('', props[p] === v, { [p]: v }, true), new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), 110); }
    else rows.push([p, vs]);
  }
  const up = cy > innerHeight / 2 ? -1 : 1;
  rows.forEach(([p, vs], i) => {
    const w = document.createElement('div'); w.className = 'rw';
    for (const v of vs) w.append(item(val(p, v), String(props[p]) === v, { [p]: v }));
    el.append(w);
    const half = w.offsetWidth / 2;
    w.style.left = Math.min(Math.max(cx, half + 8), innerWidth - half - 8) + 'px';
    w.style.top = cy + up * (185 + i * 48) + 'px';
  });
  el.hidden = false;
  for (const it of items) { const b = it.d.getBoundingClientRect(); it.x = b.left + b.width / 2; it.y = b.top + b.height / 2; }
  rad = { key, name, props, items, hv: null };
  controls.enabled = false;
}
export function hoverRadial(e) {
  let best = null, bd = 48;
  for (const it of rad.items) { const d = Math.hypot(e.clientX - it.x, e.clientY - it.y); if (d < bd) { bd = d; best = it; } }
  if (best !== rad.hv) { rad.hv?.d.classList.remove('hv'); best?.d.classList.add('hv'); rad.hv = best; navigator.vibrate?.(8); }
}
export function closeRadial(apply) {
  if (apply && rad.hv && world.has(rad.key)) edit([[rad.key, mc.str(rad.name, { ...rad.props, ...rad.hv.change })]], true);
  rad = null; $('radial').hidden = true; controls.enabled = true;
}
export let holdT = null, holdE = null;
canvas.addEventListener('pointerdown', e => {
  clearTimeout(holdT);
  if (/brush|break/.test(st.tool) || !e.isPrimary || e.button !== 0) return;
  holdE = e;
  holdT = setTimeout(() => { // палочка — радиальное меню; остальные инструменты — зажал блок = скопировать в слот
    if (!st.down || st.down.n > 1 || holo || tc.dragging) return;
    const im = !imgEdit && imgAt(holdE); if (im) { editImg(im); navigator.vibrate?.(15); st.down = null; return; } // зажал картинку — правка (с любым инструментом)
    const h = cast(holdE); if (!h?.key) return;
    if (st.tool === 'stick') return openRadial(h.key, st.down.x, st.down.y);
    pickBlock(h.key); navigator.vibrate?.(15); st.down = null;
  }, st.tool === 'stick' ? 280 : 550);
});
canvas.addEventListener('pointermove', e => {
  if (rad) return hoverRadial(e);
  if (holdT && e.isPrimary && st.down && Math.hypot(e.clientX - st.down.x, e.clientY - st.down.y) > 10) { clearTimeout(holdT); holdT = null; }
});
canvas.addEventListener('pointerup', e => { clearTimeout(holdT); holdT = null; if (rad && e.isPrimary) closeRadial(true); });
canvas.addEventListener('pointercancel', () => { clearTimeout(holdT); if (rad) closeRadial(false); });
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

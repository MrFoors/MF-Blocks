// Одиночный мир: вход, место игрока, выход в главное меню. Список миров — в самом меню (title.ts), мир открывается своим адресом (state.ts: SOLO)
import { simNow } from '../../render/gfx.ts';
import * as mc from '../../core/assets/mc.ts';
import { SOLO, soloList, soloSave, st, store } from '../state.ts';
import { $, t } from '../text.ts';
import { esc, menu } from '../../editor/tools.ts';
import { DESK, cam, renderer, scene, controls, grid, shadowFloor } from '../../render/scene.ts';
import { enterWalk, leave, respawn, walkEnd, walker } from '../walk.ts';
import { arrive, trip } from '../gate.ts';
import { flushWorld, saveCam } from '../save.ts';
import { going, goTo } from '../worlds.ts';
import { world, sendWild } from '../../editor/edit.ts';
import { ck } from '../../core/world/world.ts';
import { spawnAt } from '../tiles.ts';
import { plainLoading, unit } from '../loading.ts';
import { paint } from '../titleArt.ts';
import { frame } from './grid.ts';
import { skinVars } from './options.ts';

const el = $('solo');
/** на ПК игра начинается с нажатия: только по нему браузер даёт захватить мышь и открыть полный экран */
function show() {
  const S = unit(), F = frame(S); el.className = 'mc'; el.style.setProperty('--s', String(S)); skinVars(el);
  el.innerHTML = `<div class="scn blur"></div><div class="go" style="left:${F.x + (F.W / 2 - 100) * S}px;top:${Math.floor(F.H / 2 - 34) * S}px"><p>${esc(SOLO!.name)}</p><button class="mcB" data-go>${esc(t('soloGo'))}</button><button class="mcB" data-out>${esc(t('toTitle'))}</button></div>`; paint(el.firstElementChild as HTMLElement, st.dark); el.hidden = false; el.querySelector<HTMLElement>('[data-go]')!.focus({ preventScroll: true });
}
/** записать всё и выйти в главное меню — из мира и из редактора */
export async function toTitle() {
  if (going.on) return; plainLoading((mc.NAMES as Record<string, string>)['menu.savingLevel'] || t('loading')); saveCam();
  await flushWorld(); leave.ok = true; goTo('');
}
el.onclick = e => { const b = e.target as HTMLElement; if (b.closest('[data-go]')) play(); else if (b.closest('[data-out]')) toTitle(); };
addEventListener('resize', () => { if (!el.hidden) show(); });
$('soloB').onclick = () => { menu.hidden = true; toTitle(); };

// ─── В САМОМ МИРЕ ────────────────────────────────────────────────────────
/** место игрока; умер — в следующий раз начнёт с середины мира */
const place = (w = walker) => { if (w && !trip.on) store.set('mfb-pos', w.life?.dead ? '' : JSON.stringify([...w.over ? [w.over.x, w.over.y, w.over.z] : [w.x, w.y, w.z], w.yaw, w.pitch, w.flying])); };
/** где появляешься и возрождаешься: чанк — от генерации, место — первое сухое вокруг, как в игре (спираль по чанкам, верх столбика — не вода); запоминается один раз */
function land(): number[] | undefined {
  if (!world.endless) return; const p = spawnAt(); if (p.length > 2) return [p[0], p[2], p[1]]; let [x, z] = p, a = 0, b = 0, da = 0, db = -1;
  for (let i = 0, found = false; i < 121 && !found; i++) { const X = (p[0] >> 4) + a, Z = (p[1] >> 4) + b;
    if (world.chunks.has(ck(X >> 2, Z >> 2))) for (let q = 0; q < 256 && !found; q++) { const u = X * 16 + (q >> 4), v = Z * 16 + (q & 15); if (!/^minecraft:(water|lava)\b/.test(world.at(u, world.top(u, v), v) ?? 'minecraft:water')) { x = u; z = v; found = true; } }
    if (a === b || a < 0 && a === -b || a > 0 && a === 1 - b) [da, db] = [-db, da]; a += da; b += db; }
  if (!world.chunks.has(ck(x >> 6, z >> 6))) return [x, 100, z]; const y = world.top(x, z) + .5; store.set('mfb-spawn', JSON.stringify([x, z, y])); return [x, y, z];
}
function play() {
  el.hidden = true; if (walker) return; controls.target.set(0, 0, 0); enterWalk(land()); const w = walker!;
  try { const p = JSON.parse(store.get('mfb-pos') || 'null'); if (Array.isArray(p) && p.slice(0, 5).every(Number.isFinite)) { w.place(p[0], p[1], p[2]); w.yaw = p[3]; w.pitch = p[4]; w.flying = !!p[5] && w.mayfly; } else if (!SOLO!.over) void respawn(); /* умер и закрыл вкладку — к своей кровати */ } catch { } void arrive(w); // вкладку закрыли посреди перехода — досюда и дошли
}
const check = () => import('../../render/deep.ts');
/** картинка мира для списка — вид из глаз без кнопок и руки (в игре — icon.png, через 10 секунд после входа) */
function snap() {
  if (!walker || st.paused || document.hidden || walker.life?.dead) return void setTimeout(snap, 5000);
  requestAnimationFrame(() => { try { const c = document.createElement('canvas'), s = renderer.domElement, k = Math.min(s.width, s.height), was = renderer.autoClear; c.width = c.height = 96; renderer.autoClear = true; renderer.render(scene, cam); renderer.autoClear = was;
    c.getContext('2d')!.drawImage(s, (s.width - k) / 2, (s.height - k) / 2, k, k, 0, 0, 96, 96); store.set('mfb-icon', c.toDataURL('image/jpeg', .75)); } catch (e) { mc.noteErr(e); } });
}
/** мир загружен: на телефоне — сразу играть; на ПК — кнопка (мышь и полный экран браузер даёт только по нажатию) */
export function soloStart() {
  if (!SOLO) return;
  soloSave(soloList().map(w => w.id === SOLO!.id ? { ...w, t: Date.now() } : w)); document.title = SOLO.name + ' — MF-Blocks';
  addEventListener('pointerdown', async e => { const r = $('fps').getBoundingClientRect(); if (!walker || st.paused || document.pointerLockElement || (e.target as HTMLElement).closest?.('button') /* строка FPS заходит под кнопки вверху */ || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top - 6 || e.clientY > r.bottom + 10 || $('fps').hidden || !el.hidden) return; e.preventDefault(); e.stopImmediatePropagation(); try { (await check()).askCheck(); } catch (err) { // файла проверки на сайте уже нет: сайт обновился, а здесь открыта прежняя версия. Раньше тап молча ничего не делал (заметил пользователь 2026-12-29)
    console.error(err); const box = $('bench'); box.onclick = null; box.textContent = t('oldGame') + '\n'; box.hidden = false; for (const [name, f] of [[t('oldGameGo'), async () => { await flushWorld(); leave.ok = true; location.reload(); }], [t('close'), () => { box.hidden = true; }]] as [string, () => void][]) { const b = document.createElement('button'); b.textContent = name; b.onclick = ev => { ev.stopPropagation(); f(); }; box.append(b); } } }, true); setTimeout(() => check().catch(() => { }), 20000); /* заранее: пока файл этой версии на месте */ // тап по счётчику FPS (над ним — слой управления) — выбор проверки скорости; пока окна закрыты
  const p = spawnAt(); sendWild(SOLO.seed, world.endless ? [Math.round(p[0]), Math.round(p[2] ?? 63), Math.round(p[1])] : null, simNow());
  shadowFloor.position.y = world.min - .5; grid.position.y = world.min - .499;
  walkEnd.f = w => { place(w); toTitle(); }; addEventListener('pagehide', () => place()); document.addEventListener('visibilitychange', () => document.hidden && place()); setInterval(() => place(), 3000);
  addEventListener('keydown', e => { if (!el.hidden && !(e.target as HTMLElement).matches?.('input, textarea') && !($('set').hidden === false && e.code === 'Escape')) e.stopImmediatePropagation(); }, true); // клавиши редактора под окном не работают
  setTimeout(snap, 10000); if (walker) return; if (DESK.matches) show(); else play();
}

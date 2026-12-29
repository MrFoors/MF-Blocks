// Окно «Одиночный мир»: список миров, новый, удалить; в самом мире — ещё «Играть» и «В редактор». Мир открывается своим адресом (state.ts: SOLO)
import { SOLO, soloKeys, soloList, soloSave, st, store, type SoloWorld } from '../state.ts';
import { $, t } from '../text.ts';
import { esc, menu } from '../../editor/tools.ts';
import { DESK, controls, grid, shadowFloor } from '../../render/scene.ts';
import { enterWalk, leave, walkEnd, walker } from '../walk.ts';
import { goHome } from '../bed.ts';
import { flushWorld, soloUrl } from '../save.ts';
import { dataBox } from './projects.ts';
import { world, sendWild } from '../../editor/edit.ts';
import { ck } from '../../core/world/world.ts';
import { GEN } from '../../core/worldgen/endless.ts';
import { parseSeed } from '../../core/worldgen/seed.ts';
import { spawnAt } from '../tiles.ts';

const el = $('solo');
function show() {
  el.innerHTML = `<div id="soloBox"><div class="ph"><b>${esc(t('solo'))}</b>${SOLO ? '' : '<button data-x aria-label="close">✕</button>'}</div>
    ${SOLO ? `<div id="soloGo"><button data-go>▶ ${esc(t('soloGo'))}</button><button data-set>${esc(t('set'))}</button><button data-ed>${esc(t('soloEd'))}</button></div>` : ''}
    ${soloList().map(w => `<div class="pr${w.id === SOLO?.id ? ' on' : ''}" data-id="${esc(w.id)}"><div><b>${esc(w.name)}</b><small>${w.size ? `${w.size}×${w.size} · ` : ''}${w.id === SOLO?.id ? esc(t('soloHere')) : new Date(w.t).toLocaleString()}</small><small class="seed">${esc(t('soloSeed'))} ${esc(w.seed)}</small></div>${w.id === SOLO?.id ? '' : '<button class="del" aria-label="delete">🗑</button>'}</div>`).join('') || `<p>${esc(t('soloNone'))}</p>`}
    <button data-new>＋ ${esc(t('soloNew'))}</button></div>`;
  el.hidden = false;
}
/** другой мир или редактор — другой адрес; сначала дописываем этот. Не переходом, а перезагрузкой на новом адресе: страницу, с которой перешли, Chrome целиком держит в памяти на случай «Назад» (bfcache) — вместе с потоками, видеопамятью и миром.
 *  Каждый заход в мир прибавлял по игре: на компьютере после пяти переходов вкладка падала (замер 2026-12-27). Заодно «сторожа» прежнего мира (back.ts) уходят из истории: «Назад» из нового мира — выход, а не прежний мир */
async function open(id: string | null) {
  await flushWorld(); leave.ok = true; const n = history.state?.mfb;
  if (n) await new Promise<void>(ok => { addEventListener('popstate', e => { e.stopImmediatePropagation(); ok(); }, { capture: true, once: true }); history.go(-n); setTimeout(ok, 1000); });
  history.replaceState(null, '', location.pathname + (id ? '?world=' + id : '')); location.reload();
}
async function drop(w: SoloWorld) {
  soloSave(soloList().filter(x => x.id !== w.id)); try { for (const k of soloKeys(w.id)) localStorage.removeItem(k); } catch { }
  // и записи миров, которых в списке уже нет: прошлое удаление могли прервать
  const box = await dataBox, all = soloUrl(''), left = new Set(soloList().map(x => x.id)); for (const r of await box?.keys() ?? []) if (r.url.startsWith(all) && !left.has(r.url.slice(all.length).split('/')[0])) await box!.delete(r);
}
el.onclick = async e => {
  const b = e.target as HTMLElement, row = b.closest<HTMLElement>('[data-id]'), on = (a: string) => !!b.closest(`[data-${a}]`);
  if (!SOLO && (b === el || on('x'))) el.hidden = true;
  else if (on('go')) play(); else if (on('set')) $('setB').click(); else if (on('ed')) open(null);
  else if (on('new')) {
    const l = soloList(), name = prompt(t('soloQ'), `${t('soloNew')} ${l.length + 1}`)?.trim(); if (!name) return; const typed = prompt(t('soloSeedQ'), ''); if (typed === null) return;
    const w: SoloWorld = { id: Date.now().toString(36), name, seed: parseSeed(typed) ?? String(crypto.getRandomValues(new BigInt64Array(1))[0]), size: 0, t: Date.now(), gen: GEN }; // без краёв (решил пользователь 2026-12-25)
    soloSave([w, ...l]); open(w.id);
  } else if (row) {
    const w = soloList().find(x => x.id === row.dataset.id); if (!w) return;
    if (b.closest('.del')) { if (confirm(t('soloDel').replace('%', w.name))) { await drop(w); show(); } }
    else if (w.id === SOLO?.id) play(); else open(w.id);
  }
};
$('soloB').onclick = () => { menu.hidden = true; show(); };

// ─── В САМОМ МИРЕ ────────────────────────────────────────────────────────
/** место игрока; умер — в следующий раз начнёт с середины мира */
const place = (w = walker) => { if (w) store.set('mfb-pos', w.life?.dead ? '' : JSON.stringify([w.x, w.y, w.z, w.yaw, w.pitch, w.flying])); };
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
  try { const p = JSON.parse(store.get('mfb-pos') || 'null'); if (Array.isArray(p) && p.slice(0, 5).every(Number.isFinite)) { w.place(p[0], p[1], p[2]); w.yaw = p[3]; w.pitch = p[4]; w.flying = !!p[5] && w.mayfly; } else goHome(); /* умер и закрыл вкладку — к своей кровати */ } catch { }
}
const check = () => import('../../render/deep.ts');
/** мир загружен: на телефоне — сразу играть; на ПК — кнопка (мышь и полный экран браузер даёт только по нажатию) */
export function soloStart() {
  if (!SOLO) return;
  soloSave(soloList().map(w => w.id === SOLO!.id ? { ...w, t: Date.now() } : w)); document.title = SOLO.name + ' — MF-Blocks';
  addEventListener('pointerdown', async e => { const r = $('fps').getBoundingClientRect(); if (!walker || st.paused || document.pointerLockElement || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top - 6 || e.clientY > r.bottom + 10 || $('fps').hidden || !el.hidden) return; e.preventDefault(); e.stopImmediatePropagation(); try { (await check()).askCheck(); } catch (err) { // файла проверки на сайте уже нет: сайт обновился, а здесь открыта прежняя версия. Раньше тап молча ничего не делал (заметил пользователь 2026-12-29)
    console.error(err); const box = $('bench'); box.onclick = null; box.textContent = t('oldGame') + '\n'; box.hidden = false; for (const [name, f] of [[t('oldGameGo'), async () => { await flushWorld(); leave.ok = true; location.reload(); }], [t('close'), () => { box.hidden = true; }]] as [string, () => void][]) { const b = document.createElement('button'); b.textContent = name; b.onclick = ev => { ev.stopPropagation(); f(); }; box.append(b); } } }, true); setTimeout(() => check().catch(() => { }), 20000); /* заранее: пока файл этой версии на месте */ // тап по счётчику FPS (над ним — слой управления) — выбор проверки скорости; пока окна закрыты
  const p = spawnAt(); sendWild(SOLO.seed, world.endless ? [Math.round(p[0]), Math.round(p[2] ?? 63), Math.round(p[1])] : null, DESK.matches ? 8 : 5);
  el.classList.add('in'); shadowFloor.position.y = world.min - .5; grid.position.y = world.min - .499;
  walkEnd.f = w => { place(w); show(); }; addEventListener('pagehide', () => place()); document.addEventListener('visibilitychange', () => document.hidden && place()); setInterval(() => place(), 3000);
  addEventListener('keydown', e => { if (!el.hidden && !(e.target as HTMLElement).matches?.('input, textarea') && !($('set').hidden === false && e.code === 'Escape')) e.stopImmediatePropagation(); }, true); // клавиши редактора под окном не работают
  if (walker) return; if (DESK.matches) show(); else play();
}

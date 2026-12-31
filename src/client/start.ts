import { later } from './offline.ts';
import './ui/projects.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { loadInv } from './inv.ts';
import * as mc from '../core/assets/mc.ts';
import { SOLO, st, store } from './state.ts';
import { $, t, version } from './text.ts';
import { world } from '../editor/edit.ts';
import { undone, rebuild, setBudget, warmUp } from '../render/chunks.ts';
import { flushWorld, loadCam, loadWorld, saveCam } from './save.ts';
import { gfx, renderer, shown, veiled, wake } from '../render/scene.ts';
import { bare } from '../render/cull.ts';
import { lit } from '../render/lit.ts';
import { enterWalk, leave, walker } from './walk.ts';
import { icon, iconKey, loadIcons, ready, saveIcons } from '../render/icons.ts';
import { G, makeDark, sizeHud } from './ui/hotbar.ts';
import { loadFont } from './ui/font.ts';
import { loadStep, openLoading, plainLoading } from './loading.ts';
import { preload } from './preload.ts';
import { toast } from '../editor/tools.ts';
import './ui/rotate.ts';
import { soloStart } from './ui/solo.ts';
import { drawn, lookHome } from './tiles.ts';

// ─── СТАРТ ───────────────────────────────────────────────────────────────
// не Chromium (Firefox, Safari…) — внизу предупреждение: проверяем и отлаживаем под Chrome; ✕ — больше не показывать
const chromium = (navigator as any).userAgentData?.brands?.some(b => /Chromium/.test(b.brand)) || (/Chrome\/\d/.test(navigator.userAgent) && !/Firefox|FxiOS|CriOS/.test(navigator.userAgent));
if (!chromium && !store.get('mfb-browser-ok')) { const b = $('browser'); b.querySelector('span').textContent = t('browser'); b.hidden = false; b.querySelector('button').onclick = () => { b.hidden = true; store.set('mfb-browser-ok', '1'); }; }
addEventListener('error', e => mc.noteErr(e.error || e.message)); addEventListener('unhandledrejection', e => mc.noteErr(e.reason));
// ─── ВЕРНУЛИСЬ ИЗ ФОНА, А КАРТИНКИ НЕТ ───────────────────────────────────
// Android забирает память видеокарты у приложения в фоне (webglcontextlost): вместо мира — белый экран с грустным лицом.
// Обычно браузер отдаёт её обратно (three.js заливает всё заново); не отдал за 1,5 с — перезагружаемся сами: мир сохранён, прогулка — с того же места.
// Всё это время вместо белого экрана — экран загрузки
let gpuT: ReturnType<typeof setTimeout>, veil = false;
const lost = () => renderer.getContext().isContextLost();
function gpuCheck() {
  clearTimeout(gpuT); if (!lost()) return; if ($('load').hidden) { veil = true; if (SOLO) plainLoading(t('gpuBack')); else { $('loadT').textContent = t('gpuBack'); ($('prog').firstChild as HTMLElement).style.width = '0'; $('load').hidden = false; } }
  if (!document.hidden) gpuT = setTimeout(async () => {
    if (document.hidden || !lost()) return;
    sessionStorage.setItem('mfb-gpu', '' + Date.now());
    if (walker) sessionStorage.setItem('mfb-walk', JSON.stringify([walker.x, walker.y, walker.z, walker.yaw, walker.pitch, walker.flying])); else saveCam();
    await Promise.race([flushWorld().catch(() => {}), new Promise(r => setTimeout(r, 5000))]); leave.ok = true; location.reload();
  }, Math.max(1500, +(sessionStorage.getItem('mfb-gpu') || 0) + 20000 - Date.now())); // только что перезагружались — не по кругу, а через 20 с
}
renderer.domElement.addEventListener('webglcontextlost', gpuCheck); document.addEventListener('visibilitychange', gpuCheck); document.addEventListener('visibilitychange', () => { if (!document.hidden) mc.canvasesWiped(); });
renderer.domElement.addEventListener('webglcontextrestored', () => { mc.canvasesWiped(); clearTimeout(gpuT); renderer.shadowMap.needsUpdate = true; wake(); if (veil) { veil = false; requestAnimationFrame(() => requestAnimationFrame(() => { if (!lost()) $('load').hidden = true; })); } }); // убираем, когда кадр уже нарисован
function resumeWalk() { const s = sessionStorage.getItem('mfb-walk'); if (!s) return; sessionStorage.removeItem('mfb-walk');
  const [x, y, z, yaw, pitch, fly] = JSON.parse(s); enterWalk(); const w = walker!; w.place(x, y, z); w.yaw = yaw; w.pitch = pitch; w.flying = fly; }
export async function start() {
  if (SOLO) openLoading(); else { $('loadT').textContent = t('loading') + version + '…'; ($('prog').firstChild as HTMLElement).style.width = '0'; } $('retry').hidden = true;
  /** ход загрузки: у мира — одна полоса на всё (loading.ts), у редактора — надпись и своя полоса на каждую часть */
  const show = (part: Parameters<typeof loadStep>[0], k: number, text: string, detail = '') => { if (SOLO) return loadStep(part, k, detail); $('loadT').textContent = text; ($('prog').firstChild as HTMLElement).style.width = k * 100 + '%'; };
  // зависло — показываем, на каком шаге, и кнопку «Повторить» (а не вечную загрузку)
  let stage = 'res'; const dog = setTimeout(() => { $('loadT').textContent = t('fail') + ' [' + stage + '] ' + mc.diagText(); $('retry').hidden = false; }, 60000);
  try { await mc.load(version, st.lang); }
  catch (err) { clearTimeout(dog); console.error(err); $('loadT').textContent = t('fail') + ' [' + (err?.message || err) + ']'; $('retry').hidden = false; return; }
  if (SOLO) { loadStep('data', 1); loadFont().catch(mc.noteErr); } stage = 'world'; try { await loadWorld(done => { clearTimeout(dog); show('land', done, `${t(store.get('mfb-made') ? 'soloLoad' : 'soloGen')} ${Math.round(done * 100)}%`); }); } catch (err) { console.error(err); if (SOLO) { clearTimeout(dog); const slow = /^(storage|world chunk)$/.test(err?.message); $('loadT').textContent = slow ? t('failDisk') : t('fail') + ' [' + (err?.message || err) + ']'; $('retry').hidden = false; return; } } loadCam(); if (world.endless) lookHome();
  stage = 'icons';
  st.hotbar = st.hotbar.map(n => n && (mc.BLOCKS[mc.baseOf(n)] || mc.PALETTE.includes(mc.baseOf(n))) ? n : ''); loadInv(); st.cur = st.hotbar[st.slot]; // и рамки, картины
  // обычно ждём только то, что видно сразу: иконки хотбара и вкладок, модели блоков постройки, текстуры интерфейса —
  // остальные ~1000 иконок уже лежат в хранилище. Новый ресурспак / версия / отрисовка иконок — рисуем ВСЕ сразу здесь,
  // с полосой: потом инвентарь открывается готовым, а не пустыми клетками
  // готовые наборы иконок (ваниль, каждый набор паков…) — список: вернулся к прежнему набору — иконки уже в хранилище, полной перерисовки нет
  const ikey = iconKey(''), done0: string[] = (() => { try { const v = JSON.parse(store.get('mfb-icons')); return Array.isArray(v) ? v : []; } catch { return []; } })(), full = !done0.includes(ikey);
  const all = [...new Set([...st.hotbar.filter(Boolean), ...mc.TABS.map(tb => tb.icon), ...mc.PALETTE])]; // все иконки — до входа: из кэша это быстро, а инвентарь потом открывается сразу целиком
  let done = 0, known = false; // known — сколько иконок уже готово, известно
  const step = () => show('icons', done / all.length, `${t('icons')} ${done} / ${all.length}`, known && all.length - done > 100 ? `${t('icons')} ${done} / ${all.length}` : ''); // первый раз иконки рисуются долго — видно, сколько осталось
  step();
  await Promise.all([makeDark(), loadFont().catch(mc.noteErr)]);
  for (const g of ['sprites/hud/hotbar', 'sprites/hud/hotbar_selection', 'sprites/hud/hotbar_offhand_left', 'container/creative_inventory/tab_items', 'container/creative_inventory/tab_inventory', 'container/inventory', 'container/crafting_table', 'container/creative_inventory/tab_item_search', 'sprites/container/creative_inventory/scroller', 'sprites/container/creative_inventory/scroller_disabled', 'sprites/icon/search', ...[1,2,3,4,5,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_top_${k}${i}`)), ...[1,2,3,4,5,6,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_bottom_${k}${i}`))]) { new Image().src = G(g); new Image().src = mc.texUrl('gui/' + g); } // обе темы — переключение мгновенное
  stage = 'models'; await Promise.all(world.states().map(s => mc.template(s).catch(mc.noteErr)));
  stage = 'icons';
  clearTimeout(dog); // все иконки — дольше минуты на слабом телефоне, а полоса и так видна (зависшая иконка пропускается через 15 с)
  await loadIcons(); known = true; const had = ready.size; done = all.filter(n => ready.has(n)).length; step();
  const left = all.filter(n => !ready.has(n));
  for (let i = 0; i < left.length; i += 32) { await Promise.all(left.slice(i, i + 32).map(n => icon(n).then(() => { done++; }))); step(); }
  if (ready.size > had) saveIcons(); // появились новые (первый запуск, новый пак) — обновляем общую запись
  if (full) store.set('mfb-icons', JSON.stringify([ikey, ...done0].slice(0, 8)));
  // всё, что раньше догружалось после входа (рывки при полёте), — здесь, на экране загрузки:
  // модели блоков хотбара и тех, что меняют вид от соседей (заборы, стены, панели, провод…), и весь мир в пределах дальности
  stage = 'warm'; show('warm', 0, t('icons') + '…');
  const conn = [...new Set(world.states().map(s => mc.parse(s).name))].filter(n => mc.CONNECTS.test(n));
  // не дольше 20 с: что не успело — догрузится при постройке (раньше здесь можно было зависнуть навсегда)
  await Promise.all([mc.timed(Promise.all([...new Set([...st.hotbar.filter(Boolean), ...conn])].map(n => mc.warm(mc.blockOf(n) || n))), 20000, () => mc.noteErr('warm')),
    mc.timed(preload(), 20000, () => mc.noteErr('preload'))]); // то, что видно не сразу: оружие в руках, трещины, частицы, броня…
  await mc.timed(warmUp(), 20000, () => mc.noteErr('warm-up')); // вода, лава, огонь и программы шейдеров — без рывка при первой воде
  stage = 'world'; clearTimeout(dog); setBudget(60); rebuild();
  // бесконечный мир: ждём землю вокруг игрока и ещё чуть-чуть — вдруг успеет вся; остальное дорисуется в игре, от ближнего к дальнему
  if (world.endless) for (let t0 = 0, on = 1, end = performance.now() + 60000; on;) { const n = drawn(); if (n === 9) t0 ||= performance.now(); show('draw', n / 9, `${t('bWorld')} ${n} / 9`); if (t0 && (!undone() || performance.now() - t0 > 700) || performance.now() > end) on = 0; else await new Promise(r => requestAnimationFrame(r)); }
  const total = Math.max(1, undone());
  await new Promise<void>(r => { const chk = () => { show('draw', 1 - undone() / total, `${t('bWorld')} ${total - undone()} / ${total}`); undone() && !world.endless ? requestAnimationFrame(chk) : r(); }; chk(); });
  setBudget(8);
  if (SOLO && gfx.light !== false) await mc.timed((async () => { while (lit.litOn.value < 1) await new Promise(r => setTimeout(r, 30)); })(), 8000); // сперва темнота, потом мир: раньше он показывался светлым и темнел на глазах
  if (SOLO) { resumeWalk(); soloStart(); veiled.on = true; try { await mc.timed((async () => { const n = shown.n; while (shown.n < n + 2 || bare()) await new Promise(r => setTimeout(r, 15)); })(), 5000); } finally { veiled.on = false; } } // игрок уже на своём месте, и всё, что оттуда видно, — у видеокарты. Раньше экран убирали сразу, и земля под ногами ещё секунду, а то и дольше, была прозрачной (заметил пользователь 2026-12-30)
  clearTimeout(dog); $('load').hidden = true;
  if (st.stream) toast(t('streamAgain').replace('%', st.stream.name)); // весь мир: правки на месте, а файлы мира браузер не помнит
  if (!SOLO) { resumeWalk(); soloStart(); }
  if (SOLO) setTimeout(() => later(250), 20000); // чего нет без интернета — докачать потихоньку, когда мир уже устоялся
  sizeHud(); setTimeout(() => { mc.loadPaintings().catch(() => {}); }, 3000); // картины — для творческого окна, не спеша
}

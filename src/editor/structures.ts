import { ISLE, done, islePlan, islePut, isleStop, isleText } from './endIsland.ts';
import * as THREE from 'three';
import { st, store } from '../client/state.ts';
import { $, T, t } from '../client/text.ts';
import { icon } from '../render/icons.ts';
import { scene, wake } from '../render/scene.ts';
import * as mc from '../core/assets/mc.ts';
import { KINDS, gather, type Files } from '../core/structure/list.ts';
import { portions } from '../core/structure/portions.ts';
import { raise, type Raised } from '../core/structure/raise.ts';
import { edit, editAck, world } from './edit.ts';
import { IMG_I, hooks } from './selection.ts';
import { TI, esc, toast, ui } from './tools.ts';

// ─── СТРУКТУРЫ ИГРЫ (docs/structures.md) ─────────────────────────────────
// инструмент «Структура»: нажал в мире — коробка-призрак, «Поставить» — постройка игры вместе с жильцами и зоной, одной отменой.
// 🎲 — другая; число видно: то же число — та же постройка. «Ровнять» — подсыпать и срезать землю вокруг
Object.assign(T.ru, { struct: 'Структура', stLand: 'Суша', stSea: 'Море', stNether: 'Незер', stPortal: 'Разрушенные порталы', stTap: 'Нажмите, где поставить', stPut: 'Поставить', stOther: 'Другая', stEven: 'Ровнять', stNum: 'Число постройки', stBad: 'Нужно целое число', stLost: 'Не вся поместилась: земля тоньше постройки', stBusy: 'Ставим…', stNet: 'Файлы игры не загрузились — нужен интернет', s_swamp_hut: 'Хижина ведьмы', s_igloo: 'Иглу', s_shipwreck: 'Затонувший корабль', s_shipwreck_beached: 'Корабль на берегу', s_fortress: 'Крепость Незера', s_bastion_remnant: 'Развалины бастиона', s_nether_fossil: 'Окаменелость Незера', s_end_city: 'Город Края', s_pillager_outpost: 'Аванпост разбойников', s_ocean_ruin_cold: 'Холодные руины', s_ocean_ruin_warm: 'Тёплые руины', s_ruined_portal: 'Обычный портал', s_ruined_portal_desert: 'Портал в пустыне', s_ruined_portal_jungle: 'Портал в джунглях', s_ruined_portal_mountain: 'Портал в горах', s_ruined_portal_swamp: 'Портал на болоте', s_ruined_portal_ocean: 'Портал в океане', s_ruined_portal_nether: 'Портал в Незере', s_jungle_pyramid: 'Храм в джунглях', s_buried_treasure: 'Закопанный клад', stNone: 'Здесь не встанет: под песком нужен песчаник или камень', s_desert_pyramid: 'Пирамида в пустыне', s_stronghold: 'Крепость', s_trail_ruins: 'Руины троп', s_mansion: 'Лесной особняк', s_mineshaft: 'Шахта', s_mineshaft_mesa: 'Шахта в пустошах' });
Object.assign(T.uk, { struct: 'Структура', stLand: 'Суходіл', stSea: 'Море', stNether: 'Незер', stPortal: 'Зруйновані портали', stTap: 'Натисніть, де поставити', stPut: 'Поставити', stOther: 'Інша', stEven: 'Рівняти', stNum: 'Число споруди', stBad: 'Потрібне ціле число', stLost: 'Не вся вмістилася: земля тонша за споруду', stBusy: 'Ставимо…', stNet: 'Файли гри не завантажилися — потрібен інтернет', s_swamp_hut: 'Хатина відьми', s_igloo: 'Іглу', s_shipwreck: 'Затонулий корабель', s_shipwreck_beached: 'Корабель на березі', s_fortress: 'Незерська фортеця', s_bastion_remnant: 'Залишки бастіону', s_nether_fossil: 'Скам’янілість Незеру', s_end_city: 'Місто Краю', s_pillager_outpost: 'Аванпост розбійників', s_ocean_ruin_cold: 'Холодні руїни', s_ocean_ruin_warm: 'Теплі руїни', s_ruined_portal: 'Звичайний портал', s_ruined_portal_desert: 'Портал у пустелі', s_ruined_portal_jungle: 'Портал у джунглях', s_ruined_portal_mountain: 'Портал у горах', s_ruined_portal_swamp: 'Портал на болоті', s_ruined_portal_ocean: 'Портал в океані', s_ruined_portal_nether: 'Портал у Незері', s_jungle_pyramid: 'Храм у джунглях', s_buried_treasure: 'Закопаний скарб', stNone: 'Тут не стане: під піском потрібен пісковик або камінь', s_desert_pyramid: 'Піраміда в пустелі', s_stronghold: 'Фортеця', s_trail_ruins: 'Руїни стежок', s_mansion: 'Лісовий особняк', s_mineshaft: 'Шахта', s_mineshaft_mesa: 'Шахта в пустищах' });
Object.assign(T.en, { struct: 'Structure', stLand: 'Land', stSea: 'Sea', stNether: 'Nether', stPortal: 'Ruined Portals', stTap: 'Tap where to build', stPut: 'Build', stOther: 'Another', stEven: 'Level', stNum: 'Structure number', stBad: 'Enter a whole number', stLost: 'Did not fit: the ground is thinner than the structure', stBusy: 'Building…', stNet: 'Game files did not load — internet is needed', s_swamp_hut: 'Swamp Hut', s_igloo: 'Igloo', s_shipwreck: 'Shipwreck', s_shipwreck_beached: 'Beached Shipwreck', s_fortress: 'Nether Fortress', s_bastion_remnant: 'Bastion Remnant', s_nether_fossil: 'Nether Fossil', s_end_city: 'End City', s_pillager_outpost: 'Pillager Outpost', s_ocean_ruin_cold: 'Cold Ocean Ruins', s_ocean_ruin_warm: 'Warm Ocean Ruins', s_ruined_portal: 'Standard Portal', s_ruined_portal_desert: 'Desert Portal', s_ruined_portal_jungle: 'Jungle Portal', s_ruined_portal_mountain: 'Mountain Portal', s_ruined_portal_swamp: 'Swamp Portal', s_ruined_portal_ocean: 'Ocean Portal', s_ruined_portal_nether: 'Nether Portal', s_jungle_pyramid: 'Jungle Temple', s_buried_treasure: 'Buried Treasure', stNone: 'Does not fit here: needs sandstone or stone under the sand', s_desert_pyramid: 'Desert Pyramid', s_stronghold: 'Stronghold', s_trail_ruins: 'Trail Ruins', s_mansion: 'Woodland Mansion', s_mineshaft: 'Mineshaft', s_mineshaft_mesa: 'Badlands Mineshaft' });

const list = [...Object.keys(KINDS).filter(k => k !== 'monument' /* высота одна — у моря настоящего мира */ && (!KINDS[k].crawl || k === 'trail_ruins' || k === 'bastion_remnant')), ISLE], random = () => BigInt(Math.floor(Math.random() * 1e9));
let kind = list.includes(store.get('mfb-struct')) ? store.get('mfb-struct') : list[0], seed = random(), even = store.get('mfb-level') !== '0';
let at: [number, number] | null = null, busy = false, turn = 0, plan: Raised | null = null;

/** файлы игры для постройки (шаблоны, таблицы добычи) — при первом нажатии, дальше с устройства */
const loaded = new Map<string, Promise<Files>>();
const filesOf = (k: string) => { let p = loaded.get(k); if (!p) { loaded.set(k, p = gather(k, async path => (await mc.gameData(path)).arrayBuffer())); p.catch(() => loaded.delete(k)); } return p; };

/** посчитать, отдавая кадр каждые 8 мс: большая постройка не подвешивает телефон; начали новую — старую бросить */
async function run(x: number, z: number): Promise<Raised | null> {
  if (kind === ISLE) { turn++; return islePlan(x, z); } const my = ++turn; let files: Files; try { files = await filesOf(kind); } catch (e) { console.error(e); toast(t('stNet')); return null; } if (my !== turn) return null;
  const g = raise(world, kind, seed, x, z, even, files);
  for (let from = performance.now(); ;) { const r = g.next(); if (r.done) return my === turn ? r.value : null;
    if (performance.now() - from > 8) { await new Promise(f => setTimeout(f, 0)); if (my !== turn) return null; from = performance.now(); } }
}

// коробки: части будущей постройки — жёлтые, зоны, что уже стоят, — голубые; рёбра видны сквозь землю — клад и подвалы под ней
const ghosts = new THREE.Group(), zones = new THREE.Group(); scene.add(ghosts, zones);
const EDGE = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), CUBE = new THREE.BoxGeometry(1, 1, 1);
const YELLOW = new THREE.LineBasicMaterial({ color: 0xffd54a, transparent: true, depthTest: false }), BLUE = new THREE.LineBasicMaterial({ color: 0x4fc3ff, transparent: true, depthTest: false }), GLASS = new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: .16, depthWrite: false });
function outline(g: THREE.Group, b: number[], line: THREE.Material, fill?: THREE.Material) {
  for (const o of [new THREE.LineSegments(EDGE, line), ...(fill ? [new THREE.Mesh(CUBE, fill)] : [])]) {
    o.position.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2); o.scale.set(b[3] - b[0] + 1.04, b[4] - b[1] + 1.04, b[5] - b[2] + 1.04); g.add(o); }
}
let shown = '';
function draw() {
  const on = st.tool === 'struct' && !document.body.classList.contains('walking'); ghosts.visible = zones.visible = on; if (!on) { shown = ''; return wake(); }
  ghosts.clear(); for (const b of plan?.boxes ?? []) outline(ghosts, b, YELLOW, GLASS);
  const key = JSON.stringify([...world.zones]); if (key !== shown) { shown = key; zones.clear(); for (const z of world.zones.values()) for (const b of z.boxes) outline(zones, b, BLUE); }
  wake();
}
/** число выбрано случайно — можно взять другое, если постройка не помещается (подвал иглу глубже земли) */
let free = true;
async function look() {
  plan = null; if (!at) { ui(); return draw(); }
  for (const from = performance.now(); ;) { const r = await run(...at); if (!r || !at) return; if (r.lost && free && performance.now() - from < 400) { seed = random(); continue; } plan = r.cells.length ? r : null; if (r.lost) toast(t('stLost')); else if (!plan) toast(t('stNone')); break; }
  ui(); draw();
}
hooks.at = (x, z) => { if (done !== null) return; at = [Math.round(x), Math.round(z)]; look(); };

Object.assign(T.ru, { stStop: 'Отмена' }); Object.assign(T.uk, { stStop: 'Скасувати' }); Object.assign(T.en, { stStop: 'Cancel' });
/** полоска хода и «Отмена»: видна, пока постройка ставится, какой бы инструмент ни был в руках */
const work = document.createElement('div'); work.id = 'stWork'; work.hidden = true; document.body.append(work);
/** поставить порциями: следующая — когда ядро приняло прошлую, между ними — кадр. Всё вместе — один шаг истории, без обновлений соседей: как в игре при создании мира */
export async function build(list: [string, string | null][][]) {
  let stop = false, done = 0; const all = list.reduce((n, l) => n + l.length, 0), id = Math.floor(Math.random() * 2 ** 31), send = (l: [string, string | null][], i: number) => edit(l, false, true, undefined, undefined, undefined, [id, i, list.length]);
  if (list.length > 1) { work.innerHTML = `<div><i></i></div><span>0%</span><button>${esc(t('stStop'))}</button>`; work.querySelector('button')!.onclick = () => { stop = true; }; work.hidden = false; }
  try {
    for (let i = 0; i < list.length; i++) {
      const n = send(list[i], i); for (const from = performance.now(); editAck < n && performance.now() - from < 20000;) await new Promise(f => setTimeout(f, 4));
      if (list.length < 2) return; const p = Math.round((done += list[i].length) / all * 100) + '%'; work.querySelector('i')!.style.width = p; work.querySelector('span')!.textContent = p;
      await new Promise(f => setTimeout(f, 0)); if (stop && i < list.length - 1) { send([], -1); return; }
    }
  } finally { work.hidden = true; }
}
async function put() {
  if (busy && done !== null) return isleStop(); if (!at || busy) return; busy = true; ui();
  try {
    if (kind === ISLE) { await islePut(...at, seed, ui); at = null; plan = null; seed = random(); return; }
    const r = await run(...at); if (!r) return; if (!r.cells.length) return void toast(t(r.lost ? 'stLost' : 'stNone')); // земля могла измениться — считаем заново
    let n = 1; while (world.zones.has(String(n))) n++;
    await build(portions(r.cells, ...at, [['v:s:' + n, JSON.stringify(r.zone)]]));
    at = null; plan = null; seed = random(); free = true; // следующая — уже другая
  } finally { busy = false; ui(); draw(); setTimeout(draw, 300); }
}

new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ['class'] }); // ушёл гулять — без коробок
// список построек: по местам, с картинкой; новая постройка — строчка здесь (нет строчки — встанет в «Сушу» с картой)
const PLACES: Record<string, Record<string, string>> = { stLand: { swamp_hut: 'cauldron', igloo: 'snow_block', pillager_outpost: 'crossbow', desert_pyramid: 'chiseled_sandstone', jungle_pyramid: 'mossy_cobblestone', mineshaft: 'rail', mineshaft_mesa: 'dark_oak_fence', stronghold: 'end_portal_frame', trail_ruins: 'suspicious_gravel', mansion: 'dark_oak_log' }, stSea: { buried_treasure: 'chest', shipwreck: 'oak_boat', shipwreck_beached: 'oak_planks', ocean_ruin_cold: 'mossy_stone_bricks', ocean_ruin_warm: 'chiseled_sandstone' }, stNether: { fortress: 'nether_bricks', bastion_remnant: 'gilded_blackstone', nether_fossil: 'bone_block' },
  stPortal: { ruined_portal: 'obsidian', ruined_portal_desert: 'sand', ruined_portal_jungle: 'vine', ruined_portal_mountain: 'stone', ruined_portal_swamp: 'lily_pad', ruined_portal_ocean: 'crying_obsidian', ruined_portal_nether: 'netherrack' } };
const box = $('stList');
function openList() {
  const rest = list.filter(k => !Object.values(PLACES).some(p => k in p)), group = (g: string, ks: [string, string][]) => ks.length ? `<h4>${esc(t(g))}</h4><section>${ks.map(([k, i]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}"><img alt="" data-i="${i}"><span>${esc(t('s_' + k))}</span></button>`).join('')}</section>` : '';
  box.innerHTML = Object.entries(PLACES).map(([g, p]) => group(g, [...Object.entries(p).filter(([k]) => list.includes(k)), ...(g === 'stLand' ? rest.map((k): [string, string] => [k, 'filled_map']) : [])])).join('');
  for (const im of box.querySelectorAll('img')) icon(im.dataset.i!).then((u: string) => { if (u) im.src = u; });
  const top = $('selBar').getBoundingClientRect().top; box.style.bottom = innerHeight - top + 6 + 'px'; box.style.maxHeight = Math.min(top - 14, 460) + 'px'; // над самой панелью, где бы она ни стояла
  box.hidden = false; box.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
box.onclick = e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-k]'); if (!b) return; box.hidden = true; if (b.dataset.k === kind) return; kind = b.dataset.k!; store.set('mfb-struct', kind); ui(); look(); };
// касание мимо списка только закрывает его — постройка туда не ставится
addEventListener('pointerdown', e => {
  if (box.hidden || box.contains(e.target as Node) || (e.target as HTMLElement).closest?.('[data-a=stkind]')) return; box.hidden = true; e.stopPropagation(); e.preventDefault();
  const eat = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 600);
}, { capture: true });
addEventListener('resize', () => { box.hidden = true; });
addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { box.hidden = true; e.stopImmediatePropagation(); } }, { capture: true });

hooks.bar = ib => {
  setTimeout(draw, 0); if (st.tool !== 'struct') { at = plan = null; box.hidden = true; return ''; }
  return ib('stkind', TI.struct, t('s_' + kind)) + ib('stother', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01"/>', t('stOther'))
    + ib('stnum', '<path d="M9 4L7 20M17 4l-2 16M4 9h16M4 15h16"/>', String(seed)) + (kind === ISLE ? '' : ib('steven', '<path d="M3 16h18M5 12l3-4 4 3 3-5 4 6"/>', t('stEven'), even ? 'on' : ''))
    + (at ? ib('stput', IMG_I.ok, done !== null ? isleText() : t(busy ? 'stBusy' : 'stPut'), 'ok') : '');
};
hooks.act = a => {
  if (!a.startsWith('st')) return false;
  if (a === 'stkind') { if (box.hidden) openList(); else box.hidden = true; return true; }
  if (a === 'stother') { seed = random(); free = true; }
  if (a === 'stnum') { const v = prompt(t('stNum'), String(seed))?.trim(); if (v == null) return true; if (!/^-?\d{1,18}$/.test(v)) { toast(t('stBad')); return true; } seed = BigInt(v); free = false; }
  if (a === 'steven') { even = !even; store.set('mfb-level', even ? '1' : '0'); }
  if (a === 'stput') put(); else { ui(); look(); }
  return true;
};
addEventListener('keydown', e => { if (st.tool === 'struct' && e.key === 'Enter' && at && !(e.target as HTMLElement).closest?.('input,textarea')) put(); });
// остров Края встаёт — остальные кнопки подождут
PLACES.stEnd = { [ISLE]: 'end_crystal', end_city: 'purpur_block' };
{ const act = hooks.act; hooks.act = a => done !== null && a.startsWith('st') && a !== 'stput' || act(a); }

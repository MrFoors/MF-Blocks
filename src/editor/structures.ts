import { ISLE, done, islePlan, islePut, isleStop, isleText } from './endIsland.ts';
import * as THREE from 'three';
import { st, store } from '../client/state.ts';
import { T, t } from '../client/text.ts';
import { scene, wake } from '../render/scene.ts';
import * as mc from '../core/assets/mc.ts';
import { readNBT } from '../formats/nbt.ts';
import { KINDS, type Files } from '../core/structure/list.ts';
import { template } from '../core/structure/template.ts';
import { raise, type Raised } from '../core/structure/raise.ts';
import { edit, world } from './edit.ts';
import { IMG_I, hooks } from './selection.ts';
import { TI, toast, ui } from './tools.ts';

// ─── СТРУКТУРЫ ИГРЫ (docs/structures.md) ─────────────────────────────────
// инструмент «Структура»: нажал в мире — коробка-призрак, «Поставить» — постройка игры вместе с жильцами и зоной, одной отменой.
// 🎲 — другая; число видно: то же число — та же постройка. «Ровнять» — подсыпать и срезать землю вокруг
Object.assign(T.ru, { struct: 'Структура', stTap: 'Нажмите, где поставить', stPut: 'Поставить', stOther: 'Другая', stEven: 'Ровнять', stNum: 'Число постройки', stBad: 'Нужно целое число', stLost: 'Не вся поместилась: земля тоньше постройки', stBusy: 'Ставим…', stNet: 'Файлы игры не загрузились — нужен интернет', s_swamp_hut: 'Хижина ведьмы', s_igloo: 'Иглу' });
Object.assign(T.uk, { struct: 'Структура', stTap: 'Натисніть, де поставити', stPut: 'Поставити', stOther: 'Інша', stEven: 'Рівняти', stNum: 'Число споруди', stBad: 'Потрібне ціле число', stLost: 'Не вся вмістилася: земля тонша за споруду', stBusy: 'Ставимо…', stNet: 'Файли гри не завантажилися — потрібен інтернет', s_swamp_hut: 'Хатина відьми', s_igloo: 'Іглу' });
Object.assign(T.en, { struct: 'Structure', stTap: 'Tap where to build', stPut: 'Build', stOther: 'Another', stEven: 'Level', stNum: 'Structure number', stBad: 'Enter a whole number', stLost: 'Did not fit: the ground is thinner than the structure', stBusy: 'Building…', stNet: 'Game files did not load — internet is needed', s_swamp_hut: 'Swamp Hut', s_igloo: 'Igloo' });

const list = [...Object.keys(KINDS), ISLE], random = () => BigInt(Math.floor(Math.random() * 1e9));
let kind = list.includes(store.get('mfb-struct')) ? store.get('mfb-struct') : list[0], seed = random(), even = store.get('mfb-level') !== '0';
let at: [number, number] | null = null, busy = false, turn = 0, plan: Raised | null = null;

/** файлы игры для постройки (шаблоны, таблицы добычи) — при первом нажатии, дальше с устройства */
const loaded = new Map<string, Promise<Files>>();
async function fetchFiles(kind: string): Promise<Files> {
  const k = KINDS[kind], gz = async (r: Response) => { const b = await r.arrayBuffer(); return new Uint8Array(b)[0] === 0x1f ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; };
  const all = <T>(l: string[] | undefined, f: (n: string) => Promise<T>) => Promise.all((l ?? []).map(async n => [n, await f(n)] as const)).then(e => Object.fromEntries(e) as Record<string, T>);
  const [templates, loot] = await Promise.all([all(k.templates, async n => template(readNBT(await gz(await mc.gameData(`structure/${n}.nbt`))))), all(k.loot, async n => (await mc.gameData(`loot_table/${n}.json`)).json())]);
  return { templates, loot };
}
const filesOf = (k: string) => { let p = loaded.get(k); if (!p) { loaded.set(k, p = fetchFiles(k)); p.catch(() => loaded.delete(k)); } return p; };

/** посчитать, отдавая кадр каждые 8 мс: большая постройка не подвешивает телефон; начали новую — старую бросить */
async function run(x: number, z: number): Promise<Raised | null> {
  if (kind === ISLE) { turn++; return islePlan(x, z); } const my = ++turn; let files: Files; try { files = await filesOf(kind); } catch (e) { console.error(e); toast(t('stNet')); return null; } if (my !== turn) return null;
  const g = raise(world, kind, seed, x, z, even, files);
  for (let from = performance.now(); ;) { const r = g.next(); if (r.done) return my === turn ? r.value : null;
    if (performance.now() - from > 8) { await new Promise(f => setTimeout(f, 0)); if (my !== turn) return null; from = performance.now(); } }
}

// коробки: части будущей постройки — жёлтые, зоны, что уже стоят, — голубые
const ghosts = new THREE.Group(), zones = new THREE.Group(); scene.add(ghosts, zones);
const EDGE = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), CUBE = new THREE.BoxGeometry(1, 1, 1);
const YELLOW = new THREE.LineBasicMaterial({ color: 0xffd54a }), BLUE = new THREE.LineBasicMaterial({ color: 0x4fc3ff }), GLASS = new THREE.MeshBasicMaterial({ color: 0xffd54a, transparent: true, opacity: .16, depthWrite: false });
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
  for (let i = 0; ; i++) { const r = await run(...at); if (!r || !at) return; if (r.lost && free && i < 16) { seed = random(); continue; } plan = r; if (r.lost) toast(t('stLost')); break; }
  ui(); draw();
}
hooks.at = (x, z) => { if (done !== null) return; at = [Math.round(x), Math.round(z)]; look(); };

async function put() {
  if (busy && done !== null) return isleStop(); if (!at || busy) return; busy = true; ui();
  try {
    if (kind === ISLE) { await islePut(...at, seed, ui); at = null; plan = null; seed = random(); return; }
    const r = await run(...at); if (!r) return; // земля могла измениться — считаем заново
    let n = 1; while (world.zones.has(String(n))) n++;
    edit([...r.cells, ['v:s:' + n, JSON.stringify(r.zone)]], false, true); // без обновлений соседей: как в игре при создании мира
    at = null; plan = null; seed = random(); free = true; // следующая — уже другая
  } finally { busy = false; ui(); draw(); setTimeout(draw, 300); }
}

new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ['class'] }); // ушёл гулять — без коробок
hooks.bar = ib => {
  setTimeout(draw, 0); if (st.tool !== 'struct') { at = plan = null; return ''; }
  return ib('stkind', TI.struct, t('s_' + kind)) + ib('stother', '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01"/>', t('stOther'))
    + ib('stnum', '<path d="M9 4L7 20M17 4l-2 16M4 9h16M4 15h16"/>', String(seed)) + (kind === ISLE ? '' : ib('steven', '<path d="M3 16h18M5 12l3-4 4 3 3-5 4 6"/>', t('stEven'), even ? 'on' : ''))
    + (at ? ib('stput', IMG_I.ok, done !== null ? isleText() : t(busy ? 'stBusy' : 'stPut'), 'ok') : '');
};
hooks.act = a => {
  if (!a.startsWith('st')) return false;
  if (a === 'stkind') { kind = list[(list.indexOf(kind) + 1) % list.length]; store.set('mfb-struct', kind); } // ponytail: по кругу; станет много — список
  if (a === 'stother') { seed = random(); free = true; }
  if (a === 'stnum') { const v = prompt(t('stNum'), String(seed))?.trim(); if (v == null) return true; if (!/^-?\d{1,18}$/.test(v)) { toast(t('stBad')); return true; } seed = BigInt(v); free = false; }
  if (a === 'steven') { even = !even; store.set('mfb-level', even ? '1' : '0'); }
  if (a === 'stput') put(); else { ui(); look(); }
  return true;
};
addEventListener('keydown', e => { if (st.tool === 'struct' && e.key === 'Enter' && at && !(e.target as HTMLElement).closest?.('input,textarea')) put(); });
// остров Края встаёт — остальные кнопки подождут
{ const act = hooks.act; hooks.act = a => done !== null && a.startsWith('st') && a !== 'stput' || act(a); }

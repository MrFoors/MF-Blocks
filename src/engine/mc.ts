// Ресурсы Minecraft (misode/mcmeta через raw.githubusercontent) → геометрия three.js.
// Сами текстуры не лежат в репозитории — грузятся в браузере при запуске.
import { collisionOf } from './collision.ts';
import * as THREE from 'three';
import { ENT_ITEMS } from './entities.ts';
import { TAB_ORDER, VNAME, VCOLOR, VCOMP } from './tabs.ts';
import { cutoutMips } from './mips.ts';
import { decodePNG } from './png.ts';
import { unzip } from './zip.ts';
import { matches, parseRule, type Rule } from './ctm.ts';
export { inBlocks } from './ctm.ts';
import { merge, touchesBlocks, type Files, type PackInfo } from './packs.ts';

export const VERSIONS = ['26.3', '1.21.11'];
const RAW = 'https://raw.githubusercontent.com/misode/mcmeta/';
const LANGF = { ru: 'ru_ru', uk: 'uk_ua', en: 'en_us' };
let BASE = '', VER = '';
export let BLOCKS: Record<string, { props: Record<string, string[]>, def: Record<string, string> }> = {};   // name -> {props:{k:[v]}, def:{k:v}}
export let PALETTE = [];  // блоки, у которых есть предмет (как в творческом)
export let NAMES = {};
export let DATA_VERSION = 0;

const memo = new Map();
const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
// всё скачанное кладётся в хранилище браузера (Cache API): второй заход — без сети
// хранилище браузера может зависнуть, а не ответить ошибкой (Firefox на части телефонов — загрузка вставала навсегда):
// ждём не дольше 3 с, дальше работаем без него
export const timed = <T>(p: Promise<T> | undefined, ms = 3000, late?: () => void): Promise<T | null> => Promise.race([Promise.resolve(p).then(v => v ?? null, () => null), new Promise<null>(r => setTimeout(() => { late?.(); r(null); }, ms))]);
export const cacheOpen = (n: string): Promise<Cache | null> => { try { return timed(globalThis.caches?.open(n)); } catch { return Promise.resolve(null); } }; // в приватном окне caches может бросить сразу
let cbox: Cache | null = null, slow = 0, boxOk = false;
// хранилище не ответило ни разу и уже 5 раз молчит — оно зависло (бывает в Firefox): дальше без него, иначе каждый файл ждёт 3 с.
// Хоть раз ответило — значит, живое, просто медленное под нагрузкой (Chrome): не отключаем, иначе ничего не сохраняется
const slowBox = () => { if (!boxOk && ++slow >= 5) cbox = null; };
// счётчики для экрана загрузки: если встанет — видно, на чём (сеть, разбор PNG, текстуры) и первые ошибки
export const diag = { net: 0, netOk: 0, png: 0, pngOk: 0, tex: 0, texOk: 0, errs: [] as string[] };
export const diagText = () => `net ${diag.netOk}/${diag.net} png ${diag.pngOk}/${diag.png} tex ${diag.texOk}/${diag.tex}` + (diag.errs.length ? ' | ' + diag.errs.join(' | ') : '');
export async function cfetch(u) {
  if (PACK && u.startsWith(BASE)) { // файл из ресурспаков игрока — поверх ванильного; '@id/путь' — именно из этого пака (плитки CTM)
    const rel = u.slice(BASE.length), at = rel[0] === '@' ? rel.indexOf('/') : -1;
    const own = at > 0 ? PACKS.find(p => p.id === rel.slice(1, at))?.files.get(rel.slice(at + 1)) : PACK.get(rel);
    if (own) return new Response(await own()); if (at > 0) return new Response(null, { status: 404 });
  }
  if (cbox) { // тело читаем тоже с ожиданием не дольше 3 с; не дождались — этот файл из сети. Хранилище НЕ выключаем: под нагрузкой
    // (сотни файлов разом) оно отвечает медленно, и раньше после первого же такого раза отключалось до конца — ничего не сохранялось
    // (иконки, файлы игры), и каждый запуск грузил и рисовал всё заново
    const hit = await timed(cbox.match(u).then(r => (boxOk = true, r)), 3000, slowBox), b = hit && await timed(hit.arrayBuffer(), 3000, slowBox);
    if (b) return new Response(b);
  }
  // тело читаем целиком сами, а в хранилище кладём копию байтов — без clone(): в Firefox «раздвоенный» ответ мог встать,
  // если хранилище не дочитывает свою половину. Сеть молчит 20 с — обрываем
  diag.net++; const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(u, { signal: ac.signal }), b = await r.arrayBuffer(); diag.netOk++;
    if (r.ok && cbox) cbox.put(u, new Response(b.slice(0))).catch(() => {}); // не ждём: запись в хранилище не держит загрузку
    return new Response(b, { status: r.status });
  } finally { clearTimeout(tm); }
}
export const cacheGet = async k => { const r = cbox && await timed(cbox.match(k).then(r => (boxOk = true, r)), 3000, slowBox); return r ? timed(r.text(), 3000, slowBox) : null; };
export const cachePut = (k, v) => cbox?.put(k, new Response(v)).catch(() => {});
const json = u => once(u, () => cfetch(u).then(r => { if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); }));
const rid = s => String(s).replace('minecraft:', '');

// ресурспаки игрока (.zip из Minecraft), как в игре: несколько, каждый вкл/выкл, порядок (верхний главный), ручной выбор
// спорных текстур — packs.ts. Сами паки — в хранилище браузера, список и выбор — в localStorage
const PACK_URL = 'https://mfb.local/pack', pkey = (id: string) => PACK_URL + '/' + encodeURIComponent(id);
let PACK: Map<string, () => Promise<Blob>> | null = null, OWNER = new Map<string, string>(), PACKS: { id: string, name: string, files: Files }[] = [];
export let packName = '', packId = '';
async function readPack(f: Blob): Promise<Files> {
  const z = await unzip(f), m = new Map();
  for (const [n, get] of z) { const i = n.indexOf('assets/minecraft/'); if (i >= 0 && !n.endsWith('/')) m.set(n.slice(i + 17), get); } // пак бывает вложен в папку
  if (!m.size) throw new Error('no assets/minecraft');
  return m;
}
const lsGet = (k: string, d: any) => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
export const packList = (): PackInfo[] => lsGet('mfb-packs', []);
export const savePacks = (l: PackInfo[]) => { try { localStorage.setItem('mfb-packs', JSON.stringify(l)); } catch {} };
export const packPicks = (): Record<string, string> => lsGet('mfb-pack-picks', {});
export const savePicks = (p: Record<string, string>) => { try { localStorage.setItem('mfb-pack-picks', JSON.stringify(p)); } catch {} };
// новый пак — наверх списка и включён. Не пак или не меняет ни одного блока — ошибка ('nopack' / 'noblocks'), ничего не сохраняется
export async function addPack(f: File) {
  let files: Files; try { files = await readPack(f); } catch { throw new Error('nopack'); }
  if (!touchesBlocks(files.keys())) throw new Error('noblocks');
  const id = f.size + '-' + f.lastModified, c = await caches.open('mfb-pack');
  await c.put(pkey(id), new Response(f));
  savePacks([{ id, name: f.name, on: true }, ...packList().filter(p => p.id !== id)]);
}
export async function delPack(id: string) {
  await (await caches.open('mfb-pack')).delete(pkey(id)); savePacks(packList().filter(p => p.id !== id));
  const pk = packPicks(); for (const k in pk) if (pk[k] === id) delete pk[k]; savePicks(pk);
}
// текстура пака для экрана конфликтов (пак должен быть включён)
export const packFile = (id: string, path: string) => PACKS.find(p => p.id === id)?.files.get(path)?.();
export const packOwner = (path: string) => OWNER.get(path);
export const loadedPacks = () => PACKS; // включённые паки, как загружены сейчас (порядок — сверху вниз)
async function loadPacks() {
  const c = await cacheOpen('mfb-pack'); if (!c) return;
  const old = await timed(c.match(PACK_URL)); // один пак старой версии — в список
  if (old) { const id = old.headers.get('x-id') || 'old', name = decodeURIComponent(old.headers.get('x-name') || 'pack.zip');
    await c.put(pkey(id), new Response(await old.blob())); await c.delete(PACK_URL); savePacks([{ id, name, on: true }, ...packList().filter(p => p.id !== id)]); }
  for (const p of packList().filter(p => p.on)) {
    try { const r = await timed(c.match(pkey(p.id)), 10000); if (r) PACKS.push({ id: p.id, name: p.name, files: await readPack(await r.blob()) }); } catch (e) { console.error(e); }
  }
  if (!PACKS.length) return;
  const picks = packPicks(), m = merge(PACKS, picks);
  PACK = new Map([...m].map(([k, [get]]) => [k, get])); OWNER = new Map([...m].map(([k, [, id]]) => [k, id]));
  packName = PACKS.map(p => p.name).join(' + ');
  packId = PACKS.map(p => p.id).join('+') + (Object.keys(picks).length ? '#' + [...JSON.stringify(picks)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 0) : ''); // иконки — свои на каждый набор
}
export async function load(version, lang) {
  BASE = `${RAW}${version}-assets/assets/minecraft/`;
  await loadPacks().catch(e => console.error(e));
  cbox = await cacheOpen('mfb-' + version);
  const [blocks, items, ver] = await Promise.all([
    json(`${RAW}${version}-summary/blocks/data.min.json`),
    json(`${RAW}${version}-registries/item/data.min.json`),
    json(`${RAW}${version}-summary/version.json`),
    loadNames(lang),
  ]);
  BLOCKS = {};
  for (const n in blocks) BLOCKS[n] = { props: blocks[n][0], def: blocks[n][1] };
  const it = new Set(items);
  PALETTE = [...Object.keys(BLOCKS).filter(n => it.has(n) && !/^(air|cave_air|void_air)$/.test(n)), ...items.filter(n => !BLOCKS[n] && n !== 'air')]; // все предметы игры: блоки, потом остальные (как в поиске творческого)
  VER = version; PAINTINGS = null;
  DATA_VERSION = ver.data_version;
}
export async function loadNames(lang) { NAMES = await json(BASE + `lang/${LANGF[lang]}.json`); }
export const nameOf = n => { if (VNAME[n]) return VNAME[n]; const v = varOf(n); n = baseOf(n); const s = NAMES['block.minecraft.' + n] || NAMES['item.minecraft.' + n] || n.replace(/_/g, ' ');
  if (v == null) return s;
  const L = (k: string, d = k) => NAMES[k] || d, lvl = (x: number) => L('enchantment.level.' + x, String(x)); // уровень — римскими, как в игре
  const what = n === 'painting' ? L('painting.minecraft.' + v + '.title', v) : n === 'light' ? v : n === 'test_block' ? L('test_block.mode.' + v, v)
    : n === 'enchanted_book' ? v.split('.').reduce((a: string[], x, i, A) => i % 2 ? a : [...a, L('enchantment.minecraft.' + x, x) + ' ' + lvl(+A[i + 1])], []).join(', ')
    : n === 'goat_horn' ? L('instrument.minecraft.' + v, v) : n === 'suspicious_stew' ? v.split('.').map(x => L('effect.minecraft.' + x, x)).join(', ')
    : n === 'firework_rocket' ? L('item.minecraft.firework_rocket.flight', '') + ' ' + v : n === 'ominous_bottle' ? lvl(+v + 1) : v;
  return n === 'firework_rocket' ? s + ' (' + what.trim() + ')' : s + (n === 'light' ? ' ' : ': ') + what; };

// ─── ВКЛАДКИ КАК В ТВОРЧЕСКОМ ────────────────────────────────────────────
// Mojang задаёт вкладки в коде, а не в ресурсах — состав и порядок выгружены из игры (tabs.ts, мод MF-GameDump).
// Как в игре: 5 вкладок сверху, 6 снизу; key — название из файлов языка (itemGroup.<key>)
export const TABS = [
  { id: 'buildingBlocks', icon: 'bricks', key: 'buildingBlocks' },
  { id: 'coloredBlocks', icon: 'cyan_wool', key: 'coloredBlocks' },
  { id: 'natural', icon: 'grass_block', key: 'natural' },
  { id: 'functional', icon: 'crafting_table', key: 'functional' },
  { id: 'redstone', icon: 'redstone_torch', key: 'redstone' },
  { id: 'tools', icon: 'diamond_pickaxe', key: 'tools', bottom: true },
  { id: 'combat', icon: 'netherite_sword', key: 'combat', bottom: true },
  { id: 'food', icon: 'golden_apple', key: 'foodAndDrink', bottom: true },
  { id: 'ingredients', icon: 'iron_ingot', key: 'ingredients', bottom: true },
  { id: 'spawnEggs', icon: 'pig_spawn_egg', key: 'spawnEggs', bottom: true },
  { id: 'op', icon: 'command_block', key: 'op', bottom: true },
];
// предмет, который ставит блок под другим именем (как BlockItem в игре): пыль → провод, семена → росток, ведро → жидкость
export const ITEM_BLOCK: Record<string, string> = { redstone: 'redstone_wire', string: 'tripwire', wheat_seeds: 'wheat', carrot: 'carrots', potato: 'potatoes', beetroot_seeds: 'beetroots',
  pumpkin_seeds: 'pumpkin_stem', melon_seeds: 'melon_stem', sweet_berries: 'sweet_berry_bush', glow_berries: 'cave_vines', cocoa_beans: 'cocoa', torchflower_seeds: 'torchflower_crop',
  pitcher_pod: 'pitcher_crop', water_bucket: 'water', lava_bucket: 'lava', powder_snow_bucket: 'powder_snow' };
const BLOCK_ITEM = Object.fromEntries(Object.entries(ITEM_BLOCK).map(([i, b]) => [b, i]));
// варианты предмета — как в игре, один предмет с разным содержимым: «light#15» (свет уровня 15), «test_block#log», «painting#earth»
export const baseOf = (n: string) => n && n.split('#')[0];
export const varOf = (n: string) => n?.split('#')[1];
const VAR_PROP: Record<string, string> = { light: 'level', test_block: 'mode' }; // вариант — свойство блока
export const varProps = (n: string) => { const b = baseOf(n), v = varOf(n); return v != null && VAR_PROP[b] ? { [VAR_PROP[b]]: v } : null; };
// компоненты предмета (для рамки в схеме): из выгрузки; свет и тестовый блок — состояние блока
export const compOf = (n: string): any => VCOMP[n] || (varProps(n) ? { 'minecraft:block_state': varProps(n) } : null);
export const fromComp = (id: string, c: any): string => { const j = JSON.stringify(c); for (const k in VCOMP) if (baseOf(k) === id && JSON.stringify(VCOMP[k]) === j) return k;
  const bs = c?.['minecraft:block_state'], p = VAR_PROP[id]; return bs && p && bs[p] != null ? id + '#' + bs[p] : id; };
export const vary = (n: string, s: string) => { const o = varProps(n); if (!o || !s) return s; const { name, props } = parse(s); return str(name, { ...props, ...o }); }; // состояние блока с вариантом предмета
export const blockOf = (n: string) => { n = baseOf(n); const b = n && (ITEM_BLOCK[n] || n); return b && BLOCKS[b] ? b : null; }; // что ставит предмет (null — не блок: меч, яблоко…)
export const itemOf = (b: string) => BLOCK_ITEM[b] || b; // блок в мире → предмет (пипетка)
// вкладка как в игре: свет — 16 уровней, тестовый блок — 4 режима, картины — каждая отдельно (в «Инструментах оператора» — те,
// что не появляются при установке: Земля, Вода, Огонь, Ветер). Зелья, стрелы с эффектом… — пока по одному (нужна выгрузка содержимого)
const TEST_MODES = ['start', 'log', 'fail', 'accept'];
export function tabItems(tab) {
  const has = new Set(PALETTE), seen: Record<string, number> = {}, out: string[] = [];
  for (const n of TAB_ORDER[tab.id]) {
    if (!has.has(baseOf(n))) continue;
    if (n.includes('#')) { out.push(n); continue; } // новая выгрузка MF-GameDump — варианты уже с содержимым
    const k = seen[n] = (seen[n] ?? -1) + 1;
    if (n === 'light') out.push('light#' + (15 - k));
    else if (n === 'test_block') out.push('test_block#' + TEST_MODES[k]);
    else if (n === 'painting' && PAINTINGS) { if (!k) out.push(...paintingsSorted(tab.id !== 'op').map(v => 'painting#' + v.id)); }
    else if (!k) out.push(n);
  }
  return [...new Set(out)];
}
// порядок картин во вкладке — как в игре: по площади, потом по ширине
const paintingsSorted = (placeable: boolean) => PAINTINGS!.filter(v => !!v.placeable === placeable).sort((a, b) => a.w * a.h - b.w * b.h || a.w - b.w);

// сколько предметов в стопке (компонент max_stack_size, по всем предметам игры) — грузится при первом вопросе
let STACK: Record<string, number> | null = null;
export async function maxStack(n: string) {
  if (!STACK) STACK = await json(`${RAW}${VER}-summary/item_components/data.min.json`).then(d => Object.fromEntries(Object.entries(d).map(([k, v]: any) => [k, v['minecraft:max_stack_size'] ?? 64]))).catch(() => null);
  return STACK?.[baseOf(n)] ?? 64;
}
// ─── СОСТОЯНИЯ ──────────────────────────────────────────────────────────
export function parse(state) {
  const m = /^(?:minecraft:)?([^\[]+)(?:\[(.*)\])?$/.exec(state);
  const name = m[1], props = { ...(BLOCKS[name]?.def || {}) };
  if (m[2]) for (const kv of m[2].split(',')) { const [k, v] = kv.split('='); props[k] = v; }
  return { name, props };
}
export function str(name, props) {
  const ks = Object.keys(props).sort();
  return 'minecraft:' + name + (ks.length ? '[' + ks.map(k => k + '=' + props[k]).join(',') + ']' : '');
}

// ─── МОДЕЛИ И ТЕКСТУРЫ ───────────────────────────────────────────────────
async function model(id) {
  id = rid(id);
  if (id.startsWith('builtin/')) return { textures: {}, elements: null, display: {} };
  return once('m' + id, async () => {
    const m = await json(BASE + 'models/' + id + '.json');
    const p = m.parent ? await model(m.parent) : { textures: {}, elements: null, display: {} };
    return { textures: { ...p.textures, ...m.textures }, elements: m.elements || p.elements, display: { ...p.display, ...m.display }, gui_light: m.gui_light || p.gui_light }; // display — как держать предмет: в руке, в рамке (fixed)…
  });
}
function resolve(tx, ref) {
  for (let i = 0; i < 10 && ref; i++) {
    if (typeof ref === 'object') ref = ref.sprite;
    if (typeof ref === 'string' && ref.startsWith('#')) ref = tx[ref.slice(1)]; else break;
  }
  return typeof ref === 'string' ? rid(ref) : null;
}
function missing() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 2;
  const g = cv.getContext('2d'); g.fillStyle = '#f0f'; g.fillRect(0, 0, 2, 2); g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); g.fillRect(1, 1, 1, 1);
  return cv;
}
// последняя ошибка — показывается на экране загрузки, если она встала (в телефонном Firefox консоли не видно)
export let lastErr = '';
export const noteErr = (e: any) => { lastErr = String(e?.message || e).slice(0, 160); if (diag.errs.length < 3 && !diag.errs.includes(lastErr.slice(0, 60))) diag.errs.push(lastErr.slice(0, 60)); console.error(e); };
// ─── АНИМИРОВАННЫЕ ТЕКСТУРЫ (вода, лава, огонь, портал…) ─────────────────
// как SpriteContents в игре: картинка — кадры столбиком (или сеткой), описание — рядом в .png.mcmeta: frametime (тиков на кадр, по умолчанию 1),
// frames (порядок, у кадра может быть своё время), interpolate (плавный переход), width/height кадра. Показ — app/anim.ts, 20 тиков в секунду
export const ANIMS: THREE.Texture[] = [];
async function animOf(path: string, im: { w: number, h: number, data: Uint8Array | Uint8ClampedArray }) {
  const r = await cfetch(BASE + (path.startsWith('optifine/') || path[0] === '@' ? '' : 'textures/') + path + '.png.mcmeta'); if (!r.ok) return null;
  const a = (await r.json())?.animation; if (!a) return null;
  const fw = a.width ?? (a.height ? im.w : Math.min(im.w, im.h)), fh = a.height ?? (a.width ? im.h : Math.min(im.w, im.h));
  if (fw !== im.w || fh !== im.w) return null; // кадры не квадратные по ширине картинки — не поддерживаем (в игре таких почти нет)
  const cols = Math.floor(im.w / fw), total = cols * Math.floor(im.h / fh), def = a.frametime ?? 1;
  const seq = (a.frames ?? [...Array(total).keys()]).map((f: any) => typeof f === 'number' ? { i: f, t: def } : { i: f.index, t: f.time ?? def }).filter((f: any) => f.t > 0 && f.i >= 0 && f.i < total);
  if (seq.length <= 1) return null;
  const frame = (i: number) => { const d = new Uint8Array(fw * fh * 4), x0 = i % cols * fw, y0 = Math.floor(i / cols) * fh; // строки снизу вверх, как ждёт WebGL
    for (let y = 0; y < fh; y++) d.set(im.data.subarray(((y0 + fh - 1 - y) * im.w + x0) * 4, ((y0 + fh - 1 - y) * im.w + x0 + fw) * 4), y * fw * 4); return d; };
  return { seq, interp: !!a.interpolate, frame };
}
export function texture(path) {
  return once('t' + path, () => new Promise(r => {
    diag.tex++; let fin = false; const ok = t => { if (!fin) { fin = true; diag.texOk++; r(t); } };
    setTimeout(() => { if (!fin) { noteErr('slow texture ' + path); done(missing()); } }, 45000); // совсем не дождались — клетка-заглушка, загрузка идёт дальше
    // любая ошибка — розово-чёрная клетка, но не вечное ожидание (раньше одна сломанная текстура вешала все иконки)
    const done = (cv, px?, anim?) => { try { make(cv, px, anim); } catch (e) { noteErr(e); const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255, 255, 0, 255, 255, 255, 0, 255, 255, 0, 0, 0, 255]), 2, 2); t.needsUpdate = true; t.userData = { canvas: missing(), alpha: 0 }; ok(t); } };
    const make = (cv, px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, anim?: any) => {
      let cut = false, mid = 0;
      for (let i = 3; i < px.length; i += 4) { if (px[i] < 250) cut = true; if (px[i] > 10 && px[i] < 245) mid++; }
      // пиксели — в обычной памяти: Android, уводя приложение в фон, может стереть холсты, и блоки после возврата были чёрными
      const w = cv.width, h = cv.height, data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); // строки снизу вверх, как ждёт WebGL
      const t = new THREE.DataTexture(data, w, h); t.needsUpdate = true; t.userData.canvas = cv;
      // как в игре: вблизи — чёткие пиксели, вдали — мип-карты (без ряби), анизотропия — ровно под углом
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
      t.userData.alpha = mid > px.length / 64 ? 2 : cut ? 1 : 0; // 2 полупрозрачная, 1 вырезанная
      t.mipmaps = cutoutMips(data, w, h, t.userData.alpha === 1) as any; t.generateMipmaps = false; // свои мип-карты: трава вдали не мерцает, Firefox не рисует чёрным (mips.ts)
      if (anim) { anim.frames = new Map([...new Set(anim.seq.map(f => f.i))].map(i => [i, cutoutMips(anim.frame(i), w, h, t.userData.alpha === 1)])); delete anim.frame;
        anim.at = 0; anim.sub = 0; t.userData.anim = anim; ANIMS.push(t); } // кадр показывает app/anim.ts
      ok(t);
    };
    cfetch(BASE + (path.startsWith('optifine/') || path[0] === '@' ? '' : 'textures/') + path + '.png').then(r => r.ok ? r.arrayBuffer() : null).then(async buf => {
      if (!buf) return done(missing());
      // пиксели разбираем сами (png.ts) — с холста их не читаем; холст (для плоских иконок) собираем из них же
      diag.png++; const im = await decodePNG(buf).catch(e => { noteErr(e); return null; }); if (im) diag.pngOk++;
      if (im) {
        const s = im.w, h = Math.min(im.h, s), px = new Uint8ClampedArray(s * h * 4); px.set(im.data.subarray(0, px.length)); // анимированные — первый кадр (дальше — anim); шире, чем выше (сущности 64×32) — как есть
        const cv = document.createElement('canvas'); cv.width = s; cv.height = h; cv.getContext('2d').putImageData(new ImageData(px, s, h), 0, 0);
        return done(cv, px, im.h > im.w ? await animOf(path, im).catch(() => null) : undefined);
      }
      const img = await createImageBitmap(new Blob([buf])); // редкий PNG (16 бит, чересстрочный) — как раньше, через холст
      const s = img.width, cv = document.createElement('canvas'); cv.width = s; cv.height = Math.min(img.height, s);
      cv.getContext('2d').drawImage(img, 0, 0); done(cv);
    }).catch(e => { noteErr(e); done(missing()); });
  }));
}
const mats = new Map();
function material(t, tint, two = true) { // two: полупрозрачное и тонкое (растения) — с двух сторон; у кубов (цветное стекло) задние грани не видны, как в игре
  const k = t.uuid + tint + two;
  if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({
    map: t, color: tint, side: t.userData.alpha === 2 && two ? THREE.DoubleSide : THREE.FrontSide, // у травы и цветов в модели две грани спина к спине: с двусторонними они спорили за одну глубину и мерцали вблизи
    transparent: t.userData.alpha === 2, depthWrite: t.userData.alpha !== 2, alphaTest: t.userData.alpha === 1 ? .5 : 0,
    polygonOffset: t.userData.alpha === 1, polygonOffsetFactor: -1, polygonOffsetUnits: -4, // накладка (трава сбоку) лежит прямо на грани — без сдвига они мерцают, споря за глубину
  }));
  return mats.get(k);
}
// цвета красителей игры (DyeColor) — для полотна флага
const DYE = { white: 0xf9fffe, orange: 0xf9801d, magenta: 0xc74ebd, light_blue: 0x3ab3da, yellow: 0xfed83d, lime: 0x80c71f, pink: 0xf38baa, gray: 0x474f52, light_gray: 0x9d9d97, cyan: 0x169c9c, purple: 0x8932b8, blue: 0x3c44aa, brown: 0x835432, green: 0x5e7c16, red: 0xb02e26, black: 0x1d1d21 };
function tint(n, props?: Record<string, string>) {
  const dye = /^(\w+?)_(wall_)?banner$/.exec(n); if (dye && DYE[dye[1]]) return DYE[dye[1]];
  if (/water|bubble_column/.test(n)) return 0x3f76e4;
  if (n === 'spruce_leaves') return 0x619961;
  if (n === 'birch_leaves') return 0x80a755;
  if (n === 'mangrove_leaves') return 0x92c648;
  if (n === 'lily_pad') return 0x208030;
  if (/^(oak|jungle|acacia|dark_oak)_leaves$|^vine$/.test(n)) return 0x77ab2f;
  if (n === 'redstone_wire') { // RedstoneWireBlock.COLORS: цвет по силе сигнала
    const f = (+(props?.power ?? 0)) / 15, cl = (v: number) => Math.min(1, Math.max(0, v)), b = (v: number) => Math.round(v * 255);
    return b(f * .6 + (f > 0 ? .4 : .3)) << 16 | b(cl(f * f * .7 - .5)) << 8 | b(cl(f * f * .6 - .7)); }
  if (/^(attached_)?(pumpkin|melon)_stem$/.test(n)) return 0xe0c71c;
  if (n === 'leaf_litter') return 0x5c3c32; // сухая листва
  if (/^(grass_block|short_grass|tall_grass|fern|large_fern|potted_fern|bush|sugar_cane|pink_petals|wildflowers)$/.test(n)) return 0x91bd59; // трава
  return 0xffffff; // как в игре: окраска только у блоков, для которых она задана (пила камнереза, листва вишни и бледного дуба, бамбук — без неё)
}

// ─── ГЕОМЕТРИЯ ───────────────────────────────────────────────────────────
// углы граней: TL TR BR BL по индексам [x1,y1,z1,x2,y2,z2]
const FACE = {
  north: [[3,4,2],[0,4,2],[0,1,2],[3,1,2]], south: [[0,4,5],[3,4,5],[3,1,5],[0,1,5]],
  west: [[0,4,2],[0,4,5],[0,1,5],[0,1,2]], east: [[3,4,5],[3,4,2],[3,1,2],[3,1,5]],
  up: [[0,4,2],[3,4,2],[3,4,5],[0,4,5]], down: [[0,1,5],[3,1,5],[3,1,2],[0,1,2]],
};
const UV = {
  north: b => [16-b[3],16-b[4],16-b[0],16-b[1]], south: b => [b[0],16-b[4],b[3],16-b[1]],
  west: b => [b[2],16-b[4],b[5],16-b[1]], east: b => [16-b[5],16-b[4],16-b[2],16-b[1]],
  up: b => [b[0],b[2],b[3],b[5]], down: b => [b[0],16-b[5],b[3],16-b[2]],
};
const D = Math.PI / 180;
function elMatrix(r) {
  const M = new THREE.Matrix4();
  if (!r) return M;
  let ax = r.axis, ang = r.angle;
  if (!ax) for (const a of 'xyz') if (r[a]) { ax = a; ang = r[a]; }
  if (!ax || !ang) return M;
  const o = r.origin || [8, 8, 8];
  const R = new THREE.Matrix4()['makeRotation' + ax.toUpperCase()](ang * D);
  if (r.rescale) { const s = 1 / Math.cos(ang * D); R.premultiply(new THREE.Matrix4().makeScale(ax === 'x' ? 1 : s, ax === 'y' ? 1 : s, ax === 'z' ? 1 : s)); }
  return M.makeTranslation(o[0], o[1], o[2]).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-o[0], -o[1], -o[2]));
}
const ALL = d => Object.fromEntries(Object.keys(FACE).map(f => [f, d]));
// корпус колокола — в игре это сущность (BellRenderer), текстура 32×32
const box = (from, to, uv) => ({ from, to, faces: Object.fromEntries(Object.entries(uv).map(([f, u]) => [f, { texture: '#all', uv: u }])) });
const BELL = { textures: { all: 'entity/bell/bell_body' }, elements: [
  box([5, 6, 5], [11, 13, 11], { up: [3,0,6,3], down: [6,0,9,3], north: [3,3,6,6.5], south: [9,3,12,6.5], east: [0,3,3,6.5], west: [6,3,9,6.5] }),
  box([4, 4, 4], [12, 6, 12], { up: [4,6.5,8,10.5], down: [8,6.5,12,10.5], north: [4,10.5,8,11.5], south: [12,10.5,16,11.5], east: [0,10.5,4,11.5], west: [8,10.5,12,11.5] }),
] };
// сундуки — тоже сущности (ChestModel, текстура 64×64): дно 14×10×14, крышка 14×5×14, замок 2×4×1
function ebox(from, to, u, v, w, h, d, flip = true) { // развёртка куба сущности → грани модели, перед смотрит на север
  // flip — сущность рисуется перевёрнутой (сундук, колокол): бока вверх ногами, верх и низ меняются местами; шалкер — без переворота
  const q = a => a.map(x => x / 4), side = (x1, x2) => q(flip ? [x1, v + d + h, x2, v + d] : [x1, v + d, x2, v + d + h]);
  const top = q([u + d, v, u + d + w, v + d]), bottom = q([u + d + w, v, u + d + 2 * w, v + d]);
  return { from, to, faces: Object.fromEntries(Object.entries({
    north: side(u + d + w, u + d), south: side(u + 2 * d + 2 * w, u + 2 * d + w),
    west: side(u, u + d), east: side(u + d + w, u + 2 * d + w),
    up: flip ? bottom : top, down: flip ? top : bottom,
  }).map(([f, uv]) => [f, { texture: '#all', uv }])) };
}
const chestTex = n => n === 'chest' ? 'normal' : n === 'trapped_chest' ? 'trapped' : n === 'ender_chest' ? 'ender'
  : 'copper' + ((/(exposed|weathered|oxidized)/.exec(n) || [])[1] ? '_' + /(exposed|weathered|oxidized)/.exec(n)[1] : '');
// двойной: половинка 15 шириной, стык — к соседу (left: сосед по часовой от facing, right: против)
const CHEST = (n, type) => {
  const t = 'entity/chest/' + chestTex(n) + (type === 'left' ? '_right' : type === 'right' ? '_left' : ''); // у текстур игры left/right наоборот относительно нашей развёртки
  if (type === 'left') return { textures: { all: t }, elements: [ebox([1, 0, 1], [16, 10, 15], 0, 19, 15, 10, 14), ebox([1, 9, 1], [16, 14, 15], 0, 0, 15, 5, 14), ebox([15, 7, 0], [16, 11, 1], 0, 0, 1, 4, 1)] };
  if (type === 'right') return { textures: { all: t }, elements: [ebox([0, 0, 1], [15, 10, 15], 0, 19, 15, 10, 14), ebox([0, 9, 1], [15, 14, 15], 0, 0, 15, 5, 14), ebox([0, 7, 0], [1, 11, 1], 0, 0, 1, 4, 1)] };
  return { textures: { all: t }, elements: [ebox([1, 0, 1], [15, 10, 15], 0, 19, 14, 10, 14), ebox([1, 9, 1], [15, 14, 15], 0, 0, 14, 5, 14), ebox([7, 7, 0], [9, 11, 1], 0, 0, 2, 4, 1)] };
};
// флаги — тоже сущности (BannerRenderer, 64×64, масштаб 2/3): древко 2×42×2, перекладина 20×2×2, полотно 20×40×1 — цвет красителем
const BANNER = (wall: boolean) => {
  const flag = wall ? ebox([1.33, -12, 14], [14.67, 14.67, 14.67], 0, 0, 20, 40, 1) : ebox([1.33, 0, 6.33], [14.67, 26.67, 7], 0, 0, 20, 40, 1);
  for (const f of Object.values(flag.faces)) (f as any).tintindex = 0;
  const wood = wall ? [ebox([1.33, 14.67, 14.67], [14.67, 16, 16], 0, 42, 20, 2, 2)]
    : [ebox([7.33, 0, 7.33], [8.67, 28, 8.67], 44, 0, 2, 42, 2), ebox([1.33, 26.67, 7.33], [14.67, 28, 8.67], 0, 42, 20, 2, 2)];
  return [{ textures: { all: 'entity/banner/banner_base' }, elements: wood }, { textures: { all: 'entity/banner/base' }, elements: [flag] }];
};
// расписной горшок — рисуется кодом (DecoratedPotRenderer): горлышко 8×3×8 и венчик 6×1×6 (текстура основы 32×32),
// верх и низ — плоскости 14×14, четыре бока — плоскости 14×16 (текстура боков 16×16, своя на каждом черепке; пустой — decorated_pot_side)
const POT = (() => { const b2 = (from, to, u, v, w, h, d) => ebox(from, to, u * 2, v * 2, w * 2, h * 2, d * 2); // ebox считает развёртку 64×64 — у нас 32×32
  const side = (from, to, f) => ({ from, to, faces: { [f]: { texture: '#side', uv: [1, 0, 15, 16] } } }), sq = { texture: '#base', uv: [0, 6.5, 7, 13.5] };
  return { textures: { all: 'entity/decorated_pot/decorated_pot_base', base: 'entity/decorated_pot/decorated_pot_base', side: 'entity/decorated_pot/decorated_pot_side', particle: 'entity/decorated_pot/decorated_pot_side' },
    elements: [b2([4.1, 17.1, 4.1], [11.9, 19.9, 11.9], 0, 0, 8, 3, 8), b2([4.8, 15.8, 4.8], [11.2, 17.2, 11.2], 0, 5, 6, 1, 6),
      { from: [1, 16, 1], to: [15, 16, 15], faces: { up: sq } }, { from: [1, 0, 1], to: [15, 0, 15], faces: { down: sq } },
      side([1, 0, 1], [15, 16, 1], 'north'), side([1, 0, 15], [15, 16, 15], 'south'), side([1, 0, 1], [1, 16, 15], 'west'), side([15, 0, 1], [15, 16, 15], 'east')] }; })();
// шалкер — сущность (ShulkerModel, 64×64): крышка 16×12×16 над основанием 16×8×16
const SHULKER = (n: string) => { const c = n.replace(/_?shulker_box$/, ''); return { textures: { all: 'entity/shulker/shulker' + (c ? '_' + c : '') },
  elements: [ebox([0, 0, 0], [16, 8, 16], 0, 28, 16, 8, 16, false), ebox([0, 4, 0], [16, 16, 16], 0, 0, 16, 12, 16, false)] }; };
const FACING_XY = { up: {}, down: { x: 180 }, north: { x: 90 }, south: { x: 90, y: 180 }, east: { x: 90, y: 90 }, west: { x: 90, y: 270 } }; // как у стержня Края
const CW = { north: 'east', east: 'south', south: 'west', west: 'north' }, CCW = { east: 'north', south: 'east', west: 'south', north: 'west' };
// сундук рядом с одиночным сундуком так же повёрнутым — соединяются; без пары — снова одиночный
export function chestPair(state, nb) { // nb: dir -> состояние соседа
  const { name, props } = parse(state);
  if (!BLOCKS[name]?.props.type?.includes('left')) return state;
  const f = props.facing, ok = (d, want) => { const o = nb[d] && parse(nb[d]); return o && o.name === name && o.props.facing === f && (o.props.type === want || o.props.type === 'single'); };
  let type = props.type;
  if (type === 'left' && !ok(CW[f], 'right')) type = 'single';
  if (type === 'right' && !ok(CCW[f], 'left')) type = 'single';
  if (type === 'single') type = ok(CW[f], 'single') ? 'left' : ok(CCW[f], 'single') ? 'right' : 'single';
  return str(name, { ...props, type });
}
const fake = (tx, from, to, tintindex?) => ({ textures: { all: tx }, elements: [{ from, to, faces: ALL({ texture: '#all', tintindex }) }] });

// сквозь это ходят (как в игре): растения, факелы, таблички, кнопки, рельсы, жидкости…
const NO_COLLIDE = /(^|_)(torch|sapling|flower|tulip|orchid|allium|bluet|daisy|poppy|dandelion|cornflower|lily_of_the_valley|grass|fern|bush|roots|vine|vines|button|pressure_plate|rail|sign|banner|lever|tripwire|fire|cobweb|wire|sprouts|seagrass|kelp|coral|fan|mushroom|wheat|carrots|potatoes|beetroots|stem|cane|sugar_cane|water|lava|air|light|structure_void|pink_petals|leaf_litter|wildflowers)$/;
async function build(applies, name, props: Record<string, string> = {}) {
  const by = new Map(); let full = false; const boxes: number[][] = [], quads: any[] = [], liquid = name === 'water' || name === 'lava'; // boxes — для столкновений: [x0,y0,z0,x1,y1,z1] в блоке (-.5….5)
  const solid = !NO_COLLIDE.test(name);
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const a of applies) {
    let m = a.fake || await model(a.model).catch(() => null);
    if (!m) continue;
    if (!m.elements?.length) { // сундуки, флаги и т.п. рисуются сущностью — заменяем коробкой с их текстурой
      const p = resolve(m.textures, '#particle'); if (!p || /missingno$/.test(p)) continue; // «пусто» — ничего не рисуем
      m = fake(p, [1, 0, 1], [15, 14, 15]);
    }
    const rot = new THREE.Matrix4().makeRotationY(-(a.y || 0) * D).multiply(new THREE.Matrix4().makeRotationX(-(a.x || 0) * D));
    if (a.t) rot.premultiply(new THREE.Matrix4().makeTranslation(a.t[0], a.t[1], a.t[2])); // сдвиг части составной модели предмета (кровать — две половины), в блоках
    for (const e of m.elements) {
      const b = [...e.from, ...e.to];
      if (b[0] <= 0 && b[1] <= 0 && b[2] <= 0 && b[3] >= 16 && b[4] >= 16 && b[5] >= 16) full = true;
      const M = new THREE.Matrix4().copy(rot).multiply(new THREE.Matrix4().makeTranslation(-.5, -.5, -.5)).multiply(new THREE.Matrix4().makeScale(1/16, 1/16, 1/16)).multiply(elMatrix(e.rotation));
      if (solid && !e.rotation?.angle && Math.min(b[3] - b[0], b[4] - b[1], b[5] - b[2]) >= .99) { // повёрнутые и плоские части (крестики растений) не мешают
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const c of [[0,1,2],[3,1,2],[0,4,2],[0,1,5],[3,4,2],[3,1,5],[0,4,5],[3,4,5]]) { v.set(b[c[0]], b[c[1]], b[c[2]]).applyMatrix4(M); v.toArray().forEach((q, i) => { lo[i] = Math.min(lo[i], q); hi[i] = Math.max(hi[i], q); }); }
        boxes.push([...lo, ...hi].map(q => Math.round(q * 1e4) / 1e4));
      }
      const N = new THREE.Matrix3().getNormalMatrix(M);
      for (const dir in e.faces) {
        if (!FACE[dir]) continue;
        const f = e.faces[dir], tp = resolve(m.textures, f.texture);
        if (!tp) continue;
        n.set(dir === 'east' ? 1 : dir === 'west' ? -1 : 0, dir === 'up' ? 1 : dir === 'down' ? -1 : 0, dir === 'south' ? 1 : dir === 'north' ? -1 : 0).applyMatrix3(N).normalize();
        const tc = f.tintindex != null ? tint(name, props) : 0xffffff, two = liquid || (!!e.rotation?.angle || Math.min(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < .99) && !e.faces[OPP[dir]]; // two: вода — видна и снизу; у плоскости с гранями с обеих сторон каждая рисуется одной стороной — иначе вдвое больше работы (веточки листвы)
        const fd = dirOf([n.x, n.y, n.z]), ctm = PACK && await ctmFor(rid(tp), name, props, fd, tc, two); // CTM: в куске — своя плитка по месту блока
        const ov = PACK ? await ovFor(rid(tp), name, props, fd) : null; // слои поверх грани (overlay)
        const it = ctm ? /^(horizontal|vertical)/.test(ctm.rule.method) ? 3 : ctm.rule.method === 'top' ? -1 : 0 : -1; // плитка «один, без соседей»
        const mt = material(await texture(it >= 0 ? (t0 => t0 === '<default>' || t0 === '<skip>' ? tp : t0)(ctm.rule.tiles[it]) : tp), tc, two); // иконка и одиночная модель — первая плитка (у базовой бывает надпись «включи CTM»)
        let g = by.get(mt); if (!g) by.set(mt, g = { p: [], n: [], u: [], i: [] });
        const uv = f.uv || UV[dir](b), k = ((f.rotation || 0) / 90) | 0;
        const cs = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
        const base = g.p.length / 3;
        // uvlock (ступеньки, заборы, стены…): текстура привязана к миру, а не крутится вместе с моделью
        const lock = a.uvlock && (a.x || a.y) && !e.rotation, wd = lock && dirOf([n.x, n.y, n.z]);
        FACE[dir].forEach((c, i) => {
          v.set(b[c[0]], b[c[1]], b[c[2]]).applyMatrix4(M);
          g.p.push(v.x, v.y, v.z); g.n.push(n.x, n.y, n.z);
          if (lock) { const x = (v.x + .5) * 16, y = (v.y + .5) * 16, z = (v.z + .5) * 16;
            const [U, V] = { up: [x, z], down: [x, 16 - z], north: [16 - x, 16 - y], south: [x, 16 - y], west: [z, 16 - y], east: [16 - z, 16 - y] }[wd];
            return g.u.push(U / 16, 1 - V / 16); }
          const q = cs[(i - k + 4) % 4]; g.u.push(q[0] / 16, 1 - q[1] / 16);
        });
        g.i.push(base, base + 3, base + 2, base, base + 2, base + 1);
        // грань отдельно — для сборки куска: грань на краю блока не рисуется, если за ней сплошной сосед
        const p = g.p.slice(base * 3), dn = dirOf([n.x, n.y, n.z]), D = DIR[dn], ax = D.findIndex(q => q !== 0);
        const edge = liquid || [0, 1, 2, 3].every(i => Math.abs(p[i * 3 + ax] - D[ax] * .5) < 1e-3);
        const u = g.u.slice(base * 2);
        // gx/gz — как меняется текстура вдоль x/z (на блок); целая плитка — такие грани соседних блоков склеиваются в одну полосу
        const grad = (ax: number) => { for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if ([0, 1, 2].every(k => k === ax ? Math.abs(p[b * 3 + k] - p[a * 3 + k]) > .99 : Math.abs(p[b * 3 + k] - p[a * 3 + k]) < 1e-4)) {
          const d = p[b * 3 + ax] - p[a * 3 + ax], du = (u[b * 2] - u[a * 2]) / d, dv = (u[b * 2 + 1] - u[a * 2 + 1]) / d; return Math.abs(Math.abs(du) + Math.abs(dv) - 1) < 1e-4 ? [du, dv] : null; } return null; };
        quads.push({ tex: rid(tp), ov, mat: mt, di: edge ? ['east', 'west', 'up', 'down', 'south', 'north'].indexOf(dn) : -1, p, n: [n.x, n.y, n.z], u, gx: edge && grad(0), gz: edge && grad(2), d: dn, ctm });
      }
    }
  }
  const parts = [...by].map(([mat, g]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2));
    geo.setIndex(g.i); geo.computeBoundingSphere();
    return { geo, mat };
  });
  const cube = full || liquid; // такие собираются в общую сетку куска с отсечением граней
  return { parts, full, boxes, quads, cube, liquid, opaque: full && quads.every(q => !q.mat.transparent && !q.mat.alphaTest) };
}

function test(when, props) {
  if (when.OR) return when.OR.some(w => test(w, props));
  if (when.AND) return when.AND.every(w => test(w, props));
  return Object.entries(when).every(([k, v]) => String(v).split('|').includes(String(props[k])));
}
export const READY = new Map(); // state -> шаблон, когда уже загружен
// у блока целый верх (как isFaceSturdy(UP) в игре): полный блок, верхняя/двойная плита, перевёрнутая ступенька… — на него можно поставить дверь.
// Модель ещё не загружена — считаем целым (не мешаем строить)
export function sturdyTop(state: string | undefined) {
  if (!state) return false;
  const t = READY.get(state); if (!t) return true;
  return t.boxes.some((b: number[]) => b[4] >= .4999 && b[0] <= -.4999 && b[2] <= -.4999 && b[3] >= .4999 && b[5] >= .4999);
}
export const needsFloor = (n: string) => /_door$/.test(n); // ставится только на целый верх (в игре — дверь)
// ─── ФОНАРЬ (LanternBlock) ───────────────────────────────────────────────
// фонарь (обычный, душ, медные): стоит на блоке или висит под ним — только если грань опоры закрывает середину
// (Block.canSupportCenter, середина 2×2 пикселя): забор, стена, панель, цепь — да; нижняя плита, воздух, вода — нет. Убрали опору — ломается
export const isLantern = (n: string) => /^(soul_|(waxed_)?((exposed|weathered|oxidized)_)?copper_)?lantern$/.test(n);
/** грань dir ('up' — верх, 'down' — низ) блока закрывает середину; модель ещё не загружена — считаем, что да */
export function centerSupport(state: string | undefined, dir: 'up' | 'down') {
  if (!state) return false;
  const c = collisionOf(state), t = READY.get(state); if (!c && !t) return true;
  const e = 1 / 16;
  return (c ?? t.boxes).some((b: number[]) => (dir === 'up' ? b[4] >= .4999 : b[1] <= -.4999) && b[0] <= -e && b[3] >= e && b[2] <= -e && b[5] >= e);
}
/** фонарь держится: висящий — на низе блока сверху, стоящий — на верхе блока снизу (y = 0 — на полу сцены) */
export function lanternHolds(state: string, below: string | undefined, above: string | undefined, y: number) {
  return parse(state).props.hanging === 'true' ? centerSupport(above, 'down') : y === 0 || centerSupport(below, 'up');
}
// ─── ОПОРА БЛОКОВ (canSurvive в коде игры) ──────────────────────────────
// факел, кнопка, рычаг, табличка, рельсы, провод, ковёр, лестница, растения… держатся на соседнем блоке: без опоры не ставятся,
// убрали опору — ломаются (edit.ts). Пол сцены (y = 0) держит всё
const FV: Record<string, number[]> = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] };
const shapeOf = (state: string) => { const c = collisionOf(state), t = READY.get(state); return c ?? t?.boxes ?? null; };
/** грань dir блока целая (isFaceSturdy): коробки закрывают её всю; модель не загружена — да */
export function faceFull(state: string | undefined, dir: string) {
  if (!state) return false; const bs = shapeOf(state); if (!bs) return true;
  const v = FV[dir], ax = v.findIndex(c => c !== 0), u = (ax + 1) % 3, w = (ax + 2) % 3, pos = v[ax] > 0;
  const f = bs.filter((b: number[]) => pos ? b[ax + 3] >= .4999 : b[ax] <= -.4999); if (!f.length) return false;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const p = -.5 + (i + .5) / 8, q = -.5 + (j + .5) / 8; if (!f.some((b: number[]) => b[u] <= p && p <= b[u + 3] && b[w] <= q && q <= b[w + 3])) return false; }
  return true;
}
const solidB = (state: string | undefined) => { if (!state) return false; const bs = shapeOf(state); return !bs || bs.length > 0; }; // твёрдый (isSolid): есть столкновение
const OPPD: Record<string, string> = { north: 'south', south: 'north', west: 'east', east: 'west', up: 'down', down: 'up' };
const DIRT = /^(grass_block|dirt|coarse_dirt|podzol|rooted_dirt|mycelium|moss_block|pale_moss_block|mud|muddy_mangrove_roots|farmland)$/;
const SANDY = /^(sand|red_sand|suspicious_sand|terracotta|[a-z_]+_terracotta)$/;
const PLANT = /^(short_grass|grass|fern|tall_grass|large_fern|dandelion|golden_dandelion|poppy|blue_orchid|allium|azure_bluet|[a-z]+_tulip|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|sunflower|lilac|rose_bush|peony|pitcher_plant|[a-z_]+_sapling|sweet_berry_bush|bush|firefly_bush|pink_petals|wildflowers|open_eyeblossom|closed_eyeblossom|azalea|flowering_azalea|red_shrub)$/;
const CROP = /^(wheat|carrots|potatoes|beetroots|torchflower_crop|pitcher_crop|melon_stem|pumpkin_stem|attached_melon_stem|attached_pumpkin_stem)$/;
const NEEDS = /lantern$|torch$|_button$|^lever$|^ladder$|_sign$|(^|_)rail$|^(repeater|comparator|redstone_wire|nether_wart|sugar_cane|cactus|dead_bush|short_dry_grass|tall_dry_grass|nether_sprouts)$|_pressure_plate$|_carpet$|^(crimson|warped)_(fungus|roots)$/;
// лианы, лишайник, корни, мох, кораллы, бамбук, грибы, снег слоем, ламинария, морская трава… (код 26.3 — ниже, в survives / settle)
const NEEDS2 = /^(vine|glow_lichen|sculk_vein|resin_clump|hanging_roots|pale_hanging_moss|spore_blossom|(weeping|twisting|cave)_vines(_plant)?|kelp(_plant)?|bamboo|bamboo_sapling|red_mushroom|brown_mushroom|snow|mangrove_propagule|sea_pickle|seagrass|tall_seagrass)$|^(dead_)?(tube|brain|bubble|fire|horn)_coral(_fan|_wall_fan)?$/;
const SUBSTRATE = /^(dirt|coarse_dirt|rooted_dirt|mud|muddy_mangrove_roots|moss_block|pale_moss_block|grass_block|podzol|mycelium)$/; // тег substrate_overworld
const BAMBOO_ON = /^(sand|red_sand|suspicious_sand|gravel|suspicious_gravel|bamboo|bamboo_sapling)$/; // supports_bamboo (+ substrate)
const MULTIFACE = /^(glow_lichen|sculk_vein|resin_clump)$/;
// свет для грибов (MushroomBlock: getRawBrightness < 13): светит сам блок (Blocks: lightLevel ≥ 13) или небо. Важно только «≥ 13» —
// значит, источник не дальше 2 клеток: проверяем соседей, а не считаем свет по всему миру
function emits(state: string | undefined): number {
  if (!state) return 0; const { name: n, props: p } = parse(state), lit = p.lit === 'true';
  if (/^(lava|fire|glowstone|jack_o_lantern|lava_cauldron|end_portal|end_gateway|beacon|sea_lantern|conduit|shroomlight|(ochre|verdant|pearlescent)_froglight)$/.test(n) || isLantern(n) && !/^soul_/.test(n)) return 15;
  if (/^(redstone_lamp|campfire|(waxed_)?copper_bulb)$/.test(n)) return lit ? 15 : 0;
  if (/^(torch|wall_torch|copper_torch|copper_wall_torch|end_rod)$/.test(n)) return 14;
  if (/^(furnace|smoker|blast_furnace)$/.test(n)) return lit ? 13 : 0;
  if (/^cave_vines(_plant)?$/.test(n)) return p.berries === 'true' ? 14 : 0;
  if (n === 'sea_pickle') return p.waterlogged === 'true' ? 3 + 3 * +p.pickles : 0;
  if (n === 'respawn_anchor') return Math.floor(+p.charges / 4 * 15);
  if (n === 'light') return +p.level || 0;
  return 0;
}
const CLEAR = /glass|leaves|^ice$|slime_block|honey_block|barrier|spawner|copper_grate|mangrove_roots/; // целые, но свет пропускают
const opaque = (state: string | undefined) => { if (!state) return false; const bs = shapeOf(state); if (CLEAR.test(parse(state).name)) return false; if (!bs) return !/^minecraft:(water|lava|air)\b/.test(state); // модель ещё не загружена — как целый (так же считает faceFull)
  return bs.some((b: number[]) => b[0] <= -.4999 && b[1] <= -.4999 && b[2] <= -.4999 && b[3] >= .4999 && b[4] >= .4999 && b[5] >= .4999); };
const dims = (state: string | undefined) => !!state && (/^minecraft:(water|bubble_column)\b/.test(state) || /waterlogged=true|_leaves\b/.test(state)); // небо гасят на 1
/** свет в клетке ≥ 13 (с неба или от блока); top — до какой высоты есть блоки */
function bright13(nb: (dx: number, dy: number, dz: number) => string | undefined, y: number, top: number) {
  const sky = (dx: number, dy: number, dz: number) => { let l = 15; for (let h = dy + 1; y + h <= top; h++) { const a = nb(dx, h, dz); if (opaque(a)) return 0; if (dims(a)) l--; } return l; };
  const seen = new Set(['0,0,0']); let front = [[0, 0, 0]];
  for (let d = 0; d <= 2 && front.length; d++) {
    const next: number[][] = [];
    for (const [x, yy, z] of front) {
      if (emits(nb(x, yy, z)) - d >= 13 || sky(x, yy, z) - d >= 13) return true;
      for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const q = [x + a, yy + b, z + c], k = q.join(); if (seen.has(k)) continue; seen.add(k); const st = nb(q[0], q[1], q[2]); if (!opaque(st) || emits(st)) next.push(q); }
    }
    front = next;
  }
  return false;
}
/**
 * блок после обновления соседей (updateShape): то же состояние, другое (у лиан и лишайника отпадают грани без опоры) или null — ломается.
 * Лианы (VineBlock): грань держится за целую грань соседа, боковая — ещё и за такую же лиану сверху; верх — за блок сверху; граней нет — ломается.
 * Лишайник, жилка скалка, смола (MultifaceBlock): грань без целой грани соседа отпадает
 */
export function settle(state: string, nb: (dx: number, dy: number, dz: number) => string | undefined, y: number, top = y + 64): string | null {
  const { name: n, props: p } = parse(state), at = (d: string) => nb(FV[d][0], FV[d][1], FV[d][2]);
  if (n === 'vine') {
    const q = { ...p }; if (q.up === 'true') q.up = String(faceFull(at('up'), 'up')); // так в коде игры: isAcceptableNeighbour(сверху, DOWN) — грань, обращённая вверх
    const above = at('up'), ap = above && parse(above).name === 'vine' ? parse(above).props : null;
    for (const d of ['north', 'south', 'west', 'east']) if (q[d] === 'true') q[d] = String(faceFull(at(d), OPPD[d]) || ap?.[d] === 'true');
    return ['up', 'north', 'south', 'west', 'east'].some(d => q[d] === 'true') ? str(n, q) : null;
  }
  if (MULTIFACE.test(n)) {
    const q = { ...p }; let any = false;
    for (const d of ['north', 'south', 'west', 'east', 'up', 'down']) if (q[d] === 'true') { if (d === 'down' && y === 0 || faceFull(at(d), OPPD[d])) any = true; else q[d] = 'false'; }
    return any ? str(n, q) : null;
  }
  return survives(state, nb, y, top) ? state : null;
}
const needC = new Map<string, boolean>();
/** у блока есть правило опоры (быстро, по имени — для больших правок) */
export function needsSupport(state: string) { let r = needC.get(state); if (r === undefined) { const n = parse(state).name; r = NEEDS.test(n) && n !== 'sea_lantern' && n !== 'jack_o_lantern' || NEEDS2.test(n) || PLANT.test(n) || CROP.test(n); needC.set(state, r); } return r; }
/** блок держится на месте (nb(dx,dy,dz) — соседи; y — высота: 0 — на полу сцены). Блоки без такого правила — всегда да */
export function survives(state: string, nb: (dx: number, dy: number, dz: number) => string | undefined, y: number, topY = y + 64): boolean {
  const { name: n, props: p } = parse(state), at = (d: string) => nb(FV[d][0], FV[d][1], FV[d][2]);
  const floor = y === 0, below = at('down'), bn = below ? parse(below).name : '', top = () => floor || faceFull(below, 'up');
  if (isLantern(n)) return p.hanging === 'true' ? centerSupport(at('up'), 'down') : floor || centerSupport(below, 'up');
  if (/^(torch|soul_torch|redstone_torch|copper_torch)$/.test(n)) return floor || centerSupport(below, 'up'); // TorchBlock: середина верха
  if (/_wall_torch$|^wall_torch$/.test(n)) return faceFull(at(OPPD[p.facing]), p.facing); // WallTorchBlock: целая грань стены
  if (/_button$|^lever$/.test(n)) { const d = p.face === 'floor' ? 'down' : p.face === 'ceiling' ? 'up' : OPPD[p.facing]; return d === 'down' && floor || faceFull(at(d), OPPD[d]); }
  if (n === 'ladder') return faceFull(at(OPPD[p.facing]), p.facing);
  if (/_wall_sign$/.test(n)) return solidB(at(OPPD[p.facing]));
  if (/_sign$/.test(n) && !/hanging/.test(n)) return floor || solidB(below);
  if (/_hanging_sign$/.test(n) && !/_wall_/.test(n)) return centerSupport(at('up'), 'down') || faceFull(at('up'), 'down');
  if (/(^|_)rail$/.test(n) || /^(repeater|comparator)$/.test(n)) return top(); // canSupportRigidBlock
  if (n === 'redstone_wire') return top() || bn === 'hopper';
  if (/_pressure_plate$/.test(n)) return floor || faceFull(below, 'up') || centerSupport(below, 'up');
  if (/_carpet$/.test(n)) return floor || !!below; // ковёр — на чём угодно
  if (n === 'vine') return settle(state, nb, y, topY) !== null; // VineBlock.canSurvive: хоть одна грань держится
  if (MULTIFACE.test(n)) return ['north', 'south', 'west', 'east', 'up', 'down'].filter(d => p[d] === 'true').every(d => d === 'down' && floor || faceFull(at(d), OPPD[d])) && ['north', 'south', 'west', 'east', 'up', 'down'].some(d => p[d] === 'true');
  if (n === 'hanging_roots') return faceFull(at('up'), 'down');
  if (n === 'pale_hanging_moss') { const a = at('up'); return faceFull(a, 'down') || !!a && parse(a).name === n; }
  if (n === 'spore_blossom') return centerSupport(at('up'), 'down');
  { const g = /^(weeping|twisting|cave)_vines(_plant)?$|^kelp(_plant)?$/.exec(n); if (g) { // GrowingPlantBlock: на своём стебле или на целой грани (ламинария — не на магме)
    const up = /^(twisting|kelp)/.test(n), d = up ? 'down' : 'up', a = at(d), an = a ? parse(a).name : '', fam = n.replace(/_plant$/, '');
    if (fam === 'kelp' && an === 'magma_block') return false;
    return up && floor || an === fam || an === fam + '_plant' || faceFull(a, up ? 'up' : 'down'); } }
  if (n === 'bamboo' || n === 'bamboo_sapling') return floor || BAMBOO_ON.test(bn) || SUBSTRATE.test(bn);
  if (/coral_wall_fan$/.test(n)) return faceFull(at(OPPD[p.facing]), p.facing); // BaseCoralWallFanBlock
  if (/coral(_fan)?$/.test(n)) return top(); // BaseCoralPlantTypeBlock: целый верх снизу
  if (n === 'red_mushroom' || n === 'brown_mushroom') return /^(mycelium|podzol|crimson_nylium|warped_nylium)$/.test(bn) || !bright13(nb, y, topY) && (floor || opaque(below)); // MushroomBlock: при свете < 13 на целом непрозрачном
  if (n === 'snow') { if (floor) return true; if (/^(ice|packed_ice|barrier)$/.test(bn)) return false; if (/^(honey_block|soul_sand|mud)$/.test(bn)) return true; // SnowLayerBlock
    return bn === 'snow' ? parse(below!).props.layers === '8' : faceFull(below, 'up'); }
  if (n === 'mangrove_propagule') return p.hanging === 'true' ? parse(at('up') || 'minecraft:air').name === 'mangrove_leaves' : floor || DIRT.test(bn) || bn === 'clay';
  if (n === 'azalea' || n === 'flowering_azalea') return floor || DIRT.test(bn) || bn === 'clay'; // supports_azalea
  if (n === 'sea_pickle') return floor || !!below && (shapeOf(below) ?? [[0, 0, 0, 0, .5, 0]]).some((b: number[]) => b[4] >= .4999); // верх коробки — у самого верха клетки
  if (n === 'seagrass' || n === 'tall_seagrass' && p.half !== 'upper') return floor || faceFull(below, 'up') && bn !== 'magma_block';
  if (n === 'tall_seagrass') return !!below && bn === n && parse(below).props.half === 'lower';
  if (p.half === 'upper' && (PLANT.test(n) || n === 'pitcher_crop')) return !!below && parse(below).name === n && parse(below).props.half === 'lower'; // верх высокого растения — на своём низе
  if (CROP.test(n)) return floor || bn === 'farmland';
  if (PLANT.test(n)) return floor || DIRT.test(bn) || n === 'wither_rose' && /^(netherrack|soul_sand|soul_soil)$/.test(bn);
  if (/^(dead_bush|short_dry_grass|tall_dry_grass)$/.test(n)) return floor || DIRT.test(bn) || SANDY.test(bn);
  if (n === 'nether_wart') return floor || bn === 'soul_sand';
  if (/^(crimson|warped)_(fungus|roots)$|^nether_sprouts$/.test(n)) return floor || /nylium$|^soul_soil$/.test(bn) || DIRT.test(bn);
  if (n === 'sugar_cane') { if (floor || bn === 'sugar_cane') return true; if (!DIRT.test(bn) && !SANDY.test(bn)) return false; // у воды
    return ['north', 'south', 'west', 'east'].some(d => { const w = nb(FV[d][0], -1, FV[d][2]); return !!w && (/^minecraft:(water|frosted_ice)\b/.test(w) || /waterlogged=true/.test(w)); }); }
  if (n === 'cactus') return (floor || /^(cactus|sand|red_sand|suspicious_sand)$/.test(bn)) && ['north', 'south', 'west', 'east'].every(d => { const o = at(d); return !o || !solidB(o) || /^minecraft:(water|lava)\b/.test(o); });
  return true;
}
// ─── CTM (соединённые текстуры OptiFine) ─────────────────────────────────
// правила из ресурспака; для правила — атлас: все его плитки одной текстурой, грань в куске берёт свою клетку (chunks.ts)
let CTM: Promise<(Rule & { pack: string })[]> | null = null;
// правила каждого пака — отдельно (плитки читаются из своего пака: '@id/…'); правило действует, если текстура — от этого пака (или ванильная)
const ctmRules = () => CTM ||= (async () => {
  const out: (Rule & { pack: string })[] = [];
  for (const pk of PACKS) {
    const files = [...pk.files].filter(([n]) => n.startsWith('optifine/ctm/') && n.endsWith('.properties')).sort((a, b) => a[0] < b[0] ? -1 : 1); // порядок — по пути, как у OptiFine
    const rs = await Promise.all(files.map(([n, get]) => get().then(b => b.text()).then(t => parseRule(t, '@' + pk.id + '/' + n.slice(0, n.lastIndexOf('/')))).catch(e => { noteErr(e); return null; })));
    for (const r of rs) if (r) out.push({ ...r, pack: pk.id });
  }
  return out;
})();
// mats — материал на каждую плитку (в куске — свой слой массива текстур, chunks.ts). big/n — у repeat: вся картинка правила одной
// текстурой n×n плиток (6×3 → 6×6 повтором): тогда грани по месту берут кусок по координатам и снова склеиваются в полосы
export type Ctm = { rule: Rule, mats: any[], big?: any, n?: number, subs?: (Ctm | null)[], axis?: string, comp?: (q: number[]) => any }; // subs[i] — плитка i сама подменяется другим правилом (цепочка)
const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
function bigTex(ts: any[], w: number, h: number, n: number) { // плитки (ряды картинки сверху вниз) → одна текстура n×n плиток; строки пикселей снизу вверх, как у texture()
  const s = ts[0].image.width, S = n * s, data = new Uint8Array(S * S * 4);
  for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) {
    const src = ts[(ty % h) * w + (tx % w)].image, row0 = (n - 1 - ty) * s; // верхний ряд плиток — в конце строк
    for (let y = 0; y < s; y++) data.set(src.data.subarray(y * s * 4, (y + 1) * s * 4), ((row0 + y) * S + tx * s) * 4);
  }
  const t = new THREE.DataTexture(data, S, S); t.userData = { alpha: ts[0].userData.alpha, canvas: ts[0].userData.canvas }; return t;
}
// ctm_compact: четверть q (0 — левый верх, 1 — левый низ, 2 — правый низ, 3 — правый верх) — из плитки t[q]; строки пикселей снизу вверх
function quarters(ts: any[], q: number[]) {
  const s = ts[0].image.width, h = s >> 1, data = new Uint8Array(s * s * 4);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const top = y >= h, left = x < h, src = ts[q[left ? (top ? 0 : 1) : (top ? 3 : 2)]].image, o = (y * s + x) * 4;
    if (src.width === s) data.set(src.data.subarray(o, o + 4), o);
  }
  const t = new THREE.DataTexture(data, s, s); t.userData = { alpha: ts.some(t => t.userData.alpha), canvas: ts[0].userData.canvas }; return t;
}
// overlay: все правила-слои этой грани (у каждого свои плитки и тон)
const ovs = new Map<string, Promise<Ctm[] | null>>();
async function ovFor(tex: string, name: string, props: Record<string, string>, face: string): Promise<Ctm[] | null> {
  const rules = (await ctmRules()).filter(r => r.overlay && matches(r, tex, name, props, face)); if (!rules.length) return null;
  const all = await ctmRules(), key = rules.map(r => all.indexOf(r)).join() + '|' + tex;
  if (!ovs.has(key)) ovs.set(key, Promise.all(rules.map(async rule => {
    const tc = rule.tintBlock ? tint(rule.tintBlock) : rule.tintIndex >= 0 ? tint(name) : 0xffffff;
    const ts = await Promise.all(rule.tiles.map(t => t === '<default>' || t === '<skip>' ? null : texture(t)));
    return { rule, mats: ts.map(t => t && material(t, tc, false)), axis: props.axis };
  })).catch(e => { noteErr(e); return null; }));
  return ovs.get(key);
}
const ctms = new Map<string, Promise<Ctm | null>>();
// seen — ключи правил выше по цепочке: цепочка по кругу (A → B → A) иначе ждала бы саму себя
async function ctmFor(tex: string, name: string, props: Record<string, string>, face: string, tint: number, two: boolean, seen: string[] = []): Promise<Ctm | null> {
  const own = OWNER.get('textures/' + tex + '.png');
  // в цепочке плитку подменяет только правило по самой плитке (matchTiles), а не любое правило этого блока
  const rule = (await ctmRules()).find(r => !r.overlay && (!own || r.pack === own) && (!seen.length || r.tex?.has(tex)) && matches(r, tex, name, props, face)); if (!rule) return null;
  const key = (await ctmRules()).indexOf(rule) + '|' + tex + '|' + tint + two + (props.axis || ''); if (seen.includes(key)) return null;
  if (!ctms.has(key)) ctms.set(key, (async () => {
    const ts = await Promise.all(rule.tiles.map(t => texture(t === '<default>' || t === '<skip>' ? tex : t))), mats = ts.map(t => material(t, tint, two));
    // плитка, которая подменяется своим правилом (цепочка); сама на себя (1 → 1 3 5 7) — не цепочка: иначе ждала бы саму себя
    const subs = seen.length < 3 ? await Promise.all(rule.tiles.map(t => t === '<default>' || t === '<skip>' || t === tex ? null : ctmFor(t, name, props, face, tint, two, [...seen, key]))) : [];
    if (subs.some(Boolean)) return { rule, mats, subs, axis: props.axis };
    if (rule.method === 'ctm_compact') { // четверти из 5 плиток — своя текстура на каждое сочетание (их немного), по запросу
      const cache = new Map<string, any>();
      return { rule, mats, axis: props.axis, comp: (q: number[]) => { const k = q.join(); let m = cache.get(k); if (!m) cache.set(k, m = material(quarters(ts, q), tint, two)); return m; } };
    }
    const s = ts[0].image.width, n = rule.w * rule.h / gcd(rule.w, rule.h); // n — наименьшее общее кратное ширины и высоты
    if (rule.method === 'repeat' && n * s <= 512 && ts.every(t => t.image.width === s)) return { rule, mats, big: material(bigTex(ts, rule.w, rule.h, n), tint, two), n };
    return { rule, mats, axis: props.axis };
  })().catch(e => { noteErr(e); return null; }));
  return ctms.get(key);
}
// из случайных вариантов — первый. Если среди них есть «пусто» (block/air с весом) — это случайное украшение ресурспака
// (травинки поверх травы и т.п.): одно на все блоки выглядело бы узором, поэтому не рисуем его вовсе (и не розовую коробку)
const pickVar = v => { const l = [].concat(v); return l.some(a => /(^|[:/])air$/.test(a.model || '')) ? null : l[0]; };
// ─── СУЩНОСТИ: МОДЕЛИ ────────────────────────────────────────────────────
// модель из файла (рамка) с поворотом под сторону
export const modelTpl = (model: string, r: { x?: number, y?: number }) => once('mt' + model + (r.x || 0) + ',' + (r.y || 0), () => build([{ model, ...r }], model));
// картина w×h: лицо — её картинка, остальное — оборот (painting/back); тонкая (1/16) у стены, лицом на север, тянется на восток и вверх
export const paintTpl = (asset: string, w: number, h: number, r: { x?: number, y?: number }) => once(`pt${asset}${r.y || 0}`, () => {
  const back = { texture: '#back', uv: [0, 0, 16, 1] };
  return build([{ fake: { textures: { front: 'painting/' + asset, back: 'painting/back' }, elements: [{ from: [0, 0, 15], to: [16 * w, 16 * h, 16],
    faces: { north: { texture: '#front', uv: [0, 0, 16, 16] }, south: { texture: '#back', uv: [0, 0, 16, 16] }, east: back, west: back, up: back, down: back } }] }, ...r }], 'painting');
});
// варианты картин этой версии (размеры — из данных игры)
export let PAINTINGS: { id: string, w: number, h: number, asset: string, placeable?: boolean }[] | null = null;
export const loadPaintings = () => PAINTINGS ? Promise.resolve(PAINTINGS) : once('paint' + VER, async () => {
  const names: string[] = await json(`${RAW}${VER}-registries/painting_variant/data.min.json`);
  const tag: string[] = await json(`${RAW}${VER}-data/data/minecraft/tags/painting_variant/placeable.json`).then(d => d.values.map(rid)).catch(() => names); // ставятся случайно; остальные — только командой (вкладка оператора)
  const vs = await Promise.all(names.map(n => json(`${RAW}${VER}-data/data/minecraft/painting_variant/${n}.json`).then(d => ({ id: n, w: d.width, h: d.height, asset: rid(d.asset_id), placeable: tag.includes(n) })).catch(() => null)));
  return PAINTINGS = vs.filter(Boolean);
});
export function template(state) {
  return once('s' + state, async () => {
    const { name, props } = parse(state);
    let applies = [];
    if (/(^|_)shulker_box$/.test(name)) applies = [{ fake: SHULKER(name), ...FACING_XY[props.facing || 'up'] }];
    else if (/(^|_)chest$/.test(name)) applies = [{ fake: CHEST(name, props.type), y: { north: 0, east: 90, south: 180, west: 270 }[props.facing] || 0 }];
    else if (name === 'decorated_pot') applies = [{ fake: POT, y: { north: 0, east: 90, south: 180, west: 270 }[props.facing] || 0 }];
    else if (/_banner$/.test(name)) { const wall = name.includes('_wall_'), y = wall ? { north: 0, east: 90, south: 180, west: 270 }[props.facing] || 0 : (+props.rotation || 0) * 22.5 + 180; applies = BANNER(wall).map(f => ({ fake: f, y })); }
    else if (name === 'water' || name === 'lava') { // как LiquidBlockRenderer: верх и низ — «стоячая» текстура, бока — «текущая» (её левая верхняя четверть), высота 8/9
      const ti = name === 'water' ? 0 : undefined, side = { texture: '#flow', tintindex: ti, uv: [0, 16 / 18, 8, 8] };
      applies = [{ fake: { textures: { still: `block/${name}_still`, flow: `block/${name}_flow` }, elements: [{ from: [0, 0, 0], to: [16, 128 / 9, 16],
        faces: { up: { texture: '#still', tintindex: ti }, down: { texture: '#still', tintindex: ti }, north: side, south: side, east: side, west: side } }] } }]; }
    else {
      const bs = await json(BASE + 'blockstates/' + name + '.json').catch(() => null);
      if (bs?.variants) {
        const key = Object.keys(bs.variants).find(k => k === '' || k.split(',').every(kv => { const [a, b] = kv.split('='); return String(props[a]) === b; }));
        if (key !== undefined) { const a = pickVar(bs.variants[key]); if (a) applies.push(a); }
      }
      for (const p of bs?.multipart || []) if (!p.when || test(p.when, props)) { const a = pickVar(p.apply); if (a) applies.push(a); }
      if (name === 'bell') applies.push({ fake: BELL });
    }
    if (name === 'bubble_column') { const t = { parts: [], quads: [], boxes: [], full: false, cube: false }; READY.set(state, t); return t; } // сам столб не виден — видна вода в нём (рисует кусок) и пузырьки
    let t = await build(applies, name, props);
    if (!t.parts.length) t = await build([{ fake: fake('missing', [0, 0, 0], [16, 16, 16]) }], name);
    if (name === 'water') (t as any).overlay = await texture('block/water_overlay').then(x => material(x, tint(name), true)).catch(() => null); // бок воды у стекла и листвы (как в игре)
    READY.set(state, t);
    return t;
  });
}
export const defaultState = n => str(n, BLOCKS[n]?.def || {});
// блок взяли в руку — заранее собрать модели его состояний (дверь: сторона, петли, верх/низ…): иначе первая постановка
// ждёт загрузки модели, и блок появляется с паузой. До 256 состояний — все. Больше (провод — 1296, нотный блок — 1350) —
// от состояния по умолчанию меняем по одному свойству (десятки, а не тысячи): так подгружаются все файлы моделей и текстуры,
// а остальные состояния потом собираются из них почти мгновенно — без сети
export function warm(n): Promise<unknown> {
  const b = BLOCKS[n]; if (!b) return Promise.resolve();
  const props = Object.entries<string[]>(b.props || {});
  let combos: Record<string, string>[] = [{}];
  if (props.reduce((a, [, v]) => a * v.length, 1) <= 256) for (const [k, vs] of props) combos = combos.flatMap(c => vs.map(v => ({ ...c, [k]: v })));
  else combos = [b.def || {}, ...props.flatMap(([k, vs]) => vs.map(v => ({ ...b.def, [k]: v })))];
  return Promise.all(combos.map(c => template(str(n, c)).catch(() => {})));
}

// как предмет стоит в рамке (display.fixed его модели): у блоков — уменьшен вдвое, у плоских — развёрнут на 180°
export async function itemFixed(name: string): Promise<{ rotation?: number[], translation?: number[], scale?: number[] }> {
  name = baseOf(name);
  try { const it = await json(BASE + 'items/' + name + '.json'), d = pickModel(it.model, 'fixed'), m = d?.type?.endsWith('model') && await model(d.model); if (m?.display?.fixed) return m.display.fixed; } catch {}
  try { if (BLOCKS[name]) return (await model('block/block')).display.fixed || { scale: [.5, .5, .5] }; } catch {}
  return { rotation: [0, 180, 0] };
}
// иконка как в инвентаре: плоская картинка предмета или сама модель
// описание модели предмета (items/*.json) → обычная модель там, где предмет показывают (ctx: gui — инвентарь, fixed — рамка):
// выбор по месту показа — тот случай, где он есть (трезубец, копья: короткая модель, а не «в руке»); условие — «нет»,
// выбор по другому — запасной/первый, шкала — первый
function pickModel(d: any, ctx = 'gui', n = 0): any {
  if (!d || n > 8) return null;
  const t = String(d.type || '').replace('minecraft:', '');
  if (t === 'model') return d;
  if (t === 'condition') return pickModel(d.on_false, ctx, n + 1);
  if (t === 'select') {
    const c = /display_context/.test(d.property) && d.cases?.find(c => [].concat(c.when).includes(ctx));
    return pickModel(c ? c.model : d.fallback || d.cases?.[0]?.model, ctx, n + 1);
  }
  if (t === 'range_dispatch') return pickModel(d.fallback || d.entries?.[0]?.model, ctx, n + 1);
  if (t === 'composite') return pickModel(d.models?.[0], ctx, n + 1);
  if (t === 'special') return d; // сундук, флаг, щит… — рисуется отдельно
  return null; // special (сундук, флаг, голова, щит…) — рисуется блоком ниже
}
// плоский предмет: слои layer0, layer1… друг на друга; слой с окраской (tints[i]: кожаная броня, зелье, стрела с эффектом…) —
// умножен на цвет, как в игре. tint — цвет варианта (зелье «Скорость»…), иначе цвет по умолчанию из описания
const tintRGB = (t: any, over?: number) => { const c = over ?? (t?.type === 'minecraft:constant' ? t.value : t?.type === 'minecraft:grass' ? 0x7cbd6b /* трава по карте цветов: тепло 0.5, влажность 1 */ : t?.default ?? t?.value); return c == null ? null : [c >> 16 & 255, c >> 8 & 255, c & 255]; };
async function flatLayers(m: any, tints: any[], over?: number) {
  const base: HTMLCanvasElement = (await texture(resolve(m.textures, '#layer0'))).userData.canvas, w = base.width, h = Math.min(base.height, base.width); // анимация — первый кадр
  const out = document.createElement('canvas'); out.width = w; out.height = h; const g = out.getContext('2d')!;
  for (let i = 0; ; i++) {
    const p = resolve(m.textures, '#layer' + i); if (!p) break;
    const cv: HTMLCanvasElement = (await texture(p)).userData.canvas, c = tintRGB(tints[i], tints[i]?.type === 'minecraft:potion' ? over : undefined);
    if (!c) { g.drawImage(cv, 0, 0, w, h, 0, 0, w, h); continue; }
    const t = document.createElement('canvas'); t.width = w; t.height = h; const tg = t.getContext('2d')!; tg.drawImage(cv, 0, 0, w, h, 0, 0, w, h);
    const im = tg.getImageData(0, 0, w, h); for (let k = 0; k < im.data.length; k += 4) { im.data[k] = im.data[k] * c[0] / 255; im.data[k + 1] = im.data[k + 1] * c[1] / 255; im.data[k + 2] = im.data[k + 2] * c[2] / 255; }
    tg.putImageData(im, 0, 0); g.drawImage(t, 0, 0);
  }
  return out;
}
// особые модели (в игре — код, геометрия из выгрузки MF-GameDump: public/models/*.json)
// головы и статуи — как блоки: камера иконок та же; голова в инвентаре игры повёрнута на 45° (блоки — на 225°), отсюда поворот 180°, статуя — переворотом по z;
// размер — по display.gui их шаблона относительно блока (0.625)
const HEADS: Record<string, [string, string, number?]> = { skeleton: ['skeleton_skull', 'entity/skeleton/skeleton'], wither_skeleton: ['wither_skeleton_skull', 'entity/skeleton/wither_skeleton'],
  zombie: ['zombie_head', 'entity/zombie/zombie'], creeper: ['creeper_head', 'entity/creeper/creeper'], piglin: ['piglin_head', 'entity/piglin/piglin'], dragon: ['dragon_head', 'entity/enderdragon/dragon', .96] };
const SPECIAL: Record<string, (m: any) => Promise<any>> = {
  'minecraft:shield': () => entityTpl('shield', 'entity/shield/shield_base_nopattern', { flip: true, gui: [15, -25, -5], scale: .9 }),
  'minecraft:head': m => HEADS[m.kind] ? entityTpl(HEADS[m.kind][0], HEADS[m.kind][1], { flip: true, world: true, gui: [0, 180, 0], scale: HEADS[m.kind][2] ?? 1.6 }) : Promise.reject('head ' + m.kind),
  'minecraft:player_head': () => entityTpl('player_head', 'entity/player/wide/steve', { flip: true, world: true, gui: [0, 180, 0], scale: 1.6 }),
  'minecraft:copper_golem_statue': m => entityTpl('copper_golem' + (m.pose && m.pose !== 'standing' ? '_' + m.pose : ''), rid(m.texture).replace(/^textures\//, '').replace(/\.png$/, ''), { flip: true, world: true, scale: .88 }),
};
// модель из выгрузки: части с многоугольниками [x,y,z,u,v]×4 (точки — в пикселях модели, u/v — доли текстуры) → шаблон, как у блоков
export const entityTpl = (file: string, tex: string, o: { flip?: boolean, gui?: number[], scale?: number, world?: boolean } = {}) => once('et' + file + tex, async () => {
  const [d, t] = await Promise.all([json('models/' + file + '.json'), texture(tex)]);
  const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
  const M = new THREE.Matrix4(), walk = (p: any, parent: THREE.Matrix4) => {
    const m = parent.clone().multiply(new THREE.Matrix4().makeTranslation(p.x || 0, p.y || 0, p.z || 0))
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.xRot || 0, p.yRot || 0, p.zRot || 0, 'ZYX')));
    for (const q of p.polys || []) {
      const b = pos.length / 3, v = new THREE.Vector3(), n = new THREE.Vector3(q[20], q[21], q[22]).transformDirection(m);
      for (let i = 0; i < 4; i++) { v.set(q[i * 5], q[i * 5 + 1], q[i * 5 + 2]).applyMatrix4(m); pos.push(v.x, v.y, v.z); uv.push(q[i * 5 + 3], 1 - q[i * 5 + 4]); nrm.push(n.x, n.y, n.z); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    for (const c of p.children || []) walk(c, m);
  };
  walk(d, M);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setIndex(idx);
  // пиксели модели → блок; в игре модель рисуется вверх ногами (scale 1, -1, -1)
  const s = (o.scale || 1) / 16; geo.applyMatrix4(new THREE.Matrix4().makeScale(s, o.flip ? -s : s, o.flip ? -s : s));
  if (o.gui) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.gui[0] * Math.PI / 180, o.gui[1] * Math.PI / 180, o.gui[2] * Math.PI / 180)));
  geo.computeBoundingBox(); const c = geo.boundingBox!.getCenter(new THREE.Vector3()); geo.translate(-c.x, -c.y, -c.z);
  return { parts: [{ geo, mat: new THREE.MeshLambertMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide }) }], gui: !o.world }; // world — как блок (голова, статуя), иначе — прямо в камеру (щит)
});
// ─── ИКОНКА КАК В ИНВЕНТАРЕ ИГРЫ ─────────────────────────────────────────
// Игра рисует предмет в слоте так: точки модели (0…16 → 0…1) сдвигает на -0.5, применяет «transformation» из описания предмета,
// потом display.gui его модели (сдвиг, поворот XYZ, размер) — и смотрит спереди (вдоль -z), слот — от -0.5 до 0.5.
// Здесь так же: слой = шаблон (наши шаблоны уже сдвинуты на -0.5) + матрица gui (до слота) и local (только transformation — для рамок).
// Особые модели (флаги, головы, статуи, сундуки, щит — в игре кодом): точки в слоте, как их нарисовала сама игра (выгрузка MF-GameDump → public/gui.json)
const D2R = Math.PI / 180;
export const dispM = (d: any) => { const m = new THREE.Matrix4(); if (!d) return m; const t = d.translation || [0, 0, 0], r = d.rotation || [0, 0, 0], sc = d.scale || [1, 1, 1];
  return m.makeTranslation(t[0] / 16, t[1] / 16, t[2] / 16).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0] * D2R, r[1] * D2R, r[2] * D2R, 'XYZ'))).multiply(new THREE.Matrix4().makeScale(sc[0], sc[1], sc[2])); };
// «transformation» описания предмета (сдвиг, поворот слева, размер, поворот справа) в наших координатах (центр блока — 0)
const localM = (tr: any) => { const m = new THREE.Matrix4(); if (!tr) return m;
  if (Array.isArray(tr)) m.fromArray(tr).transpose(); else { const t = tr.translation || [0, 0, 0], l = tr.left_rotation || [0, 0, 0, 1], sc = tr.scale || [1, 1, 1], r = tr.right_rotation || [0, 0, 0, 1];
    const q = (a: any) => Array.isArray(a) ? new THREE.Quaternion(a[0], a[1], a[2], a[3]) : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...(a.axis === 'x' ? [1, 0, 0] : a.axis === 'y' ? [0, 1, 0] : [0, 0, 1])), (a.angle || 0) * D2R);
    m.compose(new THREE.Vector3(t[0], t[1], t[2]), q(l), new THREE.Vector3(sc[0], sc[1], sc[2])).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q(r))); }
  return new THREE.Matrix4().makeTranslation(-.5, -.5, -.5).multiply(m).multiply(new THREE.Matrix4().makeTranslation(.5, .5, .5)); };
export type IconLayer = { tpl: any, gui: THREE.Matrix4, local: THREE.Matrix4, slot?: boolean, front?: boolean };
let GUI: Promise<Record<string, any[]>> | null = null;
// подсказки предметов, как в игре (выгрузка MF-GameDump → public/tips.json): строки из кусков {t, c — цвет, i — курсив}
export let TIPS: Record<string, { t: string, c?: number, i?: boolean }[][]> = {};
export const loadTips = () => fetch('tips.json').then(r => r.ok ? r.json() : {}).then(j => TIPS = j).catch(() => {});
const guiDump = () => GUI ??= fetch('gui.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
async function guiLayer(name: string): Promise<IconLayer | null> {
  const ds = (await guiDump())[name]; if (!ds?.length) return null;
  const parts: any[] = [];
  for (const d of ds) {
    if (!d.v?.length || !d.tex) continue;
    const tex = String(d.tex).replace(/^minecraft:/, '').replace(/^textures\//, '').replace(/\.png$/, '');
    const t = await texture(tex), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i + 20 <= d.v.length; i += 20) { const b = pos.length / 3; for (let k = 0; k < 4; k++) { pos.push(d.v[i + k * 5], d.v[i + k * 5 + 1], d.v[i + k * 5 + 2]); uv.push(d.v[i + k * 5 + 3], 1 - d.v[i + k * 5 + 4]); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const c = d.tint && d.tint !== -1 ? d.tint & 0xffffff : 0xffffff; // 0 и -1 — без окраски; флаг — цвет красителя
    parts.push({ geo, mat: new THREE.MeshLambertMaterial({ map: t, color: c, alphaTest: .1, transparent: t.userData.alpha === 2, side: THREE.DoubleSide }) });
  }
  return parts.length ? { tpl: { parts }, gui: new THREE.Matrix4(), local: new THREE.Matrix4(), slot: true } : null;
}
export async function iconSource(name, tint?: number): Promise<{ flat?: HTMLCanvasElement, layers?: IconLayer[] }> {
  const full = name, v = varOf(name); name = baseOf(name); if (v != null && VCOLOR[v] != null) tint ??= VCOLOR[v]; // зелье, стрела с эффектом — цветом своего зелья
  const layer = async (tpl: any, disp: any, tr?: any, front = false): Promise<IconLayer> => { const local = localM(tr); return { tpl, local, gui: dispM(disp).multiply(local), front }; };
  try {
    let it = await json(BASE + 'items/' + name + '.json'); // описание — общее (в кэше), не менять: вариант — копией
    if (v != null && it.model?.block_state_property) { const c = it.model.cases?.find(c => [].concat(c.when).includes(v)); if (c) it = { ...it, model: c.model }; } // свет 0…15, режим тестового блока
    const top = it.model;
    if (top?.type === 'minecraft:composite' && top.models.every(m => m.type === 'minecraft:model')) // кровать: изголовье + изножье — у каждого свои display и сдвиг
      return { layers: await Promise.all(top.models.map(async m => layer(await build([{ model: m.model }], name), (await model(m.model)).display?.gui, m.transformation))) };
    const def = pickModel(top);
    if (def?.type === 'minecraft:special') {
      const g = await guiLayer(full) || await guiLayer(name); if (g) return { layers: [g] }; // как нарисовала игра
      if (SPECIAL[def.model?.type]) { const tpl = await SPECIAL[def.model.type](def.model); return { layers: [{ tpl, gui: new THREE.Matrix4(), local: new THREE.Matrix4(), slot: false }] }; } // без выгрузки — примерно
    }
    if (def?.type === 'minecraft:model') {
      const m = await model(def.model);
      const l0 = resolve(m.textures, '#layer0');
      if (l0 && !m.elements) return { flat: await flatLayers(m, def.tints || [], tint) };
      if (m.elements) return { layers: [await layer(await build([{ model: def.model }], name), m.display?.gui, def.transformation || top?.transformation, m.gui_light === 'front')] };
    }
  } catch {}
  const st = /_banner$/.test(name) ? str(name, { rotation: '8' }) : defaultState(name);
  return { layers: [await layer(await template(st), (await model('block/block').catch(() => ({ display: {} }))).display?.gui)] };
}

// ─── УСТАНОВКА КАК В ИГРЕ ────────────────────────────────────────────────
export const DIR = { north: [0,0,-1], south: [0,0,1], west: [-1,0,0], east: [1,0,0], up: [0,1,0], down: [0,-1,0] };
const OPP = { north: 'south', south: 'north', west: 'east', east: 'west', up: 'down', down: 'up' };
export const dirOf = v => {
  const a = v.map(Math.abs), i = a.indexOf(Math.max(...a));
  return [['west','east'], ['down','up'], ['north','south']][i][v[i] > 0 ? 1 : 0];
};
const wallOf = n => n === 'torch' ? 'wall_torch' : n.replace(/_(hanging_sign|torch|sign|banner|skull|head|fan)$/, '_wall_$1');

// c: {normal:[x,y,z], look:[x,y,z], hitY:0..1} → [[dx,dy,dz,state], ...]
export function place(name, c) {
  const n = dirOf(c.normal), side = n !== 'up' && n !== 'down';
  if (side && BLOCKS[wallOf(name)] && wallOf(name) !== name) name = wallOf(name);
  const b = BLOCKS[name]; if (!b) return [[0, 0, 0, 'minecraft:' + name]];
  const V = b.props, p = { ...b.def };
  const look = dirOf([c.look[0], 0, c.look[2]]), look3 = dirOf(c.look);
  if (V.facing) {
    if (V.facing.includes('up')) p.facing = /piston|dispenser|dropper|crafter|barrel|command_block/.test(name) ? OPP[look3] : /observer/.test(name) ? look3 : n;
    else if (/wall|ladder|tripwire_hook|trapdoor/.test(name)) p.facing = side ? n : OPP[look]; // люк на стене — от стены, открывается к ней
    else if (/stairs|door|fence_gate|_bed$|repeater|comparator/.test(name)) p.facing = look;
    else p.facing = OPP[look];
  }
  if (V.axis) p.axis = side ? (n === 'east' || n === 'west' ? 'x' : 'z') : 'y';
  if (V.face) { p.face = n === 'up' ? 'floor' : n === 'down' ? 'ceiling' : 'wall'; p.facing = p.face === 'wall' ? n : look; }
  const upper = n === 'down' || (side && c.hitY > .5);
  if (V.half?.includes('top')) p.half = upper ? 'top' : 'bottom';
  if (V.type?.includes('double')) p.type = upper ? 'top' : 'bottom';
  if (V.rotation) p.rotation = String(Math.round((Math.atan2(c.look[0], -c.look[2]) / D + 360) * 16 / 360) % 16);
  if (V.hanging) p.hanging = String(n === 'down');
  for (const k in p) if (!V[k].includes(p[k])) p[k] = b.def[k];
  if (V.half?.includes('upper')) return [[0, 0, 0, str(name, { ...p, half: 'lower' })], [0, 1, 0, str(name, { ...p, half: 'upper' })]];
  if (V.part?.includes('head')) { const d = DIR[p.facing]; return [[0, 0, 0, str(name, { ...p, part: 'foot' })], [d[0], 0, d[2], str(name, { ...p, part: 'head' })]]; }
  return [[0, 0, 0, str(name, p)]];
}

// заборы, стены, панели соединяются с соседями
export const CONNECTS = /fence|_wall$|pane$|iron_bars|redstone_wire|chain|stairs|_door$|chest$|tripwire|vine|glow_lichen|sculk_vein|grass_block|podzol|mycelium/; // вид зависит от соседей
const fam = n => /_wall$/.test(n) ? 'wall' : /fence/.test(n) ? 'fence' : /pane$|iron_bars/.test(n) ? 'pane' : null;
// угол ступенек — как StairBlock.getStairsShape в игре: ступенька спереди повёрнута боком — внешний угол, сзади — внутренний
// (если сбоку не стоит такая же ступенька, смотрящая туда же: тогда это прямой ряд)
function stairShape(p, nb) {
  const st = (d: string) => { const o = nb[d] && parse(nb[d]); return o && /stairs$/.test(o.name) && o.props.half === p.half ? o.props : null; };
  const free = (d: string) => { const o = st(d); return !o || o.facing !== p.facing; };
  const f = st(p.facing);
  if (f && f.facing !== p.facing && f.facing !== OPP[p.facing] && free(OPP[f.facing])) return f.facing === CCW[p.facing] ? 'outer_left' : 'outer_right';
  const b = st(OPP[p.facing]);
  if (b && b.facing !== p.facing && b.facing !== OPP[p.facing] && free(b.facing)) return b.facing === CCW[p.facing] ? 'inner_left' : 'inner_right';
  return 'straight';
}
export function connect(state, nb) { // nb: dir -> state соседа или undefined
  const { name, props } = parse(state), V = BLOCKS[name]?.props, f = fam(name);
  if (/stairs$/.test(name) && props.facing in CW) return str(name, { ...props, shape: stairShape(props, nb) });
  if (!f || !V?.north) return state;
  for (const d of ['north', 'south', 'east', 'west']) {
    const o = nb[d], on = o && (fam(parse(o).name) === f || READY.get(o)?.full);
    props[d] = V[d].includes('true') ? String(!!on) : on ? 'low' : 'none';
  }
  return str(name, props);
}
export const texUrl = p => BASE + 'textures/' + p + '.png';

// поворот состояния на k четвертей против часовой (вид сверху) — для вставки повёрнутой голограммы
const CCWD = { east: 'north', north: 'west', west: 'south', south: 'east' };
export function rotate(state, k) {
  if (!k) return state;
  const { name, props } = parse(state), p = { ...props };
  for (let i = 0; i < k; i++) {
    if (p.facing in CCWD) p.facing = CCWD[p.facing];
    if (p.axis === 'x') p.axis = 'z'; else if (p.axis === 'z') p.axis = 'x';
    if (p.rotation != null) p.rotation = String((+p.rotation + 12) % 16);
    if ('north' in p && 'east' in p) { const o = { ...p }; for (const d in CCWD) p[CCWD[d]] = o[d]; }
  }
  return str(name, p); // ponytail: рельсы (shape north_south…) не поворачиваются — добавить, если понадобится
}

// «нажать» как правой кнопкой в игре; null — блок не реагирует
// real — как на настоящем сервере (прогулка): железные двери и люки рукой не открыть, печь и свеча от клика не зажигаются
export function use(state, real = false) {
  const { name, props } = parse(state), p = { ...props }, V = BLOCKS[name]?.props || {};
  const flip = k => { p[k] = String(p[k] !== 'true'); };
  if ('open' in p && !/iron_(door|trapdoor)/.test(name)) flip('open');
  else if (/lever|_button$/.test(name)) flip('powered');
  else if (name === 'repeater') p.delay = String(+p.delay % 4 + 1);
  else if (name === 'comparator') p.mode = p.mode === 'compare' ? 'subtract' : 'compare';
  else if (name === 'daylight_detector') flip('inverted');
  else if (name === 'note_block') p.note = String((+p.note + 1) % 25);
  else if ('lit' in p && !real) flip('lit');
  else if ('open' in p && !real) flip('open'); // железные двери/люки — в игре от редстоуна, в редакторе можно и рукой
  else return null;
  for (const k in p) if (V[k] && !V[k].includes(p[k])) return null;
  return str(name, p);
}

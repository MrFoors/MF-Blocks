// Ресурсы Minecraft (misode/mcmeta через raw.githubusercontent) → геометрия three.js.
// Сами текстуры не лежат в репозитории — грузятся в браузере при запуске.
import { keyLayers, layersKey, type Layer } from '../world/banner.ts';
import { collisionOf } from '../world/collision.ts';
import * as THREE from 'three';
import { ENT_ITEMS } from '../world/entities.ts';
import { TAB_ORDER, VNAME, VCOLOR, VCOMP } from './tabs.ts';
import { DYES } from '../world/gen/items.ts';
import { customOf, titleOf } from '../world/pages.ts';
import { cube } from './cube.ts';
import { cutoutMips } from './mips.ts';
import { decodePNG } from './png.ts';
import { unzip } from './zip.ts';
import { packed } from './bundle.ts';
import { Parts } from './one.ts';
import { matches, parseRule, type Rule } from './ctm.ts';
export { inBlocks } from './ctm.ts';
// блоки как данные, формы и опора — без браузера (core/world); отсюда — тем, кто берёт всё из mc.ts
import { BLOCKS, PALETTE, setBlocks, parse, str, baseOf, varOf, VAR_PROP, varProps, defaultState, DIR, OPP, dirOf } from '../world/blocks.ts';
import { setModels } from '../world/shapes.ts';
import { setBiomeData, setColormap, type Tint } from '../world/biomes.ts';
export * from '../world/blocks.ts';
export * from '../world/shapes.ts';
export * from '../world/support.ts';
import { fits, merge, plainText, type Files, type PackInfo } from './packs.ts';

export const VERSIONS = ['26.3', '1.21.11'];
const RAW = 'https://raw.githubusercontent.com/misode/mcmeta/';
const LANGF = { ru: 'ru_ru', uk: 'uk_ua', en: 'en_us' };
let BASE = '', VER = '';
export let NAMES = {};

const memo = new Map();
const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
// всё скачанное кладётся в хранилище браузера (Cache API): второй заход — без сети
// хранилище браузера может зависнуть, а не ответить ошибкой (Firefox на части телефонов — загрузка вставала навсегда):
// ждём не дольше 3 с, дальше работаем без него
export const timed = <T>(p: Promise<T> | undefined, ms = 3000, late?: () => void): Promise<T | null> => new Promise(r => { const t = setTimeout(() => { late?.(); r(null); }, ms); Promise.resolve(p).then(v => { clearTimeout(t); r(v ?? null); }, () => { clearTimeout(t); r(null); }); }); // будильник снимаем: раньше он звенел и после ответа, и в ошибках всегда было «warm, preload, warm-up», хотя всё успело
export const cacheOpen = (n: string, ms = 3000): Promise<Cache | null> => { try { return timed(globalThis.caches?.open(n), ms); } catch { return Promise.resolve(null); } }; // в приватном окне caches может бросить сразу
let cbox: Cache | null = null, cver = '', slow = 0, boxOk = false;
// хранилище не ответило ни разу и уже 5 раз молчит — оно зависло (бывает в Firefox): дальше без него, иначе каждый файл ждёт 3 с.
// Хоть раз ответило — значит, живое, просто медленное под нагрузкой (Chrome): не отключаем, иначе ничего не сохраняется
const slowBox = () => { if (!boxOk && ++slow >= 5) cbox = null; };
/** мелкие файлы игры одним куском (one.ts). Долго молчит — как у обычного файла: идём дальше без него */
let parts: Parts, songs: Parts;
export const partsOf = (u: string) => u.includes('/sounds/') ? songs : parts;
async function openBox(version: string) {
  const c = await cacheOpen('mfb-' + version); cbox = c; if (cver === version) return; cver = version; const at = (n: string) => `${RAW}${version}-one/${n}`, open = (pre: string, disk = false) => new Parts(async n => { const r = cbox && await timed(cbox.match(at(pre + n)).then(r => (boxOk = true, r)), 3000, slowBox); return r ? timed<ArrayBuffer | Blob>(disk ? r.blob() : r.arrayBuffer(), 10000, slowBox) : null; }, async (n, b) => { const c = cbox ?? await cacheOpen('mfb-' + version); if (!c) throw Error('хранилище не открылось'); await c.put(at(pre + n), new Response(b)); });
  parts = open(''); songs = open('s', true);
}
// счётчики для экрана загрузки: если встанет — видно, на чём (сеть, разбор PNG, текстуры) и первые ошибки
export const diag = { net: 0, netOk: 0, png: 0, pngOk: 0, tex: 0, texOk: 0, errs: [] as string[] };
export const diagText = () => `net ${diag.netOk}/${diag.net} png ${diag.pngOk}/${diag.png} tex ${diag.texOk}/${diag.tex}` + (diag.errs.length ? ' | ' + diag.errs.join(' | ') : '');
/** файл данных игры (шаблон структуры, таблица добычи) — оттуда же, откуда текстуры, и так же остаётся на устройстве */
export async function gameData(path: string, ver = VER) {
  for (let n = 0; ; n++) { // сервер занят (429) или сеть моргнула — ещё три раза, через 1, 2 и 4 с; вразнобой, чтобы сотня файлов не пришла снова разом
    const r: Response | null = await cfetch(`${RAW}${ver}-data/data/minecraft/${path}`).catch(e => { if (n > 2) throw e; return null; }); if (r?.ok) return r;
    if (r && (n > 2 || r.status === 404)) throw new Error(path + ': ' + r.status); await new Promise(ok => setTimeout(ok, 1000 * 2 ** n * (1 + Math.random() / 2)));
  }
}
export async function cfetch(u) {
  if (PACK && u.startsWith(BASE)) { // файл из ресурспаков игрока — поверх ванильного; '@id/путь' — именно из этого пака (плитки CTM)
    const rel = u.slice(BASE.length), at = rel[0] === '@' ? rel.indexOf('/') : -1;
    const own = at > 0 ? PACKS.find(p => p.id === rel.slice(1, at))?.files.get(rel.slice(at + 1)) : PACK.get(rel);
    if (own) return new Response(await own()); if (at > 0) return new Response(null, { status: 404 });
  }
  const p = await packed(u, one); // тысячи мелких описаний и картинок лежат пачками (bundle.ts)
  if (p !== undefined) return p === null ? new Response(null, { status: 404 }) : new Response(p instanceof ArrayBuffer ? p : JSON.stringify(p));
  return one(u);
}
let hush = 0; // источник просил подождать (429) — ждут все
/** один файл: из хранилища на устройстве или из сети. Сервер занят или сеть моргнула — ещё четыре раза */
async function one(u) { u = u.replace('/./', '/'); // «./» — мимо ресурспака (soundIndex)
  const own = cbox && u.startsWith(RAW) && await partsOf(u).find(u.slice(RAW.length)); if (own) return new Response(own);
  if (cbox) { // тело читаем тоже с ожиданием не дольше 3 с; не дождались — этот файл из сети. Хранилище НЕ выключаем: под нагрузкой
    // (сотни файлов разом) оно отвечает медленно, и раньше после первого же такого раза отключалось до конца — ничего не сохранялось
    // (иконки, файлы игры), и каждый запуск грузил и рисовал всё заново
    const hit = await timed(cbox.match(u).then(r => (boxOk = true, r)), 3000, slowBox), b = hit && await timed(hit.arrayBuffer(), 3000, slowBox);
    if (b) return new Response(b);
  }
  // тело читаем целиком сами, а в хранилище кладём копию байтов — без clone(): в Firefox «раздвоенный» ответ мог встать,
  // если хранилище не дочитывает свою половину. Сеть молчит 20 с — обрываем
  for (let n = 0; ; n++) { const wait = hush - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait * (1 + Math.random() / 4)));
  diag.net++; const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(u, { signal: ac.signal }), b = await r.arrayBuffer(); diag.netOk++; if ((r.status === 429 || r.status >= 500) && n < 4 && u.startsWith(RAW)) { hush = Math.max(hush, Date.now() + 1000 * 2 ** n); continue; }
    if (r.ok && cbox) cbox.put(u, new Response(b.slice(0))).catch(() => {}); // не ждём: запись в хранилище не держит загрузку
    return new Response(b, { status: r.status });
  } catch (e) { if (n > 1 || globalThis.navigator?.onLine === false || !u.startsWith(RAW)) throw e; await new Promise(r => setTimeout(r, 700 * (n + 1))); } finally { clearTimeout(tm); }
  }
}
export const cacheGet = async k => { const r = cbox && await timed(cbox.match(k).then(r => (boxOk = true, r)), 3000, slowBox); return r ? timed(r.text(), 3000, slowBox) : null; };
export const cachePut = (k, v) => cbox?.put(k, new Response(v)).catch(() => {});
const json = u => once(u, async () => { const p = PACK && u.startsWith(BASE) ? undefined : await packed(u, one); if (p !== undefined && p !== null) return p; return cfetch(u).then(r => { if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); }); });
const rid = s => String(s).replace('minecraft:', '');

// ресурспаки игрока (.zip из Minecraft), как в игре: несколько, каждый вкл/выкл, порядок (верхний главный), ручной выбор
// спорных текстур — packs.ts. Сами паки — в хранилище браузера, список и выбор — в localStorage
const PACK_URL = 'https://mfb.local/pack', pkey = (id: string) => PACK_URL + '/' + encodeURIComponent(id);
/** включён ли хоть один ресурспак */ export const hasPack = () => !!PACK;
let PACK: Map<string, () => Promise<Blob>> | null = null, OWNER = new Map<string, string>(), PACKS: { id: string, name: string, files: Files }[] = [];
export let packName = '', packId = '';
async function readPack(f: Blob): Promise<Files> {
  const z = await unzip(f), m = new Map();
  // пак бывает вложен в папку. Файлы своих папок пака (Better Leaves: форма листвы — в betterleaves) — как на них ссылаются модели: «models/betterleaves:block/leaves1.json»
  for (const [n, get] of z) { const q = /(?:^|\/)assets\/([^/]+)\/(.*[^/])$/.exec(n); if (q) m.set(q[1] === 'minecraft' ? q[2] : q[2].replace('/', `/${q[1]}:`), get); }
  if (![...m.keys()].some(k => !k.includes(':'))) throw new Error('no assets/minecraft');
  return m;
}
const lsGet = (k: string, d: any) => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
export const packList = (): PackInfo[] => lsGet('mfb-packs', []);
export const savePacks = (l: PackInfo[]) => { try { localStorage.setItem('mfb-packs', JSON.stringify(l)); } catch {} };
export const packPicks = (): Record<string, string> => lsGet('mfb-pack-picks', {});
export const savePicks = (p: Record<string, string>) => { try { localStorage.setItem('mfb-pack-picks', JSON.stringify(p)); } catch {} };
// новый пак — в «Доступные», как файл, положенный в папку паков. Не пак — ошибка, ничего не сохраняется
export async function addPack(f: File) {
  await readPack(f); const id = f.size + '-' + f.lastModified, c = await caches.open('mfb-pack');
  await c.put(pkey(id), new Response(f)); metas.delete(id);
  if (!packList().some(p => p.id === id)) savePacks([{ id, name: f.name, on: false }, ...packList()]);
}
/** лицо пака для списка: картинка, описание, подходит ли игре */ export type PackFace = { icon: string | null, text: string, fit: ReturnType<typeof fits> };
const metas = new Map<string, Promise<PackFace>>();
/** читает сам файл пака — и выключенного */
export function packFace(id: string, version: string): Promise<PackFace> {
  let m = metas.get(id); if (!m) metas.set(id, m = (async (): Promise<PackFace> => {
    const r = await (await caches.open('mfb-pack')).match(pkey(id)), z = r && await unzip(await r.blob()); if (!z) return { icon: null, text: '', fit: 'unknown' };
    const root = [...z.keys()].find(k => /(^|\/)pack\.mcmeta$/.test(k)), dir = root?.slice(0, -11) ?? '', now = await json(`${RAW}${version}-summary/version.json`).then(v => v.resource_pack_version, () => 0);
    let p: any; try { p = JSON.parse((await (await z.get(root!)!()).text()).replace(/^\uFEFF/, '')).pack; } catch {} const pic = z.get(dir + 'pack.png');
    return { icon: pic ? URL.createObjectURL(await pic()) : null, text: plainText(p?.description), fit: now ? fits(p, now) : 'ok' }; })()); return m;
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
  PACKS.length = 0; PACK = null; OWNER = new Map(); packName = packId = ''; // второй раз — когда из меню вошли в мир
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
  packId = PACKS.map(p => p.id).join('+') + ([...PACK.keys()].some(k => /^models\/[^/]+:/.test(k)) ? '~' : '') + (Object.keys(picks).length ? '#' + [...JSON.stringify(picks)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 0) : ''); // иконки — свои на каждый набор
}
/** главному меню: ресурспаки, картинки кнопок и слова игры — без блоков, предметов и биомов */
export async function loadLight(version: string, lang: string) { BASE = `${RAW}${version}-assets/assets/minecraft/`; await loadPacks().catch(noteErr); await openBox(version); await loadNames(lang).catch(noteErr); }
export async function load(version, lang) {
  BASE = `${RAW}${version}-assets/assets/minecraft/`;
  await loadPacks().catch(e => console.error(e));
  await openBox(version);
  const [blocks, items, ver] = await Promise.all([
    json(`${RAW}${version}-summary/blocks/data.min.json`),
    json(`${RAW}${version}-registries/item/data.min.json`),
    json(`${RAW}${version}-summary/version.json`),
    loadNames(lang),
    json(`${RAW}${version}-summary/data/worldgen/biome/data.min.json`).then(setBiomeData).catch(e => console.error(e)), // биомы: температура, осадки, цвета
  ]);
  const bl: typeof BLOCKS = {};
  for (const n in blocks) bl[n] = { props: blocks[n][0], def: blocks[n][1] };
  const it = new Set(items);
  setBlocks(bl, [...Object.keys(bl).filter(n => it.has(n) && !/^(air|cave_air|void_air)$/.test(n)), ...items.filter(n => !bl[n] && n !== 'air')], ver.data_version); // все предметы игры: блоки, потом остальные (как в поиске творческого)
  VER = version; PAINTINGS = null;
  await loadColormaps();
}
/** карты цветов травы и листвы (colormap/*.png) — для окраски по биому */
async function loadColormaps() {
  await Promise.all((['grass', 'foliage', 'dry'] as const).map(async k => { try {
    const r = await cfetch(BASE + 'textures/colormap/' + (k === 'dry' ? 'dry_foliage' : k) + '.png'); if (!r.ok) return;
    const bm = await createImageBitmap(await r.blob()), cv = new OffscreenCanvas(256, 256), g = cv.getContext('2d')!; g.drawImage(bm, 0, 0);
    setColormap(k, g.getImageData(0, 0, 256, 256).data);
  } catch (e) { console.error(e); } }));
}
/** чем окрашивается блок по биому (BlockColors игры): трава, листва, сухая листва, вода; null — не по биому */
export function tintKind(n: string): Tint | null {
  if (/^(water|bubble_column|water_cauldron)$/.test(n)) return 'water';
  if (/^(oak|jungle|acacia|dark_oak|mangrove)_leaves$|^vine$/.test(n)) return 'foliage';
  if (n === 'leaf_litter') return 'dry';
  if (/^(grass_block|short_grass|tall_grass|fern|large_fern|potted_fern|bush|sugar_cane|pink_petals|wildflowers)$/.test(n)) return 'grass';
  return null;
}
/** список звуков игры (sounds.json) и сам звук. «./» — чтобы список взялся из игры, а не из ресурспака: там он обычно только со своими звуками; ponytail: новые события пака не слышны, замена файлов — да */
export const soundIndex = (): Promise<Record<string, { sounds: (string | { name: string, volume?: number, pitch?: number, weight?: number, type?: string, attenuation_distance?: number })[] }>> => json(BASE + './sounds.json');
export const soundFile = async (n: string) => { const r = await cfetch(BASE + 'sounds/' + n + '.ogg'); return r.ok ? r.arrayBuffer() : null; };
export async function loadNames(lang) { NAMES = await json(BASE + `lang/${LANGF[lang]}.json`); }
export const nameOf = n => { if (VNAME[n]) return VNAME[n]; if (n?.startsWith('compass#@')) return NAMES['item.minecraft.lodestone_compass'] || 'Lodestone Compass'; const v = varOf(n); n = baseOf(n); const s = NAMES['block.minecraft.' + n] || NAMES['item.minecraft.' + n] || n.replace(/_/g, ' ');
  if (v == null || HUE.test(v) || v[0] === '@' || v[0] === '*') return s;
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
// компоненты предмета (для рамки в схеме): из выгрузки; свет и тестовый блок — состояние блока
/** крашеная кожа и звезда фейерверка: вариант «cRRGGBB» — значок и вещь в руке нужного цвета */
const HUE = /^c([0-9a-f]{6})(?:t\w+)?$/, /** отделка брони: в конце варианта «t» и материал */ TRIM = /^(?:c[0-9a-f]{6})?t(\w+)$/, hue = (n: string) => { const m = HUE.exec(varOf(n) ?? ''); return m ? parseInt(m[1], 16) : null; };
/** цвет звезды — среднее её цветов (client/color/item/Firework) */
const starHue = (e: any): number | null => { const l: number[] = e?.colors ?? []; return l.length ? [16, 8, 0].reduce((r, b) => r << 8 | Math.floor(l.reduce((s, c) => s + (c >> b & 255), 0) / l.length), 0) : null; };
const STONE = 'minecraft:lodestone_tracker'; // компас, привязанный к магнетиту: «compass#@x,y,z» (не в обычном мире — ещё и измерение), цели уже нет — «compass#@»
/** флаг с узорами «red_banner#*rhombus.cyan.border.gray»; щит — сначала цвет основы: «shield#*red.rhombus.cyan» */
const FLAG = 'minecraft:banner_patterns', SHIELD = 'minecraft:base_color', flagComps = (n: string) => { const v = n.split('#*')[1], own = n.startsWith('shield'), i = v.indexOf('.'), l = keyLayers(!own ? v : i < 0 ? '' : v.slice(i + 1)); return { ...(l.length ? { [FLAG]: l } : {}), ...(own ? { [SHIELD]: i < 0 ? v : v.slice(0, i) } : {}) }; };
/** картинка полотна или щита с узорами — для texture() */
export const flagTexOf = (base: string, l: Layer[]) => 'flag:' + [base, layersKey(l)].filter(Boolean).join('.');
export const flagTex = (n: string): string | null => { const [b, v] = n.split('#*'); return v === undefined ? null : b === 'shield' ? 'shield:' + v : 'flag:' + b.replace(/_banner$/, '') + '.' + v; };
const CHART = 'minecraft:map_id'; // карта с номером: «filled_map#@7»
export const compOf = (n: string): any => n.includes('#*') ? flagComps(n) : /map#@/.test(n) ? { [CHART]: +n.split('#@')[1] } : n.startsWith('compass#@') ? { [STONE]: { ...n.length > 9 ? { target: { pos: n.slice(9).split(',').slice(0, 3).map(Number), dimension: 'minecraft:' + (n.split(',')[3] ?? 'overworld') } } : {}, tracked: true } } : hue(n) != null ? baseOf(n) === 'firework_star' ? { 'minecraft:firework_explosion': { shape: 'small_ball', colors: [hue(n)] } } : { 'minecraft:dyed_color': hue(n) } : VCOMP[n] || (varProps(n) ? { 'minecraft:block_state': varProps(n) } : null);
/** варианты по предмету: название и его содержимое строкой */ let vars: Map<string, [string, string][]> | null = null;
const varsOf = (id: string) => { if (!vars) { vars = new Map(); for (const k in VCOMP) { const b = baseOf(k), l = vars.get(b) ?? []; l.push([k, JSON.stringify(VCOMP[k])]); vars.set(b, l); } } return vars.get(id); };
export const fromComp = (id: string, c: any): string => { if (c == null) return id; /* обычный предмет: раньше ради него каждый кадр разбирали все варианты всех предметов — 4,7 % времени страницы (Redmi, 2026-12-30) */ if (id === 'compass' && c?.[STONE]) { const t = c[STONE].target, d = t?.dimension?.replace('minecraft:', ''); return 'compass#@' + (t?.pos?.join() ?? '') + (d && d !== 'overworld' ? ',' + d : ''); } if (c?.[CHART] !== undefined) return id + '#@' + c[CHART]; const l = varsOf(id); if (l) { const j = JSON.stringify(c); for (const [k, v] of l) if (v === j) return k; }
  if (c?.[FLAG]?.length || id === 'shield' && c?.[SHIELD]) return id + '#*' + [...id === 'shield' ? [c[SHIELD] ?? 'white'] : [], layersKey(c[FLAG] ?? [])].filter(Boolean).join('.');
  const dc = c?.['minecraft:dyed_color'], h = id === 'firework_star' ? starHue(c?.['minecraft:firework_explosion']) : typeof dc === 'number' ? dc : dc?.rgb, tm = c?.['minecraft:trim']?.material, end = typeof tm === 'string' ? 't' + tm.replace(/^minecraft:/, '') : ''; if (h != null) return id + '#c' + (h & 0xffffff).toString(16).padStart(6, '0') + end; if (end) return id + '#' + end;
  const bs = c?.['minecraft:block_state'], p = VAR_PROP[id]; return bs && p && bs[p] != null ? id + '#' + bs[p] : id; };
// вкладка как в игре: свет — 16 уровней, тестовый блок — 4 режима, картины — каждая отдельно (в «Инструментах оператора» — те,
// что не появляются при установке: Земля, Вода, Огонь, Ветер). Зелья, стрелы с эффектом… — пока по одному (нужна выгрузка содержимого)
/** зачарованная книга: во вкладке — только высший уровень, а поиск показывает все (CreativeModeTabs, SEARCH_TAB_ONLY). Низшие выводим из высшего */
const BOOK = /^(enchanted_book#(\w+)\.)(\d+)$/, lower = (n: string) => { const m = BOOK.exec(n); return m ? Array.from({ length: +m[3] }, (_, i) => m[1] + (i + 1)) : [n]; };
for (const k of Object.keys(VCOMP)) for (const [i, b] of lower(k).entries()) VCOMP[b] ??= { 'minecraft:stored_enchantments': { ['minecraft:' + BOOK.exec(b)![2]]: i + 1 } };
/** всё для поиска: что есть во вкладках, по порядку */ export const searchItems = () => [...new Set(TABS.flatMap(tb => tabItems(tb).flatMap(lower)))];
const TEST_MODES = ['start', 'log', 'fail', 'accept'];
export function tabItems(tab) {
  const has = new Set(PALETTE), seen: Record<string, number> = {}, out: string[] = [];
  for (const n of tab.id === 'spawnEggs' ? [...TAB_ORDER.spawnEggs, 'ender_dragon_spawn_egg'] : TAB_ORDER[tab.id]) {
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
let STACK: Record<string, number> | null = null; /** сколько у предмета компонентов — для F3+H */ let PARTS: Record<string, string[]> = {};
export async function maxStack(n: string) {
  if (!STACK) STACK = await json(`${RAW}${VER}-summary/item_components/data.min.json`).then(d => { PARTS = Object.fromEntries(Object.entries(d).map(([k, v]: any) => [k, Object.keys(v)])); return d; }).then(d => Object.fromEntries(Object.entries(d).map(([k, v]: any) => [k, v['minecraft:max_stack_size'] ?? 64]))).catch(() => null);
  return STACK?.[baseOf(n)] ?? 64;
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
// frames (порядок, у кадра может быть своё время), interpolate (плавный переход), width/height кадра. Показ — render/anim.ts, 20 тиков в секунду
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
let wipes = 0;
/** холст в обычной памяти: с него читают точки, а чтение с холста видеокарты ждёт её — до 84 мс на упавший предмет (Redmi, 2026-12-30) */
const plain = (w: number, h: number) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d', { willReadFrequently: true }); return cv; };
/** приложение вернулось из фона: Android мог стереть холсты (картинки из texture().userData.canvas перерисуются при первом обращении) */
export const canvasesWiped = () => { wipes++; };
/** картинка с холста — текстурой из обычной памяти: переживает уход в фон (CanvasTexture после него пустая) */
export function flatTexture(cv: HTMLCanvasElement) {
  const w = cv.width, h = cv.height, px = cv.getContext('2d')!.getImageData(0, 0, w, h).data, data = new Uint8Array(px.length); for (let y = 0; y < h; y++) data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  const t = new THREE.DataTexture(data, w, h); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; // DataTexture — уже без сглаживания
}
/** картинка из файлов игры как есть (небо) */
export const picture = async (path: string) => { const r = await cfetch(texUrl(path)); if (!r.ok) throw new Error(path + ': ' + r.status); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); };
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
      const t = new THREE.DataTexture(data, w, h); t.needsUpdate = true; let seen = wipes;
      Object.defineProperty(t.userData, 'canvas', { get() { if (seen !== wipes) { seen = wipes; const g = cv.getContext('2d'), im = g.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(data.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); g.putImageData(im, 0, 0); } return cv; } }); // вернулись из фона — холст мог быть стёрт: рисуем заново из памяти
      // как в игре: вблизи — чёткие пиксели, вдали — мип-карты (без ряби), анизотропия — ровно под углом
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
      t.userData.alpha = mid > px.length / 64 ? 2 : cut ? 1 : 0; // 2 полупрозрачная, 1 вырезанная
      t.mipmaps = cutoutMips(data, w, h, t.userData.alpha === 1) as any; t.generateMipmaps = false; // свои мип-карты: трава вдали не мерцает, Firefox не рисует чёрным (mips.ts)
      if (anim) { anim.frames = new Map([...new Set(anim.seq.map(f => f.i))].map(i => [i, cutoutMips(anim.frame(i), w, h, t.userData.alpha === 1)])); delete anim.frame;
        anim.at = 0; anim.sub = 0; t.userData.anim = anim; ANIMS.push(t); } // кадр показывает render/anim.ts
      ok(t);
    };
    if (/^(flag|shield):/.test(path)) return void woven(path).then(cv => done(cv)).catch(e => { noteErr(e); done(missing()); });
    cfetch(BASE + (path.startsWith('optifine/') || path[0] === '@' ? '' : 'textures/') + path + '.png').then(r => r.ok ? r.arrayBuffer() : null).then(async buf => {
      if (!buf) return done(missing());
      // пиксели разбираем сами (png.ts) — с холста их не читаем; холст (для плоских иконок) собираем из них же
      diag.png++; const im = await decodePNG(buf).catch(e => { noteErr(e); return null; }); if (im) diag.pngOk++;
      if (im) {
        const s = im.w, h = path.startsWith('entity/') ? im.h : Math.min(im.h, s), px = new Uint8ClampedArray(s * h * 4); px.set(im.data.subarray(0, px.length)); // анимированные — первый кадр (дальше — anim); у сущностей кадров нет, картинка целиком (страйдер 64×128)
        const cv = plain(s, h); cv.getContext('2d').putImageData(new ImageData(px, s, h), 0, 0);
        return done(cv, px, im.h > im.w ? await animOf(path, im).catch(() => null) : undefined);
      }
      const img = await createImageBitmap(new Blob([buf])); // редкий PNG (16 бит, чересстрочный) — как раньше, через холст
      const s = img.width, cv = plain(s, path.startsWith('entity/') ? img.height : Math.min(img.height, s));
      cv.getContext('2d').drawImage(img, 0, 0); done(cv);
    }).catch(e => { noteErr(e); done(missing()); });
  }));
}
const mats = new Map();
function material(t, tint, two = true, kind: Tint | null = null) { // kind — окраска по биому: цвет у вершин (картинка кусков), tint — запасной // two: полупрозрачное и тонкое (растения) — с двух сторон; у кубов (цветное стекло) задние грани не видны, как в игре
  const k = t.uuid + tint + two + (kind || '');
  if (!mats.has(k)) mats.set(k, Object.assign(new THREE.MeshLambertMaterial({
    map: t, color: tint, side: t.userData.alpha === 2 && two ? THREE.DoubleSide : THREE.FrontSide, // у травы и цветов в модели две грани спина к спине: с двусторонними они спорили за одну глубину и мерцали вблизи
    transparent: t.userData.alpha === 2, depthWrite: t.userData.alpha !== 2, alphaTest: t.userData.alpha === 1 ? .5 : 0,
    polygonOffset: t.userData.alpha === 1, polygonOffsetFactor: 0, polygonOffsetUnits: -4, // накладка лежит прямо на грани — без сдвига они мерцают, споря за глубину. Сдвиг — без поправки на наклон: с ней бок соседней листвы вылезал поверх верха щелью в одну точку (заметил пользователь 2027-01-02)
  }), { userData: { kind } }));
  return mats.get(k);
}
/** НАКЛАДКА В САМОЙ ГРАНИ. Бок дёрна в игре — две грани в одном месте: земля и крашеная трава поверх. Собираем их картинки в одну, а в прозрачность кладём, где красить цветом биома: 255 — трава, 0 — земля (texarr.ts, bothTints).
 *  В густом бамбуке накладки были 7–9 % всех граней кадра (замер 2026-12-30). Только для сборки земли: у самой модели (parts) остаются две */
const laid = new Map<string, any>();
function overlaid(a: any, b: any) {
  const k = a.uuid + b.uuid; let m = laid.get(k); if (m) return m; const A = a.map.image, B = b.map.image, data = new Uint8Array(A.data);
  for (let i = 0; i < data.length; i += 4) { const on = B.data[i + 3] > 127; if (on) for (let c = 0; c < 3; c++) data[i + c] = B.data[i + c]; data[i + 3] = on ? 255 : 0; }
  const t = new THREE.DataTexture(data, A.width, A.height); t.userData = { ...a.map.userData, alpha: 0 };
  laid.set(k, m = Object.assign(new THREE.MeshLambertMaterial({ map: t, color: b.color }), { userData: { kind: b.userData.kind } })); return m;
}
function lay(quads: any[]): any[] {
  const out: any[] = [], same = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-4);
  for (const q of quads) { const m = q.mat, im = m?.map?.image, i = q.di < 0 || q.ctm || q.ov || !(m?.alphaTest > 0) || !im?.data || m.map.userData.anim ? -1 : out.findIndex(o => { const n = o.mat, jm = n?.map?.image; return o.di === q.di && !o.ctm && !o.ov && !n.alphaTest && !n.transparent && !n.userData.kind && n.color.getHex() === 0xffffff && !n.map.userData.anim && jm?.data && jm.width === im.width && jm.height === im.height && im.width === im.height && same(o.p, q.p) && same(o.u, q.u); });
    if (i < 0) out.push(q); else out[i] = { ...out[i], mat: overlaid(out[i].mat, m) }; } return out;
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
const CONDUIT = { textures: { all: 'entity/conduit/base' }, elements: [(b => ({ ...b, faces: Object.fromEntries(Object.entries(b.faces).map(([f, q]: any) => [f, { ...q, uv: [q.uv[0] * 2, q.uv[1] * 4, q.uv[2] * 2, q.uv[3] * 4] }])) }))(ebox([5, 5, 5], [11, 11, 11], 0, 0, 6, 6, 6, false))] }; // картинка 32×16; работает — render/conduit.ts
const SHULKER = (n: string) => { const c = n.replace(/_?shulker_box$/, ''); return { textures: { all: 'entity/shulker/shulker' + (c ? '_' + c : '') },
  elements: [ebox([0, 0, 0], [16, 8, 16], 0, 28, 16, 8, 16, false), ebox([0, 4, 0], [16, 16, 16], 0, 0, 16, 12, 16, false)] }; };
/** крышку открывают (render/lids.ts): off — блок без неё, only — она одна */
const lidOf = (m: any, lid?: string) => lid ? { ...m, elements: lid === 'off' ? m.elements.slice(0, 1) : m.elements.slice(1) } : m;
const FACING_XY = { up: {}, down: { x: 180 }, north: { x: 90 }, south: { x: 90, y: 180 }, east: { x: 90, y: 90 }, west: { x: 90, y: 270 } }; // как у стержня Края
const fake = (tx, from, to, tintindex?) => ({ textures: { all: tx }, elements: [{ from, to, faces: ALL({ texture: '#all', tintindex }) }] });

// сквозь это ходят (как в игре): растения, факелы, таблички, кнопки, рельсы, жидкости…
const NO_COLLIDE = /(^|_)(torch|sapling|flower|tulip|orchid|allium|bluet|daisy|poppy|dandelion|cornflower|lily_of_the_valley|grass|fern|bush|roots|vine|vines|button|pressure_plate|rail|sign|banner|lever|tripwire|fire|cobweb|wire|sprouts|seagrass|kelp|coral|fan|mushroom|wheat|carrots|potatoes|beetroots|stem|cane|sugar_cane|water|lava|air|light|structure_void|pink_petals|leaf_litter|wildflowers)$/;
async function build(applies, name, props: Record<string, string> = {}) {
  const by = new Map(); let full = false; const boxes: number[][] = [], quads: any[] = [], liquid = name === 'water' || name === 'lava'; // boxes — для столкновений: [x0,y0,z0,x1,y1,z1] в блоке (-.5….5)
  const solid = !NO_COLLIDE.test(name);
  let particle = '', ptint = 0xffffff; // текстура частиц (#particle модели) — крошки при ломании (TerrainParticle)
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const a of applies) {
    let m = a.fake || await model(a.model).catch(() => null);
    if (!m) continue;
    if (!particle) particle = resolve(m.textures, '#particle') || '';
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
        const f = e.faces[dir], tp = resolve(m.textures, f.texture in m.textures ? '#' + f.texture : f.texture); // имя без «#» игра тоже понимает (heavy_core)
        if (!tp) continue;
        n.set(dir === 'east' ? 1 : dir === 'west' ? -1 : 0, dir === 'up' ? 1 : dir === 'down' ? -1 : 0, dir === 'south' ? 1 : dir === 'north' ? -1 : 0).applyMatrix3(N).normalize();
        { const ax = /east|west/.test(dir) ? 0 : /up|down/.test(dir) ? 1 : 2; if ((b[(ax + 1) % 3 + 3] - b[(ax + 1) % 3]) * (b[(ax + 2) % 3 + 3] - b[(ax + 2) % 3]) < 0) n.negate(); } // коробка вывернута внутрь (хранилище, рассадники): видна изнанка, и смотрит она внутрь (FaceBakery.calculateFacing)
        const tc = f.tintindex != null ? tint(name, props) : 0xffffff; if (f.tintindex != null && tp === particle) ptint = tc; // листва — крошки той же окраски
        const two = liquid || (!!e.rotation?.angle || Math.min(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < .99) && !e.faces[OPP[dir]]; // two: вода — видна и снизу; у плоскости с гранями с обеих сторон каждая рисуется одной стороной — иначе вдвое больше работы (веточки листвы)
        const fd = dirOf([n.x, n.y, n.z]), ctm = PACK && await ctmFor(rid(tp), name, props, fd, tc, two); // CTM: в куске — своя плитка по месту блока
        const ov = PACK ? await ovFor(rid(tp), name, props, fd) : null; // слои поверх грани (overlay)
        const it = ctm ? /^(horizontal|vertical)/.test(ctm.rule.method) ? 3 : ctm.rule.method === 'top' ? -1 : 0 : -1; // плитка «один, без соседей»
        const mt = material(await texture(it >= 0 ? (t0 => t0 === '<default>' || t0 === '<skip>' ? tp : t0)(ctm.rule.tiles[it]) : tp), tc, two, f.tintindex != null ? tintKind(name) : null); // иконка и одиночная модель — первая плитка (у базовой бывает надпись «включи CTM»)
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
        // gx/gy/gz — как меняется текстура вдоль оси (на блок); целая плитка — такие грани соседних блоков склеиваются в одну полосу
        const grad = (ax: number) => { for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if ([0, 1, 2].every(k => k === ax ? Math.abs(p[b * 3 + k] - p[a * 3 + k]) > .99 : Math.abs(p[b * 3 + k] - p[a * 3 + k]) < 1e-4)) {
          const d = p[b * 3 + ax] - p[a * 3 + ax], du = (u[b * 2] - u[a * 2]) / d, dv = (u[b * 2 + 1] - u[a * 2 + 1]) / d; return Math.abs(Math.abs(du) + Math.abs(dv) - 1) < 1e-4 ? [du, dv] : null; } return null; };
        quads.push({ tex: rid(tp), ov, mat: mt, di: edge ? ['east', 'west', 'up', 'down', 'south', 'north'].indexOf(dn) : -1, p, n: [n.x, n.y, n.z], u, gx: edge && grad(0), gy: edge && grad(1), gz: edge && grad(2), d: dn, ctm });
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
  /** грань — во весь бок блока */ const whole = (q: any) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; q.p.forEach((c: number, i: number) => { lo[i % 3] = Math.min(lo[i % 3], c); hi[i % 3] = Math.max(hi[i % 3], c); }); return hi.filter((h, i) => h - lo[i] > .99).length === 2; };
  // куб из шести отдельных граней (большие грибы): в модели нет ни одного целого куба, но снаружи он сплошной — собираем как обычный блок, а не копиями модели (команда видеокарте на каждую грань)
  if (!full && !liquid && quads.length >= 6 && quads.every(q => q.di >= 0) && [0, 1, 2, 3, 4, 5].every(d => quads.some(q => q.di === d && whole(q)))) { full = true; if (solid && !boxes.length) boxes.push([-.5, -.5, -.5, .5, .5, .5]); }
  const cube = full || liquid; // такие собираются в общую сетку куска с отсечением граней
  // Глухой — у каждой стороны есть сплошная грань; что нарисовано поверх неё, не важно. Раньше дырявая картинка на любой грани делала блок сквозным, и дёрн (у него на боках — трава поверх земли) не закрывал землю под собой:
  // каждая десятая грань кадра была спрятана внутри земли (замер 2026-12-30)
  const wall = (d: number) => quads.some(q => q.di === d && !q.mat.transparent && !q.mat.alphaTest && whole(q));
  return { particle, ptint, parts, full, boxes, quads: cube ? lay(quads) : quads, cube, liquid, opaque: full && [0, 1, 2, 3, 4, 5].every(wall) };
}

function test(when, props) {
  if (when.OR) return when.OR.some(w => test(w, props));
  if (when.AND) return when.AND.every(w => test(w, props));
  return Object.entries(when).every(([k, v]) => String(v).split('|').includes(String(props[k])));
}
export const READY = new Map(); // state -> шаблон, когда уже загружен
/** модель собрана — её форму надо отдать ядру в фоновом потоке (editor/edit.ts) */
export const readyHook: { fn: ((state: string, t: any) => void) | null } = { fn: null };
const ready = (state: string, t: any) => { READY.set(state, t); readyHook.fn?.(state, t); };
setModels(s => READY.get(s)); // формы для правил мира (core/world/shapes.ts)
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
    const kd = tc !== 0xffffff ? tintKind(rule.tintBlock || name) : null;
    return { rule, mats: ts.map(t => t && material(t, tc, false, kd)), axis: props.axis };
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
    const ts = await Promise.all(rule.tiles.map(t => texture(t === '<default>' || t === '<skip>' ? tex : t))), kd = tint !== 0xffffff ? tintKind(name) : null, mats = ts.map(t => material(t, tint, two, kd));
    // плитка, которая подменяется своим правилом (цепочка); сама на себя (1 → 1 3 5 7) — не цепочка: иначе ждала бы саму себя
    const subs = seen.length < 3 ? await Promise.all(rule.tiles.map(t => t === '<default>' || t === '<skip>' || t === tex ? null : ctmFor(t, name, props, face, tint, two, [...seen, key]))) : [];
    if (subs.some(Boolean)) return { rule, mats, subs, axis: props.axis };
    if (rule.method === 'ctm_compact') { // четверти из 5 плиток — своя текстура на каждое сочетание (их немного), по запросу
      const cache = new Map<string, any>();
      return { rule, mats, axis: props.axis, comp: (q: number[]) => { const k = q.join(); let m = cache.get(k); if (!m) cache.set(k, m = material(quarters(ts, q), tint, two, kd)); return m; } };
    }
    const s = ts[0].image.width, n = rule.w * rule.h / gcd(rule.w, rule.h); // n — наименьшее общее кратное ширины и высоты
    if (rule.method === 'repeat' && n * s <= 512 && ts.every(t => t.image.width === s)) return { rule, mats, big: material(bigTex(ts, rule.w, rule.h, n), tint, two, kd), n };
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
    if (/(^|_)shulker_box$/.test(name)) applies = [{ fake: lidOf(SHULKER(name), props.lid), ...FACING_XY[props.facing || 'up'] }];
    else if (/(^|_)chest$/.test(name)) applies = [{ fake: lidOf(CHEST(name, props.type), props.lid), y: { north: 0, east: 90, south: 180, west: 270 }[props.facing] || 0 }];
    else if (name === 'decorated_pot') applies = [{ fake: POT, y: { north: 0, east: 90, south: 180, west: 270 }[props.facing] || 0 }];
    else if (name === 'end_portal' || name === 'end_gateway') { // AbstractEndPortalRenderer: у портала — верх (12/16) и низ (6/16), у врат — все грани
      const f = { texture: '#sky', uv: [0, 0, 4, 4] }, gate = name === 'end_gateway'; applies = [{ fake: { textures: { sky: 'entity/end_portal/end_portal' }, elements: [{ from: [0, gate ? 0 : 6, 0], to: [16, gate ? 16 : 12, 16], faces: { up: f, down: f, ...(gate ? { north: f, south: f, east: f, west: f } : {}) } }] } }]; }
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
      if (name === 'bell') applies.push({ fake: BELL }); if (name === 'conduit') applies = [{ fake: CONDUIT }];
    }
    if (name === 'bubble_column' || name === 'conduit' && props.lid) { const t = { parts: [], quads: [], boxes: [], full: false, cube: false }; ready(state, t); return t; } // сам столб не виден — видна вода в нём (рисует кусок) и пузырьки
    let t = await build(applies, name, props);
    if (!t.parts.length) t = await build([{ fake: fake('missing', [0, 0, 0], [16, 16, 16]) }], name);
    if (name === 'water') (t as any).overlay = await texture('block/water_overlay').then(x => material(x, tint(name), true, 'water')).catch(() => null); // бок воды у стекла и листвы (как в игре)
    ready(state, t);
    return t;
  });
}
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
export async function itemFixed(name: string): Promise<{ rotation?: number[], translation?: number[], scale?: number[] }> { return itemDisplay(name, 'fixed'); }
/** как предмет показывают (display.<ctx> его модели): fixed — в рамке, ground — на земле, firstperson_righthand — в руке от первого лица */
/** как броня выглядит на игроке (assets/equipment/<вид>.json): слои — текстура и цвет некрашеной кожи */
export const equipment = (id: string): Promise<{ trim_overrides?: { when: { material?: string }, palette?: string }[], layers: Record<string, { texture: string, dyeable?: { color_when_undyed?: number } }[]> }> => json(BASE + 'equipment/' + id + '.json');
export type ItemCtx = 'gui' | 'head' | 'fixed' | 'ground' | 'firstperson_righthand' | 'thirdperson_righthand' | 'firstperson_lefthand' | 'thirdperson_lefthand';
/** now — модель вместо обычной (лук натянут: bow_pulling_1) */
export async function itemDisplay(name: string, ctx: ItemCtx, now?: string): Promise<{ rotation?: number[], translation?: number[], scale?: number[] }> {
  name = baseOf(name); const right = ctx.replace('left', 'right'); // для левой руки нет своего — как для правой (ItemTransforms)
  try { const it = await json(BASE + 'items/' + name + '.json'), d = now ? { type: 'minecraft:model', model: 'minecraft:item/' + now } : pickModel(it.model, ctx), m = d && await model(d.type.endsWith('special') ? d.base : d.model); if (m) return m.display?.[ctx] ?? m.display?.[right] ?? {}; } catch {} // особые (шалкер, щит, голова) — у их base; нет такого места — как есть (NO_TRANSFORM)
  try { if (BLOCKS[name]) return (b => b[ctx] ?? b[right])((await model('block/block')).display) || { scale: [.5, .5, .5] }; } catch {}
  return ctx === 'fixed' ? { rotation: [0, 180, 0] } : { translation: [0, 2, 0], scale: [.5, .5, .5] };
}
// иконка как в инвентаре: плоская картинка предмета или сама модель
// описание модели предмета (items/*.json) → обычная модель там, где предмет показывают (ctx: gui — инвентарь, fixed — рамка):
// выбор по месту показа — тот случай, где он есть (трезубец, копья: короткая модель, а не «в руке»); условие — «нет»,
// выбор по другому — запасной/первый, шкала — первый
function pickModel(d: any, ctx = 'gui', n = 0, trim?: string): any {
  if (!d || n > 8) return null;
  const t = String(d.type || '').replace('minecraft:', '');
  if (t === 'model') return d;
  if (t === 'condition') return pickModel(d.on_false, ctx, n + 1, trim);
  if (t === 'select') {
    const c = /display_context/.test(d.property) && d.cases?.find(c => [].concat(c.when).includes(ctx));
    const tr = trim && /trim_material/.test(d.property) && d.cases?.find(c => [].concat(c.when).includes('minecraft:' + trim));
    return pickModel(c ? c.model : tr ? tr.model : d.fallback || d.cases?.[0]?.model, ctx, n + 1, trim);
  }
  if (t === 'range_dispatch') return pickModel(d.fallback || d.entries?.[0]?.model, ctx, n + 1);
  if (t === 'composite') return pickModel(d.models?.[0], ctx, n + 1);
  if (t === 'special') return d; // сундук, флаг, щит… — рисуется отдельно
  return null; // special (сундук, флаг, голова, щит…) — рисуется блоком ниже
}
// плоский предмет: слои layer0, layer1… друг на друга; слой с окраской (tints[i]: кожаная броня, зелье, стрела с эффектом…) —
// умножен на цвет, как в игре. tint — цвет варианта (зелье «Скорость»…), иначе цвет по умолчанию из описания
const tintRGB = (t: any, over?: number) => { const c = over ?? (t?.type === 'minecraft:constant' ? t.value : t?.type === 'minecraft:grass' ? 0x7cbd6b /* трава по карте цветов: тепло 0.5, влажность 1 */ : t?.default ?? t?.value); return c == null ? null : [c >> 16 & 255, c >> 8 & 255, c & 255]; };
/** картинка, перекрашенная палитрой (PaletteMapping): цвет из trim_base — на тот же по счёту цвет палитры */
export const paletted = (tex: string, pal: string): Promise<HTMLCanvasElement> => once('pal' + tex + pal, async () => {
  const px = (cv: HTMLCanvasElement) => cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height), [src, from, to] = (await Promise.all([tex, 'palettes/trim_base', 'palettes/' + pal].map(p => texture(p)))).map((t: any) => px(t.userData.canvas)), map = new Map<number, number>();
  const rgb = (d: ArrayLike<number>, i: number) => d[i] << 16 | d[i + 1] << 8 | d[i + 2]; for (let i = 0; i < from.data.length; i += 4) if (from.data[i + 3]) map.set(rgb(from.data, i), i);
  const d = src.data; for (let i = 0; i < d.length; i += 4) { const j = d[i + 3] ? map.get(rgb(d, i)) : undefined; if (j === undefined) continue; const a = to.data; d[i] = a[j]; d[i + 1] = a[j + 1]; d[i + 2] = a[j + 2]; d[i + 3] = Math.floor(d[i + 3] * a[j + 3] / 255); }
  const out = plain(src.width, src.height); out.getContext('2d')!.putImageData(src, 0, 0); return out;
});
/** картинка, умноженная на цвет */
const dyed = (cv: HTMLCanvasElement, c: number, w = cv.width, h = cv.height) => { const t = plain(w, h), g = t.getContext('2d')!; g.drawImage(cv, 0, 0, w, h, 0, 0, w, h); const im = g.getImageData(0, 0, w, h); for (let k = 0; k < im.data.length; k += 4) for (let i = 0; i < 3; i++) im.data[k + i] = im.data[k + i] * (c >> 16 - i * 8 & 255) / 255; g.putImageData(im, 0, 0); return t; };
/** полотно флага или щит: основа и узоры своими цветами друг на друга (submitPatterns) */
async function woven(path: string): Promise<HTMLCanvasElement> {
  const [kind, v] = path.split(':'), [base, ...r] = v.split('.'), dir = kind === 'flag' ? 'banner' : 'shield', l = [['base', base], ...Array.from({ length: r.length >> 1 }, (_, i) => [r[i * 2], r[i * 2 + 1]])], of = async (p: string) => (await texture(`entity/${dir}/${p}`)).userData.canvas as HTMLCanvasElement;
  const all = await Promise.all(l.map(([p]) => of(p))), w = all[0].width, h = all[0].height, out = plain(w, h), g = out.getContext('2d')!; g.imageSmoothingEnabled = false; if (kind === 'shield') g.drawImage(await of('shield_base'), 0, 0, w, h);
  all.forEach((cv, i) => g.drawImage(dyed(cv, DYE[l[i][1]] ?? 0xffffff), 0, 0, w, h)); return out;
}
async function flatLayers(m: any, tints: any[], over?: number) {
  const base: HTMLCanvasElement = (await texture(resolve(m.textures, '#layer0'))).userData.canvas, w = base.width, h = Math.min(base.height, base.width); // анимация — первый кадр
  const out = plain(w, h), g = out.getContext('2d')!;
  for (let i = 0; ; i++) {
    const p = resolve(m.textures, '#layer' + i); if (!p) break;
    const tr = /trims\/items\/(\w+_trim)_(\w+)$/.exec(p), cv: HTMLCanvasElement = tr ? await paletted('trims/items/' + tr[1], 'trim/' + tr[2]) : (await texture(p)).userData.canvas, c = tintRGB(tints[i], /^minecraft:(potion|dye|firework)$/.test(tints[i]?.type) ? over : undefined);
    if (!c) { g.drawImage(cv, 0, 0, w, h, 0, 0, w, h); continue; }
    g.drawImage(dyed(cv, c[0] << 16 | c[1] << 8 | c[2], w, h), 0, 0);
  }
  return out;
}
// трезубец (TridentModel.createLayer): древко, основание, три зубца; место на картинке 32×32, угол и размер — в пикселях. В описании предмета — переворот (1, −1, −1)
const TRIDENT: [number, number, number[], number[], boolean?][] = [[0, 6, [-.5, 2, -.5], [1, 25, 1]], [4, 0, [-1.5, 0, -.5], [3, 2, 1]], [4, 3, [-2.5, -3, -.5], [1, 4, 1]], [0, 0, [-.5, -4, -.5], [1, 4, 1]], [4, 3, [1.5, -3, -.5], [1, 4, 1], true]];
export const tridentTpl = () => once('trident', async () => {
  const t = await texture('entity/trident/trident'), pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const [u, v, at, size, mir] of TRIDENT) { const c = cube(u, v, at, size, 0, !!mir, 32, 32), b = pos.length / 3; pos.push(...c.pos); uv.push(...c.uv); nrm.push(...c.nrm); idx.push(...c.idx.map(i => i + b)); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setIndex(idx);
  geo.applyMatrix4(new THREE.Matrix4().makeTranslation(-.5, -.5, -.5).multiply(new THREE.Matrix4().makeScale(1 / 16, -1 / 16, -1 / 16)));
  return { parts: [{ geo, mat: new THREE.MeshLambertMaterial({ map: t, alphaTest: .1, side: THREE.DoubleSide }) }] };
});
// особые модели (в игре — код, геометрия из выгрузки MF-GameDump: public/models/*.json)
// головы и статуи — как блоки: камера иконок та же; голова в инвентаре игры повёрнута на 45° (блоки — на 225°), отсюда поворот 180°, статуя — переворотом по z;
// размер — по display.gui их шаблона относительно блока (0.625)
const HEADS: Record<string, [string, string, number?]> = { skeleton: ['skeleton_skull', 'entity/skeleton/skeleton'], wither_skeleton: ['wither_skeleton_skull', 'entity/skeleton/wither_skeleton'],
  zombie: ['zombie_head', 'entity/zombie/zombie'], creeper: ['creeper_head', 'entity/creeper/creeper'], piglin: ['piglin_head', 'entity/piglin/piglin'], dragon: ['dragon_head', 'entity/enderdragon/dragon', .96] };
const SPECIAL: Record<string, (m: any) => Promise<any>> = {
  'minecraft:shield': () => entityTpl('shield', 'entity/shield/shield_base_nopattern', { flip: true, gui: [15, -25, -5], scale: .9 }),
  'minecraft:head': m => HEADS[m.kind] ? entityTpl(HEADS[m.kind][0], HEADS[m.kind][1], { flip: true, world: true, gui: [0, 180, 0], scale: HEADS[m.kind][2] ?? 1.6 }) : Promise.reject('head ' + m.kind),
  'minecraft:trident': tridentTpl, // только в руке: значок у него плоский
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
export const chartInfo: { of: (id: number) => { k: number, lock?: boolean } | null | undefined } = { of: () => null };
let tipsLoad: Promise<void> | null = null;
export const loadTips = () => tipsLoad ??= fetch('tips.json').then(r => r.ok ? r.json() : Promise.reject()).then(j => { TIPS = j; for (const k of Object.keys(j)) for (const [i, b] of lower(k).entries()) j[b] ??= j[k].map((l: { t: string }[]) => l.map((p, q) => q && q === l.length - 1 ? { ...p, t: String(i + 1) } : p)); }).catch(() => { tipsLoad = null; });
export type Tip = { t: string, c?: number, i?: boolean }[];
/** подсказка вещи: rec — запись игры (название и описание); между ними — чары, краска, звёзды…, в конце — остаток прочности (что внутри шалкера — сеткой: ui/inventory.ts) */
/** подробные подсказки (F3+H): прочность, имя предмета, число компонентов; выключено — как в игре */ export const tipMore = { on: false };
export function itemTip(rec: Tip[], it: { components?: unknown }, left: number, max: number, /** имя предмета */ name?: string): Tip[] {
  const c = (it.components ?? {}) as Record<string, any>, N = NAMES as Record<string, string>, key = (id: string) => id.replace(/^minecraft:/, '').replace(/\//g, '.'), own = customOf(it), named = own || titleOf(it), out: Tip[] = [named ? [{ ...rec[0][0], t: named, ...(own ? { i: true } : {}) }] : rec[0]]; // имя с наковальни — курсивом, подписанная книга — по названию
  // фейерверк, звезда, книга, флаг, крашеное — как addToTooltip у компонентов
  const S = 'item.minecraft.firework_star', color = (n: number) => { const d = Object.keys(DYES).find(k => DYES[k][1] === n); return d ? N[S + '.' + d.replace(/_dye$/, '')] : N[S + '.custom_color']; }, list = (l: number[]) => l.map(color).join(', '), gray = (t: string, i?: boolean) => out.push([{ t, c: 0xaaaaaa, ...(i ? { i } : {}) }]);
  const more = (e: any) => { if (e.colors?.length) gray(list(e.colors)); if (e.fade_colors?.length) gray(N[S + '.fade_to'] + ' ' + list(e.fade_colors)); if (e.has_trail) gray(N[S + '.trail']); if (e.has_twinkle) gray(N[S + '.flicker']); };
  const w = c['minecraft:written_book_content'], fw = c['minecraft:fireworks'], ex = c['minecraft:firework_explosion'], bp = c['minecraft:banner_patterns'];
  if (w) { if (w.author) gray(fmt(N['book.byAuthor'], w.author)); gray(N['book.generation.' + (w.generation ?? 0)]); }
  if (Array.isArray(bp)) for (const p of bp.slice(0, 6)) if (typeof p.pattern === 'string') gray(N['block.minecraft.banner.' + key(p.pattern) + '.' + p.color] ?? key(p.pattern));
  if (fw?.explosions) { rec = [rec[0]]; gray(fmt(N['item.minecraft.firework_rocket.flight_duration'], fw.flight_duration ?? 1)); const es: [any, number][] = []; for (const e of fw.explosions) { const l = es.at(-1); if (l && JSON.stringify(l[0]) === JSON.stringify(e)) l[1]++; else es.push([e, 1]); }
    for (const [e, n] of es) { const nm = N[S + '.shape.' + e.shape]; gray(n > 1 ? fmt(N['item.minecraft.firework_rocket.multiple_stars'], n, nm) : nm); more(e); } }
  if (ex) { gray(N[S + '.shape.' + ex.shape]); more(ex); }
  if (c['minecraft:stored_enchantments']) rec = [rec[0]]; // у чародейской книги чары уже есть в записи игры
  for (const en of [c['minecraft:stored_enchantments'], c['minecraft:enchantments']]) if (en) for (const [id, l] of Object.entries(en.levels ?? en)) { const k = 'enchantment.minecraft.' + key(id); out.push([{ t: (N[k] || key(id)) + (l === 1 && ONE.has(key(id)) ? '' : ' ' + (N['enchantment.level.' + l] || l)), c: /_curse$/.test(id) ? 0xff5555 : 0xaaaaaa }]); }
  const tm = c['minecraft:trim']; if (typeof tm?.material === 'string' && typeof tm.pattern === 'string') { const tint = TRIM_INK[key(tm.material)]; gray(N['item.minecraft.smithing_template.upgrade']); for (const s of [N['trim_pattern.minecraft.' + key(tm.pattern)], N['trim_material.minecraft.' + key(tm.material)]]) out.push([{ t: ' ' + (s ?? ''), c: tint }]); } // ArmorTrim.addToTooltip
  if (c['minecraft:dyed_color'] != null) tipMore.on ? gray(fmt(N['item.color'] || 'Color: %s', '#' + Number(c['minecraft:dyed_color'].rgb ?? c['minecraft:dyed_color']).toString(16).toUpperCase().padStart(6, '0'))) : gray(N['item.dyed'], true);
  if (c[CHART] !== undefined) { const m = chartInfo.of(c[CHART]); if (!m) gray(N['filled_map.unknown']); else { gray(fmt(N['filled_map.id'], c[CHART])); if (m.lock) gray(N['filled_map.locked']); if (tipMore.on) { gray(fmt(N['filled_map.scale'], 1 << m.k)); gray(fmt(N['filled_map.level'], m.k, 4)); } } }
  out.push(...rec.slice(1)); while (!out.at(-1)!.length) out.pop(); // пустой хвост (у еды)
  if (tipMore.on) { // ItemStack.addDetailsToTooltip
    if (max && left < max) out.push([{ t: fmt(N['item.durability'] || 'Durability: %s / %s', left, max) }]);
    if (name && !STACK && VER) maxStack(name); // таблица придёт к следующей подсказке
    if (name) { const id = baseOf(name).replace(/^minecraft:/, ''), n = new Set([...(PARTS[id] ?? []), ...Object.keys(c)]).size; out.push([{ t: 'minecraft:' + id, c: 0x555555 }]); if (n) out.push([{ t: fmt(N['item.components'] || '%s component(s)', n), c: 0x555555 }]); }
  }
  return out;
}
/** цвет названия материала отделки (TrimMaterials) */
const TRIM_INK: Record<string, number> = { quartz: 14931140, iron: 15527148, netherite: 6445145, redstone: 9901575, copper: 11823181, gold: 14594349, emerald: 1155126, diamond: 7269586, lapis: 4288151, amethyst: 10116294, resin: 16545810 };
/** чары с единственным уровнем — без цифры */
export const ONE = new Set(['aqua_affinity', 'binding_curse', 'channeling', 'flame', 'infinity', 'mending', 'multishot', 'silk_touch', 'vanishing_curse']);
/** %s, %1$s — по порядку */
const fmt = (s: string, ...a: unknown[]) => { let i = 0; return s.replace(/%(?:(\d)\$)?s/g, (_, n) => String(a[n ? n - 1 : i++])); };
const guiDump = () => GUI ??= fetch('gui.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
async function guiLayer(name: string): Promise<IconLayer | null> {
  const own = flagTex(name), ds = (await guiDump())[own ? name.split('#')[0] : name]; if (!ds?.length) return null;
  const parts: any[] = [];
  for (const d of ds) {
    if (!d.v?.length || !d.tex) continue;
    const tex = String(d.tex).replace(/^minecraft:/, '').replace(/^textures\//, '').replace(/\.png$/, '');
    const mine = own && /banner\/base$|shield_base/.test(tex), t = await texture(mine ? own : tex), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i + 20 <= d.v.length; i += 20) { const b = pos.length / 3; for (let k = 0; k < 4; k++) { pos.push(d.v[i + k * 5], d.v[i + k * 5 + 1], d.v[i + k * 5 + 2]); uv.push(d.v[i + k * 5 + 3], 1 - d.v[i + k * 5 + 4]); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const c = !mine && d.tint && d.tint !== -1 ? d.tint & 0xffffff : 0xffffff; // 0 и -1 — без окраски; флаг — цвет красителя
    parts.push({ geo, mat: new THREE.MeshLambertMaterial({ map: t, color: c, alphaTest: .1, transparent: t.userData.alpha === 2, side: THREE.DoubleSide }) });
  }
  return parts.length ? { tpl: { parts }, gui: new THREE.Matrix4(), local: new THREE.Matrix4(), slot: true } : null;
}
/** из чего рисовать предмет: ctx — где (в руке у копья, трезубца и подзорной трубы — своя модель), now — какая модель сейчас */
export async function iconSource(name, tint?: number, ctx: ItemCtx = 'gui', now?: string): Promise<{ flat?: HTMLCanvasElement, layers?: IconLayer[] }> {
  if (name.includes('>')) [name, now] = name.split('>'); // кадр стрелки: «compass>compass_17»
  const full = name, v = varOf(name); name = baseOf(name); if (v != null && VCOLOR[v] != null) tint ??= VCOLOR[v]; tint ??= hue(full) ?? undefined; // зелье, стрела с эффектом — цветом своего зелья
  const layer = async (tpl: any, disp: any, tr?: any, front = false): Promise<IconLayer> => { const local = localM(tr); return { tpl, local, gui: dispM(disp).multiply(local), front }; };
  try {
    let it = await json(BASE + 'items/' + name + '.json'); // описание — общее (в кэше), не менять: вариант — копией
    if (v != null && it.model?.block_state_property) { const c = it.model.cases?.find(c => [].concat(c.when).includes(v)); if (c) it = { ...it, model: c.model }; } // свет 0…15, режим тестового блока
    const top = it.model;
    if (top?.type === 'minecraft:composite' && top.models.every(m => m.type === 'minecraft:model')) // кровать: изголовье + изножье — у каждого свои display и сдвиг
      return { layers: await Promise.all(top.models.map(async m => layer(await build([{ model: m.model }], name), (await model(m.model)).display?.gui, m.transformation))) };
    const sp = pickModel(top, ctx, 0, TRIM.exec(v ?? '')?.[1]), def = now && sp?.type !== 'minecraft:special' ? { type: 'minecraft:model', model: 'minecraft:item/' + now } as any : sp; // трезубец на замахе — та же особая модель, другой только display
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

/** таблицы знаков шрифта игры */
export const fontInfo = (): Promise<{ providers: { type: string, file: string, chars: string[], height?: number, ascent: number }[] }> => json(BASE + 'font/include/default.json');
export const runesInfo = (): Promise<{ providers: { type: string, file: string, chars: string[], height?: number, ascent: number }[] }> => json(BASE + 'font/alt.json');
export const texUrl = p => BASE + 'textures/' + p + '.png';

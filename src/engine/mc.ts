// Ресурсы Minecraft (misode/mcmeta через raw.githubusercontent) → геометрия three.js.
// Сами текстуры не лежат в репозитории — грузятся в браузере при запуске.
import * as THREE from 'three';
import { cutoutMips } from './mips.ts';
import { decodePNG } from './png.ts';
import { unzip } from './zip.ts';

export const VERSIONS = ['26.3', '1.21.11'];
const RAW = 'https://raw.githubusercontent.com/misode/mcmeta/';
const LANGF = { ru: 'ru_ru', uk: 'uk_ua', en: 'en_us' };
let BASE = '';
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
let cbox: Cache | null = null;
// счётчики для экрана загрузки: если встанет — видно, на чём (сеть, разбор PNG, текстуры) и первые ошибки
export const diag = { net: 0, netOk: 0, png: 0, pngOk: 0, tex: 0, texOk: 0, errs: [] as string[] };
export const diagText = () => `net ${diag.netOk}/${diag.net} png ${diag.pngOk}/${diag.png} tex ${diag.texOk}/${diag.tex}` + (diag.errs.length ? ' | ' + diag.errs.join(' | ') : '');
export async function cfetch(u) {
  const own = PACK && u.startsWith(BASE) && PACK.get(u.slice(BASE.length)); if (own) return new Response(await own()); // файл из ресурспака игрока — поверх ванильного
  if (cbox) { // зависло — дальше без хранилища, не ждём на каждом файле; тело читаем тоже с ожиданием не дольше 3 с
    const hit = await timed(cbox.match(u), 3000, () => { cbox = null; }), b = hit && await timed(hit.arrayBuffer(), 3000, () => { cbox = null; });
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
export const cacheGet = async k => cbox ? (await timed(cbox.match(k)))?.text() ?? null : null;
export const cachePut = (k, v) => cbox?.put(k, new Response(v)).catch(() => {});
const json = u => once(u, () => cfetch(u).then(r => { if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); }));
const rid = s => String(s).replace('minecraft:', '');

// ресурспак игрока (.zip из Minecraft): текстуры, модели, состояния блоков из assets/minecraft/ заменяют ванильные
const PACK_URL = 'https://mfb.local/pack';
let PACK: Map<string, () => Promise<Blob>> | null = null;
export let packName = '', packId = '';
async function readPack(f: Blob) {
  const z = await unzip(f), m = new Map();
  for (const [n, get] of z) { const i = n.indexOf('assets/minecraft/'); if (i >= 0 && !n.endsWith('/')) m.set(n.slice(i + 17), get); } // пак бывает вложен в папку
  if (!m.size) throw new Error('no assets/minecraft');
  return m;
}
// f — файл пака или null (ванильные); после — перезагрузить страницу
export async function setPack(f: File | null) {
  const c = await caches.open('mfb-pack');
  if (!f) return c.delete(PACK_URL);
  await readPack(f); // не пак — ошибка, старый остаётся
  await c.put(PACK_URL, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name), 'x-id': f.size + '-' + f.lastModified } }));
}
export async function load(version, lang) {
  BASE = `${RAW}${version}-assets/assets/minecraft/`;
  const pk = await timed((await cacheOpen('mfb-pack'))?.match(PACK_URL));
  if (pk) try { PACK = await readPack(await pk.blob()); packName = decodeURIComponent(pk.headers.get('x-name') || ''); packId = pk.headers.get('x-id') || packName; } catch (e) { console.error(e); }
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
  PALETTE = Object.keys(BLOCKS).filter(n => it.has(n) && !/^(air|cave_air|void_air)$/.test(n));
  DATA_VERSION = ver.data_version;
}
export async function loadNames(lang) { NAMES = await json(BASE + `lang/${LANGF[lang]}.json`); }
export const nameOf = n => NAMES['block.minecraft.' + n] || NAMES['item.minecraft.' + n] || n.replace(/_/g, ' ');

// ─── ВКЛАДКИ КАК В ТВОРЧЕСКОМ ────────────────────────────────────────────
// Mojang задаёт вкладки в коде, а не в ресурсах — поэтому правила по именам.
const COLORS = ['white','light_gray','gray','black','brown','red','orange','yellow','lime','green','cyan','light_blue','blue','purple','magenta','pink'];
const KINDS = ['wool','carpet','terracotta','concrete','concrete_powder','glazed_terracotta','stained_glass','stained_glass_pane','shulker_box','bed','candle','banner'];
const colorRe = new RegExp(`^(${COLORS.join('|')})_(${KINDS.join('|')})$`);
const isColored = n => colorRe.test(n) || /^(terracotta|glass|glass_pane|tinted_glass|shulker_box|candle)$/.test(n);
const isRedstone = n => /redstone|repeater|comparator|piston|observer|dispenser|dropper|hopper|lever|_button$|pressure_plate|tripwire_hook|daylight_detector|^target$|trapped_chest|note_block|_door$|_trapdoor$|fence_gate|^tnt$|rail$|sculk_sensor|crafter|copper_bulb|lightning_rod|slime_block|honey_block|lectern|^chest$|^barrel$|jukebox/.test(n);
const isFunctional = n => /crafting_table|furnace|smoker|chest$|^barrel$|anvil|enchanting_table|bookshelf|lectern|brewing_stand|cauldron|grindstone|stonecutter|loom|cartography_table|fletching_table|smithing_table|composter|beacon|conduit|^bell$|campfire|lantern|torch$|_sign$|_bed$|_banner$|flower_pot|decorated_pot|ladder|scaffolding|chain$|end_rod|lodestone|respawn_anchor|jukebox|beehive|bee_nest|_shelf$|_skull$|_head$|dragon_egg|end_portal_frame|spawner|^vault$|heavy_core|statue|candle$|infested|suspicious|creaking_heart|^(sponge|wet_sponge)$/.test(n);
const isNatural = n => /_ore$|^raw_\w+_block$|_log$|_stem$|_leaves$|_sapling$|_propagule$|mushroom|_nylium$|_fungus$|_roots$|coral|_tulip$|amethyst|sculk(?!_sensor)|dripleaf|azalea|_vines?$|^vine$|_moss|^moss|eyeblossom|petals|grass|fern|bush|kelp|seagrass|egg$|frogspawn|cactus|dripstone|_wart_block$/.test(n)
  || /^(dirt|coarse_dirt|rooted_dirt|podzol|mycelium|dirt_path|mud|clay|gravel|sand|red_sand|snow|snow_block|ice|packed_ice|blue_ice|calcite|tuff|magma_block|obsidian|crying_obsidian|netherrack|soul_sand|soul_soil|bone_block|basalt|blackstone|end_stone|sugar_cane|bamboo|pumpkin|carved_pumpkin|jack_o_lantern|melon|hay_block|cobweb|sea_pickle|lily_pad|glow_lichen|hanging_roots|spore_blossom|bee_nest|honeycomb_block|shroomlight|stone|deepslate|granite|diorite|andesite|nether_sprouts|leaf_litter|wildflowers|resin_clump|torchflower|pitcher_plant|dandelion|poppy|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|sunflower|lilac|rose_bush|peony|pale_hanging_moss|firefly_bush|sponge|wet_sponge|wheat)$/.test(n);
const alsoBuilding = /_log$|_wood$|_stem$|_hyphae$|_planks$|^stripped_|bamboo_block|_door$|_trapdoor$|fence_gate|pressure_plate|_button$|^(stone|deepslate|granite|diorite|andesite|tuff|blackstone|basalt|end_stone|netherrack)$/;
const isOp = n => /command_block|structure_block|structure_void|jigsaw|^test_|^barrier$|^light$|debug/.test(n); // вкладка оператора — только в поиске
export const TABS = [
  { id: 'buildingBlocks', icon: 'bricks', test: n => !isOp(n) && (alsoBuilding.test(n) || !(isColored(n) || isNatural(n) || isFunctional(n) || isRedstone(n))) },
  { id: 'coloredBlocks', icon: 'cyan_wool', test: isColored },
  { id: 'natural', icon: 'grass_block', test: isNatural },
  { id: 'functional', icon: 'crafting_table', test: isFunctional },
  { id: 'redstone', icon: 'redstone_torch', test: isRedstone },
];
// порядок внутри вкладки: по материалу, а у материала — бревно, доски, ступеньки, плита, стена…
const SHAPES = ['log','stem','bamboo_block','wood','hyphae','stripped_log','stripped_stem','stripped_wood','stripped_hyphae','planks','mosaic','','block','stairs','slab','wall','fence','fence_gate','door','trapdoor','pressure_plate','button','sign','hanging_sign','shelf','leaves','sapling'];
const PLAIN = { terracotta: 'terracotta', glass: 'stained_glass', tinted_glass: 'stained_glass', glass_pane: 'stained_glass_pane', shulker_box: 'shulker_box', candle: 'candle' }; // бесцветный — перед цветными своего вида, как в игре
function sortKey(n) {
  if (PLAIN[n]) return ['~' + String(KINDS.indexOf(PLAIN[n])).padStart(2, '0'), n === 'glass' ? -2 : -1];
  const c = colorRe.exec(n);
  if (c) return ['~' + String(KINDS.indexOf(c[2])).padStart(2, '0'), COLORS.indexOf(c[1])];
  const st = n.startsWith('stripped_'), m = n.replace(/^stripped_/, '');
  const s = /_(log|stem|wood|hyphae|planks|mosaic|stairs|slab|wall|fence_gate|fence|door|trapdoor|pressure_plate|button|hanging_sign|sign|shelf|leaves|sapling|block)$/.exec(m);
  const base = (s ? m.slice(0, -s[0].length) : m).replace(/(brick|tile)s$/, '$1');
  const shape = (st ? 'stripped_' : '') + (s ? s[1] : '');
  return [base, SHAPES.indexOf(shape)];
}
// строительные — семьями в порядке творческого инвентаря игры
const COPPER = ['', 'exposed_', 'weathered_', 'oxidized_', 'waxed_', 'waxed_exposed_', 'waxed_weathered_', 'waxed_oxidized_']
  .flatMap(p => [p + 'copper', p + 'chiseled_copper', p + 'copper_grate', p + 'cut_copper', p + 'copper_bulb']);
const FAMILIES = `oak spruce birch jungle acacia dark_oak mangrove cherry pale_oak poplar bamboo crimson warped
stone cobblestone mossy_cobblestone smooth_stone stone_brick cracked_stone_brick chiseled_stone_brick mossy_stone_brick
granite polished_granite diorite polished_diorite andesite polished_andesite
deepslate cobbled_deepslate chiseled_deepslate polished_deepslate deepslate_brick cracked_deepslate_brick deepslate_tile cracked_deepslate_tile reinforced_deepslate
tuff polished_tuff chiseled_tuff tuff_brick chiseled_tuff_brick brick packed_mud mud_brick resin_brick chiseled_resin_brick
sandstone chiseled_sandstone cut_sandstone smooth_sandstone red_sandstone chiseled_red_sandstone cut_red_sandstone smooth_red_sandstone
sea_lantern prismarine prismarine_brick dark_prismarine netherrack nether_brick cracked_nether_brick chiseled_nether_brick red_nether_brick
basalt smooth_basalt polished_basalt blackstone gilded_blackstone chiseled_polished_blackstone polished_blackstone polished_blackstone_brick cracked_polished_blackstone_brick
end_stone end_stone_brick purpur purpur_pillar coal iron iron_bars heavy_weighted chain gold light_weighted redstone emerald lapis diamond netherite
quartz chiseled_quartz quartz_brick quartz_pillar smooth_quartz amethyst`.split(/\s+/).concat(COPPER);
const FAM = new Map(FAMILIES.map((f, i) => [f, String(i).padStart(3, '0')]));
export function tabItems(tab) {
  const building = tab.id === 'buildingBlocks';
  return PALETTE.filter(tab.test).map(n => { const k = sortKey(n); if (building) k[0] = (FAM.get(k[0]) ?? '~' + k[0]); return [k, n]; })
    .sort((a, b) => a[0][0] < b[0][0] ? -1 : a[0][0] > b[0][0] ? 1 : a[0][1] - b[0][1]).map(e => e[1]);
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
  if (id.startsWith('builtin/')) return { textures: {}, elements: null };
  return once('m' + id, async () => {
    const m = await json(BASE + 'models/' + id + '.json');
    const p = m.parent ? await model(m.parent) : { textures: {}, elements: null };
    return { textures: { ...p.textures, ...m.textures }, elements: m.elements || p.elements };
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
export function texture(path) {
  return once('t' + path, () => new Promise(r => {
    diag.tex++; let fin = false; const ok = t => { if (!fin) { fin = true; diag.texOk++; r(t); } };
    setTimeout(() => { if (!fin) { noteErr('slow texture ' + path); done(missing()); } }, 45000); // совсем не дождались — клетка-заглушка, загрузка идёт дальше
    // любая ошибка — розово-чёрная клетка, но не вечное ожидание (раньше одна сломанная текстура вешала все иконки)
    const done = (cv, px?) => { try { make(cv, px); } catch (e) { noteErr(e); const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255, 255, 0, 255, 255, 255, 0, 255, 255, 0, 0, 0, 255]), 2, 2); t.needsUpdate = true; t.userData = { canvas: missing(), alpha: 0 }; ok(t); } };
    const make = (cv, px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data) => {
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
      ok(t);
    };
    cfetch(BASE + 'textures/' + path + '.png').then(r => r.ok ? r.arrayBuffer() : null).then(async buf => {
      if (!buf) return done(missing());
      // пиксели разбираем сами (png.ts) — с холста их не читаем; холст (для плоских иконок) собираем из них же
      diag.png++; const im = await decodePNG(buf).catch(e => { noteErr(e); return null; }); if (im) diag.pngOk++;
      if (im) {
        const s = im.w, px = new Uint8ClampedArray(s * s * 4); px.set(im.data.subarray(0, px.length)); // анимированные — первый кадр
        const cv = document.createElement('canvas'); cv.width = cv.height = s; cv.getContext('2d').putImageData(new ImageData(px, s, s), 0, 0);
        return done(cv, px);
      }
      const img = await createImageBitmap(new Blob([buf])); // редкий PNG (16 бит, чересстрочный) — как раньше, через холст
      const s = img.width, cv = document.createElement('canvas'); cv.width = cv.height = s;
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
function tint(n) {
  const dye = /^(\w+?)_(wall_)?banner$/.exec(n); if (dye && DYE[dye[1]]) return DYE[dye[1]];
  if (/water|bubble_column/.test(n)) return 0x3f76e4;
  if (n === 'spruce_leaves') return 0x619961;
  if (n === 'birch_leaves') return 0x80a755;
  if (/leaves|vine|lily_pad/.test(n)) return 0x77ab2f;
  if (n === 'redstone_wire') return 0x9b0000;
  if (/stem/.test(n)) return 0xe0c71c;
  return 0x91bd59; // трава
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
function ebox(from, to, u, v, w, h, d) { // развёртка куба сущности → грани модели, перед смотрит на север
  const q = a => a.map(x => x / 4), side = (x1, x2) => q([x1, v + d + h, x2, v + d]); // бока перевёрнуты: у сущностей ось Y вниз
  return { from, to, faces: Object.fromEntries(Object.entries({
    north: side(u + d + w, u + d), south: side(u + 2 * d + 2 * w, u + 2 * d + w),
    west: side(u, u + d), east: side(u + d + w, u + 2 * d + w),
    up: q([u + d + w, v, u + d + 2 * w, v + d]), down: q([u + d, v, u + d + w, v + d]),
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
async function build(applies, name) {
  const by = new Map(); let full = false; const boxes: number[][] = [], quads: any[] = [], liquid = name === 'water' || name === 'lava'; // boxes — для столкновений: [x0,y0,z0,x1,y1,z1] в блоке (-.5….5)
  const solid = !NO_COLLIDE.test(name);
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const a of applies) {
    let m = a.fake || await model(a.model).catch(() => null);
    if (!m) continue;
    if (!m.elements?.length) { // сундуки, флаги и т.п. рисуются сущностью — заменяем коробкой с их текстурой
      const p = resolve(m.textures, '#particle'); if (!p) continue;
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
        const mt = material(await texture(tp), f.tintindex != null ? tint(name) : 0xffffff, liquid || !!e.rotation?.angle || Math.min(b[3] - b[0], b[4] - b[1], b[5] - b[2]) < .99); // вода — видна и снизу
        let g = by.get(mt); if (!g) by.set(mt, g = { p: [], n: [], u: [], i: [] });
        const uv = f.uv || UV[dir](b), k = ((f.rotation || 0) / 90) | 0;
        const cs = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
        const base = g.p.length / 3;
        n.set(dir === 'east' ? 1 : dir === 'west' ? -1 : 0, dir === 'up' ? 1 : dir === 'down' ? -1 : 0, dir === 'south' ? 1 : dir === 'north' ? -1 : 0).applyMatrix3(N).normalize();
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
        quads.push({ mat: mt, di: edge ? ['east', 'west', 'up', 'down', 'south', 'north'].indexOf(dn) : -1, p, n: [n.x, n.y, n.z], u, gx: edge && grad(0), gz: edge && grad(2) });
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
export function template(state) {
  return once('s' + state, async () => {
    const { name, props } = parse(state);
    let applies = [];
    if (/(^|_)chest$/.test(name)) applies = [{ fake: CHEST(name, props.type), y: { north: 0, east: 90, south: 180, west: 270 }[props.facing] || 0 }];
    else if (/_banner$/.test(name)) { const wall = name.includes('_wall_'), y = wall ? { north: 0, east: 90, south: 180, west: 270 }[props.facing] || 0 : (+props.rotation || 0) * 22.5 + 180; applies = BANNER(wall).map(f => ({ fake: f, y })); }
    else if (name === 'water' || name === 'lava') applies = [{ fake: fake(`block/${name}_still`, [0, 0, 0], [16, 14, 16], name === 'water' ? 0 : undefined) }];
    else {
      const bs = await json(BASE + 'blockstates/' + name + '.json').catch(() => null);
      if (bs?.variants) {
        const key = Object.keys(bs.variants).find(k => k === '' || k.split(',').every(kv => { const [a, b] = kv.split('='); return String(props[a]) === b; }));
        if (key !== undefined) applies.push([].concat(bs.variants[key])[0]);
      }
      for (const p of bs?.multipart || []) if (!p.when || test(p.when, props)) applies.push([].concat(p.apply)[0]);
      if (name === 'bell') applies.push({ fake: BELL });
    }
    let t = await build(applies, name);
    if (!t.parts.length) t = await build([{ fake: fake('missing', [0, 0, 0], [16, 16, 16]) }], name);
    READY.set(state, t);
    return t;
  });
}
export const defaultState = n => str(n, BLOCKS[n]?.def || {});

// иконка как в инвентаре: плоская картинка предмета или сама модель
export async function iconSource(name) {
  try {
    const it = await json(BASE + 'items/' + name + '.json');
    if (it.model?.type === 'minecraft:composite' && it.model.models.every(m => m.type === 'minecraft:model')) // кровать: изголовье + изножье
      return { tpl: await build(it.model.models.map(m => ({ model: m.model, t: m.transformation?.translation })), name) };
    if (it.model?.type === 'minecraft:model') {
      const m = await model(it.model.model);
      const l0 = resolve(m.textures, '#layer0');
      if (l0 && !m.elements) return { flat: (await texture(l0)).userData.canvas };
      if (m.elements) return { tpl: await build([{ model: it.model.model }], name) };
    }
  } catch {}
  return { tpl: await template(/_banner$/.test(name) ? str(name, { rotation: '6' }) : defaultState(name)) }; // флаг — лицом к зрителю, как в инвентаре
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
const fam = n => /_wall$/.test(n) ? 'wall' : /fence/.test(n) ? 'fence' : /pane$|iron_bars/.test(n) ? 'pane' : null;
export function connect(state, nb) { // nb: dir -> state соседа или undefined
  const { name, props } = parse(state), V = BLOCKS[name]?.props, f = fam(name);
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
export function use(state) {
  const { name, props } = parse(state), p = { ...props }, V = BLOCKS[name]?.props || {};
  const flip = k => { p[k] = String(p[k] !== 'true'); };
  if ('open' in p && !/iron_(door|trapdoor)/.test(name)) flip('open');
  else if (/lever|_button$/.test(name)) flip('powered');
  else if (name === 'repeater') p.delay = String(+p.delay % 4 + 1);
  else if (name === 'comparator') p.mode = p.mode === 'compare' ? 'subtract' : 'compare';
  else if (name === 'daylight_detector') flip('inverted');
  else if (name === 'note_block') p.note = String((+p.note + 1) % 25);
  else if ('lit' in p) flip('lit');
  else if ('open' in p) flip('open'); // железные двери/люки — в игре от редстоуна, здесь можно и рукой
  else return null;
  for (const k in p) if (V[k] && !V[k].includes(p[k])) return null;
  return str(name, p);
}

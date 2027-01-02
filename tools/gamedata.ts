// Таблицы ядра из данных игры (docs/core-plan.md, Э1). Данные выгружает сервер игры в GitHub Actions (workflow «Данные игры»,
// MF-GameDump) → data/game/<версия>/states.json.gz. Этот скрипт строит из них src/core/world/gen/*.ts.
// Запуск: node tools/gamedata.ts  (тест tests/gamedata.test.ts проверяет, что сгенерированное не устарело)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export const VERSION = '26.3';
export type Game = {
  version: string,
  blocks: { instrument: string, /** громкость, высота, события: сломали, шаг, поставили, бьют, упал */ sound: [number, number, string, string, string, string, string], name: string, class: string[], hooks: Record<string, string>, tags: string[], props: Record<string, string[]>, default: number }[],
  states: { path: number[], /** цвет на карте (MapColor.id) */ color: number[], block: number[], props: string[], flags: number[], light: number[], collision: number[], support: number[], occlusion: number[], shape: number[], sturdy: number[], fluid: number[], hardness: number[], push: number[], center: number[], rigid: number[], offset: number[] },
  shapes: number[][][], strings: string[],
};
export const F = { air: 1, randomTick: 2, signal: 4, analog: 8, replaceable: 16, skylight: 32, occlude: 64, collisionFull: 128, conductor: 256, blockEntity: 512, tool: 1024, lava: 2048, solid: 4096, lightShape: 8192 };

export function load(root = new URL('..', import.meta.url).pathname): Game {
  return JSON.parse(gunzipSync(readFileSync(`${root}data/game/${VERSION}/states.json.gz`)).toString('utf8'));
}

// Реакции, из-за которых блок не «тихий»: он что-то делает, когда меняется сосед, когда его ставят/убирают, или выдаёт сигнал
const LOUD = ['onPlace', 'affectNeighborsAfterRemoval', 'neighborChanged', 'tick', 'canSurvive', 'getSignal', 'getDirectSignal',
  'getAnalogOutputSignal', 'triggerEvent', 'updateIndirectNeighbourShapes'];
// updateShape этих классов реагирует только на снег сверху (SnowyBlock) или на воду внутри (waterlogged) — для сухого блока
// под инертным соседом ничего не меняет. Проверено по коду 26.3
const QUIET_SHAPE = new Set(['SnowyBlock', 'MangroveRootsBlock', 'WaterloggedTransparentBlock', 'BarrierBlock']);

/** «тихие» состояния для правки как /fill (server/core.ts): целая коробка столкновения, без жидкости и сигналов, без реакций на соседей.
 *  Блок → 1 (все состояния) или список свойств «k=v,k=v» (по алфавиту) тихих состояний */
export function inert(g: Game) {
  const out: Record<string, 1 | string[]> = {}, s = g.states;
  const byBlock = new Map<number, number[]>(); s.block.forEach((b, id) => { if (b >= 0) { let l = byBlock.get(b); if (!l) byBlock.set(b, l = []); l.push(id); } });
  g.blocks.forEach((b, bi) => {
    if (LOUD.some(h => b.hooks[h])) return;
    if (b.hooks.updateShape && !QUIET_SHAPE.has(b.hooks.updateShape)) return;
    const ids = byBlock.get(bi) || [], ok: string[] = [];
    for (const id of ids) {
      const f = s.flags[id];
      if (f & (F.signal | F.analog | F.air)) continue;
      if (!(f & F.collisionFull) || s.fluid[id]) continue;
      if (b.hooks.updateShape === 'SnowyBlock' && /snowy=true/.test(s.props[id])) continue; // заснеженная трава ждёт соседа сверху
      ok.push(s.props[id].split(',').filter(Boolean).sort().join(','));
    }
    if (!ok.length) return;
    out[b.name.replace(/^minecraft:/, '')] = ok.length === ids.length ? 1 : ok.sort();
  });
  return out;
}

/** как блок ведёт себя под поршнем (PistonBaseBlock.isPushable): popped — ломается, block — не двигается
 *  (IMMOVEABLE или твёрдость −1), push_only — только толкать (PUSH), entity — блок-сущность (такие не двигаются, если не popped) */
export function push(g: Game) {
  const out = { destroy: [] as string[], block: [] as string[], push_only: [] as string[], entity: [] as string[] }, s = g.states;
  for (const b of g.blocks) {
    const n = b.name.replace(/^minecraft:/, ''), id = b.default, r = g.strings[s.push[id] - 1];
    if (n === 'piston' || n === 'sticky_piston') continue; // поршень — по своему правилу (выдвинут — не двигается)
    if (s.hardness[id] === -1 || r === 'immoveable') out.block.push(n);
    else if (r === 'popped') out.destroy.push(n);
    else if (r === 'push') out.push_only.push(n);
    if (s.flags[id] & F.blockEntity) out.entity.push(n);
  }
  for (const l of Object.values(out)) l.sort();
  return out;
}
const words = (l: string[]) => { const rows: string[] = []; let r = ''; for (const w of l) { if (r && r.length + w.length > 140) { rows.push(r); r = ''; } r += (r ? ' ' : '') + w; } if (r) rows.push(r); return rows.join('\n'); };
export function renderPush(g: Game) {
  const t = push(g);
  return `// СГЕНЕРИРОВАНО tools/gamedata.ts из данных игры ${g.version} (data/game/${VERSION}/states.json.gz) — не править руками.
// Как блоки ведут себя под поршнем (PistonBaseBlock.isPushable): PushReaction и твёрдость −1, блок-сущности.
const set = (s: string) => new Set(s.split(/\\s+/));
/** POPPED — ломается, когда толкают */
export const DESTROY = set(\`${words(t.destroy)}\`);
/** IMMOVEABLE или твёрдость −1 — не двигается */
export const BLOCK = set(\`${words(t.block)}\`);
/** PUSH — только толкать, не тянуть (глазурованная керамика) */
export const PUSH_ONLY = set(\`${words(t.push_only)}\`);
/** с блок-сущностью — поршень не двигает (кроме тех, что ломаются) */
export const ENTITY = set(\`${words(t.entity)}\`);
`;
}

/** формы и опора каждого состояния — компактно (gen/states.ts, читает core/world/game.ts).
 *  Блок → [свойства по порядку номеров (последнее меняется быстрее), набор значений-кортежей, номер кортежа у каждого состояния].
 *  Кортеж: [столкновение, опорная форма, грани FULL, CENTER, RIGID, флаги, свет (испускает | гасит << 4), форма затенения, контур (getShape — куда попадает луч)]. Формы — коробки в пикселях (0…16, как в коде игры) */
export function states(g: Game) {
  const s = g.states, blocks: Record<string, [string[][], number[][], string, number]> = {}, byBlock = new Map<number, number[]>();
  s.block.forEach((b, id) => { if (b >= 0) { let l = byBlock.get(b); if (!l) byBlock.set(b, l = []); l.push(id); } });
  const used = new Map<number, number>(), shapes: number[][] = [];
  const sh = (i: number) => { let j = used.get(i); if (j === undefined) { used.set(i, j = shapes.length); shapes.push(g.shapes[i].flat().map(v => Math.round(v * 16 * 1000) / 1000)); } return j; };
  g.blocks.forEach((b, bi) => {
    const ids = byBlock.get(bi)!, tup: number[][] = [], key = new Map<string, number>(); let idx = '';
    for (const id of ids) {
      const t = [sh(s.collision[id]), sh(s.support[id]), s.sturdy[id], s.center[id], s.rigid[id], s.flags[id], s.light[id], sh(s.occlusion[id]), sh(s.shape[id]), s.path[id], s.color[id]], k = t.join();
      let i = key.get(k); if (i === undefined) { key.set(k, i = tup.length); tup.push(t); } idx += String.fromCharCode(48 + i);
    }
    blocks[b.name.replace(/^minecraft:/, '')] = [Object.entries(b.props).map(([k, v]) => [k, ...v]), tup, tup.length > 1 ? idx : '', b.default - ids[0]];
  });
  return { blocks, shapes };
}
export function renderStates(g: Game) {
  const { blocks, shapes } = states(g);
  return `// СГЕНЕРИРОВАНО tools/gamedata.ts из данных игры ${g.version} (data/game/${VERSION}/states.json.gz) — не править руками.
// Формы и опора каждого состояния блока (читает core/world/game.ts). Блок → [свойства по порядку номеров состояний (последнее
// меняется быстрее): [имя, значения…], кортежи [столкновение, опорная форма, грани FULL, CENTER, RIGID, флаги, свет, затенение, контур, вид для пути мобов, цвет на карте],
// номер кортежа у каждого состояния — символ (код − 48), пусто — у всех один; номер состояния по умолчанию]. Формы — коробки подряд по 6 чисел в пикселях (0…16)
export const SHAPES: number[][] = ${JSON.stringify(shapes)};
export const BLOCKS: Record<string, [string[][], number[][], string, number]> = ${JSON.stringify(blocks)};
`;
}

/** звуки блоков (SoundType): наборы и какой у блока; камень (набор 0) — не пишем */
export function renderSounds(g: Game) {
  const types: string[] = [JSON.stringify(g.blocks.find(b => b.name === 'minecraft:stone')!.sound)], of: string[] = [];
  for (const b of g.blocks) { const k = JSON.stringify(b.sound); let i = types.indexOf(k); if (i < 0) i = types.push(k) - 1; if (i) of.push(b.name.replace(/^minecraft:/, '') + ':' + i); }
  return `// СГЕНЕРИРОВАНО tools/gamedata.ts из данных игры ${g.version} (data/game/${VERSION}/states.json.gz) — не править руками.
// Звуки блоков (SoundType): [громкость, высота, сломали, шаг, поставили, бьют, упал]; у кого не камень (набор 0) — блок:набор
export const SOUND_TYPES: [number, number, string, string, string, string, string][] = [
${types.map(t => '  ' + t + ',').join('\n')}
];
export const SOUND_OF: Record<string, number> = {${of.map(v => { const [n, i] = v.split(':'); return `${n}:${i}`; }).join(',')}};
`;
}

/** чем играет нотный блок над этим блоком (а у голов — под ним); арфу не пишем */
export const renderNotes = (g: Game) => `// СГЕНЕРИРОВАНО tools/gamedata.ts из данных игры ${g.version} (data/game/${VERSION}/states.json.gz) — не править руками.
// Инструмент нотного блока (BlockState.instrument) → блоки через пробел; остальные — арфа
export const NOTES: Record<string, string> = ${JSON.stringify(Object.fromEntries([...new Set(g.blocks.map(b => b.instrument))].filter(i => i !== 'harp').map(i => [i, g.blocks.filter(b => b.instrument === i).map(b => b.name.replace(/^minecraft:/, '')).join(' ')])))};
`;

export function render(g: Game) {
  const t = inert(g), lines = Object.entries(t).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => `  ${JSON.stringify(k)}: ${v === 1 ? 1 : JSON.stringify(v)},`);
  return `// СГЕНЕРИРОВАНО tools/gamedata.ts из данных игры ${g.version} (data/game/${VERSION}/states.json.gz) — не править руками.
// «Тихие» состояния блоков: целая коробка столкновения, без жидкости и сигналов, и в игре у блока нет реакций на соседей
// (onPlace, neighborChanged, tick, canSurvive, getSignal… — см. LOUD в tools/gamedata.ts). Нужны правке как /fill (server/core.ts).
// Блок → 1 (все состояния) или свойства тихих состояний «k=v,k=v» по алфавиту.
export const INERT: Record<string, 1 | string[]> = {
${lines.join('\n')}
};
`;
}

/** соединения заборов, стен, панелей (FenceBlock, WallBlock, IronBarsBlock, Block.isExceptionForConnection): кто к кому цепляется */
export function connect(g: Game) {
  const out = { fence: [] as string[], wooden: [] as string[], wall: [] as string[], bars: [] as string[], gate: [] as string[], exception: [] as string[], postOverride: [] as string[] };
  for (const b of g.blocks) {
    const n = b.name.replace(/^minecraft:/, ''), tag = (t: string) => b.tags.includes('minecraft:' + t), cls = (c: string) => b.class.includes(c);
    if (tag('fences')) out.fence.push(n);
    if (tag('wooden_fences')) out.wooden.push(n);
    if (tag('walls')) out.wall.push(n);
    if (cls('IronBarsBlock')) out.bars.push(n);
    if (cls('FenceGateBlock')) out.gate.push(n);
    if (cls('LeavesBlock') || tag('shulker_boxes') || ['barrier', 'carved_pumpkin', 'jack_o_lantern', 'melon', 'pumpkin'].includes(n)) out.exception.push(n);
    if (tag('wall_post_override')) out.postOverride.push(n);
  }
  for (const l of Object.values(out)) l.sort();
  return out;
}
export function renderConnect(g: Game) {
  const t = connect(g);
  return `// СГЕНЕРИРОВАНО tools/gamedata.ts из данных игры ${g.version} (data/game/${VERSION}/states.json.gz) — не править руками.
// Соединения заборов, стен и панелей — теги и классы блоков игры (FenceBlock, WallBlock, IronBarsBlock, FenceGateBlock).
const set = (s: string) => new Set(s.split(/\\s+/));
/** тег fences */
export const FENCE = set(\`${words(t.fence)}\`);
/** тег wooden_fences — деревянный забор не цепляется к незерскому кирпичному */
export const WOODEN = set(\`${words(t.wooden)}\`);
/** тег walls */
export const WALL = set(\`${words(t.wall)}\`);
/** IronBarsBlock: решётки и стеклянные панели */
export const BARS = set(\`${words(t.bars)}\`);
/** FenceGateBlock: калитки */
export const GATE = set(\`${words(t.gate)}\`);
/** Block.isExceptionForConnection: листва, барьер, тыквы, арбуз, шалкеры — к ним не цепляются, хоть грань и целая */
export const EXCEPTION = set(\`${words(t.exception)}\`);
/** тег wall_post_override — над ним столбик стены всегда высокий */
export const POST_OVERRIDE = set(\`${words(t.postOverride)}\`);
`;
}

/** items.json: Gson пишет бесконечность словом Infinity (прогресс ломания блока с твёрдостью 0) — в JSON это 1e999 */
const readItems = (root: string) => JSON.parse(readFileSync(`${root}data/game/26.3/items.json`, 'utf8').replace(/(?<=[\s,[:])(-?)Infinity(?=[\s,\]}])/g, '$11e999'));
/** gen/items.ts: размер стопки предметов, у кого не 64 (data/game/<версия>/items.json — MF-GameDump, ItemsDump) */
export function renderItems(root: string) {
  const d = readItems(root) as { items: number, stack: Record<string, number>, cook: unknown, fuel: unknown, cookBook?: unknown, remainder: unknown, bottomTake: unknown, craft: unknown, brew?: unknown, bookshelfBooks?: unknown, songs?: unknown, compost?: unknown, blockPhys?: unknown, suppressesBounce?: unknown, notBlockingHoppers?: unknown, fireProof?: unknown, blastProof?: unknown, fluidBlocking?: unknown, blast?: unknown, mossReplaceable?: unknown };
  const keys = Object.keys(d.stack).sort();
  return `// Сгенерировано tools/gamedata.ts из data/game/26.3/items.json (MF-GameDump) — не править руками.
// Сколько предметов в стопке (max_stack_size по умолчанию), у кого не 64; всего предметов в игре: ${d.items}
export const STACK: Record<string, number> = {${keys.map(k => `${k}:${d.stack[k]}`).join(',')}};
// печи (Э6, шаг 5): рецепт — предмет → [результат, сколько, тиков], топливо — предмет → [тиков горит, ускорение]; у каждой печи свои
export const COOK: Record<string, Record<string, [string, number, number, number?]>> = ${JSON.stringify(d.cook)};
// еда: [сытость, насыщение, можно ли сытому, тиков, пить ли, что остаётся]; опыт из руды: [от, до] (MF-GameDump, ItemsDump.food). Четвёртое у рецептов печи — опыт
export const FOOD: Record<string, [number, number, number, number, number, string?]> = ${JSON.stringify((d as any).food ?? {})};
// эффекты от еды: [вероятность, [эффект, тиков, усилитель]…]; зелья: имя и эффекты; цвета эффектов; тотем (MF-GameDump, ItemsDump.effects)
export type Dose = [string, number, number];
export const EATS: Record<string, [number, ...Dose[]][]> = ${JSON.stringify((d as any).eats ?? {})};
export const POTIONS: Record<string, [string, ...Dose[]]> = ${JSON.stringify((d as any).potions ?? {})};
export const EFFECT_COLORS: Record<string, number> = ${JSON.stringify((d as any).effectColors ?? {})};
export const TOTEM: [number, ...Dose[]][] = ${JSON.stringify((d as any).totem ?? [])};
export const ORE_XP: Record<string, [number, number]> = ${JSON.stringify((d as any).oreXp ?? {})};
export const FUEL: Record<string, Record<string, [number, number]>> = ${JSON.stringify(d.fuel)};
// рецепты печей для книги: [предметы, результат, вкладка, группа] по порядку игры
export const COOK_BOOK: Record<string, [string[], string, string, string][]> = ${JSON.stringify(d.cookBook ?? {})};
// что остаётся от предмета (ведро лавы → ведро), что воронка забирает снизу из слота топлива
export const REMAINDER: Record<string, string> = ${JSON.stringify(d.remainder)};
export const BOTTOM_TAKE: string[] = ${JSON.stringify(d.bottomTake)};
// рецепты верстака (крафтер): ing — списки предметов, list — по порядку игры (MF-GameDump, ItemsDump.craft)
export const CRAFT: { ing: string[][], list: unknown[], /** книга рецептов: [вкладка, группа] — рядом с list */ book: [string, string][] } = ${JSON.stringify(d.craft)};
// камнерез: предмет → [что выйдет, сколько] по порядку списка (MF-GameDump, ItemsDump.cut)
export const CUT: Record<string, [string, number][]> = ${JSON.stringify((d as any).cut ?? {})};
// кузнечный стол (MF-GameDump, ItemsDump.smith): незерит — [шаблоны, что → во что, чем]; отделка — шаблон → узор, какая броня, чем → материал
/** узоры ткацкого станка (LoomMenu): free — без предмета, items — предмет → его узоры */
export const LOOM: { free: string[], items: Record<string, string[]> } = ${JSON.stringify((d as any).loom ?? { free: [], items: {} })};
export const SMITH: { up: [string[], Record<string, string>, string[]][], pattern: Record<string, string>, wear: string[], material: Record<string, string> } = ${JSON.stringify((d as any).smith ?? { up: [], pattern: {}, wear: [], material: {} })};
// появление мобов (MF-GameDump, ItemsDump.kin, soil): группа вида; где можно встать не по общему правилу «верх сплошной, светит меньше 14» — обычным, лесным (оцелот, попугай), белому медведю, огнестойким
export const KIN: Record<string, string> = ${JSON.stringify((d as any).kin ?? {})};
export const SOIL: Record<string, Record<string, boolean>> = ${JSON.stringify((d as any).soil ?? {})};
// вещи с прочностью и броня (MF-GameDump, ItemsDump.gear): d — прочность, t — износ за блок, s — куда надевается, a — вид на игроке, ar, to — броня и твёрдость,
// h — изнашивается от ударов, w — надевается из руки, f — огонь не портит; виды урона: мимо брони, огненный
export const GEAR: Record<string, { d?: number, t?: number, s?: string, a?: string, ar?: number, to?: number, h?: 1, w?: 1, f?: 1, dm?: number, sp?: number, wt?: number, nc?: 1 }> = ${JSON.stringify((d as any).gear ?? {})};
// наковальня (MF-GameDump, ItemsDump.anvil): cost — цена чары за уровень, mend — вещь → чем чинится, on — чара → номер списка вещей, на которые ложится
export const ANVIL: { cost: Record<string, number>, mend: Record<string, string[]>, sets: string[][], on: Record<string, number> } = ${JSON.stringify((({ cost = {}, mend = {}, on = {} }: any) => ({ cost, mend, ...sets(on) }))((d as any).anvil ?? {}))};
// стол зачарования (MF-GameDump, ItemsDump.table): able — зачаровываемость, on — чара → номер списка вещей, list — чары стола по порядку, pass — через что полка достаёт
export const TABLE: { able: Record<string, number>, sets: string[][], on: Record<string, number>, list: string[], pass: string[] } = ${JSON.stringify((({ able = {}, on = {}, list = [], pass = [] }: any) => ({ able, ...sets(on), list, pass }))((d as any).table ?? {}))};
// чары в деле (MF-GameDump, ItemsDump.charms): smite, bane — кого сильнее бьют, dry — над чем сломанный лёд водой не станет, damage — вид урона → теги, важные чарам брони
export const CHARMS: { smite: string[], bane: string[], /** Пронзатель */ impale: string[], dry: string[], damage: Record<string, string[]> } = ${JSON.stringify((({ smite = [], bane = [], impale = [], iceMelts = [], damage = {} }: any) => ({ smite, bane, impale, dry: load(root).blocks.map((b: any) => b.name.slice(10)).filter((n: string) => !iceMelts.includes(n)), damage }))((d as any).charms ?? {}))};
// «Добыча» (MF-GameDump, ItemsDump.weapons: entityLoot): моб → предмет → прибавка за уровень [от, до] и шанс [на первом уровне, ещё за уровень]; #… — вложенная таблица
export const MOB_LOOT: Record<string, Record<string, { add?: [number, number], /** больше не станет */ lim?: number, chance?: [number, number] }>> = ${JSON.stringify(looting((d as any).entityLoot ?? {}))};
export const DYES: Record<string, [number, number]> = ${JSON.stringify((d as any).dyes ?? {})}; // краска → [цвет ткани и кожи, цвет фейерверка]
export const DAMAGE_TAGS: { bypassesArmor: string[], isFire: string[] } = ${JSON.stringify((d as any).damageTags ?? { bypassesArmor: [], isFire: [] })};
// варочная стойка: что кладётся вниз (зелья, бутылки) и сверху (ингредиенты), топливо — [варок, ускорение],
// рецепты — [вход, ингредиент, выход] по порядку игры; зелье — «предмет|вид» (potion_contents)
export const BREW: { inputs: string[], reagents: string[], fuel: Record<string, [number, number]>, list: [string, string, string][] } = ${JSON.stringify(d.brew ?? { inputs: [], reagents: [], fuel: {}, list: [] })};
// резная полка: какие предметы — книги (тег bookshelf_books); пластинки — [сигнал компаратора, длина в тиках]
export const BOOKS: string[] = ${JSON.stringify(d.bookshelfBooks ?? [])};
export const SONGS: Record<string, [number, number]> = ${JSON.stringify(d.songs ?? {})};
// компостер: предмет → слоёв (число) или правило игры (compostable/low…: шанс добавить слой, ContextIntProviders)
export const COMPOST: Record<string, number | string> = ${JSON.stringify(d.compost ?? {})};
// движение сущностей по блокам: [трение, замедление, прыгучесть, отскок] — где не как у обычного (0.6, 1, 1, 0); без отскока; не мешают воронке
export const BLOCK_PHYS: Record<string, [number, number, number, number]> = ${JSON.stringify(d.blockPhys ?? {})};
export const NO_BOUNCE: string[] = ${JSON.stringify(d.suppressesBounce ?? [])};
export const HOPPER_OPEN: string[] = ${JSON.stringify(d.notBlockingHoppers ?? [])};
export const FIRE_PROOF: string[] = ${JSON.stringify(d.fireProof ?? [])};
export const BLAST_PROOF: string[] = ${JSON.stringify(d.blastProof ?? [])};
export const FLUID_BLOCKING: string[] = ${JSON.stringify(d.fluidBlocking ?? [])};
// стойкость к взрыву (Block.getExplosionResistance; нет в списке — 0), «#water», «#lava» — жидкости
export const BLAST: Record<string, number> = ${JSON.stringify(d.blast ?? {})};
// ломание (Э8): твёрдость (нет — 0, −1 — не ломается), кому для добычи нужен инструмент, инструменты (TOOL: def — скорость по умолчанию,
// rules — [блоки «#тег» или список, скорость | null, годен для добычи | null] по порядку), блоки тегов из правил
export const HARDNESS: Record<string, number> = ${JSON.stringify((d as any).hardness ?? {})};
export const NEEDS_TOOL: string[] = ${JSON.stringify((d as any).needsTool ?? [])};
export const TOOLS: Record<string, { def: number, rules: [string | string[], number | null, boolean | null][] }> = ${JSON.stringify((d as any).tools ?? {})};
export const TOOL_TAGS: Record<string, string[]> = ${JSON.stringify((d as any).toolTags ?? {})};
// костная мука на мох: что мох захватывает (тег moss_replaceable)
export const MOSS_REPLACEABLE: string[] = ${JSON.stringify(d.mossReplaceable ?? [])};
`;
}

/** gen/cubes.ts: серный куб (items.json → cubes, MF-GameDump ItemsDump) */
export function renderCubes(root: string) {
  const all = Object.entries(readItems(root).cubes ?? {}) as [string, any][];
  return `// Сгенерировано tools/gamedata.ts из data/game/26.3/items.json (MF-GameDump, SulfurCubeArchetypes) — не править руками.
// Серный куб: какой блок проглотил — такой у него нрав. heavy — не поддаётся толчку (меньше нуля — летит дальше), bounce — отскок, slip и drag — во сколько раз сильнее трение и воздух, floats — всплывает,
// boom — [сила взрыва, фитиль], hot — жжётся, kick — толчок от удара [вбок, вверх], hit и push — звуки удара и толчка, loud — с какого толчка слышно, rest — через сколько секунд снова
export type CubeKind = { heavy: number, bounce: number, slip: number, drag: number, floats: boolean, boom?: [number, number], hot: boolean, kick: [number, number], hit: string, push: string, loud: number, rest: number };
export const CUBES: Record<string, CubeKind> = ${JSON.stringify(Object.fromEntries(all.map(([k, v]) => [k, { heavy: v.knockback_resistance, bounce: v.bounciness, slip: 1 + v.friction_modifier, drag: 1 + v.air_drag_modifier, floats: v.floats, boom: v.boom, hot: v.hot, kick: v.kick, hit: v.sound[0], push: v.sound[1], loud: v.sound[2], rest: v.sound[3] }])))};
/** блок → нрав */
export const CUBE_OF: Record<string, string> = ${JSON.stringify(Object.fromEntries(all.flatMap(([k, v]) => v.items.map((i: string) => [i, k]))))};
`;
}

/** gen/trades.ts: торговля жителей (items.json → trades, MF-GameDump ItemsDump.trades) */
export function renderTrades(root: string) {
  const clean = (v: any): any => typeof v === 'string' ? v.replace(/^(#?)minecraft:/, '$1') : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'components' ? x : clean(x)])) : v;
  return `// Сгенерировано tools/gamedata.ts из data/game/26.3/items.json (MF-GameDump, ItemsDump.trades) — не править руками.
// Торговля жителей: sets — «профессия/уровень» → сколько сделок и какие (по порядку), list — сделка как в данных игры (VillagerTrade); enchants — чары: w — вес, max — уровней,
// lo, hi — цена [от, за уровень], items — на какие товары ложится, not — с чем не бывает; enchantable — зачаровываемость товара; tags — списки по порядку игры
type Ench = { w: number, max: number, lo: number[], hi: number[], items: string[], not: string[] };
export const TRADES: { sets: Record<string, { amount: any, dup: boolean, list: string[] }>, list: Record<string, any>, enchants: Record<string, Ench>, enchantable: Record<string, number>, tags: Record<string, string[]> } = ${JSON.stringify(clean((readItems(root) as any).trades))};
`;
}

/** gen/loot.ts: таблицы добычи блоков (items.json → loot, MF-GameDump ItemsDump.loot); «1» — блок роняет сам себя, если пережил взрыв */
export function renderLoot(root: string) {
  const d = readItems(root) as { loot?: Record<string, any> };
  const clean = (v: any): any => typeof v === 'string' ? v.replace(/^minecraft:/, '') : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'random_sequence').map(([k, x]) => [k, clean(x)])) : v;
  const canon = (v: any): string => Array.isArray(v) ? `[${v.map(canon)}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => k + ':' + canon(v[k]))}}` : JSON.stringify(v);
  const out: Record<string, any> = {};
  for (const [b, t] of Object.entries(d.loot ?? {})) {
    const c = clean(t); delete c.type; const self = JSON.stringify({ pools: [{ condition: { type: 'survives_explosion' }, entries: [{ type: 'item', name: b }], rolls: 1 }] });
    out[b] = canon(c) === canon(JSON.parse(self)) ? 1 : c;
  }
  return `// Сгенерировано tools/gamedata.ts из data/game/26.3/items.json (MF-GameDump, ItemsDump.loot) — не править руками.
// Таблицы добычи блоков: блок → таблица как в игре (без minecraft:); 1 — роняет сам себя, если пережил взрыв. Нет — ничего не роняет
export const LOOT: Record<string, any> = ${JSON.stringify(out)};
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = new URL('..', import.meta.url).pathname, g = load(root);
  mkdirSync(`${root}src/core/world/gen`, { recursive: true });
  writeFileSync(`${root}src/core/world/gen/inert.ts`, render(g));
  writeFileSync(`${root}src/core/world/gen/push.ts`, renderPush(g));
  writeFileSync(`${root}src/core/world/gen/states.ts`, renderStates(g));
  writeFileSync(`${root}src/core/world/gen/connect.ts`, renderConnect(g));
  writeFileSync(`${root}src/core/world/gen/sounds.ts`, renderSounds(g));
  writeFileSync(`${root}src/core/world/gen/notes.ts`, renderNotes(g));
  writeFileSync(`${root}src/core/world/gen/items.ts`, renderItems(root));
  writeFileSync(`${root}src/core/world/gen/loot.ts`, renderLoot(root));
  writeFileSync(`${root}src/core/world/gen/trades.ts`, renderTrades(root));
  writeFileSync(`${root}src/core/world/gen/cubes.ts`, renderCubes(root));
  console.log('inert.ts:', Object.keys(inert(g)).length, 'блоков');
}

/** списки вещей у многих чар одинаковые — храним по одному */
/** «Добыча» из таблиц добычи: прибавка (enchanted_count_increase; lim — больше стольких не станет) и шанс (random_chance_with_enchanted_bonus, linear); условие кучи — всем её записям */
type Loot = { add?: [number, number], lim?: number, chance?: [number, number] };
function looting(all: Record<string, any>) {
  const out: Record<string, Record<string, Loot>> = {}, find = (o: any, t: string): any => !o || typeof o !== 'object' ? undefined : String(o.type ?? '').endsWith(t) ? o : Object.values(o).reduce((a: any, v) => a ?? find(v, t), undefined);
  for (const [mob, t] of Object.entries(all)) for (const p of t.pools ?? []) for (const e of (p.entries ?? []).flatMap((e: any) => e.children ?? [e])) {
    const r: Loot = {}, f = find([p.modifier, e.modifier], 'enchanted_count_increase'), q = find([p.condition, e.condition], 'random_chance_with_enchanted_bonus')?.enchanted_chance;
    if (f) { r.add = typeof f.count === 'number' ? [f.count, f.count] : [f.count.min, f.count.max]; if (f.limit) r.lim = f.limit; } if (q) r.chance = [q.base, q.per_level_above_first];
    if (r.add || r.chance) for (const id of e.type.endsWith('loot_table') ? ['#fish'] : e.type.endsWith(':tag') ? [] : [e.name.replace('minecraft:', '')]) (out[mob] ??= {})[id] = { ...out[mob]?.[id], ...r };
  }
  return out;
}
function sets(l: Record<string, string[]>) { const all: string[] = [], on: Record<string, number> = {}; for (const [e, v] of Object.entries(l)) { const k = JSON.stringify(v); let i = all.indexOf(k); if (i < 0) i = all.push(k) - 1; on[e] = i; } return { sets: all.map(s => JSON.parse(s) as string[]), on }; }

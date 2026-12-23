// Блок-сущности, что тикают (Э6): воронки и печи — как в игре, каждый тик мира (после сущностей, ServerLevel.tickBlockEntities)
// по очереди постановки. Тут же — раздатчик и выбрасыватель (их тик — от редстоуна) и общие правила контейнеров.
//
// Воронка (HopperBlockEntity): перезарядка −1; готова и включена — сначала отдать предмет туда, куда смотрит, потом забрать сверху;
// что-то сдвинулось — перезарядка 8. Воронка, получившая первый предмет, ждёт 8 тиков (7, если уже тикала в этом тике раньше
// отдающей) — так цепочка везёт предмет за 8 тиков на клетку, в каком бы порядке воронки ни тикали.
// Печь, плавильная печь, коптильня (AbstractFurnaceBlockEntity): слоты — сырьё, топливо, результат; сверху воронка кладёт в сырьё,
// сбоку — в топливо, снизу забирает результат (и пустое ведро из топлива). Рецепты и топливо — из игры (gen/items.ts: COOK, FUEL).
// Каждая смена содержимого — «setChanged» в тех же местах, что в игре: компараторы рядом узнают.
// Варочная стойка (BrewingStandBlockEntity): сверху — ингредиент, сбоку — бутылки и топливо, снизу забирают бутылки и пустую склянку.
// Проигрыватель (JukeboxBlockEntity): тикает, пока в нём пластинка; играет — сигнал 15 вокруг. Резная полка — книги по одной, каждое
// изменение — блок заново (занятые слоты, последний слот для компаратора). Полка (ShelfBlockEntity) — три слота, как сундук.
// Компостер (ComposterBlock — без блок-сущности, контейнер по уровню): до 7 сверху принимает то, что компостируется (слой — с шансом,
// первый — всегда), на 7 через 20 тиков — 8 (костная мука), её снизу забирают — снова 0.
// Предметы на земле (Э7, entity/items.ts): воронка берёт их сверху (коробка до 2 блоков над ней, если над ней не целый блок) и когда
// предмет касается её; выбрасыватель и раздатчик без контейнера, крафтер без контейнера перед ним — выбрасывают предмет.
// Вагонетка с воронкой (MinecartHopper, Э7) — контейнер-сущность на 5 слотов: каждый тик без перезарядки тянет один предмет из контейнера
// над собой (или предмет с земли), воронки и выбрасыватели рядом видят её, как сундук (getEntityContainer: нет блока-контейнера —
// сущность-контейнер в клетке).
import { solid } from './fluid.ts';
import { parse } from './blocks.ts';
import { CHESTS, chestPartner, maxStack, slotsOf, type Container, type Stack } from './containers.ts';
import { BOOKS, BOTTOM_TAKE, BREW, COMPOST, COOK, FUEL, HOPPER_OPEN, REMAINDER, SONGS } from './gen/items.ts';
import { info, FLAG } from './game.ts';
const OPEN = new Set(HOPPER_OPEN);
/** предмет на земле — что нужно воронке (entity/items.ts) */
export type Ground = { item: Item, removed: boolean };
import { craft, type Slot } from './crafting.ts';
import { CART_SLOTS } from '../entity/minecart.ts';

/** как ведёт себя контейнер при записи (setItem): сундук и прочие — setChanged; воронка — нет; печь — своё (сырьё сменилось — заново) */
type Kind = 'base' | 'cart' | 'hopper' | 'furnace' | 'crafter' | 'brew' | 'books' | 'juke' | 'compost';
type Part = { x: number, y: number, z: number, k: string, size: number, kind: Kind, block: string };
/** used — компостер: одно окно-контейнер принимает или отдаёт один предмет (InputContainer/OutputContainer.changed) */
type Cont = { parts: Part[], size: number, shulker: boolean, furnace: boolean, used?: boolean };
/** шанс слоя по правилу игры (ContextIntProviders.compostable: 30, 50, 65, 85, 100 %) */
const CHANCE: Record<string, number> = { 'compostable/low': 30, 'compostable/low_medium': 50, 'compostable/medium': 65, 'compostable/medium_high': 85, 'compostable/always_add_one': 100 };
type Item = { id: string, count: number, components?: unknown };
type Furnace = { /** сколько раз что приготовлено, пока результат не забрали (recipesUsed) — за это опыт. ponytail: после перезагрузки сайта забывается */ used?: Map<string, number>, lit: number, litTotal: number, cook: number, cookTotal: number, speed: number };
type Brew = { fuel: number, totalFuel: number, speed: number, time: number, total: number, ing: string | null, last: string | null };
/** j — проигрыватель: тиков с начала песни (null — не играет) */
type Entry = { cool: number, ticked: number, f?: Furnace, craft?: number, b?: Brew, j?: number | null };
const D: Record<string, [number, number, number]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
const OPP: Record<string, string> = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
const K = (x: number, y: number, z: number) => `${x},${y},${z}`;
const base = (id: string) => id.replace(/^minecraft:/, '');
const same = (a: Item, b: Item) => a.id === b.id && JSON.stringify(a.components ?? null) === JSON.stringify(b.components ?? null); // ItemStack.isSameItemSameComponents
const isShulker = (id: string) => /(^|:|_)shulker_box$/.test(id);
const FURNACES = /^(furnace|blast_furnace|smoker)$/;
const TICKING = /^minecraft:(hopper|furnace|blast_furnace|smoker|crafter|brewing_stand)\b|^minecraft:jukebox\[(.*,)?has_record=true/;
/** у блока есть тикер блок-сущности (getTicker): воронка, печи, крафтер, стойка; проигрыватель — пока в нём пластинка */
export const ticking = (s: string | null | undefined) => !!s && TICKING.test(s);
const BOTTOM = new Set(BOTTOM_TAKE), BOOK = new Set(BOOKS), B_IN = new Set(BREW.inputs), B_RE = new Set(BREW.reagents);
/** рецепты стойки: «вход>ингредиент» → выход (первый по порядку игры) */
const BREWS = new Map<string, string>(); for (const [a, r, o] of BREW.list) { const k = a + '>' + r; if (!BREWS.has(k)) BREWS.set(k, o); }
/** зелье — «предмет|вид» (potion_contents), остальное — предмет */
export function potionKey(it: { id: string, components?: unknown }) {
  const pc = (it.components as Record<string, unknown> | undefined)?.['minecraft:potion_contents'] as string | { potion?: string } | undefined;
  const p = typeof pc === 'string' ? pc : pc?.potion; return base(it.id) + (p ? '|' + base(p) : '');
}
const fromKey = (k: string): Item => { const [id, p] = k.split('|'); return { id: 'minecraft:' + id, count: 1, ...(p ? { components: { 'minecraft:potion_contents': { potion: 'minecraft:' + p } } } : {}) }; };

export type HopperEnv = {
  get: (x: number, y: number, z: number) => string | undefined,
  data: (k: string) => Container | undefined,
  /** записать предметы клетки (без истории правок — как тики редстоуна) */
  setData: (k: string, v: Container | null) => void,
  /** BlockEntity.setChanged → Level.updateNeighbourForOutputSignal */
  changed: (x: number, y: number, z: number) => void,
  time: () => number,
  random: () => number,
  /** случайное LootContext в точке (компостер): лента из записи игры */
  /** клетка занята движущимся блоком поршня (moving_piston: формы столкновения у самого блока нет) */
  moving?: (x: number, y: number, z: number) => boolean,
  lootRnd?: (x: number, y: number, z: number, what?: string) => { int(n: number): number },
  /** сломать блок с добычей (Level.destroyBlock) */
  destroy?: (x: number, y: number, z: number) => void,
  /** поставить блок с оповещением соседей (Level.setBlock, флаг 3/11): вода из ведра раздатчика, печь зажглась */
  place: (x: number, y: number, z: number, s: string | null) => void,
  /** Level.updateNeighborsAt: соседи узнают (проигрыватель заиграл или замолчал) */
  neighbors: (x: number, y: number, z: number) => void,
  /** предметы на земле в коробке [x0, y0, z0, x1, y1, z1] (getEntitiesOfClass) */
  itemsIn: (b: number[]) => Ground[],
  /** предмет на земле: осталось it (null — забрали весь) */
  itemTaken: (e: Ground, it: Item | null) => void,
  /** выбросить предмет (DefaultDispenseItemBehavior.spawnItem): из клетки x, y, z в сторону d */
  spawnItem: (x: number, y: number, z: number, d: number[], it: Item) => void,
  /** звук блока (LevelEvent 1000–1002, 1035, 1049, 1050) */ sound?: (x: number, y: number, z: number, ev: string, pitch: number) => void,
  /** выстрелил (levelEvent 2000 — дымок), куда */
  shot?: (x: number, y: number, z: number, d: number[]) => void,
  /** раздатчик с TNT: подожжённый TNT в клетке перед ним */
  spawnTnt?: (x: number, y: number, z: number) => void,
  /** раздатчик ставит вагонетку на рельс перед собой (MinecartDispenseItemBehavior); false — рельса нет, выбросить */
  spawnCart?: (x: number, y: number, z: number, d: number[], type: string) => boolean,
  /** раздатчик кидает пузырёк опыта (ProjectileDispenseBehavior) */
  spawnXp?: (x: number, y: number, z: number, d: number[], what?: string) => void,
  /** сущности-контейнеры (вагонетка с воронкой) в коробке [x0, y0, z0, x1, y1, z1]; их предметы — data('cart:' + id) */
  carts?: (b: number[]) => { id: number, type: string }[],
  /** запланировать тик блока (компостер на 7 — через 20 тиков станет 8) */
  schedule: (x: number, y: number, z: number, delay: number) => void,
  /** поставить блок флагом 2: соседи не узнают, формы — да (наблюдатель видит) */
  quiet: (x: number, y: number, z: number, s: string) => void,
  /** костная мука по клетке (BoneMealItem.growCrop): получилось ли */
  bonemeal: (x: number, y: number, z: number) => boolean,
};

export class Hoppers {
  /** воронки и печи в порядке постановки (Level.blockEntityTickers) */
  private list = new Map<string, Entry>();
  private poked = true; private active = false;
  private env: HopperEnv;
  constructor(env: HopperEnv) { this.env = env; }
  get size() { return this.list.size; }
  has(k: string) { return this.list.has(k); }
  /** что-то в мире или в содержимом поменялось — есть смысл проверить */
  poke() { this.poked = true; }
  /** есть работа: воронка перезаряжается, печь горит или остывает, что-то сдвинулось в прошлом тике или мир поменялся */
  get busy() {
    if (!this.list.size) return false; if (this.poked || this.active) return true;
    for (const h of this.list.values()) if (h.cool > 0 || h.f && (h.f.lit > 0 || h.f.cook > 0) || h.craft! > 0 || h.b && (h.b.time > 0 || h.b.last === null) || h.j != null) return true; return false;
  }
  clear() { this.list.clear(); this.poked = true; this.active = false; }
  private entry(k: string, s: string): Entry {
    const n = base(parse(s).name), d = (this.env.data(k) || {}) as Record<string, unknown>, num = (v: unknown, def: number) => typeof v === 'number' ? v : def;
    if (FURNACES.test(n)) return { cool: -1, ticked: 0, f: { lit: 0, litTotal: 0, cook: 0, cookTotal: 0, speed: 1 } };
    if (n === 'crafter') return { cool: -1, ticked: 0, craft: 0 };
    if (n === 'brewing_stand') { const time = num(d.BrewTime, 0), it = time > 0 ? this.item1(this.part(k, s), 3) : null; // BrewingStandBlockEntity.loadAdditional
      return { cool: -1, ticked: 0, b: { fuel: num(d.Fuel, 0), totalFuel: num(d.total_fuel, 20), speed: num(d.speed_multiplier, 1), time, total: num(d.total_brew_time, 400), ing: it ? base(it.id) : null, last: null } }; }
    if (n === 'jukebox') { const it = this.item1(this.part(k, s), 0), t = d.ticks_since_song_started, song = it && SONGS[base(it.id)]; // setSongWithoutPlaying: доиграла — не играет
      return { cool: -1, ticked: 0, j: song && typeof t === 'number' && t < song[1] + 20 ? t : null }; }
    return { cool: -1, ticked: 0 };
  }
  private kindOf(n: string): Kind { return n === 'composter' ? 'compost' : n === 'hopper' ? 'hopper' : FURNACES.test(n) ? 'furnace' : n === 'crafter' ? 'crafter' : n === 'brewing_stand' ? 'brew' : n === 'chiseled_bookshelf' ? 'books' : n === 'jukebox' ? 'juke' : 'base'; }
  private part(k: string, s: string): Part { const [x, y, z] = k.split(',').map(Number), n = base(parse(s).name); return { x, y, z, k, size: slotsOf(s), kind: this.kindOf(n), block: n }; }
  /** в клетке поставили или убрали воронку или печь (смена свойств — та же блок-сущность, место в очереди сохраняется) */
  sync(k: string, s: string | null | undefined) {
    const was = this.list.get(k), is = ticking(s), n = is ? base(parse(s!).name) : '';
    if (is && (!was || !!was.f !== FURNACES.test(n) || (was.craft !== undefined) !== (n === 'crafter') || !!was.b !== (n === 'brewing_stand') || (was.j !== undefined) !== (n === 'jukebox'))) { this.list.delete(k); this.list.set(k, this.entry(k, s!)); } else if (!is) this.list.delete(k);
    this.poked = true;
  }
  /** данные клетки поменялись снаружи (вставка, история): проигрыватель — играет ли песня (как loadAdditional) */
  dataSet(k: string, hand?: { was?: Container }) {
    this.poked = true; const [x, y, z] = k.split(',').map(Number), s = this.env.get(x, y, z); if (!s) return; const q = parse(s), n = base(q.name), p = this.part(k, s);
    // печь: рукой сменили сырьё — готовка заново (setItem); загрузка данных время не трогает (load: в /data merge без времени первый предмет готов сразу)
    if (p.kind === 'furnace') { if (!hand) return; const old = hand.was?.Items?.find(i => i.Slot === 0 && i.count > 0), it = this.item1(p, 0); if (!(it && old && same(old, it))) this.cookReset(p, it); return; }
    if (n === 'jukebox') { const it = this.item1(p, 0), has = q.props.has_record === 'true', h = this.list.get(k);
      if (!!it === has) { if (h) h.j = this.entry(k, s).j; return; } // вставка постройки: как сохранено
      this.jukeSet(p, it); return; } // окно: положили или забрали пластинку — как рукой (setTheItem)
    if (n === 'lectern') { const has = !!(this.env.data(k) as { Book?: unknown } | undefined)?.Book; if (has !== (q.props.has_book === 'true')) this.env.place(x, y, z, s.replace(/has_book=(true|false)/, 'has_book=' + has)); return; } // книгу положили или забрали
    if (n === 'chiseled_bookshelf') { let ns = s; for (let i = 0; i < 6; i++) ns = ns.replace(new RegExp(`slot_${i}_occupied=(true|false)`), `slot_${i}_occupied=${!!this.item1(p, i)}`); if (ns !== s) this.env.place(x, y, z, ns); }
  }
  /** загрузка мира: тикают в порядке cells (в игре — как блок-сущности добавлены в мир; в сцене — порядок постановки) */
  load(cells: [string, string][]) {
    this.list.clear(); const p = cells.map(([k, s]) => [...k.split(',').map(Number), s] as [number, number, number, string]);
    for (const [x, y, z, s] of p) this.list.set(K(x, y, z), this.entry(K(x, y, z), s)); this.poked = true;
  }

  /** Level.tickBlockEntities — по очереди: воронка — pushItemsTick, печь — serverTick */
  tick() {
    const t = this.env.time(); this.poked = false; this.active = false;
    for (const [k, h] of [...this.list]) {
      if (this.list.get(k) !== h) continue; const [x, y, z] = k.split(',').map(Number), s = this.env.get(x, y, z);
      if (!s || !TICKING.test(s)) continue;
      if (h.f) { if (this.furnaceTick(x, y, z, k, s, h.f)) this.active = true; continue; }
      if (h.b) { this.brewTick(x, y, z, k, s, h.b); continue; }
      if (h.j !== undefined) { this.jukeTick(x, y, z, k, s, h); continue; }
      if (h.craft !== undefined) { // CrafterBlockEntity.serverTick: «крафтит» гаснет через 6 тиков (setBlockAndUpdate)
        const n = h.craft - 1; if (n >= 0) { h.craft = n; if (n === 0) this.env.place(x, y, z, s.replace(/crafting=(true|false)/, 'crafting=false')); } continue; }
      h.cool--; h.ticked = t;
      if (h.cool <= 0) { h.cool = 0; if (this.tryMove(x, y, z, k, s, h)) this.active = true; }
    }
  }

  // ─── воронка ──────────────────────────────────────────────────────────
  /** HopperBlockEntity.tryMoveItems: сначала отдать, потом взять (pull — что взять: сверху или коснувшийся предмет) */
  private tryMove(x: number, y: number, z: number, k: string, s: string, h: { cool: number }, pull?: (self: Cont) => boolean) {
    const p = parse(s).props; if (h.cool > 0 || p.enabled === 'false') return false;
    const self: Cont = { parts: [{ x, y, z, k, size: 5, kind: 'hopper', block: 'hopper' }], size: 5, shulker: false, furnace: false };
    let changed = false;
    if (!this.isEmpty(self)) changed = this.eject(self, p.facing || 'down');
    if (!this.isFull(self, null)) changed = (pull ? pull(self) : this.suck(self)) || changed;
    if (changed) { h.cool = 8; this.env.changed(x, y, z); }
    return changed;
  }
  private eject(self: Cont, facing: string) {
    const me = self.parts[0], [a, b, c] = D[facing] || D.down, to = this.containerAt(me.x + a, me.y + b, me.z + c); if (!to) return false;
    const face = OPP[facing] || 'up'; if (this.isFull(to, face)) return false;
    for (let slot = 0; slot < 5; slot++) {
      const st = this.item(self, slot); if (!st) continue;
      const orig = st.count, one = this.removeOne(self, slot);
      if (this.addItem(self, to, one, face)) { this.setChanged(to); return true; }
      this.restore(self, slot, st, orig);
    }
    return false;
  }
  /** HopperBlockEntity.addItem(container, ItemEntity): всё влезло — предмет пропал (true); часть — остаток лежит (false) */
  private takeGround(self: Cont, e: Ground) {
    if (e.removed || e.item.count <= 0) return false;
    const rest = this.addStack(null, self, { ...e.item }, null); this.env.itemTaken(e, rest); return !rest;
  }
  /** HopperBlockEntity.entityInside: предмет коснулся воронки (в коробке над её дном) — взять его, если воронка готова */
  entityInside(x: number, y: number, z: number, e: Ground, eb: number[]) {
    if (e.removed || e.item.count <= 0 || !(eb[0] < x + 1 && eb[3] > x && eb[1] < y + 2 && eb[4] > y + 11 / 16 && eb[2] < z + 1 && eb[5] > z)) return;
    const k = K(x, y, z), h = this.list.get(k), s = this.env.get(x, y, z); if (!h || !s) return;
    if (this.tryMove(x, y, z, k, s, h, self => this.takeGround(self, e))) this.active = true;
  }
  /** MinecartHopper.suckInItems: контейнер над ней (клетка в 1.5 над низом), иначе предметы в коробке воронки над ней, иначе — рядом с ней */
  cartSuck(id: number, x: number, y: number, z: number) {
    const self: Cont = { parts: [{ x: 0, y: 0, z: 0, k: 'cart:' + id, size: 5, kind: 'cart', block: 'hopper_minecart' }], size: 5, shulker: false, furnace: false };
    const from = this.containerAt(Math.floor(x), Math.floor(y + 1.5), Math.floor(z), [x, y + 1.5, z]);
    if (from) return this.takeFrom(from, self);
    for (const e of this.env.itemsIn([x - .5, y + 11 / 16, z - .5, x + .5, y + 2, z + .5])) if (this.takeGround(self, e)) return true; // getItemsAtAndAbove
    for (const e of this.env.itemsIn([x - .74, y, z - .74, x + .74, y + .7, z + .74])) if (this.takeGround(self, e)) return true; // своя коробка + 0.25 вбок
    return false;
  }
  private suck(self: Cont) {
    const me = self.parts[0], from = this.containerAt(me.x, me.y + 1, me.z);
    if (!from) { // предметы на земле: над воронкой не целый блок (или из тех, что не мешают) — всё в коробке до 2 блоков над ней
      const up = this.env.get(me.x, me.y + 1, me.z), blocked = !!up && !this.env.moving?.(me.x, me.y + 1, me.z) && ((info(up)?.flags ?? 0) & FLAG.collisionFull) !== 0 && !OPEN.has(base(parse(up).name));
      if (blocked) return false;
      for (const e of this.env.itemsIn([me.x, me.y + 11 / 16, me.z, me.x + 1, me.y + 2, me.z + 1])) if (this.takeGround(self, e)) return true;
      return false;
    }
    return this.takeFrom(from, self);
  }
  /** взять один предмет снизу контейнера from (tryTakeInItemFromSlot по слотам) */
  private takeFrom(from: Cont, self: Cont) {
    for (const slot of this.slots(from, 'down')) {
      const st = this.item(from, slot); if (!st || !this.canTake(from, slot, st, 'down', self)) continue;
      const orig = st.count, one = this.removeOne(from, slot);
      if (this.addItem(from, self, one, null)) { this.setChanged(from); return true; }
      this.restore(from, slot, st, orig);
    }
    return false;
  }

  // ─── печь (AbstractFurnaceBlockEntity.serverTick) ─────────────────────
  private recipe(block: string, id: string) { return COOK[block]?.[base(id)]; }
  /** опыт за приготовленное в печи k (getRecipesToAwardAndPopExperience): по рецептам, дробь — шансом; список сумм, счёт обнуляется */
  furnaceXp(k: string, block: string, rnd: () => number) { const f = this.list.get(k)?.f, out: number[] = []; for (const [id, n] of f?.used ?? []) { const v = Math.fround(n * Math.fround(COOK[block]?.[id]?.[3] ?? 0)), w = Math.floor(v); out.push(w + (v > w && rnd() < v - w ? 1 : 0)); } if (f) f.used = undefined; return out; }
  /** печь в клетке: [осталось гореть, всего гореть, готовится, всего готовить] (окно печи — огонёк и стрелка) */
  furnaceState(k: string) { const f = this.list.get(k)?.f; return f ? [f.lit, f.litTotal, f.cook, f.cookTotal] : null; }
  private totalTime(f: Furnace, r: [string, number, number, number?]) { return f.speed > 0 ? Math.ceil(Math.fround(r[2] / Math.fround(f.speed))) : r[2]; }
  private furnaceTick(x: number, y: number, z: number, k: string, s: string, f: Furnace) {
    const q = parse(s), block = base(q.name), c: Cont = { parts: [{ x, y, z, k, size: 3, kind: 'furnace', block }], size: 3, shulker: false, furnace: true }, me = c.parts[0];
    let changed = false, wasLit = false, isLit = false;
    if (f.lit > 0) { wasLit = true; f.lit--; isLit = f.lit > 0; }
    const fuel = this.item(c, 1), ing = this.item(c, 0);
    if (isLit || fuel && ing) {
      if (ing) {
        const r = this.recipe(block, ing.id);
        if (r) {
          const res: Item = { id: 'minecraft:' + r[0], count: r[1] }, out = this.item(c, 2);
          const can = !out || same(out, res) && out.count + res.count <= Math.min(99, maxStack(res.id)); // canBurn
          if (can) {
            if (!isLit) {
              const [burn, speed] = fuel ? FUEL[block]?.[base(fuel.id)] ?? [0, 1] : [0, 1];
              f.lit = burn; f.litTotal = burn; f.speed = speed;
              if (f.cookTotal > 0 && f.cook < f.cookTotal) { const ratio = Math.fround(f.cook / f.cookTotal); f.cookTotal = this.totalTime(f, r); f.cook = Math.ceil(Math.fround(ratio * f.cookTotal)); }
              if (burn > 0) { // consumeFuel: минус одно; кончилось — остаток (ведро от ведра лавы), иначе остаток выпадает (Э7)
                const left = fuel!.count - 1, rem = REMAINDER[base(fuel!.id)];
                this.write(me, 1, left > 0 ? { ...fuel!, count: left } : rem ? { id: 'minecraft:' + rem, count: 1 } : null);
                isLit = true; changed = true;
              }
            }
            if (isLit) {
              f.cook++;
              if (f.cook >= f.cookTotal) { // burn: результат в слот 2, мокрая губка с ведром в топливе — ведро воды, сырьё − 1
                f.cook = 0; f.cookTotal = this.totalTime(f, r);
                (f.used ??= new Map()).set(base(ing.id), (f.used.get(base(ing.id)) ?? 0) + 1);
                this.write(me, 2, out ? { ...out, count: out.count + res.count } : res);
                const fu = this.item(c, 1); if (base(ing.id) === 'wet_sponge' && fu && base(fu.id) === 'bucket') this.write(me, 1, { id: 'minecraft:water_bucket', count: 1 });
                this.write(me, 0, { ...ing, count: ing.count - 1 });
                changed = true;
              }
            } else f.cook = 0;
          } else f.cook = 0;
        }
      } else f.cook = 0;
    } else if (f.cook > 0) f.cook = Math.min(f.cookTotal, Math.max(0, f.cook - 2));
    if (wasLit !== isLit) { changed = true; this.env.place(x, y, z, s.replace(/lit=(true|false)/, 'lit=' + isLit)); }
    if (changed) this.env.changed(x, y, z);
    return changed || isLit;
  }
  /** AbstractFurnaceBlockEntity.setItem: в сырьё лёг другой предмет — готовка заново (время — по рецепту) и setChanged */
  private furnaceSet(p: Part, slot: number, it: Item | null) {
    const old = this.item1(p, slot), sameIt = !!it && it.count > 0 && !!old && same(old, it);
    this.write(p, slot, it);
    if (slot === 0 && !sameIt) { this.cookReset(p, it); this.notify(p); }
  }
  private cookReset(p: Part, it: Item | null) { const h = this.list.get(p.k)?.f; if (!h) return; const r = it ? this.recipe(p.block, it.id) : undefined; h.cookTotal = r ? this.totalTime(h, r) : 200; h.cook = 0; }

  // ─── варочная стойка (BrewingStandBlockEntity.serverTick) ─────────────
  private brewable(c: Cont) { // isBrewable: ингредиент годится и хоть одна бутылка с рецептом
    const r = this.item(c, 3); if (!r || !B_RE.has(base(r.id))) return false;
    for (let i = 0; i < 3; i++) { const p = this.item(c, i); if (p && BREWS.has(potionKey(p) + '>' + base(r.id))) return true; } return false;
  }
  private brewTick(x: number, y: number, z: number, k: string, s: string, b: Brew) {
    const me: Part = { x, y, z, k, size: 5, kind: 'brew', block: 'brewing_stand' }, c: Cont = { parts: [me], size: 5, shulker: false, furnace: false };
    const fuel = this.item(c, 4), bf = fuel && BREW.fuel[base(fuel.id)];
    if (b.fuel <= 0 && bf) { // топливо: варок и ускорение — из предмета; минус один (кончился — остаток, если есть)
      b.fuel = bf[0]; b.totalFuel = b.fuel; b.speed = bf[1];
      const rem = REMAINDER[base(fuel!.id)], left = fuel!.count - 1; // остаток при оставшемся топливе — выпадает (Э7)
      this.write(me, 4, left > 0 ? { ...fuel!, count: left } : rem ? { id: 'minecraft:' + rem, count: 1 } : null); this.notify(me);
    }
    const ok = this.brewable(c), ing = this.item(c, 3);
    if (b.time > 0) {
      b.time--;
      if (b.time === 0 && ok) { this.doBrew(me, c); this.env.sound?.(x, y, z, 'block.brewing_stand.brew', 1); }
      else if (!ok || !ing || base(ing.id) !== b.ing) b.time = 0;
      this.notify(me);
    } else if (ok && b.fuel > 0) {
      b.fuel--; b.time = Math.ceil(Math.fround(400 / Math.fround(b.speed > 0 ? b.speed : 1))); b.total = b.time; b.ing = base(ing!.id); this.notify(me);
    }
    const bits = [0, 1, 2].map(i => !!this.item(c, i)), key = bits.join(); // бутылки на стойке — флагом 2
    if (key !== b.last) { b.last = key; let ns = s; bits.forEach((v, i) => { ns = ns.replace(new RegExp(`has_bottle_${i}=(true|false)`), `has_bottle_${i}=${v}`); }); this.env.quiet(x, y, z, ns); }
  }
  private doBrew(me: Part, c: Cont) {
    const r = this.item(c, 3)!;
    for (let i = 0; i < 3; i++) { const p = this.item(c, i); if (!p) continue; const o = BREWS.get(potionKey(p) + '>' + base(r.id)); if (o) this.write(me, i, fromKey(o)); }
    const rem = REMAINDER[base(r.id)], left = r.count - 1; // остаток при оставшемся ингредиенте — выпадает (Э7)
    this.write(me, 3, left > 0 ? { ...r, count: left } : rem ? { id: 'minecraft:' + rem, count: 1 } : null);
  }

  // ─── проигрыватель (JukeboxBlockEntity, JukeboxSongPlayer) ────────────
  /** песня доиграла (длина + 20 тиков) — стоп; иначе тик */
  private jukeTick(x: number, y: number, z: number, k: string, s: string, h: Entry) {
    if (h.j == null) return; const it = this.item1(this.part(k, s), 0), song = it && SONGS[base(it.id)];
    if (!song || h.j >= song[1] + 20) { this.jukeStop({ x, y, z, k, size: 1, kind: 'juke', block: 'jukebox' }); return; }
    h.j++;
  }
  /** onSongChanged: соседи узнают (сигнал 15 — пока играет), компараторы — тоже */
  private songChanged(p: Part) { this.env.neighbors(p.x, p.y, p.z); this.notify(p); }
  private jukePlay(p: Part) { const h = this.list.get(p.k); if (h) h.j = 0; this.jukeData(p, 0); this.songChanged(p); }
  private jukeStop(p: Part) { const h = this.list.get(p.k); if (h?.j == null && !this.playing(p.k)) return; if (h) h.j = null; this.jukeData(p, null); this.songChanged(p); }
  private jukeData(p: Part, t: number | null) { const { ticks_since_song_started: _, ...d } = (this.env.data(p.k) || {}) as Record<string, unknown>; this.env.setData(p.k, (t === null ? (Object.keys(d).length ? d : null) : { ...d, ticks_since_song_started: t }) as Container | null); }
  /** проигрыватель играет (сигнал 15) */
  playing(k: string) { return typeof (this.env.data(k) as { ticks_since_song_started?: number } | undefined)?.ticks_since_song_started === 'number'; }
  /** JukeboxBlockEntity.setTheItem: пластинка — has_record (флаг 2), играть; пусто — стоп */
  private jukeSet(p: Part, it: Item | null) {
    this.write(p, 0, it); const s = this.env.get(p.x, p.y, p.z);
    if (s && base(parse(s).name) === 'jukebox') this.env.quiet(p.x, p.y, p.z, s.replace(/has_record=(true|false)/, 'has_record=' + !!it));
    if (it && SONGS[base(it.id)]) this.jukePlay(p); else this.jukeStop(p);
  }

  // ─── резная полка (ChiseledBookShelfBlockEntity.updateState) ───────────
  /** слот поменялся: последний слот и занятые — блок заново (setBlockAndUpdate) */
  private booksState(p: Part, slot: number) {
    const d = (this.env.data(p.k) || {}) as Container; this.env.setData(p.k, { ...d, last_interacted_slot: slot } as Container);
    let s = this.env.get(p.x, p.y, p.z); if (!s) return;
    for (let i = 0; i < 6; i++) s = s.replace(new RegExp(`slot_${i}_occupied=(true|false)`), `slot_${i}_occupied=${!!this.item1(p, i)}`);
    this.env.place(p.x, p.y, p.z, s);
  }

  // ─── крафтер (CrafterBlock.dispenseFrom) ──────────────────────────────
  /** тик сработавшего крафтера (через 4 после сигнала): рецепт по сетке, результат и остатки — в контейнер перед ним (нет — выпадают, Э7),
   *  из каждого занятого слота — минус один; «крафтит» на 6 тиков (флаг 2: соседи не узнают, но форма — наблюдатель видит) */
  crafterFire(x: number, y: number, z: number, s: string) {
    const k = K(x, y, z), me: Part = { x, y, z, k, size: 9, kind: 'crafter', block: 'crafter' }, self: Cont = { parts: [me], size: 9, shulker: false, furnace: false };
    const grid: Slot[] = Array.from({ length: 9 }, (_, i) => this.item(self, i)), r = craft(grid); if (!r) { this.env.sound?.(x, y, z, 'block.crafter.fail', 1); return; } // нет рецепта — щелчок
    this.env.sound?.(x, y, z, 'block.crafter.craft', 1);
    const h = this.list.get(k); if (h) h.craft = 6;
    this.env.quiet(x, y, z, s.replace(/crafting=(true|false)/, 'crafting=true'));
    const front = (parse(s).props.orientation || 'north_up').split('_')[0], [a, b, c] = D[front] || D.north;
    const out = (it: Item) => { // CrafterBlock.dispenseItem
      const into = this.containerAt(x + a, y + b, z + c), face = OPP[front]; let rest: Item | null = { ...it };
      if (into && (into.parts[0].kind === 'crafter' || it.count > Math.min(99, maxStack(it.id)))) { while (rest && this.addStack(self, into, { ...rest, count: 1 }, face) === null) rest = rest.count > 1 ? { ...rest, count: rest.count - 1 } : null; }
      else if (into) { while (rest) { const was = rest.count; rest = this.addStack(self, into, rest, face); if (rest && rest.count === was) break; } }
      if (rest && rest.count > 0) this.env.spawnItem(x, y, z, [a, b, c], rest); // нет контейнера или не влезло — выпадает
    };
    out(r.result); for (const it of r.rest) if (it) out(it);
    for (let i = 0; i < 9; i++) { const it = this.item(self, i); if (it) this.write(me, i, { ...it, count: it.count - 1 }); }
    this.notify(me);
  }
  private disabled(p: Part): number[] { return ((this.env.data(p.k) as { disabled_slots?: number[] } | undefined)?.disabled_slots) || []; }

  // ─── раздатчик и выбрасыватель (DispenserBlock, DropperBlock) ──────────
  /** DispenserBlockEntity.getRandomSlot: случайный непустой слот (каждый следующий непустой — с шансом 1/n) */
  private randomSlot(c: Cont, x: number, y: number, z: number) {
    const r = this.env.lootRnd?.(x, y, z, 'slot'); let slot = -1, odds = 1; // в сверке — лента ['slot'] из записи игры
    for (let i = 0; i < c.size; i++) if (this.item(c, i) && (r ? r.int(odds++) : Math.floor(this.env.random() * odds++)) === 0) slot = i; return slot;
  }
  /** тик сработавшего раздатчика или выбрасывателя (через 4 тика после сигнала) */
  dispense(x: number, y: number, z: number, s: string) {
    const q = parse(s), k = K(x, y, z), name = base(q.name), self: Cont = { parts: [{ x, y, z, k, size: 9, kind: 'base', block: name }], size: 9, shulker: false, furnace: false }, me = self.parts[0];
    const slot = this.randomSlot(self, x, y, z); if (slot < 0) { this.env.sound?.(x, y, z, 'block.dispenser.fail', 1.2); return; } // пусто — щелчок
    const st = this.item(self, slot)!, facing = q.props.facing || 'north', [a, b, c] = D[facing] || D.north, fx = x + a, fy = y + b, fz = z + c;
    let rest: Item | null;
    if (name === 'dropper') { // DropperBlock.dispenseFrom: контейнер перед ним — переложить один; нет — выбросить (предмет на земле — Э7)
      const into = this.containerAt(fx, fy, fz);
      if (!into) { rest = { ...st, count: st.count - 1 }; this.env.spawnItem(x, y, z, [a, b, c], { ...st, count: 1 }); this.env.shot?.(x, y, z, [a, b, c]); this.env.sound?.(x, y, z, 'block.dispenser.dispense', 1); }
      else rest = this.addItem(self, into, { id: st.id, count: 1, components: st.components }, OPP[facing]) ? { ...st, count: st.count - 1 } : st;
    } else { rest = this.behavior(self, st, fx, fy, fz, [a, b, c]); this.env.shot?.(x, y, z, [a, b, c]);
      const id = base(st.id), fly = /^(experience_bottle|arrow|snowball|egg|blue_egg|brown_egg)$/.test(id), fail = rest === st; // ProjectileDispenseBehavior — 1002; OptionalDispenseItemBehavior не вышло — 1001
      this.env.sound?.(x, y, z, fly ? 'block.dispenser.launch' : fail ? 'block.dispenser.fail' : 'block.dispenser.dispense', fly || fail ? 1.2 : 1); }
    this.write(me, slot, rest); this.notify(me); // setItem → setChanged
  }
  /** DispenseItemBehavior: вёдра (вылить, набрать), костная мука; остальное — выбросить (на землю — Э7) */
  private behavior(self: Cont, st: Item, x: number, y: number, z: number, d: number[]): Item | null {
    const id = base(st.id), front = this.env.get(x, y, z), f = front ? parse(front) : null, fn = f ? base(f.name) : undefined, me = self.parts[0];
    const drop = (): Item | null => { this.env.spawnItem(me.x, me.y, me.z, d, { ...st, count: 1 }); return { ...st, count: st.count - 1 }; }; // DefaultDispenseItemBehavior: выбросить один
    const consume = (remainder: Item): Item | null => { if (st.count - 1 <= 0) return remainder; const left = this.insert(self, remainder); if (left) this.env.spawnItem(me.x, me.y, me.z, d, left); return { ...st, count: st.count - 1 }; }; // consumeWithRemainder
    if (/(^|_)minecart$/.test(id) && this.env.spawnCart?.(me.x, me.y, me.z, d, id)) return { ...st, count: st.count - 1 }; 
    if ((id === 'experience_bottle' || id === 'arrow' || id === 'snowball' || id === 'egg' || id === 'blue_egg' || id === 'brown_egg') && this.env.spawnXp) { this.env.spawnXp(me.x, me.y, me.z, d, id === 'experience_bottle' || id === 'snowball' || id === 'arrow' ? id : 'egg'); return { ...st, count: st.count - 1 }; }
    if (id === 'tnt') { this.env.spawnTnt?.(x, y, z); return { ...st, count: st.count - 1 }; } // DispenseItemBehavior (TNT): подожжённый TNT в клетке перед раздатчиком
    if (id === 'water_bucket' || id === 'lava_bucket') { // BucketItem.emptyContents: в воздух, в текучую жидкость; вода — в блок, что берёт воду
      const fluid = id === 'water_bucket' ? 'water' : 'lava', src = `minecraft:${fluid}[level=0]`;
      if (!front || (fn === 'water' || fn === 'lava') && f!.props.level !== '0') { this.env.place(x, y, z, src); return consume({ id: 'minecraft:bucket', count: 1 }); }
      if (fn === fluid && f!.props.level === '0') return consume({ id: 'minecraft:bucket', count: 1 }); // там уже такой источник — вылилось «в него»
      if (fluid === 'water' && f!.props.waterlogged === 'false') { this.env.place(x, y, z, front.replace('waterlogged=false', 'waterlogged=true')); return consume({ id: 'minecraft:bucket', count: 1 }); }
      if (!solid(front) && fn !== 'water' && fn !== 'lava') { this.env.destroy?.(x, y, z); this.env.place(x, y, z, src); return consume({ id: 'minecraft:bucket', count: 1 }); } // canBeReplaced(жидкость): трава, цветы… — destroyBlock(pos, true): ломается с добычей, потом жидкость
      return drop();
    }
    if (id === 'bucket') { // BucketPickup: источник жидкости — в воздух; блок с водой — без воды
      if ((fn === 'water' || fn === 'lava') && f!.props.level === '0') { this.env.place(x, y, z, null); return consume({ id: 'minecraft:' + fn + '_bucket', count: 1 }); }
      if (f?.props.waterlogged === 'true') { this.env.place(x, y, z, front!.replace('waterlogged=true', 'waterlogged=false')); return consume({ id: 'minecraft:water_bucket', count: 1 }); }
      return drop();
    }
    if (id === 'bone_meal') return this.env.bonemeal(x, y, z) ? { ...st, count: st.count - 1 } : st; // не выросло — мука остаётся
    return drop();
  }
  /** DispenserBlockEntity.insertItem: в пустой или такой же слот; не влезло — выпадает (Э7) */
  private insert(self: Cont, it: Item) {
    let n = it.count; const p = self.parts[0];
    for (let i = 0; i < 9 && n > 0; i++) { const cur = this.item(self, i); if (cur && !same(cur, it)) continue;
      const t = Math.min(n, Math.min(99, maxStack(it.id)) - (cur?.count || 0)); if (t <= 0) continue;
      if (!cur) { this.write(p, i, { ...it, count: t }); this.notify(p); } else this.write(p, i, { ...cur, count: cur.count + t }); n -= t; }
    return n > 0 ? { ...it, count: n } : null; // не влезло — выпадет
  }

  // ─── контейнеры (Container, CompoundContainer, WorldlyContainer) ───────
  /** HopperBlockEntity.getContainerAt: блок-сущность-контейнер; двойной сундук — оба (правая половина первой), «заблокирован» — не важно */
  containerAt(x: number, y: number, z: number, c?: number[]): Cont | null {
    const s = this.env.get(x, y, z), n = s ? base(parse(s).name) : '';
    if (!s || !CHESTS.test(n) && !/^(barrel|hopper|dispenser|dropper|furnace|blast_furnace|smoker|crafter|brewing_stand|chiseled_bookshelf|jukebox|composter)$|(^|_)shulker_box$|_shelf$/.test(n) || n === 'shelf_mushroom') {
      const [cx, cy, cz] = c ?? [x + .5, y + .5, z + .5], es = this.env.carts?.([cx - .5, cy - .5, cz - .5, cx + .5, cy + .5, cz + .5]) ?? []; // getEntityContainer
      if (!es.length) return null; const e = es.length > 1 ? es[Math.floor(this.env.random() * es.length)] : es[0];
      const size = CART_SLOTS[e.type]; return { parts: [{ x: 0, y: 0, z: 0, k: 'cart:' + e.id, size, kind: 'cart', block: e.type }], size, shulker: false, furnace: false };
    }
    const kind = this.kindOf(n);
    const one = (X: number, Y: number, Z: number, st: string): Part => ({ x: X, y: Y, z: Z, k: K(X, Y, Z), size: kind === 'compost' ? 1 : slotsOf(st), kind, block: n }); // компостер — один слот (вход или мука)
    const me = one(x, y, z, s);
    if (CHESTS.test(n)) {
      const d = chestPartner(s), q = parse(s).props;
      if (d) { const X = x + d[0], Z = z + d[1], ns = this.env.get(X, y, Z), o = ns && parse(ns);
        if (o && base(o.name) === n && o.props.type !== 'single' && o.props.type !== q.type && o.props.facing === q.facing) {
          const other = one(X, y, Z, ns!), parts = q.type === 'right' ? [me, other] : [other, me]; return { parts, size: 54, shulker: false, furnace: false }; } }
    }
    return { parts: [me], size: me.size, shulker: /shulker_box$/.test(n), furnace: kind === 'furnace' };
  }
  /** WorldlyContainer.getSlotsForFace: печь — снизу результат и топливо, сверху сырьё, сбоку топливо; остальные — все слоты по порядку */
  private slots(c: Cont, face: string | null): number[] {
    if (c.furnace && face) return face === 'down' ? [2, 1] : face === 'up' ? [0] : [1];
    if (c.parts[0].kind === 'compost') { const lv = this.level(c.parts[0]); return lv < 7 && face === 'up' ? [0] : lv === 8 && face === 'down' ? [0] : []; } // ComposterBlock.getContainer
    if (c.parts[0].kind === 'brew' && face) return face === 'up' ? [3] : face === 'down' ? [0, 1, 2, 3] : [0, 1, 2, 4];
    return Array.from({ length: c.size }, (_, i) => i);
  }
  /** canPlaceItem (+ canPlaceItemThroughFace): печь — в результат нельзя, в топливо — топливо или ведро (если там не ведро); шалкер в шалкер — нет */
  private canPlace(c: Cont, slot: number, it: Item) {
    if (c.shulker) return !isShulker(it.id);
    if (c.parts[0].kind === 'crafter') { // CrafterBlockEntity.canPlaceItem: не в отключённый, не в полный; в занятый — только если дальше нет пустого или меньшей такой же стопки
      const p = c.parts[0], dis = this.disabled(p); if (dis.includes(slot)) return false;
      const cur = this.item(c, slot); if (!cur) return true; if (cur.count >= maxStack(cur.id)) return false;
      for (let i = slot + 1; i < 9; i++) { if (dis.includes(i)) continue; const o = this.item(c, i); if (!o || o.count < cur.count && same(o, cur)) return false; }
      return true;
    }
    const kind = c.parts[0].kind, id = base(it.id);
    if (kind === 'compost') return !c.used && this.level(c.parts[0]) < 7 && COMPOST[id] !== undefined; // InputContainer: то, что компостируется, один раз
    if (kind === 'brew') return slot === 4 ? !!BREW.fuel[id] : slot === 3 ? B_RE.has(id) : B_IN.has(id) && !this.item(c, slot); // BrewingStandBlockEntity.canPlaceItem
    if (kind === 'books') return BOOK.has(id) && !this.item(c, slot); // ListBackedContainer: книга и не больше одной
    if (kind === 'juke') return !!SONGS[id] && !this.item(c, slot); // пластинка и пусто
    if (!c.furnace) return true;
    if (slot === 2) return false; if (slot !== 1) return true;
    const cur = this.item(c, 1); return !!FUEL[c.parts[0].block]?.[base(it.id)] || base(it.id) === 'bucket' && !(cur && base(cur.id) === 'bucket');
  }
  /** canTakeItemThroughFace: из топлива печи снизу — только пустое ведро и ведро воды */
  private canTake(c: Cont, slot: number, it: Item, face: string, into?: Cont) {
    const kind = c.parts[0].kind;
    if (kind === 'compost') return !c.used && face === 'down' && base(it.id) === 'bone_meal'; // OutputContainer
    if (kind === 'brew') return slot !== 3 || base(it.id) === 'glass_bottle'; // снизу из ингредиента — только пустую склянку
    if (kind === 'juke' && into) return this.anyEmpty(into); // Container.canTakeItem: куда — есть пустой слот
    if (kind === 'books' && into) { for (let i = 0; i < into.size; i++) { const t = this.item(into, i); if (!t || same(t, it) && t.count + it.count <= Math.min(99, maxStack(t.id))) return true; } return false; }
    return !(c.furnace && face === 'down' && slot === 1) || BOTTOM.has(base(it.id));
  }
  private anyEmpty(c: Cont) { for (let i = 0; i < c.size; i++) if (!this.item(c, i)) return true; return false; }
  private at(c: Cont, slot: number): [Part, number] { const a = c.parts[0]; return slot >= a.size ? [c.parts[1], slot - a.size] : [a, slot]; }
  /** уровень компостера */
  private level(p: Part) { const s = this.env.get(p.x, p.y, p.z); return s ? +(parse(s).props.level || 0) : 0; }
  /** ComposterBlock.addLayer: пустой — всегда +1, иначе с шансом; стал 7 — через 20 тиков костная мука */
  private compostAdd(p: Part, it: Item) {
    const lv = this.level(p), r = COMPOST[base(it.id)], rnd = this.env.lootRnd?.(p.x, p.y, p.z), add = typeof r === 'number' ? r : lv === 0 || CHANCE[r] >= 100 ? 1 : (rnd ? rnd.int(100) : Math.floor(this.env.random() * 100)) < (CHANCE[r] ?? 0) ? 1 : 0; // ContextIntProviders.compostable: LootContext (лента игры), на 0 — всегда 1, иначе nextInt(100) по весам
    if (add <= 0) return; const nl = Math.min(7, lv + add), s = this.env.get(p.x, p.y, p.z)!; this.env.place(p.x, p.y, p.z, s.replace(/level=\d+/, 'level=' + nl));
    if (nl === 7) this.env.schedule(p.x, p.y, p.z, 20);
  }
  private item1(p: Part, s: number): Item | null {
    if (p.kind === 'compost') return s === 0 && this.level(p) === 8 ? { id: 'minecraft:bone_meal', count: 1 } : null; // готово — костная мука
    if (p.kind === 'juke') { const r = (this.env.data(p.k) as { RecordItem?: Item } | undefined)?.RecordItem; return s === 0 && r && (r.count ?? 1) > 0 ? { ...r, count: r.count ?? 1 } : null; } // RecordItem
    const st = this.env.data(p.k)?.Items?.find(i => i.Slot === s); return st && st.count > 0 ? st : null;
  }
  private item(c: Cont, slot: number): Item | null { const [p, s] = this.at(c, slot); return this.item1(p, s); }
  private write(p: Part, slot: number, it: Item | null) {
    if (p.kind === 'juke') { const { RecordItem: _, ...rest } = (this.env.data(p.k) || {}) as Record<string, unknown>;
      this.env.setData(p.k, (it && it.count > 0 ? { ...rest, RecordItem: { id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) } } : Object.keys(rest).length ? rest : null) as Container | null); return; }
    const d = this.env.data(p.k) || {}, items: Stack[] = (d.Items || []).filter(i => i.Slot !== slot && i.count > 0);
    if (it && it.count > 0) items.push({ Slot: slot, id: it.id, count: it.count, ...(it.components !== undefined ? { components: it.components } : {}) });
    items.sort((a, b) => a.Slot - b.Slot);
    const { Items: _, ...rest } = d; this.env.setData(p.k, items.length || Object.keys(rest).length ? { ...rest, Items: items } : null);
  }
  /** Container.setItem: сундук и прочие — setChanged, воронка — нет, печь — своё */
  private setItem(p: Part, slot: number, it: Item | null) {
    if (p.kind === 'furnace') return this.furnaceSet(p, slot, it);
    if (p.kind === 'juke') return this.jukeSet(p, it);
    if (p.kind === 'compost') { const lv = this.level(p); if (it && lv < 7) this.compostAdd(p, it); else if (lv === 8) { const s = this.env.get(p.x, p.y, p.z)!; this.env.place(p.x, p.y, p.z, s.replace(/level=\d+/, 'level=0')); } return; } // положили — слой; забрали муку — пусто
    if (p.kind === 'books') { if (it && BOOK.has(base(it.id))) { this.write(p, slot, it); this.booksState(p, slot); } else if (!it && this.item1(p, slot)) { this.write(p, slot, null); this.booksState(p, slot); } return; }
    if (p.kind === 'crafter') { const dis = this.disabled(p); if (dis.includes(slot)) { const d = this.env.data(p.k) || {}; this.env.setData(p.k, { ...d, disabled_slots: dis.filter(i => i !== slot) } as Container); this.notify(p); } } // CrafterBlockEntity.setItem: отключённый — включить
    this.write(p, slot, it); if (p.kind !== 'hopper') this.notify(p);
  }
  private notify(p: Part) { if (p.kind !== 'cart') this.env.changed(p.x, p.y, p.z); } // у вагонетки setChanged пустой
  /** setChanged контейнера: у двойного сундука — обе половины */
  private setChanged(c: Cont) { for (const p of c.parts) if (p.kind !== 'compost') this.notify(p); } // у компостера — не блок-сущность: соседи узнали от смены уровня
  private isEmpty(c: Cont) { for (const p of c.parts) if (this.env.data(p.k)?.Items?.some(i => i.count > 0)) return false; return true; }
  /** HopperBlockEntity.isFullContainer (по слотам этой стороны) / inventoryFull: во всех слотах полные стопки */
  private isFull(c: Cont, face: string | null) { for (const s of this.slots(c, face)) { const it = this.item(c, s); if (!it || it.count < maxStack(it.id)) return false; } return true; }
  /** removeItem(slot, 1): у сундука, печи и прочих — setChanged, у воронки — нет */
  private removeOne(c: Cont, slot: number): Item {
    const [p, s] = this.at(c, slot), st = this.item(c, slot)!;
    if (p.kind === 'juke') { this.jukeSet(p, null); return { ...st }; } // splitTheItem: вся пластинка
    if (p.kind === 'compost') { c.used = true; this.setItem(p, s, null); return { ...st }; } // OutputContainer.setChanged — опустошить
    if (p.kind === 'books') { this.write(p, s, null); this.booksState(p, s); return { ...st }; } // removeItem: весь слот, блок заново
    this.write(p, s, { ...st, count: st.count - 1 }); if (p.kind !== 'hopper') this.notify(p);
    return { id: st.id, count: 1, components: st.components };
  }
  /** не влезло — вернуть как было (было 1 — это setItem) */
  private restore(c: Cont, slot: number, st: Item, orig: number) {
    const [p, s] = this.at(c, slot); if (p.kind === 'compost') return; // уже опустошён (повторное «пусто» — то же состояние)
    if (orig === 1 || p.kind === 'juke' || p.kind === 'books') this.setItem(p, s, { ...st, count: orig }); else this.write(p, s, { ...st, count: orig });
  }
  /** HopperBlockEntity.addItem + tryMoveInItem: в первый слот (этой стороны), куда влезает (пустой — положить, такой же — прибавить) */
  private addItem(from: Cont, to: Cont, it: Item, face: string | null) { return this.addStack(from, to, it, face) === null; }
  /** HopperBlockEntity.addItem со стопкой: по слотам, пока не кончится; пустой — вся стопка (лишнее сверх размера пропадает, как в игре),
   *  такой же — сколько влезет. Остаток или null — всё легло */
  private addStack(from: Cont | null, to: Cont, it: Item, face: string | null): Item | null {
    let rest: Item | null = it;
    for (const slot of this.slots(to, face)) {
      if (!rest) break; if (!this.canPlace(to, slot, rest)) continue;
      if (to.parts[0].kind === 'compost') { this.setItem(to.parts[0], 0, { ...rest, count: 1 }); to.used = true; rest = rest.count > 1 ? { ...rest, count: rest.count - 1 } : null; break; } // берёт один
      const [p, s] = this.at(to, slot), cur = this.item(to, slot), wasEmpty = this.isEmpty(to); let ok = false;
      if (!cur) { this.setItem(p, s, { ...rest, count: Math.min(rest.count, Math.min(99, maxStack(rest.id))) }); rest = null; ok = true; }
      else if (same(cur, rest) && cur.count <= maxStack(cur.id)) { const n = Math.min(rest.count, maxStack(cur.id) - cur.count); if (n > 0) { this.write(p, s, { ...cur, count: cur.count + n }); rest = rest.count - n > 0 ? { ...rest, count: rest.count - n } : null; ok = true; } }
      if (!ok) continue;
      if (wasEmpty && p.kind === 'hopper') { const h = this.list.get(p.k), f = from?.parts[0];
        if (h && h.cool <= 8) { const fh = f?.kind === 'hopper' ? this.list.get(f.k) : undefined; h.cool = 8 - (fh && h.ticked >= fh.ticked ? 1 : 0); } }
      this.setChanged(to);
    }
    return rest;
  }
}

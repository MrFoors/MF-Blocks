// Блок-сущность с предметами (Container, WorldlyContainer, BlockEntityTicker): чем вид отличается от обычного сундука. Каждый — в своём файле, список — list.ts;
// общие правила (переложить, вернуть, оповестить) и порядок тиков — ../../blockEntities.ts
import type { Facts } from '../../../player/feats.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import type { Container } from '../../containers.ts';
import type { LampEnv } from './beacon.ts';
import type { SeaEnv } from './conduit.ts';
import type { BloomEnv } from './sculkCatalyst.ts';
import type { GeyserEnv } from './potentSulfur.ts';
import type { HiveEnv } from './beehive.ts';
import type { Hands } from './dispenser.ts';
import type { HeartEnv } from './creakingHeart.ts';
import type { SculkEnv } from './sculk.ts';
import type { NestEnv } from './spawner.ts';
import type { TrialEnv } from './trial.ts';

export type Item = { id: string, count: number, components?: unknown };
/** предмет на земле — что нужно воронке (entity/items.ts) */
export type Ground = { item: Item, removed: boolean };
/** клетка (или вагонетка) с предметами; у двойного сундука их две */
export type Part = { x: number, y: number, z: number, k: string, size: number, box: Box, block: string };
/** used — компостер: одно окно-контейнер принимает или отдаёт один предмет (InputContainer/OutputContainer.changed) */
export type Cont = { parts: Part[], size: number, used?: boolean };
/** та, что тикает: перезарядка, в каком тике тикала, своё у вида */
export type Entry = { box: Box, cool: number, ticked: number, own: any, /** клетка */ x: number, y: number, z: number, /** каким был блок в прошлый тик и что из этого следует (null — уже не тикает): строка та же — не разбираем заново */ s?: string | null, p?: Part | null };
type R = BlockEntities;
export type Box = {
  // ─── тик ───
  /** своё состояние при появлении */ load?: (r: R, p: Part) => unknown, /** каждый тик мира; true — есть работа и в следующем */ tick?: (r: R, p: Part, s: string, h: Entry) => boolean | void, /** блока не стало (preRemoveSideEffects) */ gone?: (r: R, p: Part, own: unknown) => void, /** ждать тика стоит */ busy?: (h: Entry) => boolean, /** в этом тике делать нечего (их бывают сотни) */ idle?: (h: Entry) => boolean, /** кусок проснулся */ again?: (r: R, h: Entry) => void,
  // ─── куда и что можно (стороны — как у воронки: face — с какой стороны контейнера) ───
  slots?: (r: R, c: Cont, face: string | null) => number[] | null, /** canPlaceItem */ canPlace?: (r: R, c: Cont, slot: number, it: Item) => boolean, /** canTakeItem */ canTake?: (r: R, c: Cont, slot: number, it: Item, face: string, into?: Cont) => boolean,
  // ─── слот ───
  read?: (r: R, p: Part, slot: number) => Item | null, write?: (r: R, p: Part, slot: number, it: Item | null) => void, /** setItem: что ещё случается */ set?: (r: R, p: Part, slot: number, it: Item | null) => void,
  /** removeItem(slot, 1) — если забирают не по одному */ take?: (r: R, p: Part, slot: number, c: Cont) => void,
  /** принимает и отдаёт один предмет за раз (компостер) */ single?: boolean, /** возвращают целиком — через setItem */ whole?: boolean, /** первый предмет в пустой */ filled?: (r: R, p: Part, from: Part | undefined) => void,
  /** setItem не оповещает (воронка) */ hush?: boolean, /** не оповещает никогда (вагонетка, компостер) */ mute?: boolean,
  /** данные сменились снаружи: вставка, история, окно; hand — рукой, was — что было */ data?: (r: R, p: Part, s: string, props: Record<string, string>, hand?: { was?: Container }) => void,
};
export const D: Record<string, [number, number, number]> = { down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] };
export const OPP: Record<string, string> = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };
export const K = (x: number, y: number, z: number) => `${x},${y},${z}`;
export const base = (id: string) => id.replace(/^minecraft:/, '');
export const same = (a: Item, b: Item) => a.id === b.id && JSON.stringify(a.components ?? null) === JSON.stringify(b.components ?? null); // ItemStack.isSameItemSameComponents
/** свойство состояния — новое */
export const put = (s: string, prop: string, v: unknown) => s.replace(new RegExp(prop + '=\\w+'), prop + '=' + v);

/** что даёт ядро (server/core.ts) */
export type Env = {
  /** событие для достижений; near, r — если игрок не дальше */ feat?: (trigger: string, facts: Facts, near?: number[], r?: number) => void,
  /** низ мира */ min?: () => number,
  get: (x: number, y: number, z: number) => string | undefined,
  data: (k: string) => Container | undefined,
  /** записать предметы клетки (без истории правок — как тики редстоуна) */
  setData: (k: string, v: Container | null) => void,
  /** BlockEntity.setChanged → Level.updateNeighbourForOutputSignal */
  changed: (x: number, y: number, z: number) => void,
  /** проигрыватель играет (раз в секунду) или замолчал */ tune?: (x: number, y: number, z: number, on: boolean) => void,
  time: () => number,
  random: () => number,
  /** клетка занята движущимся блоком поршня (moving_piston: формы столкновения у самого блока нет) */
  moving?: (x: number, y: number, z: number) => boolean,
  /** случайное LootContext в точке (компостер): лента из записи игры */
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
  /** выбросить предмет (DefaultDispenseItemBehavior.spawnItem): из клетки x, y, z в сторону d; acc — разброс */
  spawnItem: (x: number, y: number, z: number, d: number[], it: Item, acc?: number) => void,
  /** высыпать предмет в клетке (Containers.dropItemStack): готовое с костра */ spill?: (x: number, y: number, z: number, it: Item) => void,
  /** звук блока (LevelEvent 1000–1002, 1035, 1049, 1050) */ sound?: (x: number, y: number, z: number, ev: string, pitch: number) => void,
  /** выстрелил (levelEvent 2000 — дымок), куда */
  shot?: (x: number, y: number, z: number, d: number[]) => void,
  /** раздатчик с TNT: подожжённый TNT в клетке перед ним */
  spawnTnt?: (x: number, y: number, z: number) => void | false,
  /** раздатчик ставит вагонетку на рельс перед собой (MinecartDispenseItemBehavior); false — рельса нет, выбросить */
  spawnCart?: (x: number, y: number, z: number, d: number[], type: string) => boolean,
  /** раздатчик кидает пузырёк опыта (ProjectileDispenseBehavior) */
  spawnXp?: (x: number, y: number, z: number, d: number[], what?: string, components?: unknown) => void,
  /** сущности-контейнеры (вагонетка с воронкой) в коробке [x0, y0, z0, x1, y1, z1]; их предметы — data('cart:' + id) */
  carts?: (b: number[]) => { id: number, type: string }[],
  /** запланировать тик блока (компостер на 7 — через 20 тиков станет 8) */
  schedule: (x: number, y: number, z: number, delay: number) => void,
  /** поставить блок флагом 2: соседи не узнают, формы — да (наблюдатель видит) */
  quiet: (x: number, y: number, z: number, s: string) => void,
  /** датчик дневного света: измерить */ measure?: (x: number, y: number, z: number) => void, /** катализатор скалка */ bloom?: BloomEnv, /** гейзер и газ */ geyser?: GeyserEnv, /** маяк */ lamp?: LampEnv, /** морской источник */ sea?: SeaEnv,
  /** улей: пчёлы вылетают */ hive?: HiveEnv, /** сердце скрипуна */ heart?: HeartEnv, /** раздатчик кормит серный куб в клетке блоком: true — взял */ cube?: (x: number, y: number, z: number, id: string) => boolean, /** раздатчик ножницами или бутылкой по улью: true — был мёд */ harvest?: (x: number, y: number, z: number, item: string) => boolean,
  /** рассадник */ nest?: NestEnv, /** рассадник испытаний и хранилище */ trial?: TrialEnv, /** датчики и крикуны скалка */ sculk?: SculkEnv,
  /** раздатчик: мобы, огонь, броня */ hands?: Hands,
  /** костная мука по клетке (BoneMealItem.growCrop): получилось ли */
  bonemeal: (x: number, y: number, z: number) => boolean,
};

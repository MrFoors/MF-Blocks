// Язык между редактором (клиентом) и ядром (src/server). Ядро — «встроенный сервер», как в самом Minecraft:
// в одиночном редакторе — в фоновом потоке браузера (Web Worker), позже — в облаке для общего мира (тот же код, Node).
// Сообщения — только данные (строки, числа, массивы, объекты): их можно передать в поток (postMessage) и по сети (JSON).
// Ни three.js, ни DOM: это правило папки server (tests/layers.test.ts).
//
// Кто что знает:
//   ядро    — мир (блоки, данные блоков, сущности), история отмены каждого игрока, вода и лава, редстоун, опора, падение, огонь;
//   клиент  — копия мира для рисования (её меняют только ответы ядра), модели и текстуры, анимация падения, интерфейс.
// Клиент не меняет свою копию мира сам: шлёт действие и рисует то, что ответило ядро. Так у всех игроков общего мира — одно и то же.
//
// Порядок: ядро отвечает на действия в том порядке, в каком они пришли; тики (вода, редстоун) идут между действиями, 20 в секунду.
import type { Done, Order } from './order.ts';
import type { Guest } from './passage.ts';
import type { Facts } from '../core/player/feats.ts';
import type { RuleSet } from '../core/world/rules.ts';
import type { Dir } from '../core/world/block/block.ts';
import type { Banner } from '../core/world/banner.ts';
import type { Chart, Flag } from '../core/world/charts.ts';
import type { Tell } from '../core/player/sleep.ts';
import type { Sent } from '../core/world/light.ts';
import type { Leash } from '../core/entity/leash.ts';
import type { Level } from '../core/world/level.ts';
import type { Redstone } from '../core/world/redstone.ts';
import type { Area, Dump, Zone } from '../core/world/world.ts';
import type { Mob } from '../core/structure/site.ts';
import type { Clock, Mark, Sky } from '../core/world/day.ts';
import type { Skies } from '../core/world/skies.ts';
import type { Variant } from '../core/world/entities.ts';

/** клетка «x,y,z» → состояние блока «minecraft:oak_stairs[facing=east,…]» или null (пусто) */
export type Cell = [key: string, state: string | null];
/** шаг истории: [ключ, было, стало]. Ключ — «x,y,z» (блок), «e:<id>» (сущность, JSON), «b:x,y,z» (данные блока, JSON) */
export type Change = [key: string, before: string | null, after: string | null];

/** что игрок может включить для своего мира (переключатели ядра; по умолчанию — как сейчас в настройках) */
export type Rules = {
  flow: boolean,     // вода и лава текут
  fire: boolean,     // огонь горит и перекидывается
  gravity: boolean,  // песок, гравий, бетонный порошок, наковальни падают
  redstone: boolean, // редстоун работает
  game?: RuleSet,    // правила игры одиночного мира — только изменённые (core/world/rules.ts)
  dragon?: boolean,  // дракон ломает блоки (правило игры mobGriefing — только для него; по умолчанию выкл)
  weather?: boolean, /** гроза: молнии, темнее */ storm?: boolean, /** погода меняется сама; weather и storm тогда не нужны */ turns?: boolean,
  cycle?: boolean,   // время суток идёт (правило игры advance_time; по умолчанию да)
  drops?: boolean,   // сломанные блоки роняют добычу (правило игры doTileDrops; в редакторе по умолчанию выкл — кисть не засыпает мир предметами) // осадки: в холодных биомах копится снег (лёд намерзает и без них)
  grow?: number,     // рост растений: случайных тиков на кусок 16³ за тик (правило игры randomTickSpeed, обычно 3); 0 — не растут
};

/** спящий кусок бесконечного мира */
export type Nap = { red?: ReturnType<Redstone['save']>, ticks?: ReturnType<Level['saveTicks']> };
/** всё, что шло в мире в момент сохранения: продолжится после перезахода, как в игре */
export type Live = {
  /** живые сущности: вагонетки, предметы на земле, TNT, падающие блоки, стрелы, опыт */ sim: unknown[],
  /** редстоун: запланированные тики, поршни в пути… (Redstone.save) */ red: ReturnType<Redstone['save']>,
  /** часы мира (core/world/day.ts) */ day?: Clock, /** погода, если меняется сама */ skies?: Skies,
  /** предупреждения крикунов (WardenSpawnTracker) */ hunt?: { since: number, level: number, cool: number },
  /** тики блоков и жидкостей: вода, лава, огонь (Level.saveTicks) */ ticks: ReturnType<Level['saveTicks']>,
  /** бесконечный мир: что было запланировано в спящих кусках; кусок есть в списке — игрок в нём уже бывал */ naps?: [number, Nap][], /** сколько тиков игрок не спал; торговец: сколько до прихода и шанс (entity/special.ts) */ rest?: number, trader?: [number, number], /** набеги (entity/raid.ts) */ raids?: RaidSave[],
  /** кто ждёт у портала: пришёл сюда, ушёл отсюда (passage.ts) */ guests?: Guest[], gone?: Guest[], seen?: number, /** ход боя с драконом Края */ dragon?: Fight,
  /** листва в этом мире уже считалась (world/leaves.ts, keepLeaves) */ leaves?: boolean };

// ─── клиент → ядро ───────────────────────────────────────────────────────
import type { Dim } from '../core/worldgen/dims.ts';
import type { Rift } from '../core/worldgen/rift.ts';
import type { Fight } from '../core/entity/monster/dragonFight.ts';
import type { Gate } from '../core/world/portal.ts';
import type { BiomeInfo } from '../core/world/biomes.ts';
import type { Item } from '../core/entity/items.ts';
import type { Stack } from '../core/world/containers.ts';
import type { Bargain, Gear, MobView, Stable } from '../core/entity/mob.ts';
import type { BarView } from '../core/entity/bossBar.ts';
import type { RaidSave } from '../core/entity/raid.ts';
import type { Noise } from '../core/world/vibrations.ts';
import type { Deal } from '../core/entity/npc/trade.ts';
/** игрок под ударом: inv — неуязвим (творческий, умер); hot — ещё неуязвим после удара силой hot (пройдёт только сильнее); shield — закрыт щитом, смотрит на yaw; eye — высота глаз; dead — умер */
export type Guard = { /** пустые места брони и второй руки (бит 0 — ботинки… 4 — рука): раздатчик оденет */ bare?: number, /** «Ледоход» на ботинках (стоит на земле, не едет) */ frost?: number, /** «Добыча» на предмете в руке */ loot?: number, /** невидим: насколько ближе надо подойти, чтобы заметить */ veil?: number, /** бежит или едет: броненосец пугается */ run?: boolean, /** попугай может сесть на плечо; пора слететь */ perch?: boolean, shed?: boolean, inv: boolean, dead?: boolean, hot?: number, shield?: number, eye: number, /** здоровье и эффекты — ведьма выбирает зелье */ hp?: number, fx?: string[], /** уровни дурного знака и знака набега (0 — нет), сколько тиков второму осталось */ omen?: number[], /** уровень «Героя деревни»: торгует дешевле, жители дарят */ hero?: number, /** в золотой броне: пиглины не трогают */ gold?: boolean, /** что в руках (без minecraft:) — мобы идут за едой */ hold?: string[], /** сложность 0…3 */ diff?: number, /** куда смотрит: поворот и наклон; в тыкве — нет (эндермены не злятся) */ look?: number[] };
export type Action =
  /** команда чата, которой нужен весь мир (server/order.ts) */
  | ({ t: 'order' } & Order)
  /** игрок «Прогулки»: коробка столкновения (x0,y0,z0,x1,y1,z1) каждый тик; null — вышел. Нить и плиты его чувствуют, как любую живую сущность */
  | { t: 'player', box: number[] | null, /** у игрока есть инвентарь: предмет с земли — через «pick» / «taken» (иначе просто исчезает) */ pick?: boolean, /** наблюдатель: мир вокруг живёт, а его самого никто не видит и не задевает */ ghost?: boolean, /** чем защищён */ guard?: Guard }
  /** ответ на «pick»: сколько из стопки не влезло в инвентарь (0 — забрал всё) */
  | { t: 'taken', id: number, left: number }
  /** табличка: нажал предметом (краска, чернила, соты) или, если есть lines, дописал в окне; from — ноги игрока, координаты игры */
  | ({ t: 'sleep' } & ({ /** лечь; home — нынешняя точка возрождения */ do: 'bed', k: string, yaw: number, home?: string } | { do: 'anchor', k: string, item: string, home?: string } | { do: 'up', yaw: number } | { /** где возродиться: кровать или якорь k */ do: 'respawn', k: string, yaw: number }))
  | /** игрок приземлился: клетка под ногами и сколько падал — грядку может вытоптать */ { t: 'land', at: number[], fall: number }
  | { t: 'sign', k: string, item: string, from: [number, number], lines?: string[] }
  /** игрок выбросил предмет (LivingEntity.createItemStackToDrop): откуда, скорость; подобрать — через 40 тиков */
  | { t: 'dropItem', pos: number[], /** нет — выпал из блока: в сторону наугад, подобрать — через 10 тиков */ v?: number[], item: { id: string, count: number, components?: unknown } }
  /** огниво / огненный шар (FlintAndSteelItem, FireChargeItem): клетка, грань (куда поставить огонь); tnt — блок ещё не «отказался» (TntBlock.useItemOn: поджечь) */
  | { t: 'ignite', k: string, face: number[], tnt: boolean }
  /** набрал дыхание дракона в бутылку: ноги игрока; облако тает на полблока */
  | { t: 'breath', pos: number[] }
  /** ведро: fill = false — набрать (источник воды/лавы, снег, вода из залитого блока); true — залить водой блок (SimpleWaterloggedBlock.placeLiquid) */
  | { t: 'bucket', k: string, fill: boolean }
  /** игрок ударил вагонетку / нажал по ней предметом (топливо в печку): номер сущности, предмет, ноги игрока */
  /** мёд из полного улья: ножницами (shears) или в бутылку (glass_bottle) */
  | { t: 'honey', k: string, item: string }
  /** нажал рукой или предметом: компостер, ягоды */
  | { t: 'brush', k: string, /** с какой стороны метёт */ side: Dir }
  | { t: 'touch', k: string, item: string, /** свойства предмета, если важны */ comps?: Record<string, unknown> }
  /** маяк: выбрал эффекты (плата уже взята) */
  | { t: 'beacon', k: string, first?: string, second?: string }
  /** яйцо призыва по блоку k с грани d */
  | { t: 'egg', type: string, k: string, d: number[], /** окрас, возраст и здоровье рыбы из ведра */ skin?: string, age?: number, hp?: number }
  /** главный остров Края: середина и число мира; stop — передумали */
  /** мобы появляются сами: зерно мира (слизневые чанки) и точка появления — рядом с ней никого */
  | { t: 'wild', seed: string, home: number[] | null, /** дальность симуляции, чанков 16×16 (5…32); нет — всё, что загружено */ range?: number }
  | { t: 'island', x: number, z: number, seed: string, stop?: boolean }
  /** кристалл Края на верх блока */
  | { t: 'crystal', k: string }
  /** подушка на верх блока: середина клетки, высота нажатия (координаты игры), куда смотрит игрок, цвет */
  | { t: 'stand', pos: number[], yaw: number } /** стойке для брони: предмет из руки (нет — снять) и куда нажал — высота от её ног */ | { t: 'gear', id: number, it?: Item, y: number }
  /** спустить лодку (what — предмет) в точку */ | { t: 'launch', pos: number[], yaw: number, what: string }
  | { t: 'cushion', pos: number[], yaw: number, color: string }
  /** нажали на моба предметом (Mob.interact) */
  | { t: 'knot', /** нажал на забор: привязать своих или отвязать */ k: string }
  | { t: 'mobUse', id: number, item: string, /** сам предмет, если важны его свойства */ it?: Item }
  /** яйцо дракона тронули: прыгает */
  | { t: 'leap', k: string }
  | { /** кафедра: открыть страницу */ t: 'page', k: string, page: number }
  /** ножницами по тыкве: куда смотрит вырезанное лицо (сторона по горизонтали) */
  | { t: 'carve', k: string, face: number[] }
  /** съел плод хоруса: переносит */
  /** карта в руке: m — взял (вся картинка), без m — убрал. Дальше ядро рисует её по столбцам каждый тик (core/world/charts.ts) */
  | { t: 'chart', id: number, m?: Chart }
  /** картой по флагу */
  | { t: 'chartFlag', id: number, k: string }
  | { t: 'chorus' }
  | { t: 'ring', /** ударил по нотному блоку, позвонил в колокол */ k: string }
  /** игрок шумнул — вибрация: шаг, приземлился, ест, открыл сундук (at — где, если не у ног) */
  | { t: 'noise', ev: Noise, at?: number[], state?: string }
  /** открыл сундук (seen) или сломал золотой блок: пиглины рядом злятся */
  | { t: 'pique', seen: boolean }
  /** окно лошади: открыть, закрыть, положить в слот или забрать */
  | { t: 'stable', id: number } & Stable
  /** окно торговли с жителем: купил, положил цену, закрыл */
  | { t: 'trade', id: number } & Bargain
  /** удар по мобу: урон, где бьющий и куда смотрит, какой удар (run — с разбега, толчок сильнее; sweep — размах, задевает соседей; charge — заряд 0…1); creative — убрать сразу (редактор) */
  | /** отбил шар гаста: куда смотрит */ { t: 'swat', id: number, v: [number, number, number] }
  | { t: 'mobHit', id: number, /** часть дракона */ limb?: number, dmg: number, pos?: number[], yaw?: number, how?: Blow, run?: boolean, charge?: number, creative?: boolean, /** чары оружия */ charms?: Record<string, number>, /** булавой с падения: сколько блоков */ smash?: number }
  | { t: 'cartHit', id: number, dmg: number, creative: boolean, /** ударил с разбега — толчок по взгляду (Player.causeExtraKnockback) */ yaw?: number, /** сила толчка (обычно .5) */ push?: number }
  | { t: 'cartUse', id: number, item: string, pos: number[] }
  /** открыли окно вагонетки с сундуком / воронкой — прислать её предметы (данные «b:cart:<номер>»; правка — тем же ключом через историю) */
  | { t: 'cartOpen', id: number }
  /** открыто окно печи (null — закрыто): ядро шлёт «furnace», когда меняется огонь или готовка */
  | { t: 'watch', k: string | null }
  /** открыт контейнер в клетке (null — закрыт): сундук-ловушка даёт сигнал, медный сундук не зеленеет */
  | { t: 'open', k: string | null }
  /** игрок садится в вагонетку (Minecart.interact), жмёт кнопки (вперёд/назад, влево +1/вправо −1, поворот в градусах), слезает (присел) — место слезания придёт «teleport» */
  | { t: 'ride', id: number, yaw: number }
  | { t: 'rideInput', fwd: number, side: number, yaw: number, /** верхом: наклон взгляда; отпустил прыжок — заряд 0…100; бежит (верблюд); зажат прыжок — вверх (счастливый гаст) */ pitch?: number, jump?: number, run?: boolean }
  | { t: 'dismount' }
  /** опыт рассыпался (игрок умер): место и сколько */
  /** Шипы на броне игрока сработали: урон тому, кто ударил последним */
  | { t: 'thorns', dmg: number[] }
  /** летит за трезубцем («Тягун»): заденет моба — ударит; ticks 0 — перестал */
  | { t: 'spin', ticks: number, charge?: number, charms?: Record<string, number> }
  | { t: 'xp', pos: number[], n: number, /** игрок умер: опыт может забрать катализатор скалка */ dead?: boolean }
  /** игрок поставил вагонетку на рельс (MinecartItem.useOn): клетка рельса и вид вагонетки */
  | { t: 'cart', k: string, what: string }
  /** игрок бросает (снежок, яйцо, пузырёк) или стреляет из лука (what = 'bow', held — тиков натяжения): ноги, высота глаз, поворот, движение за тик */
  | /** око Эндера: откуда и к чему летит */ { t: 'eye', pos: number[], to: number[] }
  | /** пустить ракету: с земли; mid — кончилась у летящего на элитрах, взрыв на месте */ { t: 'rocket', pos: number[], item?: unknown, mid?: number[] }
  | { t: 'throw', what: string, pos: number[], eye: number, yaw: number, pitch: number, move: number[], onGround: boolean, held?: number, /** трезубец — сам предмет; лук и арбалет — какая стрела */ item?: { id: string, count: number, components?: any }, /** чары лука */ charms?: Record<string, number>, /** «Бесконечность»: не подобрать */ free?: boolean }
  /** удочка (FishingRodItem.use): забросить; уже заброшена — подмотать; off — убрал из рук, поплавок пропал */
  | { t: 'rod', pos: number[], eye: number, yaw: number, pitch: number, off?: boolean, /** чары удочки */ charms?: Record<string, number> }
  /** копьё (KineticWeapon, PiercingWeapon): t — тиков с нажатия, −1 — укол с уроном dmg; move — движение игрока за тик */
  | { t: 'stab', item: string, pos: number[], eye: number, yaw: number, pitch: number, move: number[], ticks: number, dmg?: number, creative: boolean, charms?: Record<string, number> }
  /** загрузить мир целиком (новая постройка, шаблон, открыли проект). Историю — с нуля */
  | { t: 'load', /** под дном мира — бездна, а не пол редактора */ deep?: boolean, /** игрок уже видел титры */ credits?: boolean, world: Dump, bes?: [string, unknown][], ents?: unknown[], flow?: [string, number][], /** всё, что ещё шло, — как отдал ответ live */ live?: Live, /** весь мир Minecraft: сущность ждёт, пока придёт её кусок */ stream?: boolean, /** бесконечный мир: куски приходят и уходят, у края мир спит */ endless?: boolean, /** измерение */ dim?: Dim, /** число мира */ seed?: string }
  /** игрок вышел из портала другого измерения у клетки at: gate — клетка портала, что там уже есть; нет или его сломали — ядро построит новый вдоль оси */
  | { t: 'arrive', at: [number, number, number], axis: 'x' | 'z', gate?: [number, number, number], /** через портал Края */ end?: boolean }
  | /** врата Края: игрок вошёл; found — ответ на ask, null — искать не вышло */ { t: 'rift', at: number[], found?: Rift | null }
  | /** игрок уходит в другой мир: попугаи с плеч — за ним */ { t: 'depart', to: Dim, at: [number, number, number] }
  | /** ушедших записали в тот мир */ { t: 'sentOff', n: number[] }
  | /** ответ на askGate */ { t: 'gate', cell?: [number, number, number] }
  /** поставить / убрать блоки: ядро само соединит заборы и стены, сундуки в пару, уронит песок, проверит опору — одним шагом истории.
   *  raw — без пересчёта соединений (палочка отладки, «Подгонка») */
  | { t: 'edit', cells: Cell[], raw?: boolean, quiet?: boolean, /** большая постройка порциями: [её номер, какая порция (−1 — бросить и убрать поставленное), сколько всего] — все порции одним шагом истории */ part?: [number, number, number], id?: number, use?: boolean, /** игрок сломал в выживании этим предметом ('' — рукой): выпадает добыча (Block.playerDestroy); null — в творческом: выпадет только шалкер с вещами */ dig?: string | null, /** чары этого предмета */ charms?: Record<string, number>, /** что лежит в поставленном блоке (шалкер из руки): клетка → предметы; флаг с узорами — его данные */ items?: [string, Stack[] | Banner] } // id — ядро ответит ack, когда посчитало (кисть держит голограмму до него); quiet — вставка постройки без обновлений
  /** костная мука по блоку k (как BoneMealItem.growCrop): выросло — шаг истории */
  | { t: 'bonemeal', k: string }
  /** готовый шаг истории (сущности, данные блоков, вставка голограммы) — ядро добавит то, что отвалится без опоры */
  | { t: 'apply', changes: Change[], hand?: boolean } // hand — игрок положил/забрал в окне (Container.setItem), а не загрузка данных (/data, вставка)
  | /** меню паузы: мир стоит */ { t: 'pause', on: boolean }
  | { t: 'undo' } | { t: 'redo' }
  /** переставить часы вперёд, до этого времени (/time set) */
  | { t: 'time', mark: Mark }
  /** часы — ровно на столько тиков (/time set 5000, /time add) */
  | { t: 'clock', to: number }
  /** погоду выбрали, а меняется она сама (/weather) */
  | { t: 'weather', sky: Sky }
  | { /** присылать ли свет (light.ts): сразу весь, потом — что изменилось */ t: 'light', on: boolean }
  /** правила мира поменялись (настройки) */
  | { t: 'rules', rules: Rules }
  /** кусок мира подгрузился / выгрузился (весь мир Minecraft — по кускам, editor/stream.ts) */
  | { t: 'chunk', pal: string[], data: Dump['c'][number], bes?: [string, unknown][], /** новый кусок: где жидкость потечёт */ flow?: string[], /** биомы куска */ area?: Area, /** жильцы построек: родятся, когда игрок придёт сюда впервые */ mobs?: Mob[], /** зоны построек, что здесь начинаются */ zones?: [string, Zone][] } | { t: 'drop', k: number }
  /** сохранить: что ещё идёт в мире (ответ — live) */
  /** F3: присылать каждый тик — сколько занял */ | { t: 'ticks', on: boolean }
  /** замер: сколько занимали тики с прошлого раза */ | { t: 'perf', /** дальше — ещё и по видам мобов */ on?: boolean }
  | { /** text — ответить текстом (JSON): так сохраняется одиночный мир */ t: 'liveDump', text?: boolean, /** и не странице, а сразу потоку диска: под каким именем и чем закончить */ to?: [key: string, tail: string] }
  /** данные игры для ядра в фоновом потоке: свойства блоков (summary/blocks), размеры картин, формы моделей
   *  [состояние, коробки, целый ли] — клиент шлёт форму каждой модели, как только её собрал, раньше действий, которым она нужна */
  | { t: 'assets', blocks?: Record<string, { props: Record<string, string[]>, def: Record<string, string> }>, palette?: string[], dataVersion?: number,
      variants?: Variant[], shapes?: [state: string, boxes: number[][], full: boolean][], biomes?: [string, BiomeInfo][] }; // biomes — данные биомов игры (температура, цвета)

// ─── ядро → клиент ───────────────────────────────────────────────────────
export type Blow = 'crit' | 'sweep' | 'strong' | 'weak';
export type Fx = /** морской источник: клетка, работает ли, охотится ли, цель (−1 — нет) */ ['conduit', number, number, number, number, number, number] | /** булава ударила о землю: где */ ['slam', number, number, number] | /** молния вспыхнула: место, вид, первая ли вспышка */ ['bolt', number, number, number, string, number] | /** луч маяка: клетка, уровень, дальше — цвет и высота каждого куска */ ['beam', ...number[]] | /** рассадник: родил (искры); сколько ждать следующих */ ['nest' | 'nestWait', ...number[]] | ['warp', ...number[]] | ['wake' | 'splash' | 'bubble' | 'boom' | 'fizz' | 'burnout' | 'shoot' | 'fuse' | 'poof' | /** подросло от пчелы: клетка */ 'bloom' | /** порыв ветра: где и какой радиус */ 'gust' | /** крышка сундука: клетка, 1 — открыли, 0 — закрыли */ 'lid', ...number[]]
  | /** поршень повёз: клетка, где встанет, куда смотрит поршень, выдвигается ли, сам ли поршень (голова или основание), что едет */ ['slide', number, number, number, dir: string, extending: number, source: number, state: string]
  | ['hit', id: number, crit: number, hearts: number, /** искры чар */ magic: number] // удар игрока по мобу: искры крита и сердечки урона
  | ['hearts', id: number, n: number, glint: number] // сердечки вокруг моба (1 — блёстки, 2 — дым, 3 — злые тучки)
  | ['blink' | 'sparkle', ...number[]] // шалкер переместился: клетка откуда, куда; пуля разбита
  | /** врата Края: клетка; 1 — только что открылись, 0 — кто-то прошёл */ ['rift', ...number[]]
  | /** око: за ним — след портала (в воде — пузыри); разбилось; вставили в рамку */ ['eye' | 'eyeBreak' | 'socket', ...number[]]
  | /** моб ломает блок: номер моба, 0…9, −1 — убрать */ ['crack', x: number, y: number, z: number, id: number, stage: number]
  | ['sonic', x: number, y: number, z: number] | ['ripple', x: number, y: number, z: number, id: number, ticks: number, /** летит к блоку, а не к мобу */ to?: number[]] | ['shriek', x: number, y: number, z: number] // хранитель: волна звука; вибрация летит к нему
  | /** заряд скалка: сколько и на каких гранях; 0 — кончился */ ['charge', x: number, y: number, z: number, n: number, faces: string[]] | /** вспышка катализатора */ ['souls', x: number, y: number, z: number] | ['breath', x: number, y: number, z: number, r: number, /** −1 — дракон */ color: number] | ['swirl', id: number, color: number] | ['spew', x: number, y: number, z: number] | ['burst', x: number, y: number, z: number] // облако дыхания дракона, брызги его шара; искра взрыва
  | ['witch', id: number] | ['shatter', x: number, y: number, z: number, color: number, instant: number] // искры ведьмы; осколки зелья
  | ['ink', x: number, y: number, z: number, dx: number, dy: number, dz: number, glow: number, far: number] // чернила спрута
  | ['sweep', x: number, y: number, z: number] | ['shake', id: number, damage: number] // размах меча; вагонетка трясётся
  | ['sound', x: number, y: number, z: number, event: string, volume: number, pitch: number] // звук, который знает только ядро (координаты игры)
  | import('../core/entity/projectile/projectile.ts').Fx
  | /** события рассадника испытаний и хранилища (LevelEvent 3011…3021): какое, клетка, число */ ['trial', number, number, number, number, number] | /** предмет висит над кем-то и скоро сорвётся */ ['hang', number, number, number, Item, number] | /** что показывает хранилище, тянется ли к игроку */ ['vault', number, number, number, Item | null, boolean]
  | ['swept', x: number, y: number, z: number, state: string] | ['broke', x: number, y: number, z: number, state: string]; // блок сломался сам: без опоры, поршнем (LevelEvent 2001 — крошки и звук)
export type Event =
  /** ошибка в ядре (фоновый поток): показать текст, чтобы прислать разработчику */
  | { t: 'error', msg: string }
  /** темп ядра: мс между тиками (50 — успевает) */
  | { t: 'pace', ms: number }
  /** команда выполнена (server/order.ts) */
  | ({ t: 'order' } & Done)
  | { t: 'ack', id: number } // правка с этим id посчитана и отдана
  /** мир поменялся — правка, отмена, течение, редстоун, огонь. Клиент меняет свою копию и перестраивает задетые куски */
  | { t: 'cells', cells: Cell[] }
  | /** для достижений (core/player/feats.ts); entity.away — место, а не расстояние */ { t: 'feat', k: string, f: Facts }
  /** данные блоков и сущности поменялись (JSON или null) */
  | { t: 'data', changes: Cell[] }
  /** эти блоки упали: клиент показывает полёт (в мире они уже лежат) */
  /** падающие блоки (сущности): появились [id, x, y, z, состояние] — координаты игры (центр по x, z; низ по y), пропали — id */
  | { t: 'falls', add: [number, number, number, number, string][], gone: number[] }
  /** предметы на земле: появились или сдвинулись [id, x, y, z, предмет, число] (координаты игры: центр по x, z; низ по y), пропали — id */
  /** жемчуг Края упал — игрок «Прогулки» переносится (ноги), скорость 0, падение сброшено, урон 5 (как падение) */
  | { t: 'furnace', k: string, /** осталось гореть, всего гореть, готовится, всего готовить */ st: number[] }
  /** копьё наперевес кого-то задело — отдача в руке */
  /** по игроку ударило: урон (blocked — принял щит), dir — куда летел снаряд (отбрасывает), push — толчок взрывом, fire — поджигает на столько тиков */
  | { t: 'hit', src: 'lightningBolt' | 'thorns' | 'arrow' | 'trident' | 'explosion' | 'mob' | 'magic' | 'fallingAnvil' | 'fallingStalactite' | /** ветер: только толкает */ 'wind', dmg: number, blocked: boolean, /** свой заряд лопнул на этой высоте: падение ушибёт только ниже неё */ gust?: number, /** какой моб */ by?: string, /** эффект: какой, сколько тиков */ bane?: [string, number], dir?: [number, number], push?: number[], /** протаранила коза: откуда бежала (x, z) и сила толчка */ ram?: number[], fire?: number }
  | { t: 'stabbed' }
  /** налетел на моба, пока крутился; под дождём ли игрок */
  | { t: 'spun' } | { t: 'rained', on: boolean }
  /** поплавок: номер (null — его больше нет), wear — износ удочки за подмотку */
  | { t: 'hook', id: number | null, wear?: number }
  | ({ t: 'sleep' } & (Tell | { /** сейчас взорвётся кровать или якорь */ what: 'blast' }))
  /** врата Края: найди, куда ведут эти; игрок — туда; земля пришла — стань здесь */ | { t: 'rift', ask?: number[], to?: number[], pos?: number[], dmg?: number }
  /** ответ на arrive: портал, куда вышел */ | { t: 'arrived', gate: Gate | null, /** на ком приехал */ steed?: number }
  /** есть ли рядом с этой точкой портал в записях */ | { t: 'askGate', at: [number, number, number], r: number }
  /** вошёл в портал верхом или бросил туда жемчуг */ | { t: 'carried', pearl?: boolean, to: Dim, at: [number, number, number], axis: 'x' | 'z', rel: [number, number, number] }
  | { t: 'teleport', pos: number[], /** урон от падения (жемчуг — 5); слез с вагонетки — без урона */ dmg?: number, /** плод хоруса: свой звук */ fruit?: boolean }
  | { t: 'items', /** id, x, y, z, предмет, число; стрела — ещё направление (куда смотрит) */ set: [number, number, number, number, string, number, (number[] | 'thrown')?][], gone: number[] }
  /** подожжённый TNT: появился или сдвинулся [id, x, y, z, тиков до взрыва] (координаты игры), пропал (взорвался) — id */
  | { t: 'tnts', set: [number, number, number, number, number][], gone: number[] }
  /** события, которые видны частицами (координаты игры): взрыв (центр, сила, сколько клеток задето), лава зашипела, факел перегорел, раздатчик выстрелил (куда) */
  | { t: 'fx', list: Fx[] }
  /** игрок коснулся предмета на земле: влезет ли — решает его инвентарь, ответ — «taken» */
  | { /** игрок подобрал шар опыта — показать, как подлетает */ t: 'took', id: number, /** очков */ xp: number }
  | { t: 'pick', id: number, /** воткнутая стрела или трезубец, а не предмет */ shot?: boolean, item: { id: string, count: number, components?: unknown } }
  /** вагонетки: [номер, x, y, z (координаты игры), вдоль x — 1 / вдоль z — 0] */
  /** мобы: номер, место, поворот тела, головы, наклон головы, вид, красный ли, тик смерти + 1 (0 — жив), на земле ли, сколько ещё жуёт траву */
  | { t: 'mobs', set: MobView[], gone: number[] }
  | { t: 'leads', /** моб и у кого он на поводке */ list: [number, Leash['to']][] }
  /** полоски боссов, что видит игрок: новые и сменившиеся, пропавшие */
  | { t: 'boss', set: BarView[], gone: number[] }
  /** предмет подействовал на моба: накормил, постриг, подоил, покрасил, детёныш из яйца — клиент тратит предмет */
  | /** раздатчик надел на игрока */ { t: 'wear', slot: number, it: Item }
  | { t: 'mobUsed', what: 'fed' | 'shear' | 'milk' | 'dye' | 'egg' | 'lit' | 'stew' | 'sit' | 'ride' | 'fish' | 'named' | /** кисть очистила блок */ 'swept' | 'gear', id: number, /** что теперь в руке */ hand?: Item | null, /** рыба в ведре: вид, окрас, возраст, здоровье */ fish?: [string, string, number, number] }
  /** окно лошади: что на ней (ответ на open); без gear — закрыть */
  | { t: 'gear', id: number, gear?: Gear }
  /** торговля: сделки жителя, как сейчас (n — сколько покупок этого окна учтено); без shop — окно закрыть */
  | { t: 'shop', id: number, shop?: { n: number, deals: Deal[], job: string, rank: number, xp: number } }
  /** лошадь упала с всадником — и ему урон */
  | { t: 'rideFell', dmg: number }
  | { /** здоровье того, на ком игрок едет: сейчас и всего; никого — 0, 0 */ t: 'steed', hp: number, max: number }
  | { /** попугаи на плечах игрока: окрас, левое и правое */ t: 'perch', birds: string[] }
  | { /** эффект игроку без удара: милость дельфина */ t: 'effect', id: string, ticks: number, /** усилитель: 0 — первый уровень */ amp?: number, /** от маяка */ soft?: boolean }
  | { t: 'carts', set: [id: number, x: number, y: number, z: number, /** поворот и наклон, градусы */ rot: number, tilt: number, type: string, /** номер моба, который сидит, или 0 */ full: number][], gone: number[] }
  /** можно ли отменить / вернуть (кнопки) */
  | { t: 'hist', undo: number, redo: number }
  /** ядро что-то ещё считает (вода течёт, редстоун тикает) — клиенту не засыпать */
  | { t: 'busy', busy: boolean }
  /** остров Края встаёт: сколько готово, 0…1; done — центр (пусто — отменено) */
  | { t: 'island', p: number, done?: number[] }
  /** часы мира: переставили, остановили или пора свериться — между сообщениями клиент считает сам, 20 тиков в секунду */
  | { t: 'time', day: Clock }
  /** погода: что идёт или начинается; now — сразу в полную силу (мир открыли) */
  | { t: 'sky', sky: Sky, now?: boolean }
  | ({ t: 'light' } & Sent)
  /** что ещё идёт (на liveDump). Все «cells» до этого тика клиент уже получил — его копия мира и live от одного и того же момента */
  | { t: 'perf' } & Perf
  /** тики подряд: сам тик и приход земли перед ним, мс; by — что внутри */ | { t: 'ticks', ms: number[], land: number[], by: Record<string, number> }
  /** карта: поменялись точки at (новые номера — v) и флаги */
  | { t: 'chart', id: number, at: number[], v: number[], flags?: Flag[] }
  | { t: 'live', live: Live } | { t: 'liveText', text: string, to?: [key: string, tail: string] };

/** сообщение можно передать в поток и по сети: только простые данные */
export function plain(v: unknown): boolean {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(plain);
  if (typeof v === 'object') return Object.getPrototypeOf(v) === Object.prototype && Object.values(v as object).every(x => x === undefined || plain(x));
  return false;
}
/** замер ядра: тики и из чего они; land — приход и уход земли между тиками; kinds — вид моба → [сколько раз, мс] */
export type Perf = { n: number, ms: number, max: number, by: Record<string, number>, land: { n: number, ms: number, max: number }, kinds?: Record<string, [number, number]>, /** самый долгий тик: из чего он, мс (вместе с самым долгим мобом) */ worst?: Record<string, number> };

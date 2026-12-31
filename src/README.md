# Структура кода

MF-Blocks — клиент Minecraft в браузере. Одиночная игра — это редактор построек; в мультиплеере (позже) логика на сервере.
Папки разложены так, чтобы один и тот же код работал и в редакторе, и в облаке, и при игре на серверах.

```
main.ts            точка входа: запуск, сервис-воркер
style.css          стили
core/              общее для всего
  world/           мир как данные и правила игры — БЕЗ браузера и three.js:
                   world (мир кусками), blocks (состояния, установка, поворот, «нажать»), shapes (формы граней),
                   support (опора), collision, fluid (вода и лава), fire, gravity (падающие блоки), redstone (с поршнями и наблюдателем), push (как блоки ведут себя под поршнем — данные из игры), grow (рост растений: случайные тики), trees (деревья из саженцев), biomes (биомы и их цвета),
                   pots (горшки), bes (данные блок-сущностей), entities (рамки, картины)
                   gen/ — СГЕНЕРИРОВАНО из данных игры (tools/gamedata.ts ← data/game/<версия>/states.json.gz, выгружает
                   сервер игры в GitHub Actions, workflow «Данные игры»): тихие состояния (inert), поршень (push)
  entity/          сущности — БЕЗ браузера: base (физика), items, tnt, experienceOrb, вагонетки, projectile/ — снаряды, каждый в своём файле, и мобы:
                   mobs (тик, урон, добыча — общее), mob (что умеет вид), body (движение), kinds (список видов),
                   animal/ и monster/ — каждый вид в своём файле (числа, добыча, цели, стрижка…),
                   ai/ — brain (цели, путь, взгляд), path, anger; ai/goal/ — общие цели: move, look, animal, target, attack, owner
  player/          игрок — БЕЗ браузера: physics (ходьба, как в игре), life (здоровье, урон, воздух),
                   inventory (инвентарь и правила слотов окон: взять, перекинуть, крафт)
  assets/          ресурсы игры: mc (модели и текстуры → three.js, вкладки, иконки), ctm, packs (ресурспаки),
                   tabs (вкладки творческого), mips, png, zip
render/            рисование: scene, chunks (сборка кусков), texarr (массивы текстур), anim (анимации текстур),
                   bubbles (частицы), ents (сущности), icons, prof (замер),
                   ground (общие буферы земли: участок 4×4 куска × материал — одна сетка; место детали — slot; сетка куска в chunks.ts — только на процессоре), cull (что видно; order пишет номера вершин, compose собирает кадр);
                   mobs (движение и кадры мобов); mob/flock (детали всех видимых мобов — общими сетками: новая деталь попадает туда сама, если непрозрачная и без своего шейдера); lids (крышки сундуков и шалкеров, раскрытая бочка); mob/ — view, pose (общие позы), skins, flame, kinds и animal/, monster/ — как выглядит каждый вид;
                   player (модель и руки игрока); item/ — как предмет держат, когда им заняты (натянут лук, закрыт щит…)
client/            оболочка: boot, start, state (общее состояние), text (переводы), input, save, walk (прогулка),
                   item/ — что делает каждый предмет в руке (лук, ведро, еда…: свой файл), inv (инвентарь игрока и хотбар), ui/ (хотбар, inventory — творческое окно, book — книга рецептов, ownwin — свой инвентарь и
                   верстак, slots — щелчки по слотам, container — окна контейнеров, настройки, проекты, solo — вход в одиночный мир, импорт/экспорт, ориентация, «Назад»). Одиночный мир открывается адресом ?world=номер, его записи — отдельно (state.ts: SOLO); бесконечный: куски вокруг игрока и запись правок — tiles, создание в потоке — tileWorker, толща в нескольких — landWorker, сама генерация — core/worldgen/endless, биомы — climate (таблица — climateTable), поверхность по правилам игры — surface
                   title — главное меню (без адреса; ?edit — редактор, ?world=номер — мир): без ядра и видеокарты, логотип и пейзаж рисует titleArt; worlds — список миров и переходы между меню, миром и редактором (goTo);
                   loading — экран загрузки мира: полоса и карта чанков (tiles.ts и tileWorker.ts сообщают, что готово); показывается до загрузки приложения, поэтому лёгкий
                   ui/options — экран настроек, как в Minecraft: страницы, кнопки, ползунки, ресурспаки; один на меню и игру, а что меняется — решает хозяин (title.ts, ui/settings.ts); ui/grid — экран в точках интерфейса без дробей (иначе рамки мылятся); ui/saves — выбор, создание и правка мира; commands — команды чата (слова и подсказки — core/player/commands.ts); правила игры — core/world/rules.ts (LIVE — какие уже действуют), вкладка «Мир» — core/world/opts.ts (CAN — что умеет генерация); ui/rows — строки настроек, ui/dark — картинки окон и их тёмный вид, render/gfx — сами настройки: общие для меню и игры, поэтому без отрисовки
editor/            редактор: edit (правка, отмена, течение и редстоун по тикам), tools, selection, ruler, hold,
                   brush (кисти), tinker (подгонка), images (картинки-образцы), templates и terrain (шаблоны мира),
                   stream (весь мир Minecraft кусками), runner (мини-игра на загрузке)
formats/           файлы: nbt (.schem, .litematic, .nbt, .schematic), export, anvil (мир Minecraft .mca) и потоки чтения
server/            позже: своё ядро редактора (не сервер Minecraft) — в браузере (поток) или в облаке (Node)
net/sync/          позже: совместная стройка через облако
net/mc/            позже: протокол серверов Minecraft Java
play/              позже: игра на серверах (HUD, чат, мобы — то, чего нет в редакторе)
account/           позже: аккаунты MF-Blocks и вход через Microsoft
```

## Новый моб

1. `core/entity/animal/` или `monster/` — файл вида, строчка в `core/entity/kinds.ts`. Цели — из `ai/goal/`; своё состояние — `state()`.
   Сверка: `node tools/dev/scene-diff.ts mob-<сцена> 5` — где впервые разошлось с записью; модели — `python3 tools/dev/mob-models.py vex#main=vex`.
2. `render/mob/animal/` или `monster/` — слои, поза, своя анимация, строчка в `render/mob/kinds.ts`. Анимация по кадрам (в игре — `client/animation/definitions`) — `tools/anims.py` и `play()` из `render/mob/anim.ts`.
3. Сцена `tests/scenes/mob-*.json`, запись игры (Actions «Данные игры»), сверка тик в тик. Общие файлы (`mobs`, `brain`) менять, только если правило общее.
4. Моб с умом-памятью (Brain игры: житель) — вместо целей план занятий: `core/entity/npc/villager.ts` (образец), ум — `ai/mind.ts`, поведения — `ai/behavior/`, датчики — `ai/sensor.ts`, места деревни — `ai/poi.ts`.
5. Торговля: сделки — `core/entity/npc/trade.ts` (данные — `gen/trades.ts`), житель — `ai/behavior/trade.ts`, слоты окна — `core/player/merchant.ts`, окно — `client/ui/trade.ts`.
Табличка: правила, текст из файлов и обратно — `core/world/sign.ts`, окно — `client/ui/sign.ts`, картинки текста (все одним вызовом) — `render/signs.ts`.
Маяк: луч, пирамида, раздача — `core/world/block/entity/beacon.ts`, окно — `client/ui/beacon.ts`, лучи (все двумя вызовами) — `render/beams.ts`.
Кровать, сон и якорь возрождения: правила места и где встать — `core/world/bed.ts`, сам сон — `core/player/sleep.ts`, экран сна и точка возрождения (`mfb-bed`, своя у каждого мира) — `client/bed.ts`.
6. Босс: крючок `bar` у вида (имя, цвет, доля здоровья, `dark` — мир темнеет, `fog` — туман ближе) — полоску вверху экрана ядро и клиент покажут сами (`core/entity/bossBar.ts`, `client/ui/bossBar.ts`).
7. Рассадник: `core/world/block/entity/spawner.ts`; где кто может появиться — `core/entity/spawnRules.ts` (новый моб — строчка туда), моб внутри — `render/nest.ts`.
   Рассадник испытаний и хранилище: `core/world/block/entity/trialSpawner.ts` и `vault.ts`, общее (настройки, таблицы, что даёт ядро) — `trial.ts`, данные — `gen/trials.ts` (из `tools/trials.ts`), предметы и частицы — `render/trial.ts`. Сверка — сцены `trial-*`, `vault`, `tests/trial.test.ts`.
8. Мобы появляются сами (только одиночный мир): `core/entity/natural.ts` — кто, где, пределы, стада нового куска; что вокруг — `wildEnv()` в `server/core.ts`; исчезают вдали — `Mobs.fade`. Не должен исчезать — `e.keep = true`. Кто где живёт — из данных биомов (`BiomeInfo.mobs`). Сверка — `tests/natural.test.ts`. Особые появления (фантомы за бессонницу, патрули, кошки деревни, осада зомби) — `core/entity/special.ts`; патруль идёт — `ai/goal/patrol.ts`. Набеги — `core/entity/raid.ts` (волны, полоска, знаки), что делают разбойники — `ai/goal/raid.ts`, жители — `ai/behavior/raid.ts`, колокол — `core/world/block/entity/bell.ts`.
9. Броня и оружие монстров: `core/entity/equip.ts` — кто с чем появляется, что поднимает и роняет; на мобе — `worn` (ботинки…шлем), `tool`, `picks`, `sure`; рисует `render/mob/gear.ts`. Сложность местности — `harsh`. Сверка — `tests/equip.test.ts` и сцены `mob-gear-*`.
Дождь, снег и смена погоды: когда идёт — `core/world/skies.ts` (часы погоды — `core.skies`, что сейчас — `sky()` в `server/core.ts`); что падает в клетке — `fallsIn` в `core/world/weather.ts`, идёт ли дождь прямо здесь — `rainsAt` в `server/core.ts`; сила на экране — `client/weather.ts`, капли, снег, брызги и шум — `render/rain.ts`.
Гроза и молния: сама молния, медь — `core/entity/lightning.ts`; куда бьёт и кого — `thunder`, `thunderHit` в `server/core.ts`; громоотвод — `core/world/block/lightningRod.ts`; что с мобом — крючок `zapped` у вида; вид и гром — `render/lightning.ts`. Погода — настройка `weather` (`storm` — гроза). Сверка — `bolt-*`, `tests/lightning.test.ts`.
10. Моб верхом на мобе: `Mobs.mount`, `ride`, `getDown` (`mobs.ts`), `aboard` — на ком, `crew` — кто на нём (те же поля, что у лодок). Первый седок правит: его цели хода идут в ум того, на ком он сидит (`Brain.steed`), а у того они молчат (`driven`). Высота седла — `carries` или `seat`. Сверка — `mob-jockey-*`, `tests/jockey.test.ts`.

Карта: картинка и метки — `core/world/charts.ts` (рисует ядро, `survey` в `server/core.ts`), хранение и номера — `client/charts.ts`, вид в руках и рамке — `render/item/chart.ts`, стол картографа — `core/player/cartography.ts` и `client/ui/cartography.ts`.
Точило — `core/player/grindstone.ts`, ткацкий станок — `core/player/loom.ts` (окна — `client/ui`). Узоры флага: данные — `core/world/banner.ts`, картинка — `flagTex` в `mc.ts`, на блоке — `render/flags.ts` (все — одной командой). Своей `onBeforeCompile` у материала нужен и свой `customProgramCacheKey`: общий ключ — `lit`.
Кузнечный стол: рецепты — `SMITH` в `gen/items.ts`, что выйдет и слоты — `core/player/smithing.ts`, окно — `client/ui/smith.ts`. Отделка брони: слой поверх — `render/armor.ts`, перекраска палитрой — `paletted` в `mc.ts`, значок — вариант «#tматериал».
Камнерез: рецепты — `CUT` в `gen/items.ts`, слоты — `core/player/cutter.ts`, окно — `client/ui/cutter.ts`. Нажать рукой на блок без окна (компостер, ягоды, котёл) — `core/world/touch.ts`; правила котла — `core/world/cauldron.ts`, капли и рост капельника — `core/world/drip.ts`. Костёр: готовка — `core/world/block/entity/campfire.ts`, еда на нём — `render/roast.ts`.
Мешок: вес и что влезет — `core/world/bundle.ts`, щелчки — `Menu.click` в `core/player/inventory.ts`, подсказка — `client/ui/inventory.ts`. Книга: страницы и подпись — `core/world/pages.ts`, окно — `client/ui/pages.ts`.
Кисть: `core/world/block/brushable.ts`, находка в блоке — `render/finds.ts`. Стойка для брони: `core/entity/decoration/armorStand.ts`, вид — `render/mob/decoration/armorStand.ts`; броня на любой модели — `wearer` в `render/armor.ts`. Лодки и плоты: `core/entity/vehicle/boat.ts` (среди мобов, `boat` в `Kind`), вид — `render/mob/vehicle/boat.ts`; кто сидит — `crew` у лодки, `aboard` у моба, их ведёт она сама; в лодки упираются все — `MOVING.hulls`. Компас и часы: `client/item/compass.ts`, стрелка (кадры-модели) — `render/item/needle.ts`. Стрелы с эффектом и спектральные: `ammo` у стрелы (`core/entity/projectile/arrow.ts`), контур свечения — `render/mob/glow.ts`.
Фейерверк: полёт и урон — `core/entity/projectile/fireworkRocket.ts`, взрыв — `render/fireworks.ts`. Элитры: полёт — `Walker.glide` в `core/player/physics.ts`, износ, ракета и ветер — `client/item/elytra.ts`.

## Новая структура игры (`core/structure`, план — `docs/structures.md`)

1. Файл постройки в `core/structure/` (образец — `swampHut.ts`) и строчка в `list.ts`: шаг и место в очереди — из `data/game/26.3/structures/_order.json`.
2. Сцены в `tests/structures` (каждый поворот, ступеньки, вода), Actions «Структуры» запишет, как её ставит игра: части, суммы слоёв, сундуки, мобы.
3. Сверка — `tests/structures.test.ts`. Файлы игры и полные записи в репозиторий не кладём.
4. Из частей-пазла (аванпост, деревня…) — своего файла не нужно: строчка с `jigsaw()` и списками шаблонов и наборов. Новый обработчик или вид части — в `jigsaw.ts`.
5. Название, место в списке и картинка — в `editor/structures.ts` (`PLACES`). Общее: `site` — мир под постройкой, `land` — подравнивание, `raise` — одна правка с зоной и жильцами.

**День и небо** — `core/world/day.ts`: по часам мира — солнце, луна, цвета, темно ли и что делают мобы (числа игры, сверка — `tests/day.test.ts`). Часы идут в ядре (`core.day`),
картинка — `render/sky.ts`, часы на экране — `client/day.ts`. Ночь в тестах: `core.day.t = 18000`.

**Только видимое** — `core/world/sight.ts`: какие клетки 16×8×16 видны от камеры (обход через неглухие блоки, проверка лучами — `tests/sight.test.ts`); `render/cull.ts`: видимые клетки — в начало
Глубина — потом: клетки глубже 24 блоков под землёй поток сначала не собирает, а узнаёт только, сквозь что в них видно (`mesh.ts`, `seeOf`); грани — когда покажутся или игрок подойдёт (`chunks.ts`, `deepOf`, `wakeCells`, `burrow`). Новый вид материала у моба или вещи — образец в `render/warm.ts`, иначе первая встреча с ним — рывок.
сетки куска, рисуются только они, лишних вызовов нет. Грани, повёрнутые от камеры, — тоже мимо: в клетке они разложены по сторонам. Новая сетка куска должна знать свои клетки и стороны (`partOf`, `order`). Карта тени рисует всё. Трава, цветы и веточки листвы вдали тают, а растаявшие не рисуются, — `render/thin.ts`. Все блоки без объёма (растения, факелы, рельсы, провод) — в общей сетке куска, одна команда на кусок (`chunks.ts`, `stampOf`); копиями модели рисуются только объёмные не кубы (ступеньки, заборы). Листва: граней внутри кроны нет, вдали и там, где за гранью ещё листва, прорези закрашены (второй слой картинки — `texarr.ts`, `leafLayer`); своя пышная — `render/lush.ts`. Для замера — `cullOff`.

**Что тормозит** — `render/deep.ts`: тап по счётчику FPS в одиночном мире. Новая работа в кадре — `took('имя', t0)` (`prof.ts`) или `tag` у `frameHooks`; новая группа картинок в сцене — `name` и строка в `parts()`.

**Главный остров Края** — отдельно, он в миллион блоков: `endTerrain.ts` (земля по шуму игры) и `endIsland.ts` (столбы, портал, врата), ставит его ядро слоями — `server/end.ts`
(ключ истории `l:кусок x,кусок z,y`), кнопка — `editor/endIsland.ts`. Бой — `core/entity/monster/dragonFight.ts`: хранится в зоне острова вместе с центром, поэтому остров можно
перенести в свой мир, не меняя бой. Сверка — `tests/end.test.ts` (суммы слоёв из игры) и сцены `mob-dragon-fight-*`.

## Генерация мира: украшения под землёй

`src/core/worldgen/` (план и стык — `docs/worldgen.md`). `features.ts` — расстановка и список от биомов: новый вид украшения — свой файл с `place()` и строчка в `KINDS`; `ore.ts` — руды и породы; `geode.ts` — жеоды; `vein.ts` — рудные жилы (ставятся с материалом); `dungeon.ts` — подземелья;
`zoom.ts` — размытые границы биомов; `random.ts` — быстрое случайное. Порядок номеров — `gen/order.ts`, делает `node tools/worldgen.ts` из записи игры. `places.ts` — где в мире постройки, `built.ts` — постройка по чанкам, `beard.ts` — земля под ней; сами постройки — `core/structure`. Новая — в `KINDS` (`structure/list.ts`) и её набор в `SETS` (`places.ts`).
`carver.ts` — туннели и каньоны: карта вырезанного у чанка (`Carvers.mask`), клетки в порядке `Chunk.ids`; чем их заполнить, решает расчёт воды.
Сверка — `tests/worldgen-*.test.ts` (общее — `worldgenData.ts`): сцена в `tests/worldgen` (земля слоями, какие чанки украсить), Actions «Генерация мира» запишет суммы, самих блоков в записи нет.

## Новый блок

1. `core/world/block/` — файл блока: крючки из `block.ts` (`signal`, `changed` — сосед сменился, `tick`, `event`, `shaped`, `placed`, `removed`, `clicked`…), строчка в `list.ts`.
   Общее — сигнал, порядок оповещений, очередь тиков — в `core/world/redstone.ts`.
2. С предметами внутри (воронка, печь, стойка…) — ещё файл в `core/world/block/entity/`: крючки из `box.ts` (`tick`, `slots`, `canPlace`, `canTake`, `set`…), строчка в `entity/list.ts`.
   Общие правила контейнеров и порядок тиков — `core/world/blockEntities.ts`.
3. Вода, огонь, рост, опора — правила сразу для многих блоков, лежат по темам: `fluid`, `fire`, `grow`, `support`.
4. Сцена `tests/scenes/*.json`, запись игры, сверка тик в тик.

## Новый предмет

1. `client/item/` — файл предмета: крючки из `item.ts` (`use` — нажал, `hold`/`release` — держит, `place` — тап в редакторе, `tick`, `thrust`…), строчка в `items.ts`.
2. Особая поза или модель, пока предметом заняты, — `render/item/`, строчка в `poses.ts`.
3. Полёт снаряда, поплавок и всё, что считается в мире, — в ядре (`core/entity/`), со сценой из игры.

## Новый снаряд

1. `core/entity/projectile/` — свой файл. Брошенное рукой (летит по дуге, кончается от первого попадания) — числа и `hit`, образец `snowball.ts`, `experienceBottle.ts`, строчка в `throwable.ts`.
2. Летит иначе (огненный шар, плевок) — свой тик, образец `arrow.ts`, строчка в `projectiles.ts`. Общее — попадания, хозяин, огонь и вода — в `projectile.ts`.

## Правила

- `core/world`, `core/player` и `server` не берут three.js, DOM (`document`, `window`, `localStorage`) и код из
  `render`, `client`, `editor`, `core/assets`. Их запускают без браузера — в облаке и в отдельном потоке. Проверка: `tests/layers.test.ts`.
- Формы блоков правила мира получают через `setModels` (`core/world/shapes.ts`): модели собирает `core/assets/mc.ts`.
- `core/assets/mc.ts` отдаёт и всё из `core/world/blocks|shapes|support`, поэтому код интерфейса может брать всё из `mc`.
- `server/` нужен только редактору; `net/` и `play/` — только для игры на серверах.
- Поведение блоков, физики, жидкостей — как в Minecraft Java, по коду игры (приватный репозиторий `MrFoors/mc-source`,
  ветка = версия): переносим правила и числа, а не код построчно.
- Разделы интерфейса выполняются по цепочке: первая строка файла в `client/`, `render/`, `editor/` подключает предыдущий раздел,
  поэтому порядок загрузки тот же, что был, когда всё лежало в одном `main.ts`. Новый раздел — вставить в цепочку.
  Переменные, которые меняют из разных файлов, лежат в `st` (`client/state.ts`).

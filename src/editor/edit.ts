import type { Rift } from '../core/worldgen/rift.ts';
import { took, beat } from '../render/prof.ts';
import type { Dir } from '../core/world/block/block.ts';
import type { Sent } from '../core/world/light.ts';
import '../render/scene.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import type { BarView } from '../core/entity/bossBar.ts';
import type { Item } from '../core/entity/items.ts';
import type { Stack } from '../core/world/containers.ts';
import * as mc from '../core/assets/mc.ts';
import { BIOMES } from '../core/world/biomes.ts';
import { decays, keepLeaves } from '../core/world/leaves.ts';
import type { Facts } from '../core/player/feats.ts';
import { type Area, World, type Zone } from '../core/world/world.ts';
import type { Mob } from '../core/structure/site.ts';
import type { Gate } from '../core/world/portal.ts';
import { SOLO, st, store, type Dim } from '../client/state.ts';
import { dirty, stale } from '../render/chunks.ts';
import { toast, ui } from './tools.ts';
import * as THREE from 'three';
import { scene, wake, gfx } from '../render/scene.ts';
import { rule } from '../render/gfx.ts';
import { free } from '../core/world/gravity.ts';
import { collisionOf } from '../core/world/collision.ts';
import { dumpEnts, setDrops, setEnt, takeDrop, vmap } from '../render/ents.ts';
import { bes, cellListeners, getBe, setBe, type BlockData } from '../core/world/bes.ts';
import type { Ent } from '../core/world/entities.ts';
import { Core, SIDES } from '../server/core.ts';
import { isL, patch } from '../server/end.ts';
import { MARKS, type Clock, type Mark, type Sky } from '../core/world/day.ts';
import { makeEnv } from '../server/env.ts';
import { fromBar, nameOf, own, pinv, toBar } from '../client/inv.ts';
import { item } from '../client/stats.ts';
import type { It } from '../core/player/inventory.ts';
import type { Banner } from '../core/world/banner.ts';
import type { Chart } from '../core/world/charts.ts';
import type { Action, Blow, Cell, Change, Event, Fx, Guard, Live, Perf } from '../server/protocol.ts';
import type { Bargain, Gear, Stable } from '../core/entity/mob.ts';
import { hush, loopSound, play, playDisc, sound, stopDisc, stopLoop, tri } from '../client/sound.ts';
import { discSound, stateSound } from '../client/stateSound.ts';
import { sparks } from '../render/mob/view.ts';
import { setMobs, hold } from '../render/mobs.ts';
import type { Put } from '../render/shades.ts';
import { setLeads } from '../render/mob/leash.ts';

// ─── КОПИЯ МИРА ДЛЯ КАРТИНКИ ─────────────────────────────────────────────
// Мир, историю и правила игры считает ядро (src/server/core.ts — «встроенный сервер», как в Minecraft). Здесь — его копия для рисования:
// куски 64×64 (world.ts), после правки пересобираются только задетые. Меняют её только ответы ядра (onEvent) и анимация падения
export const world = new World(); // "x,y,z" -> "minecraft:oak_stairs[facing=east,...]"
export const K = (x,y,z) => x+','+y+','+z;
export const P = k => k.split(',').map(Number);
 // rep — режим «Заменить» вместе с другими инструментами


// модели блоков хотбара — заранее (warm запоминает): первая постановка сразу, без ожидания загрузки модели
export function saveBar() { fromBar(); st.cur = st.hotbar[st.slot]; for (const n of st.hotbar) { const b = mc.blockOf(n); if (b && !warmed.has(b)) { warmed.add(b); mc.warm(b); } } ui(); }
const warmed = new Set<string>();
export function choose(n) {
  if (own.survival) { const i = pinv.items.findIndex((it, j) => j < 36 && it && nameOf(it) === n); if (i < 0) return; // выживание: только то, что есть (Inventory.pickSlot — из рюкзака меняется со слотом хотбара)
    if (i < 9) st.slot = i; else { const e = [...Array(9).keys()].map(j => (st.slot + j) % 9).find(j => !pinv.items[j]) ?? st.slot; [pinv.items[e], pinv.items[i]] = [pinv.items[i], pinv.items[e]]; st.slot = e; } return toBar(); }
  const i = st.hotbar.indexOf(n); if (i >= 0) st.slot = i; else st.hotbar[st.slot] = n; saveBar(); }


// ─── ЯДРО ────────────────────────────────────────────────────────────────
// Ядро (src/server/core.ts) — в фоновом потоке браузера (server/worker.ts): правки, вода, редстоун, тики не мешают рисовать.
// Нет потоков (или ?core=main в адресе — для проверки) — в этом же потоке. Говорим с ним только сообщениями (protocol.ts)
const inThread = typeof Worker === 'undefined' || /[?&]core=main\b/.test(location.search);
let worker: Worker | null = null;
if (!inThread) try { worker = new Worker(new URL('../server/worker.ts', import.meta.url), { type: 'module' }); worker.onmessage = e => { const t = performance.now(); onEvent(e.data); took('вести от ядра', t); }; worker.onerror = e => console.error('ядро', e); } catch (e) { console.error(e); worker = null; }
/** ядро в этом же потоке (без фонового — нет потоков или ?core=main) */
export const core: Core | null = worker ? null : new Core(makeEnv(s => mc.READY.get(s), () => mc.READY, vmap), e => onEvent(e));
// данные игры — ядру в фоновом потоке: свойства блоков, размеры картин и форма каждой модели, как только её собрали (до действий)
let sentBlocks: unknown = null, sentVar: unknown = null, sentBio = 0, shapeQ: [string, number[][], boolean][] = [];
if (worker) { mc.readyHook.fn = (st, t) => shapeQ.push([st, t?.boxes || [], !!t?.full]); for (const [k, t] of mc.READY as Map<string, any>) shapeQ.push([k, t?.boxes || [], !!t?.full]); }
function flushAssets() {
  if (!worker) return;
  const a: Extract<Action, { t: 'assets' }> = { t: 'assets' };
  if (mc.BLOCKS !== sentBlocks && Object.keys(mc.BLOCKS).length) { sentBlocks = mc.BLOCKS; a.blocks = mc.BLOCKS; a.palette = mc.PALETTE; a.dataVersion = mc.DATA_VERSION; }
  if (mc.PAINTINGS && mc.PAINTINGS !== sentVar) { sentVar = mc.PAINTINGS; a.variants = mc.PAINTINGS; }
  if (shapeQ.length) { a.shapes = shapeQ; shapeQ = []; }
  if (BIOMES.size !== sentBio) { sentBio = BIOMES.size; a.biomes = [...BIOMES]; } // биомы: холодный ли (лёд, снег)
  if (a.blocks || a.variants || a.shapes || a.biomes) worker.postMessage(a);
}
if (worker) setInterval(flushAssets, 250);
const post = (a: Action) => { flushAssets(); if (worker) worker.postMessage(a); else core!.handle(a); };
/** сколько раз что-то попросили у ядра (кроме того, что шлётся каждый тик) — по нему видно, сработал ли предмет в руке */
export let asks = 0;
const send = (a: Action) => { if (!/^(player|stab|rideInput|noise)$/.test(a.t)) asks++; if (!/^(player|stab|rideInput|noise|breath|touch|land|chunk|drop|load|light|liveDump|perf|pause|watch|page|wild)$/.test(a.t)) simHooks.own(); syncRules(a); post(a); };
/** игрок «Прогулки» → ядро (коробка столкновения; null — вышел) */
/** события ядра для «Прогулки» (её модуль подключает обработчик) */
export const coreHooks: { // по одному в строке — чаты дописывают сюда одновременно
  arrived?: (g: Gate, steed?: number) => void,
  /** клетки вот-вот сменятся */ swap?: (cells: Cell[]) => void, /** случилось то, за что дают достижения */ feat?: (trigger: string, facts: Facts) => void,
  /** портал рядом с точкой — в записях мира */ askGate?: (at: [number, number, number], r: number) => void,
  /** врата Края */ rift?: (e: Extract<Event, { t: 'rift' }>) => void,
  /** вошёл в портал верхом */ carried?: (e: Extract<Event, { t: 'carried' }>) => void,
  chart?: (e: Extract<Event, { t: 'chart' }>) => void,
  /** мир или кусок загружен */ loaded?: () => void,
  /** кровать и якорь возрождения (client/bed.ts) */ sleep?: (e: Extract<Event, { t: 'sleep' }>) => void,
  /** часы мира */ time?: (d: Clock) => void,
  /** погода */ sky?: (sky: Sky, now: boolean) => void,
  /** свет: весь или сменившееся */ light?: (e: Sent) => void,
  /** остров Края встаёт */ island?: (p: number, at?: number[]) => void,
  /** полоски боссов */ boss?: (set: BarView[], gone: number[]) => void,
  /** попугаи на плечах */ perch?: (birds: string[]) => void,
  teleport?: (pos: number[], dmg?: number, fruit?: boolean) => void,
  xp?: (n: number) => void,
  stabbed?: () => void, spun?: () => void, rained?: (on: boolean) => void,
  /** раздатчик надел броню */ wear?: (slot: number, it: Item) => void,
  mobUsed?: (what: string, id: number, fish?: [string, string, number, number], hand?: Item | null) => void,
  /** что на лошади; нет — окно закрыть */ gear?: (id: number, g?: Gear) => void,
  /** сделки жителя; нет — окно закрыть */ shop?: (id: number, shop?: Extract<Event, { t: 'shop' }>['shop']) => void,
  rideFell?: (dmg: number) => void, steed?: (hp: number, max: number) => void,
  /** команда чата выполнена */ order?: (e: Extract<Event, { t: 'order' }>) => void,
  effect?: (id: string, ticks: number, amp?: number, soft?: boolean) => void,
  hit?: (e: Extract<Event, { t: 'hit' }>) => void,
  hook?: (id: number | null, wear: number) => void,
  fx?: (list: Fx[]) => void,
} = {};
/** остановить мир: ядро не тикает, пока не отпустят; время паузы не навёрстывается */ export const sendPause = (on: boolean) => send({ t: 'pause', on });
export const sendLand = (at: number[], fall: number) => send({ t: 'land', at, fall });
export const sendArrive = (at: [number, number, number], axis: 'x' | 'z', gate?: [number, number, number], end?: boolean) => send({ t: 'arrive', at, axis, gate, end });
/** врата Края */ export const sendRift = (at: number[], found?: Rift | null) => send({ t: 'rift', at, found });
/** в другой мир: попугаи с плеч — за игроком; ушедших записали; ответ на askGate */ export const sendDepart = (to: Dim, at: [number, number, number]) => send({ t: 'depart', to, at });
export const sendSentOff = (n: number[]) => send({ t: 'sentOff', n }); export const sendGate = (cell?: [number, number, number]) => send({ t: 'gate', cell });
/** guard: null — наблюдатель */
export const sendPlayer = (box: number[] | null, guard?: Guard | null) => send(guard === null ? { t: 'player', box, ghost: true } : { t: 'player', box, pick: true, guard });
export const sendDrop = (pos: number[], v: number[] | undefined, item: It) => send({ t: 'dropItem', pos, v, item });
/** огниво и ведро в «Прогулке» */
export const sendIgnite = (k: string, face: number[], tnt: boolean) => send({ t: 'ignite', k, face, tnt });
export const sendBucket = (k: string, fill: boolean) => send({ t: 'bucket', k, fill });
/** игрок бьёт вагонетку / жмёт по ней предметом */
/** яйцо призыва по блоку k со стороны d; удар по мобу (без урона и места — убрать: редактор) */
/** нажал на компостер, ягоды (core/world/touch.ts) */
export const sendChart = (id: number, m?: Chart) => send({ t: 'chart', id, m }), sendChartFlag = (id: number, k: string) => send({ t: 'chartFlag', id, k });
export const sendBrush = (k: string, side: Dir) => send({ t: 'brush', k, side });
export const sendTouch = (k: string, item: string, comps?: Record<string, unknown>) => send({ t: 'touch', k, item, comps });
/** команда чата, которой нужен весь мир */ export const sendOrder = (o: Omit<Extract<Action, { t: 'order' }>, 't'>) => send({ t: 'order', ...o });
export const sendBreath = (pos: number[]) => send({ t: 'breath', pos });
export const sendHoney = (k: string, item: string) => send({ t: 'honey', k, item });
/** вырезать тыкву */ export const sendCarve = (k: string, face: number[]) => send({ t: 'carve', k, face });
/** съел плод хоруса */ export const sendChorus = () => send({ t: 'chorus' });
/** кристалл Края на блок */ export const sendCrystal = (k: string) => send({ t: 'crystal', k });
/** присылать ли свет (render/lightGrid.ts) */ export const sendLight = (on: boolean) => send({ t: 'light', on });
/** часы вперёд до этого времени */ export const sendTime = (mark: Mark) => send({ t: 'time', mark });
/** выбрать погоду, когда она меняется сама */ export const sendSky = (sky: Sky) => send({ t: 'weather', sky });
/** погода меняется сама: только в одиночном мире, если не выключили */ export const turning = () => world.endless && (SOLO ? !!rule('advance_weather') : gfx.turns !== false);
/** часы — ровно на столько тиков */ export const sendClock = (to: number) => send({ t: 'clock', to });
/** кафедра: перелистнули */ export const sendPage = (k: string, page: number) => send({ t: 'page', k, page });
/** яйцо дракона тронули */ export const sendLeap = (k: string) => send({ t: 'leap', k });
/** одиночный мир: мобы появляются сами */ export const sendWild = (seed: string, home: number[] | null, range?: number) => { wild = [seed, home]; send({ t: 'wild', seed, home, range }); }; let wild: [string, number[] | null] | null = null;
/** сменили дальность симуляции на ходу */ export const sendSim = (range: number) => { if (wild) send({ t: 'wild', seed: wild[0], home: wild[1], range }); };
/** остров Края: поставить или отменить */ export const sendIsland = (x: number, z: number, seed: string, stop?: boolean) => send({ t: 'island', x, z, seed, stop });
export const sendEgg = (type: string, k: string, d: number[], skin?: string, age?: number, hp?: number) => send({ t: 'egg', type, k, d, skin, age, hp });
export const sendSwat = (id: number, v: [number, number, number]) => send({ t: 'swat', id, v });
export const sendMobHit = (id: number, dmg: number, by?: { pos: number[], yaw: number, how: Blow, run: boolean, charge: number, limb?: number, charms?: Record<string, number>, smash?: number }) => send({ t: 'mobHit', id, dmg, ...by, creative: !by });
/** око Эндера: откуда и к чему */ export const sendEye = (pos: number[], to: number[]) => send({ t: 'eye', pos, to });
export const sendRocket = (pos: number[], item?: unknown, mid?: number[]) => send({ t: 'rocket', pos, item, mid });
export const sendStand = (pos: number[], yaw: number) => send({ t: 'stand', pos, yaw }), sendGear = (id: number, it: Item | undefined, y: number) => send({ t: 'gear', id, it, y });
/** спустить лодку */ export const sendLaunch = (pos: number[], yaw: number, what: string) => send({ t: 'launch', pos, yaw, what });
/** положить подушку */ export const sendCushion = (pos: number[], yaw: number, color: string) => send({ t: 'cushion', pos, yaw, color });
export const sendMobUse = (id: number, item: string, it?: Item) => send({ t: 'mobUse', id, item, it });
/** маяк: эффекты выбраны */ export const sendBeacon = (k: string, first?: string, second?: string) => send({ t: 'beacon', k, first, second });
/** табличка (core/world/sign.ts) */ export const sendSign = (k: string, item: string, from: [number, number], lines?: string[]) => send({ t: 'sign', k, item, from, lines });
type Rest = Extract<Action, { t: 'sleep' }>;
/** кровать, якорь, встать, возродиться */ export const sendSleep = (a: Rest extends infer R ? R extends unknown ? Omit<R, 't'> : never : never) => send({ t: 'sleep', ...a } as Rest);
/** ударил по нотному блоку */
export const sendRing = (k: string) => send({ t: 'ring', k });
/** пиглины: открыл сундук, сломал золото (guarded_by_piglins) */
export const pique = (s: string, seen: boolean) => { if (/^minecraft:(barrel|(ender_|trapped_|\w*copper_)?chest|(\w+_)?shulker_box|(raw_)?gold_block|gilded_blackstone|(\w+_)?gold_ore)\b/.test(s)) send({ t: 'pique', seen }); };
export const sendStable = (id: number, what: Stable) => send({ t: 'stable', id, ...what });
export const sendKnot = (k: string) => send({ t: 'knot', k });
export const sendTrade = (id: number, what: Bargain) => send({ t: 'trade', id, ...what });
export const sendCartHit = (id: number, dmg: number, creative: boolean, yaw?: number, push?: number) => send({ t: 'cartHit', id, dmg, creative, yaw, push });
/** окно печи: следить за огнём и готовкой (null — закрыли) */
export const sendOpen = (k: string | null) => send({ t: 'open', k });
export const sendWatch = (k: string | null) => send({ t: 'watch', k });
export const furnaceHooks = { set: (_k: string, _st: number[]) => { } };
export const sendCartOpen = (id: number) => send({ t: 'cartOpen', id });
/** вагонетка есть (окно её предметов открыто, пока она есть) */
export const hasCart = (id: number) => cars.has(id);
/** вагонетка пропала — окно закрыть, седоку слезть */
export const cartGone = new Set<(id: number) => void>();
/** вагонетка: где её модель сейчас (центр низа, координаты редактора: игра − 0.5) — камера седока */
export const cartView = (id: number) => { const c = cars.get(id); return c ? { x: c.obj.position.x, y: c.obj.position.y - .375, z: c.obj.position.z, yaw: c.turn[0], pitch: c.turn[1] } : null; };
/** игрок шумнул — вибрация (ядро решит, кто слышит); at — где, координаты игры */
export const sendNoise = (ev: Extract<Action, { t: 'noise' }>['ev'], state?: string, at?: number[]) => send({ t: 'noise', ev, state, at });
export const sendRide = (id: number, yaw: number) => send({ t: 'ride', id, yaw });
export const sendRideInput = (fwd: number, side: number, yaw: number, pitch?: number, jump?: number, run?: boolean) => send({ t: 'rideInput', fwd, side, yaw, pitch, jump, run });
export const sendDismount = () => send({ t: 'dismount' });
export const sendCartUse = (id: number, item: string, pos: number[]) => send({ t: 'cartUse', id, item, pos });
/** игрок ставит вагонетку на рельс */
export const sendCart = (k: string, what: string) => send({ t: 'cart', k, what });
/** игрок бросает или стреляет из лука — ядро создаёт снаряд (ноги и всё — в координатах ядра) */
export const sendThrow = (a: { what: string, pos: number[], eye: number, yaw: number, pitch: number, move: number[], onGround: boolean, held?: number, item?: any, charms?: Record<string, number>, free?: boolean }) => send({ t: 'throw', ...a });
export const sendThorns = (dmg: number[]) => send({ t: 'thorns', dmg });
export const sendSpin = (ticks: number, charge?: number, charms?: Record<string, number>) => send({ t: 'spin', ticks, charge, charms });
export const sendXp = (pos: number[], n: number, dead?: boolean) => send({ t: 'xp', pos, n, dead });
export const sendRod = (a: { pos: number[], eye: number, yaw: number, pitch: number, off?: boolean, charms?: Record<string, number> }) => send({ t: 'rod', ...a });
export const sendStab = (a: { item: string, pos: number[], eye: number, yaw: number, pitch: number, move: number[], ticks: number, dmg?: number, creative: boolean, charms?: Record<string, number> }) => send({ t: 'stab', ...a });
// правила мира — из настроек (вода, огонь, падение); поменялись — ядру
let rulesKey = '';
function syncRules(a?: Action) {
  if (a?.t === 'rules') return;
  // одиночный мир: правила — свои, как в игре (ui/saves.ts, /gamerule); течение и падение там всегда
  const rules: Extract<Action, { t: 'rules' }>['rules'] = SOLO ? { flow: true, fire: rule('fire_spread_radius_around_player') !== 0, gravity: true, redstone: true, grow: +rule('random_tick_speed'), weather: SOLO.sky !== 'clear', storm: SOLO.sky === 'storm', cycle: !!rule('advance_time'), turns: turning(), dragon: !!rule('mob_griefing') /* настройка «дракон ломает» — только в редакторе */, drops: !!rule('block_drops'), game: SOLO.rules } : { flow: gfx.flow !== false, fire: gfx.fire !== false, gravity: gfx.grav !== false, redstone: true, grow: gfx.grow ?? 3, weather: !!gfx.weather, storm: gfx.weather === 'storm', cycle: gfx.cycle !== false, turns: turning(), dragon: !!gfx.dragon, drops: !!gfx.drops || own.survival }; const k = JSON.stringify(rules);
  if (k !== rulesKey) { rulesKey = k; post({ t: 'rules', rules }); }
}
setInterval(syncRules, 500); // выключил течение в настройках — ядро узнает и без правки
/** нота над нотным блоком (NoteBlock.triggerEvent) */
export const noteOver = (s: string, x: number, y: number, z: number) => { if (/^minecraft:note_block\[/.test(s)) sparks.note?.(x + .5, y + 1.2, z + .5, +(/note=(\d+)/.exec(s)?.[1] ?? 0) / 24); };
let liveWait: ((d: Live) => void)[] = [];
/** сущности (вагонетки, предметы на земле…) появились, сдвинулись, пропали — сохранить (client/save.ts) */
export const simHooks = { change: () => { }, /** игрок что-то сделал: сохранить скоро, а не когда-нибудь */ own: () => { } };
/** что ещё идёт в мире (для сохранения). Сразу после await копия мира здесь — от того же тика: бери её данные до следующего await */
const perfWait: ((p: Perf) => void)[] = [];
/** графики F3: тики ядра по одному */ export const sendTicks = (on: boolean) => send({ t: 'ticks', on }); export const tickHook: { f: null | ((e: { ms: number[], land: number[], by: Record<string, number> }) => void) } = { f: null };
/** сколько занимали тики ядра с прошлого вопроса */ export const corePerf = (on = false) => new Promise<Parameters<(typeof perfWait)[0]>[0]>(r => { perfWait.push(r); send({ t: 'perf', on }); });
/** то же готовым текстом: одиночный мир пишется раз в 3 с, а там и планы всех кусков, где игрок бывал, — распаковать и снова собрать в текст на странице стоило рывка */
let textWait: ((s: string) => void)[] = []; export const liveText = () => new Promise<string>(r => { textWait.push(r); send({ t: 'liveDump', text: true }); });
/** то же — сразу потоку диска, минуя страницу; сначала связать их */ export const linkDisk = (p: MessagePort) => { worker?.postMessage(p, [p]); return !!worker; }; export const liveToDisk = (key: string, tail: string) => send({ t: 'liveDump', text: true, to: [key, tail] });
export const liveDump = () => new Promise<Live>(r => { liveWait.push(r); send({ t: 'liveDump' }); });
/** пластинку вставили / вынули (JukeboxSongPlayer) — по данным проигрывателя */
const spinning = new Map<string, string>();
function disc(k: string, d: any) {
  const id: string | undefined = typeof d?.ticks_since_song_started === 'number' ? d.RecordItem?.id : undefined, was = spinning.get(k); if (id === was) return; if (id) { spinning.set(k, id); playDisc(k, discSound(id), P(k)); } else { spinning.delete(k); stopDisc(k); }
}
/** над играющим проигрывателем раз в секунду — нота случайного цвета (JukeboxSongPlayer.spawnMusicParticles) */
setInterval(() => { if (!document.hidden && !st.paused) for (const k of spinning.keys()) { const [x, y, z] = P(k); sparks.note?.(x + .5, y + 1.2, z + .5, Math.floor(Math.random() * 4) / 24); } }, 1000);
/** попугай танцует, пока играет пластинка рядом (setRecordPlayingNearby): доиграла — остановится */
sparks.disco = (x, y, z) => [...spinning.keys()].some(k => { const [X, Y, Z] = k.split(',').map(Number); return (X + .5 - x) ** 2 + (Y + .5 - y) ** 2 + (Z + .5 - z) ** 2 < 11.9716; });
// ответы ядра
function onEvent(e: Event) {
  if (e.t === 'falls' || e.t === 'items' || e.t === 'tnts' || e.t === 'carts' || e.t === 'mobs') simHooks.change();
  switch (e.t) {
    case 'cells':
      coreHooks.swap?.(e.cells); const heard = e.cells.length <= 256; // вставка, большая отмена — молча
      for (const [k, v] of e.cells) {
        if (isL(k)) { patch(world, k, v!); continue; }
        const was = heard && v ? world.get(k) : null; if (was && was !== v) { const [x, y, z] = P(k); const s = stateSound(was, v!, world.get(K(x, y + 1, z)) || undefined); play(s, [x, y, z]); if (s) noteOver(v!, x, y, z); }
        v ? world.set(k, v) : world.delete(k);
      }
      dirty(); for (const f of cellListeners) f(); break;
    case 'data': for (const [k, v] of e.changes) { if (k.startsWith('e:')) setEnt(+k.slice(2), v ? JSON.parse(v) : null); else if (k === 'v:*') world.setBiomeDef(v || 'plains'); else if (k.startsWith('v:')) world.setBiome(k.slice(2), v); else { disc(k.slice(2), v ? JSON.parse(v) : null); setBe(k.slice(2), v ? JSON.parse(v) : null); } } if (world.bioDirty) dirty(); break;
    case 'falls': falls(e.add, e.gone); break;
    case 'items': setDrops(e.set, e.gone); break;
    case 'furnace': furnaceHooks.set(e.k, e.st); break;
    case 'feat': coreHooks.feat?.(e.k, e.f); break;
    case 'hook': coreHooks.hook?.(e.id, e.wear ?? 0); break;
    case 'hit': coreHooks.hit?.(e); break;
    case 'stabbed': coreHooks.stabbed?.(); break;
    case 'spun': coreHooks.spun?.(); break;
    case 'rained': coreHooks.rained?.(e.on); break;
    case 'wear': coreHooks.wear?.(e.slot, e.it); break;
    case 'mobUsed': coreHooks.mobUsed?.(e.what, e.id, e.fish, e.hand); break;
    case 'gear': coreHooks.gear?.(e.id, e.gear); break;
    case 'shop': coreHooks.shop?.(e.id, e.shop); break;
    case 'perch': coreHooks.perch?.(e.birds); break;
    case 'order': coreHooks.order?.(e); break;
    case 'effect': coreHooks.effect?.(e.id, e.ticks, e.amp, e.soft); break;
    case 'rideFell': coreHooks.rideFell?.(e.dmg); break;
    case 'steed': coreHooks.steed?.(e.hp, e.max); break;
    case 'sleep': coreHooks.sleep?.(e); break;
    case 'arrived': coreHooks.arrived?.(e.gate, e.steed); break;
    case 'rift': coreHooks.rift?.(e); break; case 'askGate': coreHooks.askGate?.(e.at, e.r); break; case 'carried': coreHooks.carried?.(e); break;
    case 'teleport': coreHooks.teleport?.(e.pos, e.dmg, e.fruit); break;
    case 'took': takeDrop(e.id); sound('entity.experience_orb.pickup', .1, tri() * .35 + .9); coreHooks.xp?.(e.xp); break; // ClientPacketListener.handleTakeItemEntity
    case 'pick': { const l = pinv.add(e.item); if (!e.shot && (!own.survival || (l?.count ?? 0) < e.item.count)) item('picked_up', e.item, e.item.count); if (!own.survival || (l?.count ?? 0) < e.item.count) { takeDrop(e.id, !own.survival || !l?.count); sound('entity.item.pickup', .2, tri() * 1.4 + 2); } toBar(); send({ t: 'taken', id: e.id, left: own.survival ? l?.count ?? 0 : 0 }); break; } // творческий: не влезло — просто исчезает (Inventory.add, hasInfiniteMaterials)
    case 'tnts': for (const [id, x, y, z] of e.set) if (!lit.has(id)) sound('entity.tnt.primed', 1, 1, [x - .5, y - .5, z - .5]); tnts(e.set, e.gone); // TntBlock.prime
      coreHooks.fx?.(e.set.map(([, x, y, z]) => ['fuse', x, y, z])); break;
    case 'fx': coreHooks.fx?.(e.list); wake(); break;
    case 'mobs': setMobs(e.set, e.gone); for (const id of e.gone) { if (getBe('cart:' + id)) setBe('cart:' + id, null); for (const f of cartGone) f(id); } break;
    case 'leads': setLeads(e.list); break;
    case 'boss': coreHooks.boss?.(e.set, e.gone); break;
    case 'carts': carts(e.set, e.gone); break;
    case 'hist': st.undoN = e.undo; st.redoN = e.redo; break;
    case 'busy': if (e.busy) wake(); break;
    case 'error': console.error('ядро:', e.msg); toast('⚠ ' + e.msg); break;
    case 'ack': editAck = e.id; break;
    case 'pace': beat.ms = e.ms; break;
    case 'island': coreHooks.island?.(e.p, e.done); break;
    case 'chart': coreHooks.chart?.(e); break;
    case 'time': coreHooks.time?.(e.day); break;
    case 'sky': coreHooks.sky?.(e.sky, !!e.now); break;
    case 'light': coreHooks.light?.(e); break;
    case 'ticks': tickHook.f?.(e); break;
    case 'perf': perfWait.splice(0).forEach(f => f(e)); break;
    case 'liveText': textWait.splice(0).forEach(f => f(e.text)); break;
    case 'live': liveWait.splice(0).forEach(f => f(e.live)); break;
  }
}
/** мир до 25.12.2026 или из файла: листва без бревна рядом — вечная, иначе осыпалась бы разом (keepLeaves) */
function oldLeaves() { const cells: [number, number, number, string][] = [], W = world, id = new Set<number>(); W.pal.forEach((s, i) => { if (s && decays(s)) id.add(i); }); if (!id.size) return;
  for (const c of W.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (id.has(l[i])) cells.push([c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6), W.pal[l[i]]!]); keepLeaves(cells, (x, y, z) => W.at(x, y, z), (x, y, z, s) => W.setId(x, y, z, W.id(s))); }
/** мир целиком — ядру (открыли проект, шаблон, импорт): копия для картинки уже загружена. live — всё, что шло: редстоун, вода, вагонетки… */
export function loadCore(live?: Live, flow: [string, number][] = [], dim?: Dim) { hush(); spinning.clear(); if (!live?.leaves && !st.stream) oldLeaves(); if (live && !live.day) live = { ...live, day: { t: MARKS[gfx.night ? 'midnight' : 'morning'], run: true } }; /* мир до часов: как стояло в настройке «день / ночь» */ send({ t: 'load', deep: !!SOLO, credits: !!store.get('mfb-credits'), world: world.dump(), bes: [...bes], ents: dumpEnts(), flow, live, stream: !!st.stream, endless: world.endless, dim, seed: SOLO?.seed }); coreHooks.loaded?.(); }
/** кусок всего мира Minecraft подгрузился / выгрузился (stream.ts) */
export const chunkCore = (pal: string[], data: any, b: [string, BlockData][] = [], flow?: string[], area?: Area, mobs?: Mob[], zones?: [string, Zone][]) => { send({ t: 'chunk', pal, data, bes: b, flow, area, mobs, zones }); if (b.length) coreHooks.loaded?.(); };
export const dropCore = (k: number) => send({ t: 'drop', k });

// ─── ПРАВКА И ОТМЕНА (считает ядро) ──────────────────────────────────────
export function apply(ch: Change[]) { if (ch.length) send({ t: 'apply', changes: ch }); }
export const boneMeal = (k: string) => send({ t: 'bonemeal', k }); // костная мука — рост считает ядро
export function undo() { land(); send({ t: 'undo' }); }
export function redo() { land(); send({ t: 'redo' }); }
// сущность: было → стало (null — нет) одним шагом истории
export const entEdit = (id: number, b: Ent | null, a: Ent | null) => apply([['e:' + id, b && JSON.stringify(b), a && JSON.stringify(a)]]);
// данные блока (содержимое горшка): было → стало одним шагом истории
export const beEdit = (k: string, b: BlockData | null, a: BlockData | null) => send({ t: 'apply', changes: [['b:' + k, b && JSON.stringify(b), a && JSON.stringify(a)]], hand: true });
// ─── ПАДАЮЩИЕ БЛОКИ ──────────────────────────────────────────────────────
// падают в ядре сущностями (entity/falling.ts), как в игре: ядро сообщает, какие появились (где и что) и какие пропали (встали блоком
// или сломались). Здесь летит модель с тем же ускорением (0.04 за тик, сопротивление 0.98) — без столкновений, но не ниже занятой клетки
// под ней; пропала — модель ещё видна, пока не перестроится её клетка (чтобы не мигало), потом убирается. Модель чуть меньше блока
/** until — пропал: модель держится, пока её клетка не перестроится, но не дольше этого времени (в ней может всё время что-то меняться — часы на редстоуне). Раньше ждали весь мир, а рядом с новой землёй он не готов никогда: модель 0,3 с висела в воздухе над уже вставшим блоком — «падает в два слоя» (заметил пользователь 2026-12-27) */
type Fly = { id: number, obj: THREE.Object3D, x: number, y: number, z: number, v: number, done?: boolean, wait?: number, until?: number };
const flying = new Map<number, Fly>();
let fallT = 0; const sent = new WeakSet<THREE.Texture>();
function falls(add: [number, number, number, number, string][], gone: number[]) {
  for (const [id, x, y, z, state] of add) {
    if (flying.size > 2000) continue; // огромная кисть — без моделей (блоки встанут сами)
    const obj = new THREE.Group(); obj.position.set(x - .5, y, z - .5); obj.scale.setScalar(.998); scene.add(obj); // координаты игры (центр x, z; низ y) → клетки редактора
    flying.set(id, { id, obj, x: x - .5, y, z: z - .5, v: 0 });
    const fill = (tpl: any) => { if (!tpl?.parts) return; for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } obj.add(new THREE.Mesh(p.geo, p.mat)); } wake(); }; // текстура модели в основной сцене ещё не была (куски — из массива текстур): загрузить
    const ready = mc.READY.get(state); if (ready) fill(ready); else mc.template(state).then(fill).catch(() => { }); // модель ещё не собрана — собрать (летит пока без неё)
  }
  for (const id of gone) { const f = flying.get(id); if (f) { f.done = true; f.wait = 1; f.until = performance.now() + 300; } }
  if (flying.size) loop();
}
const loop = () => { if (!fallT) { fallT = performance.now(); requestAnimationFrame(step); } };
function step(now: number) {
  const dt = st.paused ? 0 : Math.min(5, (now - fallT) / beat.ms); fallT = now; // в тиках ядра; на паузе висит
  for (const f of [...flying.values()]) {
    if (f.done) { const x = Math.round(f.x), z = Math.round(f.z); if (!stale(x, Math.floor(f.y), z) && !stale(x, Math.floor(f.y) - 1, z) && --f.wait! <= 0 || now > f.until!) { scene.remove(f.obj); flying.delete(f.id); continue; } } // встал: не висим, а долетаем
    // ждём перестройку (не дольше 0,3 с)
    f.v = (f.v + .04 * dt) * Math.pow(.98, dt); let y = f.y - f.v * dt;
    const below = Math.floor(y); if (!free(world.get(K(Math.round(f.x), below, Math.round(f.z))))) y = Math.max(y, below + 1); // не проваливаться сквозь то, что ниже (ядро вот-вот скажет, что встал)
    f.y = y; f.obj.position.y = y;
  }
  wake(); if (flying.size) requestAnimationFrame(step); else fallT = 0;
}
// ─── ПОДОЖЖЁННЫЙ TNT ────────────────────────────────────────────────────
// сущность в ядре (entity/tnt.ts): ядро шлёт место и фитиль каждый тик; модель блока TNT плавно между тиками, мигает белым
// (каждые 5 тиков) и раздувается в последние 10 тиков (TntRenderer)
type Lit = { obj: THREE.Group, inner: THREE.Group, flash: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, t: number, fuse: number };
const lit = new Map<number, Lit>();
const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthWrite: false });
function tnts(set: [number, number, number, number, number][], gone: number[]) {
  const now = performance.now();
  for (const [id, x, y, z, fuse] of set) {
    const to = new THREE.Vector3(x - .5, y, z - .5); let l = lit.get(id); // координаты игры (центр x, z; низ y) → клетки редактора
    if (!l) { const obj = new THREE.Group(), inner = new THREE.Group(), flash = new THREE.Mesh(new THREE.BoxGeometry(1.002, 1.002, 1.002), flashMat);
      flash.visible = false; inner.add(flash); obj.add(inner); obj.position.copy(to); scene.add(obj); // модель блока — с центром в начале координат: раздувается от центра, вспышка — ровно по блоку
      l = { obj, inner, flash, from: to.clone(), to, t: now, fuse }; lit.set(id, l);
      const box = inner, fill = (tpl: any) => { if (!tpl?.parts) return; const g = new THREE.Group();
        for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } g.add(new THREE.Mesh(p.geo, p.mat)); } box.add(g); wake(); };
      const st = 'minecraft:tnt[unstable=false]', ready = mc.READY.get(st); if (ready) fill(ready); else mc.template(st).then(fill).catch(() => { });
    } else { l.from.copy(l.obj.position); l.to = to; l.t = now; l.fuse = fuse; }
  }
  for (const id of gone) { const l = lit.get(id); if (l) { scene.remove(l.obj); lit.delete(id); } }
  if (lit.size) litLoop();
}
// ─── ВАГОНЕТКИ ──────────────────────────────────────────────────────────
// сущность в ядре (entity/minecart.ts): модель из чисел игры (MinecartModel, текстура entity/minecart/minecart), плавно между тиками;
// длинная сторона — вдоль рельса, на склоне наклонена (поворот считает ядро: Minecarts.pose)
const SHOWN: Record<string, [string, number]> = { hopper_minecart: ['minecraft:hopper[enabled=true,facing=down]', 1], chest_minecart: ['minecraft:chest[facing=north,type=single,waterlogged=false]', 8], tnt_minecart: ['minecraft:tnt[unstable=false]', 6], furnace_minecart: ['minecraft:furnace[facing=north,lit=false]', 6] };
/** падающие блоки, TNT и вагонетки: низ и размер — для хитбоксов (F3+B) */
export function* simBoxes(): Generator<[THREE.Vector3, number, number, number]> { for (const f of flying.values()) if (!f.done) yield [f.obj.position, -.5, .98, .98]; for (const l of lit.values()) yield [l.obj.position, -.5, .98, .98]; for (const c of cars.values()) yield [c.obj.position, -.375, .98, .7]; }
type Car = { /** номер моба, который сидит */ full?: number, obj: THREE.Group, from: THREE.Vector3, to: THREE.Vector3, q0: THREE.Quaternion, q1: THREE.Quaternion, t: number, type: string, /** поворот и наклон, градусы */ turn: [number, number], /** удар: когда, накопленный урон, в какую сторону качнулась */ hurt?: { t: number, dmg: number, dir: number } };
const cars = new Map<number, Car>(); let carT = 0;
function carts(set: [number, number, number, number, number, number, string, number][], gone: number[]) {
  const now = performance.now();
  for (const [id, x, y, z, rot, tilt, type, full] of set) {
    const to = new THREE.Vector3(x - .5, y + .375 - .5, z - .5); const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (180 - rot) * Math.PI / 180, -tilt * Math.PI / 180, 'YZX')); let c = cars.get(id); // центр модели — на 0.375 выше низа (AbstractMinecartRenderer)
    if (!c) { const obj = new THREE.Group(); obj.position.copy(to); scene.add(obj); c = { obj, from: to.clone(), to, q0: turn, q1: turn, t: now, type, turn: [rot, tilt] }; obj.quaternion.copy(turn); cars.set(id, c);
      mc.entityTpl('minecart', 'entity/minecart/minecart', { flip: true, world: true }).then((tpl: any) => { const g = new THREE.Group();
        for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } g.add(new THREE.Mesh(p.geo, p.mat)); } obj.add(g); wake(); }).catch(() => { });
      const [st, off] = SHOWN[type] ?? []; // блок внутри: × 0.75, низ на (смещение − 8)/16 от центра вагонетки (AbstractMinecartRenderer)
      if (st) { const inner = new THREE.Group(); inner.scale.setScalar(.75); inner.rotation.y = Math.PI / 2; inner.position.y = .75 * ((off! - 8) / 16 + .5); obj.add(inner);
        const fill = (tpl: any) => { if (!tpl?.parts) return; for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } inner.add(new THREE.Mesh(p.geo, p.mat)); } wake(); };
        const ready = mc.READY.get(st); if (ready) fill(ready); else mc.template(st).then(fill).catch(() => { }); }
    } else { c.from.copy(c.obj.position); c.to = to; c.t = now; c.q0 = c.obj.quaternion.angleTo(turn) > Math.PI / 2 ? turn : c.obj.quaternion.clone(); c.q1 = turn; c.turn = [rot, tilt]; } // развернулась на 180° (стык рельсов) — сразу, не крутится
    if (c.full && c.full !== full) hold(c.full, null); c.full = full;
  }
  for (const id of gone) { const c = cars.get(id); if (c) { if (c.full) hold(c.full, null); scene.remove(c.obj); cars.delete(id); } stopLoop('cart' + id); stopLoop('in' + id); pitches.delete(id); setBe('cart:' + id, null); for (const f of cartGone) f(id); }
  if (cars.size && !carT) { carT = 1; requestAnimationFrame(carStep); }
}
/** ударили (VehicleEntity.hurtServer): 10 тиков трясётся, каждый раз — в другую сторону */
export const shakeCart = (id: number, dmg: number) => { const c = cars.get(id); if (c) c.hurt = { t: performance.now(), dmg, dir: -(c.hurt?.dir ?? 1) }; };
const XP = new THREE.Vector3(1, 0, 0), qx = new THREE.Quaternion();
/** вагонетка под лучом (коробка 0.98 × 0.7, как в ядре — по видимому положению) ближе max: номер, вид, расстояние */
export function cartAt(r: THREE.Ray, max: number, skip: number | null = null) {
  let best: { id: number, type: string, dist: number, full?: number } | null = null; const b = new THREE.Box3(), p = new THREE.Vector3();
  for (const [id, c] of cars) { if (id === skip) continue; const o = c.obj.position, y = o.y - .375; b.min.set(o.x - .49, y, o.z - .49); b.max.set(o.x + .49, y + .7, o.z + .49);
    if (r.intersectBox(b, p)) { const d = p.distanceTo(r.origin); if (d <= max && (!best || d < best.dist)) best = { id, type: c.type, dist: d, full: c.full }; } }
  return best;
}
let rollT = 0; const pitches = new Map<number, number>();
/** MinecartSoundInstance: громкость по скорости (до 0.35 при 0.5 блока за тик), высота медленно растёт; едешь сам — ещё и гул изнутри (RidingMinecartSoundInstance) */
function roll(id: number, c: { from: THREE.Vector3, to: THREE.Vector3, t: number, obj: THREE.Object3D }, now: number) {
  const sp = now - c.t > 120 ? 0 : Math.hypot(c.to.x - c.from.x, c.to.z - c.from.z), go = sp >= .01, p = go ? Math.min(1, (pitches.get(id) ?? 0) + .0025) : 0; pitches.set(id, p);
  loopSound('cart' + id, 'entity.minecart.riding', go ? Math.min(sp, .5) * .7 : 0, p, c.obj.position.toArray());
  loopSound('in' + id, 'entity.minecart.inside', go && ridden.id === id ? Math.min(1, sp) * .75 : 0, 1);
}
/** кому рисовать пятно тени: вагонетки, TNT, падающие блоки (render/shades.ts) */
export function shadeOf(put: Put) { for (const { obj: { position: p } } of cars.values()) put(p.x, p.y - .375, p.z, .7); for (const l of lit.values()) put(l.obj.position.x, l.obj.position.y - .5, l.obj.position.z, .5); for (const f of flying.values()) if (!f.done) put(f.x, f.y - .5, f.z, .5); }
/** в какой вагонетке сидит игрок («Прогулка») */
export const ridden: { id: number | null } = { id: null };
function carStep() {
  const now = performance.now();
  for (const c of cars.values()) { const k = Math.max(0, Math.min(1, (now - c.t) / 50)); c.obj.position.lerpVectors(c.from, c.to, k); c.obj.quaternion.slerpQuaternions(c.q0, c.q1, k); if (c.full) hold(c.full, c.obj.position, -.375);
    const h = c.hurt, n = h ? (now - h.t) / 50 : 10; if (n < 10) c.obj.quaternion.multiply(qx.setFromAxisAngle(XP, Math.sin(10 - n) * (10 - n) * Math.max(0, h!.dmg - n) / 10 * h!.dir * Math.PI / 180)); } // AbstractMinecartRenderer.submit
  if (now - rollT >= 50) { rollT = now; for (const [id, c] of cars) roll(id, c, now); }
  wake(); if (cars.size) requestAnimationFrame(carStep); else carT = 0;
}
let litT = 0;
const litLoop = () => { if (!litT) { litT = 1; requestAnimationFrame(litStep); } };
function litStep() {
  const now = performance.now(); // время кадра (аргумент requestAnimationFrame) может быть с другой точкой отсчёта
  for (const l of lit.values()) {
    const k = Math.max(0, Math.min(1, (now - l.t) / 50)); l.obj.position.lerpVectors(l.from, l.to, k);
    const f = l.fuse - k + 1; // как fuseRemainingInTicks: между тиками
    let g = Math.min(1, Math.max(0, 1 - f / 10)); g *= g; g *= g; const sc = f < 10 ? 1 + g * .3 : 1; l.inner.scale.setScalar(sc); // getSwellAmount
    l.flash.visible = f >= 0 && Math.floor(f / 5) % 2 === 0; // isLit
  }
  wake(); if (lit.size) requestAnimationFrame(litStep); else litT = 0;
}
// клетки, куда сейчас ставить нельзя (как в игре — там сущность падающего блока): те, что задевает летящая модель (две по высоте)
function flyBusy() {
  const b = new Set<string>();
  for (const f of flying.values()) if (!f.done) { const x = Math.round(f.x), z = Math.round(f.z); b.add(K(x, Math.floor(f.y), z)); b.add(K(x, Math.ceil(f.y), z)); }
  return b;
}
export function land() { } // отмена: падающие — в ядре (долетят сами)

export { SIDES };
// list: [[key, state|null]] — ядро само соединит заборы и стены, сундуки в пару, уронит песок, проверит опору
// номер правки: ядро отвечает ack с ним, когда посчитало (0 — правки не было)
let editSeq = 0; export let editAck = 0;
export function edit(list: any[], raw?: boolean, quiet?: boolean, use?: boolean, dig?: string | null, items?: [string, Stack[] | Banner], part?: [number, number, number], charms?: Record<string, number>): number { // raw — без пересчёта соединений (палочка отладки); quiet — вставка постройки без обновлений (как Litematica)
  const busy = flyBusy(); if (busy.size) { list = list.filter(([k, v]) => !v || !busy.has(k)); if (!list.length) return 0; } // как в игре: в падающий блок не поставить
  const id = ++editSeq; send({ t: 'edit', cells: list, raw, quiet, id, use, dig, items, ...(charms ? { charms } : {}), ...(part ? { part } : {}) });
  return id;
}
if ((import.meta as any).env?.DEV) { const g = globalThis as any; g.mfbEdit = { world, edit, undo, apply, red: core?.red, core, flying }; g.mfbSt = st; g.mfbBes = bes; } // для проверки в браузере (только npm run dev)

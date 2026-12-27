// Звуки (SoundEngine): события и файлы — из игры (sounds.json, как текстуры — при первом звуке, потом из хранилища браузера),
// какой звук у какого блока — gen/sounds.ts. Громкость, высота и затухание — как в игре: линейно до 16 блоков, громче 1 — дальше.
import * as mc from '../core/assets/mc.ts';
import { SOUND_OF, SOUND_TYPES } from '../core/world/gen/sounds.ts';
import { cam, controls, gfx } from '../render/scene.ts';

let ctx: AudioContext | null = null;
// звук браузер разрешает только после касания или клавиши; свернул — молчим
let still = false; /** звуки меню на паузе — отдельно: остальные замерли */ let menuCtx: AudioContext | null = null;
/** пауза: звуки и пластинки замирают на месте, потом идут дальше */
export function hushed(on: boolean) { still = on; if (document.hidden) return; for (const d of discs.values()) if (d) on ? d.el.pause() : d.el.play().catch(() => {}); if (on) ctx?.suspend().catch(() => {}); else { menuCtx?.suspend().catch(() => {}); ctx?.resume().catch(() => {}); } }
const wakeAudio = () => { if (still) return; if (!ctx) { const A = globalThis.AudioContext; if (!A) return; ctx = new A({ latencyHint: 'interactive' }); } if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, wakeAudio, true); // pointerup: на телефоне касание считается жестом, когда палец отпущен
document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend().catch(() => {}); else if (ctx && !still) ctx.resume().catch(() => {}); });

const bufs = new Map<string, Promise<AudioBuffer | null>>(), ready = new Set<string>();
const load = (n: string) => { let b = bufs.get(n); if (!b) { bufs.set(n, b = mc.soundFile(n).then(a => a && ctx ? ctx.decodeAudioData(a) : null).catch(() => null)); b.then(v => { if (v) ready.add(n); else bufs.delete(n); }); } return b; }; // не вышло — в следующий раз ещё раз
type Snd = { name: string, volume: number, pitch: number, far: number };
/** варианты события с весами (WeighedSoundEvents); «event» — ссылка на другое событие */
async function sounds(ev: string, depth = 0): Promise<[Snd, number][]> {
  const l = (await mc.soundIndex())[ev]?.sounds ?? [], out: [Snd, number][] = [];
  for (const e of l) { const o = typeof e === 'string' ? { name: e } : e, v = o.volume ?? 1, p = o.pitch ?? 1, w = o.weight ?? 1, name = o.name.replace(/^minecraft:/, '');
    if (o.type === 'event') { const sub = depth < 4 ? await sounds(name, depth + 1) : [], all = sub.reduce((a, s) => a + s[1], 0); for (const [s, sw] of sub) out.push([{ ...s, volume: s.volume * v, pitch: s.pitch * p }, w * sw / all]); }
    else out.push([{ name, volume: v, pitch: p, far: o.attenuation_distance ?? 16 }, w]); }
  return out;
}
/** где уши: в «Прогулке» — камера, в редакторе — точка, вокруг которой крутится вид (камера бывает далеко) */
const ear = () => document.body.classList.contains('walking') ? cam.position : controls.target;
/** затухание и сторона звука в точке: доля громкости (0 — не слышно), −1…1 — слева-справа (по правой оси камеры). OpenAL: AL_LINEAR_DISTANCE, опорное расстояние 0 */
function hear(at: number[], far: number): [number, number] {
  const e = ear(), d = [at[0] - e.x, at[1] - e.y, at[2] - e.z], n = Math.hypot(d[0], d[1], d[2]), m = cam.matrixWorld.elements;
  return [Math.max(0, 1 - n / far), n > .01 ? Math.max(-1, Math.min(1, (d[0] * m[0] + d[1] * m[1] + d[2] * m[2]) / n)) * .8 : 0];
}
let voices = 0; const VOICES = 48; // ponytail: одновременно не больше 48 (в игре 247) — толпа факелов без опоры телефон не потянет
/** как в игре: (случайное − случайное) */
export const tri = () => Math.random() - Math.random();
/** звук: событие, громкость, высота, где (координаты сцены; нет — у самого игрока, без затухания) */
export async function sound(ev: string, volume = 1, pitch = 1, at?: number[]) {
  const master = gfx.vol ?? 1; if (!ctx || still && at || !master || document.hidden || voices >= VOICES || ev === 'intentionally_empty' || at && !hear(at, Math.max(volume, 1) * 16)[0]) return; // далеко — и не качаем
  const t0 = performance.now();
  try {
    const l = await sounds(ev); if (!l.length) return;
    const pick = (l: [Snd, number][]) => { let r = Math.random() * l.reduce((a, s) => a + s[1], 0); return (l.find(e => (r -= e[1]) < 0) ?? l[0])[0]; };
    let s = pick(l); if (!ready.has(s.name)) { load(s.name); const have = l.filter(e => ready.has(e[0].name)); if (have.length) s = pick(have); } // этот ещё качается — пока другой вариант того же звука
    const b = await load(s.name);
    if (!b || !ctx || performance.now() - t0 > 400) return; // впервые качается дольше 0,4 с — уже не к месту; в следующий раз прозвучит
    if (still) { menuCtx ??= new AudioContext(); menuCtx.resume().catch(() => {}); }
    const out = still ? menuCtx! : ctx, src = out.createBufferSource(), g = out.createGain(); src.buffer = b; src.playbackRate.value = Math.max(.5, Math.min(2, pitch * s.pitch));
    const v = volume * s.volume; g.gain.value = Math.max(0, Math.min(1, v)) * master; src.connect(g);
    if (at) { const p = out.createStereoPanner(), [k, side] = hear(at, Math.max(v, 1) * s.far); if (!k) return; g.gain.value *= k; p.pan.value = side; g.connect(p); p.connect(out.destination); }
    else g.connect(out.destination);
    voices++; src.onended = () => { voices--; };
    src.start();
  } catch { /* звук — не повод что-то ломать */ }
}

// ─── ДЛИННЫЕ: качение вагонетки (по кругу) и пластинки ───────────────────
type Loop = { src: AudioBufferSourceNode, g: GainNode, p: StereoPannerNode, s: Snd, idle: number };
const loops = new Map<unknown, Loop | symbol>(); // метка — качается: пока качался, звук могли выключить и включить снова — тогда этот уже лишний
/** звук по кругу: зовётся каждый тик, громкость 0 — молчит, секунду молчит — выключить */
export function loopSound(key: unknown, ev: string, volume: number, pitch: number, at?: number[]) {
  const l = loops.get(key), master = gfx.vol ?? 1, [k, side] = at ? hear(at, 16) : [1, 0], v = Math.min(1, volume) * master * k;
  if (typeof l === 'object') { l.g.gain.value = Math.min(1, v * l.s.volume); l.p.pan.value = side; l.src.playbackRate.value = Math.max(.5, Math.min(2, pitch * l.s.pitch)); l.idle = v ? 0 : l.idle + 1; if (l.idle > 20) stopLoop(key); return; }
  if (l || !v || !ctx) return; const mine = Symbol(); loops.set(key, mine);
  sounds(ev).then(async s => { const b = s[0] && await load(s[0][0].name); if (loops.get(key) !== mine) return; if (!b || !ctx) { loops.delete(key); return; }
    const src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(); src.buffer = b; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(p); p.connect(ctx.destination); src.start(); loops.set(key, { src, g, p, s: s[0][0], idle: 0 }); }).catch(() => { if (loops.get(key) === mine) loops.delete(key); });
}
export function stopLoop(key: unknown) { const l = loops.get(key); loops.delete(key); try { if (typeof l === 'object') l.src.stop(); } catch { } }
// пластинка — минуты музыки: тегом audio (читает файл по ходу), а не целиком в памяти. Слышно на 64 блока (JukeboxSongPlayer: громкость 4)
const discs = new Map<string, { el: HTMLAudioElement, url: string, vol: number, at: number[] } | null>(); let discT: ReturnType<typeof setInterval> | 0 = 0;
const discVol = () => { for (const d of discs.values()) if (d) d.el.volume = Math.min(1, d.vol * (gfx.vol ?? 1) * hear(d.at, 64)[0]); if (!discs.size) { clearInterval(discT); discT = 0; } };
export function stopDisc(k: string) { const d = discs.get(k); discs.delete(k); if (d) { d.el.pause(); URL.revokeObjectURL(d.url); } }
export async function playDisc(k: string, ev: string, at: number[]) {
  stopDisc(k); discs.set(k, null); const mine = {}; turn.set(k, mine);
  try {
    const s = (await sounds(ev))[0]?.[0], a = s && await mc.soundFile(s.name); if (!a || turn.get(k) !== mine || !discs.has(k)) return;
    const url = URL.createObjectURL(new Blob([a], { type: 'audio/ogg' })), el = new Audio(url); discs.set(k, { el, url, vol: s.volume, at }); el.onended = () => stopDisc(k);
    discVol(); discT ||= setInterval(discVol, 100); await el.play();
  } catch { if (turn.get(k) === mine) stopDisc(k); }
}
const turn = new Map<string, object>(); // какая пластинка вставлена последней — пока качалась, могли сменить
document.addEventListener('visibilitychange', () => { for (const d of discs.values()) if (d) document.hidden || still ? d.el.pause() : d.el.play().catch(() => {}); });
/** другой мир — тишина */
export function hush() { for (const k of [...discs.keys()]) stopDisc(k); for (const k of [...loops.keys()]) stopLoop(k); }

const typeOf = (s: string) => SOUND_TYPES[SOUND_OF[s.replace(/^minecraft:/, '').replace(/\[.*$/, '')] ?? 0];
export type BlockSound = 'break' | 'step' | 'muffled' | 'place' | 'hit' | 'fall';
/** что — [какое событие набора, громкость от громкости набора, множитель высоты] */
const HOW: Record<BlockSound, [2 | 3 | 4 | 5 | 6, (v: number) => number, number]> = {
  break: [2, v => (v + 1) / 2, .8], // LevelEvent 2001
  place: [4, v => (v + 1) / 2, .8], // BlockItem.place
  hit: [5, v => (v + 1) / 8, .5],   // ClientLevel.playBreakingSound
  step: [3, v => v * .15, 1], muffled: [3, v => v * .05, .8], // Entity.playStepSound, playMuffledStepSound
  fall: [6, v => v * .5, .75],      // LivingEntity.playBlockFallSound
};
export function blockSound(what: BlockSound, state: string, at?: number[]) { const T = typeOf(state), [i, v, p] = HOW[what]; sound(T[i], v(T[0]), T[1] * p, at); }
/** скачать заранее, чтобы первый звук не опоздал; до первого касания звука ещё нет — просто в хранилище браузера. По одному событию за раз — игру не тормозим */
let warming = Promise.resolve();
export const warm = (...evs: string[]) => { warming = warming.then(async () => { if (gfx.vol === 0) return; for (const e of evs) await Promise.all((await sounds(e)).map(([s]) => ctx ? load(s.name) : mc.soundFile(s.name))); }).catch(() => {}); };
const warmed = new Set<unknown>();
export const warmBlock = (s: string) => { const T = typeOf(s); if (warmed.has(T)) return; warmed.add(T); warm(T[4], T[3], T[5], T[2]); };
/** чаще всего звучит — чтобы и первый раз не пропал (меньше мегабайта) */
const COMMON = ['entity.item.pickup', 'entity.player.hurt', 'entity.player.small_fall', 'entity.experience_orb.pickup', ...['wooden_door.open', 'wooden_door.close', 'wooden_trapdoor.open', 'wooden_trapdoor.close', 'lever.click', 'stone_button.click_on', 'wooden_button.click_on', 'chest.open', 'chest.close', 'piston.extend', 'piston.contract', 'dispenser.dispense', 'fire.ambient'].map(n => 'block.' + n),
  'entity.tnt.primed', 'entity.generic.explode', 'entity.arrow.shoot', 'entity.arrow.hit', 'entity.generic.eat', 'entity.player.burp', 'item.bucket.fill', 'item.bucket.empty', 'entity.minecart.riding', 'item.shield.block', 'entity.player.attack.strong', 'entity.player.attack.weak', 'entity.player.attack.crit', 'entity.player.attack.sweep', 'entity.player.splash', 'entity.player.swim'];
/** частое и блоки с панели */
export const warmSounds = (blocks: string[]) => { if (!warmed.has('')) { warmed.add(''); warm(...COMMON); } blocks.forEach(warmBlock); };
/** готовый набор (stateSound.ts) в точке */
export const play = (p: [string, number, number] | null, at?: number[]) => { if (p) sound(p[0], p[1], p[2], at); };

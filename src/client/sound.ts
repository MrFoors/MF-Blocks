// Звуки (SoundEngine): события и файлы — из игры (sounds.json, как текстуры — при первом звуке, потом из хранилища браузера),
// какой звук у какого блока — gen/sounds.ts. Громкость, высота и затухание — как в игре: линейно до 16 блоков, громче 1 — дальше.
import * as mc from '../core/assets/mc.ts';
import { SOUND_OF, SOUND_TYPES } from '../core/world/gen/sounds.ts';
import { cam, gfx } from '../render/scene.ts';

let ctx: AudioContext | null = null;
// звук браузер разрешает только после касания или клавиши; свернул — молчим
const wakeAudio = () => { if (!ctx) { const A = globalThis.AudioContext; if (!A) return; ctx = new A({ latencyHint: 'interactive' }); } if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, wakeAudio, true); // pointerup: на телефоне касание считается жестом, когда палец отпущен
document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend().catch(() => {}); else if (ctx) ctx.resume().catch(() => {}); });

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
/** как в игре: (случайное − случайное) */
export const tri = () => Math.random() - Math.random();
/** звук: событие, громкость, высота, где (координаты сцены; нет — у самого игрока, без затухания) */
export async function sound(ev: string, volume = 1, pitch = 1, at?: number[]) {
  const master = gfx.vol ?? 1; if (!ctx || !master || document.hidden || ev === 'intentionally_empty') return;
  const t0 = performance.now();
  try {
    const l = await sounds(ev); if (!l.length) return;
    const pick = (l: [Snd, number][]) => { let r = Math.random() * l.reduce((a, s) => a + s[1], 0); return (l.find(e => (r -= e[1]) < 0) ?? l[0])[0]; };
    let s = pick(l); if (!ready.has(s.name)) { load(s.name); const have = l.filter(e => ready.has(e[0].name)); if (have.length) s = pick(have); } // этот ещё качается — пока другой вариант того же звука
    const b = await load(s.name);
    if (!b || !ctx || performance.now() - t0 > 400) return; // впервые качается дольше 0,4 с — уже не к месту; в следующий раз прозвучит
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; src.playbackRate.value = Math.max(.5, Math.min(2, pitch * s.pitch));
    const v = volume * s.volume; g.gain.value = Math.max(0, Math.min(1, v)) * master; src.connect(g);
    if (at) {
      const far = Math.max(v, 1) * s.far, d = [at[0] - cam.position.x, at[1] - cam.position.y, at[2] - cam.position.z], n = Math.hypot(d[0], d[1], d[2]); if (n >= far) return;
      const p = ctx.createStereoPanner(), m = cam.matrixWorld.elements; g.gain.value *= 1 - n / far; // OpenAL: AL_LINEAR_DISTANCE, опорное расстояние 0
      p.pan.value = n > .01 ? Math.max(-1, Math.min(1, (d[0] * m[0] + d[1] * m[1] + d[2] * m[2]) / n)) * .8 : 0; // слева-справа — по правой оси камеры
      g.connect(p); p.connect(ctx.destination);
    } else g.connect(ctx.destination);
    src.start();
  } catch { /* звук — не повод что-то ломать */ }
}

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
/** частое и блоки с панели */
export const warmSounds = (blocks: string[]) => { if (!warmed.has('')) { warmed.add(''); warm('entity.item.pickup', 'entity.player.hurt', 'entity.player.small_fall', 'entity.experience_orb.pickup'); } blocks.forEach(warmBlock); };

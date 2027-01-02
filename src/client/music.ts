// Музыка игры: файлы качаются, когда понадобились, и остаются на устройстве (mc.soundFile); весь набор — 259 МБ, поэтому заранее не берём. Тегом audio, как пластинки: читает по ходу, а не целиком в памяти
import * as mc from '../core/assets/mc.ts';
import { gfx } from '../render/gfx.ts';
import { MENU, Score, type Often, type Tune } from './score.ts';
import { pick, sounds } from './soundList.ts';

type Song = { el?: HTMLAudioElement, url?: string, vol: number, over?: boolean };
let song: Song | null = null, gain = 1;
const loud = () => (gfx.vol ?? 1) * (gfx.music ?? 1), tune = () => { if (song?.el) song.el.volume = Math.max(0, Math.min(1, song.vol * gain * loud())); };
const stop = () => { if (!song) return; song.over = true; song.el?.pause(); if (song.url) URL.revokeObjectURL(song.url); song = null; };
async function play(ev: string) {
  stop(); const mine: Song = song = { vol: 1 }; gain = 1;
  try {
    const l = await sounds(ev); if (!l.length) throw Error('нет ' + ev); const s = pick(l), a = await mc.soundFile(s.name); if (!a) throw Error(s.name); if (mine.over) return;
    mine.url = URL.createObjectURL(new Blob([a], { type: 'audio/ogg' })); mine.vol = s.volume; const el = mine.el = new Audio(mine.url); el.onended = el.onerror = () => { if (song === mine) stop(); }; tune(); if (!document.hidden) await el.play();
    const ms = navigator.mediaSession, name = (mc.NAMES as Record<string, string>)[s.name.replaceAll('/', '.')]; if (ms && name) ms.metadata = new MediaMetadata({ title: name }); // Android показывает плеер в шторке
  } catch (e) { if (song === mine) stop(); console.warn('музыка', e); } // нет сети или звук запрещён — после следующей паузы
}
const score = new Score({ play, stop, active: () => !!song, gain: v => { gain = v; } }); let often: Often = 'default';
/** что сейчас подходит: в меню — его музыка, в мире — ambience.ts */
export const stage = { now: (): Tune | null => MENU, volume: () => 1, ready: () => true, /** всё стихло: вошёл в мир; far — в другое измерение */ cut: (far = false) => { if (far) score.stop(null); else stop(); } };
document.addEventListener('visibilitychange', () => { if (song?.el) document.hidden ? song.el.pause() : song.el.play().catch(() => {}); });
let last = performance.now();
setInterval(() => { // 20 раз в секунду, и на паузе тоже, как в игре
  const n = Math.floor((performance.now() - last) / 50); last += n * 50; if (document.hidden) return; const t = stage.now(); if (often !== (gfx.often ?? 'default')) score.reset(t, often = gfx.often ?? 'default');
  const v = stage.volume(), ready = stage.ready() && loud() > 0 && navigator.userActivation?.hasBeenActive !== false; // выключена — и не качаем
  for (let i = Math.min(n, 200); i > 0; i--) score.tick(t, v, ready); tune(); // страница тормозит — тики навёрстываем, иначе паузы растянутся
}, 50);

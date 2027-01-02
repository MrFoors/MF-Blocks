// Загрузка мира, как в игре (LevelLoadingScreen, 26.3): размытый фон меню, надпись, зелёная полоса и карта чанков, которая заполняется по мере создания земли.
// Лёгкое — показывается раньше, чем скачано само приложение (main.ts), и ещё в меню, когда мир выбран (title.ts). Редактор грузится по-старому
import { cap, most } from './ui/scale.ts';
import './loading.css';
import { gfx } from '../render/gfx.ts';
import { st } from './state.ts';
import { $, t } from './text.ts';
import { paint } from './titleArt.ts';
import { quickFont } from './ui/font.ts';
import { frame } from './ui/grid.ts';

/** что с чанком: цвета — как у игры (ChunkStatus) */
const COLOR = ['', /** в очереди */ '#545454', /** создаётся */ '#80b252', /** толща готова */ '#303572', /** украшен */ '#21c600', /** со светом */ '#ffe0a0', /** нарисован */ '#ffffff'];
/** чанков от середины карты до края — как у игры (Minecraft.doWorldLoad); чанк — две точки интерфейса */ const R = 17, N = R * 2 + 1;
const el = $('load'), bar = $('prog').firstChild as HTMLElement; let lo: HTMLElement, map: HTMLCanvasElement | null = null, note: HTMLElement, seen = new Map<string, number>(), at = [0, 0], far = 0;
export const mcLoad = { on: false };

export const unit = () => { const D = devicePixelRatio || 1; return Math.max(1, Math.floor(Math.min(cap(most()), innerWidth / 212, innerHeight / 180) * D)) / D; };
const size = () => { const S = unit(), { W, H, x } = frame(S); el.style.setProperty('--s', String(S)); lo.style.cssText = `left:${x}px;width:${W}px;height:${H}px;--y:${Math.floor(H / 2)}px`; };
/** показать экран загрузки мира */
export function openLoading() {
  if (!mcLoad.on) {
    mcLoad.on = true; el.classList.add('mc'); const bg = document.createElement('div'); bg.className = 'scn blur'; paint(bg, st.dark); el.prepend(bg);
    map = document.createElement('canvas'); map.id = 'loadM'; map.width = map.height = N; note = document.createElement('div'); note.id = 'loadD'; lo = document.createElement('div'); lo.className = 'lo'; lo.append($('loadT'), $('prog'), map, note, $('retry')); el.append(lo); size(); addEventListener('resize', size); quickFont();
  }
  el.classList.remove('still'); el.hidden = false; seen = new Map(); far = 0; bar.style.width = '0'; map!.getContext('2d')!.clearRect(0, 0, N, N); note.textContent = ''; $('loadT').textContent = t('ldRead');
}
/** только надпись, без полосы и карты (GenericMessageScreen): сохранение мира, видеокарта возвращается */
export function plainLoading(text: string) { if (!mcLoad.on) openLoading(); el.classList.add('still'); el.hidden = false; $('loadT').textContent = text; }
/** части загрузки: где на общей полосе они начинаются и кончаются — полоса одна и назад не идёт */
const PART = { data: [0, .08], land: [.08, .6], icons: [.6, .8], warm: [.8, .86], draw: [.86, 1] } as const;
export function loadStep(part: keyof typeof PART, done: number, detail = '') {
  const [a, b] = PART[part]; far = Math.max(far, a + (b - a) * Math.min(1, done)); bar.style.width = far * 100 + '%'; note.textContent = detail; $('loadT').textContent = t(part === 'data' ? 'ldRead' : part === 'icons' || part === 'warm' ? 'ldRes' : 'ldLand');
}
/** середина карты — чанк, где стоит игрок */
export function loadFocus(x: number, z: number) { const p = [Math.floor(x / 16), Math.floor(z / 16)]; if (p[0] === at[0] && p[1] === at[1]) return; at = p; map?.getContext('2d')!.clearRect(0, 0, N, N); for (const [k, v] of seen) { const [cx, cz] = k.split(',').map(Number); dot(cx, cz, v); } }
function dot(cx: number, cz: number, v: number) { const c = map?.getContext('2d'); if (!c) return; c.fillStyle = COLOR[v]; c.fillRect(cx - at[0] + R, cz - at[1] + R, 1, 1); }
/** чанк продвинулся: 1 — в очереди, 2 — создаётся, 3 — толща, 4 — украшен, 5 — со светом, 6 — нарисован */
export function loadChunk(cx: number, cz: number, v: number) { if (!mcLoad.on || el.hidden) return; const k = cx + ',' + cz; if ((seen.get(k) ?? 0) >= v) return; seen.set(k, v); dot(cx, cz, v);
  if (far < PART.land[1]) { const x0 = (at[0] >> 2) * 4 - 4, z0 = (at[1] >> 2) * 4 - 4; let n = 0; for (let i = 0; i < 144; i++) n += Math.min(5, seen.get(x0 + i % 12 + ',' + (z0 + Math.floor(i / 12))) ?? 0); loadStep('land', n / 720); } // ждём девять кусков вокруг игрока: полоса идёт по чанкам, а не рывками по куску
}
/** весь кусок 64×64 — шестнадцать чанков */
export function loadTile(x: number, z: number, v: number) { for (let i = 0; i < 16; i++) loadChunk(x * 4 + (i & 3), z * 4 + (i >> 2), v); }

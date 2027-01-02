// Кнопки на экране телефона: свои места, размеры и новые кнопки (просил пользователь 2027-01-02; устройство — как в MojoLauncher: у кнопки место, размер, видимость, до четырёх действий и залипание).
// Здесь — раскладка и нажатия; редактор — ui/padEdit.ts. Места — в долях экрана, лёжа и стоя — разные раскладки
import { gfx } from '../render/gfx.ts';
import { KEYS, does, keyName, shortKey, strike, tapKey } from './keys.ts';
import { $ } from './text.ts';
import './pad.css';

export type Zone = [number, number, number, number]; // x0, y0, x1, y1 — доли экрана
export type Btn = { /** середина, доли экрана; нет — на обычном месте */ x?: number, y?: number, /** во сколько раз крупнее */ k?: number, /** видимость 0…1 */ o?: number, hide?: boolean,
  /** джойстик: где его касаться */ zone?: Zone, /** своя кнопка: действия или сами клавиши («=KeyG»), подпись, залипает ли */ keys?: string[], name?: string, stick?: boolean };
export type Pad = Record<string, Btn>;
export type Pads = { l?: Pad, p?: Pad };
export const BUILT = ['stick', 'jumpB', 'sneakB', 'lmbB', 'rmbB'];
export const side = () => innerWidth > innerHeight ? 'l' : 'p';
const now = (): Pad => gfx.pad?.[side()] ?? {};
/** что может кнопка кроме действий из «Назначения клавиш» */ export const EXTRA: Record<string, string> = { pause: 'Escape', f3: 'F3' };
const codeOf = (id: string) => EXTRA[id] ?? KEYS.get(id);
/** подпись: своя или клавиша, как на кнопках MojoLauncher */
export const label = (b: Btn) => b.name || (b.keys ?? []).map(id => id[0] === '=' ? id === '=Escape' ? 'Esc' : shortKey(id.slice(1)) : id === 'pause' ? 'Esc' : id === 'f3' ? 'F3' : keyName(KEYS.get(id) ?? '')).join('+') || '?';

/** расставить: p — раскладка (в редакторе — та, что правят), edit — спрятанные видны бледными */
export function applyPad(p: Pad = now(), edit = false) {
  const ui = $('walkUI'); for (const e of ui.querySelectorAll<HTMLElement>('.pb')) if (!p[e.dataset.pb!]?.keys) e.remove();
  for (const id of [...BUILT, ...Object.keys(p).filter(id => p[id].keys)]) {
    const b = p[id] ?? {}; let e = BUILT.includes(id) ? $(id) : ui.querySelector<HTMLElement>(`.pb[data-pb="${id}"]`); if (!e) { e = document.createElement('button'); e.className = 'pb'; e.dataset.pb = id; $('jumpB').after(e); }
    if (b.keys) { const s = label(b); if (e.textContent !== s) e.textContent = s; e.style.setProperty('--n', String(Math.max(3, Math.max(...s.split(/\s+/).map(w => w.length))))); }
    const own = b.x !== undefined, s = e.style; s.scale = b.k && b.k !== 1 ? String(b.k) : ''; s.opacity = b.hide ? '.25' : b.o !== undefined ? String(b.o) : ''; s.display = b.hide && !edit ? 'none' : '';
    if (id !== 'stick') { s.left = own ? b.x! * 100 + '%' : ''; s.top = own ? b.y! * 100 + '%' : ''; s.right = s.bottom = own ? 'auto' : ''; s.translate = own ? '-50% -50%' : ''; }
    else { s.left = own ? b.x! * 100 + '%' : 'calc(var(--sx) + env(safe-area-inset-left))'; s.top = own ? b.y! * 100 + '%' : 'calc(100% - var(--sy) - env(safe-area-inset-bottom))'; }
  }
}
/** где касание — джойстик, точки экрана; r — радиус круга. Не двигали — прямоугольник вокруг его места, как отметил пользователь 2026-12-26 (в размерах круга, чтобы подходило к любому экрану) */
export function stickZone(p: Pad = now()) {
  const b = p.stick ?? {}; if (b.hide) return null; const s = $('stick'), was = s.hidden; s.hidden = false; const q = s.getBoundingClientRect(); s.hidden = was; const d = q.width, x = q.left + d / 2, y = q.top + d / 2;
  if (b.zone) return { x0: b.zone[0] * innerWidth, y0: b.zone[1] * innerHeight, x1: b.zone[2] * innerWidth, y1: b.zone[3] * innerHeight, r: d / 2 };
  return { x0: Math.max(0, x - d * 1.125), x1: Math.min(x + d * 1.575, b.x === undefined ? innerWidth * .6 : innerWidth), y0: Math.max(0, y - d * .775), y1: Math.min(innerHeight, y + d * .67), r: d / 2 };
}

// ─── НАЖАТИЯ СВОИХ КНОПОК ────────────────────────────────────────────────
/** открывают окно — по отпусканию: иначе палец «отпускал» бы уже в нём, а клавиатура телефона не показывалась */
const LATE = new Set(['inventory', 'chat', 'command', 'advancements', 'pause', 'f3'].map(codeOf));
const held = new Map<string, number | null>(); // кнопка → палец; null — залипла
/** нажатия кнопки: действие — его клавишей по умолчанию, клавиши — как настоящие и вместе, поэтому кнопка «Ctrl + G» — тоже сочетание */
const hits = (id: string, late: boolean) => { const l = now()[id]?.keys ?? [], slow = does(l.filter(k => k[0] === '=').map(k => k.slice(1))).some(c => LATE.has(c)); return l.filter(k => (k[0] === '=' ? slow : LATE.has(codeOf(k))) === late); };
const strikeAll = (l: string[], on: boolean) => { for (const k of on ? l : [...l].reverse()) { const c = codeOf(k); if (k[0] === '=') tapKey(k.slice(1), on); else if (c) strike(c, on); } };
const off = (id: string) => { held.delete(id); strikeAll(hits(id, false), false); $('walkUI').querySelector(`.pb[data-pb="${id}"]`)?.classList.remove('on'); };
export function padDown(e: HTMLElement, pointer: number) {
  const id = e.dataset.pb!; if (held.has(id)) return now()[id]?.stick ? off(id) : undefined;
  held.set(id, pointer); e.classList.add('on'); strikeAll(hits(id, false), true);
}
export function padUp(pointer: number, ok: boolean) {
  for (const [id, p] of [...held]) if (p === pointer) { if (now()[id]?.stick && hits(id, false).length) held.set(id, null); else off(id); if (ok) { const l = hits(id, true); strikeAll(l, true); strikeAll(l, false); } }
}
/** открылось окно, пауза — всё отпущено */ export const padOff = () => { for (const id of [...held.keys()]) off(id); };

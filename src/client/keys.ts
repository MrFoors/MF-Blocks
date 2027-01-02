// Свои клавиши и мышь (KeyMapping, MouseHandler, 26.3). Вся игра ждёт клавиш по умолчанию (E — инвентарь, ЛКМ — ломать), а этот слой стоит перед ней и подменяет нажатую на ту, которой ждут:
// назначил инвентарь на I — нажатие I приходит игре как E, а сама E молчит. Подключается первым (main.ts): его обработчик обязан сработать раньше остальных
import { gfx } from '../render/gfx.ts';
import { NAMES } from '../core/assets/mc.ts';
import { heard, paired } from './binds.ts';
export * from './binds.ts';

// ─── НАЗВАНИЯ ────────────────────────────────────────────────────────────
const MORE: Record<string, string> = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`', Comma: ',', Period: '.', Slash: '/' };
const WORD: Record<string, string> = { Space: 'space', ShiftLeft: 'left.shift', ShiftRight: 'right.shift', ControlLeft: 'left.control', ControlRight: 'right.control', AltLeft: 'left.alt', AltRight: 'right.alt', MetaLeft: 'left.win', MetaRight: 'right.win', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Tab: 'tab', Enter: 'enter', Backspace: 'backspace', CapsLock: 'caps.lock', Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'page.up', PageDown: 'page.down', ContextMenu: 'menu', Pause: 'pause', NumLock: 'num.lock', ScrollLock: 'scroll.lock', PrintScreen: 'print.screen', NumpadEnter: 'keypad.enter', NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract', NumpadMultiply: 'keypad.multiply', NumpadDivide: 'keypad.divide', NumpadDecimal: 'keypad.decimal' };
/** подпись клавиши — словами игры */
export function keyName(code: string): string {
  const N = NAMES as Record<string, string>, w = (k: string, d: string) => N[k] || d; if (!code) return w('key.keyboard.unknown', '—'); if (code.includes('+')) return shortKey(code);
  let m = /^Mouse(\d+)$/.exec(code); if (m) return m[1] === '0' ? w('key.mouse.left', 'Left Button') : m[1] === '1' ? w('key.mouse.middle', 'Middle Button') : m[1] === '2' ? w('key.mouse.right', 'Right Button') : w('key.mouse', 'Button %1$s').replace(/%(1\$)?s/, String(+m[1] + 1));
  m = /^(?:Key|Digit)(.)$/.exec(code); if (m) return m[1]; m = /^Numpad(\d)$/.exec(code); if (m) return w('key.keyboard.keypad.' + m[1], 'Keypad ' + m[1]);
  return MORE[code] ?? (WORD[code] ? w('key.keyboard.' + WORD[code], code) : code);
}

/** коротко, чтобы влезло на клавишу */
const SHORT: Record<string, string> = { Escape: 'Esc', Backspace: '⌫', Tab: 'Tab', CapsLock: 'Caps', Enter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'Shift R', ControlLeft: 'Ctrl', ControlRight: 'Ctrl R', AltLeft: 'Alt', AltRight: 'Alt R', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', ArrowRight: '→', Mouse3: 'M4', Mouse4: 'M5', Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn' };
export const shortKey = (c: string): string => c.includes('+') ? c.split('+').map(shortKey).join(' + ') : SHORT[c] ?? keyName(c);

// ─── ПОДМЕНА ─────────────────────────────────────────────────────────────
const made = new WeakSet<Event>();
/** событие — от кнопки на экране телефона: «Переключение» из настроек её не касается, у неё своё */ export const byPad = { on: false };
/** plain — без Ctrl и Shift: они часть сочетания, а не самого действия */
function emit(code: string, on: boolean, e?: KeyboardEvent | MouseEvent, plain = false) {
  const { ctrlKey, shiftKey, altKey, metaKey } = !plain && e || {} as KeyboardEvent, base = { bubbles: true, cancelable: true, ctrlKey, shiftKey, altKey, metaKey }; let ev: Event, at: Element = document.body;
  if (code.startsWith('Mouse')) { if (e && on && !byPad.on && (!document.pointerLockElement || (e as KeyboardEvent).repeat)) return; at = document.getElementById('walkUI')!; ev = new PointerEvent(on ? 'pointerdown' : 'pointerup', { ...base, pointerType: 'mouse', pointerId: 1, isPrimary: true, button: +code.slice(5), clientX: innerWidth / 2, clientY: innerHeight / 2 }); }
  else { ev = new KeyboardEvent(on ? 'keydown' : 'keyup', { ...base, code, key: code, repeat: !!(e as KeyboardEvent)?.repeat }); if (e && 'code' in e && e.target instanceof Element) at = e.target; }
  made.add(ev); at.dispatchEvent(ev);
}
/** нажать или отпустить за игрока (pad.ts); клавиша — по умолчанию, как её ждёт игра */
export function strike(code: string, on: boolean) { byPad.on = true; try { emit(code, on); } finally { byPad.on = false; } }
const binds = () => gfx.keys ?? {}, ghost = () => document.body.classList.contains('ghost');
/** что зажато сейчас, самими клавишами */ const held = new Set<string>();
/** что сделают эти клавиши, нажатые по очереди и вместе: с учётом «Назначения клавиш» */
export const does = (raws: string[]) => raws.flatMap((c, i) => heard(c, binds(), ghost(), raws.slice(0, i)) ?? [c]);
type Down = { to: string[], with: string[] }; const down = new Map<string, Down>();
function press(raw: string, on: boolean, e?: KeyboardEvent | MouseEvent, d?: Down) {
  if (on) { if (!d) return; down.set(raw, d); for (const c of d.to) emit(c, true, e, !!d.with.length); return; }
  const was = down.get(raw); down.delete(raw); for (const c of was?.to ?? []) emit(c, false, e, !!was!.with.length);
}
/** отпустили клавишу — кончились и сочетания с ней */
const part = (raw: string, e?: KeyboardEvent | MouseEvent) => { const r = raw.replace(/^(Shift|Control)Right$/, '$1Left'); for (const [k, d] of [...down]) if (d.with.includes(r)) press(k, false, e); };
const find = (raw: string): Down | null => { const two = paired(raw, binds(), ghost(), held); if (two) return two; const to = heard(raw, binds(), ghost()); return to && { to, with: [] }; };
/** нажать саму клавишу (кнопка «G» на экране): идёт той же дорогой, что с клавиатуры */
export function tapKey(raw: string, on: boolean) {
  byPad.on = true; try {
    if (!raw.startsWith('Mouse')) document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { bubbles: true, cancelable: true, code: raw, key: raw }));
    else if (on) { press(raw, true, undefined, find(raw) ?? { to: [raw], with: [] }); held.add(raw); } else { held.delete(raw); part(raw); press(raw, false); }
  } finally { byPad.on = false; }
}
if (globalThis.document) {
  let f3 = false; const hid = (id: string) => document.getElementById(id)?.hidden !== false;
  /** идёт игра: не меню, не пауза, не настройки; в поле ввода клавиши — тексту */
  const live = (e: Event) => document.body.classList.contains('walking') && hid('set') && hid('pauseW') && !/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement)?.tagName ?? '');
  addEventListener('keydown', e => {
    if (made.has(e)) return; if (e.code === 'F3') f3 = true; if (!live(e) || f3) return; // с F3 — сочетания отладки: они по самим клавишам
    const was = e.repeat ? down.get(e.code) : undefined, d = was ?? find(e.code); held.add(e.code); if (!d) return; e.stopImmediatePropagation(); e.preventDefault(); press(e.code, true, e, d);
  }, true);
  addEventListener('keyup', e => {
    if (made.has(e)) return; if (e.code === 'F3') f3 = false; held.delete(e.code); part(e.code, e); if (!down.has(e.code)) return; e.stopImmediatePropagation(); e.preventDefault(); press(e.code, false, e);
  }, true);
  addEventListener('blur', () => { f3 = false; held.clear(); for (const k of [...down.keys()]) press(k, false); });
  // мышь захвачена: нажатия берём из mousedown — pointerdown приходит только на первую кнопку, и ПКМ при зажатой ЛКМ терялась
  for (const t of ['pointerdown', 'pointerup'] as const) addEventListener(t, e => { if (!made.has(e) && e.pointerType === 'mouse' && document.pointerLockElement) e.stopImmediatePropagation(); }, true);
  addEventListener('mousedown', e => { const raw = 'Mouse' + e.button; if (!document.pointerLockElement) return; e.preventDefault(); press(raw, true, e, find(raw) ?? { to: [raw], with: [] }); held.add(raw); }, true);
  addEventListener('mouseup', e => { const raw = 'Mouse' + e.button; held.delete(raw); part(raw, e); if (!down.has(raw)) return; e.preventDefault(); press(raw, false, e); }, true);
}

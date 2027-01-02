// Свои клавиши и мышь (KeyMapping, MouseHandler, 26.3). Вся игра ждёт клавиш по умолчанию (E — инвентарь, ЛКМ — ломать), а этот слой стоит перед ней и подменяет нажатую на ту, которой ждут:
// назначил инвентарь на I — нажатие I приходит игре как E, а сама E молчит. Подключается первым (main.ts): его обработчик обязан сработать раньше остальных
import { gfx } from '../render/gfx.ts';
import { NAMES } from '../core/assets/mc.ts';
import { heard } from './binds.ts';
export * from './binds.ts';

// ─── НАЗВАНИЯ ────────────────────────────────────────────────────────────
const MORE: Record<string, string> = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`', Comma: ',', Period: '.', Slash: '/' };
const WORD: Record<string, string> = { Space: 'space', ShiftLeft: 'left.shift', ShiftRight: 'right.shift', ControlLeft: 'left.control', ControlRight: 'right.control', AltLeft: 'left.alt', AltRight: 'right.alt', MetaLeft: 'left.win', MetaRight: 'right.win', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Tab: 'tab', Enter: 'enter', Backspace: 'backspace', CapsLock: 'caps.lock', Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'page.up', PageDown: 'page.down', ContextMenu: 'menu', Pause: 'pause', NumLock: 'num.lock', ScrollLock: 'scroll.lock', PrintScreen: 'print.screen', NumpadEnter: 'keypad.enter', NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract', NumpadMultiply: 'keypad.multiply', NumpadDivide: 'keypad.divide', NumpadDecimal: 'keypad.decimal' };
/** подпись клавиши — словами игры */
export function keyName(code: string): string {
  const N = NAMES as Record<string, string>, w = (k: string, d: string) => N[k] || d; if (!code) return w('key.keyboard.unknown', '—');
  let m = /^Mouse(\d+)$/.exec(code); if (m) return m[1] === '0' ? w('key.mouse.left', 'Left Button') : m[1] === '1' ? w('key.mouse.middle', 'Middle Button') : m[1] === '2' ? w('key.mouse.right', 'Right Button') : w('key.mouse', 'Button %1$s').replace(/%(1\$)?s/, String(+m[1] + 1));
  m = /^(?:Key|Digit)(.)$/.exec(code); if (m) return m[1]; m = /^Numpad(\d)$/.exec(code); if (m) return w('key.keyboard.keypad.' + m[1], 'Keypad ' + m[1]);
  return MORE[code] ?? (WORD[code] ? w('key.keyboard.' + WORD[code], code) : code);
}

// ─── ПОДМЕНА ─────────────────────────────────────────────────────────────
const made = new WeakSet<Event>();
/** событие — от кнопки на экране телефона: «Переключение» из настроек её не касается, у неё своё */ export const byPad = { on: false };
function emit(code: string, on: boolean, e?: KeyboardEvent | MouseEvent) {
  const { ctrlKey, shiftKey, altKey, metaKey } = e ?? {} as KeyboardEvent, base = { bubbles: true, cancelable: true, ctrlKey, shiftKey, altKey, metaKey }; let ev: Event, at: Element = document.body;
  if (code.startsWith('Mouse')) { if (e && on && !byPad.on && (!document.pointerLockElement || (e as KeyboardEvent).repeat)) return; at = document.getElementById('walkUI')!; ev = new PointerEvent(on ? 'pointerdown' : 'pointerup', { ...base, pointerType: 'mouse', pointerId: 1, isPrimary: true, button: +code.slice(5), clientX: innerWidth / 2, clientY: innerHeight / 2 }); }
  else { ev = new KeyboardEvent(on ? 'keydown' : 'keyup', { ...base, code, key: code, repeat: !!(e as KeyboardEvent)?.repeat }); if (e && 'code' in e && e.target instanceof Element) at = e.target; }
  made.add(ev); at.dispatchEvent(ev);
}
/** нажать или отпустить за игрока (pad.ts); клавиша — по умолчанию, как её ждёт игра */
export function strike(code: string, on: boolean) { byPad.on = true; try { emit(code, on); } finally { byPad.on = false; } }
/** что сделает сама клавиша: с учётом «Назначения клавиш», как настоящая */
export const does = (raw: string) => heard(raw, gfx.keys ?? {}, document.body.classList.contains('ghost')) ?? [raw];
/** нажать саму клавишу (кнопка «G» на экране): идёт той же дорогой, что с клавиатуры */
export function tapKey(raw: string, on: boolean) {
  byPad.on = true; try { if (raw.startsWith('Mouse')) for (const c of does(raw)) emit(c, on); else document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { bubbles: true, cancelable: true, code: raw, key: raw })); } finally { byPad.on = false; }
}
if (globalThis.document) {
  const down = new Map<string, string[]>(); let f3 = false;
  const hid = (id: string) => document.getElementById(id)?.hidden !== false, ghost = () => document.body.classList.contains('ghost');
  /** идёт игра: не меню, не пауза, не настройки; в поле ввода клавиши — тексту */
  const live = (e: Event) => document.body.classList.contains('walking') && hid('set') && hid('pauseW') && !/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement)?.tagName ?? '');
  const press = (raw: string, on: boolean, e: KeyboardEvent | MouseEvent, to: string[] | null) => { if (on) { if (to) down.set(raw, to); } else { to = down.get(raw) ?? to; down.delete(raw); } for (const c of to ?? []) emit(c, on, e); };
  for (const t of ['keydown', 'keyup'] as const) addEventListener(t, e => {
    if (made.has(e)) return; const on = t === 'keydown'; if (e.code === 'F3') f3 = on; const held = down.has(e.code); if (on ? !live(e) || f3 : !held) return; // с F3 — сочетания отладки: они по самим клавишам
    const to = on ? held && e.repeat ? down.get(e.code)! : heard(e.code, gfx.keys ?? {}, ghost()) : []; if (!to) return; e.stopImmediatePropagation(); e.preventDefault(); press(e.code, on, e, to);
  }, true);
  addEventListener('blur', () => { f3 = false; down.clear(); });
  // мышь захвачена: нажатия берём из mousedown — pointerdown приходит только на первую кнопку, и ПКМ при зажатой ЛКМ терялась
  for (const t of ['pointerdown', 'pointerup'] as const) addEventListener(t, e => { if (!made.has(e) && e.pointerType === 'mouse' && document.pointerLockElement) e.stopImmediatePropagation(); }, true);
  for (const t of ['mousedown', 'mouseup'] as const) addEventListener(t, e => {
    const raw = 'Mouse' + e.button, on = t === 'mousedown'; if (on ? !document.pointerLockElement : !down.has(raw)) return; e.preventDefault(); press(raw, on, e, heard(raw, gfx.keys ?? {}, ghost()) ?? [raw]);
  }, true);
}

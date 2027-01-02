// Правила своих клавиш и мыши (KeyMapping, MouseHandler, 26.3) — без страницы: их проверяет tests/keys.test.ts. Кто слушает нажатия — keys.ts
/** разделы в порядке игры: действие → клавиша по умолчанию; нет клавиши — этого у нас ещё нет (серым) */
export const GROUPS: [string, [string, string?][]][] = [
  ['movement', [['forward', 'KeyW'], ['left', 'KeyA'], ['back', 'KeyS'], ['right', 'KeyD'], ['jump', 'Space'], ['sneak', 'ShiftLeft'], ['sprint', 'ControlLeft']]],
  ['misc', [['advancements', 'KeyL'], ['togglePerspective', 'F5'], ['screenshot'], ['smoothCamera'], ['toggleGui'], ['quickActions'], ['toggleSpectatorShaderEffects']]],
  ['multiplayer', [['chat', 'KeyT'], ['command', 'Slash'], ['playerlist'], ['friends'], ['socialInteractions']]],
  ['gameplay', [['attack', 'Mouse0'], ['use', 'Mouse2'], ['pickItem', 'Mouse1']]],
  ['inventory', [['inventory', 'KeyE'], ['swapOffhand', 'KeyF'], ['drop', 'KeyQ'], ...Array.from({ length: 9 }, (_, i) => ['hotbar.' + (i + 1), 'Digit' + (i + 1)] as [string, string])]],
  ['creative', [['saveToolbarActivator'], ['loadToolbarActivator']]],
  ['spectator', [['spectatorHotbar', 'Mouse1'], ['spectatorOutlines']]],
];
export const KEYS = new Map(GROUPS.flatMap(([, l]) => l).filter((a): a is [string, string] => !!a[1]));
export type Binds = Record<string, string>; // действие → клавиша; '' — снята; нет записи — по умолчанию
export const boundTo = (id: string, b: Binds) => b[id] ?? KEYS.get(id)!;
/** правые Shift и Ctrl у нас работали всегда — пока действие на своей клавише и их самих никуда не назначили */
const TWIN: Record<string, string> = { ShiftRight: 'ShiftLeft', ControlRight: 'ControlLeft' };
/** что услышит игра вместо нажатой клавиши; null — ничего не менять. Одна клавиша на двух действиях — сработают оба, как в игре */
export function heard(raw: string, b: Binds, ghost = false): string[] | null {
  const to = [...new Set([...KEYS].filter(([id]) => boundTo(id, b) === raw && id !== (ghost ? 'pickItem' : 'spectatorHotbar')).map(([, d]) => d))];
  if (to.length) return to.length === 1 && to[0] === raw ? null : to;
  const d = TWIN[raw] ?? raw, mine = [...KEYS].filter(([, k]) => k === d); return !mine.length || d !== raw && mine.some(([id]) => boundTo(id, b) === d) ? null : []; // своё действие отсюда ушло — клавиша молчит
}
/** с кем ещё делит клавишу (KeyBindsList: обе по умолчанию — не в счёт) */
export const clash = (id: string, b: Binds) => { const k = boundTo(id, b); return k ? [...KEYS].filter(([o, d]) => o !== id && boundTo(o, b) === k && (d !== k || KEYS.get(id) !== k)).map(([o]) => o) : []; };

// ─── МЫШЬ ────────────────────────────────────────────────────────────────
/** чувствительность 0…200 % → множитель поворота: 100 % — 1 (MouseHandler.turnPlayer) */ export const turnBy = (pct: number) => (pct / 200 * .6 + .2) ** 3 * 8;
/** колесо −200…100 → множитель 0,01…10 (Options.logMouse) */ export const wheelBy = (v: number) => 10 ** (v / 100);
/** колесо копится: мелкие шажки тачпада складываются в целые (ScrollWheelHandler) */
export class Wheel { private sum = 0; roll(d: number) { if (this.sum && Math.sign(d) !== Math.sign(this.sum)) this.sum = 0; const n = Math.trunc(this.sum += d); this.sum -= n; return n; } }

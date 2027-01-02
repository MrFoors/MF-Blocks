// Правила своих клавиш и мыши (KeyMapping, MouseHandler, 26.3) — без страницы: их проверяет tests/keys.test.ts. Кто слушает нажатия — keys.ts
/** разделы в порядке игры: действие → клавиша по умолчанию; нет клавиши — этого у нас ещё нет (серым) */
export const GROUPS: [string, [string, string?][]][] = [
  ['movement', [['forward', 'KeyW'], ['left', 'KeyA'], ['back', 'KeyS'], ['right', 'KeyD'], ['jump', 'Space'], ['sneak', 'ShiftLeft'], ['sprint', 'ControlLeft']]],
  ['misc', [['advancements', 'KeyL'], ['togglePerspective', 'F5'], ['screenshot', 'F2'], ['smoothCamera'], ['toggleGui', 'F1'], ['quickActions'], ['toggleSpectatorShaderEffects']]],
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
/** сочетание — две клавиши через «+» (просил пользователь 2027-01-02; в самой Java такого нет). Порядок не важен, правый Ctrl — как левый */
const same1 = (k: string) => TWIN[k] ?? k;
export const chord = (a: string, c: string) => same1(a) === same1(c) ? same1(a) : same1(a) + '+' + same1(c);
const alike = (a: string, c: string) => a === c || a.includes('+') && a.split('+').reverse().join('+') === c;
const acts = (ghost: boolean) => [...KEYS].filter(([id]) => id !== (ghost ? 'pickItem' : 'spectatorHotbar'));
/** нажали raw, пока держат held: действия на этих двух клавишах вместе; нет таких — null */
export function paired(raw: string, b: Binds, ghost: boolean, held: Iterable<string>): { to: string[], with: string[] } | null {
  const r = same1(raw), h = new Set([...held].map(same1)), to = new Set<string>(), w = new Set<string>(); if (!h.size) return null;
  for (const [id, d] of acts(ghost)) { const p = boundTo(id, b).split('+'); if (p.length !== 2 || !p.includes(r)) continue; const o = p[0] === r ? p[1] : p[0]; if (h.has(o)) { to.add(d); w.add(o); } }
  return to.size ? { to: [...to], with: [...w] } : null;
}
/** что услышит игра вместо нажатой клавиши; null — ничего не менять. Одна клавиша на двух действиях — сработают оба, как в игре. Сочетание главнее одиночной */
export function heard(raw: string, b: Binds, ghost = false, held: Iterable<string> = []): string[] | null {
  const two = paired(raw, b, ghost, held); if (two) return two.to;
  const to = [...new Set(acts(ghost).filter(([id]) => boundTo(id, b) === raw).map(([, d]) => d))];
  if (to.length) return to.length === 1 && to[0] === raw ? null : to;
  const d = same1(raw), mine = [...KEYS].filter(([, k]) => k === d); return !mine.length || d !== raw && mine.some(([id]) => boundTo(id, b) === d) ? null : []; // своё действие отсюда ушло — клавиша молчит
}
/** с кем ещё делит клавишу (KeyBindsList: обе по умолчанию — не в счёт) */
export const clash = (id: string, b: Binds) => { const k = boundTo(id, b); return k ? [...KEYS].filter(([o, d]) => o !== id && alike(boundTo(o, b), k) && (d !== k || KEYS.get(id) !== k)).map(([o]) => o) : []; };

// ─── МЫШЬ ────────────────────────────────────────────────────────────────
/** чувствительность 0…200 % → множитель поворота: 100 % — 1 (MouseHandler.turnPlayer) */ export const turnBy = (pct: number) => (pct / 200 * .6 + .2) ** 3 * 8;
/** колесо −200…100 → множитель 0,01…10 (Options.logMouse) */ export const wheelBy = (v: number) => 10 ** (v / 100);
/** колесо копится: мелкие шажки тачпада складываются в целые (ScrollWheelHandler) */
export class Wheel { private sum = 0; roll(d: number) { if (this.sum && Math.sign(d) !== Math.sign(this.sum)) this.sum = 0; const n = Math.trunc(this.sum += d); this.sum -= n; return n; } }

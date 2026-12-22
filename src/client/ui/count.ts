// Выбор количества пальцем (решено пользователем 2026-12-22): число над слотом, палец влево-вправо — меньше или больше; у края экрана число
// бежит само (дальше вести некуда). Выбросить из хотбара (hotbar.ts), взять из вкладки (inventory.ts) и из любого слота (slots.ts)
/** вся стопка — за 220 пикселей, но одна штука — не больше 24 */
export const dragCount = (n: number, dx: number, max: number) => Math.max(0, Math.min(max, n + Math.round(dx / Math.min(24, 220 / max))));
const EDGE = 26; let el: HTMLElement | null = null;
export class Count {
  n: number; max: number; private from: [number, number] | null = null; private at: () => [number, number]; private timer: any = 0; private dir = 0;
  /** at — где показать (середина, низ числа); auto — пока палец стоит, число само растёт */
  constructor(n: number, max: number, at: () => [number, number], auto = false) { this.n = n; this.max = max; this.at = at; this.dir = auto ? 1 : 0; this.show(); if (auto) this.run(); }
  private run() { clearInterval(this.timer); this.timer = setInterval(() => { const n = Math.max(0, Math.min(this.max, this.n + this.dir)); if (n !== this.n) { this.n = n; this.show(); } }, Math.max(35, Math.min(220, 2400 / this.max))); }
  move(x: number) {
    const edge = x < EDGE ? -1 : x > innerWidth - EDGE ? 1 : 0;
    if (edge) { if (this.dir !== edge || this.from) { this.dir = edge; this.from = null; this.run(); } return; }
    if (this.dir || !this.from) { clearInterval(this.timer); this.dir = 0; this.from = [this.n, x]; return; }
    const n = dragCount(this.from[0], x - this.from[1], this.max); if (n !== this.n) { this.n = n; this.show(); }
    if (n === 0 || n === this.max) { this.from = [n, x]; } // упёрся — назад считает сразу
  }
  end() { clearInterval(this.timer); if (el) el.hidden = true; return this.n; }
  private show() {
    if (!el) { el = Object.assign(document.createElement('div'), { id: 'dropN' }); document.body.append(el); }
    el.innerHTML = `${this.n || '✕'}<small> / ${this.max}</small><i style="--w:${this.n / this.max * 100}%"></i>`; el.classList.toggle('no', !this.n); el.hidden = false;
    const [x, y] = this.at(), w = el.offsetWidth / 2 + 4; el.style.left = Math.max(w, Math.min(innerWidth - w, x)) + 'px'; el.style.top = Math.max(el.offsetHeight + 4, y) + 'px';
  }
}

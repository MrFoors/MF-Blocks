// Мини-игра на время загрузки мира: блок-бегун прыгает через кактусы (как динозаврик в Chrome).
// Тап / пробел — прыжок (держишь — выше). Скорость растёт. Рекорд — в localStorage.
const VW = 320, VH = 120, GROUND = 100;           // логические пиксели, рисуем крупно и чётко
const BEST = 'mfb-runner-best';

type Ob = { x: number, w: number, h: number, kind: 'cactus' | 'block' };

export class Runner {
  cv: HTMLCanvasElement; g: CanvasRenderingContext2D;
  y = 0; vy = 0; held = false; dead = false; played = false; running = false;
  t = 0; speed = 0; score = 0; best = 0; next = 0; obs: Ob[] = []; clouds: number[][] = []; raf = 0; last = 0; blink = 0;
  onDeath: (() => void) | null = null;

  constructor(cv: HTMLCanvasElement) {
    this.cv = cv; this.g = cv.getContext('2d');
    cv.width = VW; cv.height = VH;
    const down = (e: Event) => { e.preventDefault(); this.press(); }, up = () => { this.held = false; };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    addEventListener('keydown', e => { if (!this.running || !/Space|ArrowUp|KeyW/.test(e.code)) return; e.preventDefault(); if (!e.repeat) this.press(); });
    addEventListener('keyup', e => { if (/Space|ArrowUp|KeyW/.test(e.code)) this.held = false; });
  }
  private reset() {
    this.y = 0; this.vy = 0; this.dead = false; this.t = 0; this.speed = 150; this.score = 0; this.next = .9; this.obs = [];
    this.clouds = [[60, 22], [190, 34], [290, 16]];
    try { this.best = +(localStorage.getItem(BEST) || 0); } catch { this.best = 0; }
  }
  start() { this.reset(); this.played = false; this.running = true; this.last = performance.now(); cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(t => this.frame(t)); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); this.saveBest(); }
  private saveBest() { const s = Math.floor(this.score); if (s > this.best) { this.best = s; try { localStorage.setItem(BEST, String(s)); } catch {} } } // и при выходе в мир, не только при проигрыше
  private press() {
    if (!this.running) return;
    if (this.dead) { this.reset(); return; }                     // ещё раз
    this.held = true; this.played = true;
    if (this.y === 0) this.vy = 330;                             // прыжок только с земли
  }
  private frame(now: number) {
    if (!this.running) return;
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now;
    if (!this.dead) this.step(dt);
    this.draw();
    this.raf = requestAnimationFrame(t => this.frame(t));
  }
  private step(dt: number) {
    this.t += dt; this.speed = 150 + Math.min(170, this.t * 6); this.score += dt * this.speed / 12;
    // прыжок: держишь — летишь выше (слабее гравитация на подъёме)
    this.vy -= (this.held && this.vy > 0 ? 620 : 1250) * dt; this.y = Math.max(0, this.y + this.vy * dt); if (this.y === 0) this.vy = 0;
    for (const o of this.obs) o.x -= this.speed * dt;
    this.obs = this.obs.filter(o => o.x + o.w > -10);
    for (const c of this.clouds) { c[0] -= this.speed * .15 * dt; if (c[0] < -30) { c[0] = VW + 20; c[1] = 10 + Math.random() * 30; } }
    if ((this.next -= dt) <= 0) {
      const r = Math.random(), big = this.t > 12 && r < .3;
      this.obs.push(r < .75 ? { x: VW + 10, w: big ? 18 : 9, h: big ? 16 : 10 + Math.round(Math.random() * 8), kind: 'cactus' } : { x: VW + 10, w: 12, h: 12, kind: 'block' });
      this.next = .7 + Math.random() * .9 - Math.min(.35, this.t / 120);
    }
    const px = 30, py = GROUND - 14 - this.y; // хитбокс чуть меньше картинки — честнее
    for (const o of this.obs) if (px + 12 > o.x + 1 && px + 2 < o.x + o.w - 1 && py + 14 > GROUND - o.h + 1) this.die();
  }
  private die() {
    this.dead = true; this.saveBest();
    this.onDeath?.();
  }
  private draw() {
    const g = this.g;
    g.fillStyle = '#1b1e24'; g.fillRect(0, 0, VW, VH);
    g.fillStyle = '#2b3038'; for (const [x, y] of this.clouds) { g.fillRect(x, y, 22, 6); g.fillRect(x + 5, y - 4, 12, 4); }
    // земля: трава с пикселями грязи
    g.fillStyle = '#5f9b3a'; g.fillRect(0, GROUND, VW, 3); g.fillStyle = '#6b4a2e'; g.fillRect(0, GROUND + 3, VW, VH - GROUND - 3);
    g.fillStyle = '#7d5a3a'; const off = (this.t * this.speed) % 16; for (let x = -off; x < VW; x += 16) g.fillRect(x, GROUND + 8, 3, 2), g.fillRect(x + 8, GROUND + 13, 2, 2);
    for (const o of this.obs) {
      if (o.kind === 'cactus') { g.fillStyle = '#2f7d32'; g.fillRect(o.x, GROUND - o.h, o.w, o.h); g.fillStyle = '#1f5e23'; for (let y = GROUND - o.h + 2; y < GROUND; y += 4) g.fillRect(o.x + 2, y, 1, 1), g.fillRect(o.x + o.w - 3, y + 2, 1, 1); }
      else { g.fillStyle = '#7e7e7e'; g.fillRect(o.x, GROUND - o.h, o.w, o.h); g.fillStyle = '#6a6a6a'; g.fillRect(o.x + 2, GROUND - o.h + 3, 3, 2); g.fillRect(o.x + 7, GROUND - o.h + 8, 3, 2); }
    }
    // блок-бегун: трава сверху, земля, глазки (моргает)
    const px = 30, py = Math.round(GROUND - 14 - this.y);
    g.fillStyle = '#6b4a2e'; g.fillRect(px, py, 14, 14); g.fillStyle = '#5f9b3a'; g.fillRect(px, py, 14, 4); g.fillRect(px, py + 4, 2, 1); g.fillRect(px + 6, py + 4, 3, 1); g.fillRect(px + 12, py + 4, 2, 2);
    this.blink = (this.blink + 1) % 180; const eye = this.dead ? 1 : this.blink < 6 ? 1 : 3;
    g.fillStyle = '#fff'; g.fillRect(px + 7, py + 6, 3, eye); g.fillRect(px + 11, py + 6, 2, eye);
    if (!this.dead && eye === 3) { g.fillStyle = '#111'; g.fillRect(px + 8, py + 7, 2, 2); g.fillRect(px + 12, py + 7, 1, 2); }
    // счёт
    g.fillStyle = '#9aa0aa'; g.font = '9px monospace'; g.textAlign = 'right';
    g.fillText('HI ' + String(this.best).padStart(5, '0') + '  ' + String(Math.floor(this.score)).padStart(5, '0'), VW - 6, 12);
    if (this.dead) { g.textAlign = 'center'; g.fillStyle = '#e8eaee'; g.font = 'bold 11px monospace'; g.fillText('GAME OVER', VW / 2, 50); g.font = '9px monospace'; g.fillStyle = '#9aa0aa'; g.fillText('↻', VW / 2, 64); }
    else if (!this.played) { g.textAlign = 'center'; g.fillStyle = '#9aa0aa'; g.font = '9px monospace'; g.fillText('▲', VW / 2, 56); }
  }
}

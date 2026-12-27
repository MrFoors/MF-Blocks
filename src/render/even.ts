// РОВНЫЙ ШАГ. Видеокарте нужно 26–45 мс на кадр — кадры выходят через 17, 33 и 50 мс вперемешку: FPS выше, а видно рывки (заметил пользователь 2026-12-27). Тогда рисуем ровно 30 в секунду;
// экран чаще 100 Гц, а игра не успевает на каждый такт — ровно 60. Кадр готов за 20 мс (или 6 — для частого экрана) — через время пробуем без шага; не вышло — следующая проба вдвое позже.
// ponytail: 45–59 FPS остаются как есть — ровно там было бы только 30; на экране 90 Гц шага 60 нет
export class Even {
  /** шаг, мс; 0 — рисуем каждый такт */ step = 0;
  private gaps: number[] = []; private last = 0; private drawn = 0; private from = 0; private n = 0; private quick = 0; private bad = 0; private calm = 0; private wait = 4; private busy = false;
  /** такт экрана: true — этот такт пропускаем */
  tick(t: number) {
    if (t > this.last) this.gaps.push(t - this.last); this.last = t; if (this.gaps.length > 60) this.gaps.shift();
    if (t - this.from >= 1000) this.second(t);
    return this.step > 0 && t - this.drawn < this.step - 4;
  }
  private second(t: number) {
    const len = t - this.from, fps = this.n * 1000 / len, hz = 1000 / [...this.gaps].sort((a, b) => a - b)[this.gaps.length >> 2];
    if (!this.step) {
      const to = !this.busy || len > 1500 ? 0 : fps > 22 && fps < 38 ? 1000 / 30 : hz > 100 && fps > 45 && fps < hz * .85 ? 1000 / 60 : 0; this.calm++; this.bad = to ? this.bad + 1 : 0;
      if (this.bad > 1) { this.wait = this.calm < 8 ? Math.min(60, this.wait * 2) : 4; this.step = to; this.bad = this.calm = 0; }
    } else { this.calm = this.n && this.quick > this.n * .9 ? this.calm + 1 : 0; if (this.calm >= this.wait) { this.step = 0; this.calm = 0; } }
    this.from = t; this.n = this.quick = 0; this.busy = false;
  }
  /** видеокарта ещё занята прежними кадрами — такт пропал */ full() { this.busy = true; }
  draw(t: number) { this.drawn = t; this.n++; }
  /** через сколько после кадра спросить, готов ли он */ get soon() { return this.step > 20 ? 20 : 6; }
  /** к этому времени кадр готов */ ready() { this.quick++; }
}

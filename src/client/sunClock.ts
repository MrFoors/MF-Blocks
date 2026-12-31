/** ПЛАВНЫЕ ЧАСЫ НЕБА. Ядро присылает время раз в 10 секунд, между вестями считаем сами в его темпе. Раньше время было «последняя весть + прошло / длина тика»: ядро то успевает, то нет, длина тика меняется —
 *  и всё накопленное с последней вести пересчитывалось разом: Луна прыгала вверх и вниз почти на 40 тиков (заметил пользователь 2026-12-31). Теперь время только прибавляется, а расхождение с ядром уходит понемногу */
export class SunClock {
  t = 1000; run = false; /** сколько тиков ещё догнать (или подождать) */ owe = 0; private at = 0;
  /** сейчас: now — часы игры, мс; beat — сколько мс длится тик ядра */
  now(now: number, beat: number) {
    const step = this.run ? Math.max(0, now - this.at) / beat : 0; this.at = now; if (!step) return this.t;
    const fix = Math.max(-step / 2, Math.min(step / 2, this.owe)); this.owe -= fix; return this.t += step + fix; // не быстрее чем в полтора раза и не медленнее чем вдвое: на глаз не видно, назад не идёт никогда
  }
  /** весть ядра; true — часы переставили: ставим сразу */
  set(t: number, run: boolean, now: number, beat: number) {
    const diff = t - this.now(now, beat), jump = Math.abs(diff) > 40 || run !== this.run; this.run = run; if (jump || !run) { this.t = t; this.owe = 0; } else this.owe = diff; return jump;
  }
}

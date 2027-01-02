// Когда какая музыка играет (MusicManager): паузы, смена, затухание. Без браузера — сам звук даёт music.ts
/** событие, пауза до него от и до (тики), обрывает ли другую */ export type Tune = [ev: string, min: number, max: number, cuts?: boolean];
/** «Периодичность музыки»: дольше стольких тиков тишины не бывает */ export type Often = 'default' | 'frequent' | 'constant'; const MOST = { default: 24000, frequent: 12000, constant: 0 };
export const MENU: Tune = ['music.menu', 20, 600, true], GAME: Tune = ['music.game', 12000, 24000], CREATIVE: Tune = ['music.creative', 12000, 24000], END: Tune = ['music.end', 6000, 24000, true], BOSS: Tune = ['music.dragon', 0, 0, true];
export type Player = { play: (ev: string) => void, stop: () => void, /** ещё звучит или качается */ active: () => boolean, gain: (v: number) => void };

export class Score {
  private p: Player; private now: string | null = null; private gain = 1; /** тиков до следующей */ wait = 100; often: Often = 'default'; private dice: () => number;
  constructor(p: Player, dice = Math.random) { this.p = p; this.dice = dice; }
  private roll(a: number, b: number) { return a + Math.floor(this.dice() * (Math.max(a, b) - a + 1)); }
  private next(t: Tune | null) { const most = MOST[this.often]; return !t ? most : this.often === 'constant' ? 100 : this.roll(Math.min(t[1], most), Math.min(t[2], most)); }
  /** t — что подходит к месту, volume — громкость музыки в биоме (в бледном саду 0), ready — не загрузка и звук разрешён */
  tick(t: Tune | null, volume = 1, ready = true) {
    if (this.now && this.gain !== volume && !this.fade(t, volume)) return;
    if (!t) { this.wait = Math.max(this.wait, 100); return; }
    if (this.now) {
      if (t[3] && t[0] !== this.now) { this.p.stop(); this.wait = this.roll(0, Math.floor(t[1] / 2)); }
      if (!this.p.active()) { this.now = null; this.wait = Math.min(this.wait, this.next(t)); }
    }
    this.wait = Math.min(this.wait, t[2]); if (this.now || !ready || --this.wait > 0) return;
    this.now = t[0]; this.p.play(t[0]); this.wait = Infinity;
  }
  /** другое измерение: музыка обрывается */
  stop(t: Tune | null) { if (this.now) { this.p.stop(); this.now = null; } this.wait = this.next(t) + 100; }
  /** сменили периодичность */ reset(t: Tune | null, often: Often) { this.often = often; this.wait = this.next(t); }
  private fade(t: Tune | null, to: number) {
    let g = this.gain; if (g < to) g = Math.min(to, g + Math.max(5e-4, Math.min(.005, g))); else { g = .03 * to + .97 * g; if (Math.abs(g - to) < 1e-4 || g < to) g = to; }
    this.gain = Math.max(0, Math.min(1, g)); if (this.gain <= 1e-4) { this.stop(t); return false; } this.p.gain(this.gain); return true;
  }
}

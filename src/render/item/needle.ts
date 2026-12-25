// Стрелка компаса, возвратного компаса и часов (CompassAngleState, Time, NeedleDirectionHelper): качается к цели, без цели — крутится наугад.
// Кадр — своя модель (compass_00…31, recovery_compass_00…31, clock_00…63). Куда показывать, решает client/item/compass.ts
const mod = (v: number) => ((v % 1) + 1) % 1;
/** NeedleDirectionHelper.standardWobbler: раз в тик на десятую ближе к цели, с размахом k */
export class Wobbler {
  turn = 0; private speed = 0; private k: number; constructor(k: number) { this.k = k; }
  tick(to: number) { this.speed = (this.speed + (mod(to - this.turn + .5) - .5) * .1) * this.k; this.turn = mod(this.turn + this.speed); return this.turn; }
}
/** номер кадра из n: 0 — цель впереди (у часов — полдень) */
export const frameOf = (turn: number, n: number) => Math.floor(mod(turn) * n + .5) % n;
/** доля оборота от севера карты до цели: x, z — от игрока */
export const bearing = (x: number, z: number) => Math.atan2(z, x) / (2 * Math.PI);
/** стрелка при повороте игрока yaw (градусы): к чему стремится качание */
export const facing = (yaw: number) => .5 - (mod(yaw / 360) - .25);
/** модель кадра: у компасов нулевой кадр — шестнадцатый */
export const model = (kind: string, i: number) => `${kind}_${String(kind === 'clock' ? i : (i + 16) % 32).padStart(2, '0')}`;

/** какие кадры сейчас: предмет (с вариантом) → модель */
export const needles: { now: (name: string) => string | undefined } = { now: () => undefined };

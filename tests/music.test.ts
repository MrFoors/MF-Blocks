// Музыка: паузы, смена и затухание — как MusicManager
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOSS, END, GAME, MENU, Score, type Tune } from '../src/client/score.ts';

const rig = (dice = () => .5) => { const log: string[] = [], s = { on: false, g: 1 }, m = new Score({ play: ev => { s.on = true; log.push(ev); }, stop: () => { s.on = false; log.push('стоп'); }, active: () => s.on, gain: v => { s.g = v; } }, dice); return { log, s, m, run: (t: Tune | null, n: number, v = 1, ready = true) => { let i = 0; for (; i < n; i++) { const was = log.length; m.tick(t, v, ready); if (log.length > was) return i + 1; } return 0; } }; };
test('первая — через 5 секунд, следующая — через 10–20 минут; частая и постоянная — раньше', () => {
  const a = rig(); assert.equal(a.run(GAME, 200), 100); a.s.on = false; assert.equal(a.run(GAME, 30000), 18000); a.m.reset(GAME, 'frequent'); a.s.on = false; assert.equal(a.run(GAME, 30000), 12000); a.m.reset(GAME, 'constant'); a.s.on = false; assert.equal(a.run(GAME, 30000), 100);
});
test('дракон обрывает сразу, обычная музыка дослушивается, меню сменяет не раньше паузы', () => {
  const a = rig(); a.run(GAME, 200); assert.equal(a.run(END, 1), 1); assert.deepEqual(a.log, ['music.game', 'стоп']); a.run(END, 9000); assert.equal(a.log.at(-1), 'music.end'); a.run(BOSS, 2); assert.deepEqual(a.log.slice(-2), ['стоп', 'music.dragon']); assert.equal(a.run(GAME, 30000), 0, 'играет дальше'); assert.ok(a.run(MENU, 400) > 0);
});
test('в бледном саду стихает и молчит, вышел — ждёт паузу; пока загрузка — не начинает', () => {
  const a = rig(); a.run(GAME, 200); const n = a.run(null, 2000, 0); assert.ok(n > 100 && n < 400, String(n)); assert.equal(a.log.at(-1), 'стоп'); assert.ok(a.s.g < .01); assert.equal(a.run(null, 30000, 0), 0); const b = rig(); assert.equal(b.run(GAME, 1000, 1, false), 0); assert.equal(b.run(GAME, 200), 100);
});

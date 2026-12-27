import test from 'node:test'; import assert from 'node:assert/strict'; import { Even } from '../src/render/even.ts';
/** экран hz, видеокарте нужно cost(t) мс на кадр, в очереди не больше двух; последние 20 с из 60: FPS и доля промежутков не как обычный */
function play(hz: number, cost: (t: number) => number, sec = 60) {
  const e = new Even(), done: number[] = [], gaps: number[] = [], asks: [number, number][] = []; let last = 0, free = 0;
  for (let i = 1; i < sec * hz; i++) { const t = i * 1000 / hz; for (const a of asks.splice(0)) if (a[0] <= t) { if (a[1] <= a[0]) e.ready(); } else asks.push(a); while (done.length && done[0] <= t) done.shift();
    if (e.tick(t)) continue; if (done.length > 1) { e.full(); continue; } free = Math.max(free, t + 4) + cost(t); done.push(free); e.draw(t); if (e.step) asks.push([t + 4 + e.soon, free]); if (t > (sec - 20) * 1000) gaps.push(t - last); last = t; }
  const m = [...gaps].sort((a, b) => a - b)[gaps.length >> 1]; return { fps: gaps.length / 20, odd: gaps.filter(g => Math.abs(g - m) > 4).length / gaps.length, step: e.step };
}
test('ровный шаг: медленная видеокарта — ровно 30, частый экран — ровно 60, быстрая — без ограничений', () => {
  const slow = play(60, () => 30); assert.ok(slow.fps > 28 && slow.odd < .06, JSON.stringify(slow));
  const fast120 = play(120, () => 13); assert.ok(fast120.fps > 57 && fast120.odd < .1, JSON.stringify(fast120));
  assert.ok(play(120, () => 6).fps > 118); assert.ok(play(60, () => 12).fps > 59); assert.ok(play(90, () => 9).fps > 88);
  const mid = play(60, () => 20); assert.ok(mid.fps > 45 && !mid.step, JSON.stringify(mid)); // 50 FPS не режем до 30
});
test('ровный шаг: стало легче — снова полный FPS', () => { const r = play(60, t => t < 20000 ? 30 : 10); assert.ok(r.fps > 59 && !r.step, JSON.stringify(r)); });

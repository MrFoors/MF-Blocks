import test from 'node:test'; import assert from 'node:assert/strict'; import { Turn } from '../src/render/turn.ts';
/** экран 60 Гц, видеокарте нужно cost мс на кадр, страница узнаёт о готовности через d мс: сколько разных кадров в секунду видно и через сколько мс после начала кадр готов */
function play(cost: number, d: number, late: boolean, most = 2) {
  const T = 1000 / 60, N = 3000, c = new Turn(), q: number[] = [], seen = new Set<number>(); c.late = late; c.most = most; let free = 0, lag = 0, n = 0;
  const left = (t: number) => { while (q.length && q[0] + d <= t) q.shift(); return q.length; }, draw = (t: number, show: number) => { free = Math.max(free, t + 6) + cost; q.push(free); const at = Math.max(free, show); seen.add(Math.ceil(at / T)); lag += at - t; n++; };
  for (let i = 1; i < N; i++) { const t = i * T, w = c.tick(left(t)); if (w === 'draw') draw(t, t); else if (w === 'wait') for (let k = t + 1; k < t + T - .5; k += 2) if (left(k) < most) { c.between(); draw(k, t + T); break; } }
  return { fps: seen.size / N * 60, lag: lag / n };
}
test('место в очереди освободилось между тактами — кадр сразу, а не через такт', () => {
  for (const d of [8, 12]) for (const cost of [18, 20, 22]) { const was = play(cost, d, false), now = play(cost, d, true), three = play(cost, d, false, 3);
    assert.ok(was.fps < 49 && now.fps > was.fps + 3, `${cost}/${d}: ${was.fps} → ${now.fps}`); assert.ok(now.fps > three.fps * .9 && now.lag < three.lag, `${cost}/${d}: задержка ${now.lag}, у трёх ${three.lag}`); }
});
test('видеокарта успевает — всё по тактам', () => { const r = play(8, 5, true); assert.ok(r.fps > 59 && r.lag < 16, JSON.stringify(r)); });

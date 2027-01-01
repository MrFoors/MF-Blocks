// Сутки против игры (DayDump.java → data/game/<версия>/day.json): углы, цвета, свет неба — раз в 50 тиков; ночь для мобов — каждый тик
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { endFlash, creaks, dark, darken, hiveTime, look, MARKS, moonPhase, moveTo, skyLevel, skyShine, unburnt } from '../src/core/world/day.ts';
import { hatches } from '../src/core/world/turtleEgg.ts';

const rec = JSON.parse(readFileSync(new URL('../data/game/26.3/day.json', import.meta.url), 'utf8'));
test('небо: солнце, луна, звёзды, цвета, свет — как в игре, ясно и в дождь', () => {
  for (const [name, rain] of [['clear', 0], ['rain', 1]] as const) for (const [t, ...want] of rec[name]) {
    const l = look(t, rain), got = [l.sun, l.moon, l.stars, l.stars, ...l.sky, ...l.fog, ...l.cloud, ...l.glow, skyLevel(t, !!rain)]; got.splice(2, 2, l.sun, l.stars);
    want.forEach((v: number, i: number) => { const d = Math.abs(got[i] - v), eps = i < 3 ? .02 : i === want.length - 1 ? 1e-4 : 1e-4; assert.ok(Math.min(d, i < 3 ? 360 - d : d) < eps, `${name} тик ${t}, число ${i}: игра ${v}, у нас ${got[i]}`); });
  }
});
test('кто что делает: темно ли, горит ли нежить, пчёлы, скрипун, яйца черепахи — каждый тик суток', () => {
  for (const [name, rain] of [['turns', false], ['turnsRain', true]] as const) { let i = 0; const l = rec[name];
    for (let t = 0; t < 24000; t++) { if (l[i + 1]?.[0] === t) i++; const [d, out, burn, bees, creak, egg] = l[i][1].split(' ');
      assert.equal(darken(t, rain), +d, `${name} ${t}`); assert.equal(dark(t, rain), out === 'true', `${name} ${t}`); assert.equal(!unburnt(t), burn === 'true', `${name} ${t}`); assert.equal(hiveTime(t) || rain, bees === 'true', `${name} ${t}`); assert.equal(creaks(t), creak === 'true'); assert.ok(Math.abs(hatches(t) - +egg) < 1e-6, `${name} ${t}`); } }
});
test('луна — по дням, перевод часов — только вперёд', () => {
  const names = ['full_moon', 'waning_gibbous', 'third_quarter', 'waning_crescent', 'new_moon', 'waxing_crescent', 'first_quarter', 'waxing_gibbous'];
  rec.moon.forEach((m: string, d: number) => assert.equal(names[moonPhase(d * 24000 + 18000)], m.toLowerCase()));
  for (const [from, name, to] of rec.jumps) assert.equal(moveTo(from, MARKS[({ day: 'morning', noon: 'noon', night: 'night', midnight: 'midnight' } as any)[name] as keyof typeof MARKS]), to);
});
test('свет неба на экране: полдень, полночь, дождь', () => {
  assert.deepEqual(skyShine(6000), { rgb: [1, 1, 1], k: 1, sun: 1 }); const n = skyShine(18000), r = skyShine(6000, 1);
  assert.ok(Math.abs(n.k - .24) < 1e-9 && n.sun === 0 && Math.abs(n.rgb[0] - 122 / 255) < 1e-9 && n.rgb[2] === 1); assert.ok(Math.abs(r.k - .7625) < 1e-9 && r.sun === 0);
});

test('вспышка неба Края: раз в 600 тиков, одна и та же по часам, начинается и гаснет плавно', () => {
  for (let n = 0; n < 200; n++) { const f = endFlash(n * 600 + 5); assert.ok(f.start >= n * 600 && f.start + f.long <= (n + 1) * 600 && f.long >= 100 && f.long <= 380, JSON.stringify(f)); assert.ok(f.pitch >= -60 && f.pitch <= 10 && f.yaw >= -180 && f.yaw <= 180);
    assert.ok(Math.abs(endFlash(f.start).k) < 1e-9 && endFlash(f.start + f.long / 2).k > .99 && Math.abs(endFlash(f.start + f.long).k) < 1e-9); assert.deepEqual(endFlash(f.start + 50).yaw, f.yaw); }
});

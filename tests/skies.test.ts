// Погода меняется сама (world/skies.ts): сроки как в игре, дождь под крышей и в пустыне, сохранение
import test from 'node:test';
import assert from 'node:assert/strict';
import { GameRandom } from '../src/core/random.ts';
import { SPANS, calm, choose, reset, skyOf, turn } from '../src/core/world/skies.ts';
import { fallsIn } from '../src/core/world/weather.ts';
import { setBiomeData } from '../src/core/world/biomes.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

test('сроки: ясно, дождь и гроза — в своих промежутках', () => {
  const s = calm(), r = new GameRandom(3n), int = (n: number) => r.int(n), runs: Record<string, number[]> = { rain: [], clear: [], storm: [] }; let from = 0, since = 0, storms = 0;
  for (let t = 1; t < 6e6; t++) { const { rain, storm } = s; turn(s, int); if (s.rain !== rain) { if (from) runs[rain ? 'rain' : 'clear'].push(t - from); from = t; } if (s.storm !== storm) { if (storm) runs.storm.push(t - since); since = t; } if (skyOf(s) === 'storm') storms++; }
  for (const [k, [a, b]] of [['rain', SPANS.rain], ['clear', SPANS.clear], ['storm', SPANS.storm]] as const) { assert.ok(runs[k].length > 20, k); for (const n of runs[k]) assert.ok(n >= a && n <= b + 1, `${k}: ${n}`); }
  assert.ok(storms > 0);
});
test('выбрали дождь — идёт, проснулись — ясно', () => {
  const s = calm(), int = () => 0; choose(s, 'storm', int); for (let i = 0; i < 21; i++) turn(s, int); assert.equal(skyOf(s), true); for (let i = 0; i < 90; i++) turn(s, int); assert.equal(skyOf(s), 'storm');
  reset(s); for (let i = 0; i < 120; i++) turn(s, int); assert.equal(skyOf(s), false); assert.ok(s.rainT > 10000);
});
test('осадки по биому и высоте', () => {
  setBiomeData({ plains: { temperature: .8, downfall: .4, effects: { water_color: '#3f76e4' } }, desert: { temperature: 2, downfall: 0, effects: { water_color: '#3f76e4' } }, snowy_plains: { temperature: 0, downfall: .5, effects: { water_color: '#3d57d6' } } });
  assert.equal(fallsIn('plains', -64, 0, 70, 0), 'rain'); assert.equal(fallsIn('desert', -64, 0, 70, 0), null); assert.equal(fallsIn('snowy_plains', -64, 0, 70, 0), 'snow'); assert.equal(fallsIn('the_end', 0, 0, 70, 0), null);
});
test('ядро: погода уходит клиенту, сохраняется и открывается той же', () => {
  const got: any[] = [], mk = () => { const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), e => got.push(e)) as any; return c; }, rules = { flow: true, fire: true, gravity: true, redstone: true, turns: true };
  const c = mk(); c.handle({ t: 'load', world: new World().dump() }); c.handle({ t: 'rules', rules }); c.stop(); c.handle({ t: 'weather', sky: 'storm' }); c.stop(); c.tick(130); c.flush(); c.stop();
  assert.equal(got.filter(e => e.t === 'sky').at(-1).sky, 'storm'); assert.equal(c.sky(), 'storm'); c.handle({ t: 'liveDump' }); c.stop(); const { live } = got.filter(e => e.t === 'live').at(-1); assert.ok(live.skies.rain);
  const d = mk(); d.handle({ t: 'load', world: new World().dump(), live: JSON.parse(JSON.stringify(live)) }); d.handle({ t: 'rules', rules }); d.stop(); assert.deepEqual({ ...d.skies }, live.skies); assert.equal(d.sky(), 'storm');
  d.handle({ t: 'rules', rules: { ...rules, turns: false } }); d.stop(); assert.equal(d.sky(), false);
});

// Яйца черепахи и игрок: стоит — давит, присел — нет; в выживании ломаются по одному
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { makeEnv } from '../src/server/env.ts';

const E = (n: number) => `minecraft:turtle_egg[eggs=${n},hatch=0]`, left = (c: Core) => +(/eggs=(\d)/.exec(c.world.get('0,1,0') ?? '')?.[1] ?? 0);
function made() {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => {}), w = new World(); w.set('0,0,0', 'minecraft:sand'); w.set('0,1,0', E(4)); c.handle({ t: 'load', world: w.dump(), bes: [] } as any); c.stop(); c.rules.grow = c.grow.speed = 0; return c;
}
const stand = (c: Core, y: number, eye: number) => { c.handle({ t: 'player', box: [.2, y, .2, .8, y + 1.8, .8], guard: { inv: false, diff: 2, eye, hold: [], look: [0, 0] } } as any); c.stop(); };
test('яйца черепахи: стоя на них игрок давит, присев — нет', () => {
  const c = made(); stand(c, 1.4375, 1.27); for (let i = 0; i < 3000; i++) { c.tick(1); c.stop(); } assert.equal(left(c), 4);
  stand(c, 1.4375, 1.62); for (let i = 0; i < 3000; i++) { c.tick(1); c.stop(); } assert.equal(left(c), 0);
});
test('яйца черепахи: в выживании ломаются по одному, в творческом — сразу', () => {
  const c = made(); for (let n = 3; n >= 0; n--) { c.handle({ t: 'edit', cells: [['0,1,0', null]], dig: '' } as any); c.stop(); assert.equal(left(c), n); }
  const d = made(); d.handle({ t: 'edit', cells: [['0,1,0', null]], dig: null } as any); d.stop(); assert.equal(left(d), 0);
});

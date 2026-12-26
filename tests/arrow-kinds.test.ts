// Стрелы с эффектом и спектральные (core/entity/projectile/arrow.ts): что дают, как выдыхаются, что поднимает игрок. Полёт и урон — сцены arrow-*
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrowName, loaded, sting, type Arrow } from '../src/core/entity/projectile/arrow.ts';
import { makeEnv } from '../src/server/env.ts';
import { Core } from '../src/server/core.ts';

const potion = (p: string) => ({ id: 'minecraft:tipped_arrow', count: 5, components: { 'minecraft:potion_contents': { potion: 'minecraft:' + p } } }), of = (it?: any) => loaded(it) as Arrow;
test('эффект — на восьмую часть зелья, мгновенный — на тик, спектральная — свечение на 10 секунд', () => {
  assert.deepEqual(sting(of(potion('poison'))), [['poison', 112, 0]]); assert.deepEqual(sting(of(potion('strong_harming'))), [['instant_damage', 1, 1]]); assert.deepEqual(sting(of({ id: 'spectral_arrow', count: 1 })), [['glowing', 200, 0]]); assert.deepEqual(sting(of({ id: 'minecraft:arrow', count: 1 })), []);
  assert.match(arrowName(of(potion('poison'))), /^minecraft:tipped_arrow#c[0-9a-f]{6}$/); assert.equal(arrowName(of()), 'minecraft:arrow');
});
test('подбирают ту же стрелу; через 30 секунд в блоке — обычная', () => {
  const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { sent.push(m); }); try {
    c.handle({ t: 'edit', cells: Array.from({ length: 25 }, (_, i) => [`${i % 5},0,${Math.floor(i / 5)}`, 'minecraft:stone']) });
    c.handle({ t: 'throw', what: 'bow', pos: [2.5, 1, 2.5], eye: 1.62, yaw: 0, pitch: 90, move: [0, 0, 0], onGround: true, held: 20, item: potion('poison') }); const a = c.sim.find(e => e.kind === 'arrow') as Arrow, tick = (n: number) => { for (let i = 0; i < n; i++) (c as any).tickEnts(); };
    tick(5); assert.ok(a.inGround); (c as any).picks = true; (c as any).player = [2, 1, 2, 3, 2.8, 3]; (c as any).guard = { inv: false }; (c as any).touchItems?.(); (c as any).pickUp?.();
    assert.equal(a.ammo!.count, 1); (c as any).player = null; tick(605); assert.equal(a.ammo, undefined); assert.equal(a.removed, false);
  } finally { c.stop(); }
});

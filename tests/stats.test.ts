// Статистика: как показывается, что куда считается, что сообщает ядро. Имена и виды счётчиков сверены со Stats.java (26.3)
import test from 'node:test';
import assert from 'node:assert/strict';
import { CUSTOM, Stats, dipped, format, opened, rode, strode } from '../src/core/player/stats.ts';
import { Life } from '../src/core/player/life.ts';

test('числа — как StatFormatter', () => {
  assert.equal(Object.keys(CUSTOM).length, 78);
  const t = (f: any, l: [number, string][]) => { for (const [v, s] of l) assert.equal(format(f, v), s); };
  t('n', [[0, '0'], [1234567, '1,234,567']]); t('tenth', [[0, '0.00'], [25, '2.50']]); t('way', [[0, '0 cm'], [50, '50 cm'], [51, '0.51 m'], [50000, '500.00 m'], [50001, '0.50 km'], [123456, '1.23 km']]);
  t('time', [[0, '0.0 s'], [25, '1.25 s'], [600, '30.0 s'], [601, '0.50 min'], [1200, '1.00 min'], [72000, '1.00 h'], [1728000, '1.00 d']]);
});
test('движение — по порядку checkMovementStatistics', () => {
  const w = { swimming: false, eyes: false, wet: false, climbing: false, onGround: false, sprinting: false, sneaking: false, gliding: false }, go = (o: object, d = [.3, 0, .4]) => strode({ ...w, ...o }, d[0], d[1], d[2]);
  assert.deepEqual(go({ onGround: true }), ['walk_one_cm', 50]); assert.deepEqual(go({ onGround: true, sneaking: true }), ['crouch_one_cm', 50]); assert.deepEqual(go({ onGround: true, sneaking: true, sprinting: true }), ['sprint_one_cm', 50]);
  assert.deepEqual(go({ wet: true, onGround: true }, [.3, 5, .4]), ['walk_on_water_one_cm', 50]); assert.deepEqual(go({ eyes: true, wet: true }, [0, 1, 0]), ['walk_under_water_one_cm', 100]); assert.deepEqual(go({ swimming: true, eyes: true })![0], 'swim_one_cm');
  assert.deepEqual(go({ climbing: true }, [1, .2, 0]), ['climb_one_cm', 20]); assert.equal(go({ climbing: true }, [1, -.2, 0]), null); assert.deepEqual(go({}), ['fly_one_cm', 50]); assert.equal(go({}, [.25, 9, 0]), null); assert.deepEqual(go({ gliding: true }, [0, -1, 0]), ['aviate_one_cm', 100]);
  assert.equal(rode('chest_minecart'), 'minecart_one_cm'); assert.equal(rode('oak_chest_boat'), 'boat_one_cm'); assert.equal(rode('bamboo_raft'), 'boat_one_cm'); assert.equal(rode('camel_husk'), 'horse_one_cm'); assert.equal(rode('cushion'), null);
});
test('блоки и котёл — в свой счётчик, и такой у игры есть', () => {
  const l: [string, string | null][] = [['minecraft:trapped_chest[facing=north]', 'trigger_trapped_chest'], ['waxed_copper_chest', 'open_chest'], ['red_shulker_box', 'open_shulker_box'], ['chipped_anvil', 'interact_with_anvil'], ['dropper', 'inspect_dropper'], ['crafter', null], ['stone', null]];
  for (const [b, k] of l) { assert.equal(opened(b), k, b); if (k) assert.ok(k in CUSTOM, k); } for (const b of ['furnace', 'loom', 'lectern', 'smithing_table', 'brewing_stand', 'beacon']) assert.ok(opened(b)! in CUSTOM, b);
  assert.deepEqual(dipped('water_bucket'), ['fill_cauldron', true]); assert.deepEqual(dipped('bucket'), ['use_cauldron', true]); assert.deepEqual(dipped('leather_boots'), ['clean_armor', false]); assert.deepEqual(dipped('red_banner'), ['clean_banner', false]);
});
test('запись: битое — мимо, имена по видам, сброс', () => {
  const s = new Stats({ 'used:stone': 3, 'custom:jump': -1, 'mined:dirt': 'x', 'custom:drop': 1.5 }); assert.deepEqual(s.n, { 'used:stone': 3 }); s.add('mined:dirt'); s.add('used:stone', 2); assert.equal(s.get('used:stone'), 5); assert.deepEqual([...s.names(['mined'])], ['dirt']); s.reset('used:stone'); assert.equal(s.get('used:stone'), 0);
});
test('урон по игроку: прошло, золотые сердца, сопротивление', () => {
  const l = new Life(), got: [string, number][] = [], on = (k: string) => (v: number) => { got.push([k, v]); }; l.tally = { taken: on('taken'), absorbed: on('absorbed'), resisted: on('resisted') };
  l.hurt('mob', 3); assert.deepEqual(got.splice(0), [['taken', 3]]); l.cooldown = 0; l.affect('absorption', 1000, 0); l.affect('resistance', 1000, 0); l.hurt('mob', 10); assert.deepEqual(got.map(g => g[0]), ['resisted', 'absorbed', 'taken']); assert.deepEqual(got.map(g => g[1]), [2, 4, 4]);
});
test('ядро сообщает: урон удара, кто добил, сопротивление моба', async () => {
  const { Core } = await import('../src/server/core.ts'), { World } = await import('../src/core/world/world.ts'), { makeEnv } = await import('../src/server/env.ts');
  const got: [string, any][] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { if (m.t === 'feat') got.push([m.k, m.f]); }), of = (k: string) => got.filter(g => g[0] === k).map(g => g[1]);
  const w = new World(); for (let x = -2; x < 12; x++) for (let z = -4; z < 8; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); c.handle({ t: 'load', world: w.dump() }); c.stop();
  const cow = c.mobs.spawn('cow', 4.5, 1, .5)!, hit = (dmg: number) => { c.handle({ t: 'mobHit', id: cow.id, dmg, pos: [.5, 1, .5] } as any); c.stop(); }; hit(4); assert.deepEqual(of('damage_dealt'), [{ n: 4 }]);
  cow.cd = 0; c.mobs.afflict(cow, 'resistance', 1000, 0); hit(5); assert.deepEqual(of('damage_resisted'), [{ n: 1 }]); assert.deepEqual(of('damage_dealt')[1], { n: 4 }); c.mobs.hurt(cow, 100, { fall: true }); assert.deepEqual(of('player_killed_entity').map(f => f.own), [false]);
});

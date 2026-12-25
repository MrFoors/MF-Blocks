// Эффекты игрока: числа, наложение и ход — как посчитала сама игра (MF-GameDump, ItemsDump → items.json «effectCheck»)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { beats, Effects, GOOD } from '../src/core/player/effects.ts';
import { Life } from '../src/core/player/life.ts';
import { EATS } from '../src/core/world/gen/items.ts';
import { destroyProgress } from '../src/core/player/mining.ts';
import { Walker } from '../src/core/player/physics.ts';
import { attackDamage, attackDelay } from '../src/core/player/weapons.ts';

type Check = { good: string[], attrs: [[string, number][], ...number[]][], stack: [number[][], number[][]][], beats: Record<string, [number, number[]][]>, heal: number[][], gold: [[number, string, number, number?][], number[][]][], drift: [string, number, ...number[]][] };
const d = (JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/(?<=[\s,[:])(-?)Infinity(?=[\s,\]}])/g, '$11e999')) as { effectCheck: Check }).effectCheck;
const near = (a: number, b: number, m: string) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${m}: ${a} ≠ ${b}`);
test('скорость, удар, прыжок, ломание, защита', () => {
  assert.ok(d.attrs.length > 30);
  for (const [set, move, swift, dmg, safe, jump, dig, soak] of d.attrs) {
    const fx = new Effects(), m = JSON.stringify(set); for (const [id, a] of set) fx.add(id, 100, a);
    near(Math.fround(.1) * fx.pace, move, 'шаг ' + m); near(20 / attackDelay('', fx.swift), swift, 'скорость удара ' + m); near(attackDamage('', 1, 0, fx.might), dmg, 'урон ' + m);
    near(3 + fx.level('jump_boost'), safe, 'высота ' + m); near(.42 + fx.spring, jump, 'прыжок ' + m); near(fx.soak(7.3), soak, 'защита ' + m);
    assert.equal(destroyProgress('diamond_pickaxe', 'stone', true, false, fx.level('haste'), fx.level('mining_fatigue')), Math.fround(dig), 'ломание ' + m);
  }
});
test('наложение: сильнее, дольше, возвращение слабого', () => { for (const [adds, log] of d.stack) { const fx = new Effects(); log.forEach((want, t) => { for (const a of adds) if (a[0] === t) fx.add('speed', a[1], a[2]); fx.tick(); const e = fx.list[0]?.[1]; assert.deepEqual(e ? [e.t, e.a] : [], want, JSON.stringify(adds) + ' тик ' + t); }); } });
test('когда действуют яд, иссушение и регенерация', () => { const every: Record<string, number> = { poison: 25, wither: 40, regeneration: 50 }; for (const id in d.beats) for (const [a, on] of d.beats[id]) assert.deepEqual(Array.from({ length: 100 }, (_, i) => i + 1).filter(t => beats({ t, a }, every[id])), on, id + a); });
test('регенерация лечит', () => { for (const [a, ...hp] of d.heal) { const L = new Life(); L.hp = 4; L.affect('regeneration', 200, a); const got: number[] = []; for (let t = 1; t <= 200; t++) { L.tickStart(); if (t % 10 === 0) got.push(L.hp); } assert.deepEqual(got, hp, 'уровень ' + a); } });
test('полезные — верхний ряд', () => assert.deepEqual([...GOOD].sort(), [...d.good].sort()));
test('помнится между прогулками, старая запись тоже читается', () => {
  const L = new Life(); L.affect('speed', 500); L.affect('speed', 100, 1); const M = new Life(); M.load(JSON.parse(JSON.stringify(L.save()))); assert.deepEqual(M.save(), L.save()); assert.equal(M.fx.level('speed'), 2); for (let i = 0; i < 100; i++) M.tickStart(); assert.equal(M.fx.level('speed'), 1);
  M.load({ hp: 20, eff: { wither2: 80, poison: 40 } }); assert.deepEqual(M.save().eff, { wither: [80, 1], poison: [40, 0] });
});
test('в прогулке: прыгучесть — выше и мягче, сопротивление — меньше урона', () => {
  const full = (x: number, y: number, z: number) => y < 0 ? [[x - .5, y - .5, z - .5, x + .5, y + .5, z + .5]] : null, go = (id: string, amp: number, y: number, jump: boolean) => { const w = new Walker(full, (_x, y) => y < 0 ? 'minecraft:stone' : null); w.life = new Life(); w.life.food = 10; w.mayfly = false; w.place(0, y, 0); if (id) w.affect(id, 1000, amp); let top = -9; for (let i = 0; i < 60; i++) { w.tick({ fwd: 0, side: 0, jump: jump && i === 5, sprint: false }); top = Math.max(top, w.y); } return [top + .5, w.life.hp]; };
  const a = go('', 0, -.5, true)[0], b = go('jump_boost', 1, -.5, true)[0]; assert.ok(a > 1.2 && a < 1.3, 'обычный прыжок ' + a); assert.ok(b > 2.4 && b < 2.6, 'прыгучесть II ' + b);
  assert.equal(go('', 0, 9.5, false)[1], 13); assert.equal(go('jump_boost', 1, 9.5, false)[1], 15); near(go('resistance', 1, 9.5, false)[1], 20 - 7 * .6, 'сопротивление II');
});
test('поглощение и прилив здоровья — тик в тик', () => { for (const [acts, log] of d.gold) { const L = new Life(), m = JSON.stringify(acts); L.hp = 18; log.forEach(([hp, gold, on, max], t) => { // у свиньи 10 здоровья, у игрока 20: сдвиг на 10
  for (const [at, id, n, a] of acts) if (at === t) { if (id === 'hurt') { L.cooldown = 0; L.hurt('mob', n); } else L.affect(id, n, a); }
  L.tickStart(); near(L.hp - 10, hp, `здоровье ${m} тик ${t}`); near(L.gold, gold, `поглощение ${m} тик ${t}`); assert.equal(+L.fx.has('absorption'), on, `эффект ${m} тик ${t}`); assert.equal(L.max - 10, max); }); } });
test('левитация и медленное падение', () => { for (const [id, a, ...want] of d.drift) { const w = new Walker(() => null, () => null); w.life = new Life(); w.mayfly = false; w.place(0, 200, 0); w.vy = .3; w.affect(id, 1000, a); want.forEach((v, t) => { w.tick({ fwd: 0, side: 0, jump: false, sprint: false }); near(w.vy, v, `${id} ${a} тик ${t}`); }); if (id !== 'speed') assert.ok(w.fallDist < 1); } });
test('огнестойкость, дыхание под водой, сытость', () => {
  const L = new Life(); L.affect('fire_resistance', 100); assert.equal(L.hurt('lava', 4), false); assert.equal(L.hurt('mob', 4), true);
  L.air = 100; L.affect('water_breathing', 100); L.breathe(true, false); assert.equal(L.air, 104);
  const S = new Life(); S.food = 5; S.sat = 0; S.affect('saturation', 7); for (let i = 0; i < 9; i++) S.tickStart(); assert.equal(S.food, 12); assert.equal(S.sat, 12);
});
test('эффекты от еды — из игры', () => { assert.deepEqual(EATS.golden_apple, [[1, ['regeneration', 100, 1], ['absorption', 2400, 0]]]); assert.equal(EATS.enchanted_golden_apple[0].length, 5); assert.ok(Math.abs(EATS.rotten_flesh[0][0] - .8) < 1e-6); });

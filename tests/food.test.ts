// Голод и опыт — по записи игры (MF-GameDump, ItemsDump.food): FoodData.tick 600 тиков на мирной и нормальной сложности, уровни от очков
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Life, type Difficulty } from '../src/core/player/life.ts';
const d = JSON.parse(readFileSync(new URL('../data/game/26.3/items.json', import.meta.url), 'utf8').replace(/-?Infinity|NaN/g, 'null')), near = (a: number, b: number, m: string) => assert.ok(Math.abs(a - b) < 1e-5, `${m}: ${a} вместо ${b}`);

test('голод: как в игре', () => {
  for (const [[food, sat, exh, add, diff], ...run] of d.foodCheck as number[][][]) {
    const l = new Life(); Object.assign(l, { food, sat, exh, diff: diff as Difficulty });
    run.forEach(([f, s, e, hp], i) => { for (let t = 0; t < 20; t++) { l.hp = 10; l.cooldown = 0; l.addExh(add); l.foodTick(); } const at = `${food}/${sat}/${add}, сложность ${diff}, тик ${(i + 1) * 20}`;
      assert.equal(l.food, f, 'сытость ' + at); near(l.sat, s, 'насыщение ' + at); near(l.exh, e, 'истощение ' + at); if (f > 0) near(l.hp, hp, 'здоровье ' + at); });
  }
});
test('опыт: уровни как в игре', () => { const l = new Life(); for (const [n, lvl, xp] of d.xpCheck as number[][]) { l.giveXp(n); assert.equal(l.lvl, lvl, 'уровень после +' + n); near(l.xp, xp, 'доля после +' + n); } });
test('голодает: на нормальной — до половины сердца, на мирной сытость растёт', () => {
  const l = new Life(); l.food = 0; l.sat = 0; for (let i = 0; i < 4000; i++) { l.tickStart(); l.foodTick(); } assert.equal(l.hp, 1); assert.equal(l.last, 'starve');
  const p = new Life(); p.diff = 0; p.food = 5; p.hp = 5; for (let i = 0; i < 400; i++) { p.tickStart(); p.regen(); p.foodTick(); } assert.equal(p.food, 20); assert.equal(p.hp, 20);
  const s = new Life(); s.load({ hp: 7, food: 3, sat: 9, exh: 1, lvl: 4, xp: .5, score: 9 }); assert.deepEqual(s.save(), { hp: 7, food: 3, sat: 3, eff: {}, exh: 1, lvl: 4, xp: .5, score: 9 }); s.load({ hp: 0 }); assert.equal(s.hp, 7, 'мёртвого не загружаем');
});

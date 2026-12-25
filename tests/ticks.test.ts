// Проверка: npm test — тики ядра (Э3, docs/core-plan.md): запланированные (порядок, повторы, лимит), случайные по секциям,
// события блоков и порядок тика мира. Сверка с игрой: data/game/<версия>/ticks.json — сценарии tick-scenarios.json,
// прогнанные через LevelTicks самой игры (MF-GameDump, TicksDump.java).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LevelTicks } from '../src/core/world/ticks.ts';
import { World } from '../src/core/world/world.ts';
import { Level, BEHAVIOUR, FLUID_BEHAVIOUR, UPDATE } from '../src/core/world/level.ts';

type T = [number, number, number, string, number, number];
type Sc = { max: number, until: number, start: T[], on: Record<string, T[]> };
const SC: Record<string, Sc> = JSON.parse(readFileSync(new URL('../tools/MF-GameDump/src/main/resources/mf_gamedump/tick-scenarios.json', import.meta.url), 'utf8'));
function run(s: Sc) {
  const ticks = new LevelTicks(), log: (number | string)[][] = [], fired = new Set<string>(); let sub = 0;
  const put = (t: T, now: number) => ticks.schedule({ type: t[3], x: t[0], y: t[1], z: t[2], t: now + t[4], p: t[5], o: sub++ });
  for (const t of s.start) put(t, 0);
  for (let now = 1; now <= s.until; now++) ticks.tick(now, s.max, (x, y, z, type) => {
    log.push([now, x, y, z, type]); const k = `${x},${y},${z},${type}`;
    if (s.on[k] && !fired.has(k)) { fired.add(k); for (const t of s.on[k]) put(t, now); }
  });
  return log;
}

test('тики: в тик — по приоритету, потом по порядку постановки; повтор на ту же клетку не ставится', () => {
  assert.deepEqual(run(SC.order), [
    [1, 1, 0, 0, 'stone'], [1, 0, 0, 0, 'repeater'],
    [2, 40, 0, 0, 'stone'], [2, 2, 0, 0, 'stone'], [2, 0, 0, 0, 'stone'], [2, 3, 0, 0, 'stone'], [2, -5, 0, 0, 'stone'], [2, 17, 5, 3, 'stone']]);
});
test('тики: поставленный из тика — в следующий тик, даже с задержкой 0 ; внутри участка 16×16 опоздавшие (время 1) идут раньше, хоть у тика времени 2 приоритет выше; сам себе — можно', () => {
  assert.deepEqual(run(SC.reentry), [[1, 0, 0, 0, 'stone'], [1, 20, 0, 0, 'stone'], [2, 1, 0, 0, 'stone'], [2, 0, 0, 0, 'stone'], [2, 2, 0, 0, 'stone'], [2, 20, 0, 0, 'stone']]);
});
test('тики: не больше max за тик, остальные — потом', () => {
  const log = run(SC.limit), per = new Map<number, number>(); for (const r of log) per.set(r[0] as number, (per.get(r[0] as number) || 0) + 1);
  assert.ok([...per.values()].every(n => n <= 3)); assert.equal(log.length, 11);
});
const file = new URL('../data/game/26.3/ticks.json', import.meta.url).pathname;
test('тики: порядок как записан в игре', { skip: !existsSync(file) && 'нет data/game/26.3/ticks.json — выгрузит MF-GameDump в Actions' }, () => {
  const game = JSON.parse(readFileSync(file, 'utf8'));
  for (const name of Object.keys(SC).filter(k => k !== '_')) assert.deepEqual(run(SC[name]), game[name], name);
});

test('Level: тик выполняется, только если в клетке тот же блок; тип жидкости — источник и течение разные', () => {
  const L = new Level(new World()), got: string[] = [];
  BEHAVIOUR.set('mf_t', { tick: (L, x) => got.push('b' + x) });
  FLUID_BEHAVIOUR.set('flowing_water', { tick: (L, x) => got.push('f' + x) });
  try {
    L.setBlock(0, 1, 0, L.id('mf_t'), UPDATE.SKIP_ALL_SIDEEFFECTS); L.setBlock(1, 1, 0, L.id('mf_t'), UPDATE.SKIP_ALL_SIDEEFFECTS);
    L.setBlock(2, 1, 0, L.id('minecraft:water[level=3]'), UPDATE.SKIP_ALL_SIDEEFFECTS); L.setBlock(3, 1, 0, L.id('minecraft:water[level=0]'), UPDATE.SKIP_ALL_SIDEEFFECTS);
    L.scheduleTick(0, 1, 0, 'mf_t', 1); L.scheduleTick(1, 1, 0, 'mf_t', 2);
    L.scheduleFluidTick(2, 1, 0, 'flowing_water', 1); L.scheduleFluidTick(3, 1, 0, 'flowing_water', 1);
    assert.equal(L.hasScheduledTick(0, 1, 0, 'mf_t'), true);
    L.setBlock(1, 1, 0, L.id('minecraft:stone'), UPDATE.SKIP_ALL_SIDEEFFECTS);
    L.tick(); L.tick(); L.tick();
    assert.deepEqual(got, ['b0', 'f2']);
  } finally { BEHAVIOUR.delete('mf_t'); FLUID_BEHAVIOUR.delete('flowing_water'); }
});
test('Level: тик мира в порядке игры — тики блоков, жидкостей, случайные, события, сущности', () => {
  const L = new Level(new World()), got: string[] = [];
  BEHAVIOUR.set('mf_o', { tick: () => got.push('block'), triggerEvent: () => { got.push('event'); return true; } });
  FLUID_BEHAVIOUR.set('flowing_water', { tick: () => got.push('fluid') });
  try {
    L.setBlock(0, 1, 0, L.id('mf_o'), UPDATE.SKIP_ALL_SIDEEFFECTS); L.setBlock(1, 1, 0, L.id('minecraft:water[level=1]'), UPDATE.SKIP_ALL_SIDEEFFECTS);
    L.scheduleFluidTick(1, 1, 0, 'flowing_water', 0); L.scheduleTick(0, 1, 0, 'mf_o', 0);
    L.blockEvent(0, 1, 0, 'mf_o', 1, 0); L.blockEvent(0, 1, 0, 'mf_o', 1, 0); L.blockEvent(0, 1, 0, 'stone', 0, 0);
    L.onWeather = () => got.push('weather'); L.onEntities = () => got.push('entities'); L.onBlockEntities = () => got.push('blockEntities');
    L.tick();
    assert.deepEqual(got, ['weather', 'block', 'fluid', 'event', 'entities', 'blockEntities']);
  } finally { BEHAVIOUR.delete('mf_o'); FLUID_BEHAVIOUR.delete('flowing_water'); }
});
test('Level: случайные тики — только в секциях с тикающими блоками, 3 клетки на секцию', () => {
  const L = new Level(new World()); let n = 0, calls = 0;
  const wheat = L.id('minecraft:wheat[age=0]'); assert.ok(L.flags(wheat) & 2, 'пшеница тикает (флаг игры)');
  BEHAVIOUR.set('wheat', { randomTick: () => { n++; } });
  try {
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) { for (let y = 16; y < 32; y++) L.setBlock(x, y, z, wheat, UPDATE.SKIP_ALL_SIDEEFFECTS); L.setBlock(x + 32, 50, z, L.id('minecraft:stone'), UPDATE.SKIP_ALL_SIDEEFFECTS); }
    assert.deepEqual([...L.w.rtCols!.values()].map(c => c[65]), [4096]); // 65 — секция с y = 16 (64 — с нуля)
    const orig = L.blockRandomPos.bind(L); L.blockRandomPos = (...a) => { calls++; return orig(...a); };
    for (let i = 0; i < 100; i++) L.tick();
    assert.equal(calls, 300, 'секция без тикающих блоков пропускается');
    assert.equal(n, 300, 'секция целиком из пшеницы — каждая случайная клетка тикает');
    L.setBlock(5, 20, 5, 0); assert.equal(L.w.rtCols!.values().next().value![65], 4095);
  } finally { BEHAVIOUR.delete('wheat'); }
});
test('Level: тики сохраняются и загружаются — старые раньше новых', () => {
  const L = new Level(new World()); L.time = 100;
  L.scheduleTick(0, 1, 0, 'stone', 5, -1); L.scheduleTick(1, 1, 0, 'stone', 3);
  const saved = L.saveTicks(); assert.deepEqual(saved[0], [['stone', 0, 1, 0, 5, -1], ['stone', 1, 1, 0, 3, 0]]);
  const M = new Level(new World()), got: number[] = []; M.time = 7; M.loadTicks(saved);
  M.scheduleTick(2, 1, 0, 'stone', 3);
  BEHAVIOUR.set('stone', { tick: (L, x) => got.push(x) }); M.setBlock(0, 1, 0, M.id('minecraft:stone'), UPDATE.SKIP_ALL_SIDEEFFECTS); M.setBlock(1, 1, 0, M.id('minecraft:stone'), UPDATE.SKIP_ALL_SIDEEFFECTS); M.setBlock(2, 1, 0, M.id('minecraft:stone'), UPDATE.SKIP_ALL_SIDEEFFECTS);
  try { for (let i = 0; i < 6; i++) M.tick(); assert.deepEqual(got, [1, 2, 0]); } finally { BEHAVIOUR.delete('stone'); }
});

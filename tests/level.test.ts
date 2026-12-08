// Проверка: npm test — фундамент ядра Level (Э3, docs/core-plan.md): setBlock с флагами, оповещения соседей и формы по стопке игры.
// Сверка с игрой: data/game/<версия>/updates.json — те же сценарии, записанные на сервере игры (MF-GameDump, UpdatesDump.java).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { World } from '../src/core/world/world.ts';
import { Level, BEHAVIOUR, UPDATE, type Trace } from '../src/core/world/level.ts';

const O = [0, 200, 0];
function level() {
  const L = new Level(new World()), log: Trace[] = [];
  L.trace = t => log.push([t[0], t[1] - O[0], t[2] - O[1], t[3] - O[2], t[4]] as Trace);
  return { L, log, at: (dx: number, dy: number, dz: number) => [O[0] + dx, O[1] + dy, O[2] + dz] as const };
}
const N6 = (src: string): Trace[] => [['n', -1, 0, 0, src], ['n', 1, 0, 0, src], ['n', 0, -1, 0, src], ['n', 0, 1, 0, src], ['n', 0, 0, -1, src], ['n', 0, 0, 1, src]];
// форма: сосед в стороне d узнаёт о клетке O со своей стороны (противоположной)
const S6: Trace[] = [['s', -1, 0, 0, 'east'], ['s', 1, 0, 0, 'west'], ['s', 0, 0, -1, 'south'], ['s', 0, 0, 1, 'north'], ['s', 0, -1, 0, 'up'], ['s', 0, 1, 0, 'down']];

// сценарии — те же, что в UpdatesDump.java
const SCENARIOS: Record<string, (L: Level, at: ReturnType<typeof level>['at']) => void> = {
  place: (L, at) => L.setBlock(...at(0, 0, 0), L.id('minecraft:stone'), 3),
  remove: (L, at) => L.setBlock(...at(0, 0, 0), 0, 3),
  clients: (L, at) => L.setBlock(...at(0, 0, 0), L.id('minecraft:stone'), 2),
  known: (L, at) => L.setBlock(...at(0, 0, 0), L.id('minecraft:stone'), 18),
  limit0: (L, at) => L.setBlock(...at(0, 0, 0), L.id('minecraft:stone'), 3, 0),
  stack: (L, at) => L.setBlock(...at(0, 0, 0), L.id('minecraft:glass'), 3),
  destroy_waterlogged: (L, at) => L.destroyBlock(...at(0, 0, 0), false),
  fill: (L, at) => { const s = L.id('minecraft:stone'); L.fill([[...at(0, 0, 0), s], [...at(1, 0, 0), s], [...at(0, 0, 1), s], [...at(1, 0, 1), s]]); },
  fill_strict: (L, at) => { const s = L.id('minecraft:stone'); L.fill([[...at(0, 0, 0), s], [...at(1, 0, 0), s]], true); },
};
const SETUP: Record<string, (L: Level, at: ReturnType<typeof level>['at']) => void> = {
  remove: (L, at) => L.setBlock(...at(0, 0, 0), L.id('minecraft:stone'), UPDATE.SKIP_ALL_SIDEEFFECTS),
  stack: (L, at) => L.setBlock(...at(0, 1, 0), L.id('minecraft:stone'), UPDATE.SKIP_ALL_SIDEEFFECTS),
  destroy_waterlogged: (L, at) => L.setBlock(...at(0, 0, 0), L.id('minecraft:oak_slab[type=bottom,waterlogged=true]'), UPDATE.SKIP_ALL_SIDEEFFECTS),
};
function run(name: string) {
  const { L, log, at } = level(); SETUP[name]?.(L, at); log.length = 0; SCENARIOS[name](L, at); return { L, log, at };
}

test('Level: поставить камень — 6 соседей (З, В, низ, верх, С, Ю), потом 6 форм (З, В, С, Ю, низ, верх)', () => {
  const { log, L, at } = run('place');
  assert.deepEqual(log, [...N6('air'), ...S6]);
  assert.equal(L.w.at(...at(0, 0, 0)), 'minecraft:stone');
});
test('Level: флаги — 2 без соседей, 16 без форм, лимит 0 без форм', () => {
  assert.deepEqual(run('clients').log, S6);
  assert.deepEqual(run('known').log, []);
  assert.deepEqual(run('limit0').log, N6('air'));
  const { L, at } = level(), s = L.id('minecraft:stone');
  assert.equal(L.setBlock(...at(0, 0, 0), s), true);
  assert.equal(L.setBlock(...at(0, 0, 0), s), false, 'то же состояние — ничего не поменялось');
});
test('Level: сломать залитую ступеньку — остаётся вода', () => {
  const { L, at, log } = run('destroy_waterlogged');
  assert.equal(L.w.at(...at(0, 0, 0)), 'minecraft:water[level=0]');
  assert.deepEqual(log, [...N6('oak_slab'), ...S6]);
});
test('Level: /fill — каждый блок подогнан под соседей и поставлен тихо, потом один проход оповещений', () => {
  assert.deepEqual(run('fill_strict').log, [], 'strict — как есть, без форм и оповещений');
  const { log } = run('fill');
  // блок 1: подгонка под 6 соседей (O узнаёт о каждом), потом соседи узнают о нём; …; в конце — оповещения от всех 4 по порядку
  assert.deepEqual(log.slice(0, 12).map(t => t[0]).join(''), 'ssssssssssss');
  assert.deepEqual(log.slice(-24), [[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([dx, dz]) => N6('stone').map(t => ['n', t[1] + dx, t[2], t[3] + dz, t[4]] as Trace)));
});

test('Level: оповещения в глубину — что вызвал сосед, выполняется раньше следующего соседа', () => {
  const { L, log, at } = level();
  BEHAVIOUR.set('mf_relay', { neighborChanged: (L, x, y, z) => L.updateNeighborsAt(x, y, z, 'mf_relay') });
  try {
    L.setBlock(...at(1, 0, 0), L.id('mf_relay'), UPDATE.SKIP_ALL_SIDEEFFECTS); log.length = 0;
    L.setBlock(...at(0, 0, 0), L.id('minecraft:stone'), UPDATE.NEIGHBORS | UPDATE.KNOWN_SHAPE);
    const relay = N6('mf_relay').map(t => ['n', t[1] + 1, t[2], t[3], t[4]] as Trace);
    assert.deepEqual(log, [['n', -1, 0, 0, 'air'], ['n', 1, 0, 0, 'air'], ...relay, ['n', 0, -1, 0, 'air'], ['n', 0, 1, 0, 'air'], ['n', 0, 0, -1, 'air'], ['n', 0, 0, 1, 'air']]);
  } finally { BEHAVIOUR.delete('mf_relay'); }
});
test('Level: форма передаётся дальше не больше 512 раз', () => {
  const { L, at } = level(), on = L.id('mf_chain[on=true]'), off = L.id('mf_chain[on=false]');
  // цепочка: сосед с запада включился — включаюсь и я (форма передаётся на восток)
  BEHAVIOUR.set('mf_chain', { updateShape: (L, x, y, z, s, dir, nx, ny, nz, ns) => dir === 4 && ns === on ? on : s });
  try {
    for (let i = 1; i <= 600; i++) L.setBlock(...at(i, 0, 0), off, UPDATE.SKIP_ALL_SIDEEFFECTS);
    L.setBlock(...at(0, 0, 0), on, UPDATE.ALL);
    let n = 0; for (let i = 1; i <= 600; i++) if (L.get(...at(i, 0, 0)) === on) n++;
    assert.equal(n, 512);
  } finally { BEHAVIOUR.delete('mf_chain'); }
});

const file = new URL('../data/game/26.3/updates.json', import.meta.url).pathname;
test('Level: порядок оповещений как записан в игре', { skip: !existsSync(file) && 'нет data/game/26.3/updates.json — выгрузит MF-GameDump в Actions' }, () => {
  const game: Record<string, Trace[]> = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(Object.keys(game).sort(), Object.keys(SCENARIOS).sort());
  for (const name of Object.keys(SCENARIOS)) assert.deepEqual(run(name).log, game[name], name);
});

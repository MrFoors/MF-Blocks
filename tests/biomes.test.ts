// Проверка: npm test — биомы как в игре (26.3: цвета травы, листвы, воды по биому; хранение клетками 4×4×4; отмена).
import assert from 'node:assert/strict';
import { setBiomeData, biomeColor, blendColor, BIOMES } from '../src/core/world/biomes.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';

// данные игры (часть worldgen/biome): у болота — свои цвета и пятна травы, у тёмного леса — затемнение
setBiomeData({
  plains: { temperature: .8, downfall: .4, effects: { water_color: '#3f76e4' } },
  swamp: { temperature: .8, downfall: .9, effects: { water_color: '#617b64', foliage_color: '#6a7039', dry_foliage_color: '#7b5334', grass_color_modifier: 'swamp' } },
  badlands: { temperature: 2, downfall: 0, effects: { water_color: '#3f76e4', grass_color: '#90814d', foliage_color: '#9e814d' } },
  dark_forest: { temperature: .7, downfall: .8, effects: { water_color: '#3f76e4', grass_color_modifier: 'dark_forest' } },
});
assert.equal(BIOMES.size, 4);
assert.equal(biomeColor('water', 'swamp', 0, 0), 0x617b64, 'вода болота');
assert.equal(biomeColor('foliage', 'swamp', 0, 0), 0x6a7039, 'листва болота');
assert.equal(biomeColor('grass', 'badlands', 0, 0), 0x90814d, 'трава пустоши');
const sw = new Set<number>(); for (let x = 0; x < 2000; x += 37) sw.add(biomeColor('grass', 'swamp', x, x * 3)); assert.deepEqual([...sw].sort(), [0x4c763c, 0x6a7039].sort(), 'болото: два цвета пятнами');
// без карт цветов — запасной цвет карты (как ColorMapColorUtil); тёмный лес — смесь с тёмным
assert.equal(biomeColor('grass', 'dark_forest', 0, 0), ((0x48b518 & 0xfefefe) + 0x28340a) >> 1);
// смешивание 5×5: на границе — среднее
const at = (x: number) => x < 0 ? 'plains' : 'badlands';
assert.equal(blendColor('water', (x) => at(x), -10, 0, 0), 0x3f76e4);
const mid = blendColor('foliage', (x) => at(x), 0, 0, 0); assert.notEqual(mid, biomeColor('foliage', 'badlands', 0, 0), 'на краю — переход');

// мир: клетки 4×4×4, биом мира по умолчанию, запись и загрузка
const w = new World(); assert.equal(w.biomeAt(5, 5, 5), 'plains');
w.setBiome('1,1,1', 'swamp'); assert.equal(w.biomeAt(5, 6, 7), 'swamp'); assert.equal(w.biomeAt(8, 5, 5), 'plains');
const w2 = new World(); w2.load(w.dump()); assert.equal(w2.biomeAt(4, 4, 4), 'swamp', 'биомы сохраняются');
w.setBiome('1,1,1', 'plains'); assert.equal(w.bio.size, 0, 'биом мира — без записи');

// ядро: биом — шаг истории, отмена возвращает
const c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map() }, () => {});
c.handle({ t: 'load', world: new World().dump() });
c.handle({ t: 'apply', changes: [['v:0,0,0', null, 'swamp'], ['v:1,0,0', null, 'swamp']] });
assert.equal(c.world.biomeAt(1, 1, 1), 'swamp'); assert.equal(c.world.biomeAt(5, 1, 1), 'swamp');
c.handle({ t: 'undo' }); assert.equal(c.world.biomeAt(1, 1, 1), 'plains', 'отмена');
c.handle({ t: 'redo' }); assert.equal(c.world.biomeAt(1, 1, 1), 'swamp', 'повтор');
c.stop();
console.log('biomes ok');

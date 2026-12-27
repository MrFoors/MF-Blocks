// Проверка: npm test
import { World } from '../src/core/world/world.ts';

const ok = (c: any, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const w = new World();
w.set('0,0,0', 'stone'); w.set('-1,5,-70', 'dirt'); w.set('63,2,64', 'stone'); w.set('0,0,0', 'grass');
ok(w.size === 3 && w.get('-1,5,-70') === 'dirt' && w.get('0,0,0') === 'grass' && !w.has('1,0,0'), 'get/set');
ok(w.touched.has((-1 + 32768) * 65536 + (1 + 32768)) === false && w.touched.has((1 + 32768) * 65536 + (1 + 32768)), 'сосед по краю');
ok(JSON.stringify(w.bounds()) === '[-1,0,-70,63,5,64]', 'bounds ' + w.bounds());
for (const k of w.chunks.keys()) { const c = w.chunks.get(k)!, all = w.topsOf(k); ok(all.every((y, i) => y === w.top(c.x * 64 + (i & 63), c.z * 64 + (i >> 6))), 'topsOf — как top'); }
ok([...w.keysIn([-5, 0, -80], [0, 9, 0])].sort().join() === '-1,5,-70,0,0,0', 'keysIn');
const d = JSON.stringify(w.dump()), w2 = new World(); w2.id('lava'); w2.load(JSON.parse(d));
ok(JSON.stringify(w2.dump()) === d && w2.size === 3 && w2.states().sort().join() === 'dirt,grass,stone', 'dump/load');
w.delete('-1,5,-70'); ok(w.size === 2 && w.maxY() === 2 && w.top(63, 64) === 2, 'delete');
console.log('world ok');
// подгрузка по кускам: кусок приходит со своей палитрой и не считается несохранённым; выгрузка возвращает счётчики
{ const { World, ck } = await import('../src/core/world/world.ts');
  const src = new World(); for (let x = 64; x < 70; x++) src.set(x + ',0,5', 'stone'); src.set('65,1,5', 'dirt');
  const w = new World(); w.set('0,0,0', 'glass'); w.unsaved.clear(); w.touched.clear();
  w.putChunk(src.pal, src.chunkData(ck(1, 0)));
  if (w.size !== 8 || w.get('65,1,5') !== 'dirt' || w.unsaved.size || !w.touched.has(ck(0, 0))) { console.error('FAIL putChunk', w.size); process.exit(1); }
  w.dropChunk(ck(1, 0)); if (+w.size !== 1 || w.states().join() !== 'glass' || w.has('64,0,5')) { console.error('FAIL dropChunk', w.size); process.exit(1); }
  console.log('stream chunks ok'); }
// листва: distance на картинку не влияет — кусок не пересобираем, но записываем
{ const { World } = await import('../src/core/world/world.ts'); const w = new World(), L = (d: number) => `minecraft:oak_leaves[distance=${d},persistent=false,waterlogged=false]`;
  w.set('5,5,5', L(1)); w.touched.clear(); w.touchedY.clear(); w.unsaved.clear(); w.set('5,5,5', L(2)); if (w.touched.size || !w.unsaved.size) { console.error('FAIL листва'); process.exit(1); }
  w.set('5,5,5', L(2).replace('waterlogged=false', 'waterlogged=true')); if (!w.touched.size) { console.error('FAIL листва в воде'); process.exit(1); } console.log('leaves ok'); }
test('клетка из слоёв подряд — та же, что из слоёв по высоте: правки, пустые слои, ниже −64, уход куска', () => {
  const w = new World(); let s = 7; const r = (n: number) => (s = s * 16807 % 2147483647) % n, want = new Map<string, number>(), ids = ['', 'minecraft:stone', 'minecraft:dirt'].map(q => w.id(q));
  for (let i = 0; i < 6000; i++) { const x = r(70) - 3, y = [-70, -65, -64, 0, 319, 1000][r(6)], z = r(2), v = ids[r(3)]; w.setId(x, y, z, v); want.set([x, y, z].join(), v); }
  for (const [k, v] of want) { const [x, y, z] = k.split(',').map(Number); assert.equal(w.idAt(x, y, z), v, k); }
  const c = w.chunks.get(ck(0, 0))!, n = c.n; w.setId(5, 0, 0, w.idAt(5, 0, 0) === ids[1] ? ids[2] : ids[1]); assert.notEqual(c.n, n, 'метка правки сменилась');
  w.dropChunk(ck(0, 0)); assert.equal(w.idAt(5, 0, 0), 0); w.setId(5, 0, 0, ids[1]); assert.ok(w.chunks.get(ck(0, 0))!.n > n, 'у нового куска метка новая');
});

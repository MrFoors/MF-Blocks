// Слои мира в памяти WebAssembly (world/store.ts) — тот же мир, что в обычных массивах: правки, приход и уход кусков, рост памяти
import test from 'node:test'; import assert from 'node:assert/strict';
import { World, ck } from '../src/core/world/world.ts';

test('мир в памяти WebAssembly — тот же, и после роста; место ушедших кусков достаётся новым', () => {
  let s = 3; const int = (n: number) => Math.floor((s = s * 16807 % 2147483647) / 2147483647 * n), a = new World(), b = new World().keep(48), st = b.store!, all = [a, b]; for (const w of all) { w.min = -64; w.max = 319; }
  const names = ['stone', 'dirt', 'sand', 'oak_planks', 'glass'].map(n => 'minecraft:' + n); for (const n of names) for (const w of all) w.id(n);
  const piece = (x: number, z: number, h: number) => [x, z, Array.from({ length: h }, (_, i) => [i - 64, i % 5 ? [100, 1 + i % 4, 1000, 0, 2996, 2] : [4096, 0]])] as any; // слой за слоем, есть и пустые
  const same = () => { const d = (w: World) => { const { pal, c } = w.dump(); return JSON.stringify(c.map(([x, z, l]: any) => [x, z, l.map(([y, r]: any) => [y, r.map((v: number, i: number) => i & 1 ? pal[v] : v)])])); }; assert.equal(d(b), d(a)); for (let i = 0; i < 4000; i++) { const x = int(700) - 350, y = int(400) - 70, z = int(700) - 350; assert.equal(b.idAt(x, y, z), a.idAt(x, y, z)); } assert.equal(b.size, a.size); };
  const edit = (n: number) => { for (let i = 0; i < n; i++) { const x = int(700) - 350, y = int(384) - 64, z = int(700) - 350, v = int(6); for (const w of all) w.setId(x, y, z, v); } };
  for (let x = -5; x < 5; x++) for (let z = -5; z < 5; z++) { const c = piece(x, z, 80 + int(60)); for (const w of all) w.putChunk(['', ...names], c); } assert.ok(st.grown > 0, 'память росла'); same(); edit(3000); same();
  const end = st.end; for (let q = 0; q < 6; q++) { for (let x = -5; x < 5; x++) { for (const w of all) w.dropChunk(ck(x, q - 5)); const c = piece(x, q - 5, 60 + int(20)); for (const w of all) w.putChunk(['', ...names], c); } edit(500); } same(); assert.ok(st.end - end < 5e6, 'место не копится');
  for (const w of all) w.clear(); same(); edit(200); same(); const n = st.free.length; assert.equal(new Set(st.free).size, n, 'место в запасе — по одному разу');
});

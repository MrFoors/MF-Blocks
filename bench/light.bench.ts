// Замер счёта света: node bench/light.bench.ts — лес 256×256 (шаблон «Лес») и город из башен: весь мир заново, память, правки
import { Light } from '../src/core/world/light.ts';
import { generate } from '../src/editor/terrain.ts';
import { city, lightEdits } from '../src/server/lightBench.ts';
import type { World } from '../src/core/world/world.ts';
const med = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];
for (const [name, w] of [['лес 256×256', generate('forest', 256, 1)], ['город', city()]] as [string, World][]) {
  const l = new Light(w), full: number[] = []; for (let i = 0; i < 9; i++) { const t = performance.now(); l.full(); full.push(performance.now() - t); }
  let blocks = 0; for (const c of w.chunks.values()) blocks += c.layers.size * 8192;
  console.log(`${name}: блоков ${w.size}, счёт первый ${full[0].toFixed(0)} мс, обычно ${med([...full]).toFixed(0)} мс, память ${(l.pack() / 1048576).toFixed(1)} МБ (блоки ${(blocks / 1048576).toFixed(1)} МБ)`);
  const e = Array.from({ length: 9 }, () => lightEdits(w, l)); for (const j of [0, 1]) console.log(`  ${e[0][j].k}: ${med(e.map(x => x[j].ms)).toFixed(2)} мс, клеток картинки ${[...e[0][j].cells.values()].reduce((a, s) => a + s.size, 0)}`);
}

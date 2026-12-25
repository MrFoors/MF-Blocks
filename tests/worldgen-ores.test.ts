// Руды и породы (docs/worldgen.md, шаг Б) против записи игры (Actions «Генерация мира» → data/game/26.3/worldgen)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chunk, Palette, Region } from '../src/core/worldgen/chunk.ts';
import { Decorator } from '../src/core/worldgen/features.ts';
import { WorldRandom, decorationSeed, zoomSeed } from '../src/core/worldgen/random.ts';
import { Zoom } from '../src/core/worldgen/zoom.ts';
import { chunkRandom } from '../src/core/structure/random.ts';
import { render } from '../tools/worldgen.ts';
import { setBlocks } from '../src/core/world/blocks.ts';
import { load } from '../tools/gamedata.ts';

const g0 = load(new URL('..', import.meta.url).pathname), B: Parameters<typeof setBlocks>[0] = {}; // свойства блоков — из данных игры
for (const b of g0.blocks) B[b.name.slice(10)] = { props: b.props || {}, def: Object.fromEntries((g0.states.props[b.default] || '').split(',').filter(Boolean).map((p: string) => p.split('='))) };
setBlocks(B, Object.keys(B), 5000);
const D = new URL('../data/game/26.3/worldgen/', import.meta.url), S = new URL('./worldgen/', import.meta.url), read = (u: URL) => JSON.parse(readFileSync(u, 'utf8'));
const mod = (a: number, b: number) => (a % b + b) % b, bare = (s: string) => s.replace('minecraft:', '');
/** данные игры — в репозитории их нет: скачать оттуда же, откуда берёт сайт, и держать во временной папке */
const get = async (path: string) => { const dir = join(tmpdir(), 'mf-blocks-26.3-data'), f = join(dir, path.replaceAll('/', '_')); if (!existsSync(f)) { const r = await fetch('https://raw.githubusercontent.com/misode/mcmeta/26.3-data/data/minecraft/' + path); if (!r.ok) throw new Error(path + ' ' + r.status); mkdirSync(dir, { recursive: true }); writeFileSync(f, Buffer.from(await r.arrayBuffer())); } return JSON.parse(readFileSync(f, 'utf8')); };

/** земля сцены — как у записывателя (WorldgenDump): слои, ступеньки, ходы вдоль z */
function land(sc: any, cx: number, cz: number, pal: Palette) {
  const c = new Chunk(cx, cz, pal), col: number[] = sc.ground.flatMap(([s, n]: [string, number]) => Array(n).fill(pal.id(s.replace(/^minecraft:water$/, 'minecraft:water[level=0]').replace(/^minecraft:deepslate$/, 'minecraft:deepslate[axis=y]')))), low = sc.ground[0][1];
  for (let x = cx * 16; x < cx * 16 + 16; x++) for (let z = cz * 16; z < cz * 16 + 16; z++) { const up = sc.steps ? mod(Math.floor(x / sc.steps[0]) + Math.floor(z / sc.steps[1]), 4) : 0;
    for (let i = 0; i < col.length + up; i++) { const y = c.min + i, b = sc.burrows; if (b && i > 0 && mod(x, b[0]) < b[2] && mod(y, b[1]) < b[2]) continue; c.ids[c.index(x, y, z)] = col[i < low ? i : Math.max(low - 1, i - up)]; } }
  c.freeze(); return c;
}
class Land extends Region {
  zoom: Zoom; list: string[]; constructor(seed: bigint, cx: number, cz: number, chunk: (x: number, z: number) => Chunk, list: string[]) { super(seed, cx, cz, chunk); this.zoom = new Zoom(seed); this.list = list; }
  quart = (x: number, y: number, z: number) => { y = Math.max(-16, Math.min(79, y)); return this.list[mod(Math.floor(x / 3) + Math.floor(y / 4) + Math.floor(z / 3), this.list.length)]; };
  override biome(x: number, y: number, z: number) { return this.zoom.biome(x, y, z, this.quart); }
}

test('случайное генерации: быстрое — то же, что сверенное с игрой; порядок украшений — из записи', () => {
  for (const [cx, cz] of [[0, 0], [-5, 9], [1200, -77]]) { const a = new WorldRandom(0n), b = chunkRandom(20261225n, cx, cz, 6, 11); a.seed(BigInt.asIntN(64, decorationSeed(20261225n, cx, cz) + 60011n));
    for (let i = 0; i < 300; i++) { const n = [16, 3, 7, 100, 385, 64][i % 6]; assert.deepEqual([a.int(n), a.float(), a.double(), a.bool(), a.long()], [b.int(n), b.float(), b.double(), b.bool(), b.long()]); } }
  assert.equal(readFileSync(new URL('../src/core/worldgen/gen/order.ts', import.meta.url), 'utf8'), render(), 'gen/order.ts устарел — node tools/worldgen.ts');
});

for (const file of readdirSync(S).filter(f => f.startsWith('ores-')).sort()) test('как в игре: ' + file.replace('.json', ''), async t => {
  const sc = read(new URL(file, S)), g = read(new URL(file, D)), seed = BigInt(g.seed), list: string[] = sc.biomes.map(bare); assert.equal(zoomSeed(seed), BigInt(g.zoom));
  let dec: Decorator; try { dec = await Decorator.load(list, get); } catch (e) { console.error(String(e)); return t.skip('нет сети'); }
  const pal = new Palette(), chunks = new Map<string, Chunk>(), was = new Map<string, Uint16Array>(), chunk = (x: number, z: number) => { const k = x + ',' + z; let c = chunks.get(k); if (!c) { chunks.set(k, c = land(sc, x, z, pal)); was.set(k, c.ids.slice()); } return c; };
  for (const { chunk: [cx, cz], near, placed } of g.chunks) { const w = new Land(seed, cx, cz, chunk, list), got: any[] = []; let last = new Map<string, Uint16Array>(); const around = () => { const m = new Map<string, Uint16Array>(); for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) m.set(x + ',' + z, chunk(x, z).ids.slice()); return m; };
    last = around();
    dec.run(w, near.map(bare), p => { const now = around(); let n = 0; const text: string[] = []; for (const [k, b] of now) { const a = last.get(k)!; for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) { n++; text.push(`${k},${i},${pal.list[b[i]]};`); } } got.push(['minecraft:' + p.name, p.step, p.index, n, crc32(text.join(''))]); last = now; });
    assert.deepEqual(got, placed, 'каждая руда по отдельности'); }
  const layers: any = {}, count: Record<string, number> = {}; for (const [k, c] of chunks) { const a = was.get(k)!, l: any = layers[k] = {}; for (let y = 0; y < c.height; y++) { let n = 0, s = ''; for (let i = 0; i < 256; i++) { const v = c.ids[y << 8 | i]; if (v !== a[y << 8 | i]) { n++; s += i + ',' + pal.list[v] + ';'; count[pal.list[v]] = (count[pal.list[v]] ?? 0) + 1; } } if (n) l[c.min + y] = [n, crc32(s)]; } }
  assert.deepEqual(count, { ...g.count }); const touched = (o: any) => Object.fromEntries(Object.entries(o).filter(([, l]) => Object.keys(l as object).length)); assert.deepEqual(touched(layers), touched(g.layers), 'каждая клетка'); // нетронутые чанки между выбранными запись тоже перечисляет
});

// Коробка брони складывается так же, как коробки модели игрока, выгруженные из игры (public/models/player.json)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/render/armor.ts', import.meta.url), 'utf8'), a = src.indexOf('export function cube'), b = src.indexOf('type Box');
const { stripTypeScriptTypes } = await import('node:module'); const { cube } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(src.slice(a, b)))); // сам файл тянет three и браузер
const m = JSON.parse(readFileSync(new URL('../public/models/player.json', import.meta.url), 'utf8'));
const find = (p: any, n: string): any => p.name === n ? p : (p.children ?? []).map((c: any) => find(c, n)).find(Boolean);
const key = (p: number[], uv: number[], i: number, flip: boolean) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2], uv[i * 2], flip ? 1 - uv[i * 2 + 1] : uv[i * 2 + 1]].map(v => Math.round(v * 1e4) / 1e4 + 0).join();
for (const [name, u, v, at, size] of [['head', 0, 0, [-4, -8, -4], [8, 8, 8]], ['body', 16, 16, [-4, 0, -2], [8, 12, 4]], ['right_arm', 40, 16, [-3, -2, -2], [4, 12, 4]]] as [string, number, number, number[], number[]][])
  test('коробка: ' + name, () => { const c = cube(u, v, at, size, 0, false, 64, 64), mine = Array.from({ length: 24 }, (_, i) => key(c.pos, c.uv, i, true)).sort();
    const game = find(m, name).polys.flatMap((q: number[]) => [0, 1, 2, 3].map(i => key([q[i * 5], q[i * 5 + 1], q[i * 5 + 2]], [q[i * 5 + 3], q[i * 5 + 4]], 0, false))).sort(); assert.deepEqual(mine, game); });

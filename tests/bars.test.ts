import { test } from 'node:test';
import assert from 'node:assert/strict';
(globalThis as any).matchMedia = () => ({ matches: false });
const { bottomBar } = await import('../src/client/ui/bars.ts');
test('полосы Android: сколько снизу; клавиатура и поворот — не полосы', () => {
  assert.deepEqual([55, 87, 39, 16, 0, -55, 260].map(bottomBar), [16, 48, 16, 16, null, null, null]);
});

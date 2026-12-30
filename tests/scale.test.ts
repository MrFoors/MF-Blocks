import test from 'node:test'; import assert from 'node:assert/strict'; 
Object.assign(globalThis, { location: new URL('http://x/'), localStorage: {}, matchMedia: () => ({ matches: false }) }); // файл браузерный, считают только числа
const { autoBar, levels } = await import('../src/client/ui/scale.ts');
const all = (w: number, h: number, land: boolean, dpr: number) => levels(autoBar(w - (land ? 192 : 8), 182, h, land, dpr), dpr).map(s => +(s * dpr).toFixed(2));
test('масштаб интерфейса: от мелкого к «Авто», целое число точек экрана, крупнее «Авто» нет', () => {
  assert.deepEqual(all(1920, 1080, false, 1), [1, 2, 3]); assert.deepEqual(all(1536, 864, false, 1.25), [1, 2, 3, 3.75]);
  assert.deepEqual(all(393, 851, false, 2.75), [3, 4, 5, 5.75]); assert.deepEqual(all(873, 393, true, 2.75), [3, 4, 5, 6.25]); assert.deepEqual(all(200, 300, false, 1), [1]);
});

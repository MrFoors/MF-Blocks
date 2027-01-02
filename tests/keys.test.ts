import test from 'node:test'; import assert from 'node:assert/strict'; import { Wheel, chord, clash, paired, heard, turnBy, wheelBy } from '../src/client/binds.ts';
test('свои клавиши: что услышит игра', () => {
  assert.equal(heard('KeyE', {}), null); assert.equal(heard('KeyZ', {}), null); // по умолчанию — ничего не менять
  const b = { inventory: 'KeyI' }; assert.deepEqual(heard('KeyI', b), ['KeyE']); assert.deepEqual(heard('KeyE', b), []); // I открывает, E молчит
  assert.deepEqual(heard('KeyE', { inventory: '' }), []); // снята
  assert.deepEqual(heard('KeyQ', { inventory: 'KeyQ' })!.sort(), ['KeyE', 'KeyQ']); // одна на двоих — оба
  assert.deepEqual(heard('KeyR', { attack: 'KeyR' }), ['Mouse0']); assert.deepEqual(heard('Mouse0', { attack: 'KeyR' }), []); assert.deepEqual(heard('Mouse3', { sprint: 'Mouse3' }), ['ControlLeft']);
  assert.equal(heard('ShiftRight', {}), null); assert.deepEqual(heard('ShiftRight', { sneak: 'KeyC' }), []); assert.deepEqual(heard('ShiftRight', { inventory: 'ShiftRight' }), ['KeyE']);
  const p = { pickItem: 'KeyP' }; assert.deepEqual(heard('Mouse1', p), []); assert.equal(heard('Mouse1', p, true), null); // наблюдателю средняя кнопка — его меню
});
test('одинаковые клавиши: обе по умолчанию — не в счёт', () => { assert.deepEqual(clash('pickItem', {}), []); assert.deepEqual(clash('drop', { inventory: 'KeyQ' }), ['inventory']); assert.deepEqual(clash('inventory', { inventory: 'KeyQ' }), ['drop']); assert.deepEqual(clash('drop', { drop: '', inventory: '' }), []); });
test('мышь: 100 % — как раньше, колесо копит мелкие шажки', () => {
  assert.ok(Math.abs(turnBy(100) - 1) < 1e-12); assert.ok(Math.abs(turnBy(200) - 4.096) < 1e-9); assert.equal(wheelBy(0), 1);
  const w = new Wheel(); assert.deepEqual([.4, .4, .4, -1, -.5, -.5].map(d => w.roll(d)).map(n => n + 0), [0, 0, 1, -1, 0, -1]);
});
test('сочетания: вместе — одно, по отдельности — своё', () => {
  const b = { inventory: chord('ControlRight', 'KeyG') }; assert.equal(b.inventory, 'ControlLeft+KeyG');
  assert.equal(heard('KeyG', b), null); assert.deepEqual(heard('KeyE', b), []); // одна G — ничего, E ушла
  assert.deepEqual(heard('KeyG', b, false, ['ControlLeft']), ['KeyE']); assert.deepEqual(heard('KeyG', b, false, ['ControlRight']), ['KeyE']); assert.deepEqual(heard('ControlLeft', b, false, ['KeyG']), ['KeyE']); // порядок и сторона не важны
  assert.deepEqual(heard('KeyQ', { inventory: 'ShiftLeft+KeyQ' }, false, ['ShiftLeft']), ['KeyE']); assert.equal(heard('KeyQ', { inventory: 'ShiftLeft+KeyQ' }, false, ['KeyW']), null); // сочетание главнее выбросить
  assert.equal(paired('KeyG', b, false, []), null); assert.deepEqual(clash('inventory', { inventory: 'KeyA+KeyB', drop: 'KeyB+KeyA' }), ['drop']); assert.equal(chord('KeyG', 'KeyG'), 'KeyG');
});

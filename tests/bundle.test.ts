// Мешок (core/world/bundle.ts) и щелчки по нему — правила BundleItem, BundleContents
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FULL, chosen, inBundle, shown, stow, weight } from '../src/core/world/bundle.ts';
import { Inv, ownMenu, type It } from '../src/core/player/inventory.ts';

const it = (id: string, count = 1, components?: unknown): It => ({ id: 'minecraft:' + id, count, ...(components ? { components } : {}) });
const s = (x: It | null | undefined) => x ? x.id.replace('minecraft:', '') + ':' + x.count : '', all = (b: It) => inBundle(b).map(s).join(' ');
test('вес: по размеру стопки, мешок в мешке, улей с пчёлами, шалкер не лезет', () => {
  let [b, k] = stow(it('bundle'), it('stone', 40)); assert.equal(k, 40); [b, k] = stow(b, it('ender_pearl', 16)); assert.equal(k, 6); assert.equal(weight(b), FULL); assert.equal(all(b), 'ender_pearl:6 stone:40');
  assert.equal(stow(b, it('dirt'))[1], 0); assert.equal(stow(it('bundle'), it('iron_sword'))[1], 1); assert.equal(stow(it('bundle'), it('red_shulker_box'))[1], 0);
  assert.equal(weight(stow(it('bundle'), stow(it('red_bundle'), it('stone', 10))[0])[0]), 14); assert.equal(weight(stow(it('bundle'), it('beehive', 1, { 'minecraft:bees': [{}] }))[0]), FULL);
  [b] = stow(stow(stow(it('bundle'), it('stone', 3))[0], it('dirt', 2))[0], it('stone', 4)); assert.equal(all(b), 'stone:7 dirt:2', 'к таким же — и вперёд');
  assert.deepEqual([1, 4, 5, 12, 13, 16, 17].map(shown), [1, 4, 5, 12, 8, 11, 8]);
});
test('щелчки: предметом по мешку, мешком по предмету, правая — достать, выбранный', () => {
  const v = new Inv(), m = ownMenu(v, [null, null, null, null], () => { }), was: string[] = []; (m.constructor as any).heard = (w: string) => was.push(w);
  v.items[0] = it('bundle'); v.items[1] = it('stone', 60); v.items[2] = it('dirt', 10); m.click(37); m.click(36); assert.equal(all(v.items[0]!), 'stone:60'); assert.equal(m.carried, null);
  m.click(36); assert.equal(s(m.carried), 'bundle:1'); m.click(38); assert.equal(s(v.items[2]), 'dirt:6'); assert.equal(all(m.carried!), 'dirt:4 stone:60'); m.click(38); assert.equal(s(v.items[2]), 'dirt:6', 'полный');
  m.click(39, true); assert.equal(s(v.items[3]), 'dirt:4'); m.click(36); assert.equal(s(v.items[0]), 'bundle:1'); m.click(39); m.click(36);
  chosen.i = 1; m.click(36, true); assert.equal(s(m.carried), 'stone:60', 'выбранный колесом'); assert.equal(chosen.i, -1); m.click(37); m.click(36, true); assert.equal(s(m.carried), 'dirt:4'); assert.deepEqual(v.items[0], it('bundle'), 'пустой — как новый');
  assert.deepEqual(was, ['insert', 'insert', 'insert_fail', 'remove_one', 'insert', 'remove_one', 'remove_one']);
});

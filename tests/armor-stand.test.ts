// Стойка для брони (core/entity/decoration/armorStand.ts): надеть, снять, поменять, сломать
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dress, stand } from '../src/core/entity/decoration/armorStand.ts';
import { makeEnv } from '../src/server/env.ts';
import { Core } from '../src/server/core.ts';

const it = (id: string, count = 1) => ({ id: 'minecraft:' + id, count });
const all: Core[] = [];
function setup() {
  const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), () => { }); c.handle({ t: 'edit', cells: Array.from({ length: 49 }, (_, i) => [`${i % 7},0,${Math.floor(i / 7)}`, 'minecraft:stone']) }); const w = c.mobs as any; (c as any).guard = { inv: false, eye: 1.62 }; (c as any).rules.drops = true;
  all.push(c); return { c, w, e: stand(w, 3.5, 1, 3.5, 30)!, items: () => c.sim.filter(o => o.kind === 'item').map(o => (o as any).item.id.slice(10)).sort().join(' ') };
}
test('надеть из стопки, поменять, снять по высоте щелчка; не броня — нет', () => {
  const { w, e } = setup(); assert.equal(e.yaw, 45 * Math.floor(((30 - 180) + 22.5) / 45)); assert.equal(stand(w, 3.7, 1, 3.5, 0), null, 'занято');
  assert.equal(dress(w, e, it('stone'), 1), undefined); assert.equal(dress(w, e, it('iron_helmet'), 1), null); assert.deepEqual(dress(w, e, it('carved_pumpkin', 5), 1), undefined, 'занято, а в руке стопка');
  assert.equal((dress(w, e, it('diamond_helmet'), 0) as any).id, 'minecraft:iron_helmet'); dress(w, e, it('iron_boots'), 0); assert.equal(dress(w, e, undefined, 1), undefined, 'там пусто');
  assert.equal((dress(w, e, undefined, .3) as any).id, 'minecraft:iron_boots'); assert.equal((dress(w, e, undefined, 1.8) as any).id, 'minecraft:diamond_helmet'); assert.deepEqual(e.worn, [null, null, null, null]);
});
test.after(() => { for (const c of all) c.stop(); });
test('два быстрых удара — стойка и броня; взрыв — только броня; творческий — ничего; снежок не ломает', () => {
  let s = setup(); dress(s.w, s.e, it('iron_boots'), 0); s.w.hurt(s.e, 1, { player: true, dir: [1, 0] }); assert.equal(s.e.removed, false); s.w.hurt(s.e, 1, { player: true, dir: [1, 0] }); assert.equal(s.items(), 'armor_stand iron_boots');
  s = setup(); dress(s.w, s.e, it('iron_boots'), 0); s.w.hurt(s.e, 0, { shot: true, player: true }); assert.equal(s.e.removed, false); s.w.hurt(s.e, 9, { blast: true }); assert.equal(s.items(), 'iron_boots');
  s = setup(); (s.c as any).guard.inv = true; s.w.hurt(s.e, 1, { player: true }); assert.equal(s.e.removed, true); assert.equal(s.items(), '');
});

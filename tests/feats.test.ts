// Достижения: таблица из игры, условия, видимость, раскладка
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FEATS } from '../src/core/player/gen/feats.ts';
import { byId, Feats, fits, groups, layout, roots, strange } from '../src/core/player/feats.ts';
const it = (id: string, components?: unknown) => ({ id: 'minecraft:' + id, count: 1, components });

test('таблица целая: 126 штук, у каждой родитель, все слова условий знакомы', () => {
  assert.equal(FEATS.length, 126); assert.equal(roots.length, 5); for (const f of FEATS) { assert.ok(!f.up || byId.has(f.up), f.id); for (const g of groups(f)) for (const k of g) assert.ok(k in f.crit, f.id + ' ' + k); }
  // событие, в котором есть всё: незнакомое слово попадёт в strange, даже если условие не сошлось раньше
  const all = (c: any): any[] => c && typeof c === 'object' ? [c, ...Object.values(c).flatMap(all)] : []; const words = new Set<string>();
  for (const f of FEATS) for (const [, c] of Object.values(f.crit)) { fits(c, {}); for (const o of all(c)) for (const k of Object.keys(o)) if (!/^\d+$/.test(k)) words.add(k); }
  assert.deepEqual([...strange], []);
});
test('предметы: камень, полный доспех', () => {
  const f = new Feats(), got: string[] = []; f.earned = a => got.push(a.id);
  f.hit('inventory_changed', { items: [it('cobblestone')] }); assert.deepEqual(got, ['story/mine_stone']); f.hit('inventory_changed', { items: [it('cobblestone')] }); assert.equal(got.length, 1, 'второй раз — ничего');
  f.hit('inventory_changed', { items: [it('netherite_helmet'), it('netherite_chestplate'), it('netherite_leggings')] }); assert.ok(!got.includes('nether/netherite_armor')); f.hit('inventory_changed', { items: [it('netherite_helmet'), it('netherite_chestplate'), it('netherite_leggings'), it('netherite_boots')] }); assert.ok(got.includes('nether/netherite_armor'));
});
test('мобы: любой, дальний выстрел, капитан, порода', () => {
  const f = new Feats(), got: string[] = []; f.earned = a => got.push(a.id);
  f.hit('player_killed_entity', { entity: { type: 'cow' } }); assert.deepEqual(got.splice(0), ['adventure/root']);
  f.hit('player_killed_entity', { entity: { type: 'skeleton', away: [40, 0, 40] }, by: { type: 'arrow', tags: ['is_projectile'] } }); assert.deepEqual(got.splice(0), ['adventure/kill_a_mob', 'adventure/sniper_duel']);
  f.hit('player_killed_entity', { entity: { type: 'pillager' } }); assert.equal(got.length, 0); f.hit('player_killed_entity', { entity: { type: 'pillager', captain: true } }); assert.deepEqual(got.splice(0), ['adventure/voluntary_exile']);
  f.hit('tame_animal', { entity: { type: 'cat', variant: 'all_black' } }); assert.equal(f.count(byId.get('husbandry/complete_catalogue')!), 1);
});
test('блок под рукой: маяк якоря, книжная полка с компаратором, мёд с дымом', () => {
  const f = new Feats(), got: string[] = []; f.earned = a => got.push(a.id);
  f.hit('item_used_on_block', { place: { at: () => 'minecraft:respawn_anchor[charges=3]', tool: it('glowstone') } }); assert.equal(got.length, 0); f.hit('item_used_on_block', { place: { at: () => 'minecraft:respawn_anchor[charges=4]', tool: it('glowstone') } }); assert.deepEqual(got.splice(0), ['nether/charge_respawn_anchor']);
  f.hit('placed_block', { place: { at: (x, _, z) => !x && !z ? 'minecraft:comparator[facing=north]' : z === -1 && !x ? 'minecraft:chiseled_bookshelf[facing=east]' : null } }); assert.deepEqual(got.splice(0), ['adventure/read_power_of_chiseled_bookshelf']);
  const hive = (smoke: boolean) => ({ place: { at: () => 'minecraft:beehive[honey_level=5]', tool: it('glass_bottle'), smoke } }); f.hit('item_used_on_block', hive(false)); assert.equal(got.length, 0); f.hit('item_used_on_block', hive(true)); assert.deepEqual(got.splice(0), ['husbandry/safely_harvest_honey']);
});
test('пиглин в золотой броне игрока не отвлекается в зачёт', () => {
  const f = new Feats(), give = (head: string) => f.hit('player_interacted_with_entity', { entity: { type: 'piglin' }, item: it('gold_ingot'), player: { type: 'player', gear: { head: it(head) } } });
  assert.equal(give('golden_helmet'), false); assert.equal(give('iron_helmet'), true);
});
test('видно сделанное, его предков и два шага вперёд; скрытое — только сделанное', () => {
  const f = new Feats(), story = byId.get('story/root')!; assert.equal(f.shown(story).size, 0); f.hit('inventory_changed', { items: [it('crafting_table')] });
  assert.deepEqual([...f.shown(story)].sort(), ['story/mine_stone', 'story/root', 'story/upgrade_tools']);
  const a = new Feats(); a.hit('player_killed_entity', { entity: { type: 'cow' } }); const s = a.shown(byId.get('adventure/root')!); assert.ok(s.has('adventure/shoot_arrow')); assert.ok(!s.has('adventure/voluntary_exile')); assert.ok(!s.has('adventure/hero_of_the_village'));
});
test('раскладка: глубина — по родителям, в столбце никто не стоит ближе ряда', () => {
  for (const r of roots) { const p = layout(r), cols = new Map<number, number[]>(); for (const [id, [x, y]] of p) { const up = byId.get(id)!.up; if (up) assert.equal(x, p.get(up)![0] + 1); assert.ok(y >= 0); cols.set(x, [...cols.get(x) ?? [], y]); }
    for (const l of cols.values()) l.sort((a, b) => a - b).forEach((y, i) => assert.ok(!i || y - l[i - 1] > .999, r.id + ' ' + l)); }
});

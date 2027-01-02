// Команды с селекторами и блоками: разбор, выбор и что делает ядро (server/order.ts)
import test from 'node:test'; import assert from 'node:assert/strict';
import { hints, parse, smart, wrong } from '../src/core/player/brigadier.ts';
import { tree } from '../src/core/player/commands.ts';
import { select, type Who } from '../src/core/player/select.ts';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

const T = tree(true, true), list = (s: string) => hints(parse(T, s), s.length, { name: 'Steve' }).map(h => s.slice(0, h.from) + h.text), err = (s: string) => { const e = wrong(parse(T, s)); return e && e.key; };
const read = (s: string) => { const p = parse(T, s), e = wrong(p); if (e) throw e; return { run: p.steps.at(-1)!.node.run!, args: Object.fromEntries(p.steps.filter(q => q.node.arg).map(q => [q.node.name, q.value])) as any, path: p.steps.map(q => q.node.name) }; };

test('селекторы: подсказки по местам', () => {
  assert.deepEqual(list('/kill @'), ['@a', '@e', '@n', '@p', '@r', '@s'].map(s => '/kill ' + s)); assert.deepEqual(list('/kill S'), ['/kill Steve']); assert.deepEqual(list('/kill @e'), ['/kill @e[']); assert.ok(list('/kill @e[').includes('/kill @e[type=')); assert.deepEqual(list('/kill @e[ty'), ['/kill @e[type=']);
  assert.ok(list('/kill @e[type=zom').includes('/kill @e[type=minecraft:zombie')); assert.ok(list('/kill @e[type=!cre').includes('/kill @e[type=!minecraft:creeper')); assert.deepEqual(list('/kill @e[limit=1'), ['/kill @e[limit=1,', '/kill @e[limit=1]']); assert.deepEqual(list('/kill @e[sort=n'), ['/kill @e[sort=nearest']);
  assert.ok(list('/setblock 1 2 3 oak_sta').includes('/setblock 1 2 3 minecraft:oak_stairs')); assert.ok(list('/setblock 1 2 3 oak_stairs[').includes('/setblock 1 2 3 oak_stairs[facing=')); assert.deepEqual(list('/setblock 1 2 3 oak_stairs[facing=n'), ['/setblock 1 2 3 oak_stairs[facing=north']); assert.deepEqual(list('/give @s diamond_sw'), ['/give @s minecraft:diamond_sword']);
});
test('ошибки', () => {
  for (const [s, k] of [['/kill @x', 'argument.entity.selector.unknown'], ['/kill @', 'argument.entity.selector.missing'], ['/kill @e[foo=1]', 'argument.entity.options.unknown'], ['/kill @e[type=1]', 'argument.entity.options.type.invalid'], ['/kill @e[limit=0]', 'argument.entity.options.limit.toosmall'], ['/kill @e[distance=-1]', 'argument.entity.options.distance.negative'], ['/kill @e[distance=5..1]', 'argument.range.swapped'], ['/kill @e[type=cow', 'argument.entity.options.unterminated'], ['/kill @s[limit=1]', 'argument.entity.options.inapplicable'], ['/kill @e[type', 'argument.entity.options.valueless'],
    ['/give @e stone', 'argument.player.entities'], ['/xp query @a levels', 'argument.player.toomany'], ['/give @s камень', 'argument.id.invalid'], ['/give @s stonne', 'argument.item.id.invalid'], ['/summon cov', 'argument.resource.not_found'], ['/setblock 1 2 3 stonne', 'argument.block.id.invalid'], ['/setblock 1 2 3 stone[a=b]', 'argument.block.property.unknown'], ['/setblock 1 2 3 oak_stairs[half=side]', 'argument.block.property.invalid'], ['/setblock 1 2 3 oak_stairs[half=top', 'argument.block.property.unclosed'], ['/setblock 1.5 2 3 stone', 'parsing.int.invalid'], ['/effect give @s speed 0', 'argument.integer.low']] as const) assert.equal(err(s), k, s);
  for (const s of ['/kill', '/kill @e[type=!player,distance=..10,limit=3,sort=nearest]', '/kill @e[type=!cow,type=!pig]', '/kill @e[name="Старый пёс"]', '/fill ~ ~ ~ ~5 ~5 ~5 stone replace dirt hollow', '/effect give @e[type=cow] speed infinite 2 true', '/tp @e[type=cow] @s', '/tp @s 1 2 3', '/tp 1 2 3', '/xp add @s 5 levels', '/help fill', '/setblock ~ ~-1 ~ oak_stairs[facing=north,half=top] destroy']) assert.equal(err(s), null, s);
  assert.equal(smart(T.kids.find(k => k.name === 'time')!), 'time (set|add|query)'); assert.equal(smart(T.kids.find(k => k.name === 'tp')!), 'tp -> teleport'); assert.equal(smart(T.kids.find(k => k.name === 'kill')!), 'kill [<targets>]');
});
const me: Who = { id: -1, type: 'player', name: 'Steve', x: .5, y: 10, z: .5, wide: .6, tall: 1.8, yaw: 0, pitch: 0, level: 5, mode: 'survival' };
test('кто подходит', () => {
  const mob = (id: number, type: string, x: number): Who => ({ id, type, x, y: 10, z: .5, wide: .9, tall: 1.4, yaw: 0, pitch: 0 }), all = [me, mob(1, 'cow', 8), mob(2, 'pig', 3), mob(3, 'cow', 20)], got = (s: string) => select(read('/kill ' + s).args.targets, all, me).map(e => e.id);
  assert.deepEqual(got('@e'), [-1, 1, 2, 3]); assert.deepEqual(got('@e[type=cow]'), [1, 3]); assert.deepEqual(got('@e[type=!cow]'), [-1, 2]); assert.deepEqual(got('@e[type=cow,sort=furthest,limit=1]'), [3]); assert.deepEqual(got('@n[type=!player]'), [2]); assert.deepEqual(got('@e[distance=2..10]'), [1, 2]); assert.deepEqual(got('@a'), [-1]); assert.deepEqual(got('@s[level=6..]'), []); assert.deepEqual(got('@s[gamemode=survival]'), [-1]); assert.deepEqual(got('@e[x=20,distance=..1]'), [3]); assert.deepEqual(got('@e[dx=5]'), [-1, 2]); assert.deepEqual(got('steve'), [-1]);
});
function world() {
  const w = new World(); for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) w.set(`${x},9,${z}`, 'minecraft:dirt'); const got: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => { got.push(m); }) as any;
  c.handle({ t: 'load', world: w.dump(), bes: [] }); c.handle({ t: 'rules', rules: { flow: true, fire: true, redstone: true, gravity: true, drops: true, cycle: false, grow: 0 } }); c.stop();
  return { c, go: (s: string, limit = 32768) => { got.length = 0; c.handle({ t: 'order', ...read(s), me, limit }); c.stop(); return got.find(m => m.t === 'order'); }, at: (k: string) => c.world.get(k)?.replace('minecraft:', ''), live: (kind: string) => c.sim.filter((e: any) => e.kind === kind && !e.removed) };
}
test('/setblock и /fill: что встало, сколько, что не вышло', () => {
  const { go, at, live, c } = world(); assert.equal(go('/setblock 0 10 3 stone').n, 1); assert.equal(at('0,10,3'), 'stone'); assert.equal(go('/setblock 0 10 3 stone').wrong[0], 'commands.setblock.failed'); assert.equal(go('/setblock 0 10 3 dirt keep').wrong[0], 'commands.setblock.failed'); assert.equal(go('/setblock ~ ~5000 ~ stone').wrong[0], 'argument.pos.outofworld');
  assert.equal(go('/setblock 0 10 3 air destroy').n, 1); assert.equal(at('0,10,3'), undefined); assert.equal(live('item').length, 1, 'сломан с добычей'); assert.match(at('1,10,1') ?? (go('/setblock 1 10 1 oak_stairs[half=top]'), at('1,10,1')), /facing=north,half=top,shape=straight,waterlogged=false/);
  assert.equal(go('/fill -3 11 -3 -1 13 -1 glass hollow').n, 27 - 1); assert.equal(at('-2,12,-2'), undefined); assert.equal(at('-3,12,-2'), 'glass'); assert.equal(go('/fill -3 11 -3 -1 13 -1 stone replace glass').n, 26); assert.equal(go('/fill 0 0 0 40 40 40 stone').wrong[0], 'commands.fill.toobig'); assert.equal(go('/fill 4 11 4 4 11 4 air').wrong[0], 'commands.fill.failed');
  go('/setblock 8 11 8 sticky_piston[facing=east]'); go('/setblock 9 11 8 stone'); go('/setblock 8 11 9 redstone_block'); for (let i = 0; i < 5; i++) c.tick(1); c.stop(); assert.equal(at('10,11,8'), 'stone', 'сигнал от /setblock доходит до поршня');
  go('/setblock 5 14 5 sand'); for (let i = 0; i < 5; i++) c.tick(1); c.stop(); assert.equal(live('falling').length, 1, 'песок без опоры падает');
});
test('/summon, /kill, /effect, /tp', () => {
  const { go, live, c } = world(); assert.deepEqual(go('/summon cow 3 10 3').done, [{ type: 'cow' }]); assert.deepEqual([live('mob')[0].x, live('mob')[0].z], [3.5, 3.5]); go('/summon tnt 5 10 5'); assert.equal(live('tnt').length, 1); go('/summon minecraft:zombie 4 10 4');
  assert.deepEqual(go('/effect give @e[type=cow] speed 10 1').done.length, 1); assert.equal(live('mob')[0].fx.level('speed'), 2); assert.equal(go('/effect give @e[type=cow] speed 5').done.length, 0, 'слабее — не вышло'); assert.equal(go('/effect give @e[type=zombie] poison').done.length, 0); assert.equal(go('/effect clear @e[type=cow]').done.length, 1);
  const t = go('/tp @e[type=cow] ~ ~ ~5'); assert.deepEqual(t.to, [.5, 10, 5.5]); assert.equal(live('mob')[0].z, 5.5); assert.equal(go('/tp @s @e[type=cow,limit=1]').dest.type, 'cow'); assert.equal(go('/kill @e[type=sheep]').wrong[0], 'argument.entity.notfound.entity');
  assert.deepEqual(go('/tp @e[type=cow] 1 10 1 450 -20').turn, [90, -20]); const cow = live('mob')[0]; assert.deepEqual([cow.head, cow.rot, cow.pitch], [90, 90, -20]); assert.equal(go('/tp @e[type=cow] 1 10 1').turn, undefined); assert.deepEqual(go('/tp @s @e[type=cow,limit=1]').turn.length, 2);
  const k = go('/kill @e'); assert.equal(k.self, true); assert.equal(k.done.length, 3); assert.equal(live('tnt').length, 0); assert.ok(live('mob').every((m: any) => m.hp <= 0)); assert.ok(live('item').length > 0, 'с коровы — добыча');
});

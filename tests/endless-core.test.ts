// Бесконечный мир в ядре: кусок живёт, пока вокруг загружены все соседи; ушёл — спит, вернулся — продолжает с того же места; в пустоту ничего не течёт и не падает
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, ck, ckXZ } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';
import './worldgenData.ts';

const M = 'minecraft:', stone = (x: number, z: number, extra: [number, number, number, string][] = []) => { const w = new World(); w.min = -64; w.max = 319; for (let a = 0; a < 64; a++) for (let b = 0; b < 64; b++) for (let y = -3; y < 0; y++) w.set(`${x * 64 + a},${y},${z * 64 + b}`, M + 'stone'); for (const [a, y, b, s] of extra) w.set(`${a},${y},${b}`, M + s); return { pal: w.pal, data: w.chunkData(ck(x, z)) }; };
const make = (live?: any) => { let last: any; const c = new Core(makeEnv(() => undefined, () => [], () => new Map()), e => { if (e.t === 'live') last = e.live; }); c.handle({ t: 'load', world: { pal: [], c: [], h: [-64, 319] }, endless: true, live }); c.stop(); return { c, live: () => { c.handle({ t: 'liveDump' }); return JSON.parse(JSON.stringify(last)); } }; };
const all = (f: (x: number, z: number) => void, r = 1) => { for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) f(x, z); };
const put = (c: Core, x: number, z: number, extra?: [number, number, number, string][], flow?: string[]) => { const { pal, data } = stone(x, z, extra); c.handle({ t: 'chunk', pal, data, flow }); c.stop(); };
const ticks = (c: Core, n: number) => { c.tick(n); c.stop(); };

test('у края мир спит: вода ждёт соседей и не льётся в пустоту', () => {
  const { c } = make(), src: [number, number, number, string][] = [[63, 0, 5, 'water[level=0]']]; put(c, 0, 0, src, ['63,0,5']); ticks(c, 40); assert.equal(c.world.get('62,0,5'), undefined, 'соседей нет — стоит');
  all((x, z) => { if (x || z) put(c, x, z); }); ticks(c, 5); assert.match(c.world.get('62,0,5')!, /water\[level=1/); ticks(c, 60); assert.match(c.world.get('66,0,5')!, /water/, 'в соседний загруженный — течёт'); assert.equal([...c.world.chunks.values()].length, 9, 'новых кусков сама не завела');
});
test('ушёл и вернулся: песок в полёте, моб и предмет ждут, повторитель досчитывает', () => {
  const run = (leave: boolean) => { const { c } = make(); all((x, z) => put(c, x, z)); c.mobs.spawn('cow', 20.5, 0, 20.5, 0); c.handle({ t: 'edit', cells: [['5,0,5', M + 'redstone_block'], ['6,0,5', M + 'repeater[delay=4,facing=west,locked=false,powered=false]'], ['7,0,5', M + 'redstone_lamp[lit=false]'], ['30,40,30', M + 'sand']] }); c.stop(); ticks(c, 3);
    const lamp = () => c.world.get('7,0,5'), before = c.sim.map((e: any) => [e.kind, e.type ?? '']); assert.match(lamp()!, /lit=false/); assert.equal(before.length, 2);
    if (leave) { const kept = c.world.chunkData(ck(0, 0)), pal = [...c.world.pal]; c.handle({ t: 'drop', k: ck(0, 0) }); c.stop(); assert.equal(c.sim.length, 0); ticks(c, 100); c.handle({ t: 'chunk', pal, data: kept! }); c.stop(); assert.deepEqual(c.sim.map((e: any) => [e.kind, e.type ?? '']).sort(), before.sort()); }
    let n = 0; while (/lit=false/.test(lamp()!) && n < 50) { ticks(c, 1); n++; } ticks(c, 60 - n); return [n, c.world.get('30,0,30')]; };
  const stay = run(false); assert.equal(stay[1], M + 'sand'); assert.deepEqual(run(true), stay);
});
test('мир сохранён и открыт снова: спящее и живое — с того же места', () => {
  const a = make(); all((x, z) => put(a.c, x, z)); a.c.handle({ t: 'edit', cells: [['5,0,5', M + 'redstone_block'], ['6,0,5', M + 'repeater[delay=4,facing=west,locked=false,powered=false]'], ['7,0,5', M + 'redstone_lamp[lit=false]'], ['20,0,20', M + 'water[level=0]']] }); a.c.mobs.spawn('pig', 9.5, 0, 9.5, 0); a.c.stop(); ticks(a.c, 2);
  const live = a.live(), kept = [...a.c.world.chunks.keys()].map(k => [k, a.c.world.chunkData(k)] as const), pal = [...a.c.world.pal], b = make(live); ticks(b.c, 30); assert.equal(b.c.sim.length, 0);
  for (const [, data] of kept) { b.c.handle({ t: 'chunk', pal, data: data! }); b.c.stop(); } assert.equal(b.c.sim.length, 1); for (const c of [a.c, b.c]) ticks(c, 40); assert.match(b.c.world.get('7,0,5')!, /lit=true/); assert.match(b.c.world.get('24,0,20')!, /water/); assert.deepEqual([...b.c.world.entries()].sort(), [...a.c.world.entries()].sort());
});
test('бесконечный полёт: памяти и тиков не прибавляется', () => {
  const { c } = make(); let max = 0; for (let x = 0; x < 30; x++) { for (let z = -1; z <= 1; z++) put(c, x, z, x % 3 ? [] : [[x * 64 + 5, 0, z * 64 + 5, 'water[level=0]']], x % 3 ? [] : [`${x * 64 + 5},0,${z * 64 + 5}`]); if (x > 4) for (let z = -1; z <= 1; z++) c.handle({ t: 'drop', k: ck(x - 4, z) }); ticks(c, 10); max = Math.max(max, c.world.chunks.size); } assert.ok(max <= 3 * 9, String(max)); assert.ok(c.level.blockTicks.count() + c.level.fluidTicks.count() < 2000); for (const k of c.world.chunks.keys()) assert.ok(Math.abs(ckXZ(k)[1]) <= 1);
});
test('жильцы постройки рождаются, когда игрок пришёл впервые, и только раз; зона — пока кусок загружен', () => {
  const mobs = [{ type: 'witch', x: 9.5, y: 0, z: 9.5, yaw: 0 }, { type: 'chest_minecart', x: 20.5, y: 0, z: 9.5, yaw: 0, items: [{ Slot: 0, id: M + 'rail', count: 3 }] }] as any[], zones: [string, any][] = [['swamp_hut:0,0', { id: 'swamp_hut', seed: '1', boxes: [[0, 0, 0, 8, 6, 8]] }]];
  const home = (c: Core) => { const { pal, data } = stone(0, 0); c.handle({ t: 'chunk', pal, data, mobs, zones }); c.stop(); }, kinds = (c: Core) => c.sim.filter((e: any) => !e.removed).map((e: any) => e.kind).sort();
  const a = make(); home(a.c); assert.equal(a.c.sim.length, 0, 'соседей нет — рано'); all((x, z) => { if (x || z) put(a.c, x, z); }); assert.deepEqual(kinds(a.c), ['minecart', 'mob']); assert.ok(a.c.world.zones.has('swamp_hut:0,0'));
  a.c.handle({ t: 'drop', k: ck(0, 0) }); a.c.stop(); assert.equal(a.c.world.zones.size, 0); home(a.c); assert.deepEqual(kinds(a.c), ['minecart', 'mob'], 'вернулся — те же');
  const b = make(a.live()); home(b.c); all((x, z) => { if (x || z) put(b.c, x, z); }); assert.deepEqual(kinds(b.c), ['minecart', 'mob'], 'открыл мир снова — не двоятся');
});
test('жители деревни: профессия, детёныш, зомби-житель, стойка со шлемом; скот — разный', () => {
  const vil = (job: string) => ({ type: 'taiga', job, rank: 1, xp: 0 }), at = (type: string, x: number, o = {}) => ({ type, x: x + .5, y: 0, z: 9.5, yaw: 0, ...o });
  const mobs = [at('villager', 3, { vil: vil('nitwit') }), at('villager', 6, { vil: vil('none'), age: -21359 }), at('zombie_villager', 9, { vil: vil('none') }), at('armor_stand', 12, { worn: [null, null, null, { id: M + 'iron_helmet', count: 1 }] }), ...Array.from({ length: 24 }, (_, i) => at('horse', 15 + i * 2, { wild: true }))] as any[];
  const a = make(), { pal, data } = stone(0, 0); a.c.handle({ t: 'chunk', pal, data, mobs }); a.c.stop(); all((x, z) => { if (x || z) put(a.c, x, z); }); const l = a.c.sim as any[], of = (t: string) => l.filter(e => e.type === t);
  assert.deepEqual(of('villager').map(e => [e.vil.job, e.vil.type, e.age < 0, e.keep]), [['nitwit', 'taiga', false, true], ['none', 'taiga', true, true]]); assert.equal(of('zombie_villager')[0].vil.type, 'taiga'); assert.equal(of('armor_stand')[0].worn[3].id, M + 'iron_helmet'); assert.ok(new Set(of('horse').map(e => e.skin)).size > 1, 'масти разные');
});

test('рамка с элитрами в куске (корабль Края): висит, второй раз не появляется; сломал стену — падают и рамка, и элитры', () => {
  const a = make(), { pal, data } = stone(0, 0, [[10, 6, 10, 'minecraft:stone']]), frame = { pos: [10, 6, 11], facing: 'south', item: 'elytra' };
  a.c.handle({ t: 'chunk', pal, data, mobs: [{ type: 'item_frame', x: 10.5, y: 6.5, z: 11.03, yaw: 0, frame }] }); a.c.stop(); all((x, z) => { if (x || z) put(a.c, x, z); }); ticks(a.c, 5);
  assert.deepEqual([...a.c.ents.values()], [{ id: 1, type: 'item_frame', ...frame }]);
  const kept = a.c.world.chunkData(ck(0, 0)), names = [...a.c.world.pal]; a.c.handle({ t: 'drop', k: ck(0, 0) }); a.c.handle({ t: 'chunk', pal: names, data: kept! }); a.c.stop(); ticks(a.c, 5); assert.equal(a.c.ents.size, 1);
  (a.c as any).rules.drops = true; a.c.handle({ t: 'edit', cells: [['10,6,10', null]] }); a.c.stop(); assert.equal(a.c.ents.size, 0);
  assert.ok(['minecraft:item_frame', 'minecraft:elytra'].every(id => a.c.sim.some((e: any) => e.kind === 'item' && e.item.id === id)));
});

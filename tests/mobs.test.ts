// Мобы (5е, шаг 1): появляются из яйца, падают, получают урон с перезарядкой и толчком, умирают за 20 тиков, отдают опыт, переживают перезаход.
// Числа — из кода игры (LivingEntity, SpawnEggItem, CombatRules).
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';
import { World } from '../src/core/world/world.ts';
import { Brain } from '../src/core/entity/ai/brain.ts';
import { Life } from '../src/core/player/life.ts';
import { grab, isCreepy, put as setDown } from '../src/core/entity/monster/enderman.ts';
import { MOBS } from '../src/core/entity/kinds.ts';

const step = Brain.prototype.step; Brain.prototype.step = () => {}; // здесь — тело без ума: стоят, где поставили; ходьба — в сценах mob-* (tests/scenes.test.ts)
const mk = () => { const sent: any[] = [], c = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: () => .5 }, m => sent.push(m)); return { c, sent }; };
const w = new World(); for (let x = 0; x < 20; x++) for (let z = 0; z < 9; z++) w.set(`${x},0,${z}`, 'minecraft:stone');
w.set('10,1,4', 'minecraft:oak_slab[type=bottom,waterlogged=false]'); w.set('14,1,4', 'minecraft:short_grass');
const { c, sent } = mk(); c.handle({ t: 'load', world: w.dump() }); c.stop();
const near = (a: number, b: number, m: string) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} ≠ ${b}`), ticks = (n: number) => { for (let i = 0; i < n; i++) c.level.tick(); c.stop(); }, last = () => c.sim[c.sim.length - 1] as any;
// яйцо: на верх блока, на полблока, в траву (без формы — в её клетку), сбоку
const egg = (type: string, k: string, d: number[]) => { c.handle({ t: 'egg', type, k, d }); c.stop(); return last(); };
const cow = egg('cow', '4,0,4', [0, 1, 0]); near(cow.y, 1, 'на блоке'); near(cow.x, 4.5, 'по центру'); near(egg('pig', '10,1,4', [0, 1, 0]).y, 1.5, 'на полублоке'); near(egg('chicken', '14,1,4', [0, 1, 0]).y, 1, 'в траве'); near(egg('sheep', '0,0,4', [-1, 0, 0]).x, -.5, 'сбоку');
const fl = egg('pig', '-8,0,4', [0, 1, 0]); near(fl.y, 0, 'на полу сцены'); ticks(5); near(fl.y, 0, 'и не провалилась'); assert.ok(fl.onGround); const n0 = c.sim.length; egg('ender_dragon', '4,0,4', [0, 1, 0]); assert.equal(c.sim.length, n0, 'ещё нет — не появится');
assert.ok(sent.some(m => m.t === 'mobs' && m.set.some((s: any) => s[7] === 'cow')), 'показать корову');
ticks(3); assert.ok(cow.onGround);
// удар с юга: 0.4 на север и вверх; второй сразу — только разница
const hit = (e: any, dmg: number, yaw?: number, how?: any) => { c.handle({ t: 'mobHit', id: e.id, dmg, pos: [e.x, 1, e.z + 2], yaw, how, run: yaw !== undefined }); c.stop(); };
hit(cow, 4); near(cow.hp, 6, 'удар'); near(cow.vz, -Math.fround(.4), 'толчок'); assert.ok(cow.vy > .3 && cow.vy <= .4); hit(cow, 4); near(cow.hp, 6, 'перезарядка'); hit(cow, 5); near(cow.hp, 5, 'разница');
const z0 = cow.z; ticks(15); assert.ok(cow.z < z0 - 1, 'отлетела'); assert.ok(cow.onGround);
// смерть: 20 тиков лежит, потом опыт 1–3
hit(cow, 100); assert.ok(cow.hp <= 0); const xp = () => c.sim.filter(e => e.kind === 'xp').length; ticks(19); assert.ok(!cow.removed); ticks(1); assert.ok(cow.removed && !c.sim.includes(cow)); assert.ok(xp() > 0, 'опыт');
// броня зомби: 2 очка — урон 4 × (1 − max(0.4, 2 − 2) / 25)
const z = egg('zombie', '6,0,6', [0, 1, 0]); hit(z, 4); near(z.hp, Math.fround(20 - 4 * (1 - .4 / 25)), 'броня');
assert.ok(sent.some(m => m.t === 'mobs' && m.gone.includes(cow.id)));
// падение с 10 блоков: 7 урона; курица — без урона и медленно
const sk = c.mobs.spawn('skeleton', 2.5, 11, 2.5)!, ch = c.mobs.spawn('chicken', 8.5, 11, 2.5)!; ticks(30); near(sk.hp, 13, 'падение'); assert.ok(!ch.onGround, 'курица планирует'); ticks(100); assert.ok(ch.onGround); near(ch.hp, 4, 'курица цела');
// в один блок не помещаются — расходятся
const a = c.mobs.spawn('creeper', 12.5, 1, 2.5)!, b = c.mobs.spawn('creeper', 12.7, 1, 2.5)!; ticks(40); assert.ok(b.x - a.x > .5, 'расталкивают: ' + (b.x - a.x));
// размах меча: соседу 1 урона, дальнему — ничего; крит — искры, урон больше 2 — сердечки; удар в перезарядку — без урона
const s1 = c.mobs.spawn('pig', 3.5, 1, 7.5)!, s2 = c.mobs.spawn('pig', 4.6, 1, 7.5)!, s3 = c.mobs.spawn('pig', 8.5, 1, 7.5)!; ticks(2); sent.length = 0;
const fx = () => { const l = sent.filter(m => m.t === 'fx').flatMap(m => m.list); sent.length = 0; return l; };
hit(s1, 6, undefined, 'sweep'); near(s1.hp, 4, 'цель'); near(s2.hp, 9, 'сосед'); near(s3.hp, 10, 'дальний'); let l = fx(); assert.ok(l.some(f => f[0] === 'sweep')); assert.deepEqual(l.find(f => f[0] === 'hit'), ['hit', s1.id, 0, 3]);
hit(s1, 1); assert.ok(fx().some(f => f[4] === 'entity.player.attack.nodamage')); hit(s3, 9, undefined, 'crit'); assert.deepEqual(fx().find(f => f[0] === 'hit'), ['hit', s3.id, 1, 4]);
// добыча: игрок убил — кожа и мясо; детёныш — ничего и без опыта. random = .5
const items = () => c.sim.filter(e => e.kind === 'item') as any[], use = (e: any, item: string) => { sent.length = 0; c.handle({ t: 'mobUse', id: e.id, item }); c.stop(); return sent.find(m => m.t === 'mobUsed')?.what; };
const c1 = c.mobs.spawn('cow', 6.5, 1, 1.5)!, i0 = items().length; hit(c1, 100); assert.ok(items().slice(i0).some(e => /beef/.test(JSON.stringify(e))), 'говядина');
const c2 = c.mobs.spawn('cow', 6.5, 1, 1.5)!; c.mobs.setAge(c2, -24000); const i1 = items().length, x1 = xp(); hit(c2, 100); ticks(20); assert.equal(items().length, i1); assert.equal(xp(), x1);
// стрижка: раз — шерсть, второй раз — нет; краска; корм, молоко; чужая еда не подходит
const sh = c.mobs.spawn('sheep', 16.5, 1, 6.5)!; sh.color = 'white'; assert.equal(use(sh, 'red_dye'), 'dye'); assert.equal(use(sh, 'red_dye'), undefined); const i2 = items().length; assert.equal(use(sh, 'shears'), 'shear'); assert.equal(use(sh, 'shears'), undefined);
assert.ok(items().slice(i2).length >= 1 && items().slice(i2).every(e => /red_wool/.test(JSON.stringify(e)))); assert.equal(use(sh, 'carrot'), undefined); assert.equal(use(sh, 'wheat'), 'fed'); assert.equal(use(sh, 'wheat'), undefined);
const mk2 = c.mobs.spawn('cow', 18.5, 1, 6.5)!; assert.equal(use(mk2, 'bucket'), 'milk'); assert.equal(use(mk2, 'cow_spawn_egg'), 'egg'); const calf = last(); assert.ok(calf.type === 'cow' && calf.age < 0); assert.equal(use(calf, 'bucket'), undefined); const g0 = calf.age; assert.equal(use(calf, 'wheat'), 'fed'); assert.ok(calf.age > g0 + 2000, 'подрос');
// перезаход
c.handle({ t: 'liveDump' }); const live = JSON.parse(JSON.stringify(sent.pop().live)), d = mk(); d.c.handle({ t: 'load', world: w.dump(), live }); d.c.stop();
const list = (q: Core) => q.sim.filter(e => e.kind === 'mob').map((e: any) => [e.type, e.x, e.y, e.z, e.hp, e.yaw, e.age ?? 0, e.color ?? 'white', !!e.shorn]).sort(); assert.deepEqual(list(d.c), list(c)); assert.ok(list(c).length >= 6); assert.ok(d.sent.some(m => m.t === 'mobs'));
// редактор: убрать сразу
c.handle({ t: 'mobHit', id: z.id, dmg: 0, creative: true }); c.stop(); assert.ok(!c.sim.includes(z)); assert.equal(Object.keys(MOBS).length, 23);
// монстры нападают (ум — настоящий): на творческого и на мирной — нет; крипер взрывается; днём зомби сгорает, ночью — нет
Brain.prototype.step = step;
const arena = (type: string, o: { inv?: boolean, diff?: number, night?: boolean, z?: number }, n: number) => { const { c, sent } = mk(), w = new World(); for (let x = 0; x < 20; x++) for (let z = 0; z < 20; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); c.handle({ t: 'load', world: w.dump() }); c.stop(); c.rules.night = o.night ?? true;
  c.handle({ t: 'player', box: [9.7, 1, 9.7, 10.3, 2.8, 10.3], guard: { inv: !!o.inv, diff: o.diff ?? 2, eye: 1.62 } }); c.stop(); const e = c.mobs.spawn(type, 10.5, 1, o.z ?? 7.5)!; for (let i = 0; i < n; i++) c.level.tick(); c.stop(); return { e, hits: sent.filter(m => m.t === 'hit') }; };
assert.ok(arena('zombie', {}, 80).hits.some(h => h.src === 'mob' && h.by === 'zombie' && h.dmg === 3)); assert.ok(arena('spider', {}, 80).hits.some(h => h.by === 'spider' && h.dmg === 2)); assert.ok(arena('skeleton', { z: 3.5 }, 200).hits.some(h => h.src === 'arrow' && h.by === 'skeleton'));
assert.equal(arena('zombie', { inv: true }, 80).hits.length, 0); assert.equal(arena('zombie', { diff: 0 }, 80).hits.length, 0);
{ const r = arena('creeper', {}, 120); assert.ok(r.e.removed && r.hits.some(h => h.src === 'explosion' && h.by === 'creeper'), 'взрыв'); } assert.ok(arena('zombie', { inv: true, night: false }, 700).e.removed, 'сгорел'); assert.equal(arena('zombie', { inv: true }, 700).e.hp, 20);
// эффекты: удар пещерного паука — яд, на лёгкой — нет; стрела зимогора — замедление; яд не убивает; чешуйница из заражённого блока
assert.deepEqual(arena('cave_spider', {}, 80).hits.find(h => h.by === 'cave_spider')?.bane, ['poison', 140]); assert.equal(arena('cave_spider', { diff: 1 }, 80).hits.find(h => h.by === 'cave_spider')?.bane, undefined); assert.deepEqual(arena('stray', { z: 3.5 }, 200).hits.find(h => h.src === 'arrow')?.bane, ['slowness', 600]);
{ const L = new Life(); L.hp = 3; L.affect('poison', 200); L.affect('slowness', 40); L.affect('slowness', 10); near(L.pace, .85, 'медленнее'); for (let i = 0; i < 201; i++) L.tickStart(); assert.equal(L.hp, 1); assert.deepEqual(L.eff, {}); }
{ const { c } = mk(), w = new World(); for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); w.set('4,1,4', 'minecraft:infested_stone'); c.handle({ t: 'load', world: w.dump() }); c.stop(); c.rules.drops = true; c.level.destroyBlock(4, 1, 4, true); assert.ok(c.sim.some((e: any) => e.type === 'silverfish')); }
for (const dig of ['', undefined]) { const { c } = mk(), w = new World(); w.set('4,0,4', 'minecraft:stone'); w.set('4,1,4', 'minecraft:infested_stone'); c.handle({ t: 'load', world: w.dump() }); c.stop(); c.handle({ t: 'edit', cells: [['4,1,4', null]], dig }); c.stop(); assert.equal(c.sim.filter((e: any) => e.type === 'silverfish').length, dig === undefined ? 0 : 1); } // сломал игрок: в выживании вылезает, в творческом — нет
{ const m = c.mobs.spawn('mooshroom', 18.5, 1, 1.5)!; m.color = 'red'; assert.equal(use(m, 'bowl'), 'stew'); const n = items().length; assert.equal(use(m, 'shears'), 'shear'); assert.ok(m.removed && last && c.sim.some((e: any) => e.type === 'cow' && e.x === 18.5)); assert.equal(items().length, n + 5); }
console.log('mobs ok');
// эндермен: посмотрел в глаза — злится, в тыкве — нет; стрела не ранит — уходит; блок в руках: ставит только на целый блок, роняет при смерти, хранится в сохранении
{ const set = (look?: number[]) => { const { c } = mk(), w = new World(); for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); c.handle({ t: 'load', world: w.dump() }); c.rules.night = true; c.handle({ t: 'player', box: [9.7, 1, .2, 10.3, 2.8, .8], guard: { inv: false, diff: 2, eye: 1.62, look } }); const e = c.mobs.spawn('enderman', .5, 1, .5, 0)!; return { c, e, run: (n: number) => { for (let i = 0; i < n; i++) { c.stop(); c.tick(1); } c.stop(); } }; };
  const eyes = [90, -Math.atan2(.93, 9.5) * 180 / Math.PI]; for (const [look, mad] of [[eyes, true], [[90, 40], false], [undefined, false]] as const) { const { c, e, run } = set(look as number[] | undefined); run(16); assert.equal(isCreepy(c.mobs.brain(e)), mad); }
  { const { c, e } = set(); const at = [e.x, e.z]; assert.equal(c.mobs.hurt(e, 9, { shot: true, by: -1, player: true }), false); assert.equal(e.hp, 40); assert.notDeepEqual([e.x, e.z], at); c.stop(); }
  { const { c, e } = set(), env = { put: (_: any, x: number, y: number, z: number) => setDown(c.mobs.brain(e), x, y, z), grab: (_: any, x: number, y: number, z: number) => grab(c.mobs.brain(e), x, y, z) }; e.carry = 'minecraft:sand'; env.put(e, 3, 2, 3); assert.equal(e.carry, 'minecraft:sand'); env.put(e, 3, 1, 3); assert.equal(e.carry, undefined); assert.equal(c.world.get('3,1,3'), 'minecraft:sand'); env.grab(e, 3, 1, 3); assert.equal(e.carry, 'minecraft:sand'); assert.ok(!c.world.get('3,1,3')); env.grab(e, 1, 0, 1); assert.ok(c.world.get('1,0,1'));
    c.mobs.hurt(e, 99, { player: true, by: -1 }); assert.ok(c.sim.some((o: any) => o.kind === 'item' && o.item.id === 'minecraft:sand')); c.stop(); } }
// на полу сцены (без блоков) эндермен тоже перемещается: от стрелы и к игроку, который ушёл далеко; и ставит блок
{ const { c } = mk(); c.handle({ t: 'load', world: new World().dump() }); c.rules.night = true; const put = (x: number) => c.handle({ t: 'player', box: [x - .3, 0, .2, x + .3, 1.8, .8], guard: { inv: false, diff: 2, eye: 1.62, look: [0, 80] } }); put(5); const e = c.mobs.spawn('enderman', .5, 0, .5, 0)!;
  const at = [e.x, e.z]; c.mobs.hurt(e, 9, { shot: true, by: -1, player: true }); assert.notDeepEqual([e.x, e.z], at); assert.equal(Math.floor(e.y), 0);
  e.carry = 'minecraft:sand'; setDown(c.mobs.brain(e), 30, 0, 30); assert.equal(c.world.get('30,0,30'), 'minecraft:sand');
  e.x = .5; e.z = .5; c.mobs.brain(e).hurtBy = null; put(5); c.handle({ t: 'player', box: [4.7, 0, .2, 5.3, 1.8, .8], guard: { inv: false, diff: 2, eye: 1.62, look: [90, -Math.atan2(.93, 4.5) * 180 / Math.PI] } }); for (let i = 0; i < 16 && !isCreepy(c.mobs.brain(e)); i++) { e.x = .5; e.z = .5; e.y = 0; c.stop(); c.tick(1); }
  let near = 1e9; put(45); for (let i = 0; i < 600; i++) { c.stop(); c.tick(1); near = Math.min(near, Math.hypot(e.x - 45, e.z - .5)); } c.stop(); assert.ok(near < 16, 'догнал: ' + near); }
// волк и кошка: приручение, «сидеть», хозяина не трогают, заступаются, лечатся едой, кошка убегает от игрока; окрас и хозяин — в сохранении
{ const set = (type: string, hold = '') => { const { c } = mk(), w = new World(); for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); c.handle({ t: 'load', world: w.dump() }); const at = (x: number, z = .5) => c.handle({ t: 'player', box: [x - .3, 1, z - .3, x + .3, 2.8, z + .3], guard: { inv: false, diff: 2, eye: 1.62, hold: [hold], look: [0, 0] } }); at(3); const e = c.mobs.spawn(type, .5, 1, .5, 0)!; return { c, e, at, run: (n: number) => { for (let i = 0; i < n; i++) { c.stop(); c.tick(1); } c.stop(); } }; };
  for (const [type, treat, hp] of [['wolf', 'bone', 40], ['cat', 'cod', 10]] as const) { const { c, e, at, run } = set(type); let n = 0; while (!e.tame && n++ < 100) assert.equal(c.mobs.use(e, treat), 'fed'); assert.ok(e.tame && e.sit); assert.equal(e.hp, hp);
    run(4); assert.ok(e.pose); at(30); run(200); assert.ok(Math.hypot(e.x - .5, e.z - .5) < 1, 'сидит на месте'); assert.equal(c.mobs.use(e, 'stick'), 'sit'); run(300); assert.ok(Math.hypot(e.x - 30, e.z - .5) < 11, type + ' пришёл к хозяину'); assert.equal(c.mobs.use(e, 'blue_dye'), 'dye'); assert.equal(e.color, 'blue');
    e.hp = 5; assert.equal(c.mobs.use(e, type === 'wolf' ? 'beef' : 'salmon'), 'fed'); assert.ok(e.hp > 5); }
  { const { c, e, run } = set('wolf'); e.tame = true; run(3); const z = c.mobs.spawn('zombie', 6.5, 1, .5, 0)!; c.mobs.struck = { id: z.id, at: c.level.time }; run(12); assert.equal(c.mobs.brain(e).foe, z.id, 'заступился за хозяина'); c.mobs.hurt(e, 1, { player: true, by: -1, dir: [1, 0] }); run(4); assert.notEqual(c.mobs.brain(e).foe, -1, 'на хозяина не злится'); }
  { const { c, e, run } = set('wolf'); run(3); c.mobs.hurt(e, 1, { player: true, by: -1, dir: [1, 0] }); run(4); assert.equal(c.mobs.brain(e).foe, -1, 'дикий злится'); }
  { const { e, run } = set('cat'); run(120); assert.ok(Math.hypot(e.x - 3, e.z - .5) > 6, 'кошка ушла от игрока'); } }

// Проверка: npm test
import { Walker } from '../src/core/player/physics.ts';
import { Life } from '../src/core/player/life.ts';

const assert = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const solid = new Set(['0,0,3', '0,1,3', '2,0,0']); // стена из двух блоков впереди и один блок сбоку
const half = new Set(['-2,0,0']);                   // нижний полублок
const w = new Walker((x, y, z) => solid.has(`${x},${y},${z}`) ? [[x - .5, y - .5, z - .5, x + .5, y + .5, z + .5]] : half.has(`${x},${y},${z}`) ? [[x - .5, y - .5, z - .5, x + .5, y, z + .5]] : null);
w.place(0, -.5, 0);
for (let i = 0; i < 5; i++) w.tick({ fwd: 0, side: 0, jump: false, sprint: false });
assert(w.onGround && Math.abs(w.y + .5) < 1e-6, 'стоим на полу');
for (let i = 0; i < 60; i++) w.tick({ fwd: 1, side: 0, jump: false, sprint: false });
assert(w.z < 2.5 - .3 + 1e-6 && w.z > 2.1, 'стена остановила: z=' + w.z);
// скорость ходьбы ≈ 4.317 блока/с, бега ≈ 5.612 (как в игре)
const speed = (sprint: boolean) => { const v = new Walker(() => null); v.place(0, -.5, 0); v.tick({ fwd: 0, side: 0, jump: false, sprint }); for (let i = 0; i < 40; i++) v.tick({ fwd: 1, side: 0, jump: false, sprint }); const z0 = v.z; for (let i = 0; i < 20; i++) v.tick({ fwd: 1, side: 0, jump: false, sprint }); return v.z - z0; };
const ws = speed(false), rs = speed(true);
assert(Math.abs(ws - 4.317) < .05, 'ходьба ' + ws.toFixed(3)); assert(Math.abs(rs - 5.612) < .05, 'бег ' + rs.toFixed(3));
// прыжок: высота ≈ 1.2522
const j = new Walker(() => null); j.place(0, -.5, 0); for (let i = 0; i < 3; i++) j.tick({ fwd: 0, side: 0, jump: false, sprint: false });
let top = -1; for (let i = 0; i < 30; i++) { j.tick({ fwd: 0, side: 0, jump: i === 0, sprint: false }); top = Math.max(top, j.y + .5); }
assert(Math.abs(top - 1.2522) < .01, 'прыжок ' + top.toFixed(4));
// на полублок заходим без прыжка, на целый — нет
const s = new Walker((x, y, z) => half.has(`${x},${y},${z}`) ? [[x - .5, y - .5, z - .5, x + .5, y, z + .5]] : null);
s.place(-.5 + .3 + .01 - 1, -.5, 0); s.yaw = 90; // смотрим на -X
let maxY = -1; for (let i = 0; i < 20; i++) { s.tick({ fwd: 1, side: 0, jump: false, sprint: false }); maxY = Math.max(maxY, s.y); }
assert(Math.abs(maxY - 0) < 1e-6, 'зашёл на полублок: y=' + maxY);
// на целый блок без прыжка не зайти
const f = new Walker((x, y, z) => x === -2 && y === 0 && z === 0 ? [[-2.5, -.5, -.5, -1.5, .5, .5]] : null);
f.place(-1.19, -.5, 0); f.yaw = 90; let fy = -1; for (let i = 0; i < 20; i++) { f.tick({ fwd: 1, side: 0, jump: false, sprint: false }); fy = Math.max(fy, f.y); }
assert(fy < -.49 && f.x > -1.21, 'на целый блок не залез: y=' + fy);
// полёт: двойной прыжок — взлетел; скорость ≈ 10.9 б/с, с бегом ≈ 21.8; вверх/вниз; коснулся земли — полёт выключился
const fl = new Walker(() => null); fl.place(0, -.5, 0); const T = (o: any) => fl.tick({ fwd: 0, side: 0, jump: false, sprint: false, ...o });
for (let i = 0; i < 3; i++) T({}); T({ jump: true }); T({}); T({ jump: true });
assert(fl.flying, 'двойной прыжок — полёт');
for (let i = 0; i < 10; i++) T({ jump: true }); const up = fl.y; assert(up > 1.5, 'летит вверх: y=' + up.toFixed(2)); for (let i = 0; i < 20; i++) T({}); const hang = fl.y; assert(hang - up < .8, 'отпустил — останавливается: ' + (hang - up).toFixed(2));
for (let i = 0; i < 40; i++) T({}); assert(fl.flying && Math.abs(fl.y - hang) < 1e-3, 'висит в воздухе: y=' + fl.y.toFixed(2));
const fs = (sprint: boolean) => { for (let i = 0; i < 60; i++) T({ fwd: 1, sprint }); const z0 = fl.z; for (let i = 0; i < 20; i++) T({ fwd: 1, sprint }); return fl.z - z0; };
const fly1 = fs(false), fly2 = fs(true);
assert(Math.abs(fly1 - 10.92) < .3, 'полёт ' + fly1.toFixed(2)); assert(Math.abs(fly2 - 21.6) < .6, 'полёт с бегом ' + fly2.toFixed(2));
for (let i = 0; i < 200 && fl.flying; i++) T({ down: true });
assert(!fl.flying && fl.onGround, 'сел на землю — полёт выключен');
T({}); T({ jump: true }); for (let i = 0; i < 20; i++) T({}); T({ jump: true }); assert(!fl.flying, 'два прыжка с паузой — не полёт');
// рост — 1.8, как в игре: в проём высотой 1.8 проходит, в 1.7 — нет
const gap = (h: number) => { const g = new Walker((x, y, z) => z === 2 && y >= 1 ? [[x - .5, h - .5, z - .5, x + .5, h + 9.5, z + .5]] : null); g.place(0, -.5, 0); for (let i = 0; i < 40; i++) g.tick({ fwd: 1, side: 0, jump: false, sprint: false }); return g.z; };
assert(gap(1.8) > 3, 'проём 1.8 — прошёл'); assert(gap(1.7) < 1.3, 'проём 1.7 — упёрся');
// красться: с края не падает; в проём 1.5 пролезает
{ const e = new Walker((x, y, z) => y === 0 && z <= 0 ? [[x - .5, -.5, z - .5, x + .5, .5, z + .5]] : null); e.place(0, .5, 0); for (let i = 0; i < 60; i++) e.tick({ fwd: 1, side: 0, jump: false, sprint: false, sneak: true }); assert(e.y > .49 && e.z < .85, 'крадётся — у края остался: ' + e.z.toFixed(2) + ' ' + e.y.toFixed(2)); }
{ const g = new Walker((x, y, z) => z === 2 && y >= 1 ? [[x - .5, 1, z - .5, x + .5, 9, z + .5]] : null); g.place(0, -.5, 0); for (let i = 0; i < 120; i++) g.tick({ fwd: 1, side: 0, jump: false, sprint: false, sneak: true }); assert(g.z > 3, 'крадучись — под плитой (1.5) прошёл'); }
// лестница: упёрся — лезешь вверх
{ const lad = new Walker((x, y, z) => z === 1 && y < 6 ? [[x - .5, y - .5, 1.3125, x + .5, y + .5, 1.5]] : null, (x, y, z) => z === 1 && y < 6 ? 'minecraft:ladder[facing=north]' : null);
  lad.place(0, -.5, .2); for (let i = 0; i < 20; i++) lad.tick({ fwd: 1, side: 0, jump: false, sprint: false }); for (let i = 0; i < 20; i++) lad.tick({ fwd: 1, side: 0, jump: false, sprint: false }); assert(lad.y > 2.5, 'по лестнице вверх: ' + lad.y.toFixed(2)); }
// вода: тонет медленно
{ const sw = new Walker(() => null, (x, y, z) => y >= 0 && y < 5 ? 'minecraft:water[level=0]' : null); sw.place(0, 3, 0); for (let i = 0; i < 20; i++) sw.tick({ fwd: 0, side: 0, jump: false, sprint: false }); assert(sw.y > 2, 'в воде тонет медленно: ' + sw.y.toFixed(2)); }
// чары: проворство III — крадёшься со скоростью 0.75 от ходьбы
{ const sp = (lvl: number) => { const v = new Walker(() => null); v.ench.swiftSneak = lvl; v.place(0, -.5, 0); for (let i = 0; i < 40; i++) v.tick({ fwd: 1, side: 0, jump: false, sprint: false, sneak: true }); const z0 = v.z; for (let i = 0; i < 20; i++) v.tick({ fwd: 1, side: 0, jump: false, sprint: false, sneak: true }); return v.z - z0; };
  const r = sp(3) / sp(0); assert(Math.abs(r - 2.5) < .05, 'проворство III: ×2.5 к скорости крадучись: ' + r.toFixed(3)); }
// строительные леса: внутри — сквозь; прыжок — вверх; сверху стоишь; Shift — вниз
{ const sc = (x: number, y: number, z: number) => x === 0 && z === 0 && y >= 0 && y < 5 ? 'minecraft:scaffolding[bottom=false,distance=0,waterlogged=false]' : null;
  const g = new Walker(() => [[-9, -9, -9, -8, -8, -8]], sc); g.place(0, -.5, 0);
  for (let i = 0; i < 60; i++) g.tick({ fwd: 0, side: 0, jump: true, sprint: false }); assert(g.y > 4.3, 'по лесам вверх до верха: ' + g.y.toFixed(2));
  for (let i = 0; i < 20; i++) g.tick({ fwd: 0, side: 0, jump: false, sprint: false }); assert(Math.abs(g.y - 4.5) < .01, 'стоит на лесах: ' + g.y.toFixed(2));
  for (let i = 0; i < 60; i++) g.tick({ fwd: 0, side: 0, jump: false, sprint: false, sneak: true }); assert(g.y < 0, 'Shift — спустился: ' + g.y.toFixed(2)); }
// подводная ходьба III по дну — как по суше
{ const wat = (x: number, y: number, z: number) => y >= 0 && y < 3 ? 'minecraft:water[level=0]' : null;
  const sp = (lvl: number) => { const v = new Walker(() => null, wat); v.ench.depthStrider = lvl; v.place(0, -.5, 0); for (let i = 0; i < 40; i++) v.tick({ fwd: 1, side: 0, jump: false, sprint: false }); const z0 = v.z; for (let i = 0; i < 20; i++) v.tick({ fwd: 1, side: 0, jump: false, sprint: false }); return v.z - z0; };
  const a = sp(0), b = sp(3); assert(a < 2.1 && b > 4.2, 'подводная ходьба: ' + a.toFixed(2) + ' → ' + b.toFixed(2)); }
console.log(`ok: полёт ${fly1.toFixed(2)} / ${fly2.toFixed(2)} б/с`);
console.log(`ok: ходьба ${ws.toFixed(3)} б/с, бег ${rs.toFixed(3)} б/с, прыжок ${top.toFixed(4)}`);

// забор, калитка, ограда: на вид блок, столкновение 1.5 — не перепрыгнуть; открытая калитка — проход
{
  const { collisionOf } = await import('../src/core/world/collision.ts');
  const top = (s: string) => Math.max(...(collisionOf(s) || [[0, 0, 0, 0, -9, 0]]).map(b => b[4]));
  assert(Math.abs(top('minecraft:oak_fence[east=false,north=true,south=false,waterlogged=false,west=false]') - 1) < 1e-9, 'забор — до 1.5 от низа блока');
  assert(collisionOf('minecraft:oak_fence_gate[facing=north,in_wall=false,open=true,powered=false]')!.length === 0, 'открытая калитка — сквозь');
  assert(Math.abs(top('minecraft:cobblestone_wall[east=none,north=low,south=none,up=true,waterlogged=false,west=none]') - 1) < 1e-9, 'ограда — 1.5');
  assert(JSON.stringify(collisionOf('minecraft:stone')) === JSON.stringify([[-.5, -.5, -.5, .5, .5, .5]]), 'обычный блок — целая коробка (данные игры)');
  // прыжок на забор не выходит: стоит рядом, жмёт вперёд и прыжок — остаётся по эту сторону
  const fz = (x: number, y: number, z: number) => y === 0 && z === 1 ? collisionOf('minecraft:oak_fence[east=true,north=false,south=false,waterlogged=false,west=true]')!.map(b => [b[0] + x, b[1], b[2] + z, b[3] + x, b[4], b[5] + z]) : null;
  const j = new Walker(fz); j.place(0, -.5, 0); for (let i = 0; i < 80; i++) j.tick({ fwd: 1, side: 0, jump: true, sprint: true });
  assert(j.z < 1, 'забор не перепрыгнуть: z = ' + j.z.toFixed(2));
  // а через блок высотой 1 — перепрыгивает
  const bz = (x: number, y: number, z: number) => y === 0 && z === 1 ? [[x - .5, -.5, z - .5, x + .5, .5, z + .5]] : null;
  const k = new Walker(bz); k.place(0, -.5, 0); for (let i = 0; i < 80; i++) k.tick({ fwd: 1, side: 0, jump: true, sprint: true });
  assert(k.z > 1, 'блок перепрыгивает: z = ' + k.z.toFixed(2));
  console.log('# ok: забор, калитка, ограда — 1.5');
}

// цепь: столбик 3×3 px вдоль оси (на ней держится фонарь, сквозь неё не пройти)
{
  const { collisionOf } = await import('../src/core/world/collision.ts');
  const c = collisionOf('minecraft:iron_chain[axis=y,waterlogged=false]')!;
  assert(c.length === 1 && Math.abs(c[0][0] + 1.5 / 16) < 1e-9 && c[0][1] === -.5 && c[0][4] === .5, 'цепь вертикальная');
  assert(collisionOf('minecraft:chain[axis=x,waterlogged=false]')![0][3] === .5, 'старое имя цепи, вдоль x');
  console.log('# ok: цепь');
}

// пузырьковый столб: над песком душ выносит вверх, над магмой — тянет вниз
{
  const col = (drag: boolean) => (x: number, y: number, z: number) => x === 0 && z === 0 && y >= 0 && y <= 6 ? 'minecraft:bubble_column[drag=' + drag + ']' : null;
  const up = new Walker(() => null, col(false)); up.place(0, 0, 0); for (let i = 0; i < 20; i++) up.tick({ fwd: 0, side: 0, jump: false, sprint: false });
  assert(up.y > 3, 'столб вверх: y = ' + up.y.toFixed(2));
  const dn = new Walker(() => null, col(true)); dn.floor = true; dn.place(0, 4, 0); for (let i = 0; i < 40; i++) dn.tick({ fwd: 0, side: 0, jump: true, sprint: false });
  assert(dn.y < 1, 'столб вниз, даже с прыжком: y = ' + dn.y.toFixed(2));
  console.log('# ok: пузырьковый столб');
}
// мёд, рыхлый снег, ягодный куст — правила HoneyBlock, PowderSnowBlock, SweetBerryBushBlock
{
  const on = (map: (x: number, y: number, z: number) => string | null, solidN = /honey_block|stone/) => new Walker((x, y, z) => { const s = map(x, y, z); return s && solidN.test(s) ? [s.includes('honey') ? [x - .4375, y - .5, z - .4375, x + .4375, y + .4375, z + .4375] : [x - .5, y - .5, z - .5, x + .5, y + .5, z + .5]] : null; }, map);
  const idle = { fwd: 0, side: 0, jump: false, sprint: false };
  const h = on((x, y, z) => x === 1 && z === 0 && y < 40 ? 'minecraft:honey_block' : null); h.floor = false; h.place(.26, 30, 0); for (let i = 0; i < 40; i++) h.tick(idle);
  const y0 = h.y; h.tick(idle); assert(Math.abs(y0 - h.y - .13 * .98) < 2e-3, 'по мёду сползает: ' + (y0 - h.y)); assert(h.fallDist < .2, 'падение не в счёт');
  const snow = (x: number, y: number) => y < 0 ? 'minecraft:stone' : y < 2 ? 'minecraft:powder_snow' : null;
  const s = on(snow); s.life = new Life(); s.place(0, 1.6, 0); for (let i = 0; i < 100; i++) s.tick(idle); assert(s.y < .5 && s.frost > 40, `провалился и мёрзнет: y=${s.y} ${s.frost}`);
  const hp = s.life.hp; for (let i = 0; i < 160; i++) s.tick(idle); assert(s.frost === 140 && s.life.hp < hp, 'замёрз — урон');
  const b = on(snow); b.snowshoes = b.furred = true; b.life = new Life(); b.place(0, 1.6, 0); for (let i = 0; i < 60; i++) b.tick(idle); assert(Math.abs(b.y - 1.5) < 1e-6 && b.frost === 0 && b.onGround, 'в кожаных ботинках — сверху: y=' + b.y);
  b.tick({ ...idle, sneak: true } as any); for (let i = 0; i < 60; i++) b.tick({ ...idle, sneak: true } as any); assert(b.y < 1, 'крадёшься — проваливаешься');
  const p = on((_x, y) => y < 0 ? 'minecraft:stone' : y === 0 ? 'minecraft:sweet_berry_bush[age=3]' : null); p.life = new Life(); p.place(0, -.5, 0); p.tick(idle); for (let i = 0; i < 20; i++) p.tick({ ...idle, fwd: 1 }); assert(p.life.hp < 20 && Math.abs(p.z) < 2.2, 'куст колет и держит: ' + p.z);
  const r = on((_x, y) => y < 0 ? 'minecraft:stone' : y === 0 ? 'minecraft:wither_rose' : null); r.life = new Life(); r.place(0, -.5, 0); for (let i = 0; i < 45; i++) r.tick(idle); assert(r.life.fx.has('wither') && r.life.hp < 20, 'роза травит');
}
// автопрыжок (LocalPlayer.updateAutoJump)
{
  const go = (at: string[], auto = true, o: { side?: number, fwd?: number, sneak?: boolean, yaw?: number, form?: number } = {}) => {
    const set = new Set(at), h = o.form ?? 1, w = new Walker((x, y, z) => set.has(`${x},${y},${z}`) ? [[x - .5, y - .5, z - .5, x + .5, y - .5 + h, z + .5]] : null); w.place(0, -.5, 0); w.yaw = o.yaw ?? 0; let air = 0;
    for (let n = 0; n < 40; n++) { w.tick({ fwd: o.fwd ?? 1, side: o.side ?? 0, jump: false, sprint: false, auto, sneak: o.sneak }); if (w.y > -.49) air++; } return { w, air };
  };
  const wide = (y: number, z = 3) => [-1, 0, 1].map(x => `${x},${y},${z}`);
  assert(go(wide(0)).w.z > 4, 'сам запрыгнул и пошёл дальше'); assert(go(wide(0), false).w.z < 2.5, 'выключен — упёрся');
  assert(go([...wide(0), ...wide(1)]).air === 0, 'на два блока не прыгает'); assert(go([...wide(0), '0,3,2', '0,3,1', '0,3,0']).air > 0, 'высокий потолок не мешает'); assert(go([...wide(0), '0,2,2', '0,2,1', '0,2,0']).w.z < 2.5, 'низкий потолок — не прыгает');
  assert(go(wide(0), true, { sneak: true }).air === 0, 'крадётся — не прыгает'); assert(go(wide(0), true, { form: 1.5 }).air === 0, 'забор — не прыгает'); assert(go(wide(0, -3), true, { fwd: -1 }).air === 0, 'пятится — не прыгает');
  assert(go([...wide(0), ...wide(0, 4), ...wide(1, 4), ...wide(0, 5), ...wide(1, 5), ...wide(0, 6), ...wide(1, 6)]).w.y > .9, 'лесенкой — дважды');
  const c = go(wide(0)).w; assert(!c.flying, 'в творческом не взлетает от своих прыжков');
}
{ // люк, открытый над лестницей той же стороной, продолжает её; другой стороной или закрытый — нет
  const on = (facing: string, open: boolean) => { const at: Record<string, string> = { '0,0,0': 'minecraft:ladder[facing=north,waterlogged=false]', '0,1,0': `minecraft:oak_trapdoor[facing=${facing},half=bottom,open=${open},powered=false,waterlogged=false]` };
    const w = new Walker(() => [], (x, y, z) => at[`${x},${y},${z}`]); w.place(0, .8, 0); w.tick({ fwd: 0, side: 0, jump: false, sprint: false }); return w.climbing; };
  assert(on('north', true) && !on('south', true) && !on('north', false), 'люк над лестницей'); console.log('# ok: люк над лестницей');
}

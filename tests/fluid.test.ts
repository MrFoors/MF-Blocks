// Проверка: npm test — вода и лава как в Minecraft (течение, бесконечный источник, лава с водой)
import { Fluids, fluidOf, corners } from '../src/core/world/fluid.ts';

const fail = (...m) => { console.error('FAIL', ...m); process.exit(1); };
const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(what, JSON.stringify(a), '≠', JSON.stringify(b)); };
const W = 'minecraft:water[level=0]', L = 'minecraft:lava[level=0]', STONE = 'minecraft:stone';
// мир — словарь; place — поставили блоки (как правка); ticks — сколько тиков прошло
function sim(w: Record<string, string>, place: Record<string, string | null> = {}, ticks = 400, shape?) {
  const f = new Fluids((x, y, z) => w[x + ',' + y + ',' + z], (x, y, z, s) => { const k = x + ',' + y + ',' + z; if (s) w[k] = s; else delete w[k]; }, () => 0, shape);
  for (const [k, v] of Object.entries(place)) if (v) w[k] = v; else delete w[k];
  f.touch(Object.keys(place));
  for (let i = 0; i < ticks; i++) f.step();
  return { w, f };
}
const lv = (s?: string) => s ? (/level=(\d+)/.exec(s) || [])[1] : '-';

// источник на полу — ромб на 7 клеток: уровень = расстояние
{
  const { w } = sim({}, { '0,0,0': W });
  eq([lv(w['0,0,0']), lv(w['1,0,0']), lv(w['3,0,0']), lv(w['0,0,-7']), lv(w['4,0,3']), lv(w['8,0,0'])], ['0', '1', '3', '7', '7', '-'], 'ромб течения');
  eq(Object.keys(w).length, 113, 'клеток воды');
  // убрали источник — высохло
  sim(w, { '0,0,0': null }, 400); eq(Object.keys(w).length, 0, 'высохло без источника');
}
// бесконечный источник: между двумя источниками на полу — третий
{
  const { w } = sim({}, { '0,0,0': W, '2,0,0': W });
  eq(lv(w['1,0,0']), '0', 'бесконечный источник');
  // над воздухом (не на твёрдом) — не источник
  const r = sim({ '0,4,0': STONE, '2,4,0': STONE }, { '0,5,0': W, '2,5,0': W }, 400).w;
  eq(lv(r['1,5,0']), '1', 'над пустотой — не источник');
  eq(lv(r['1,4,0']), '8', 'а вниз — падающая');
}
// водопад: с уступа — столб падающей воды, внизу снова растекается
{
  const { w } = sim({ '0,4,0': STONE }, { '0,5,0': W });
  eq([lv(w['1,5,0']), lv(w['1,4,0']), lv(w['1,0,0']), lv(w['2,0,0'])], ['1', '8', '8', '1'], 'водопад');
}
// течёт к ямке (ищет на 4 клетки), а не во все стороны
{
  const w: Record<string, string> = {};
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) if (!(x === 2 && z === 0)) w[x + ',0,' + z] = STONE;
  sim(w, { '0,1,0': W });
  eq([lv(w['1,1,0']), lv(w['-1,1,0']), lv(w['0,1,1']), lv(w['2,0,0'])], ['1', '-', '-', '8'], 'к ямке');
}
// смывает факел, траву; в дверь и ступеньку течение не заходит
{
  const { w } = sim({ '1,0,0': 'minecraft:torch', '0,0,1': 'minecraft:short_grass', '-1,0,0': 'minecraft:oak_door[facing=east,half=lower,hinge=left,open=false,powered=false]',
    '0,0,-1': 'minecraft:oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]' }, { '0,0,0': W });
  eq([lv(w['1,0,0']), lv(w['0,0,1'])], ['1', '1'], 'смыло');
  eq([/door/.test(w['-1,0,0']), /waterlogged=false/.test(w['0,0,-1'])], [true, true], 'дверь и ступенька целы');
}
// залитый блок течёт как источник
{
  const { w } = sim({}, { '0,0,0': 'minecraft:oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=true]' });
  eq(lv(w['1,0,0']), '1', 'из залитой ступеньки');
}
// лава: медленнее и на 3 клетки (уровни 2, 4, 6)
{
  const { w } = sim({}, { '0,0,0': L }, 4000);
  eq([lv(w['1,0,0']), lv(w['2,0,0']), lv(w['3,0,0']), lv(w['4,0,0'])], ['2', '4', '6', '-'], 'лава растекается');
  const s = sim({}, { '0,0,0': L }, 25).w; eq(Object.keys(s).length, 1, 'лава за 25 тиков ещё не потекла');
}
// лава и вода
{
  eq(sim({ '0,0,0': L }, { '1,0,0': W }, 1).w['0,0,0'], 'minecraft:obsidian', 'источник лавы у воды — обсидиан');
  eq(sim({ '0,0,0': 'minecraft:lava[level=2]' }, { '1,0,0': W }, 1).w['0,0,0'], 'minecraft:cobblestone', 'течение лавы у воды — булыжник');
  const { w } = sim({ '1,0,0': W, '1,1,-1': STONE }, { '1,2,0': L }, 400);
  eq(w['1,0,0'], STONE, 'лава стекла в воду — камень');
  eq(sim({ '0,0,0': 'minecraft:soul_soil', '1,1,0': 'minecraft:blue_ice' }, { '0,1,0': L }, 1).w['0,1,0'], 'minecraft:basalt[axis=y]', 'базальт');
  eq(sim({ '1,0,0': W }, { '0,0,0': 'minecraft:red_concrete_powder' }, 1).w['0,0,0'], 'minecraft:red_concrete', 'бетон застыл');
}
// высоты углов: озеро из источников — ровно 8/9, у края ниже
{
  const h = (x, y, z) => Math.abs(x) <= 1 && Math.abs(z) <= 1 ? 8 / 9 : 0;
  eq(corners(h, 0, 0, 0).map(v => +v.toFixed(3)), [.889, .889, .889, .889], 'середина озера');
  eq(corners(h, 1, 0, 0).map(v => +v.toFixed(3)), [.889, +((8/9*20)/22).toFixed(3), .889, +((8/9*20)/22).toFixed(3)], 'край озера');
}

// ровный пол без ямок — полный ромб, и по диагоналям тоже
{
  const { w } = sim({}, { '0,0,0': W });
  eq([lv(w['1,0,1']), lv(w['2,0,2']), lv(w['-3,0,4']), lv(w['4,0,4'])], ['2', '4', '7', '-'], 'ромб по диагоналям');
}
// ямка в 5 блоках — течёт только к ней; в 6 — уже не видит её и течёт во все стороны
for (const [hx, only] of [[5, true], [6, false]] as const) {
  const w: Record<string, string> = {};
  for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) if (!(x === hx && z === 0)) w[x + ',0,' + z] = STONE;
  sim(w, { '0,1,0': W });
  eq([!!w['-1,1,0'], !!w['0,1,1'], !!w['1,1,0']], only ? [false, false, true] : [true, true, true], 'ямка в ' + hx + ' блоках');
}
// на столбе 5×5 — к краям крестом (ближайшие ямки прямо), углы сухие
{
  const w: Record<string, string> = {}; for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) w[x + ',3,' + z] = STONE;
  sim(w, { '0,4,0': W });
  eq([lv(w['2,4,0']), lv(w['1,4,1']), lv(w['2,4,2'])], ['2', '-', '-'], 'столб — крестом');
}
// смывает кнопку, рычаг, ковёр; нажимная плита, тростник, табличка — держат
{
  const { w } = sim({ '1,0,0': 'minecraft:stone_button[face=floor,facing=north,powered=false]', '-1,0,0': 'minecraft:lever[face=floor,facing=north,powered=false]', '0,0,1': 'minecraft:white_carpet',
    '0,0,-1': 'minecraft:stone_pressure_plate[powered=false]' }, { '0,0,0': W });
  eq([lv(w['1,0,0']), lv(w['-1,0,0']), lv(w['0,0,1']), /plate/.test(w['0,0,-1'])], ['1', '1', '1', true], 'смывает / держит');
}
// лава на ровном полу — полный ромб на 3 (25 клеток)
{
  const { w } = sim({}, { '0,0,0': L }, 400);
  eq([Object.keys(w).length, lv(w['1,0,1']), lv(w['2,0,1'])], [25, '4', '6'], 'ромб лавы');
}
// ступенька (залитая): вода выходит только через неполную грань — высокая часть на востоке закрывает восток
{
  const stair = 'minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=true]';
  const shape = (x, y, z, s) => s === stair ? [[-.5, -.5, -.5, .5, 0, .5], [0, 0, -.5, .5, .5, .5]] : !s || /water/.test(s) ? [] : [[-.5, -.5, -.5, .5, .5, .5]];
  const { w } = sim({}, { '0,0,0': stair }, 400, shape);
  eq([lv(w['1,0,0']), lv(w['-1,0,0']), lv(w['0,0,-1'])], ['3', '1', '1'], 'ступенька: восток закрыт — туда только в обход');
}

// губка: впитывает воду вокруг и мокнет; течение потом не возвращается, пока нет источника рядом
{
  const { w } = sim({}, { '0,0,0': W });
  sim(w, { '0,0,0': 'minecraft:sponge' }, 400);
  eq([w['0,0,0'], Object.keys(w).filter(k => /water/.test(w[k])).length], ['minecraft:wet_sponge', 0], 'губка выпила ромб');
  // озеро 11×11×2 из источников: за раз — 64 клетки, губка мокрая, остальное осталось
  const lake: Record<string, string> = {}; for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let y = 0; y < 2; y++) lake[x + ',' + y + ',' + z] = W;
  sim(lake, { '0,1,0': 'minecraft:sponge' }, 0);
  eq([lake['0,1,0'], 242 - 1 - Object.keys(lake).filter(k => /water/.test(lake[k])).length], ['minecraft:wet_sponge', 64], 'губка — 64 клетки');
  // залитую ступеньку осушает; мокрая губка воду не трогает
  const r = sim({ '1,0,0': 'minecraft:oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=true]', '-1,0,0': W, '0,0,-1': 'minecraft:wet_sponge' }, { '0,0,0': 'minecraft:sponge' }, 0).w;
  eq([/waterlogged=false/.test(r['1,0,0']), r['-1,0,0']], [true, undefined], 'осушила ступеньку');
  const r2 = sim({ '1,0,0': W }, { '0,0,0': 'minecraft:wet_sponge' }, 0).w; eq(r2['1,0,0'], W, 'мокрая не пьёт');
}

// сохранение течения: снимок запланированного — продолжаем с того же места, итог тот же
{
  const a = sim({}, { '0,0,0': W }, 12), snap = a.f.dump(), w2 = { ...a.w };
  eq(snap.length > 0, true, 'есть что сохранять');
  const f2 = new Fluids((x, y, z) => w2[x + ',' + y + ',' + z], (x, y, z, s) => { const k = x + ',' + y + ',' + z; if (s) w2[k] = s; else delete w2[k]; }, () => 0);
  f2.restore(snap); for (let i = 0; i < 400; i++) f2.step();
  eq(Object.keys(w2).length, 113, 'после восстановления — тот же ромб');
}
// течение выключено: вода стоит, губка всё равно впитывает
{
  const w: Record<string, string> = { '1,0,0': W };
  const f = new Fluids((x, y, z) => w[x + ',' + y + ',' + z], (x, y, z, s) => { const k = x + ',' + y + ',' + z; if (s) w[k] = s; else delete w[k]; }, () => 0);
  f.enabled = false; w['5,0,0'] = W; f.touch(['5,0,0']); for (let i = 0; i < 50; i++) f.step();
  eq(Object.keys(w).length, 2, 'без течения не течёт');
  w['0,0,0'] = 'minecraft:sponge'; f.touch(['0,0,0']); eq([w['0,0,0'], w['1,0,0']], ['minecraft:wet_sponge', undefined], 'губка без течения');
}

// пузырьковые столбы: вода над песком душ — вверх до поверхности, над магмой — вниз; убрали основание — снова вода
{
  const w: Record<string, string> = {}; for (let y = 1; y <= 4; y++) w['0,' + y + ',0'] = W; // столб воды 4 блока (стенки не нужны: источники не текут сквозь себя)
  sim(w, { '0,0,0': 'minecraft:soul_sand' }, 30);
  eq([w['0,1,0'], w['0,4,0']], ['minecraft:bubble_column[drag=false]', 'minecraft:bubble_column[drag=false]'], 'столб вверх');
  sim(w, { '0,0,0': 'minecraft:magma_block' }, 30);
  eq(w['0,3,0'], 'minecraft:bubble_column[drag=true]', 'столб вниз');
  sim(w, { '0,0,0': 'minecraft:stone' }, 30);
  eq([w['0,1,0'], w['0,4,0']], [W, W], 'основание убрали — вода');
  const r = sim({ '0,0,0': 'minecraft:soul_sand' }, { '0,1,0': W }, 19).w; eq(r['0,1,0'], W, 'столб появляется через 20 тиков');
}

// огонь и лава (FireBlock, LavaFluid.randomTick)
{
  const { flammable } = await import('../src/core/world/fire.ts');
  eq([flammable('minecraft:oak_planks'), flammable('minecraft:crimson_planks'), flammable('minecraft:oak_leaves[distance=1,persistent=false,waterlogged=false]'), flammable('minecraft:oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=true]')],
    [[5, 20], [0, 0], [30, 60], [0, 0]], 'горючесть');
  // огонь на камне без горючего — гаснет
  const st: Record<string, string> = { '0,0,0': STONE, '0,1,0': 'minecraft:fire[age=0,east=false,north=false,south=false,up=false,west=false]' };
  const sf = new Fluids((x, y, z) => st[x + ',' + y + ',' + z], (x, y, z, s) => { const k = x + ',' + y + ',' + z; if (s) st[k] = s; else delete st[k]; });
  sf.touch(['0,1,0']); for (let i = 0; i < 1200; i++) sf.step();
  eq(st['0,1,0'], undefined, 'огонь на камне погас');
  // огонь на дереве: дом из досок 5×5×3 сгорает почти целиком (случайность — настоящая)
  const w: Record<string, string> = {}; for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) for (let y = 0; y < 3; y++) w[x + ',' + y + ',' + z] = 'minecraft:oak_planks';
  const rng = (a: number) => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; // повторяемая случайность
  const f = new Fluids((x, y, z) => w[x + ',' + y + ',' + z], (x, y, z, s) => { const k = x + ',' + y + ',' + z; if (s) w[k] = s; else delete w[k]; }, rng(1));
  w['2,3,2'] = f.fireState(2, 3, 2, 0); f.touch(['2,3,2']); for (let i = 0; i < 20 * 60 * 5; i++) f.step();
  const left = Object.values(w).filter(v => /planks/.test(v)).length;
  eq(left < 40, true, 'дом сгорел: досок осталось ' + left + ' из 75');
  eq(Object.values(w).some(v => /fire/.test(v)), false, 'и огонь потом погас');
  // висящий огонь — со стороной к горючей стене; на песке душ — огонь душ
  const h = new Fluids(k => undefined, () => {}); h.get = (x, y, z) => x === 1 && y === 5 && z === 0 ? 'minecraft:oak_planks' : undefined;
  eq(h.fireState(0, 5, 0, 0), 'minecraft:fire[age=0,east=true,north=false,south=false,up=false,west=false]', 'огонь на стене');
  h.get = (x, y, z) => y === 0 ? 'minecraft:soul_sand' : undefined; eq(h.fireState(0, 1, 0, 0), 'minecraft:soul_fire', 'огонь душ');
  // лава поджигает доски рядом (в среднем через минуты — тут тики лавы подряд)
  const lw: Record<string, string> = { '0,0,0': L, '1,0,0': STONE, '1,1,0': 'minecraft:oak_planks' };
  const lf = new Fluids((x, y, z) => lw[x + ',' + y + ',' + z], (x, y, z, s) => { const k = x + ',' + y + ',' + z; if (s) lw[k] = s; else delete lw[k]; });
  for (let i = 0; i < 300 && !Object.values(lw).some(v => /fire/.test(v)); i++) lf.lavaTick(0, 0, 0);
  eq(Object.values(lw).some(v => /fire/.test(v)), true, 'лава подожгла');
}
eq([fluidOf('minecraft:kelp')?.src, fluidOf(W)?.a, fluidOf('minecraft:water[level=8]')?.fall], [true, 8, true], 'жидкость в клетке');
console.log('# ok: вода и лава');

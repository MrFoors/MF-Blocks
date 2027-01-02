// Здоровье и урон в прогулке (выживание) — числа из кода игры 26.3. Проверка: npm test
import { Walker } from '../src/core/player/physics.ts';
import { Life } from '../src/core/player/life.ts';

const assert = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const idle = { fwd: 0, side: 0, jump: false, sprint: false };
type Map = Record<string, string>;
function walker(blocks: Map = {}, life = true) {
  const full = (x: number, y: number, z: number) => [[x - .5, y - .5, z - .5, x + .5, y + .5, z + .5]];
  const w = new Walker((x, y, z) => { const s = blocks[`${x},${y},${z}`]; return s && !/(water|lava|fire|cobweb|bubble)/.test(s) ? full(x, y, z) : null; }, (x, y, z) => blocks[`${x},${y},${z}`] ?? null);
  if (life) { w.life = new Life(); w.mayfly = false; }
  return w;
}
// падение: безопасно 3 блока, дальше −1 за блок; урон в тик приземления
function fall(h: number, on?: string) {
  const b: Map = on ? { '0,0,0': on } : {}, base = on ? .5 : -.5, w = walker(b);
  w.place(0, base + h, 0); let min = 20;
  for (let i = 0; i < 80; i++) { w.tick(idle); min = Math.min(min, w.life!.hp); }
  return 20 - min;
}
assert(fall(3) === 0, 'с 3 блоков — без урона: ' + fall(3));
assert(fall(4) === 1, 'с 4 блоков — 1: ' + fall(4));
assert(fall(10) === 7, 'с 10 блоков — 7: ' + fall(10));
assert(fall(10, 'minecraft:hay_block') === 1, 'на сено с 10 — 1 (×0.2): ' + fall(10, 'minecraft:hay_block'));
assert(fall(10, 'minecraft:slime_block') === 0, 'на слизь — без урона');
// творческий — неуязвим
{ const w = walker({}, false); w.place(0, 20, 0); for (let i = 0; i < 80; i++) w.tick(idle); assert(w.life === null, 'творческий без здоровья'); }
// лава: 4 урона, дальше каждые 10 тиков (неуязвимость после удара), горишь 15 с
{ const w = walker({ '0,0,0': 'minecraft:lava[level=0]' }); w.place(0, -.5, 0); w.tick(idle);
  assert(w.life!.hp === 16, 'лава −4: ' + w.life!.hp); assert(w.fire >= 290, 'горишь после лавы: ' + w.fire);
  for (let i = 0; i < 9; i++) w.tick(idle); const h = w.life!.hp; w.tick(idle); assert(Math.abs(h - w.life!.hp - 4) < 1e-9, 'лава ещё −4 через 10 тиков: ' + h + ' → ' + w.life!.hp); }
// огонь: урон 1 сразу, загорается через 20 тиков; вышел в воду — погас
{ const b: Map = { '0,0,0': 'minecraft:fire[age=0]' }, w = walker(b); w.place(0, -.5, 0); w.tick(idle);
  assert(w.life!.hp === 19 && w.fire <= 0, 'в огне −1, ещё не горишь: ' + w.life!.hp + ' ' + w.fire);
  for (let i = 0; i < 21; i++) w.tick(idle); assert(w.fire >= 150, 'загорелся через 20 тиков: ' + w.fire);
  b['0,0,0'] = 'minecraft:water[level=0]'; w.tick(idle); assert(w.fire <= 0, 'вода погасила'); }
// утопление: 300 тиков воздуха, на −20 — урон 2
{ const b: Map = {}; for (let y = 0; y < 4; y++) b[`0,${y},0`] = 'minecraft:water[level=0]';
  const w = walker(b); w.place(0, -.5, 0); let first = -1;
  for (let i = 1; i <= 400 && first < 0; i++) { w.tick(idle); if (w.life!.hp < 20) first = i; }
  assert(first === 320, 'утопление на 320-м тике (300 воздуха + 20): ' + first); }
// неуязвимость: в первые 10 тиков проходит только урон сильнее прошлого — разница
{ const l = new Life(); l.hurt('cactus', 1); l.tickStart(); l.hurt('lava', 4); assert(l.hp === 16, 'кулдаун: 1, потом 4 → всего 4: ' + l.hp);
  l.tickStart(); assert(!l.hurt('cactus', 1), 'слабее — не проходит'); }
// восстановление на мирной: раненый лечится
{ const w = walker(); w.place(0, -.5, 0); w.life!.hp = 10; for (let i = 0; i < 40; i++) w.tick(idle); assert(w.life!.hp > 12, 'лечится: ' + w.life!.hp); }
// удушье: голова в камне — 1 урон
{ const w = walker({ '0,1,0': 'minecraft:stone' }); w.place(0, -.5, 0); w.tick(idle); assert(w.life!.hp === 19, 'удушье −1: ' + w.life!.hp); }
// магма: стоишь — 1, крадёшься — нет
{ const w = walker({ '0,0,0': 'minecraft:magma_block' }); w.place(0, .5, 0); w.tick(idle); w.tick(idle); assert(w.life!.hp === 19, 'магма −1: ' + w.life!.hp);
  const s = walker({ '0,0,0': 'minecraft:magma_block' }); s.place(0, .5, 0); s.tick({ ...idle, sneak: true }); s.tick({ ...idle, sneak: true }); assert(s.life!.hp === 20, 'крадучись по магме — без урона'); }
// верхом: воздух, голод и эффекты идут как обычно
{ const b: Map = {}; for (let y = 0; y < 4; y++) b[`0,${y},0`] = 'minecraft:water[level=0]'; const w = walker(b); w.place(0, -.5, 0); w.life!.exh = 5; w.life!.sat = 2; w.life!.affect('slowness', 40);
  let first = -1; for (let i = 1; i <= 400 && first < 0; i++) { w.ride(); if (w.life!.hp < 20) first = i; }
  assert(first === 320, 'верхом под водой тонет так же: ' + first); assert(w.life!.sat === 1 && !w.life!.fx.has('slowness'), 'верхом тратится сытость и проходят эффекты: ' + w.life!.sat); assert(w.y === -.5 && w.vy === 0, 'сам не движется'); }
console.log('life ok');
{ // бездна: в каждом мире — на 64 ниже дна, и в творческом
  for (const min of [-64, 0]) for (const creative of [false, true]) {
    const w = new Walker(() => null, () => null); w.floor = false; w.min = min; w.place(0, min - 1, 0); if (!creative) w.life = new Life(); else w.mayfly = w.flying = true;
    const at = () => { w.tick({ fwd: 0, side: 0, jump: false, sprint: false, down: true } as any); }; 
    for (let t = 0; t < 400 && !w.life?.dead; t++) { if (creative && w.y > min - 67) w.place(0, w.y - 1, 0); const y = w.y + .5; at(); assert(y < min - 64 || !w.life || w.life.hp === 20, 'рано: ' + y); }
    assert(w.life?.dead && w.life.last === 'outOfWorld' && w.y < min - 64, `бездна: дно ${min}, ${creative ? 'творческий' : 'выживание'}`);
  }
  const l = new Life(); l.relic = () => true; l.affect('resistance', 1000, 3); for (let t = 0; t < 60; t++) { l.tickStart(); l.hurt('outOfWorld', 4); } assert(l.dead, 'ни сопротивление, ни тотем не спасают');
}

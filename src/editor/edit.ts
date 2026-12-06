import '../render/scene.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../core/assets/mc.ts';
import { World } from '../core/world/world.ts';
import { st, store } from '../client/state.ts';
import { dirty, pending, queued } from '../render/chunks.ts';
import { ui } from './tools.ts';
import * as THREE from 'three';
import { scene, wake, gfx } from '../render/scene.ts';
import { settle, free, type Move } from '../core/world/gravity.ts';
import { Fluids } from '../core/world/fluid.ts';
import { Redstone } from '../core/world/redstone.ts';
import { collisionOf } from '../core/world/collision.ts';
import { ents, setEnt, vmap } from '../render/ents.ts';
import { bes, keepsData, setBe, type BlockData } from '../core/world/bes.ts';
import { cells, supports, survives, type Ent } from '../core/world/entities.ts';
const isE = (k: string) => k.startsWith('e:'); // ключ сущности в истории: «e:<id>», было/стало — JSON сущности или null
const isB = (k: string) => k.startsWith('b:'), isX = (k: string) => isE(k) || isB(k); // «b:x,y,z» — данные блока (содержимое горшка)

// ─── ДАННЫЕ, ОТМЕНА ──────────────────────────────────────────────────────
// мир — куски 64×64 (world.ts): после правки пересобираются только задетые куски, куски вне кадра не рисуются
export const world = new World(); // "x,y,z" -> "minecraft:oak_stairs[facing=east,...]"
export const K = (x,y,z) => x+','+y+','+z;
export const P = k => k.split(',').map(Number);
 // rep — режим «Заменить» вместе с другими инструментами


// модели блоков хотбара — заранее (warm запоминает): первая постановка сразу, без ожидания загрузки модели
export function saveBar() { store.set('mfb-hotbar', JSON.stringify(st.hotbar)); st.cur = st.hotbar[st.slot]; for (const n of st.hotbar) { const b = mc.blockOf(n); if (b && !warmed.has(b)) { warmed.add(b); mc.warm(b); } } ui(); }
const warmed = new Set<string>();
export function choose(n) { const i = st.hotbar.indexOf(n); if (i >= 0) st.slot = i; else st.hotbar[st.slot] = n; saveBar(); }


export function run(ch, back?) {
  if (!steer && ch.some(([k]) => aimed(k))) land(); // правка задевает клетку, куда что-то летит, — тот сразу на место (история знает его уже лежащим)
  for (const [k,b,a] of back ? [...ch].reverse() : ch) { const v = back ? b : a; if (isE(k)) setEnt(+k.slice(2), v ? JSON.parse(v) : null); else if (isB(k)) setBe(k.slice(2), v ? JSON.parse(v) : null); else v ? world.set(k, v) : world.delete(k); }
  dirty();
  fluids.enabled = gfx.flow !== false; fluids.fireOn = gfx.fire !== false; fluids.touch(ch.filter(([k]) => !isX(k)).map(([k]) => k)); flow(); // вода и лава рядом с правкой — потекут (губка — и без течения)
  red.touch(ch.filter(([k]) => !isX(k)).map(([k]) => k)); red.take(); redLoop(); // сигнал от правки — сразу (провод, лампа, дверь); задержки — тиками
}
// ─── РЕДСТОУН (core/world/redstone.ts) ───────────────────────────────────────
// как вода: в историю не пишется — отменил рычаг, сигнал пересчитался сам. Тики — 20 в секунду, пока что-то ждёт (факел, повторитель, кнопка…)
// целая ли форма столкновения (проводит ли сигнал). Нового состояния (провод с другой силой) в моделях ещё может не быть —
// тогда по любому уже готовому состоянию того же блока: форма от силы сигнала не зависит (иначе провод на миг «проводил», как камень)
const shapeByName = new Map<string, boolean>();
const fullShape = (s: string) => {
  const isFull = (bs: number[][]) => bs.some(b => b[0] <= -.4999 && b[1] <= -.4999 && b[2] <= -.4999 && b[3] >= .4999 && b[4] >= .4999 && b[5] >= .4999);
  const own: number[][] | null = collisionOf(s) ?? (mc.READY.get(s) as any)?.boxes ?? null; if (own) return isFull(own);
  const n = s.replace(/\[.*$/, ''); if (shapeByName.has(n)) return shapeByName.get(n)!;
  for (const [k, t] of mc.READY as Map<string, any>) if ((k === n || k.startsWith(n + '[')) && t?.boxes) { const f = isFull(t.boxes); shapeByName.set(n, f); return f; }
  return !/^minecraft:(redstone_wire|lever|repeater|comparator|.*_(button|door|trapdoor|fence_gate|torch|pressure_plate))\b/.test(s); // совсем неизвестный — целый, кроме редстоуна и тонкого
};
export const red = new Redstone((x, y, z) => world.at(x, y, z), (x, y, z, s) => world.set(K(x, y, z), s), fullShape);
let redT: any = 0, redLast = 0;
function redLoop() {
  if (redT || !red.busy) return;
  redLast = performance.now();
  redT = setInterval(() => {
    const now = performance.now(), n = Math.min(20, Math.floor((now - redLast) / 50)); if (!n) return;
    redLast = n === 20 ? now : redLast + n * 50;
    for (let i = 0; i < n && red.busy; i++) red.tick();
    const rc = red.take(); if (rc.length) { fluids.touch(rc); flow(); dirty(); } // открылась дверь, люк — вода может потечь
    if (!red.busy) { clearInterval(redT); redT = 0; }
  }, 50);
}
// ─── ВОДА И ЛАВА (core/world/fluid.ts) ───────────────────────────────────────
// текут сами, 20 тиков в секунду, пока есть что течь. В историю не пишутся: отменил источник — течение высохнет само, как в игре
// формы блоков — как столкновения в игре (забор и стена — 1.5): сквозь ступеньку и плиту вода идёт только через открытую грань
export const fluids = new Fluids((x, y, z) => world.at(x, y, z), (x, y, z, s) => { const k = K(x, y, z); if (s) world.set(k, s); else world.delete(k); }, Math.random,
  (_x, _y, _z, s) => !s ? [] : collisionOf(s) ?? (mc.READY.get(s) as any)?.boxes ?? null);
let flowT: any = 0, flowLast = 0;
// тики — по часам: страница тормозит (слабый телефон, тяжёлая сборка кусков) — пропущенные догоняем, до 20 за раз (1 с игры)
export function flow() {
  if (flowT || !fluids.busy) return;
  flowLast = performance.now();
  flowT = setInterval(() => {
    const now = performance.now(), n = Math.min(20, Math.floor((now - flowLast) / 50)); if (!n) return;
    flowLast = n === 20 ? now : flowLast + n * 50;
    fluids.fireOn = gfx.fire !== false;
    if (gfx.flow === false && gfx.fire === false) fluids.clear(); else for (let i = 0; i < n && fluids.busy; i++) fluids.step();
    const fc = fluids.take(); if (fc.length) { looseAfterFluids(fc); red.touch(fc); red.take(); redLoop(); dirty(); } // смыло провод — сигнал пропал
    if (!fluids.busy) { clearInterval(flowT); flowT = 0; }
  }, 50);
}
// лава в загруженной постройке — движку: ей случайные тики (может поджечь горючее рядом)
export function seedLava() {
  const ids = new Set<number>(); world.pal.forEach((s, i) => { if (s?.startsWith('minecraft:lava[')) ids.add(i); }); if (!ids.size) return;
  const keys: string[] = [];
  for (const c of world.chunks.values()) for (const [y, l] of c.layers) for (let i = 0; i < l.length; i++) if (ids.has(l[i])) keys.push(K(c.x * 64 + (i & 63), y, c.z * 64 + (i >> 6)));
  fluids.seed(keys); flow();
}
export function apply(ch) {
  if (!ch.length) return;
  let moves: Move[] = [];
  const es = ch.filter(([k]) => isX(k)); ch = ch.filter(([k]) => !isX(k)); // сущности и данные блоков — отдельно: физика блоков их не касается
  ch = unhinge(ch); // дверь без опоры ломается (как в игре)
  if (gfx.grav !== false) [ch, moves] = fall(ch); // песок, гравий… падают — тем же шагом отмены
  ch = [...ch, ...es]; ch.push(...unhang(ch));
  for (const [k, , a] of ch) if (!isX(k) && bes.has(k) && !keepsData(a) && !ch.some(([q]) => q === 'b:' + k)) ch.push(['b:' + k, JSON.stringify(bes.get(k)), null]); // горшок сломали — содержимое пропало
  if (!ch.length) return;
  run(ch); st.hist.push(ch); if (st.hist.length > 300) st.hist.shift(); st.fut = [];
  animate(moves);
}
export function undo() { const c = st.hist.pop(); if (c) { run(c, true); st.fut.push(c); } }
export function redo() { const c = st.fut.pop(); if (c) { run(c); st.hist.push(c); } }

// рамки и картины, у которых пропала стена или в чью клетку поставили блок, отваливаются (как HangingEntity.survives)
function unhang(ch: any[]) {
  if (!ents.size) return [];
  const after = new Map<string, string | null>(ch.filter(([k]) => !isX(k)).map(([k, , a]) => [k, a]));
  if (!after.size) return [];
  const get = (c: number[]) => { const k = c.join(','); return after.has(k) ? after.get(k) || undefined : world.get(k); }, vs = vmap(), out = [];
  const gone = new Set(ch.filter(([k, , a]) => isE(k) && !a).map(([k]) => k));
  for (const [id, e] of ents) {
    if (gone.has('e:' + id) || ![...cells(e, vs), ...supports(e, vs)].some(c => after.has(c.join(',')))) continue;
    if (!survives(e, c => { const s = get(c); return !!s && !free(s); }, c => { const s = get(c); return !s || free(s); }, vs)) out.push(['e:' + id, JSON.stringify(e), null]);
  }
  return out;
}
// сущность: было → стало (null — нет) одним шагом истории
export const entEdit = (id: number, b: Ent | null, a: Ent | null) => apply([['e:' + id, b && JSON.stringify(b), a && JSON.stringify(a)]]);
// данные блока (содержимое горшка): было → стало одним шагом истории
export const beEdit = (k: string, b: BlockData | null, a: BlockData | null) => apply([['b:' + k, b && JSON.stringify(b), a && JSON.stringify(a)]]);
// дверь, под которой больше нет целого верха (сломали, заменили на полублок…), ломается целиком — обе половины
// опора (mc.settle): от изменённых клеток — они сами и соседи; сломалось или поменялось (у лианы отпала грань) — проверяем и его соседей
// (с земли — цветок, с цветка — его верх, с лианы — лиана под ней). put(клетка, новое состояние или null)
function loose(keys: string[], get: (k: string) => string | undefined, put: (k: string, s: string | null) => void) {
  let front = keys, top = -1;
  for (let round = 0; front.length && round < 64; round++) {
    const next: string[] = [], seen = new Set<string>();
    for (const k of front) { const [x, y, z] = P(k);
      for (const q of [k, K(x, y + 1, z), K(x, y - 1, z), K(x + 1, y, z), K(x - 1, y, z), K(x, y, z + 1), K(x, y, z - 1)]) {
        if (seen.has(q)) continue; seen.add(q);
        const s = get(q); if (!s || !mc.needsSupport(s)) continue;
        const [qx, qy, qz] = P(q); if (top < 0) top = world.maxY() + 1; // грибам — до какой высоты смотреть небо
        const ns = mc.settle(s, (dx, dy, dz) => get(K(qx + dx, qy + dy, qz + dz)), qy, top); if (ns === s) continue;
        put(q, ns); next.push(q);
      } }
    front = next;
  }
}
// течение и огонь меняют мир сами (без истории) — то, что держалось на смытом или сгоревшем, ломается так же (сгорело бревно — факел падает)
function looseAfterFluids(keys: string[]) {
  const ch: string[] = [];
  loose(keys, k => world.get(k), (k, s) => { if (s) world.set(k, s); else world.delete(k); ch.push(k); });
  if (ch.length) fluids.touch(ch); // освободилось место — жидкость может туда потечь
}
function unhinge(ch: any[]) {
  const after = new Map<string, string | null>(ch.map(([k, , a]) => [k, a])), get = (k: string) => after.has(k) ? after.get(k) || undefined : world.get(k);
  const out = [...ch];
  for (const [k] of ch) {
    const [x, y, z] = P(k), up = K(x, y + 1, z), d = get(up);
    if (!d || !mc.needsFloor(mc.parse(d).name) || mc.parse(d).props.half !== 'lower' || mc.sturdyTop(get(k))) continue;
    for (const q of [up, K(x, y + 2, z)]) { const s = get(q); if (s && mc.needsFloor(mc.parse(s).name) && !(after.has(q) && !after.get(q))) { const i = out.findIndex(([kk]) => kk === q); if (i >= 0) out[i] = [q, out[i][1], null]; else out.push([q, world.get(q) || null, null]); after.set(q, null); } }
  }
  // без опоры ломается (фонарь, факел, кнопка, табличка, рельсы, растения… — mc.survives) и не ставится линией, кистью:
  // то, что в правке, и соседи изменённых клеток; сломалось — проверяем и его соседей (с земли — цветок, с цветка — его верх)
  loose(out.map(([k]) => k), get, (q, ns) => { const i = out.findIndex(([kk]) => kk === q); if (i >= 0) out[i] = [q, out[i][1], ns]; else out.push([q, world.get(q) || null, ns]); after.set(q, ns); });
  return out.filter(([, b, a]) => (b || null) !== (a || null));
}
// ─── ФИЗИКА СЫПУЧИХ (core/world/gravity.ts) ─────────────────────────────────
// правка ch ([ключ, было, стало]) + то, что после неё упало
function fall(ch: any[]): [any[], Move[]] {
  const after = new Map<string, string | null>(ch.map(([k, , a]) => [k, a]));
  // клетка, куда блок ещё летит, — уже занята: второй песок в ту же полосу ляжет сверху, а первый долетит своей анимацией
  const go = () => settle((x, y, z) => { const k = K(x, y, z); return after.has(k) ? after.get(k) || undefined : world.at(x, y, z) || aimed(k); }, [...after.keys()]);
  let { set, moves } = go();
  if ([...set.keys()].some(aimed)) { land(); ({ set, moves } = go()); } // летящему придётся лететь дальше (сломали опору под ним) — сначала на место, потом заново
  if (!set.size) return [ch, moves];
  const out = ch.map(([k, b, a]) => [k, b, set.has(k) ? set.get(k) : a]);
  for (const [k, v] of set) if (!after.has(k)) out.push([k, world.get(k) || null, v]);
  return [out.filter(([, b, a]) => (b || null) !== (a || null)), moves];
}
// падение видно: блок летит отдельной моделью с ускорением как в игре (0.04 за тик, сопротивление 0.98),
// в мир встаёт, когда долетел. Пока летит, клетка приземления пустая (в истории он уже лежит)
// Чтобы не мигало при касании: долетевший блок сразу встаёт в мир, а модель остаётся на месте, пока кусок мира не перестроится
// (перестройка — в следующих кадрах), и только потом убирается. Модель чуть меньше блока — не спорит с ним за глубину
type Fly = { key: string, state: string, obj: THREE.Object3D, y: number, to: number, v: number, done?: boolean, wait?: number };
const flying: Fly[] = [];
let fallT = 0; const sent = new WeakSet<THREE.Texture>();
function animate(moves: Move[]) {
  if (!moves.length || moves.length > 400) return; // огромная кисть — без анимации
  for (const m of moves) {
    const tpl = mc.READY.get(m.state) as any; if (!tpl?.parts) continue;
    const obj = new THREE.Group(); for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } obj.add(new THREE.Mesh(p.geo, p.mat)); } // текстура модели в основной сцене ещё не была (куски — из массива текстур): загрузить
    obj.position.set(m.from[0], m.from[1], m.from[2]); obj.scale.setScalar(.998); scene.add(obj);
    const key = K(m.to[0], m.to[1], m.to[2]); world.delete(key);
    flying.push({ key, state: m.state, obj, y: m.from[1], to: m.to[1], v: 0 });
  }
  dirty(); loop();
}
const loop = () => { if (!fallT) { fallT = performance.now(); requestAnimationFrame(step); } };
function step(now: number) {
  const dt = Math.min(5, (now - fallT) / 50); fallT = now; // в тиках
  const built = !queued && !pending.size && !world.touched.size; // куски уже перестроены
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i];
    if (f.done) { if (built && --f.wait! <= 0) { scene.remove(f.obj); flying.splice(i, 1); } continue; } // ждём перестройку
    f.v = (f.v + .04 * dt) * Math.pow(.98, dt); f.y -= f.v * dt;
    if (f.y <= f.to) put(f); else f.obj.position.y = f.y;
  }
  wake(); if (flying.length) requestAnimationFrame(step); else fallT = 0;
}
function put(f: Fly) { f.done = true; f.wait = 2; f.obj.position.y = f.to; if (!world.get(f.key)) world.set(f.key, f.state); dirty(); }
// клетки, куда сейчас ставить нельзя (как в игре — там сущность падающего блока): те, что задевает летящая модель (две по высоте)
function flyBusy() {
  const b = new Set<string>();
  for (const f of flying) if (!f.done) { const [x, , z] = P(f.key); b.add(K(x, Math.floor(f.y), z)); b.add(K(x, Math.ceil(f.y), z)); }
  return b;
}
// правка в полосе, где что-то летит: поставили блок ниже летящего — он ляжет на него; убрали опору — полетит дальше.
// Летящие этой полосы снизу вверх: каждый ложится на первое занятое под ним (с учётом правки и тех, кто ниже). Возвращает
// перенаправления и дописывает в list: старое место — пусто (если правка его не занимает), новое — блок
let steer = false; // во время такой правки run() не ставит летящих на место — они летят дальше, к новому месту
function reroute(list: any[]) {
  const over = new Map<string, any>(list), out: { f: Fly, key: string, to: number }[] = [], claimed = new Set<string>();
  const occ = (k: string) => claimed.has(k) || (over.has(k) ? !!over.get(k) && !free(over.get(k)) : !free(world.get(k)));
  for (const f of flying.filter(f => !f.done).sort((a, b) => a.y - b.y)) {
    const [x, , z] = P(f.key); let y = Math.floor(f.y - .5);
    while (y >= 0 && !occ(K(x, y, z))) y--;
    const to = y + 1, key = K(x, to, z); claimed.add(key);
    if (key === f.key) continue;
    out.push({ f, key, to });
    if (!over.has(f.key)) { list.push([f.key, null]); over.set(f.key, null); }
    list.push([key, f.state]); over.set(key, f.state);
  }
  return out;
}
const aimed = (k: string) => flying.find(f => !f.done && f.key === k)?.state; // в клетку k летит блок (ещё не долетел)
export function land() { let any = false; for (const f of flying) if (!f.done) { put(f); any = true; } if (any) loop(); } // все — на место (модели уберутся после перестройки)

// list: [[key, state|null]] — плюс пересчёт соединений заборов/стен у соседей
export const SIDES = { north:[0,-1], south:[0,1], west:[-1,0], east:[1,0] };
export function edit(list: any[], raw?) { // raw — без пересчёта соединений (палочка отладки)
  const busy = flyBusy(); if (busy.size) { list = list.filter(([k, v]) => !v || !busy.has(k)); if (!list.length) return; } // как в игре: в падающий блок не поставить
  const turns = flying.length ? reroute(list = [...list]) : [];
  const over = new Map<string, any>(list), get = (k: string) => over.has(k) ? over.get(k) : world.get(k);
  const touched = new Set<string>();
  for (const [k] of list) { touched.add(k); const p = P(k); for (const d of Object.values(SIDES)) touched.add(K(p[0]+d[0], p[1], p[2]+d[1])); }
  if (!raw) for (const k of touched) {
    const s = get(k); if (!s) continue;
    const p = P(k), nb = {};
    for (const [n, d] of Object.entries(SIDES)) nb[n] = get(K(p[0]+d[0], p[1], p[2]+d[1]));
    let c = mc.connect(s, nb);
    if (/chest$/.test(c) || c.includes('chest[')) { // пара сундуков: смотрим и пару партнёра, чтобы третий сундук не цеплялся
      c = mc.chestPair(c, nb);
      const pt = mc.parse(c).props.type;
      if (pt !== 'single') { const d = SIDES[{ left: { north:'east', east:'south', south:'west', west:'north' }, right: { north:'west', east:'north', south:'east', west:'south' } }[pt][mc.parse(c).props.facing]];
        const pk = K(p[0]+d[0], p[1], p[2]+d[1]), ps = get(pk); if (ps) { const want = mc.str(mc.parse(ps).name, { ...mc.parse(ps).props, type: pt === 'left' ? 'right' : 'left' }); if (want !== ps) { over.set(pk, want); touched.add(pk); } } }
    }
    if (c !== s) over.set(k, c);
  }
  const ch = [];
  for (const k of touched) { const b = world.get(k) || aimed(k) || null, a = get(k) || null; if (a !== b) ch.push([k, b, a]); } // куда блок летит — в истории он уже там
  steer = turns.length > 0; try { apply(ch); } finally { steer = false; }
  for (const r of turns) { r.f.key = r.key; r.f.to = r.to; world.delete(r.key); } // летят дальше — к новому месту (пока летят, клетка пустая)
  if (turns.length) dirty();
}
if ((import.meta as any).env?.DEV) { const g = globalThis as any; g.mfbEdit = { world, edit, undo, apply, red }; g.mfbSt = st; g.mfbBes = bes; } // для проверки в браузере (только npm run dev)

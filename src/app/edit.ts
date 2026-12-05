import './scene.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../engine/mc.ts';
import { World } from '../engine/world.ts';
import { st, store } from './state.ts';
import { dirty } from './chunks.ts';
import { ui } from '../ui/tools.ts';
import * as THREE from 'three';
import { scene, wake, gfx } from './scene.ts';
import { settle, type Move } from '../engine/gravity.ts';

// ─── ДАННЫЕ, ОТМЕНА ──────────────────────────────────────────────────────
// мир — куски 64×64 (world.ts): после правки пересобираются только задетые куски, куски вне кадра не рисуются
export const world = new World(); // "x,y,z" -> "minecraft:oak_stairs[facing=east,...]"
export const K = (x,y,z) => x+','+y+','+z;
export const P = k => k.split(',').map(Number);
 // rep — режим «Заменить» вместе с другими инструментами


export function saveBar() { store.set('mfb-hotbar', JSON.stringify(st.hotbar)); st.cur = st.hotbar[st.slot]; ui(); }
export function choose(n) { const i = st.hotbar.indexOf(n); if (i >= 0) st.slot = i; else st.hotbar[st.slot] = n; saveBar(); }


export function run(ch, back?) {
  land(); // падающие — сразу на место: история знает их уже лежащими
  for (const [k,b,a] of back ? [...ch].reverse() : ch) { const v = back ? b : a; v ? world.set(k, v) : world.delete(k); }
  dirty();
}
export function apply(ch) {
  if (!ch.length) return;
  let moves: Move[] = [];
  if (gfx.grav !== false) [ch, moves] = fall(ch); // песок, гравий… падают — тем же шагом отмены
  if (!ch.length) return;
  run(ch); st.hist.push(ch); if (st.hist.length > 300) st.hist.shift(); st.fut = [];
  animate(moves);
}
export function undo() { const c = st.hist.pop(); if (c) { run(c, true); st.fut.push(c); } }
export function redo() { const c = st.fut.pop(); if (c) { run(c); st.hist.push(c); } }

// ─── ФИЗИКА СЫПУЧИХ (engine/gravity.ts) ─────────────────────────────────
// правка ch ([ключ, было, стало]) + то, что после неё упало
function fall(ch: any[]): [any[], Move[]] {
  const after = new Map<string, string | null>(ch.map(([k, , a]) => [k, a]));
  const { set, moves } = settle((x, y, z) => { const k = K(x, y, z); return after.has(k) ? after.get(k) || undefined : world.at(x, y, z); }, [...after.keys()]);
  if (!set.size) return [ch, moves];
  const out = ch.map(([k, b, a]) => [k, b, set.has(k) ? set.get(k) : a]);
  for (const [k, v] of set) if (!after.has(k)) out.push([k, world.get(k) || null, v]);
  return [out.filter(([, b, a]) => (b || null) !== (a || null)), moves];
}
// падение видно: блок летит отдельной моделью с ускорением как в игре (0.04 за тик, сопротивление 0.98),
// в мир встаёт, когда долетел. Пока летит, клетка приземления пустая (в истории он уже лежит)
const flying: { key: string, state: string, obj: THREE.Object3D, y: number, to: number, v: number }[] = [];
let fallT = 0; const sent = new WeakSet<THREE.Texture>();
function animate(moves: Move[]) {
  if (!moves.length || moves.length > 400) return; // огромная кисть — без анимации
  for (const m of moves) {
    const tpl = mc.READY.get(m.state) as any; if (!tpl?.parts) continue;
    const obj = new THREE.Group(); for (const p of tpl.parts) { const t = (p.mat as any).map; if (t && !sent.has(t)) { t.needsUpdate = true; sent.add(t); } obj.add(new THREE.Mesh(p.geo, p.mat)); } // текстура модели в основной сцене ещё не была (куски — из массива текстур): загрузить
    obj.position.set(m.from[0], m.from[1], m.from[2]); scene.add(obj);
    const key = K(m.to[0], m.to[1], m.to[2]); world.delete(key);
    flying.push({ key, state: m.state, obj, y: m.from[1], to: m.to[1], v: 0 });
  }
  dirty(); if (!fallT) { fallT = performance.now(); requestAnimationFrame(step); }
}
function step(now: number) {
  const dt = Math.min(5, (now - fallT) / 50); fallT = now; // в тиках
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i]; f.v = (f.v + .04 * dt) * Math.pow(.98, dt); f.y -= f.v * dt;
    if (f.y <= f.to) { put(f); flying.splice(i, 1); } else f.obj.position.y = f.y;
  }
  wake(); if (flying.length) requestAnimationFrame(step); else { fallT = 0; dirty(); }
}
function put(f: typeof flying[number]) { scene.remove(f.obj); if (!world.get(f.key)) world.set(f.key, f.state); }
export function land() { if (!flying.length) return; for (const f of flying) put(f); flying.length = 0; dirty(); }

// list: [[key, state|null]] — плюс пересчёт соединений заборов/стен у соседей
export const SIDES = { north:[0,-1], south:[0,1], west:[-1,0], east:[1,0] };
export function edit(list: any[], raw?) { // raw — без пересчёта соединений (палочка отладки)
  land(); // падающие — на место до того, как смотреть на мир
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
  for (const k of touched) { const b = world.get(k) || null, a = get(k) || null; if (a !== b) ch.push([k, b, a]); }
  apply(ch);
}

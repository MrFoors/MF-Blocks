import './scene.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as mc from '../engine/mc.ts';
import { World } from '../engine/world.ts';
import { st, store } from './state.ts';
import { dirty } from './chunks.ts';
import { ui } from '../ui/tools.ts';
import { tk } from './scene.ts';

// ─── ДАННЫЕ, ОТМЕНА ──────────────────────────────────────────────────────
// мир — куски 64×64 (world.ts): после правки пересобираются только задетые куски, куски вне кадра не рисуются
export const world = new World(); // "x,y,z" -> "minecraft:oak_stairs[facing=east,...]"
export const K = (x,y,z) => x+','+y+','+z;
export const P = k => k.split(',').map(Number);
 // rep — режим «Заменить» вместе с другими инструментами


export function saveBar() { store.set('mfb-hotbar', JSON.stringify(st.hotbar)); st.cur = st.hotbar[st.slot]; ui(); }
export function choose(n) { const i = st.hotbar.indexOf(n); if (i >= 0) st.slot = i; else st.hotbar[st.slot] = n; saveBar(); }


export function run(ch, back?) {
  for (const [k,b,a] of back ? [...ch].reverse() : ch) { const v = back ? b : a; v ? world.set(k, v) : world.delete(k); }
  dirty();
}
export function apply(ch) { if (!ch.length) return; run(ch); st.hist.push(ch); if (st.hist.length > 300) st.hist.shift(); st.fut = []; }
export function undo() { const c = st.hist.pop(); if (c) { run(c, true); st.fut.push(c); tk.visible = false; } } // обводка подгонки устарела
export function redo() { const c = st.fut.pop(); if (c) { run(c); st.hist.push(c); tk.visible = false; } }

// list: [[key, state|null]] — плюс пересчёт соединений заборов/стен у соседей
export const SIDES = { north:[0,-1], south:[0,1], west:[-1,0], east:[1,0] };
export function edit(list: any[], raw?) { // raw — без пересчёта соединений (палочка отладки)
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

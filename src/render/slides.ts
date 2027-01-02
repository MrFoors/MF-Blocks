// Ход поршня (PistonHeadRenderer, PistonMovingBlockEntity): два тика блок едет, а не перескакивает.
// В мире он уже на новом месте; пока едет, в куске там пусто (chunks.ts, hollow), а сам он — отдельная модель. Столкновения и толчки считает ядро
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { parse, str } from '../core/world/blocks.ts';
import { D, type Dir } from '../core/world/block/block.ts';
import type { Fx } from '../server/protocol.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { biomeRGB, dirty, hollow, stale } from './chunks.ts';
import { meshes } from './ents.ts';
import { beat } from './prof.ts';
import { cam, frameHooks, scene, wake } from './scene.ts';

/** at — где встанет, from — откуда, v — куда едет; p — прогресс 0…1, −1 — ждёт, пока блок исчезнет из сетки на прежнем месте */
type Slide = { at: number[], from: number[], v: number[], state: string, obj: THREE.Group, /** короткая и длинная голова */ heads?: THREE.Object3D[], retract: boolean, p: number, /** ждём сетку не дольше */ until: number };
const slides = new Map<string, Slide>(), MOST = 400, FAR = 68; // getViewDistance
let queue: Extract<Fx, ['slide', ...unknown[]]>[] = [], asked = false;
export function slide(f: (typeof queue)[number]) { queue.push(f); if (!asked) { asked = true; queueMicrotask(() => begin()); } }

/** цвет травы и листвы — по биому, как у куска */
const tinted = new Map<string, THREE.Material>();
function paint(o: THREE.Object3D, x: number, y: number, z: number) {
  for (const m of o.children as THREE.Mesh[]) { const b = m.material as THREE.MeshLambertMaterial, kind = b.userData.kind; if (!kind) continue;
    const c = biomeRGB(kind, x, y, z), k = b.uuid + c[0] + c[1] + c[2]; let t = tinted.get(k) as THREE.MeshLambertMaterial | undefined; if (!t) { tinted.set(k, t = b.clone()); t.onBeforeCompile = b.onBeforeCompile; t.color.setRGB(c[0], c[1], c[2]); } m.material = t; }
}
const need = new Set<string>(), model = (s: string, at: number[]) => { const t = mc.READY.get(s); if (!t) { need.add(s); return null; } const o = meshes(t); paint(o, at[0], at[1], at[2]); return o; };
const redraw = (c: number[]) => { world.redraw(c[0], c[1], c[2]); dirty(); };
const gone = (k: string, s: Slide) => { s.obj.removeFromParent(); slides.delete(k); if (hollow.delete(k)) redraw(s.at); };

function begin(/** модели уже собирали */ again = false) {
  asked = false; const raw = queue, late: typeof queue = [], list = queue.map(([, x, y, z, dir, ext, source, state]) => { const at = [x, y, z], v = D[dir as Dir].map(n => ext ? n : -n); return { at, v, from: at.map((n, i) => n - v[i]), k: at.join(), dir, ext, source, state }; }); queue = [];
  const went = new Set(list.map(l => l.from.join()).filter(k => slides.has(k))); // приехал и тут же едет дальше: в сетке его нет — ждать нечего
  for (const k of [...went, ...list.map(l => l.k)]) { const s = slides.get(k); if (s) gone(k, s); }
  for (const [i, { at, v, from, k, dir, ext, source, state }] of list.entries()) {
    if (slides.size >= MOST || Math.hypot(at[0] - cam.position.x, at[1] - cam.position.y, at[2] - cam.position.z) > FAR || at[1] > st.cutY || !world.get(k)) continue; // ponytail: модель на блок; сотни едущих рядом — свести в общую сетку
    const obj = new THREE.Group(), s: Slide = { at, from, v, state, obj, retract: !ext, p: went.has(from.join()) ? 0 : -1, until: performance.now() + 150 };
    if (source) { // голова едет сама; основание при втягивании стоит, а голова заезжает в него
      const { name, props } = parse(state), type = ext ? props.type : name.endsWith('sticky_piston') ? 'sticky' : 'normal';
      const heads = ['true', 'false'].map(short => model(str('piston_head', { facing: dir, short, type }), at)), base = ext ? null : model(str(name, { ...props, extended: 'true' }), at);
      if (!heads[0] || !heads[1] || !ext && !base) { late.push(raw[i]); continue; } s.heads = heads as THREE.Object3D[]; obj.add(...s.heads); if (base) { base.position.set(at[0], at[1], at[2]); obj.add(base); }
    } else { const m = model(state, from); if (!m) { late.push(raw[i]); continue; } obj.add(m); s.heads = [m, m]; }
    slides.set(k, s); hollow.set(k, at); redraw(at); pose(s); scene.add(obj);
  }
  if (late.length && !again) Promise.all([...need].map(s => mc.template(s))).then(() => { queue.unshift(...late); begin(true); }).catch(mc.noteErr); need.clear(); // модель нужна впервые (короткая голова): собрать и поехать
  if (slides.size) wake();
}
function pose(s: Slide) {
  s.obj.visible = s.p >= 0; const p = Math.max(0, s.p), e = 1 - p, short = s.retract ? p >= .5 : p <= .5;
  for (const h of new Set(s.heads)) h.position.set(s.at[0] - s.v[0] * e, s.at[1] - s.v[1] * e, s.at[2] - s.v[2] * e);
  if (s.heads![0] !== s.heads![1]) { s.heads![0].visible = short; s.heads![1].visible = !short; }
}
let last = 0;
frameHooks.push(now => {
  const dt = st.paused ? 0 : Math.min(100, now - last) / (beat.ms * 2); last = now; if (!slides.size) return false;
  for (const [k, s] of slides) {
    const name = (q?: string | null) => q?.split('[')[0]; if (name(world.get(k)) !== name(s.state)) { gone(k, s); continue; } // сломали, поехал дальше
    const fresh = !stale(s.at[0], s.at[1], s.at[2]) && !stale(s.from[0], s.from[1], s.from[2]) || now > s.until;
    if (s.p < 0) { if (fresh) s.p = 0; } else if (s.p < 1) { s.p = Math.min(1, s.p + dt); if (s.p === 1) { hollow.delete(k); redraw(s.at); s.until = now + 5000; /* на занятом телефоне кусок вклеивается и секунды; модель стоит ровно там же, её не видно */ } } else if (fresh) { gone(k, s); continue; } // доехал: модель ждёт, пока блок появится в сетке, — без мигания
    pose(s);
  }
  return true;
});

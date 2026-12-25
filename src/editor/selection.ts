import './ruler.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { bes } from '../core/world/bes.ts';
import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import * as mc from '../core/assets/mc.ts';
import { st } from '../client/state.ts';
import { $, t } from '../client/text.ts';
import { cam, canvas, controls, mark, renderer, scene } from '../render/scene.ts';
import { K, P, apply, edit, world } from './edit.ts';
import { M4 } from '../render/chunks.ts';
import { aim, ray, typing } from '../client/input.ts';
import { TI, esc, setTool, toast, ui } from './tools.ts';
import { syncBrush } from '../client/ui/settings.ts';
import { g, list, pos } from '../client/ui/inventory.ts';
import { imgAction, imgEdit } from './images.ts';

// ─── ВЫДЕЛЕНИЕ, БУФЕР, ГОЛОГРАММА (как Axiom) ────────────────────────────
export let clip = null, holo = null;
// биомы буфера: точки [x, y, z, биом] относительно того же центра (по одной на клетку 4×4×4); null — не трогать биомы при вставке
export let clipBio: [number, number, number, string][] | null = null;
export const hooks: { exportSel?: () => void, /** панель инструмента «Структура» и её кнопки (editor/structures.ts) */ bar?: (ib: (a: string, icon: string, l: string, cls?: string) => string) => string, act?: (a: string) => boolean, /** нажали в мире */ at?: (x: number, z: number) => void } = {};
export const setClip = (c: any, bio: [number, number, number, string][] | null = null) => { clip = c; clipBio = bio?.length ? bio : null; };
export const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color:0x4fc3ff }));
selBox.visible = false; scene.add(selBox);
export const tc = new TransformControls(cam, renderer.domElement);
tc.setTranslationSnap(1); tc.setSize(1.4); scene.add(tc);
tc.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });
export const selRange = () => [st.sel.a.clone().min(st.sel.b), st.sel.a.clone().max(st.sel.b)];
export function showSel() {
  if (!st.sel?.b) { selBox.visible = false; return; }
  const [mn, mx] = selRange();
  selBox.position.copy(mn).add(mx).multiplyScalar(.5); selBox.scale.set(mx.x - mn.x + 1.04, mx.y - mn.y + 1.04, mx.z - mn.z + 1.04); selBox.visible = true;
}
// колёсико над гранью выделения: вверх — грань наружу, вниз — внутрь (раньше зума камеры)
canvas.addEventListener('wheel', e => {
  if (st.tool !== 'select' && st.tool !== 'exp' || !st.sel?.b || holo || e.shiftKey) return;
  const [mn, mx] = selRange();
  aim(e);
  const p = ray.ray.intersectBox(new THREE.Box3(mn.clone().subScalar(.5), mx.clone().addScalar(.5)), new THREE.Vector3());
  if (!p) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const d = -Math.sign(e.deltaY);
  let best = Infinity, ax = 'x', hi = true; // грань, ближе всего к точке попадания
  for (const a of ['x', 'y', 'z'] as const) for (const [isHi, v] of [[false, mn[a] - .5], [true, mx[a] + .5]] as const) {
    const dist = Math.abs(p[a] - v); if (dist < best) { best = dist; ax = a; hi = isHi; }
  }
  if (hi) mx[ax] = Math.max(mn[ax], mx[ax] + d); else mn[ax] = Math.min(mx[ax], mn[ax] - d);
  st.sel = { a: mn, b: mx }; showSel(); ui();
}, { capture: true, passive: false });
export function selKeys() {
  const [mn, mx] = selRange();
  return [...world.keysIn(mn.toArray(), mx.toArray())];
}
export function copySel() { // блоки относительно центра — чтобы вертеть вокруг середины
  const [mn, mx] = selRange(), c = mn.clone().add(mx).multiplyScalar(.5).round();
  clip = selKeys().map(k => { const p = P(k), d = bes.get(k); return d ? [p[0] - c.x, p[1] - c.y, p[2] - c.z, world.get(k), d] : [p[0] - c.x, p[1] - c.y, p[2] - c.z, world.get(k)]; }); // с предметами в контейнерах
  clipBio = null; // биомы — только если в мире они есть (иначе вставка не трогает биомы там, куда вставляешь)
  if (world.bio.size || world.bioDef !== 'plains') { clipBio = []; for (let y = mn.y; y <= mx.y; y += 4) for (let z = mn.z; z <= mx.z; z += 4) for (let x = mn.x; x <= mx.x; x += 4) {
    const px = Math.min(mx.x, x + 2), py = Math.min(mx.y, y + 2), pz = Math.min(mx.z, z + 2); clipBio.push([px - c.x, py - c.y, pz - c.z, world.biomeAt(px, py, pz)]); } }
  return c;
}
export const ghostMats = new Map();
export const ghostMat = m => { if (!ghostMats.has(m)) { const g = m.clone(); g.transparent = true; g.opacity = .55; g.depthWrite = false; ghostMats.set(m, g); } return ghostMats.get(m); };
export async function startHolo(pos) {
  endHolo(); if (!clip?.length) return;
  const g = new THREE.Group(), groups = new Map();
  g.position.copy(pos);
  for (const b of clip) { let l = groups.get(b[3]); if (!l) groups.set(b[3], l = []); l.push(b); }
  for (const [s, list] of groups) {
    const tpl = await mc.template(s);
    for (const part of tpl.parts) {
      const m = new THREE.InstancedMesh(part.geo, ghostMat(part.mat), list.length);
      list.forEach(([x, y, z], i) => m.setMatrixAt(i, M4.makeTranslation(x, y, z)));
      m.computeBoundingSphere(); g.add(m);
    }
  }
  scene.add(g); tc.attach(g); holo = { g };
  st.sel = null; showSel(); ui();
}
export function endHolo() {
  if (!holo) return;
  tc.detach(); scene.remove(holo.g); holo.g.traverse(o => o.isInstancedMesh && o.dispose()); holo = null; ui();
}
export function pasteHolo() {
  const k = ((Math.round(holo.g.rotation.y / (Math.PI / 2)) % 4) + 4) % 4, p = holo.g.position;
  const list = clip.map(([x, y, z, s, d]) => { let rx = x, rz = z; for (let i = 0; i < k; i++) [rx, rz] = [rz, -rx]; return [K(Math.round(p.x + rx), Math.round(p.y + y), Math.round(p.z + rz)), mc.rotate(s, k), d]; })
    .filter(([key]) => P(key)[1] >= world.min);
  // данные блоков — как в схеме: предметы встают вместе с контейнером, у вставленного без предметов старые пропадают
  const data = list.flatMap(([key, s, d]) => d ? [['b:' + key, JSON.stringify(d)]] : bes.has(key) && s ? [['b:' + key, null]] : []);
  edit([...list.map(([key, s]) => [key, s]), ...data], false, true); toast(t('pasted') + ' ' + list.length); // как Litematica: без обновлений — механизмы из схемы не срабатывают сами // голограмма остаётся — можно вставлять дальше, закрыть — ✕
  if (clipBio) { // биомы — следом (отдельный шаг истории): клетка 4×4×4 там, куда попала точка
    const seen = new Map<string, string>();
    for (const [x, y, z, b] of clipBio) { let rx = x, rz = z; for (let i = 0; i < k; i++) [rx, rz] = [rz, -rx]; const wy = Math.round(p.y + y); if (wy < 0) continue;
      seen.set((Math.round(p.x + rx) >> 2) + ',' + (wy >> 2) + ',' + (Math.round(p.z + rz) >> 2), b); }
    const ch = [...seen].map(([q, b]) => ['v:' + q, world.bio.get(q) ?? null, b === world.bioDef ? null : b]).filter(c => c[1] !== c[2]);
    if (ch.length) apply(ch as any);
  }
}
export function selAction(a) {
  if (a[0] === 'i' && imgAction(a) || hooks.act?.(a)) return;
  if (a === 'copy') startHolo(copySel());
  if (a === 'cut') { const c = copySel(); edit(selKeys().map(k => [k, null])); startHolo(c); }
  if (a === 'del') { edit(selKeys().map(k => [k, null])); st.sel = null; showSel(); }
  if (a === 'paste') startHolo(st.sel?.b ? selBox.position.clone().round() : controls.target.clone().round().setY(Math.max(0, Math.round(controls.target.y))));
  if (a === 'rotl') holo.g.rotation.y += Math.PI / 2;
  if (a === 'rotr') holo.g.rotation.y -= Math.PI / 2;
  if (a === 'put') pasteHolo();
  if (a === 'close') { endHolo(); st.sel = null; showSel(); mark.visible = false; }
  if (a === 'expok') hooks.exportSel?.(); // выбрать формат (client/ui/projects.ts)
  ui();
}
export const IMG_I = {
  move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
  rot: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
  size: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
  op: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  del: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  cut: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 16.5L18 4M16 16.5L6 4"/>',
  paste: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  rotl: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/>',
  rotr: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
};
export function selBar() {
  // правка картинки — капсула с иконками и короткими подписями (влезает и на узкий телефон), текущий режим подсвечен
  const ib = (a: string, icon: string, l: string, cls = '') => `<button data-a="${a}" class="${cls}"><svg viewBox="0 0 24 24">${icon}</svg><span>${esc(l)}</span></button>`;
  const own = hooks.bar?.(ib) ?? ''; // всегда: заодно прячет коробки структур, когда инструмент другой
  const html = imgEdit ? ib('imove', IMG_I.move, t('imgMove'), tc.mode === 'translate' ? 'on' : '') + ib('irot', IMG_I.rot, t('imgRot'), tc.mode === 'rotate' ? 'on' : '') + ib('isize', IMG_I.size, t('imgSize'), tc.mode === 'scale' ? 'on' : '')
      + ib('iop', IMG_I.op, Math.round(imgEdit.userData.img.op * 100) + '%') + ib('idel', IMG_I.del, t('del'), 'del') + ib('idone', IMG_I.ok, t('imgDone'), 'ok')
    : holo ? ib('rotl', IMG_I.rotl, '90°') + ib('rotr', IMG_I.rotr, '90°') + ib('put', IMG_I.paste, t('paste'), 'ok') + ib('close', IMG_I.x, t('close'))
    : st.tool === 'struct' ? own
    : st.tool === 'exp' && st.sel?.b ? ib('expok', IMG_I.ok, t('expGo'), 'ok') + ib('close', IMG_I.x, t('close'))
    : st.tool === 'select' && st.sel?.b ? ib('copy', IMG_I.copy, t('copy')) + ib('cut', IMG_I.cut, t('cutSel')) + ib('del', IMG_I.del, t('del'), 'del') + (clip ? ib('paste', IMG_I.paste, t('paste')) : '') + ib('close', IMG_I.x, t('close'))
    : st.tool === 'select' && clip ? ib('paste', IMG_I.paste, t('paste'), 'ok')
    : '';
  syncBrush(); // кисть: вместо капсулы — мини-полоса кисти
  $('selBar').innerHTML = html; $('selBar').hidden = !html; $('selBar').classList.add('img'); // все панели действий — одной капсулой с иконками
}
$('selBar').onclick = e => { const b = (e.target as HTMLInputElement).closest('button'); if (b) selAction(b.dataset.a); };
addEventListener('keydown', e => {
  if (typing(e) || !(e.ctrlKey || e.metaKey || e.key === 'Delete' || e.key === 'Enter')) return;
  if (e.code === 'KeyC' && st.sel?.b) selAction('copy');
  else if (e.code === 'KeyX' && st.sel?.b) selAction('cut');
  else if (e.code === 'KeyV' && clip) { setTool('select'); selAction('paste'); }
  else if (e.key === 'Delete' && st.sel?.b) selAction('del');
  else if (e.key === 'Enter' && holo) selAction('put');
});

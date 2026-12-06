import '../client/walk.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { dumpEnts, ents } from '../render/ents.ts';
import { bes, dumpBes } from '../core/world/bes.ts';
import * as THREE from 'three';
import { $, t } from '../client/text.ts';
import { store } from '../client/state.ts';
import { cam, controls, scene } from '../render/scene.ts';
import { world } from './edit.ts';
import { TI, closeTools, esc, menu, morph, toast, ui } from './tools.ts';
import { box, list } from '../client/ui/inventory.ts';
import { holo, tc } from './selection.ts';
import { dGet, dPut } from '../client/ui/projects.ts';

// ─── КАРТИНКИ-ОБРАЗЦЫ ────────────────────────────────────────────────────
// картинка с устройства или по ссылке встаёт в сцену плоскостью: двигать, крутить, размер, прозрачность. Блоки ставятся сквозь неё
export type Img = { id: string, src: string, pos: number[], rot: number[], s: number, op: number, ar: number }; // s — ширина в блоках, ar — высота/ширина
export let images: Img[] = [], imgEdit: THREE.Mesh | null = null, imgPrevS = 1;
export const imgGroup = new THREE.Group(); scene.add(imgGroup);
export const imgMeshes = () => imgGroup.children;
export const imgKey = (id: string) => 'https://mfb.local/img/' + id;
export function saveImages() { store.set('mfb-images', JSON.stringify(images.map(i => ({ ...i, src: i.src.startsWith('data:') || i.src.startsWith('cache:') ? 'cache:' + i.id : i.src })))); }
export function imgMesh(im: Img, el: HTMLImageElement) {
  const tex = new THREE.Texture(el); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true, opacity: im.op, depthWrite: im.op >= 1 }));
  m.position.fromArray(im.pos); m.rotation.fromArray(im.rot as any); m.scale.set(im.s, im.s * im.ar, 1); m.userData.img = im; imgGroup.add(m); return m;
}
export function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => { const el = new Image(); el.crossOrigin = 'anonymous'; el.onload = () => ok(el); el.onerror = no; el.src = src; });
}
export async function setImages(list: Img[]) {
  if (imgEdit) editImg(null); for (const m of [...imgMeshes()]) { imgGroup.remove(m); ((m as THREE.Mesh).material as any).map.dispose(); } images = [];
  for (const im of list) {
    let src = im.src; if (src.startsWith('cache:')) src = await dGet(imgKey(im.id)) || '';
    const it = { ...im, src: src || im.src }; images.push(it); // не загрузилась — не теряем, просто не видна
    const el = src && await loadImg(src).catch(() => null); if (el) imgMesh(it, el);
  }
  saveImages();
}
export async function addImage(src: string) {
  menu.hidden = true;
  let el = await loadImg(src).catch(() => null);
  if (!el && !src.startsWith('data:')) { const px = 'https://images.weserv.nl/?url=' + encodeURIComponent(src); el = await loadImg(px).catch(() => null); if (el) src = px; } // сайт не отдаёт — через посредника
  if (!el) return toast(t(/\.(png|jpe?g|webp|gif|bmp|svg|avif)(\?|#|$)/i.test(src) || src.startsWith('data:') ? 'imgFail' : 'imgPage'));
  const id = Date.now().toString(36), ar = el.naturalHeight / el.naturalWidth, s = 8, tg = controls.target;
  const im: Img = { id, src, ar, s, op: 1, pos: [tg.x, Math.max(tg.y, s * ar / 2 - .5), tg.z], rot: [0, Math.atan2(cam.position.x - tg.x, cam.position.z - tg.z), 0] }; // стоит на полу, лицом к камере
  if (src.startsWith('data:')) await dPut(imgKey(id), src);
  images.push(im); saveImages(); editImg(imgMesh(im, el)); toast(t('imgHint'));
}
export function editImg(m: THREE.Mesh | null) {
  imgEdit = m;
  if (m) { tc.attach(m); tc.setMode('translate'); tc.setTranslationSnap(null); tc.setRotationSnap(Math.PI / 12); imgPrevS = m.scale.x; }
  else if (!holo) { tc.detach(); tc.setTranslationSnap(1); tc.setRotationSnap(null); }
  ui();
}
// размер — с сохранением пропорций, сама картинка тянется за пальцем. Ручка гизмо каждый раз считает размер от начала растягивания
// (по одной оси, другая — как в начале): берём ту ось, что изменилась сильнее, тоже от начала. Раньше сравнивали с прошлым шагом —
// ширина и высота перебивали друг друга, картинка почти стояла, а после отпускания прыгала к размеру рамки
tc.addEventListener('mouseDown', () => { if (imgEdit && tc.object === imgEdit) imgPrevS = imgEdit.scale.x; });
tc.addEventListener('objectChange', () => { // запоминаем положение, поворот, размер
  const m = imgEdit; if (!m || tc.object !== m) return; const im = m.userData.img as Img;
  if (tc.mode === 'scale') { const kx = m.scale.x / imgPrevS, ky = m.scale.y / (imgPrevS * im.ar), k = Math.abs(kx - 1) >= Math.abs(ky - 1) ? kx : ky;
    const u = Math.max(.25, imgPrevS * Math.abs(k)); m.scale.set(u, u * im.ar, 1); im.s = u; }
  im.pos = m.position.toArray(); im.rot = [m.rotation.x, m.rotation.y, m.rotation.z]; saveImages();
});
export function imgAction(a: string) {
  const m = imgEdit; if (!m) return false; const im = m.userData.img as Img;
  if (a === 'imove') tc.setMode('translate');
  if (a === 'irot') tc.setMode('rotate');
  if (a === 'isize') tc.setMode('scale');
  if (a === 'iop') { im.op = im.op > .9 ? .6 : im.op > .5 ? .3 : 1; const mt = m.material as THREE.MeshBasicMaterial; mt.opacity = im.op; mt.depthWrite = im.op >= 1; saveImages(); }
  if (a === 'idel') { images = images.filter(i => i !== im); imgGroup.remove(m); (m.material as any).map.dispose(); saveImages(); editImg(null); return true; }
  if (a === 'idone') { editImg(null); return true; }
  ui(); return true;
}
export const pick = $('imgPick');
export function placePick(x: number, bottom: number) { pick.style.top = ''; pick.style.left = Math.max(8, Math.min(x, innerWidth - pick.offsetWidth - 8)) + 'px'; pick.style.bottom = bottom + 'px'; }
export function openPick(btn: HTMLElement) {
  pick.innerHTML = `<button data-p="url"><svg viewBox="0 0 24 24">${TI.link}</svg>${esc(t('imgPickUrl'))}</button><button data-p="file"><svg viewBox="0 0 24 24">${TI.folder}</svg>${esc(t('imgPickFile'))}</button>`;
  const r = btn.getBoundingClientRect(); pick.classList.remove('closing'); pick.classList.add('open');
  placePick(r.left, innerHeight - r.bottom); morph(pick, true, undefined, 0);             // растекается из кнопки «Картинка»
}
export function closePick(then?: () => void) { if (!pick.classList.contains('open')) return then?.(); pick.classList.replace('open', 'closing'); morph(pick, false, then); }
pick.onclick = e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]'); if (!b) return;
  if (b.dataset.p === 'file') { closePick(); closeTools(); $<HTMLInputElement>('imgFile').click(); } // сразу к файлам
  if (b.dataset.p === 'url') {                                    // окошко превращается в поле для ссылки — повыше, чтобы не закрыла клавиатура
    // «богатое» поле (contenteditable): клавиатура (Gboard) вставляет в него картинки из своего буфера — в обычное <input> не даёт
    pick.innerHTML = `<div id="imgUrl" contenteditable="true" inputmode="url" spellcheck="false" autocapitalize="off" data-ph="${esc(t('imgUrlHint'))}"></div><div class="two"><button data-p="clip">${esc(t('imgClip'))}</button><button data-p="add" class="p">${esc(t('imgAdd'))}</button></div>`;
    pick.style.bottom = ''; pick.style.top = 'calc(70px + env(safe-area-inset-top))'; pick.style.left = Math.max(8, (innerWidth - pick.offsetWidth) / 2) + 'px';
    morph(pick, true, undefined, .3); setTimeout(() => $('imgUrl').focus(), 250);
  }
  if (b.dataset.p === 'add') addFromPick();
  if (b.dataset.p === 'clip') { closePick(); closeTools(); addFromClipboard(); } // светло-серая кнопка рядом с «Добавить»
};
pick.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement).id === 'imgUrl') { e.preventDefault(); addFromPick(); } });
// картинка с клавиатуры: Chrome либо шлёт её файлом (beforeinput / paste — ловим ниже), либо вставляет <img> в поле — тогда берём из него
pick.addEventListener('beforeinput', (e: InputEvent) => {
  const f = [...(e.dataTransfer?.files || [])].find(x => x.type.startsWith('image/')); if (!f) return;
  e.preventDefault(); closePick(); closeTools(); addImageBlob(f);
});
pick.addEventListener('input', async e => {
  const box = e.target as HTMLElement; if (box.id !== 'imgUrl') return;
  const im = box.querySelector('img'); if (!im) return;
  const src = im.src; box.textContent = '';
  const blob = await fetch(src).then(r => r.blob()).catch(() => null);
  closePick(); closeTools(); if (blob?.type.startsWith('image/')) addImageBlob(blob); else addImage(src);
});
export function addFromPick() {
  let u = ($('imgUrl').textContent || '').trim();
  if (!u) { closePick(); closeTools(); return addFromClipboard(); } // поле пустое — берём картинку (или ссылку) из буфера
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  closePick(); closeTools(); addImage(u);
}
export const projData = () => JSON.stringify(images.length || ents.size || bes.size ? { w: world.dump(), img: images, e: dumpEnts(), ...(bes.size ? { b: dumpBes() } : {}) } : world.dump()); // проект: блоки + картинки + сущности + содержимое горшков
export async function addImageBlob(f: Blob) {
  const bmp = await createImageBitmap(f).catch(() => null); if (!bmp) return toast(t('imgFail'));
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); // до 1600 px — чтобы проект не раздувался
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  addImage(c.toDataURL(/png|gif|webp/.test(f.type) ? 'image/png' : 'image/jpeg', .9));
}
$<HTMLInputElement>('imgFile').onchange = e => { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (f) addImageBlob(f); };
// из буфера: скопировал фото (например, на Pinterest «Копировать изображение») — и вставил сюда
export async function addFromClipboard() {
  try {
    for (const it of await navigator.clipboard.read()) {
      const ty = it.types.find(x => x.startsWith('image/')); if (ty) return addImageBlob(await it.getType(ty));
      if (it.types.includes('text/plain')) { const u = (await (await it.getType('text/plain')).text()).trim(); if (/^https?:\/\/\S+$/i.test(u)) return addImage(u); }
    }
    toast(t('clipEmpty'));
  } catch { toast(t('clipDenied')); } // не дали доступ — подскажем запасной путь
}
addEventListener('paste', e => { // запасной путь: «Вставить» в поле ссылки (или Ctrl+V на ПК), если в буфере картинка
  const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/')); if (!f) return;
  e.preventDefault(); closePick(); closeTools(); addImageBlob(f);
});
try { setImages(JSON.parse(store.get('mfb-images') || '[]')); } catch {}

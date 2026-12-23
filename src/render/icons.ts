import '../client/input.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { version } from '../client/text.ts';

// ─── ИКОНКИ ──────────────────────────────────────────────────────────────
export const ir = new THREE.WebGLRenderer({ alpha:true, antialias:true, preserveDrawingBuffer:true }); ir.setSize(128, 128);
export const iscene = new THREE.Scene(); // свет иконок как в инвентаре игры: у блока (поворот 30°/225°) верх 1, левый бок 0.8, правый 0.6
iscene.add(new THREE.AmbientLight(0xffffff, .4 * Math.PI)); { const l = new THREE.DirectionalLight(0xffffff, .748 * Math.PI); l.position.set(-.1414, .307, .668); iscene.add(l); }
// камера — как в игре: смотрит спереди (вдоль -z), кадр — слот инвентаря от -0.5 до 0.5
export const icam = new THREE.OrthographicCamera(-.5, .5, .5, -.5, -10, 10); icam.position.set(0, 0, 5); icam.lookAt(0, 0, 0);
const BLOCK_GUI = mc.dispM({ rotation: [30, 225, 0], scale: [.625, .625, .625] });
export const icons = new Map(), ready = new Map(); export let iq: Promise<unknown> = Promise.resolve();
export const ICON_V = 19, iconKey = n => `https://mfb.local/icon/${version}/${ICON_V}/${mc.packId}/${encodeURIComponent(n)}`; // «light#15»: «#» в адресе — якорь, без кодирования все уровни делили одну иконку // ICON_V менять, когда меняется отрисовка иконок; свой ресурспак — свои иконки (ponytail: иконки старого пака остаются в кэше)
export function icon(n) {
  if (!icons.has(n)) icons.set(n, mc.cacheGet(iconKey(n)).then(hit => hit ? (ready.set(n, hit), hit) : drawIcon(n)));
  return icons.get(n);
}
// все иконки набора — одной записью в хранилище: ~1100 отдельных чтений на телефоне — секунды, одно — мгновенно
export async function loadIcons() {
  try { const m = JSON.parse(await mc.cacheGet(iconKey('*')) || '{}'); for (const n in m) if (m[n] && !ready.has(n)) { ready.set(n, m[n]); icons.set(n, Promise.resolve(m[n])); } } catch {}
}
export const saveIcons = () => mc.cachePut(iconKey('*'), JSON.stringify(Object.fromEntries([...ready].filter(([, u]) => u))));
export function drawIcon(n) {
  const src = mc.iconSource(n);
  // одна иконка зависла — пропускаем её через 15 с, остальные не ждут (иконки рисуются по очереди)
  return (iq = iq.then(() => mc.timed((async () => {
    const s = await src;
    if (s.flat) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(s.flat, 0, 0, s.flat.width, s.flat.width, 0, 0, 128, 128); return c.toDataURL(); }
    const g = new THREE.Group();
    for (const L of s.layers!) {
      const o = new THREE.Group(); for (const p of L.tpl.parts) o.add(new THREE.Mesh(p.geo, p.mat));
      if (L.slot === false) { // особая модель без выгрузки игры — примерно: как блок, вписать в слот
        o.applyMatrix4(BLOCK_GUI); const bb = new THREE.Box3().setFromObject(o), k = .8 / Math.max(...bb.getSize(new THREE.Vector3()).toArray(), .01);
        o.applyMatrix4(new THREE.Matrix4().makeScale(k, k, k)); o.applyMatrix4(new THREE.Matrix4().makeTranslation(...new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).negate().toArray()));
      } else { o.matrixAutoUpdate = false; o.matrix.copy(L.gui); }
      g.add(o);
    }
    if (ir.domElement.width !== 128 || ir.domElement.height !== 128) ir.setSize(128, 128); iscene.add(g); ir.render(iscene, icam); iscene.remove(g);
    return ir.domElement.toDataURL();
  })().catch(e => { mc.noteErr(e); return ''; }), 15000, () => mc.noteErr('icon ' + n)))).then(u => { u = u || ''; ready.set(n, u); if (!u) icons.delete(n); // не нарисовалась (зависла, ошибка) — в следующий раз попробуем снова, а не пустая навсегда
    if (u) mc.cachePut(iconKey(n), u); return u; });
}
// иконка в <img>: готовая — сразу, в этом же кадре; иначе слот пуст, пока рисуется (раньше висела старая)
export function setIcon(im, n) {
  n = n || ''; if (im.dataset.n === n && (!n || im.getAttribute('src'))) return; // уже стоит — не трогаем (прокрутка 60 раз в секунду)
  im.dataset.n = n; if (!n) return im.removeAttribute('src');
  if (ready.has(n)) im.src = ready.get(n); else { im.removeAttribute('src'); icon(n).then(u => { if (im.dataset.n === n) im.src = u; }); }
}

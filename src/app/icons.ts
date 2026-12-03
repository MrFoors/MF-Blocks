import './input.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import * as mc from '../engine/mc.ts';
import { version } from './text.ts';

// ─── ИКОНКИ ──────────────────────────────────────────────────────────────
export const ir = new THREE.WebGLRenderer({ alpha:true, antialias:true, preserveDrawingBuffer:true }); ir.setSize(128, 128);
export const iscene = new THREE.Scene(); // свет иконок как в инвентаре игры: верх 1, левый бок ~0.8, правый ~0.6
iscene.add(new THREE.AmbientLight(0xffffff, .43 * Math.PI)); { const l = new THREE.DirectionalLight(0xffffff, .66 * Math.PI); l.position.set(-.5, 1, -.3); iscene.add(l); }
export const icam = new THREE.OrthographicCamera(-.9, .9, .9, -.9, .1, 10); icam.position.set(-2, 1.7, -2); icam.lookAt(0, 0, 0);
export const icons = new Map(), ready = new Map(); export let iq: Promise<unknown> = Promise.resolve();
export const ICON_V = 9, iconKey = n => `https://mfb.local/icon/${version}/${ICON_V}/${mc.packId}/${n}`; // ICON_V менять, когда меняется отрисовка иконок; свой ресурспак — свои иконки (ponytail: иконки старого пака остаются в кэше)
export function icon(n) {
  if (!icons.has(n)) icons.set(n, mc.cacheGet(iconKey(n)).then(hit => hit ? (ready.set(n, hit), hit) : drawIcon(n)));
  return icons.get(n);
}
export function drawIcon(n) {
  const src = mc.iconSource(n);
  // одна иконка зависла — пропускаем её через 15 с, остальные не ждут (иконки рисуются по очереди)
  return (iq = iq.then(() => mc.timed((async () => {
    const s = await src;
    if (s.flat) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(s.flat, 0, 0, s.flat.width, s.flat.width, 0, 0, 128, 128); return c.toDataURL(); }
    const g = new THREE.Group(); for (const p of s.tpl.parts) g.add(new THREE.Mesh(p.geo, p.mat));
    iscene.add(g); ir.render(iscene, icam); iscene.remove(g);
    return ir.domElement.toDataURL();
  })().catch(e => { mc.noteErr(e); return ''; }), 15000, () => mc.noteErr('icon ' + n)))).then(u => { u = u || ''; ready.set(n, u); if (!u) icons.delete(n); // не нарисовалась (зависла, ошибка) — в следующий раз попробуем снова, а не пустая навсегда
    if (u) mc.cachePut(iconKey(n), u); return u; });
}

// Замер скорости: тап по счётчику FPS — сцена крутится вокруг точки обзора, по 4 с на каждый вариант графики, FPS каждого — в окне.
// Видно, что тормозит именно на этом телефоне: тени, чёткость экрана, трава и цветы или листва с вырезами. Им же — замер «до» и «после».
import * as THREE from 'three';
import { $, t } from '../client/text.ts';
import { bench, cam, controls, gfx, pr, renderer, resize, scene, shadowFloor } from './scene.ts';
import { applyShadows, chunkMeshes, setNoDecoTest } from './chunks.ts';

type Cfg = { k: string, shadow?: boolean, px1?: boolean, deco?: boolean, solidLeaves?: boolean, basic?: boolean, noFloor?: boolean };
const CFGS: Cfg[] = [{ k: 'bNow' }, { k: 'bNoShadow', shadow: true }, { k: 'bNoFloor', noFloor: true }, { k: 'bBasic', basic: true }, { k: 'bPx1', px1: true }, { k: 'bNoDeco', deco: true }, { k: 'bLeaves', solidLeaves: true },
  { k: 'bAll', shadow: true, px1: true, deco: true, solidLeaves: true }];
const frame = () => new Promise<number>(r => requestAnimationFrame(r));
function gpuName() { try { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch { return '?'; } }

export async function runBench() {
  if (bench.on) return; bench.on = true;
  const box = $('bench'); box.hidden = false; box.onclick = null;
  const shadow0 = gfx.shadow, pr0 = pr, rows: string[] = [];
  const cut = [...new Set([...chunkMeshes.values()].flat().filter(m => !(m as any).isInstancedMesh && (m.material as THREE.Material).alphaTest > 0).map(m => m.material as THREE.Material))];
  const type0 = renderer.shadowMap.type, hasDeco = [...chunkMeshes.values()].flat().some(m => m.userData.deco);
  const set = (c: Cfg) => {
    gfx.shadow = c.shadow ? 'off' : shadow0; applyShadows();
    if (c.noFloor) shadowFloor.visible = false; // тень на полу сцены: плоскость на весь экран, тень считается в каждой её точке
    const ty = c.basic ? THREE.BasicShadowMap : type0; // тень одной выборкой вместо сглаженной
    if (renderer.shadowMap.type !== ty) { renderer.shadowMap.type = ty; renderer.shadowMap.needsUpdate = true; scene.traverse(o => { const m = (o as any).material; if (m) for (const x of [].concat(m)) x.needsUpdate = true; }); }
    renderer.setPixelRatio(c.px1 ? 1 : pr0); resize();
    setNoDecoTest(!!c.deco);
    for (const m of cut) { const a = c.solidLeaves ? 0 : .5; if (m.alphaTest !== a) { m.alphaTest = a; m.needsUpdate = true; } }
  };
  const tgt = controls.target.clone(), off = cam.position.clone().sub(tgt), r = Math.hypot(off.x, off.z), a0 = Math.atan2(off.z, off.x), y = off.y;
  let ang = a0;
  try {
    let base = 0;
    for (const c of CFGS) {
      if (c.deco && !c.shadow && !hasDeco || c.solidLeaves && !c.shadow && !cut.length) continue; // в сцене нет травы / листвы — строка ничего не меняет
      box.textContent = t('bRun') + '\n' + rows.join('\n') + '\n▶ ' + t(c.k); set(c);
      const spin = async (ms: number) => { const t0 = performance.now(); let n = 0, worst = 0, last = t0;
        for (;;) { const now = await frame(); n++; worst = Math.max(worst, now - last); last = now;
          ang += .006; cam.position.set(tgt.x + Math.cos(ang) * r, tgt.y + y, tgt.z + Math.sin(ang) * r); cam.lookAt(tgt);
          if (now - t0 >= ms) return { fps: (n - 1) * 1000 / (now - t0), worst }; } };
      await spin(800); // прогрев: шейдеры, тени
      const m = await spin(4000);
      const f = Math.round(m.fps); if (c.k === 'bNow') base = f;
      rows.push(`${t(c.k)} — ${f} FPS` + (c.k === 'bNow' ? '' : ` (${f - base >= 0 ? '+' : ''}${f - base})`) + `, ⚡${Math.round(m.worst)} ${t('ms')}`);
    }
  } finally {
    set({ k: '' }); renderer.shadowMap.type = type0; gfx.shadow = shadow0; applyShadows(); renderer.setPixelRatio(pr0); resize(); setNoDecoTest(false);
    cam.position.copy(tgt).add(off); controls.update(); bench.on = false;
  }
  box.textContent = t('bDone') + '\n' + rows.join('\n') + '\n' + t('bHint') + '\n\n' + gpuName() + ' · ' + innerWidth + '×' + innerHeight + ' ×' + Math.round(pr0 * 100) / 100 + '\n' + t('bClose');
  box.onclick = () => { box.hidden = true; };
}
{ const f = $('fps'); Object.assign(f.style, { pointerEvents: 'auto', cursor: 'pointer' }); } // в сайте счётчик не нажимается (замер — только при разработке)
$('fps').addEventListener('click', () => { if (!bench.on && !document.body.classList.contains('walking')) runBench(); }); // в прогулке камерой управляет игрок

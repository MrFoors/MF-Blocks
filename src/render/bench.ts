// Замер скорости: тап по счётчику FPS — сцена крутится вокруг точки обзора, по 4 с на каждый вариант графики, FPS каждого — в окне.
// Видно, что тормозит именно на этом телефоне: тени, чёткость экрана, трава и цветы или листва с вырезами. Им же — замер «до» и «после».
import * as THREE from 'three';
import { genSpeed } from '../client/tiles.ts';
import { $, t } from '../client/text.ts';
import { bench, cam, controls, gfx, pr, renderer, resize, scene, shadowFloor } from './scene.ts';
import { applyShadows, built, chunkMeshes, dirty, dirtyAll, undone, queued, setLit, setNoDecoTest, tris } from './chunks.ts';
import { lightBox, lightTex } from './lightTex.ts';
import { Light } from '../core/world/light.ts';
import { lightEdits } from '../server/lightBench.ts';
import { world } from '../editor/edit.ts';
import { BLOCKS, DATA_VERSION, PALETTE } from '../core/world/blocks.ts';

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
  // картинка мира: все куски заново — сколько собираются (сборка идёт по кадрам, как обычно)
  box.textContent = t('bRun') + '\n' + rows.join('\n') + '\n▶ ' + t('bMesh');
  { const n = chunkMeshes.size, t0 = performance.now(); dirtyAll(); await frame(); while (queued || undone()) await frame();
    rows.push(`${t('bMesh')}: ${n} — ${Math.round(performance.now() - t0)} ${t('ms')}`); }
  // свет (docs/light.md): счёт всего мира, правки, сборка кусков и кадры — без света, свет объёмной картинкой, свет в вершинах. Мир не меняется
  try {
    box.textContent = t('bRun') + '\n' + rows.join('\n') + '\n▶ ' + t('bL_full');
    const l = new Light(world), all = async () => { built.ms = built.worst = built.n = 0; dirtyAll(); await frame(); while (queued || undone()) await frame(); };
    l.full(); const c0 = performance.now(); l.full(); const c1 = performance.now(), mb = l.pack() / 1048576; rows.push(`${t('bL_full')} — ${Math.round(c1 - c0)} ${t('ms')}, ${mb.toFixed(1)} ${t('bMB')}`);
    const spin = async (ms: number) => { const t0 = performance.now(); let n = 0; for (;;) { const now = await frame(); n++; ang += .006; cam.position.set(tgt.x + Math.cos(ang) * r, tgt.y + y, tgt.z + Math.sin(ang) * r); cam.lookAt(tgt); if (now - t0 >= ms) return (n - 1) * 1000 / (now - t0); } };
    bench.on = true; gfx.shadow = 'off'; // «Авто» гасит тени у большой картинки сама — варианты были бы не равны
    for (const k of ['bL_off', 'bL_tex', 'bL_soft']) { // без света; объёмной картинкой (lightTex.ts); в вершинах граней
      box.textContent = t('bRun') + '\n' + rows.join('\n') + '\n▶ ' + t(k); setLit(k === 'bL_soft' ? l : null); const g0 = performance.now(), gb = lightTex(k === 'bL_tex' ? l : null, world), g1 = performance.now();
      if (k !== 'bL_tex') await all(); const ms = k === 'bL_tex' ? g1 - g0 : built.ms, n = tris; await spin(800); const f = await spin(4000);
      rows.push(`${t(k)} — ${Math.round(ms)} ${t('ms')}${gb ? ', ' + (gb / 1048576).toFixed(1) + ' ' + t('bMB') : ''}, ▲${Math.round(n / 1000)}k, ${Math.round(f)} FPS`);
      if (k === 'bL_off') continue;
      for (const e of lightEdits(world, l)) { // факел посреди мира: счёт + картинка
        if (k === 'bL_tex') { const b0 = performance.now(); lightBox(l, e.at.map(v => v - 15), e.at.map(v => v + 15)); rows.push(`  ${t('bL_' + e.k)} — ${e.ms.toFixed(1)} + ${(performance.now() - b0).toFixed(1)} ${t('ms')}`); continue; }
        built.ms = built.worst = built.n = 0; for (const [ch, s] of e.cells) { world.touched.add(ch); world.touchedY.set(ch, s); } dirty(); await frame(); while (queued || undone()) await frame();
        rows.push(`  ${t('bL_' + e.k)} — ${e.ms.toFixed(1)} + ${built.ms.toFixed(0)} ${t('ms')}`);
      }
    }
    setLit(null); await all();
  } catch (e) { rows.push(t('bL_full') + ': ' + e); setLit(null); lightTex(null); dirtyAll(); } finally { bench.on = false; gfx.shadow = shadow0; applyShadows(); cam.position.copy(tgt).add(off); controls.update(); }
  // ядро (Э2): кисть, вода, редстоун — в своём потоке, на своём мире (проект не трогает)
  box.textContent = t('bRun') + '\n' + rows.join('\n') + '\n▶ ' + t('bCore');
  try {
    const w = new Worker(new URL('../server/benchWorker.ts', import.meta.url), { type: 'module' });
    const r: any = await new Promise(res => { w.onmessage = e => res(e.data); w.onerror = e => res({ error: String(e.message) }); w.postMessage({ blocks: BLOCKS, palette: PALETTE, dataVersion: DATA_VERSION }); });
    w.terminate();
    if (r.error) rows.push(t('bCore') + ': ' + r.error);
    else for (const x of r.rows) rows.push(`${t('bC_' + x.k)} — ${Math.round(x.per * 10) / 10} ${t('ms')}`);
  } catch (e) { rows.push(t('bCore') + ': ' + e); }
  // создание мира: чанков в секунду на 1, 2 и 4 потоках толщи
  for (const n of [1, 2, 4]) { box.textContent = t('bRun') + '\n' + rows.join('\n') + '\n▶ ' + t('bGen') + ` ×${n}`; try { rows.push(`${t('bGen')} ×${n} — ${(await genSpeed(n)).toFixed(1)} ${t('bChunks')}`); } catch (e) { rows.push(t('bGen') + ': ' + e); break; } }
  box.textContent = t('bDone') + '\n' + rows.join('\n') + '\n' + t('bHint') + '\n\n' + gpuName() + ' · ' + innerWidth + '×' + innerHeight + ' ×' + Math.round(pr0 * 100) / 100 + '\n' + t('bClose');
  box.onclick = () => { box.hidden = true; };
}
{ const f = $('fps'); Object.assign(f.style, { pointerEvents: 'auto', cursor: 'pointer' }); } // в сайте счётчик не нажимается (замер — только при разработке)
$('fps').addEventListener('click', () => { if (!bench.on && !document.body.classList.contains('walking')) runBench(); }); // в прогулке камерой управляет игрок

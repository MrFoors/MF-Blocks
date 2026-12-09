import './templates.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import { took } from '../render/prof.ts';
import * as mc from '../core/assets/mc.ts';
import { CH, ckXZ, ck } from '../core/world/world.ts';
import { pathsOf } from '../formats/anvil.ts';
import { st } from '../client/state.ts';
import { t } from '../client/text.ts';
import { cam, controls, gfx } from '../render/scene.ts';
import { chunkCore, dropCore, world } from './edit.ts';
import { dirty } from '../render/chunks.ts';
import { replaceWorld, saveWorld } from '../client/save.ts';
import { toast } from './tools.ts';
import { setProj } from '../client/ui/projects.ts';
import { walker } from '../client/walk.ts';
import { bes } from '../core/world/bes.ts';
import { beData } from '../client/ui/projects.ts';
/** данные блоков куска (предметы, книги) — из файла мира: при выгрузке куска уходят и они (снова придут с куском) */
const chunkOf = (k: string) => { const [x, , z] = k.split(',').map(Number); return ck(Math.floor(x / CH), Math.floor(z / CH)); };
function dropBes(k: number) { for (const key of [...bes.keys()]) if (chunkOf(key) === k) bes.delete(key); }

// ─── МИР ЦЕЛИКОМ ─────────────────────────────────────────────────────────
// Мир Minecraft открыт весь, а в памяти — только куски 64×64 вокруг камеры (как дальность прорисовки в игре).
// Координаты x/z — как в игре, y — от «Снизу Y». Правленые куски не выгружаются и сохраняются (st.stream.edited);
// после перезапуска они на месте — открой тот же мир снова, и подгрузка продолжится вокруг них.
let worker: Worker | null = null, inflight = 0, errShown = false;
const tries = new Map<number, number>(); // кусок не прочитался — ещё пара попыток
const loaded = new Set<number>(), canon = new Map<string, string>();
const norm = (s: string) => { if (!s) return ''; let r = canon.get(s); if (r == null) { const p = mc.parse(s); canon.set(s, r = mc.BLOCKS[p.name] ? mc.str(p.name, p.props) : ''); } return r; };

export async function openStream(files: File[], name: string, y0: number, spawn: number[]) {
  const same = st.stream && st.stream.name === name && st.stream.y0 === y0; // тот же мир — правки остаются
  if (!same) { replaceWorld({ pal: [''], c: [] }); setProj(null); st.stream = { name, y0, edited: [] }; }
  worker?.terminate(); loaded.clear(); inflight = 0; tries.clear(); errShown = false;
  for (const k of [...world.chunks.keys(), ...st.stream.edited]) loaded.add(k); // правленые — свои (даже если там всё сломано), из файла поверх не грузим
  worker = new Worker(new URL('../formats/streamWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = e => {
    const m = e.data;
    if (m.type === 'open') { // нет регионов — сказать; точка появления вне сгенерированного — к ближайшему региону
      if (!m.regs.length) return toast(t('mapEmpty'));
      const p = controls.target, rk = (v: number) => Math.floor(v / 512);
      if (!same && !m.regs.includes(rk(p.x) + ',' + rk(p.z))) {
        const [rx, rz] = m.regs.map((r: string) => r.split(',').map(Number)).sort((a: number[], b: number[]) => Math.hypot(a[0] - rk(p.x), a[1] - rk(p.z)) - Math.hypot(b[0] - rk(p.x), b[1] - rk(p.z)))[0];
        const d = { x: rx * 512 + 256 - p.x, y: 0, z: rz * 512 + 256 - p.z } as any; p.add(d); cam.position.add(d); controls.update();
      }
      return;
    }
    if (m.type !== 'chunk') return;
    inflight--;
    if (m.error) { console.error(m.error); const n = (tries.get(m.k) || 0) + 1; tries.set(m.k, n); if (n < 3) loaded.delete(m.k); else if (!errShown) { errShown = true; toast(t('streamErr') + ' ' + m.error.slice(0, 80)); } return; }
    if (!st.stream || st.stream.edited.includes(m.k) || world.unsaved.has(m.k)) return;
    if (m.data) { const t0 = performance.now(), pal = m.pal.map(norm), b = (m.bes || []).map(([k, v]: [string, any]) => [k, beData(v)]); dropBes(m.k); for (const [k, v] of b) bes.set(k, v);
      world.putChunk(pal, m.data); if (m.bio?.length) world.addBiomes(m.bio); chunkCore(pal, m.data, b); took('поток', t0); dirty(); } // и ядру — правки в этом куске считает оно
  };
  worker.onerror = e => { console.error(e); toast(t('bad')); };
  worker.postMessage({ type: 'open', files, paths: pathsOf(files) });
  if (!same) { controls.target.set(spawn[0], Math.max(0, spawn[1] - y0), spawn[2]); cam.position.copy(controls.target).add({ x: 24, y: 28, z: 24 } as any); controls.update(); }
  saveWorld(); toast(t('streamOn'));
}
export function stopStream() { worker?.terminate(); worker = null; loaded.clear(); inflight = 0; }

// раз в 0,2 с: что далеко и не правлено — из памяти; ближайший недостающий кусок — запросить (не больше двух сразу)
setInterval(() => {
  const s = st.stream; if (!s && worker) stopStream(); // открыли другой мир/проект — поток и его регионы больше не нужны
  if (!s || !worker) return;
  const p = walker ? cam.position : controls.target, R = gfx.dist || 160;
  const dist = (k: number) => { const [cx, cz] = ckXZ(k), x0 = cx * CH, z0 = cz * CH; return Math.hypot(Math.max(x0 - p.x, 0, p.x - x0 - CH), Math.max(z0 - p.z, 0, p.z - z0 - CH)); };
  for (const k of loaded) if (dist(k) > R + 96 && !s.edited.includes(k) && !world.unsaved.has(k)) { loaded.delete(k); if (world.chunks.has(k)) { world.dropChunk(k); dropBes(k); dropCore(k); dirty(); } }
  if (inflight >= 2) return;
  let best = -1, bd = Infinity;
  for (let cx = Math.floor((p.x - R) / CH); cx <= Math.floor((p.x + R) / CH); cx++) for (let cz = Math.floor((p.z - R) / CH); cz <= Math.floor((p.z + R) / CH); cz++) {
    const k = ck(cx, cz); if (loaded.has(k)) continue; const d = dist(k); if (d <= R && d < bd) { bd = d; best = k; }
  }
  if (best < 0) return;
  loaded.add(best); inflight++; const [cx, cz] = ckXZ(best);
  worker.postMessage({ type: 'chunk', k: best, cx, cz, y0: s.y0 });
}, 200);


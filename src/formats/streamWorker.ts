// подгрузка мира Minecraft кусками 64×64 вокруг камеры: файлы мира открыты здесь, регионы держим в памяти (несколько последних)
import { loadArea, openWorld, type Src } from './anvil.ts';
import { ck, CH, World } from '../core/world/world.ts';
let src: Src | null = null, ready: Promise<unknown> = Promise.resolve(); const cache = new Map<string, Uint8Array | null>();
onmessage = async (e: MessageEvent) => {
  const m = e.data;
  // файлы мира открываются не мгновенно (большая папка, .zip) — запросы кусков ждут, а не падают, пока мира ещё нет
  if (m.type === 'open') { cache.clear(); ready = openWorld(m.files, m.paths).then(s => { src = s; postMessage({ type: 'open', regs: [...s.regions.keys()] }); }); return; }
  try {
    await ready;
    const w = new World(), x0 = m.cx * CH, z0 = m.cz * CH, bes = new Map();
    await loadArea(src, { x0, z0, x1: x0 + CH - 1, z1: z0 + CH - 1, y0: m.y0, abs: true }, cache, w, bes);
    postMessage({ type: 'chunk', k: m.k, pal: w.pal, data: w.chunkData(ck(m.cx, m.cz)) || null, bio: [...w.bio], bes: [...bes] }); // и биомы, и данные блоков куска
  } catch (err) { postMessage({ type: 'chunk', k: m.k, pal: [''], data: null, error: String(err?.message || err) }); }
};

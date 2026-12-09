// мир Minecraft → участок для редактора, в отдельном потоке (мини-игра на экране загрузки не подвисает)
import { loadArea, openWorld } from './anvil.ts';
onmessage = async (e: MessageEvent) => {
  try { const { files, paths, area } = e.data, bes = new Map(); postMessage({ dump: (await loadArea(await openWorld(files, paths), area, undefined, undefined, bes)).dump(), bes: [...bes] }); } // и предметы в контейнерах
  catch (err) { postMessage({ error: String(err?.message || err) }); }
};

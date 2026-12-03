// мир Minecraft → участок для редактора, в отдельном потоке (мини-игра на экране загрузки не подвисает)
import { loadArea, openWorld } from './anvil.ts';
onmessage = async (e: MessageEvent) => {
  try { const { files, area } = e.data; postMessage({ dump: (await loadArea(await openWorld(files), area)).dump() }); }
  catch (err) { postMessage({ error: String(err?.message || err) }); }
};

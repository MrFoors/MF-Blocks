// Замер ядра на телефоне — в своём потоке (не мешает ядру проекта): данные игры (блоки) приходят от страницы, ответ — строки замера
import { setBlocks } from '../core/world/blocks.ts';
import { coreBench } from './bench.ts';

self.onmessage = (e: MessageEvent) => {
  const { blocks, palette, dataVersion } = e.data || {};
  if (blocks) setBlocks(blocks, palette || [], dataVersion || 0);
  try { (self as any).postMessage({ rows: coreBench() }); } catch (err) { (self as any).postMessage({ error: String((err as any)?.message || err) }); }
};

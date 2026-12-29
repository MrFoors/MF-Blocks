// Ядро в фоновом потоке браузера (Web Worker): мир, правила игры и тики считаются здесь, рядом с картинкой, а не вместо неё.
// Данные игры (свойства блоков, формы моделей, размеры картин) присылает клиент сообщением assets — до действий, которым они нужны.
import { Core } from './core.ts';
import { makeEnv, type Shape } from './env.ts';
import { setBlocks } from '../core/world/blocks.ts';
import { setModels } from '../core/world/shapes.ts';
import type { Variant } from '../core/world/entities.ts';
import type { Action } from './protocol.ts';

const shapes = new Map<string, Shape>(); let variants = new Map<string, Variant>();
setModels(s => shapes.get(s)); // опора, соединения — по тем же формам
import { BIOMES } from '../core/world/biomes.ts';
/** прямой путь к потоку записи (client/storeWorker.ts) */ let disk: MessagePort | null = null;
const core = new Core(makeEnv(s => shapes.get(s), () => shapes, () => variants), e => { if (e.t === 'liveText' && e.to) disk?.postMessage([0, e.to[0], `{"live":${e.text},${e.to[1]}`]); else (self as any).postMessage(e, e.t === 'light' ? [e.bytes.buffer] : []); });
(self as any).onmessage = (m: { data: Action | MessagePort }) => {
  if (m.data instanceof MessagePort) { disk = m.data; return; }
  const a = m.data;
  if (a.t === 'assets') {
    if (a.blocks) setBlocks(a.blocks as any, a.palette || [], a.dataVersion || 0);
    if (a.variants) variants = new Map(a.variants.map(v => [v.id, v]));
    for (const [s, boxes, full] of a.shapes || []) shapes.set(s, { boxes, full });
    if (a.biomes) { BIOMES.clear(); for (const [k, v] of a.biomes) BIOMES.set(k, v); core.handle({ t: 'rules', rules: core.rules }); } // биомы пришли — проверить, пойдут ли лёд и снег
    return;
  }
  try { core.handle(a); } catch (e: any) { console.error(e); (self as any).postMessage({ t: 'error', msg: String(e?.message || e) + ' — ' + String(e?.stack || '').split('\n').slice(1, 3).map((l: string) => l.trim()).join(' / ') }); } // ошибка ядра — не молча
};

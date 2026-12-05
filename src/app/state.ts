import { fixBrush, type Brush } from '../engine/brush.ts';
// Общее состояние, которое меняют из разных файлов (импортированную let-переменную снаружи не перезаписать).
// localStorage может быть недоступен (приватный режим) — тогда просто не помним
export const store = { get(k){ try { return localStorage.getItem(k); } catch { return null; } }, set(k,v){ try { localStorage.setItem(k,v); } catch {} } };
const nav = (navigator.language || 'en').slice(0, 2);
export const st = {
  tkRefresh: null as null | (() => void), // перерисовать обводку подгонки (app/input.ts)
  stream: null as null | { name: string, y0: number, edited: number[] }, // открыт весь мир Minecraft (modes/stream.ts)
  rebuilt: false, // была пересборка в эту секунду (для авто-чёткости)
  lang: store.get('mfb-lang') || (nav === 'uk' ? 'uk' : nav === 'ru' ? 'ru' : 'en'),
  hist: [],
  fut: [],
  tool: 'brush',
  cutY: Infinity,
  rep: false,
  hotbar: (() => { try { const h = JSON.parse(store.get('mfb-hotbar')); if (h?.length === 9) return h; if (h?.length === 8) return [...h, '']; } catch {} return ['stone_bricks','oak_planks','oak_log','glass','oak_stairs','oak_slab','oak_fence','torch','lantern']; })(),
  slot: 0,
  cur: '' as string,
  recent: (() => { try { return JSON.parse(store.get('mfb-recent')) || []; } catch { return []; } })(),
  allDirty: true,
  down: null,
  dark: store.get('mfb-theme') !== 'light',
  ruler: null,
  sel: null,
  brush: (() => { try { return fixBrush(JSON.parse(store.get('mfb-brush'))); } catch { return fixBrush(null); } })() as Brush, // текущая кисть (копия, её крутят в настройках кисти)
};
st.cur = st.hotbar[0];

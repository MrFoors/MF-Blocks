// Карты: где лежат и кто их меняет. Картинку рисует ядро (core/world/charts.ts), пока карта в руке; хранится она здесь — одна на все миры, как инвентарь
// (номер карты — в предмете). ponytail: в файл проекта карты не попадают; в редакторе все проекты — один мир
import * as mc from '../core/assets/mc.ts';
import { flagAt, fresh, locked, marks, scaled, type Chart } from '../core/world/charts.ts';
import { atlas } from '../core/world/specials.ts';
import type { It } from '../core/player/inventory.ts';
import { coreHooks, sendChart } from '../editor/edit.ts';
import { ents } from '../render/ents.ts';
import { chartOf, view } from '../render/item/chart.ts';
import { wake } from '../render/scene.ts';
import { own, pinv } from './inv.ts';
import { DIM, SOLO, store } from './state.ts';
import { dGet, dPut } from './ui/projects.ts';

type Rec = { m: Chart, ver: number };
const all = new Map<number, Rec | null>(), asked = new Set<number>(), late = new Set<number>(), url = (id: number) => 'https://mfb.local/map/' + id;
/** в каком мире и измерении карта начата */ const here = () => (SOLO?.id ?? 'editor') + (DIM === 'overworld' ? '' : '/' + DIM); export const ID = 'minecraft:map_id', AIMS = 'minecraft:map_decorations', POST = 'minecraft:map_post_processing';
const pack = (m: Chart) => { let s = ''; for (let i = 0; i < m.c.length; i += 8192) s += String.fromCharCode(...m.c.subarray(i, i + 8192)); return JSON.stringify({ ...m, c: btoa(s) }); };
const unpack = (s: string): Chart => { const m = JSON.parse(s); return { ...m, c: Uint8Array.from(atob(m.c), c => c.charCodeAt(0)) }; };
/** карта по номеру: null — нет такой, undefined — читается */
export function chart(id: number): Chart | null | undefined {
  const r = all.get(id); if (r !== undefined) return r && r.m;
  if (!asked.has(id)) { asked.add(id); dGet(url(id)).then(s => s ? { m: unpack(s), ver: 0 } : null).catch(() => null).then(r => { if (!all.has(id)) all.set(id, r); wake(); own.ui(); }); } return undefined;
}
let timer: ReturnType<typeof setTimeout> | undefined;
/** записать изменившееся: не чаще раза в 5 с и при уходе */
function save() { clearTimeout(timer); timer = undefined; for (const id of late) { const r = all.get(id); late.delete(id); if (r) dPut(url(id), pack(r.m)).then(ok => { if (!ok) late.add(id); }); } }
const soon = (id: number) => { late.add(id); timer ??= setTimeout(save, 5000); };
addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => document.hidden && save());
/** новая карта: номер */
export function add(m: Chart): number { const id = +(store.get('mfb-maps') || 0); store.set('mfb-maps', String(id + 1)); all.set(id, { m: { ...m, world: m.world ?? here() }, ver: 0 }); soon(id); return id; }

coreHooks.chart = e => { const r = all.get(e.id); if (!r) return; e.at.forEach((i, k) => { r.m.c[i] = e.v[k]; }); if (e.at.length) r.ver++; if (e.flags) r.m.flags = e.flags; soon(e.id); wake(); };
/** игрок прогулки: x, z — координаты игры; ставит client/item/map.ts */
export const holder: { at: { x: number, z: number, yaw: number } | null } = { at: null };
const has = (id: number) => pinv.items.some(it => (it?.components as any)?.[ID] === id);
view.of = id => {
  if (chart(id) === undefined) return undefined; const r = all.get(id); if (!r) return null; const frames = []; for (const e of ents.values()) if (e.item && chartOf(e.item) === id) frames.push(e);
  return { m: r.m, ver: r.ver, marks: marks(r.m, holder.at && r.m.world === here() && has(id) ? holder.at : null, r.m.aims, frames, r.m.world?.endsWith('/the_nether') ? performance.now() / 50 : undefined) };
};
mc.chartInfo.of = chart; atlas.scale = id => chart(id)?.k ?? null;

/** привести карты инвентаря в порядок: увеличенная и запертая — новая карта (MapItem.onCraftedPostProcess), карта сокровищ — своя картинка. true — что-то поменялось */
export function tidy(): boolean {
  let any = false; const l = pinv.items;
  for (let i = 0; i < l.length; i++) {
    const c = l[i]?.components as Record<string, any> | undefined; if (c?.[ID] === undefined) continue; const m = chart(c[ID]), aim = c[AIMS]?.['+'], { [POST]: post, ...rest } = c; if (m === undefined) continue;
    if (post) { if (m) rest[ID] = add(post === 'lock' ? locked(m) : scaled(m)); }
    // ponytail: масштаб 1:2, как у карт из корабля и руин; очертаний берегов (renderBiomePreviewMap) нет — рисуется по мере обхода
    else if (aim && !(m?.far && m.aims?.['+'].x === aim.x && m.aims['+'].z === aim.z)) rest[ID] = add(fresh(aim.x, aim.z, 1, { far: true, aims: c[AIMS] }));
    else continue; l[i] = { ...l[i]!, components: rest }; any = true;
  }
  return any;
}
const live = new Set<number>();
/** какие карты в руках: сказать ядру, что рисовать (только начатые в этом мире и не запертые) */
export function hands(ids: (number | null)[]) {
  ids = ids.filter(id => id !== null && (!live.has(id) || chart(id)?.world === here())); // ушёл в другое измерение с картой в руке
  for (const id of live) if (!ids.includes(id)) { live.delete(id); sendChart(id); }
  for (const id of ids) { if (id === null || live.has(id)) continue; const m = chart(id); if (!m || m.lock || m.world !== here()) continue; live.add(id); sendChart(id, m); }
}
export { flagAt };
export const idOf = (it: It | null | undefined): number | null => (it?.components as any)?.[ID] ?? null;

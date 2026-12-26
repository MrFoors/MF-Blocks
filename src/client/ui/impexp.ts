// ─── ИМПОРТ И ЭКСПОРТ (инструменты) ──────────────────────────────────────
// Импорт: выбрал файл (.schem, .litematic, .nbt, .schematic) — постройка встаёт голограммой: двигаешь, крутишь, «Вставить».
// Экспорт: выделяешь (первая и вторая точка; ПК — колёсико по грани, телефон — зажать блок: выделение дотягивается до него),
// галочка — выбор формата — файл (formats/export.ts)
import * as mc from '../../core/assets/mc.ts';
import { $, t } from '../text.ts';
import { st } from '../state.ts';
import { controls } from '../../render/scene.ts';
import { P, world } from '../../editor/edit.ts';
import { dumpEnts, ents, vmap } from '../../render/ents.ts';
import { bes, isPot, type BlockData } from '../../core/world/bes.ts';
import { cells, tag, toNBT } from '../../core/world/entities.ts';
import { bannerNBT } from '../../core/world/banner.ts';
import { signNBT } from '../../core/world/sign.ts';
import { exportAs, EXT, FORMATS, GZ, type B, type Fmt } from '../../formats/export.ts';
import { BE_NUMS } from '../../formats/nbt.ts';
import { nestNBT } from '../../core/world/block/entity/spawner.ts';
import { trialNBT } from '../../core/world/block/entity/trial.ts';
import { esc, setTool, toast } from '../../editor/tools.ts';
import { hooks, selKeys, selRange, setClip, startHolo } from '../../editor/selection.ts';
import { readSchem } from './projects.ts';

$('file').onchange = async e => {
  const f = (e.target as HTMLInputElement).files![0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try {
    const { list, bio } = await readSchem(f); if (!list.length) return toast(t('bad'));
    setTool('select'); setClip(list, bio); // [x, y, z, состояние] относительно середины снизу — как буфер «Копировать»
    const tg = controls.target; await startHolo(tg.clone().round().setY(Math.max(0, Math.round(tg.y))));
    toast(t('loaded') + list.length + ' — ' + t('impPut'));
  } catch (err) { console.error(err); toast(t('bad')); }
};

// выбор формата — окошко со списком (название, для чего)
const pick = document.createElement('div'); pick.id = 'fmtPick'; pick.hidden = true; document.body.append(pick);
const FMT_T: Record<Fmt, string> = { schem3: 'fSchem3', schem2: 'fSchem2', litematic: 'fLit', nbt: 'fNbt', schematic: 'fLegacy', mcfunction: 'fFunc' };
hooks.exportSel = () => {
  if (!st.sel?.b) return;
  pick.innerHTML = `<b>${esc(t('expFmt'))}</b>` + FORMATS.map(f => `<button data-f="${f}"><span>${EXT[f]}${f === 'schem2' ? ' v2' : f === 'schem3' ? ' v3' : ''}</span><small>${esc(t(FMT_T[f]))}</small></button>`).join('')
    + `<button data-f="" class="x">${esc(t('close'))}</button>`;
  pick.hidden = false;
};
pick.onclick = e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; pick.hidden = true; if (b.dataset.f) exportSel(b.dataset.f as Fmt); };
// содержимое горшка → поля блок-сущности (ItemStack: id, count, компоненты варианта)
// предметы контейнера → Items: [{ Slot (byte), id, count, components }] — как в игре
const beNBT = (d?: BlockData) => { if (!d) return undefined;
  if (!isPot(d)) { const dis = (d as { disabled_slots?: number[] }).disabled_slots, o: any = {};
    if (d.Items?.length) o.Items = [9, [10, d.Items.map(i => ({ Slot: [1, i.Slot], id: [8, i.id], count: [3, i.count], ...(i.components ? { components: tag(i.components) } : {}) }))]];
    if (dis?.length) o.disabled_slots = [11, dis]; // крафтер: отключённые слоты
    const r = d as Record<string, any>, item = (i: any) => [10, { id: [8, i.id], count: [3, i.count ?? 1], ...(i.components ? { components: tag(i.components) } : {}) }];
    if (r.Book) o.Book = item(r.Book); if (r.RecordItem) o.RecordItem = item(r.RecordItem); // кафедра, проигрыватель
    const typed = (v: any): any => ({ ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? [8, x] : Array.isArray(x) ? [11, x] : typeof x === 'object' && x ? [10, typed(x)] : [k === 'Health' ? 5 : 3, x]])) });
    if (r.bees) o.bees = [9, [10, r.bees.map(typed)]]; if (r.flower_pos) o.flower_pos = [11, r.flower_pos]; // улей с пчёлами
    for (const f of ['primary_effect', 'secondary_effect']) if (r[f]) o[f] = [8, r[f]]; // маяк
    Object.assign(o, nestNBT(r, tag)); // рассадник
    Object.assign(o, trialNBT(r, tag)); // рассадник испытаний, хранилище
    Object.assign(o, signNBT(r, tag)); // табличка
    Object.assign(o, bannerNBT(r, tag)); // флаг
    for (const f of BE_NUMS) if (typeof r[f] === 'number') o[f] = f === 'speed_multiplier' ? [5, r[f]] : f === 'ticks_since_song_started' ? [4, BigInt(r[f])] : [3, r[f]];
    return Object.keys(o).length ? o : undefined; }
  const c = mc.compOf(d.item); return { item: [10, { id: [8, 'minecraft:' + mc.baseOf(d.item)], count: [3, d.count], ...(c ? { components: tag(c) } : {}) }] }; };
async function exportSel(f: Fmt) {
  const [mn, mx] = selRange(), keys = selKeys(); if (!keys.length) return toast(t('expEmpty'));
  const blocks = keys.map(k => { const [x, y, z] = P(k); return [x, y, z, world.get(k)!, beNBT(bes.get(k))] as B; });
  let es: any[] = [], vs: any = null;
  if (f === 'schem2' && ents.size) { // рамки и картины внутри выделения — в .schem v2
    await mc.loadPaintings().catch(() => {}); vs = vmap();
    es = dumpEnts().filter(e => cells(e, vs).every(c => c.every((v, i) => v >= mn.getComponent(i) && v <= mx.getComponent(i))));
  }
  const bio = world.bio.size || world.bioDef !== 'plains' ? (x: number, y: number, z: number) => world.biomeAt(x, y, z) : undefined; // биомы — если в мире они есть
  const { bytes, lost } = exportAs(f, blocks, mc.DATA_VERSION, es.length ? o => es.map(e => toNBT(e, vs, o, mc.compOf)) : undefined, es.flatMap(e => cells(e, vs)), bio);
  const blob = GZ[f] ? await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'))).blob() : new Blob([bytes as BlobPart], { type: 'text/plain' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mf-build' + (f === 'schem2' ? '-v2' : '') + EXT[f];
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(t('saved') + ' (' + blocks.length + ')' + (lost ? ' — ' + t('expLost').replace('%', String(lost)) : ''));
}

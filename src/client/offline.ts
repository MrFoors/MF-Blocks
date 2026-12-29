// Игра без интернета (просил пользователь 2026-12-29). Сам сайт сохраняет sw.js; здесь — файлы игры: обычно они скачиваются по мере надобности, и без сети новой земле, мобам и блокам их не хватало.
// Список — offline.txt (tools/offline.mjs), хранилище — то же, что у mc.ts: скачанное раньше второй раз не качаем
import * as mc from '../core/assets/mc.ts';
import { bundles } from '../core/assets/bundle.ts';
import { version } from './text.ts';
import { store } from './state.ts';

export type Kind = 'game' | 'sound';
type Item = [url: string, size: number];
export type State = { /** байт и файлов: всего и уже есть */ all: number, got: number, files: number, have: number };
const RAW = 'https://raw.githubusercontent.com/misode/mcmeta/', EXTRA = ['summary/blocks/data.min.json', 'registries/item/data.min.json', 'summary/version.json', 'summary/data/worldgen/biome/data.min.json', 'summary/item_components/data.min.json', 'registries/painting_variant/data.min.json'];
/** список записан для этой версии игры */ export const fits = version === '26.3';
let lists: Promise<Record<Kind, Item[]>> | null = null;
const load = () => lists ??= fetch('offline.txt').then(async r => {
  if (!r.ok) throw Error('offline.txt ' + r.status); const o: Record<Kind, Item[]> = { game: [...bundles(version), ...EXTRA.map(p => RAW + version + '-' + p)].map((u): Item => [u, u.endsWith('.png') ? 2043151 : 25000]) /* пачки — первыми: с ними уже можно играть */, sound: [] };
  for (const l of (await r.text()).split('\n')) { const [k, size, ...p] = l.split(' '); if (p.length) o[k === 's' ? 'sound' : 'game'].push([`${RAW}${version}-${k === 'd' ? 'data/data' : 'assets/assets'}/minecraft/${p.join(' ')}`, +size]); } return o;
}).catch(e => { lists = null; throw e; });
const box = async () => { const c = await mc.cacheOpen('mfb-' + version); if (!c) throw Error('хранилище'); return c; };
const count = (l: Item[], have: Set<string>): State => { const s = { all: 0, got: 0, files: l.length, have: 0 }; for (const [u, n] of l) { s.all += n; if (have.has(u)) { s.got += n; s.have++; } } return s; };
export async function look(): Promise<Record<Kind, State>> { const l = await load(), have = new Set((await (await box()).keys()).map(r => r.url)); return { game: count(l.game, have), sound: count(l.sound, have) }; }
/** что качается сейчас */ export const work: { kind: Kind | null, state: State | null, /** не скачалось */ bad: number } = { kind: null, state: null, bad: 0 };
let stop = false; export const halt = () => { stop = true; };
/** скачать недостающее; step — перерисовать ход. Сервер просит подождать (429) — ждём и продолжаем */
export async function grab(kind: Kind, step: () => void) {
  if (work.kind) return; work.kind = kind; work.bad = 0; stop = false; let pause = 0, drawn = 0; try {
    void navigator.storage?.persist?.(); // чтобы браузер не выбросил сохранённое, когда мало места
    const l = (await load())[kind], c = await box(), have = new Set((await c.keys()).map(r => r.url)), s = work.state = count(l, have), todo = l.filter(([u]) => !have.has(u)); step();
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let it: Item | undefined; !stop && (it = todo.shift());) { let ok = false;
        for (let n = 0; n < 6 && !ok && !stop; n++) { const wait = pause - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait));
          try { const r = await fetch(it[0]); if (r.ok) { await c.put(it[0], r); ok = true; } else if (r.status === 404) break; else pause = Date.now() + 2000 * 2 ** n; } catch { if (!navigator.onLine) { stop = true; break; } pause = Date.now() + 1000 * 2 ** n; } }
        if (ok) { s.got += it[1]; s.have++; } else if (!stop) work.bad++; if (Date.now() - drawn > 250) { drawn = Date.now(); step(); } }
    })); if (kind === 'game' && !stop && !work.bad) store.set('mfb-files', version); } finally { work.kind = null; step(); }
}
/** файлы игры скачаны целиком */ export const full = () => !fits || store.get('mfb-files') === version;

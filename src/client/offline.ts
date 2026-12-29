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
/** не вечно: телефонное хранилище и сеть умеют молчать */ const within = <T>(p: Promise<T>, ms: number, what: string) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(Error(what + ': нет ответа ' + ms / 1000 + ' с')), ms))]);
const load = () => lists ??= within(fetch('offline.txt').then(async r => {
  if (!r.ok || /html/.test(r.headers.get('content-type') ?? '')) throw Error('списка нет (' + r.status + ')'); /* при разработке вместо него приходит страница */ const o: Record<Kind, Item[]> = { game: [...bundles(version), ...EXTRA.map(p => RAW + version + '-' + p)].map((u): Item => [u, u.endsWith('.png') ? 2043151 : 25000]) /* пачки — первыми: с ними уже можно играть */, sound: [] };
  for (const l of (await r.text()).split('\n')) { const [k, size, ...p] = l.split(' '); if (p.length) o[k === 's' ? 'sound' : 'game'].push([`${RAW}${version}-${k === 'd' ? 'data/data' : 'assets/assets'}/minecraft/${p.join(' ')}`, +size]); } return o;
}), 20000, 'список').catch(e => { lists = null; throw e; });
const box = async () => { const c = await mc.cacheOpen('mfb-' + version); if (!c) throw Error('хранилище не открылось'); return c; };
const KEY = (k: Kind) => 'mfb-got-' + k + '-' + version;
/** сколько скачано — по записи прошлого раза. Перечитывать хранилище целиком нельзя: у давнего игрока там больше десяти тысяч файлов, и на телефоне экран первого захода вставал ещё до начала (пользователь, 2026-12-29) */
export async function look(): Promise<Record<Kind, State>> { const l = await load(), one = (k: Kind): State => { const n = Math.min(l[k].length, +(store.get(KEY(k)) || 0)), all = l[k].reduce((a, i) => a + i[1], 0); return { all, files: l[k].length, have: n, got: l[k].slice(0, n).reduce((a, i) => a + i[1], 0) }; }; return { game: one('game'), sound: one('sound') }; }
/** что качается сейчас */ export const work: { kind: Kind | null, state: State | null, /** не скачалось */ bad: number, /** последняя ошибка */ why: string } = { kind: null, state: null, bad: 0, why: '' };
let stop = false; export const halt = () => { stop = true; };
/** скачать недостающее; step — перерисовать ход. Сервер просит подождать (429) — ждём и продолжаем */
export async function grab(kind: Kind, step: () => void) {
  if (work.kind) return; work.kind = kind; work.bad = 0; work.why = ''; work.state = null; stop = false; let pause = 0, drawn = 0; step(); try {
    void navigator.storage?.persist?.().catch(() => {}); // чтобы браузер не выбросил сохранённое, когда мало места
    const l = (await load())[kind], c = await box(), s = work.state = { all: l.reduce((a, i) => a + i[1], 0), got: 0, files: l.length, have: 0 }; let next = 0; step();
    await Promise.all(Array.from({ length: 6 }, async () => {
      while (!stop && next < l.length) { const [url, size] = l[next++]; let ok = !!await mc.timed(c.match(url), 4000); // уже есть
        for (let n = 0; n < 6 && !ok && !stop; n++) { const wait = pause - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait));
          const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 30000);
          try { const r = await fetch(url, { signal: ac.signal }); if (r.ok) { const b = await r.arrayBuffer(); await within(c.put(url, new Response(b)), 8000, 'запись'); ok = true; } else { work.why = r.status + ' ' + url.slice(RAW.length); if (r.status === 404) break; pause = Date.now() + 2000 * 2 ** n; } }
          catch (e) { work.why = String((e as Error)?.message ?? e); if (navigator.onLine === false) { stop = true; break; } pause = Date.now() + 1000 * 2 ** n; } finally { clearTimeout(tm); } }
        if (ok) { s.got += size; s.have++; } else if (!stop) work.bad++; if (Date.now() - drawn > 250) { drawn = Date.now(); step(); } }
    })); store.set(KEY(kind), String(s.have)); if (kind === 'game' && !stop && !work.bad) store.set('mfb-files', version); } catch (e) { work.why = String((e as Error)?.message ?? e); throw e; } finally { work.kind = null; step(); }
}
/** файлы игры скачаны целиком */ export const full = () => !fits || store.get('mfb-files') === version;
/** сохранена ли целиком та версия сайта, что сейчас открыта: страницу sw.js кладёт последней, после всех её файлов */
export async function site() { try { const r = await (await caches.open('mfb-app')).match(new URL('./', location.href.split(/[?#]/)[0]).href), h = await r?.text(), me = [...document.scripts].map(s => /assets\/index-[^"']+\.js/.exec(s.src)?.[0]).find(Boolean); return !!h && !!me && h.includes(me); } catch { return false; } }

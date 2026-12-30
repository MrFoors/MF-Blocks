// Игра без интернета (просил пользователь 2026-12-29). Сам сайт сохраняет sw.js; здесь — файлы игры: обычно они скачиваются по мере надобности, и без сети новой земле, мобам и блокам их не хватало.
// Список — offline.txt (tools/offline.mjs), хранилище — то же, что у mc.ts: скачанное раньше второй раз не качаем
import * as mc from '../core/assets/mc.ts';
import { bundles } from '../core/assets/bundle.ts';
import { HEAVY, PART } from '../core/assets/one.ts';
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
/** «mfb-one» — после того, как мелкие файлы стали лежать одним куском: у давнего игрока они уже на телефоне, но поштучно — пройти список ещё раз, без интернета */ const KEY = (k: Kind) => (k === 'sound' ? 'mfb-snd-' /* с пластинками список другой */ : 'mfb-one-') + k + '-' + version;
/** сколько скачано — по записи прошлого раза. Перечитывать хранилище целиком нельзя: у давнего игрока там больше десяти тысяч файлов, и на телефоне экран первого захода вставал ещё до начала (пользователь, 2026-12-29) */
export async function look(): Promise<Record<Kind, State>> { const l = await load(), one = (k: Kind): State => { const n = Math.min(l[k].length, +(store.get(KEY(k)) || 0)), all = l[k].reduce((a, i) => a + i[1], 0); return { all, files: l[k].length, have: n, got: l[k].slice(0, n).reduce((a, i) => a + i[1], 0) }; }; return { game: one('game'), sound: one('sound') }; }
/** что качается сейчас */ export const work: { kind: Kind | null, state: State | null, /** не скачалось */ bad: number, /** последняя ошибка */ why: string } = { kind: null, state: null, bad: 0, why: '' };
let stop = false, nap = false; /** soon — не насовсем: из меню вошли в мир, там докачаем */ export const halt = (soon = false) => { stop = true; nap = soon; };
/** скачать недостающее; step — перерисовать ход. Сервер просит подождать (429) — ждём и продолжаем */
export async function grab(kind: Kind, step: () => void, /** в фоне, пока играют: по три файла, после каждого отдых rest мс, начиная с того места, где остановились */ rest = -1) {
  if (work.kind) return; work.kind = kind; work.bad = 0; work.why = ''; work.state = null; stop = false; let pause = 0, drawn = 0; step(); try {
    void navigator.storage?.persist?.().catch(() => {}); // чтобы браузер не выбросил сохранённое, когда мало места
    const l = (await load())[kind], c = await box(), s = work.state = { all: l.reduce((a, i) => a + i[1], 0), got: 0, files: l.length, have: 0 }, calm = rest >= 0, done = new Uint8Array(l.length); let next = 0, solid = 0, noted = 0, weight = 0, bag: { i: number, b: ArrayBuffer, /** лежал отдельно */ old: boolean }[] = [];
    if (calm) for (const to = Math.min(l.length, +(store.get(KEY(kind)) || 0)); next < to; next++) { done[next] = 1; s.got += l[next][1]; s.have++; } step();
    /** запись — сколько файлов подряд от начала точно есть: с неё продолжит следующий заход */ const note = () => { while (done[solid]) solid++; noted = Date.now(); store.set(KEY(kind), String(solid)); };
    /** мелкое и звуки — сразу одним куском (core/assets/one.ts), готовые пачки — как есть */ const small = (url: string) => /-(assets|data)\/(assets|data)\//.test(url), name = (url: string) => url.slice(RAW.length);
    const flush = async () => { const q = bag; if (!q.length) return; bag = []; weight = 0; await within(mc.partsOf(l[q[0].i][0]).add(q.map(x => [name(l[x.i][0]), x.b])), 30000, 'запись'); for (const x of q) done[x.i] = 1; note(); void (async () => { for (const x of q) if (x.old) await c.delete(l[x.i][0]).catch(() => { }); })(); /* по одному: пятьсот разом занимали хранилище, и рядом не открывался мир */ };
    await Promise.all(Array.from({ length: calm ? 3 : 6 }, async () => {
      while (!stop && next < l.length) { const i = next++, [url, size] = l[i]; const one = small(url), had = one && await mc.timed(mc.partsOf(url).find(name(url)), 10000), hit = !had && await mc.timed(c.match(url), 4000), old = one && hit ? await mc.timed(hit.arrayBuffer(), 4000) : null; let ok = !!had || (one ? !!old : !!hit), net = false; // уже есть
        if (old) bag.push({ i, b: old, old: true });
        for (let n = 0; n < 6 && !ok && !stop; n++) { while (pause > Date.now() && !stop) await new Promise(r => setTimeout(r, Math.min(1000, pause - Date.now() + 1))); if (stop) break;
          const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 30000 + size / 20 /* пластинка — до 5 МБ, а сеть бывает медленной */);
          try { const r = await fetch(url, { signal: ac.signal }); if (r.ok) { const b = await r.arrayBuffer(); if (one) bag.push({ i, b, old: false }); else await within(c.put(url, new Response(b)), 8000, 'запись'); ok = net = true; work.why = ''; } else { work.why = r.status + ' ' + url.slice(RAW.length); if (r.status === 404) break; pause = Date.now() + (calm && r.status === 429 ? 300000 /* лимит запросов нужнее земле и мобам: с фоном подождём */ : 2000 * 2 ** n); } }
          catch (e) { work.why = String((e as Error)?.message ?? e); if (navigator.onLine === false) { stop = true; break; } pause = Date.now() + 1000 * 2 ** n; } finally { clearTimeout(tm); } }
        if (ok && one && !had) weight += size; if (bag.length >= PART || weight > HEAVY) await flush(); if (ok) { if (!one || had) done[i] = 1; s.got += size; s.have++; if (Date.now() - noted > 3000) note(); if (rest > 0) await new Promise(r => setTimeout(r, net ? rest : 20 /* уже на устройстве, но и хранилищу нужен отдых: играют */)); } else if (!stop) work.bad++; if (Date.now() - drawn > 250) { drawn = Date.now(); step(); } }
    })); await flush(); note(); if (!stop && !work.bad) store.set(...HAVE[kind]); } catch (e) { work.why = String((e as Error)?.message ?? e); throw e; } finally { work.kind = null; step(); }
}
/** скачано целиком: запись и её значение; «+» — уже одним куском */ const HAVE: Record<Kind, [string, string]> = { game: ['mfb-files', version + '+'], sound: ['mfb-sounds', version + '+' /* с пластинками */] };
export const full = (k: Kind) => !fits || store.get(HAVE[k][0]) === HAVE[k][1];
/** в телефоне включена экономия трафика: звуки (103 МБ) ждут */ export const dear = () => !!(navigator as any).connection?.saveData;
/** сохранена ли целиком та версия сайта, что сейчас открыта: страницу sw.js кладёт последней, после всех её файлов */
export async function site() { try { const r = await (await caches.open('mfb-app')).match(new URL('./', location.href.split(/[?#]/)[0]).href), h = await r?.text(), me = [...document.scripts].map(s => /assets\/index-[^"']+\.js/.exec(s.src)?.[0]).find(Boolean); return !!h && !!me && h.includes(me); } catch { return false; } }
/** ДОКАЧАТЬ САМО, ПОКА ИГРАЮТ (просил пользователь 2026-12-29: игрок хочет играть, а не разбираться): сперва файлы игры, если их экран закрыли раньше времени, потом звуки. По любому интернету (решил пользователь 2026-12-29); только если в телефоне включена
 *  экономия трафика, звуки (103 МБ) ждут, пока её выключат. Остановил кнопкой в настройках — до следующего захода не продолжаем */
let mine = false, dead = false, pace = 0; const again = () => void later(pace), stopped = () => stop, cut = () => navigator.onLine === false;
export async function later(rest: number) {
  if (mine || dead || !fits) return; mine = true; nap = false; pace = rest; const net = (navigator as any).connection;
  const leave = () => { if (work.kind === 'sound' && dear()) { stop = true; quit = true; } }; let quit = false; net?.addEventListener?.('change', leave);
  try { for (const k of ['game', 'sound'] as const) { if (full(k) || k === 'sound' && dear()) continue; if (work.kind || cut()) break; quit = false; await grab(k, () => { }, rest); if (stopped()) { dead = !quit && !cut() && !nap; break; } } }
  catch { /* нет списка или хранилища — попробуем в другой раз */ } finally { mine = false; net?.removeEventListener?.('change', leave); }
  if (!dead && (cut() || dear())) { addEventListener('online', again, { once: true }); net?.addEventListener?.('change', again, { once: true }); }
}

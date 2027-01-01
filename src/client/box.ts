// Хранилище миров, построек и картинок: IndexedDB. До 2027-01-01 был Cache API, и у Chrome он после закрытия вкладки иногда переставал отвечать на чтение совсем:
// на Redmi — раз, на компьютере — дважды, дольше 25 минут, помогало только стереть всё вместе с мирами. По заказу не повторяется, причина — внутри браузера.
// Прежние записи читаем оттуда и перекладываем сюда по одной, когда их попросят. Мир, созданный уже здесь, к прежнему хранилищу не обращается никогда — оно ему не помешает.
const NAME = 'mfb-data', REC = 'rec', BORN = 'born';
type Rec = string | { b: ArrayBuffer, h: [string, string][] };
export type Box = { put(k: string, v: string | Response): Promise<void>, /** нет записи — undefined; хранилище молчит — ответа нет тоже */ match(k: string): Promise<Response | undefined>, delete(k: string): Promise<void>, keys(): Promise<string[]> };

const done = <T>(q: IDBRequest<T>) => new Promise<T>((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
let base: Promise<IDBDatabase> | null = null;
/** соединение; браузер его закрыл (стёрли данные сайта) — в следующий раз откроем снова */
const open = () => base ??= new Promise<IDBDatabase>((ok, no) => {
  const q = indexedDB.open(NAME, 1); q.onerror = () => { base = null; no(q.error); };
  q.onupgradeneeded = () => { q.result.createObjectStore(REC).put(String(Date.now()), BORN); };
  q.onsuccess = () => { const d = q.result; d.onclose = d.onversionchange = () => { d.close(); base = null; }; ok(d); };
});
async function write(f: (s: IDBObjectStore) => IDBRequest) { // записано — когда закрылась вся запись, а не только запрос: места может не хватить в самом конце
  const t = (await open()).transaction(REC, 'readwrite'), end = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error); }); f(t.objectStore(REC)); t.commit?.(); await end;
}
const read = async <T>(f: (s: IDBObjectStore) => IDBRequest<T>) => done(f((await open()).transaction(REC).objectStore(REC)));
const pack = async (v: string | Response): Promise<Rec> => typeof v === 'string' ? v : { b: await v.arrayBuffer(), h: [...v.headers] };
const unpack = (r: Rec) => typeof r === 'string' ? new Response(r) : new Response(r.b, { headers: r.h });

const old = (): Promise<Cache | null> => was ??= (async () => await caches.has(NAME) ? caches.open(NAME) : null)(); let was: Promise<Cache | null> | undefined;
/** создан ли мир этой записи уже при новом хранилище: номер мира — время его создания (worlds.ts, makeWorld) */
const fresh = (k: string, born: number) => { const id = /\/single\/(\w+)/.exec(k); return !!id && parseInt(id[1], 36) >= born; };
let birth: Promise<number> | undefined; const born = () => birth ??= read(s => s.get(BORN)).then(Number);

const box: Box = {
  put: async (k, v) => { const r = await pack(v); await write(s => s.put(r, k)); },
  async match(k) {
    const r = await read(s => s.get(k)) as Rec | undefined; if (r !== undefined) return unpack(r); if (fresh(k, await born())) return undefined;
    const c = await old(), o = await c?.match(k); if (!o) return undefined; const v = await pack(o);
    await write(s => s.add(v, k)).then(() => { void c!.delete(k).catch(() => { }); }, () => { }); return unpack(v); // add, а не put: пока читали прежнюю, могла прийти новая запись. Не переложилось — останется там
  },
  async delete(k) { if (!fresh(k, await born())) void old().then(c => c?.delete(k)).catch(() => { }); await write(s => s.delete(k)); },
  async keys() { const l = (await read(s => s.getAllKeys()) as string[]).filter(k => k !== BORN), c = await old(); return c ? [...new Set([...l, ...(await c.keys()).map(r => r.url)])] : l; },
};
/** null — не открылось. Прежним хранилищем не подменяем: записи нового мира там не нашлись бы, и он показался бы пустым */
export const openBox = (): Promise<Box | null> => open().then(() => box, e => { console.warn('хранилище', e); return null; });

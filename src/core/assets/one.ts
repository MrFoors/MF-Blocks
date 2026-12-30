// Мелкие файлы игры — одним куском (просил пользователь 2026-12-30: «в одном большом полотне, а не каждая текстурка отдельно»). Картинки блоков, предметов и мобов и так лежат общей картинкой (bundle.ts);
// здесь остальное, 2800 файлов: картинки окон, частиц и картин, описания движущихся картинок, шаблоны построек. Лежат частями по PART файлов: закрыли игру посреди загрузки — готовые части целы.
// Звуки (4700 файлов, 69 МБ) — так же, но в памяти только оглавления: сам звук читается с диска, когда понадобился.
// Часть — длина оглавления (4 байта), оглавление [имя, место, размер] и байты подряд. Не общая картинка, а байты: <img> и CSS нужен отдельный файл, и вырезать его из картинки пришлось бы каждый раз. То же читает public/sw.js
export const PART = 500, /** и не тяжелее — столько скачанного пропадёт, если закрыть игру */ HEAVY = 4e6;
type File = [name: string, bytes: ArrayBuffer];
export function join(files: File[]): Uint8Array<ArrayBuffer> {
  let at = 0; const head = new TextEncoder().encode(JSON.stringify(files.map(([n, b]) => { const r = [n, at, b.byteLength]; at += b.byteLength; return r; }))), out = new Uint8Array(4 + head.length + at);
  new DataView(out.buffer).setUint32(0, head.length); out.set(head, 4); at = 4 + head.length; for (const [, b] of files) { out.set(new Uint8Array(b), at); at += b.byteLength; } return out;
}
type Piece = Uint8Array<ArrayBuffer> | Blob;
/** часть целиком в памяти (ArrayBuffer) или на диске (Blob) */
export async function split(part: ArrayBuffer | Blob, into: Map<string, Piece>) {
  const read = async (a: number, b: number) => { const s = part.slice(a, b); return s instanceof Blob ? s.arrayBuffer() : s; }, n = new DataView(await read(0, 4)).getUint32(0);
  for (const [name, at, size] of JSON.parse(new TextDecoder().decode(await read(4, 4 + n)))) into.set(name, part instanceof Blob ? part.slice(4 + n + at, 4 + n + at + size) : new Uint8Array(part, 4 + n + at, size));
}
/** части в хранилище: читаются по одной, пока не найдётся нужный файл, и остаются открытыми (кроме звуков — в памяти, 5,5 МБ) */
export class Parts {
  private map = new Map<string, Piece>(); private n = 0; private line: Promise<unknown> = Promise.resolve();
  private read: (n: number) => Promise<ArrayBuffer | Blob | null>; private write: (n: number, b: Uint8Array<ArrayBuffer>) => Promise<unknown>;
  constructor(read: Parts['read'], write: Parts['write']) { this.read = read; this.write = write; }
  private turn<T>(f: () => Promise<T>): Promise<T> { const p = this.line.then(f); this.line = p.catch(() => { }); return p; }
  private async upTo(name?: string) { while (name === undefined || !this.map.has(name)) { const b = await this.read(this.n); if (!b) return; await split(b, this.map); this.n++; } }
  async find(name: string) { return this.map.get(name) ?? this.turn(async () => { await this.upTo(name); return this.map.get(name); }); }
  add(files: File[]) { return this.turn(async () => { await this.upTo(); await this.write(this.n, join(files)); await this.upTo(); }); }
}

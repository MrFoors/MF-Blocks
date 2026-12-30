// Мелкие файлы игры — одним куском (просил пользователь 2026-12-30: «в одном большом полотне, а не каждая текстурка отдельно»). Картинки блоков, предметов и мобов и так лежат общей картинкой (bundle.ts);
// здесь остальное, 2800 файлов: картинки окон, частиц и картин, описания движущихся картинок, шаблоны построек. Лежат частями по PART файлов: закрыли игру посреди загрузки — готовые части целы.
// Часть — длина оглавления (4 байта), оглавление [имя, место, размер] и байты подряд. Не общая картинка, а байты: <img> и CSS нужен отдельный файл, и вырезать его из картинки пришлось бы каждый раз. То же читает public/sw.js
export const PART = 500;
type File = [name: string, bytes: ArrayBuffer];
export function join(files: File[]): Uint8Array<ArrayBuffer> {
  let at = 0; const head = new TextEncoder().encode(JSON.stringify(files.map(([n, b]) => { const r = [n, at, b.byteLength]; at += b.byteLength; return r; }))), out = new Uint8Array(4 + head.length + at);
  new DataView(out.buffer).setUint32(0, head.length); out.set(head, 4); at = 4 + head.length; for (const [, b] of files) { out.set(new Uint8Array(b), at); at += b.byteLength; } return out;
}
export function split(buf: ArrayBuffer, into: Map<string, Uint8Array<ArrayBuffer>>) { const n = new DataView(buf).getUint32(0); for (const [name, at, size] of JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)))) into.set(name, new Uint8Array(buf, 4 + n + at, size)); }
/** части в хранилище: читаются по одной, пока не найдётся нужный файл, и остаются в памяти (все вместе — 5,5 МБ) */
export class Parts {
  private map = new Map<string, Uint8Array<ArrayBuffer>>(); private n = 0; private line: Promise<unknown> = Promise.resolve();
  private read: (n: number) => Promise<ArrayBuffer | null>; private write: (n: number, b: Uint8Array<ArrayBuffer>) => Promise<unknown>;
  constructor(read: Parts['read'], write: Parts['write']) { this.read = read; this.write = write; }
  private turn<T>(f: () => Promise<T>): Promise<T> { const p = this.line.then(f); this.line = p.catch(() => { }); return p; }
  private async upTo(name?: string) { while (name === undefined || !this.map.has(name)) { const b = await this.read(this.n); if (!b) return; split(b, this.map); this.n++; } }
  async find(name: string) { return this.map.get(name) ?? this.turn(async () => { await this.upTo(name); return this.map.get(name); }); }
  add(files: File[]) { return this.turn(async () => { await this.upTo(); const b = join(files); await this.write(this.n, b); split(b.buffer, this.map); this.n++; }); }
}

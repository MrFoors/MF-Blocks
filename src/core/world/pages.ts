// Книга с пером и подписанная (WritableBookContent, WrittenBookContent): страницы, запись, подпись. Лист — в компоненте предмета
import { plainLine, type Line } from './sign.ts';

type It = { id: string, count: number, components?: unknown };
const W = 'minecraft:writable_book_content', S = 'minecraft:written_book_content', comps = (it?: It) => (it?.components ?? {}) as Record<string, any>;
/** страниц, знаков на странице, знаков в названии (MAX_PAGES, PAGE_EDIT_LENGTH, BookSignScreen) */
export const PAGES = 100, CHARS = 1024, TITLE = 15;
const raw = (p: any) => p && typeof p === 'object' && 'raw' in p ? p.raw : p; // Filterable: { raw, filtered? } или просто значение
export const pagesOf = (it: It): Line[] => (comps(it)[S] ?? comps(it)[W])?.pages?.map(raw) ?? [];
export const titleOf = (it: { components?: unknown }): string | undefined => { const t = raw(comps(it as It)[S]?.title); return t ? String(t) : undefined; };
/** имя с наковальни (custom_name): строкой или { text } */
export const customOf = (it?: { components?: unknown }): string => { const c = comps(it as It)?.['minecraft:custom_name'], s = typeof c === 'string' ? c : c?.text; return typeof s === 'string' ? s.slice(0, 50) : ''; };
/** пустые страницы в конце не хранятся (eraseEmptyTrailingPages) */
const trim = (l: string[]) => { const p = l.slice(0, PAGES).map(s => s.slice(0, CHARS)); while (p.length && !p.at(-1)) p.pop(); return p; };
/** «Готово»: страницы — в книгу с пером */
export function write(it: It, pages: string[]): It { const { [W]: _, ...c } = comps(it), p = trim(pages); if (p.length) c[W] = { pages: p.map(raw => ({ raw })) }; const { components: _c, ...r } = it; return Object.keys(c).length ? { ...r, components: c } : r; }
/** подписал (signBook): страницы — тексты, поколение 0 — оригинал */
export function sign(it: It, pages: string[], title: string, author: string): It {
  const { [W]: _, ...c } = comps(it); return { ...it, id: 'minecraft:written_book', components: { ...c, [S]: { title: { raw: title.trim().slice(0, TITLE) }, author, pages: trim(pages).map(raw => ({ raw })), resolved: true } } };
}
/** текст страницы без вида (правка книги с пером) */
export const textOf = (l: Line | undefined) => plainLine(l);

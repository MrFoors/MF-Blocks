// Ресурспаки как в Minecraft: несколько паков, у каждого вкл/выкл и место в списке (верхний — главный).
// Файлы паков сливаются: из каждого берётся то, что он меняет; один и тот же файл в двух паках — конфликт:
// по умолчанию побеждает верхний, а текстуру можно отдать другому паку вручную (экран «Конфликты»).
// Здесь — без DOM: слияние и поиск конфликтов проверяются тестом (tests/packs.test.ts).

export type PackInfo = { id: string, name: string, on: boolean }; // в списке сверху вниз: первый включённый — главный
export type Files = Map<string, () => Promise<Blob>>;            // путь от assets/minecraft → файл

// merged: путь → [файл, id пака]. picks — путь текстуры → id пака, выбранного вручную (если пак ещё включён)
export function merge(packs: { id: string, files: Files }[], picks: Record<string, string> = {}) {
  const out = new Map<string, [() => Promise<Blob>, string]>();
  for (let i = packs.length - 1; i >= 0; i--) for (const [p, get] of packs[i].files) out.set(p, [get, packs[i].id]); // снизу вверх: верхний перезаписывает
  for (const [p, id] of Object.entries(picks)) { const pk = packs.find(x => x.id === id), get = pk?.files.get(p); if (get) out.set(p, [get, id]); }
  return out;
}

// спорные текстуры блоков: есть в двух и больше включённых паках → путь и какие паки
export function conflicts(packs: { id: string, files: Files }[]) {
  const by = new Map<string, string[]>();
  for (const pk of packs) for (const p of pk.files.keys()) if (/^textures\/block\/[^/]+\.png$/.test(p)) { let l = by.get(p); if (!l) by.set(p, l = []); l.push(pk.id); }
  return [...by].filter(([, ids]) => ids.length > 1).sort((a, b) => a[0] < b[0] ? -1 : 1);
}

// ─── pack.mcmeta ───
/** описание без цветов: строка, часть текста или список частей. ponytail: цвета (§ и color) не показываем — по умолчанию игра и так пишет его серым */
export const plainText = (d: any): string => typeof d === 'string' ? d.replace(/§./g, '') : Array.isArray(d) ? d.map(plainText).join('') : d && typeof d === 'object' ? plainText(d.text ?? d.fallback ?? '') + plainText(d.extra ?? '') : d === undefined || d === null ? '' : String(d);
/** для какой игры пак (PackCompatibility.forVersion): диапазон — min_format…max_format, раньше — supported_formats или один pack_format */
export function fits(pack: any, now: number): 'ok' | 'old' | 'new' | 'unknown' {
  const n = (v: any): number => Array.isArray(v) ? n(v[0]) : typeof v === 'number' ? v : NaN, s = pack?.supported_formats, one = n(pack?.pack_format);
  const lo = pack?.min_format !== undefined ? n(pack.min_format) : Array.isArray(s) ? n(s[0]) : typeof s === 'object' && s ? n(s.min_inclusive) : typeof s === 'number' ? s : one, hi = pack?.max_format !== undefined ? n(pack.max_format) : Array.isArray(s) ? n(s[1]) : typeof s === 'object' && s ? n(s.max_inclusive) : typeof s === 'number' ? s : one;
  return !(lo <= hi) ? 'unknown' : hi < now ? 'old' : lo > now ? 'new' : 'ok';
}
/** включить или выключить: встаёт первым в другом списке (PackSelectionModel.toggleSelection, положение TOP) */
export const toggled = (l: PackInfo[], id: string) => { const p = l.find(p => p.id === id); return p ? [{ ...p, on: !p.on }, ...l.filter(q => q !== p)] : l; };
/** выше или ниже среди выбранных */
export function shifted(l: PackInfo[], id: string, by: -1 | 1) { const on = l.filter(p => p.on), i = on.findIndex(p => p.id === id), a = on[i], b = on[i + by]; return a && b ? l.map(p => p === a ? b : p === b ? a : p) : l; }

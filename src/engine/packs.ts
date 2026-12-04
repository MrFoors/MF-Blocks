// Ресурспаки как в Minecraft: несколько паков, у каждого вкл/выкл и место в списке (верхний — главный).
// Файлы паков сливаются: из каждого берётся то, что он меняет; один и тот же файл в двух паках — конфликт:
// по умолчанию побеждает верхний, а текстуру можно отдать другому паку вручную (экран «Конфликты»).
// Здесь — без DOM: слияние и поиск конфликтов проверяются тестом (tests/packs.test.ts).

export type PackInfo = { id: string, name: string, on: boolean }; // в списке сверху вниз: первый — главный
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

// меняет ли пак хоть один блок: текстуры, модели или состояния блоков (иначе в редакторе от него нет толку)
export const touchesBlocks = (files: Iterable<string>) => { for (const p of files) if (/^(textures\/block\/|models\/block\/|blockstates\/|optifine\/ctm\/)/.test(p)) return true; return false; };

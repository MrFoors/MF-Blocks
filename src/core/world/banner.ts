// Флаг с узорами: данные клетки (BannerBlockEntity) и предмета (minecraft:banner_patterns). Без браузера. Рисует блок — render/flags.ts, предмет — mc.ts (вариант «#*узор.цвет.…»)
export type Layer = { pattern: string, color: string };
/** в файле и в памяти — одинаково: patterns — слои снизу вверх, CustomName — имя */
export type Banner = { patterns?: Layer[], CustomName?: unknown };
const P = 'minecraft:banner_patterns', N = 'minecraft:custom_name', id = (s: string) => s.includes(':') ? s : 'minecraft:' + s;
export const isBanner = (s: string | null | undefined) => !!s && /^minecraft:\w+_banner\b/.test(s);
const layers = (l: any): Layer[] => Array.isArray(l) ? l.filter(q => typeof q?.pattern === 'string' && typeof q.color === 'string').map(q => ({ pattern: id(q.pattern), color: q.color })) : [];
const pack = (l: Layer[], name: unknown): Banner | null => l.length || name !== undefined ? { ...(l.length ? { patterns: l } : {}), ...(name !== undefined ? { CustomName: name } : {}) } : null;
/** из файла. ponytail: узоры до 1.20.5 (Patterns с кодами «bs», «mr»…) не читаются */
export const readBanner = (raw: any): Banner | null => /banner$/i.test(String(raw.id ?? raw.Id)) ? pack(layers(raw.patterns), raw.CustomName) : null;
export const bannerNBT = (d: Banner, tag: (v: any) => any[]): Record<string, any> | null => d.patterns ? { patterns: tag(d.patterns), ...(d.CustomName !== undefined ? { CustomName: tag(d.CustomName) } : {}) } : null;
/** поставили флаг: что с предмета переходит в клетку (applyComponentsFromItemStack) */
export const placedBanner = (c: any): Banner | null => pack(layers(c?.[P]), c?.[N]);
/** сломали: что унесёт предмет (copy_components в таблице добычи) */
export const brokenBanner = (d: Banner | null | undefined): Record<string, unknown> | null => d?.patterns || d?.CustomName !== undefined ? { ...(d.CustomName !== undefined ? { [N]: d.CustomName } : {}), ...(d.patterns ? { [P]: d.patterns } : {}) } : null;
/** слои → «rhombus.cyan.stripe_bottom.gray» и обратно */
export const layersKey = (l: Layer[]) => layers(l).map(q => q.pattern.replace('minecraft:', '') + '.' + q.color).join('.');
export const keyLayers = (s: string): Layer[] => { const p = s ? s.split('.') : []; return Array.from({ length: p.length >> 1 }, (_, i) => ({ pattern: id(p[i * 2]), color: p[i * 2 + 1] })); };

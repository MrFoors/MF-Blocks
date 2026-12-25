// Табличка (SignBlockEntity, SignText, SignBlock.useItemOn / useWithoutItem): текст с двух сторон, краска, свечение, воск. Без браузера — общее для ядра, окна и картинки
import { parse } from './blocks.ts';

/** строка таблички — компонент текста игры: просто строка или { text, color, bold, extra… } */
export type Line = string | Record<string, any>;
export type Side = { messages: Line[], /** нет — чёрный */ color?: string, has_glowing_text?: boolean };
/** данные клетки, как в файлах игры; пустой стороны нет */
export type Sign = { front_text?: Side, back_text?: Side, is_waxed?: boolean };
export type Face = 'front_text' | 'back_text';

export const isSign = (s: string | null | undefined): s is string => !!s && /^minecraft:\w+_sign\b/.test(s);
export const hangs = (s: string) => /hanging_sign\b/.test(s);
/** высота строки и ширина текста в пикселях шрифта (getTextLineHeight, getMaxTextLineWidth) */
export const sizeOf = (s: string) => hangs(s) ? { line: 9, width: 60 } : { line: 10, width: 90 };
const YAW: Record<string, number> = { south: 0, west: 90, north: 180, east: 270 }, MID: Record<string, [number, number]> = { south: [.5, 1 / 16], west: [15 / 16, .5], north: [.5, 15 / 16], east: [1 / 16, .5] };
/** куда смотрит лицо (getYRotationDegrees) */
export function yawOf(s: string) { const { props: p } = parse(s); return p.facing ? YAW[p.facing] : +(p.rotation ?? 0) * 22.5; }
/** какая сторона перед игроком (getSlotPlayerIsFacing): клетка и ноги игрока — в координатах игры */
export function faceOf(s: string, x: number, z: number, px: number, pz: number): Face {
  const { name, props: p } = parse(s), m = /_wall_sign$/.test(name) ? MID[p.facing] : [.5, .5], a = Math.atan2(pz - z - m[1], px - x - m[0]) * 180 / Math.PI - 90;
  let d = Math.abs(a - yawOf(s)) % 360; if (d > 180) d = 360 - d; return d <= 90 + 1e-4 ? 'front_text' : 'back_text';
}

// ─── текст ───
export type Run = { text: string, color?: string, bold?: boolean, italic?: boolean, underlined?: boolean, strikethrough?: boolean };
const STYLE = ['color', 'bold', 'italic', 'underlined', 'strikethrough'] as const;
/** компонент → куски с их видом; names — перевод по ключу */
export function runs(l: Line | undefined, names: (k: string) => string = k => k, up: Omit<Run, 'text'> = {}): Run[] {
  if (l === undefined || l === null) return []; if (typeof l !== 'object') return String(l) ? [{ ...up, text: String(l) }] : [];
  if (Array.isArray(l)) return l.length ? runs(typeof l[0] === 'object' ? { ...l[0], extra: [...(l[0].extra ?? []), ...l.slice(1)] } : { text: String(l[0]), extra: l.slice(1) }, names, up) : [];
  const o: any = { ...up }; for (const k of STYLE) if (l[k] !== undefined) o[k] = k === 'color' ? String(l[k]) : !!l[k];
  const own = l[''] ?? l.text ?? (l.translate ? names(String(l.translate)) : '');
  return [...(own !== '' ? [{ ...o, text: String(own) }] : []), ...(Array.isArray(l.extra) ? l.extra.flatMap((e: Line) => runs(e, names, o)) : [])];
}
export const plainLine = (l: Line | undefined) => runs(l).map(r => r.text).join('');
const full = (s?: Side): Line[] => [0, 1, 2, 3].map(i => s?.messages[i] ?? '');
export const linesOf = (s?: Side) => full(s).map(plainLine);
/** SignText.hasEditableText: переводы, команды и счёт рукой не правят */
const editable = (s?: Side) => full(s).every(l => typeof l !== 'object' || !Array.isArray(l) && ('text' in l || '' in l));
const command = (s?: Side) => full(s).some(l => typeof l === 'object' && !!(l.click_event ?? l.clickEvent));
const tidy = (d: Sign): Sign | null => { const o: Sign = {}; for (const f of ['front_text', 'back_text'] as const) { const s = d[f]; if (!s) continue; const color = s.color && s.color !== 'black' ? s.color : undefined; if (color || s.has_glowing_text || full(s).some(l => typeof l === 'object' || l !== '')) o[f] = { messages: full(s), ...(color ? { color } : {}), ...(s.has_glowing_text ? { has_glowing_text: true } : {}) }; } if (d.is_waxed) o.is_waxed = true; return Object.keys(o).length ? o : null; };

/** из файла: 1.20+ — front_text и back_text, раньше — Text1…Text4, Color, GlowingText; строки — JSON (до 1.21.5) или сами компоненты */
export function readSign(raw: any): Sign | null {
  const old = [1, 2, 3, 4].map(i => raw['Text' + i]), json = (l: any[]) => { const p = l.map(v => { if (typeof v !== 'string') return undefined; try { const j = JSON.parse(v); return j === null ? '' : typeof j === 'object' || typeof j === 'string' ? j : undefined; } catch { return undefined; } }); return p; };
  const yes = (v: any): any => { if (Array.isArray(v)) return v.map(yes); if (!v || typeof v !== 'object') return v; return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /^(bold|italic|underlined|strikethrough|obfuscated)$/.test(k) ? !!Number(x) : k === 'extra' ? yes(x) : x])); }; // в NBT да/нет — числа
  const flat = (v: any): any => v && typeof v === 'object' && !Array.isArray(v) && typeof v[''] === 'string' && Object.keys(v).length === 1 ? v[''] : v, side = (s: any): Side | undefined => { if (!s || !Array.isArray(s.messages)) return; const m = s.messages.map(flat), j = json(m); return { messages: (j.every((v: any) => v !== undefined) ? j as Line[] : m).map(yes), color: s.color, has_glowing_text: !!Number(s.has_glowing_text ?? 0) }; };
  if (old.some(v => v !== undefined)) { const l = old.map(v => v ?? '""'), j = json(l); return tidy({ front_text: { messages: l.map((v, i) => (j[i] ?? v) as Line), color: raw.Color, has_glowing_text: !!Number(raw.GlowingText ?? 0) } }); }
  if (!raw.front_text && !raw.back_text && !raw.is_waxed) return null; return tidy({ front_text: side(raw.front_text), back_text: side(raw.back_text), is_waxed: !!Number(raw.is_waxed ?? 0) });
}
/** обратно в файл, как пишет игра с 1.21.5: обе стороны целиком; если строки вперемешку с компонентами, строка — { "": строка }. tag — значение → NBT с типом */
export function signNBT(d: Sign, tag: (v: any) => any[]): Record<string, any> | null {
  if (!d.front_text && !d.back_text && !d.is_waxed) return null; const side = (s?: Side) => { const m = full(s), flat = m.every(l => typeof l !== 'object'); return [10, { messages: [9, flat ? [8, m] : [10, m.map(l => tag(typeof l === 'object' ? l : { '': l })[1])]], color: [8, s?.color ?? 'black'], has_glowing_text: [1, +!!s?.has_glowing_text] }]; };
  return { front_text: side(d.front_text), back_text: side(d.back_text), is_waxed: [1, +!!d.is_waxed] };
}
/** как записыватель сцен (зад — первым, как в игре): «back:строки|…,цвет,свечение;front:…;waxed» */
export const signKey = (d: Sign | null | undefined) => [...(['back_text', 'front_text'] as const).filter(f => d?.[f]).map(f => `${f.slice(0, -5)}:${linesOf(d![f]).join('|')},${d![f]!.color ?? 'black'},${!!d![f]!.has_glowing_text}`), ...(d?.is_waxed ? ['waxed'] : [])].join(';');

// ─── нажатие ───
export type Press = { /** новые данные */ to?: Sign, /** открыть окно */ open?: boolean, spend: number, sound?: string, /** искры воска */ wax?: boolean };
/** null — нажатие не для таблички (предмет делает своё) */
export function press(s: string, d: Sign | undefined, item: string, face: Face): Press | null {
  const side = d?.[face], paint = /^(\w+)_dye$/.exec(item)?.[1], put = (o: Partial<Side>): Sign | null => tidy({ ...d, [face]: { messages: full(side), ...side, ...o } });
  if (!d?.is_waxed) {
    if (item === 'honeycomb') return { to: { ...d, is_waxed: true }, spend: 1, sound: 'item.honeycomb.wax_on', wax: true };
    if (linesOf(side).some(Boolean)) { // пустую сторону не красят (canApplyToSign)
      if (paint && (side!.color ?? 'black') !== paint) return { to: put({ color: paint })!, spend: 1, sound: 'item.dye.use' };
      if (/^(glow_)?ink_sac$/.test(item) && !!side!.has_glowing_text !== (item === 'glow_ink_sac')) return { to: put({ has_glowing_text: item === 'glow_ink_sac' })!, spend: 1, sound: `item.${item}.use` };
    }
  } else return { spend: 0, sound: `block.${hangs(s) ? 'hanging_sign' : 'sign'}.waxed_interact_fail` };
  return command(side) ? { spend: 0 } : editable(side) ? { open: true, spend: 0 } : null;
}
/** SignBlockEntity.updateSignText: строки из окна; вид строки (цвет, жирность) остаётся */
export function write(d: Sign | undefined, face: Face, lines: string[]): Sign | null {
  if (d?.is_waxed) return d; const side = d?.[face], was = full(side);
  return tidy({ ...d, [face]: { ...side, messages: was.map((l, i) => { const text = (lines[i] ?? '').replace(/§[0-9a-fk-or]/gi, ''); if (typeof l !== 'object') return text; const { extra: _, '': __, text: ___, ...style } = l; return Object.keys(style).length ? { text, ...style } : text; }) } });
}

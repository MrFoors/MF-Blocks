// Титры строками (WinScreen.addPoemFile, addCreditsFile) — чистый счёт, без страницы. Показывает credits.ts
/** кусок строки: цвет и «бегущие» знаки (§k) */ export type Bit = { s: string, c: string, k?: boolean };
export type Line = { bits: Bit[], /** по середине */ mid?: boolean };
/** 16 цветов чата */ const INK = Array.from({ length: 16 }, (_, i) => '#' + [i >> 2 & 1, i >> 1 & 1, i & 1].map((on, k) => (on * 170 + (i >> 3) * 85 + (i === 6 && !k ? 85 : 0)).toString(16).padStart(2, '0')).join('')), HEX = '0123456789abcdef', WHITE = '#ffffff';
/** строка с § → куски (цвет снимает и §k) */
export function bits(s: string): Bit[] {
  let c = WHITE, k = false; const out: Bit[] = []; s.split('§').forEach((p, i) => { if (i) { const q = HEX.indexOf(p[0]); if (p[0] === 'k') k = true; else if (q >= 0 || p[0] === 'r') { c = INK[q] ?? WHITE; k = false; } p = p.slice(1); } if (p) out.push({ s: p, c, k }); }); return out;
}
/** Font.split: рвётся по пробелу, и он пропадает */
export function wrap(l: Bit[], max: number, wide: (s: string) => number): Bit[][] {
  const out: Bit[][] = [[]]; let w = 0; const add = (b: Bit, s: string) => { const r = out.at(-1)!, q = r.at(-1); if (q && q.c === b.c && !q.k === !b.k) q.s += s; else r.push({ ...b, s }); w += wide(s); };
  const words: { b: Bit, s: string }[][] = [[]]; for (const b of l) b.s.split(' ').forEach((s, i) => { if (i) words.push([]); words.at(-1)!.push({ b, s }); });
  words.forEach((q, i) => { const n = q.reduce((a, p) => a + wide(p.s), 0); if (i) { if (w && w + wide(' ') + n > max) { out.push([]); w = 0; } else add(q[0].b, ' '); } for (const p of q) if (p.s) add(p.b, p.s); }); return out;
}
/** всё, что проедет по экрану: стихи — не шире 256, имена — с отступом */
export function script(poem: string, credits: any[], after: string, name: string, wide: (s: string) => number): Line[] {
  const out: Line[] = [], gap = (n = 1) => { for (let i = 0; i < n; i++) out.push({ bits: [] }); }, row = (s: string, c: string, mid = false) => out.push({ bits: [{ s, c }], mid });
  const verse = (text: string) => { const l = text.split(/\r?\n/); if (!l.at(-1)) l.pop(); for (const s of l) { for (const b of wrap(bits(s.replaceAll('PLAYERNAME', name).replace(/§f§k§a§b/g, () => '§f§k' + 'X'.repeat(3 + Math.floor(Math.random() * 4)))), 256, wide)) out.push({ bits: b }); gap(); } gap(8); };
  const bar = '='.repeat(12); verse(poem);
  for (const s of credits) { row(bar, WHITE, true); row(s.section, INK[14], true); row(bar, WHITE, true); gap(2);
    for (const d of s.disciplines) { if (d.discipline) { row(d.discipline, INK[14], true); gap(2); } for (const q of d.titles) { row(q.title, INK[7]); for (const n of q.names) row(' '.repeat(11) + n, WHITE); gap(2); } } }
  verse(after); return out;
}

// Постройка порциями: по чанкам 16×16, как ставит и сама игра, ближние — первыми. Мелкие чанки складываются вместе, чтобы не слать по сто клеток.
type Cell = [string, string | null];
/** сколько клеток в порции: не больше шестнадцати порций на постройку — каждая заново собирает картинку вокруг, мелкие удваивают работу.
 *  Маленькая постройка — одной порцией */
const sizeOf = (n: number) => Math.max(4000, Math.ceil(n / 16));
/** last — что идёт в самом конце, когда всё уже стоит: зона вместе с жильцами */
export function portions(cells: Cell[], x: number, z: number, last: Cell[] = [], size = sizeOf(cells.length)): Cell[][] {
  const by = new Map<string, Cell[]>();
  for (const c of cells) { const [a, , b] = (c[0].startsWith('b:') ? c[0].slice(2) : c[0]).split(','), k = (+a >> 4) + ',' + (+b >> 4); let l = by.get(k); if (!l) by.set(k, l = []); l.push(c); }
  const far = (k: string) => { const [a, b] = k.split(',').map(Number); return (a * 16 + 8 - x) ** 2 + (b * 16 + 8 - z) ** 2; }, out: Cell[][] = [];
  for (const [, l] of [...by].sort((a, b) => far(a[0]) - far(b[0]))) { const p = out.at(-1); if (p && p.length + l.length <= size) for (const c of l) p.push(c); else out.push([...l]); }
  if (last.length) { if (out.length) out.at(-1)!.push(...last); else out.push([...last]); }
  return out;
}

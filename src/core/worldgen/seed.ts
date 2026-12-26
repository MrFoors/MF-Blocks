/** сид из строки, как в игре (WorldOptions.parseSeed): целое, что влезает в 64 бита, — само; любой другой текст — его String.hashCode; пусто — null, выбрать случайный */
export function parseSeed(text: string): string | null {
  const s = text.trim(); if (!s) return null; if (/^[+-]?\d+$/.test(s)) { const n = BigInt(s.replace('+', '')); if (BigInt.asIntN(64, n) === n) return String(n); }
  let h = 0; for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return String(h);
}

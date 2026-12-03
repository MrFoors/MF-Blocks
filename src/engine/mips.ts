// Мип-карты для вырезанных текстур (трава, цветы, листва). Обычные мип-карты усредняют прозрачность:
// вдали травинки становятся полупрозрачными, порог 0.5 то пропускает, то отрезает их — и трава мерцает.
// Здесь на каждом уровне прозрачность подтянута так, чтобы закрытая доля картинки была как у оригинала,
// а цвет берётся только с непрозрачных пикселей (без тёмной каймы).
export type Mip = { data: Uint8Array, width: number, height: number };
const cover = (a: ArrayLike<number>, s: number) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] * s >= 128) n++; return n / a.length; };

// keep=false — обычные (сплошные, полупрозрачные): просто среднее. Мип-карты считаем сами для всех текстур —
// так не зависим от генерации на видеокарте (в Firefox она у части текстур давала чёрные/пустые блоки)
export function cutoutMips(data: Uint8Array, w: number, h: number, keep = true): Mip[] {
  const al = new Float32Array(w * h); for (let i = 0; i < al.length; i++) al[i] = data[i * 4 + 3];
  const c0 = cover(al, 1), out: Mip[] = [{ data, width: w, height: h }];
  let src = data, sw = w, sh = h;
  while (sw > 1 || sh > 1) {
    const dw = Math.max(1, sw >> 1), dh = Math.max(1, sh >> 1), d = new Uint8Array(dw * dh * 4), raw = new Float32Array(dw * dh);
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const sx = Math.min(sw - 1, x * 2 + i), sy = Math.min(sh - 1, y * 2 + j), k = (sy * sw + sx) * 4, q = src[k + 3];
        r += src[k] * q; g += src[k + 1] * q; b += src[k + 2] * q; a += q; n++;
      }
      const o = (y * dw + x) * 4; if (a) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = b / a; }
      raw[y * dw + x] = a / n;
    }
    if (!keep) { for (let i = 0; i < raw.length; i++) d[i * 4 + 3] = Math.round(raw[i]); out.push({ data: d, width: dw, height: dh }); src = d; sw = dw; sh = dh; continue; }
    let lo = 0, hi = 16; for (let it = 0; it < 14; it++) { const m = (lo + hi) / 2; if (cover(raw, m) < c0) lo = m; else hi = m; } // доля закрытых — как у оригинала
    const k = Math.abs(cover(raw, lo) - c0) < Math.abs(cover(raw, hi) - c0) ? lo : hi; // ближе к оригиналу (на 4×4 точно не выйдет)
    for (let i = 0; i < raw.length; i++) d[i * 4 + 3] = Math.min(255, Math.round(raw[i] * k));
    out.push({ data: d, width: dw, height: dh }); src = d; sw = dw; sh = dh;
  }
  return out;
}

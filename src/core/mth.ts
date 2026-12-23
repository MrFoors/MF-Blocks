// Mth.sin / Mth.cos — по таблице из 65536 значений, как в игре
const SIN = Float32Array.from({ length: 65536 }, (_, i) => Math.sin(i / 10430.378350470453));
const ix = (v: number) => ((Math.trunc(v) % 65536) + 65536) % 65536;
export const msin = (r: number) => SIN[ix(r * 10430.378350470453)], mcos = (r: number) => SIN[ix(r * 10430.378350470453 + 16384)];

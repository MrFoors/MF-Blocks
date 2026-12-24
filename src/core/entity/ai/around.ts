/** BlockPos.withinBoxByManhattanDistance: клетки вокруг c от ближних к дальним; r — вбок, v — вверх и вниз */
export function* around(c: number[], r: number, v = r) {
  for (let d = 0; d <= r * 2 + v; d++) for (let x = -Math.min(r, d); x <= Math.min(r, d); x++) { const m = Math.min(v, d - Math.abs(x)); for (let y = -m; y <= m; y++) { const z = d - Math.abs(x) - Math.abs(y); if (z <= r) for (const q of z ? [z, -z] : [0]) yield [c[0] + x, c[1] + y, c[2] + q]; } }
}

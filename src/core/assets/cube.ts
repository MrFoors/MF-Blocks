/** коробка как в модели игры (ModelPart.Cube): место на картинке, угол, размер, раздутие, зеркально (левые рука и нога) */
export function cube(u: number, v: number, [x, y, z]: number[], [w, h, d]: number[], g: number, mirror: boolean, tw = 64, th = 32) {
  const X = [x - g, x + w + g], Y = [y - g, y + h + g], Z = [z - g, z + d + g]; if (mirror) X.reverse();
  const P = (a: number, b: number, c: number) => [X[a], Y[b], Z[c]], u1 = u + d, u2 = u1 + w, u4 = u2 + d, v1 = v + d, v2 = v1 + h;
  const faces: [number[][], number, number, number, number, number[]][] = [ // углы, картинка (u0 v0 u1 v1), нормаль
    [[P(1, 0, 1), P(0, 0, 1), P(0, 0, 0), P(1, 0, 0)], u1, v, u2, v1, [0, -1, 0]], [[P(1, 1, 0), P(0, 1, 0), P(0, 1, 1), P(1, 1, 1)], u2, v1, u2 + w, v, [0, 1, 0]],
    [[P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0)], u, v1, u1, v2, [mirror ? 1 : -1, 0, 0]], [[P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0)], u1, v1, u2, v2, [0, 0, -1]],
    [[P(1, 0, 1), P(1, 0, 0), P(1, 1, 0), P(1, 1, 1)], u2, v1, u4, v2, [mirror ? -1 : 1, 0, 0]], [[P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], u4, v1, u4 + w, v2, [0, 0, 1]]];
  const pos: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (const [c, a0, b0, a1, b1, n] of faces) { const b = pos.length / 3; [[a1, b0], [a0, b0], [a0, b1], [a1, b1]].forEach(([s, t], i) => { pos.push(...c[i]); uv.push(s / tw, 1 - t / th); nrm.push(...n); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  return { pos, uv, nrm, idx };
}

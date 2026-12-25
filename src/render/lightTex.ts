// ПРОБА для замера (bench.ts, docs/light.md): свет — объёмной картинкой (по точке на клетку: небо и блоки), её читает шейдер граней кусков.
// Точка чтения — середина клетки перед гранью, видеокарта сама усредняет четыре соседние: плавный свет без лишних треугольников,
// а правка меняет только картинку света — куски не пересобираются.
// ponytail: вся постройка одной картинкой (сторона до 2048); для большого мира — окно вокруг игрока с повтором по кругу
import * as THREE from 'three';
import type { Light } from '../core/world/light.ts';
import type { World } from '../core/world/world.ts';
import { litUni, setLitShader } from './texarr.ts';
import { renderer } from './scene.ts';

let tex: THREE.Data3DTexture | null = null, min = [0, 0, 0], size = [1, 1, 1];
/** заполнить картинку клетками x0…x1 (включая) и т. д. */
function fill(l: Light, out: Uint8Array, a: number[], b: number[]) { let o = 0; for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) for (let x = a[0]; x <= b[0]; x++) { const v = l.at(x, y, z); out[o++] = (v >> 4) * 17; out[o++] = (v & 15) * 17; } }
export function lightTex(l: Light | null, w?: World) {
  tex?.dispose(); tex = null; if (!l || !w) { setLitShader(false); return 0; }
  const b = w.bounds(false)!; min = [b[0] - 1, 0, b[2] - 1]; size = [b[3] - b[0] + 3, b[4] + 3, b[5] - b[2] + 3];
  const d = new Uint8Array(size[0] * size[1] * size[2] * 2); fill(l, d, min, [min[0] + size[0] - 1, size[1] - 1, min[2] + size[2] - 1]);
  tex = new THREE.Data3DTexture(d, size[0], size[1], size[2]); tex.format = THREE.RGFormat; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
  litUni.lightT.value = tex; litUni.lightMin.value.set(min[0], min[1], min[2]); litUni.lightSize.value.set(size[0], size[1], size[2]); setLitShader(true); renderer.initTexture(tex);
  return d.length;
}
/** правка: переписать на видеокарте только коробку клеток */
export function lightBox(l: Light, a: number[], b: number[]) {
  if (!tex) return; const lo = a.map((v, i) => Math.max(v, min[i])), hi = b.map((v, i) => Math.min(v, min[i] + size[i] - 1)), n = hi.map((v, i) => v - lo[i] + 1); if (n.some(v => v < 1)) return;
  const d = new Uint8Array(n[0] * n[1] * n[2] * 2); fill(l, d, lo, hi); const gl = renderer.getContext() as WebGL2RenderingContext;
  renderer.state.bindTexture(gl.TEXTURE_3D, (renderer.properties.get(tex) as any).__webglTexture); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage3D(gl.TEXTURE_3D, 0, lo[0] - min[0], lo[1] - min[1], lo[2] - min[2], n[0], n[1], n[2], gl.RG, gl.UNSIGNED_BYTE, d); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
}

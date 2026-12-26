// Карта в руках и в рамке (MapRenderer, FirstPersonHandsAndItemsRenderer.renderMap): фон, земля и метки — одной командой отрисовки.
// Картинка 192×128: слева — земля (128×128), справа — фон (64×64) и под ним значки меток 8×8. Что на карте, решает client/charts.ts
import * as THREE from 'three';
import * as mc from '../../core/assets/mc.ts';
import { RGBA, type Chart, type Mark } from '../../core/world/charts.ts';
import { litPatch } from '../lit.ts';
import { frameHooks, wake } from '../scene.ts';

export type View = { m: Chart, /** меняется с картинкой */ ver: number, marks: Mark[] };
/** что показывать на карте id: null — такой нет, undefined — ещё читается */
export const view: { of: (id: number) => View | null | undefined } = { of: () => null };
/** номер карты в названии предмета («filled_map#@7») */
export const chartOf = (n: string | null | undefined) => { const m = /map#@(\d+)$/.exec(n ?? ''); return m ? +m[1] : null; };
const W = 192, H = 128, /** эти метки в рамке не видны (showOnItemFrame) */ HAND = /^(player|player_off_map|player_off_limits|red_marker|blue_marker)$/;
/** значок метки → файл (MapDecorationTypes): остальные — как называются */
const FILE: Record<string, string> = { mansion: 'woodland_mansion', monument: 'ocean_monument', ocean_ruin_warm: 'warm_ocean_ruins' }, file = (t: string) => FILE[t] ?? t.replace(/^(banner|village)_(\w+)$/, '$2_$1');
const pics = new Map<string, Promise<Uint32Array | null>>();
const pic = (path: string, n: number) => { let p = pics.get(path); if (!p) pics.set(path, p = mc.picture(path).then(b => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!; g.drawImage(b, 0, 0, n, n); return new Uint32Array(g.getImageData(0, 0, n, n).data.buffer); }).catch(() => null)); return p; };

/** без теней от поворота, как в игре (RenderTypes.text): только свет места */
function plain(map: THREE.Texture) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: .1, transparent: true, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'chart';
  m.onBeforeCompile = (s, r) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = diffuseColor.rgb;\n#include <opaque_fragment>'); litPatch(s, r); s.fragmentShader = s.fragmentShader.replace('diffuseColor.rgb * vLit.w', 'diffuseColor.rgb'); }; return m;
}
type Sheet = { px: Uint32Array, tex: THREE.DataTexture, mat: THREE.Material, ver: number, slots: Map<string, number>, checked?: boolean };
const sheets = new Map<string, Sheet>();
/** картинка карты; у пустой (данных нет) — только фон */
function sheet(id: number, known: boolean): Sheet {
  const key = mc.packId + '|' + (known ? id : ''); let s = sheets.get(key); if (s) return s;
  const px = new Uint32Array(W * H), tex = new THREE.DataTexture(new Uint8Array(px.buffer), W, H); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
  sheets.set(key, s = { px, tex, mat: plain(tex), ver: -1, slots: new Map() });
  pic(known ? 'map/map_background_checkerboard' : 'map/map_background', 64).then(b => { if (b) put(s!, b, 128, 0, 64); });
  if (sheets.size > 64) { const [k, o] = sheets.entries().next().value!; o.tex.dispose(); o.mat.dispose(); sheets.delete(k); } // ponytail: стена больше чем из 64 карт перекрашивается по кругу
  return s;
}
function put(s: Sheet, from: Uint32Array, x: number, y: number, n: number) { for (let r = 0; r < n; r++) s.px.set(from.subarray(r * n, r * n + n), (y + r) * W + x); s.tex.needsUpdate = true; wake(); }
/** место значка на картинке */
function slot(s: Sheet, type: string): number {
  let i = s.slots.get(type); if (i !== undefined) return i; i = s.slots.size; s.slots.set(type, i); if (i < 64) pic('map/decorations/' + file(type), 8).then(b => { if (b) put(s, b, 128 + i! % 8 * 8, 64 + (i! >> 3) * 8, 8); }); return i;
}
/** карта предметом: в руках (с фоном и всеми метками) или в рамке. Координаты — точки карты: x вправо, y вниз, лицом к −z */
export class ChartMesh extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  chart: number; private framed: boolean; private was = ''; private quads = 0;
  constructor(id: number, framed = false) { super(new THREE.BufferGeometry(), HIDDEN); this.chart = id; this.framed = framed; this.frustumCulled = false; this.visible = false; }
  /** перед кадром: показать, что изменилось; true — изменилось */
  refresh(): boolean {
    const v = view.of(this.chart); if (v === undefined || !v && this.framed) { const was = this.visible; this.visible = false; return was; }
    const s = sheet(this.chart, !!v); let now = !this.visible || this.material !== s.mat; this.visible = true; this.material = s.mat;
    if (v && s.ver !== v.ver) { s.ver = v.ver; for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) s.px[y * W + x] = RGBA[v.m.c[y * 128 + x]]; s.tex.needsUpdate = true; now = true; }
    const l = (v?.marks ?? []).filter(m => !this.framed || !HAND.test(m.type)), key = JSON.stringify(l) + !!v; if (key === this.was) return now; this.was = key; this.build(s, l, !!v); return true;
  }
  private build(s: Sheet, l: Mark[], known: boolean) {
    const pos: number[] = [], uv: number[] = [], box = (x0: number, y0: number, x1: number, y1: number, u: number, v: number, n: number) => { pos.push(x0, y1, 0, x1, y1, 0, x1, y0, 0, x0, y0, 0); uv.push(u, v + n, u + n, v + n, u + n, v, u, v); };
    if (!this.framed) box(-7, -7, 135, 135, 128, 0, 64); if (known) box(0, 0, 128, 128, 0, 0, 128);
    for (const m of l) { const i = slot(s, m.type); if (i > 63) continue; const a = m.rot * Math.PI / 8, c = Math.cos(a) * 4, d = Math.sin(a) * 4, u = 128 + i % 8 * 8, v = 64 + (i >> 3) * 8;
      for (const [x, y, p, q] of [[-1, 1, 0, 0], [1, 1, 8, 0], [1, -1, 8, 8], [-1, -1, 0, 8]]) { const X = x - .125, Y = y + .125; pos.push(m.x / 2 + 64 + X * c - Y * d, m.y / 2 + 64 + X * d + Y * c, 0); uv.push(u + p, v + q); } }
    // ponytail: имена флагов на карте не подписываются
    const g = this.geometry, n = pos.length / 12; if (n !== this.quads) { this.quads = n; g.dispose(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.map((t, i) => t / (i & 1 ? H : W)), 2));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 2 ? -1 : 0), 3)); g.setIndex(Array.from({ length: n * 6 }, (_, i) => (i / 6 | 0) * 4 + [0, 1, 2, 0, 2, 3][i % 6])); return; }
    const p = g.attributes.position as THREE.BufferAttribute, t = g.attributes.uv as THREE.BufferAttribute; p.set(pos); t.set(uv.map((q, i) => q / (i & 1 ? H : W))); p.needsUpdate = t.needsUpdate = true;
  }
}
/** карта в окне (GuiGraphicsExtractor.map): земля и метки, видные в рамке */
export async function paintChart(c: HTMLCanvasElement, v: View) {
  c.width = c.height = 256; const g = c.getContext('2d')!, small = document.createElement('canvas'); small.width = small.height = 128; const px = new Uint32Array(128 * 128); for (let i = 0; i < px.length; i++) px[i] = RGBA[v.m.c[i]];
  small.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer), 128, 128), 0, 0); g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, 256, 256);
  for (const m of v.marks) { if (HAND.test(m.type)) continue; const p = await pic('map/decorations/' + file(m.type), 8); if (!p) continue; const i = document.createElement('canvas'); i.width = i.height = 8; i.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.slice().buffer), 8, 8), 0, 0);
    g.setTransform(2, 0, 0, 2, m.x + 128, m.y + 128); g.rotate(m.rot * Math.PI / 8); g.scale(4, 4); g.translate(-.125, .125); g.scale(1, -1); g.drawImage(i, -1, -1, 2, 2); g.resetTransform(); }
}
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
/** карты в рамках: какие сейчас стоят */
const framed = new Set<ChartMesh>(); let look = 0;
/** карта в рамке (ItemFrameRenderer): поворот — по четверти; место — как у предмета в рамке */
export function framedChart(id: number, rot: number): THREE.Object3D {
  const m = new ChartMesh(id, true); m.matrixAutoUpdate = false; m.matrix.makeRotationZ((rot % 4 * 90 + 180) * Math.PI / 180).premultiply(new THREE.Matrix4().makeTranslation(0, 0, .4375)).multiply(new THREE.Matrix4().makeScale(1 / 128, 1 / 128, 1 / 128)).multiply(new THREE.Matrix4().makeTranslation(-64, -64, -1));
  framed.add(m); m.refresh(); return m;
}
const tick = (now: number) => { if (!framed.size || now - look < 100) return false; look = now; let any = false; for (const m of framed) { let o: THREE.Object3D | null = m; while (o.parent) o = o.parent; if (o === m || !(o as THREE.Scene).isScene) { if (m.userData.old) { framed.delete(m); m.geometry.dispose(); } m.userData.old = true; continue; } m.userData.old = false; any = m.refresh() || any; } return any; };
tick.tag = 'карты в рамках'; frameHooks.push(tick);

// Узоры на флагах (BannerRenderer.submitPatterns). В игре каждый узор — отдельный слой поверх полотна; здесь слои сложены в одну картинку (mc.ts: flagTex), она — слой массива текстур,
// и все флаги с узорами — один вызов отрисовки поверх обычных полотен. Флаг без узоров рисуется как раньше, блоком
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { bes, beListeners, besLoaded, cellListeners } from '../core/world/bes.ts';
import { isBanner, type Banner } from '../core/world/banner.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { litPatch } from './lit.ts';
import { frameHooks, scene, wake } from './scene.ts';

const PX = 64 * 64 * 4, WALL: Record<string, number> = { north: 0, east: 90, south: 180, west: 270 };
/** картинки: ключ → слой (0…); ponytail: ненужные не освобождаются, больше 256 разных флагов — остальные без узора */
const slots = new Map<string, number>(); let cap = 8, data = new Uint8Array(PX * cap), tex = make(); const uni = { value: tex };
function make() { const t = new THREE.DataArrayTexture(data as any, 64, 64, cap); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }
function slotOf(p: string): number {
  let i = slots.get(p); if (i !== undefined) return i; if (slots.size >= 256) return -1; slots.set(p, i = slots.size); const n = i;
  if (n >= cap) { const d = new Uint8Array(PX * (cap *= 2)); d.set(data); data = d; tex.dispose(); uni.value = tex = make(); }
  mc.texture(p).then((t: any) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false; g.scale(1, -1); g.drawImage(t.userData.canvas, 0, -64, 64, 64); data.set(g.getImageData(0, 0, 64, 64).data, n * PX); tex.needsUpdate = true; wake(); }); return i; // ponytail: паки с картинками крупнее 64 — уменьшаются
}
const mat = new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 /* само полотно в куске уже сдвинуто к глазу на −1, −4 */, map: (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })() });
mat.customProgramCacheKey = () => 'flag'; // у обычных материалов ключ общий (lit.ts): без своего взялся бы чужой шейдер
mat.onBeforeCompile = (s, r) => { litPatch(s, r); s.uniforms.flagArr = uni; s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nattribute float layer; varying float vLayer;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvLayer = layer;');
  s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', 'uniform highp sampler2DArray flagArr; varying float vLayer;').replace('#include <map_fragment>', 'vec4 tc = texture(flagArr, vec3(vMapUv, vLayer)); if (tc.a < .5) discard; diffuseColor *= vec4(tc.rgb, 1.);'); };
/** полотно, центр — в нуле (из модели блока — та же развёртка) */
let cloth: THREE.BufferGeometry | null = null, asked = false;
const load = () => { if (asked) return; asked = true; mc.template('minecraft:white_banner[rotation=8]').then((t: any) => { const g = t.parts.find((p: any) => p.mat.color.getHex() !== 0xffffff).geo.clone(); g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z); g.scale(1.004, 1.002, 1.2); cloth = g; stale = true; wake(); }).catch(e => { asked = false; mc.noteErr(e); }); };

type One = { p: THREE.Vector3, m: THREE.Matrix4, slot: number, state: string };
const flags = new Map<string, One>(); let stale = false, cut = NaN, pack = '', mesh: THREE.InstancedMesh | null = null, layer: THREE.InstancedBufferAttribute;
function look(k: string) {
  const d = bes.get(k) as Banner | undefined, s = world.get(k); if (!d?.patterns || !isBanner(s)) { if (flags.delete(k)) stale = true; return; } load();
  const { name, props } = mc.parse(s!), wall = name.includes('_wall_'), a = wall ? WALL[props.facing] ?? 0 : (+props.rotation || 0) * 22.5 + 180, [x, y, z] = k.split(',').map(Number), p = new THREE.Vector3(x, y, z);
  const slot = slotOf(mc.flagTexOf(name.replace(/^minecraft:/, '').replace(/_(wall_)?banner$/, ''), d.patterns)); if (slot < 0) return;
  flags.set(k, { p, slot, state: s!, m: new THREE.Matrix4().makeRotationY(-a * Math.PI / 180).setPosition(p).multiply(new THREE.Matrix4().makeTranslation(0, (wall ? 1.335 : 13.335) / 16 - .5, (wall ? 14.335 : 6.665) / 16 - .5)) }); stale = true; // как BANNER в mc.ts
}
const reset = () => { flags.clear(); stale = true; for (const [k, d] of bes) if ((d as Banner).patterns) look(k); };
beListeners.add(k => { if (flags.has(k) || (bes.get(k) as Banner | undefined)?.patterns) look(k); }); besLoaded.add(reset);
cellListeners.add(() => { for (const [k, f] of flags) if (world.get(k) !== f.state) look(k); for (const k of late) if (world.get(k)) { late.delete(k); look(k); } }); const late = new Set<string>();
beListeners.add(k => { if ((bes.get(k) as Banner | undefined)?.patterns && !world.get(k)) late.add(k); }); // данные пришли раньше блока
frameHooks.push(Object.assign(() => {
  if (pack !== mc.packId) { pack = mc.packId; slots.clear(); reset(); } if (!stale && cut === st.cutY) return false; if (!cloth && flags.size) return false; stale = false; cut = st.cutY;
  if (!mesh || flags.size > mesh.instanceMatrix.count) { if (!flags.size) return false; if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh.dispose(); } const n = Math.max(16, flags.size * 2), g = cloth!.clone(); g.setAttribute('layer', layer = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); mesh = new THREE.InstancedMesh(g, mat, n); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; scene.add(mesh); }
  let i = 0; for (const f of flags.values()) { if (f.p.y > cut) continue; mesh.setMatrixAt(i, f.m); layer.array[i++] = f.slot; } mesh.count = i; mesh.visible = i > 0; mesh.instanceMatrix.needsUpdate = layer.needsUpdate = true; return true;
}, { tag: 'узоры флагов' }));

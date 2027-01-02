// Лучи маяков (BeaconRenderer). В игре у каждого куска луча свои восемь прямоугольников — здесь все лучи мира — два вызова: плотная середина и свечение вокруг.
// Крутит их и двигает картинку видеокарта, процессор только отбирает лучи в кадре (вне экрана не рисуются — идея FeyTweaks). Дальше 96 блоков луч толще, как в игре
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { besLoaded } from '../core/world/bes.ts';
import { isLamp } from '../core/world/block/entity/beacon.ts';
import { world } from '../editor/edit.ts';
import { st } from '../client/state.ts';
import { cam, frameHooks, gfx, scene, wake } from './scene.ts';

type Beam = { x: number, y: number, z: number, levels: number, rays: { color: THREE.Color, from: number, high: number }[], box: THREE.Box3 };
const beams = new Map<string, Beam>(), TOP = 2048;
/** уровень маяка — окну */ export const levelOf = (k: string) => beams.get(k)?.levels ?? 0;
/** кто следит за уровнем (открытое окно) */ export const beamHooks: { change: () => void, /** зажёгся */ lit?: (at: number[], levels: number) => void } = { change: () => {} };
/** от ядра: клетка, уровень, цвет и высота кусков */
export function setBeam([x, y, z, levels, ...l]: number[]) {
  const k = `${x},${y},${z}`, was = beams.get(k)?.levels ?? 0, rays: Beam['rays'] = []; let at = 0; for (let i = 0; i < l.length; i += 2) { rays.push({ color: new THREE.Color(l[i]), from: at, high: i + 2 >= l.length ? TOP : l[i + 1] }); at += l[i + 1]; }
  if (levels || rays.length) beams.set(k, { x, y, z, levels, rays, box: new THREE.Box3(new THREE.Vector3(x - 1, y - .5, z - 1), new THREE.Vector3(x + 1, y + TOP, z + 1)) }); else beams.delete(k); stale = true; beamHooks.change(); wake(); if (levels && !was) beamHooks.lit?.([x, y, z], levels);
}
/** луч врат Края (TheEndGatewayRenderer): открылись — 10 секунд, прошли — 2; вырастает и опадает. ponytail: толщина — как у маяка, в игре луч на треть тоньше */
const flares = new Map<string, { x: number, y: number, z: number, born: boolean, from: number }>();
export function flare(x: number, y: number, z: number, born: boolean) { flares.set(`rift:${x},${y},${z}`, { x, y, z, born, from: performance.now() }); wake(); }
function flicker(now: number) {
  for (const [k, f] of flares) { const t = (now - f.from) / (f.born ? 10000 : 2000); if (t >= 1) { flares.delete(k); beams.delete(k); stale = true; continue; } const h = Math.floor(Math.sin(Math.max(0, t) * Math.PI) * (f.born ? 255 : 50));
    beams.set(k, { ...f, levels: 0, rays: h ? [{ color: new THREE.Color(f.born ? 0xc74ebd : 0x8932b8), from: -h, high: h * 2 }] : [], box: new THREE.Box3(new THREE.Vector3(f.x - 1, f.y - h, f.z - 1), new THREE.Vector3(f.x + 1, f.y + h, f.z + 1)) }); stale = true; }
}
besLoaded.add(() => { flares.clear(); beams.clear(); stale = true; }); // другой мир — ядро пришлёт свои
const time = { value: 0 }, tex = { value: null as THREE.Texture | null };
/** r — толщина: середина 0,2 (крутится), свечение 0,25 */
const make = (glow: boolean) => new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog]), fog: true, transparent: glow, depthWrite: !glow, side: glow ? THREE.FrontSide : THREE.DoubleSide,
  vertexShader: `attribute vec4 ray; attribute vec3 tint; uniform float time; varying vec2 vU; varying vec3 vC; varying vec3 vAt;
    #include <common>
    #include <fog_pars_vertex>
    void main() {
      float k = max(1., distance(cameraPosition.xz, ray.xz) / 96.), r = ${glow ? '.25' : '.2'} * k, scroll = -time, off = fract(scroll * .2 - floor(scroll * .1)), high = instanceHigh;
      vec2 p = position.xz * ${glow ? '2. * r' : 'r * 1.4142135'}; ${glow ? '' : 'float a = radians(time * 2.25); p = vec2(p.x * cos(a) + p.y * sin(a), -p.x * sin(a) + p.y * cos(a));'}
      vec4 mvPosition = viewMatrix * vec4(ray.x + p.x, ray.y + ray.w + position.y * high, ray.z + p.y, 1.);
      vU = vec2(uv.x, -1. + off + position.y * high * ${glow ? '1.' : '.5 / r'}); vC = tint; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      vAt = mvPosition.xyz;
    }`.replace('attribute vec3 tint;', 'attribute vec3 tint; attribute float instanceHigh;'),
  fragmentShader: `uniform sampler2D map; varying vec2 vU; varying vec3 vC; varying vec3 vAt;
    #include <common>
    #include <fog_pars_fragment>
    void main() { gl_FragColor = vec4(texture2D(map, vU).rgb * vC, ${glow ? '32. / 255.' : '1.'});
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`.replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replaceAll('vFogDepth', 'length(vAt)')), // туман — от самой точки: между концами длинного луча он считался неверно, и у врат луч пропадал целиком
});
let room = 0, meshes: THREE.Mesh[] = [], stale = true, ray: THREE.InstancedBufferAttribute, tint: THREE.InstancedBufferAttribute, high: THREE.InstancedBufferAttribute;
/** четыре стенки без верха и низа; u — вдоль стенки */
function walls() {
  const c = [[-.5, -.5], [-.5, .5], [.5, .5], [.5, -.5]], pos: number[] = [], uv: number[] = [], idx: number[] = [];
  c.forEach((a, i) => { const b = c[(i + 1) % 4], n = i * 4; pos.push(a[0], 0, a[1], b[0], 0, b[1], b[0], 1, b[1], a[0], 1, a[1]); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
function grow(n: number) {
  room = Math.max(16, room * 2, n); ray = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4); tint = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3); high = new THREE.InstancedBufferAttribute(new Float32Array(room), 1);
  const g = walls(); g.setAttribute('ray', ray); g.setAttribute('tint', tint); g.setAttribute('instanceHigh', high); if (meshes.length) { meshes[0].geometry.dispose(); for (const m of meshes) m.geometry = g; return; }
  meshes = [false, true].map(glow => { const mat = make(glow); mat.uniforms.time = time; mat.uniforms.map = tex; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = glow ? 4 : 0; scene.add(m); return m; });
  mc.texture('entity/beacon/beacon_beam').then((t: any) => { const q = t.clone() as THREE.Texture; q.wrapS = q.wrapT = THREE.RepeatWrapping; q.needsUpdate = true; tex.value = q; stale = true; wake(); }).catch(mc.noteErr);
}
const fr = new THREE.Frustum(), pv = new THREE.Matrix4(), was = new THREE.Matrix4(); let cut = NaN, sweep = 0;
/** для замера */ export const beamStats = { shown: 0, calls: 0 };
frameHooks.push(now => {
  if (flares.size) flicker(performance.now()); if (!beams.size && !stale) return false; if (now - sweep > 1000) { sweep = now; for (const [k] of beams) if (!flares.has(k) && !isLamp(world.get(k))) { beams.delete(k); stale = true; } }
  if (gfx.anim) time.value = now / 50 % 40; pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  if (stale || !pv.equals(was) || cut !== st.cutY) {
    stale = false; was.copy(pv); cut = st.cutY; fr.setFromProjectionMatrix(pv); const l = [...beams.values()].filter(b => b.rays.length && b.y <= st.cutY && fr.intersectsBox(b.box)), n = l.reduce((s, b) => s + b.rays.length, 0); if (n > room) grow(n); let i = 0;
    for (const b of l) for (const r of b.rays) { ray.setXYZW(i, b.x, b.y - .5, b.z, r.from); tint.setXYZ(i, r.color.r, r.color.g, r.color.b); high.setX(i++, r.high); }
    if (meshes.length) { ray.needsUpdate = tint.needsUpdate = high.needsUpdate = true; (meshes[0].geometry as THREE.InstancedBufferGeometry).instanceCount = n; for (const m of meshes) m.visible = n > 0 && !!tex.value; } beamStats.shown = n; beamStats.calls = n ? 2 : 0;
  }
  return flares.size > 0 || beamStats.shown > 0 && gfx.anim;
});
if ((import.meta as any).env?.DEV) (globalThis as any).mfbBeams = beamStats;

// Небо «Прогулки» (SkyRenderer, CloudRenderer, AtmosphericFogEnvironment): купол, закат, солнце, луна с фазами, звёзды, облака. Числа — core/world/day.ts.
// В редакторе — прежний ровный фон. Скорость: купол, солнце и звёзды лежат на самой дальней глубине и рисуются после блоков — за стенами не стоят ничего
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { GameRandom } from '../core/random.ts';
import { BIOMES } from '../core/world/biomes.ts';
import { CLOUD_Y, END_LOOK, endFlash, FOG_COLOR, look, moonPhase, skyColor, skyShine } from '../core/world/day.ts';
import { me } from '../client/item/item.ts';
import { DIM, SOLO } from '../client/state.ts';
import { dayTime } from '../client/day.ts';
import { levels } from '../client/weather.ts';
import { world } from '../editor/edit.ts';
import { cam, frameHooks, gfx, grid, scene, shadowFloor, dist } from './scene.ts';
import { mood as boss } from '../client/ui/bossBar.ts';
import { sound } from '../client/sound.ts';
import { flashing } from './lightning.ts';
import { early, lit, mood } from './lit.ts';

/** фон сцены: в редакторе — ровный, в прогулке — цвет дымки у горизонта. Его же гасит «Тьма» (client/darkness.ts) */
export const backdrop = (scene.background as THREE.Color).clone(); const plain = backdrop.clone(), bare = (c => [c.r, c.g, c.b])(plain.clone().convertLinearToSRGB());
/** «Тьма» и дракон: во сколько раз темнее небо, где кончается туман */
export const tone = { /** под водой — цвет тумана */ water: null as number[] | null, k: 1, end: Infinity };
const FAR = 'gl_Position.z = gl_Position.w;', root = new THREE.Group(); root.name = 'sky'; root.visible = false; scene.add(root);
const mat = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ depthWrite: false, side: THREE.DoubleSide, ...o });
function put(g: THREE.BufferGeometry, m: THREE.Material, order: number, to: THREE.Object3D = root) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; to.add(o); return o; }
const verts = (l: number[], size = 3) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(l, size));

// купол: диск неба на высоте 16 радиусом 512 уходит в дымку на расстоянии end; ниже горизонта — только дымка
const dome = { sky: lit.litSky, fog: { value: new THREE.Vector3() }, end: lit.litEnd };
put(verts([-1, -1, 0, 3, -1, 0, -1, 3, 0]), mat({ uniforms: dome,
  vertexShader: 'varying vec3 d; void main(){ d = transpose(mat3(viewMatrix)) * vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.); gl_Position = vec4(position.xy, 1., 1.); }',
  fragmentShader: 'varying vec3 d; uniform vec3 sky, fog; uniform float end; void main(){ float h = d.y / length(d.xz); float r = 16. / max(h, 1e-4); gl_FragColor = vec4(r > 512. ? fog : mix(sky, fog, min((16. + r * .969) / end, 1.)), 1.); }' }), 1e3);

// закат: веер в сторону солнца, чем он ярче, тем выше
const glow = { color: { value: new THREE.Vector4() } }, fan: number[] = [], rim = (i: number) => { const a = i * Math.PI / 8; return [Math.sin(a) * 120, Math.cos(a) * 120, -Math.cos(a) * 40]; };
for (let i = 0; i < 16; i++) fan.push(0, 100, 0, ...rim(i), ...rim(i + 1));
const sunset = put(verts(fan), mat({ transparent: true, uniforms: glow, vertexShader: `varying float a; void main(){ a = position.y == 100. && position.x == 0. ? 1. : 0.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); ${FAR} }`,
  fragmentShader: 'varying float a; uniform vec4 color; void main(){ gl_FragColor = vec4(color.rgb, color.a * a); }' }), -1003);

// солнце 60×60 и луна 40×40 в ста блоках; картинка прибавляется к небу
const quad = (s: number, flip: boolean) => { const g = verts([-s, 100, -s, s, 100, -s, s, 100, s, -s, 100, s]); g.setIndex([0, 1, 2, 0, 2, 3]); const [a, b] = flip ? [1, 0] : [0, 1]; g.setAttribute('uv', new THREE.Float32BufferAttribute([a, a, b, a, b, b, a, b], 2)); return g; };
const axis = new THREE.Group(); axis.rotation.y = -Math.PI / 2; root.add(axis);
function body(size: number, flip: boolean) {
  const u = { map: { value: null as THREE.Texture | null }, a: { value: 1 } }, m = mat({ transparent: true, blending: THREE.AdditiveBlending, uniforms: u, vertexShader: `varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); ${FAR} }`,
    fragmentShader: 'varying vec2 q; uniform sampler2D map; uniform float a; void main(){ vec4 c = texture2D(map, q); gl_FragColor = vec4(c.rgb, c.a * a); }' });
  const o = put(quad(size, flip), m, -1002, axis); o.visible = false; return { o, u };
}
const sun = body(30, false), moon = body(20, true);
const PHASES = ['full_moon', 'waning_gibbous', 'third_quarter', 'waning_crescent', 'new_moon', 'waxing_crescent', 'first_quarter', 'waxing_gibbous'], pics = new Map<string, THREE.Texture>();
/** картинка из игры как есть (без пересчёта цвета), строки сверху вниз */
function pic(path: string) { let t = pics.get(path); if (!t) { pics.set(path, t = new THREE.Texture()); const p = t; Object.assign(p, { flipY: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, generateMipmaps: false });
  mc.picture(path).then(i => { p.image = i; p.needsUpdate = true; }).catch(e => console.error(path, e)); } return t; }

// Край (renderEndSky, renderEndFlash): куб из одной картинки, повторённой 16 раз; вспышка 120×120 — сила и в цвете, и в прозрачности
const endU = { map: { value: null as THREE.Texture | null }, k: { value: 1 } }, endSky = put((() => {
  const p: number[] = [], uv: number[] = [], ix: number[] = [], m = new THREE.Matrix4(), v = new THREE.Vector3(), H = Math.PI / 2;
  for (const [x, z] of [[0, 0], [H, 0], [-H, 0], [Math.PI, 0], [0, H], [0, -H]]) { const n = p.length / 3; m.makeRotationFromEuler(new THREE.Euler(x, 0, z)); for (const [a, b] of [[-1, -1], [-1, 1], [1, 1], [1, -1]]) { p.push(...v.set(a * 100, -100, b * 100).applyMatrix4(m)); uv.push(a < 0 ? 0 : 16, b < 0 ? 0 : 16); } ix.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  const g = verts(p); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g;
})(), mat({ uniforms: endU, vertexShader: `varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); ${FAR} }`, fragmentShader: 'varying vec2 q; uniform sampler2D map; uniform float k; void main(){ gl_FragColor = vec4(texture2D(map, q).rgb * (40. / 255.) * k, 1.); }' }), 1001); endSky.visible = false;
const flare = body(60, false); root.add(flare.o); flare.o.rotation.order = 'YXZ'; let boomed = 0;

// звёзды: 1500 попыток от зерна игры 10842, остаются попавшие в шар
const starU = { a: { value: 0 } }; const stars = put((() => {
  const r = new GameRandom(10842n), p: number[] = [], ix: number[] = [], v = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 1500; i++) {
    v.set(r.float() * 2 - 1, r.float() * 2 - 1, r.float() * 2 - 1); const s = .15 + r.float() * .1, l = v.lengthSq(); if (l <= .01 || l >= 1) continue; v.setLength(100);
    const a = -r.double() * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); Z.copy(v).negate().normalize(); X.crossVectors(UP, Z).normalize(); Y.crossVectors(Z, X); const k = p.length / 3;
    for (const [x, y] of [[s, -s], [s, s], [-s, s], [-s, -s]]) { const q = v.clone().addScaledVector(X, x * c - y * n).addScaledVector(Y, x * n + y * c); p.push(q.x, q.y, q.z); } ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = verts(p); g.setIndex(ix); return g;
})(), mat({ transparent: true, blending: THREE.AdditiveBlending, uniforms: starU, vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); ${FAR} }`, fragmentShader: 'uniform float a; void main(){ gl_FragColor = vec4(a, a, a, a); }' }), -1001, axis);

// облака: карта 256×256, клетка 12×4×12 блоков, плывут на запад 0,6 блока в секунду. Сетку вокруг игрока пересобираем, когда он сменил клетку (сами — раз в 20 с)
let reach = 640, N = 54; const CELL = 12; // ponytail: в игре по умолчанию видно на 2048 — на телефоне втрое ближе, край тает в небе
const cloudU = { color: { value: new THREE.Vector4() }, end: { value: 640 } }, cloudG = new THREE.BufferGeometry(), clouds = put(cloudG, new THREE.ShaderMaterial({ transparent: true, side: THREE.FrontSide, uniforms: cloudU,
  vertexShader: 'attribute vec4 cell; varying vec2 k; void main(){ vec4 p = modelMatrix * vec4(cell.xyz, 1.); k = vec2(cell.w, distance(p.xyz, cameraPosition)); gl_Position = projectionMatrix * viewMatrix * p; }',
  fragmentShader: 'varying vec2 k; uniform vec4 color; uniform float end; void main(){ float a = color.a * (1. - min(k.y / end, 1.)); /* без discard: с ним видеокарта телефона не отбрасывает закрытые грани заранее, а облака — это грани в несколько слоёв. Прозрачное и так не видно */ gl_FragColor = vec4(color.rgb * k.x, a); }' }), 1e3, scene); clouds.visible = false;
let map: Uint8Array | null = null, mapping = false, built = '';
clouds.name = 'clouds';
function loadClouds() { if (mapping) return; mapping = true; mc.picture('environment/clouds').then(i => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, 256, 256).data; map = new Uint8Array(65536).map((_, j) => d[j * 4 + 3] >= 10 ? 1 : 0); }).catch(e => console.error('облака', e)); }
// грани клетки: углы против часовой снаружи; яркость — как у граней в игре
const FACES = { down: [.7, [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], up: [1, [0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], north: [.8, [0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], south: [.8, [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], west: [.9, [0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], east: [.9, [1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] } as const;
let buf = new Float32Array(0), used = 0;
function face(f: keyof typeof FACES, x: number, z: number, inside = false, /** плоское облако: всё на нижней высоте, светлое */ flat = false) {
  if (used + 16 > buf.length) { const b = new Float32Array(Math.max(65536, buf.length * 2)); b.set(buf); buf = b; }
  const F = FACES[f]; for (let i = 1; i <= 4; i++) { const c = F[inside ? 5 - i : i] as readonly number[]; buf[used++] = (x + c[0]) * CELL; buf[used++] = flat ? 0 : c[1] * 4; buf[used++] = (z + c[2]) * CELL; buf[used++] = flat ? 1 : F[0]; }
}
/** where: 1 — игрок ниже облаков, 0 — внутри, −1 — выше. Ближние клетки — первыми: дальние грани за ними отсечёт глубина */
export function buildClouds(cx: number, cz: number, where: number, flat = false) {
  used = 0; const full = (x: number, z: number) => map![(cz + z & 255) << 8 | cx + x & 255];
  for (let ring = 0; ring <= 2 * N; ring++) for (let x = -Math.min(ring, N); x <= Math.min(ring, N); x++) { const d = ring - Math.abs(x); if (d > N || x * x + d * d > N * N) continue;
    for (const z of d ? [-d, d] : [0]) { if (!full(x, z)) continue; if (flat) { face(where === -1 ? 'up' : 'down', x, z, false, true); continue; } // «Быстро»: одна грань на клетку
      if (where !== 1) face('up', x, z); if (where !== -1) face('down', x, z); if (z > 0 && !full(x, z - 1)) face('north', x, z); if (z < 0 && !full(x, z + 1)) face('south', x, z); if (x > 0 && !full(x - 1, z)) face('west', x, z); if (x < 0 && !full(x + 1, z)) face('east', x, z);
      if (Math.abs(x) <= 1 && Math.abs(z) <= 1) for (const f of Object.keys(FACES) as (keyof typeof FACES)[]) face(f, x, z, true); } }
  const quads = used / 16; let ix = cloudG.index; if (!ix || ix.count < quads * 6) { const a = new Uint32Array(Math.ceil(quads * 1.5) * 6); for (let i = 0, v = 0; i < a.length; v += 4) { a[i++] = v; a[i++] = v + 1; a[i++] = v + 2; a[i++] = v; a[i++] = v + 2; a[i++] = v + 3; } cloudG.setIndex(ix = new THREE.BufferAttribute(a, 1)); }
  const old = cloudG.getAttribute('cell') as THREE.BufferAttribute | undefined;
  if (!old || old.array.length < used) { cloudG.dispose(); cloudG.setAttribute('cell', new THREE.BufferAttribute(new Float32Array(Math.ceil(used * 1.5)), 4).setUsage(THREE.DynamicDrawUsage)); }
  const at = cloudG.getAttribute('cell') as THREE.BufferAttribute; at.array.set(buf.subarray(0, used)); at.clearUpdateRanges?.(); at.addUpdateRange?.(0, used); at.needsUpdate = true; cloudG.setDrawRange(0, quads * 6); return quads;
}

// цвет неба биома под камерой меняется плавно, а не рывком на границе
const biome = { sky: [0, 0, 0], fog: [0, 0, 0], at: 0 }, split = (v: number) => [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
function tint(now: number) {
  const p = cam.position, i = BIOMES.get(world.biomeAt(Math.floor(p.x + .5), Math.max(0, Math.floor(p.y + .5)), Math.floor(p.z + .5)).replace('minecraft:', '')), S = i?.sky != null ? split(i.sky) : skyColor(i?.t ?? .8), F = split(i?.fog ?? FOG_COLOR), k = biome.at ? Math.min(1, (now - biome.at) / 1000) : 1;
  biome.at = now; for (let j = 0; j < 3; j++) { biome.sky[j] += (S[j] - biome.sky[j]) * k; biome.fog[j] += (F[j] - biome.fog[j]) * k; }
}
// Небо стоит вокруг камеры — ставим его, когда камера уже на месте этого кадра. Раньше ставили до её шага: в полёте Луна отставала на кадр, а кадры разной длины — и она дрожала (заметил пользователь 2026-12-31)
early.push(() => { root.position.copy(cam.position); });
let shown = false, wet = 0, storm = 0; const fwd = new THREE.Vector3(), D = Math.PI / 180;
frameHooks.push(Object.assign(now => {
  if (!me.w) { if (shown) { shown = root.visible = clouds.visible = false; grid.visible = true; backdrop.copy(plain); (scene.background as THREE.Color).copy(plain); scene.fog?.color.copy(plain); biome.at = 0; Object.assign(mood, { sky: [1, 1, 1], k: 1, sun: 1 }); (shadowFloor.material as THREE.Material).opacity = .35; } return false; }
  if (!shown) { shown = root.visible = true; grid.visible = false; loadClouds(); }
  const t = dayTime(), p = cam.position; [wet, storm] = levels(); tint(now);
  const zap = flashing(), l = look(t, wet, biome.sky, biome.fog, storm); if (zap) l.sky = l.sky.map((v, i) => v + ([.8, .8, 1][i] - v) * .45); const far = Math.min(512, dist() || 256, tone.end), dim = tone.k;
  { const s = skyShine(t, wet, storm); mood.sky = s.rgb; mood.k = zap ? 1 : s.k; mood.sun = s.sun; (shadowFloor.material as THREE.Material).opacity = lit.litOn.value ? .35 * s.sun : .35; } // свет блоков, теней и неба — по одним часам
  // дымка у горизонта: в сторону заката — его цвета; немного цвета самого неба (AtmosphericFogEnvironment)
  cam.getWorldDirection(fwd); let F = l.fog; const west = Math.sin(l.sun * D) > 0 ? -1 : 1, face = fwd.x * west * l.glow[3], mix = (k: number, a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * k); if (face > 0) F = mix(face, F, l.glow);
  const near = Math.max(0, Math.min(1, Math.min(512, dist() || 256) / 16 / 32)), S = wet ? l.sky.map((v, i) => v * (1 - wet * (i < 2 ? .5 : .4))) : l.sky; F = mix(1 - (.25 + .75 * near) ** .25, F, S);
  const hell = DIM === 'the_nether'; if (hell) { F = mix(1 - (.25 + .75 * near) ** .25, biome.fog, [0, 0, 0]); mood.k = mood.sun = 0; } // Skybox.NONE: ни неба, ни света от него, вокруг — туман биома
  const end = DIM === 'the_end'; endSky.visible = end && !tone.water; flare.o.visible = false;
  if (end) { F = mix(1 - (.25 + .75 * near) ** .25, END_LOOK.fog, [0, 0, 0]); const f = endFlash(t); mood.sky = END_LOOK.shine; mood.k = boss().fog ? f.k / 3 : f.k; mood.sun = 0; // солнца нет — света от неба ровно столько, сколько даёт вспышка
    if (!endU.map.value) { const m = endU.map.value = pic('environment/end_sky'); m.wrapS = m.wrapT = THREE.RepeatWrapping; } endU.k.value = dim;
    if (f.k > 1e-5 && endSky.visible) { flare.o.visible = true; flare.u.map.value = pic('environment/celestial/end_flash'); flare.u.a.value = f.k * f.k * dim; flare.o.rotation.set((-90 - f.pitch) * D, (180 - f.yaw) * D, 0); }
    if (boomed !== f.start && t >= f.start + 30 && t < f.start + f.long) { boomed = f.start; const a = f.pitch * D, b = f.yaw * D; void sound('weather.end_flash', 20, 1, [p.x - Math.sin(b) * Math.cos(a) * 10, p.y - Math.sin(a) * 10, p.z + Math.cos(b) * Math.cos(a) * 10]); } } // громкость 20 — чтобы не глохло: в игре этот звук от расстояния не зависит
  const flat = !SOLO && !tone.water; if (flat) F = bare; root.visible = !flat; // прогулка по постройке — на том же ровном фоне, что и редактор (просил пользователь 2027-01-02); свет — по часам, как был
  const deep = tone.water ?? (flat || hell || end ? F : null); if (deep) F = deep; // под водой вокруг один туман: ни неба, ни солнца, ни облаков
  backdrop.setRGB(F[0], F[1], F[2], THREE.SRGBColorSpace); (scene.background as THREE.Color).copy(backdrop); scene.fog?.color.copy(backdrop);
  { const s = flat ? F : l.sky; dome.sky.value.set(s[0], s[1], s[2]).multiplyScalar(dim); } dome.fog.value.set(F[0], F[1], F[2]).multiplyScalar(dim); dome.end.value = deep ? 1 : far;
  const g = l.glow[3] * dim; sunset.visible = g > .001; if (sunset.visible) { glow.color.value.set(l.glow[0], l.glow[1], l.glow[2], g); sunset.rotation.set(Math.PI / 2, 0, (Math.sin(l.sun * D) < 0 ? 270 : 90) * D); sunset.scale.z = g; }
  sun.o.rotation.x = stars.rotation.x = l.sun * D; moon.o.rotation.x = l.moon * D; sun.u.a.value = moon.u.a.value = (1 - wet) * dim; sun.o.visible = moon.o.visible = wet < 1; sun.u.map.value = pic('environment/celestial/sun'); moon.u.map.value = pic('environment/celestial/moon/' + PHASES[moonPhase(t)]);
  starU.a.value = l.stars * dim; stars.visible = starU.a.value > 0;
  clouds.visible = !!map && gfx.clouds !== false && !deep; if (deep) sun.o.visible = moon.o.visible = stars.visible = sunset.visible = false;
  if (clouds.visible) { const plain = gfx.clouds === 'fast'; reach = (gfx.cloudFar ?? 40) * 16; N = Math.ceil(reach / CELL); const low = CLOUD_Y - .5 - p.y, where = plain ? low < 0 ? -1 : 1 : low + 4 < 0 ? -1 : low > 0 ? 1 : 0, X = p.x + .5 + t * .03, Z = p.z + .5 + 3.96, cx = Math.floor(X / CELL), cz = Math.floor(Z / CELL), key = `${cx},${cz},${where},${N},${plain}`;
    if (key !== built) { built = key; buildClouds(cx, cz, where, plain); } clouds.position.set(p.x - (X - cx * CELL), CLOUD_Y - .5, p.z - (Z - cz * CELL)); const c = l.cloud; cloudU.color.value.set(c[0] * dim, c[1] * dim, c[2] * dim, c[3]); cloudU.end.value = Math.min(reach, tone.end); }
  return false;
}, { tag: 'небо' }));

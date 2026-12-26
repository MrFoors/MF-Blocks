// Дождь и снегопад (WeatherEffectRenderer, ClientLevel.tickWeatherEffects): по плоскости на столбец вокруг камеры, от земли или крыши вверх, и брызги под дождём.
// Всё одной командой отрисовки: столбцы — копиями одного квадрата, картинки сведены в одну, а падение, качание и брызги считает видеокарта по времени.
// Процессор трогает столбцы, только когда камера сменила клетку или рядом поменялись блоки. Ясно — ничего не считается и не рисуется
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { fallsIn } from '../core/world/weather.ts';
import { collisionOf } from '../core/world/collision.ts';
import { fluidOf } from '../core/world/fluid.ts';
import { sound } from '../client/sound.ts';
import { me } from '../client/item/item.ts';
import { levels } from '../client/weather.ts';
import { world } from '../editor/edit.ts';
import { cam, frameHooks, gfx, scene } from './scene.ts';
import { litColor } from './lit.ts';
import { particle } from './particles.ts';

/** на телефоне ближе: прозрачные плоскости во весь экран дороги (в игре «Быстрая» графика — тоже 5 блоков) */
const COARSE = matchMedia('(pointer:coarse)').matches;
/** на сколько блоков вокруг видно осадки; 0 — выключены */ export const rainFar = () => gfx.rain ?? (COARSE ? 5 : 10);

const MAX = 21 * 21 * 3, SIZE = 9, data = new Float32Array(MAX * SIZE), buf = new THREE.InstancedInterleavedBuffer(data, SIZE).setUsage(THREE.DynamicDrawUsage), geo = new THREE.InstancedBufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 1, 0, 1, 1, 0, 1, 0, 0, -1, 0, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
geo.setAttribute('col', new THREE.InterleavedBufferAttribute(buf, 4, 0)); geo.setAttribute('fall', new THREE.InterleavedBufferAttribute(buf, 4, 4)); geo.setAttribute('dy', new THREE.InterleavedBufferAttribute(buf, 1, 8)); geo.instanceCount = 0;
const U = { map: { value: null as THREE.Texture | null }, eye: { value: new THREE.Vector3() }, base: { value: new THREE.Vector3() }, t: { value: 0 }, r: { value: 10 }, wet: { value: 0 }, tone: { value: new THREE.Vector3(1, 1, 1) } };
// col: столбец (от base), верх земли, вид (0 — дождь, 1 — снег, 2 — брызги); fall: сдвиг картинки u, его скорость, сдвиг v, его скорость (у брызг — зерно)
const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `attribute vec4 col; attribute vec4 fall; attribute float dy; uniform highp vec3 eye, base; uniform highp float t; uniform float r, wet; varying vec3 uvk; varying float al;
float rnd(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() { highp vec3 p; vec2 c = col.xy + .5 - eye.xz; gl_Position = vec4(0., 0., 2., 1.); al = 0.; uvk = vec3(0.); // за экраном: столбец не нужен
  if (col.w < 1.5) { vec2 d = col.xy - floor(eye.xz); float l = length(d), e = floor(eye.y + base.y), y0 = max(e - r, col.z), y1 = max(e + r, col.z); if (l < .5 || y1 <= y0) return;
    vec2 h = vec2(-d.y, d.x) / l * .5 * position.x; p = vec3(col.x + .5 + h.x, mix(y0, y1, position.y) - base.y, col.y + .5 + h.y);
    uvk = vec3(position.x * .5 + .5 + fall.x + fall.y * t, mix(y1, y0, position.y) * .25 + fall.z + fall.w * t, col.w); al = mix(col.w < .5 ? 1. : .8, .5, min(dot(c, c) / (r * r), 1.)) * wet; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); return; }
  float w = t / 10. + fall.x, n = floor(w), f = (w - n) * 10.; vec2 s = vec2(n, fall.y); float v = .1 + .2 * rnd(s + 7.), y = v * f - .03 * f * f; // капля подскочила и упала (WaterDropParticle); каждые 10 тиков — в новом месте
  if (y < 0. || rnd(s + 3.) > wet * wet || abs(col.z - eye.y - base.y) > 10.) return; float q = .05 + .05 * rnd(s + 5.);
  vec4 m = modelViewMatrix * vec4(col.x + rnd(s), col.z + dy - base.y + y, col.y + rnd(s + 1.), 1.); m.xy += vec2(position.x, position.y * 2. - 1.) * q; uvk = vec3(position.x * .5 + .5, (floor(rnd(s + 9.) * 4.) + 1. - position.y) / 4., 2.); al = 1.; gl_Position = projectionMatrix * m; }`,
  fragmentShader: 'uniform sampler2D map; uniform vec3 tone; varying highp vec3 uvk; varying float al; void main() { vec4 c = texture2D(map, vec2((clamp(fract(uvk.x), .001, .999) + floor(uvk.z + .5)) / 3., fract(uvk.y))); c.a *= al; if (c.a < .1) discard; gl_FragColor = vec4(c.rgb * tone, c.a); }' });
const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 6; mesh.name = 'rain'; scene.add(mesh);

/** дождь, снег и четыре брызги — рядом на одной картинке 192×256 */
let pics = false;
async function load() {
  if (pics) return; pics = true;
  try { const c = document.createElement('canvas'); c.width = 192; c.height = 256; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    const l = await Promise.all(['environment/rain', 'environment/snow', ...[0, 1, 2, 3].map(i => 'particle/splash_' + i)].map(p => mc.picture(p)));
    l.forEach((p, i) => i < 2 ? g.drawImage(p, i * 64, 0, 64, 256) : g.drawImage(p, 0, 0, p.width, p.width, 128, (i - 2) * 64, 64, 64));
    const x = new THREE.CanvasTexture(c); x.flipY = false; x.magFilter = x.minFilter = THREE.NearestFilter; x.generateMipmaps = false; x.premultiplyAlpha = false; U.map.value = x;
  } catch (e) { console.error('осадки', e); setTimeout(() => { pics = false; }, 5000); }
}

type Col = { /** первая клетка над землёй (MOTION_BLOCKING) */ y: number, /** насколько выше или ниже её пола сама поверхность */ dy: number, kind: 'rain' | 'snow' | null, hot: boolean, f: number[] };
const cols = new Map<string, Col>(), stops = new Map<string, boolean>();
const stop = (s: string) => { let v = stops.get(s); if (v === undefined) stops.set(s, v = !!fluidOf(s) || (collisionOf(s)?.length ?? 1) > 0); return v; };
/** постоянное случайное столбца — как в игре, от его места */
const dice = (x: number, z: number) => { let a = Math.imul(x, 3121 * x + 45238971) ^ Math.imul(z, 418711 * z + 13761); return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
function column(x: number, y: number, z: number): Col {
  let h = world.top(x, z), s = ''; for (; h >= world.min; h--) { s = world.at(x, h, z) ?? ''; if (s && stop(s)) break; }
  const kind = h < world.min ? null : fallsIn(world.biomeAt(x, y, z), world.min, x, y, z), r = dice(x, z), bell = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), fl = fluidOf(s);
  const dy = Math.max(fl ? 8 / 9 : -9, ...(collisionOf(s) ?? [[0, 0, 0, 0, .5]]).map(b => b[4] + .5)) - 1;
  if (kind === 'snow') return { y: h + 1, dy, kind, hot: false, f: [r(), bell() * .01, r(), bell() * .001 - 1 / 512] };
  const v = -(3 + r()) / 32; return { y: h + 1, dy, kind, hot: fl?.t === 'lava' || /^minecraft:(magma_block|(soul_)?campfire\[.*lit=true)/.test(s), f: [0, 0, Math.floor(r() * 256) * v, v] };
}
let key = '', sum = -1, ver = -1, checked = 0, home = [0, 0, 0];
/** собрать столбцы вокруг клетки камеры */
function fill(cx: number, cy: number, cz: number, R: number) {
  let n = 0; const put = (...v: number[]) => { data.set(v, n * SIZE); n++; }; home = [cx, cy, cz]; U.base.value.set(cx, cy, cz); mesh.position.set(cx - .5, cy - .5, cz - .5); // координаты — от клетки камеры: далеко от начала мира капли не дрожат
  for (const k of cols.keys()) { const [x, z] = k.split(',').map(Number); if (Math.abs(x - cx) > R || Math.abs(z - cz) > R) cols.delete(k); } // ушли далеко — забыть: пока нас нет, там могли построить
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) { const k = (cx + x) + ',' + (cz + z); let c = cols.get(k); if (!c) cols.set(k, c = column(cx + x, cy, cz + z)); if (!c.kind) continue;
    if (c.kind === 'snow') { put(x, z, c.y, 1, ...c.f, 0); continue; } put(x, z, c.y, 0, ...c.f, 0); if (!c.hot) for (let i = 0; i < 2; i++) put(x, z, c.y, 2, (c.f[2] * -1.7 + i * .5) % 1, x * 31 + z * 17 + i * 101, 0, 0, c.dy); }
  geo.instanceCount = n; buf.clearUpdateRanges(); buf.addUpdateRange(0, n * SIZE); buf.needsUpdate = true;
}
const revs = (x: number, z: number, R: number) => world.revOf(x - R, world.min, z - R, x + R, world.min + 383, z + R) + world.bioVer * 1e9;
let since = 0, acc = 0, last = 0; const tone = [1, 1, 1];
/** тик: шум дождя — чаще рядом, под крышей глухо; на лаве и костре капли шипят дымом */
function tick(wet: number, R: number) {
  const [cx, cy, cz] = home, pick = () => { const x = cx + Math.floor(Math.random() * (2 * R + 1)) - R, z = cz + Math.floor(Math.random() * (2 * R + 1)) - R, c = cols.get(x + ',' + z); return c?.kind === 'rain' && Math.abs(c.y - cy) <= 10 ? { x, z, c } : null; };
  for (let i = .225 * (2 * R + 1) ** 2 * wet * wet; i > 0; i--) { const p = pick(); if (p?.c.hot) particle('smoke', p.x + Math.random(), p.c.y + p.c.dy, p.z + Math.random()); }
  let p = null as ReturnType<typeof pick>; for (let i = 0; i < 6 && !p; i++) p = pick();
  if (!p || Math.floor(Math.random() * 3) >= since++) return; since = 0; const at = [p.x + .5, p.c.y - .5, p.z + .5];
  if (p.c.y - 1 > cy + 1 && (cols.get(cx + ',' + cz)?.y ?? -1e9) > cy) sound('weather.rain.above', .1, .5, at); else sound('weather.rain', .2, 1, at);
}
frameHooks.push(Object.assign(now => {
  const R = me.w ? rainFar() : 0, [wet] = levels(now); if (!R || !wet) { if (mesh.visible) { mesh.visible = false; cols.clear(); key = ''; } last = now; return false; }
  load(); const p = cam.position, x = p.x + .5, y = p.y + .5, z = p.z + .5, cx = Math.floor(x), cy = Math.floor(y), cz = Math.floor(z);
  const k = cx + ',' + cz + ',' + R, moved = k !== key; let stale = false;
  if (key && ver !== world.ver + world.bioVer * 1e9 && (moved || now - checked > 500)) { checked = now; ver = world.ver + world.bioVer * 1e9; if (revs(home[0], home[2], R) !== sum) { cols.clear(); stale = true; } } // рядом что-то построили или сломали
  if (moved || stale || Math.abs(cy - home[1]) > 8) { key = k; fill(cx, cy, cz, R); sum = revs(cx, cz, R); ver = world.ver + world.bioVer * 1e9; }
  U.eye.value.set(x - home[0], y - home[1], z - home[2]); U.t.value = now / 50 % 65536; U.r.value = R; U.wet.value = wet; litColor(15, 0, tone); U.tone.value.set(tone[0] ** .4545, tone[1] ** .4545, tone[2] ** .4545); mesh.visible = !!U.map.value;
  acc = Math.min(acc + now - last, 250); last = now; while (acc >= 50) { acc -= 50; tick(wet, R); } return true;
}, { tag: 'осадки' }));

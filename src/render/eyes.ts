// Мир глазами крипера, паука и эндермена (assets/post_effect: creeper, spider, invert): готовый кадр — ещё раз через видеокарту, до руки и кнопок
import * as THREE from 'three';

export type Gaze = 'creeper' | 'spider' | 'invert';
export const eyes = { now: null as Gaze | null };
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(), cam = new THREE.Camera(); quad.frustumCulled = false; scene.add(quad);
const pass = (body: string, more: Record<string, THREE.IUniform> = {}, head = '') => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { In: { value: null }, size: { value: new THREE.Vector2() }, ...more },
  vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `uniform sampler2D In; uniform vec2 size; varying vec2 at;\n${head}\nvoid main() { ${body} }` });
const LUMA = 'vec3(.3, .59, .11)';
// Числа — из файлов игры. creeper: яркость — в зелёный, насыщенность 1.8, потом клетки по 4 точки, 16 ступеней, насыщенность 1.5
const mats: Record<Gaze, THREE.ShaderMaterial> = {
  invert: pass('vec3 c = texture2D(In, at).rgb; gl_FragColor = vec4(mix(c, 1. - c, .8), 1.);'),
  creeper: pass(`vec2 n = size / 4.; vec3 c = texture2D(In, at - fract(at * n) / n).rgb; c = vec3(0., dot(c, ${LUMA}), 0.); float l = dot(c, ${LUMA}); c = clamp((c - l) * 1.8 + l, 0., 1.); c -= fract(c * 16.) / 16.; l = dot(c, ${LUMA}); gl_FragColor = vec4(l + (c - l) * 1.5, 1.);`),
  // spider: пять глаз — каждый своим куском кадра поверх прежних; края растушёваны
  spider: pass(`vec3 c = texture2D(wide, at).rgb; c = glass(c, In, vec2(1.25, 2.), vec2(-.125, -.1), 0., vec4(0., 0., 1., 1.), vec4(.1, .1, .9, .9));
    c = glass(c, soft, vec2(2.35, 4.2), vec2(-1.1, -1.5), -45., vec4(.21, 0., .79, 1.), vec4(.31, .1, .69, .9)); c = glass(c, soft, vec2(2.35, 4.2), vec2(.45, -4.45), 45., vec4(.21, 0., .79, 1.), vec4(.31, .1, .69, .9));
    c = glass(c, soft, vec2(2.35), vec2(-.385, -1.29), 0., vec4(0., 0., 1., 1.), vec4(.31, .1, .69, .9)); c = glass(c, soft, vec2(2.35), vec2(-.965, -1.29), 0., vec4(0., 0., 1., 1.), vec4(.31, .1, .69, .9)); gl_FragColor = vec4(c * vec3(1., .8, .8), 1.);`, { wide: { value: null }, soft: { value: null } },
  `uniform sampler2D wide, soft;
vec3 glass(vec3 under, sampler2D t, vec2 scale, vec2 off, float turn, vec4 cut, vec4 vig) {
  float r = radians(turn), c = cos(r), s = sin(r); vec2 p = vec2(at.x * c - at.y * s, at.y * c + at.x * s) * scale + off; vec3 o = texture2D(t, p).rgb; if (p.x < cut.x || p.y < cut.y || p.x > cut.z || p.y > cut.w) return under;
  if (p.x < vig.x) o = mix(under, o, (cut.x - p.x) / (cut.x - vig.x)); if (p.y < vig.y) o = mix(under, o, (cut.y - p.y) / (cut.y - vig.y)); if (p.x > vig.z) o = mix(under, o, (cut.z - p.x) / (cut.z - vig.z)); if (p.y > vig.w) o = mix(under, o, (cut.w - p.y) / (cut.w - vig.w)); return o; }`) };
/** box_blur: по две точки за чтение — середину берёт фильтр картинки */
const blur = pass('vec3 c = vec3(0.); vec2 d = dir / size; for (float i = -R + .5; i <= R; i += 2.) c += texture2D(In, at + d * i).rgb; c += texture2D(In, at + d * R).rgb / 2.; gl_FragColor = vec4(c / (R + .5), 1.);', { dir: { value: new THREE.Vector2() }, R: { value: 0 } }, 'uniform vec2 dir; uniform float R;');
let shot: THREE.FramebufferTexture | null = null, rts: THREE.WebGLRenderTarget[] = []; const px = new THREE.Vector2(), corner = new THREE.Vector2();
const drop = () => { shot?.dispose(); shot = null; for (const t of rts) t.dispose(); rts = []; };
/** кадр нарисован — переделать. Не нужно — память видеокарты отдаём */
export function gaze(r: THREE.WebGLRenderer) {
  const g = eyes.now; if (!g) { if (shot) drop(); return; } r.getDrawingBufferSize(px); if (shot && (shot.image.width !== px.x || shot.image.height !== px.y)) drop();
  if (!shot) { shot = new THREE.FramebufferTexture(px.x, px.y); shot.minFilter = shot.magFilter = THREE.LinearFilter; shot.generateMipmaps = false; } r.copyFramebufferToTexture(corner, shot);
  const was = r.autoClear, draw = (m: THREE.ShaderMaterial, from: THREE.Texture, to: THREE.WebGLRenderTarget | null) => { m.uniforms.In.value = from; m.uniforms.size.value.copy(px); quad.material = m; r.setRenderTarget(to); r.render(scene, cam); }; r.autoClear = false;
  if (g === 'spider') { if (!rts.length) rts = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(px.x, px.y, { depthBuffer: false })); const [tmp, wide, soft] = rts;
    for (const [to, R] of [[wide, 15], [soft, 7]] as const) { blur.uniforms.R.value = R; blur.uniforms.dir.value.set(1, 0); draw(blur, shot, tmp); blur.uniforms.dir.value.set(0, 1); draw(blur, tmp.texture, to); } mats.spider.uniforms.wide.value = wide.texture; mats.spider.uniforms.soft.value = soft.texture; }
  draw(mats[g], shot, null); r.autoClear = was;
}

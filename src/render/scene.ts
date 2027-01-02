import '../client/text.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import { watchVram } from './vram.ts';
import { Even } from './even.ts';
import { Turn } from './turn.ts';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { $ } from '../client/text.ts';
import { SOLO, st, store } from '../client/state.ts';
import { world } from '../editor/edit.ts';
import { applyShadows, lod, shadowsOn, sortTranslucent } from './chunks.ts';
import { placeRulerLabel } from '../editor/ruler.ts';
import { askew, flushArr } from './texarr.ts';
import { anisoNow, gfx, type Gfx } from './gfx.ts';
import { gaze } from './eyes.ts';
export { gfx, type Gfx };
import { edgeOf, lit, litFor, paintLight, pace } from './lit.ts';
import { tickAnims } from './anim.ts';
import { took, worst } from './prof.ts';
import { walkFrame, walker } from '../client/walk.ts';
import { cull } from './cull.ts';

// ─── СЦЕНА ───────────────────────────────────────────────────────────────
export const canvas = $('c');
// на плотном экране (телефоны 2.75–3×) сглаживание краёв не видно, а видеокарте оно стоит как ещё полкартинки
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, stencil: true /* контур свечения */, powerPreference: 'high-performance' }); // две видеокарты — просим мощную (Chrome на Linux не слушает: там её выбирают при запуске)
watchVram(renderer.getContext() as WebGL2RenderingContext);
litFor(renderer);
export const MAXR = Math.min(devicePixelRatio, 3), /** ниже «Авто» не опускает: на 53 % мир был размазан, и играть не хотелось (решено пользователем 2026-12-26) */ PRMIN = Math.max(Math.min(MAXR, 1.5), MAXR * .85); export let pr = MAXR, prGood = 0, prBad = 0, prCap = MAXR, prCalm = 0;
export const bench = { on: false, /** картинки воды, лавы, огня замерли */ still: false, /** «как на сервере»: новую землю не создаём, берём только готовую; ровного шага нет — видно, сколько кадров выходит (deep.ts) */ fed: false, /** свет не обновляется */ dim: false, /** земля не пересобирается и не отправляется */ hold: false }; // идёт замер скорости (render/bench.ts): чёткость не подстраивается, сцена не засыпает
renderer.setPixelRatio(pr); // полная чёткость экрана, без растягивания картинки
// графика (Настройки): dist — дальность в блоках (0 — всё), res — доля чёткости (0 — авто по FPS)
/** бесконечный мир без края не нарисовать: дальность «без предела» в нём — столько блоков (0 — мир обычный) */
export const view = { cap: 0 };
export const dist = () => gfx.dist || view.cap;
// тень не пересчитывается каждый кадр: солнце стоит на месте — карту тени рисуем заново только после правки мира
// сглаженная тень в three.js r160 (PCF) читает карту теней 17 раз на каждую точку экрана — на телефоне это половина кадра
// (замер: лес на Mali-G57 — 29 FPS с тенями, 55 без). Как в играх: 4 соседних текселя с плавным смешиванием (билинейно) —
// края такие же мягкие, а чтений вчетверо меньше
{ const c = THREE.ShaderChunk as any, src: string = c.shadowmap_pars_fragment, a = src.indexOf('#if defined( SHADOWMAP_TYPE_PCF )'), b = src.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', a);
  if (a >= 0 && b > a) c.shadowmap_pars_fragment = src.slice(0, a) + `#if defined( SHADOWMAP_TYPE_PCF )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			vec2 st = shadowCoord.xy * shadowMapSize - 0.5, f = fract( st ), b0 = ( floor( st ) + 0.5 ) * texelSize;
			float s00 = texture2DCompare( shadowMap, b0, shadowCoord.z ), s10 = texture2DCompare( shadowMap, b0 + vec2( texelSize.x, 0.0 ), shadowCoord.z );
			float s01 = texture2DCompare( shadowMap, b0 + vec2( 0.0, texelSize.y ), shadowCoord.z ), s11 = texture2DCompare( shadowMap, b0 + texelSize, shadowCoord.z );
			shadow = mix( mix( s00, s10, f.x ), mix( s01, s11, f.x ), f.y );
			vec2 e = abs( shadowCoord.xy - 0.5 ); shadow = mix( shadow, 1.0, smoothstep( 0.47, 0.5, max( e.x, e.y ) ) ); // край карты — сходит на нет
		` + src.slice(b); }
// сглаживание краёв берёт цвет чуть за краем грани — туда попадал соседний ряд текстуры: тонкие пунктирные линии над травой, на спинах лошадей
// (заметил пользователь 2026-12-24). centroid — брать только внутри грани; без сглаживания (телефон) не нужен
if (devicePixelRatio < 2) for (const k of ['uv_pars_vertex', 'uv_pars_fragment']) { const c = THREE.ShaderChunk as any; c[k] = c[k].replace('varying vec2 vMapUv', 'centroid varying vec2 vMapUv'); }
// туман — по расстоянию до точки, а не по глубине экрана (как в игре): по краям экрана куски появлялись раньше, чем их закрывала дымка, и на лету мигали (заметил пользователь 2026-12-25)
(THREE.ShaderChunk as any).fog_vertex = THREE.ShaderChunk.fog_vertex.replace('- mvPosition.z', 'length( mvPosition.xyz )');
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
/** кого прятать (cull.ts зовёт после отбора клеток): мобы, предметы на земле. far — дальность на блок размера (0 — без неё), shown — видна ли клетка */
export const crowd: ((far: number, shown: (x: number, y: number, z: number, r: number, h: number) => boolean) => void)[] = [];
/** места того, что рисуется: three.js каждый кадр пересчитывал все детали всех мобов, и спрятанных тоже, — на телефоне 15% работы страницы (запись 2026-12-26). still — сетки кусков: стоят всегда */
export const scene = new THREE.Scene(); scene.updateMatrixWorld = force => { for (const o of scene.children) if (o.visible && !o.userData.still) o.updateMatrixWorld(force); };
 scene.background = new THREE.Color(0x16181d);
// ближняя граница не впритык — точнее глубина вдали (меньше мерцания); в прогулке — .05
export const cam = new THREE.PerspectiveCamera(55, 1, .15, 2000); cam.position.set(9, 8, 12);
export const controls = new OrbitControls(cam, canvas);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * .65; // можно опуститься к самому полу и смотреть на постройку снизу вверх; под пол не пускает keepAbove
// пол сцены (y = -0.5): ни камера, ни ось вращения под него не уходят — сдвиг двумя пальцами вниз упирается, а не проваливается
// точка вращения — не ниже пола (тогда поднимаем и камеру); сама камера — не ниже пола (чуть выше: ближняя плоскость не режет пол), точку не трогаем.
// Раньше камера не могла быть ниже точки вращения: при далёкой точке она «упиралась» высоко над полом
export function keepAbove() {
  const lt = -.5 - controls.target.y; if (lt > 0) { controls.target.y += lt; cam.position.y += lt; }
  const lc = -.3 - cam.position.y; if (lc > 0) cam.position.y += lc;
}
// мышь как в Blender: колёсико зажать — вращать, Shift+колёсико — сдвиг, крутить — зум; левая/правая — инструменты
controls.mouseButtons = { LEFT:-1 as THREE.MOUSE, MIDDLE:THREE.MOUSE.ROTATE, RIGHT:-1 as THREE.MOUSE };
// солнце с тенями + мягкий свет неба (без пересвета: верх ≈ 1, бока темнее, тень ≈ 0.4)
// в three.js яркость = сила / π, поэтому всё × PI
export const skyLight = new THREE.HemisphereLight(0xffffff, 0x9a9590, 0.5 * Math.PI); scene.add(skyLight);
export const SUN = new THREE.Vector3(0.55, 1, 0.35).normalize();
export const sun = new THREE.DirectionalLight(0xfff4e0, 0.55 * Math.PI);
export const DESK = matchMedia('(min-width:900px) and (pointer:fine)'); export const LAND = matchMedia('(orientation:landscape) and (max-height:560px) and (pointer:coarse)'); // телефон лёжа // ПК: целый масштаб интерфейса, тени детальнее
sun.castShadow = false; /* включает applyShadows */ sun.shadow.mapSize.set(DESK.matches ? 4096 : 2048, DESK.matches ? 4096 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
export const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI/2), new THREE.ShadowMaterial({ opacity:.35 }));
shadowFloor.position.y = -.5; shadowFloor.receiveShadow = true; scene.add(shadowFloor);
let sunKey = '';
let sunBox: [THREE.Vector3, THREE.Vector3] | null = null;
export function fitSun(mn: THREE.Vector3, mx: THREE.Vector3) { // тень покрывает всю постройку
  sunBox = [mn, mx]; if (walker) return; const k = mn.toArray() + ',' + mx.toArray(); if (k === sunKey) return; sunKey = k;
  aimSun(new THREE.Vector3().addVectors(mn, mx).multiplyScalar(.5), Math.max(8, mn.distanceTo(mx) / 2 + 3));
}
/** в «Прогулке» тень — только вокруг игрока, шагами по 16 блоков (решено пользователем 2026-12-25): на большом мире одна карта на всё давала рваные края и щели света в яме */
function walkSun() {
  if (!walker) { if (sunKey[0] === 'w') { sunKey = ''; if (sunBox) fitSun(...sunBox); renderer.shadowMap.needsUpdate = true; } return; }
  const c = [cam.position.x, cam.position.y, cam.position.z].map(v => Math.round(v / 16) * 16), k = 'w' + c; if (k === sunKey) return; sunKey = k; aimSun(new THREE.Vector3(...c), DESK.matches ? 96 : 64); renderer.shadowMap.needsUpdate = true;
}
function aimSun(c: THREE.Vector3, R: number) {
  const texel = 2 * R / sun.shadow.mapSize.x; sun.shadow.normalBias = Math.max(.03, 1.5 * texel); sun.shadow.bias = -.03 / (R * 4); // запас — в блоках: раньше он рос вместе с миром, до полублока
  sun.target.position.copy(c); sun.position.copy(c).addScaledVector(SUN, R * 2);
  Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: .1, far: R * 4 });
  sun.shadow.camera.updateProjectionMatrix();
}
// сетка шейдером: линии со сглаживанием (не рябят), вдали плавно исчезают, а не сливаются в «песок»
export const gridMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { c: { value: new THREE.Color(0x3a404a) }, ax: { value: new THREE.Color(0x5d6878) }, R: { value: 60 } },
  vertexShader: 'varying vec3 wp; void main(){ vec4 w = modelMatrix * vec4(position, 1.); wp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `varying vec3 wp; uniform vec3 c, ax; uniform float R;
    void main(){
      vec2 q = wp.xz - .5, fw = fwidth(q);
      vec2 g = abs(fract(q + .5) - .5) / fw;          // расстояние до линии в пикселях экрана
      float l = 1. - min(min(g.x, g.y), 1.);
      vec2 ga = abs(q) / fw; float a = 1. - min(min(ga.x, ga.y), 1.); // оси через начало
      float dens = 1. - smoothstep(.25, .6, max(fw.x, fw.y)); // клетки мельче ~3 px — гасим, иначе муар
      float fade = 1. - smoothstep(R * .45, R, distance(wp, cameraPosition));
      float k = max(l * dens, a) * fade;
      if (k < .01) discard;
      gl_FragColor = vec4(mix(c, ax, a), k);
      #include <colorspace_fragment>
    }`,
});
export const grid = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI/2), gridMat);
grid.position.y = -.499; grid.renderOrder = -1; scene.add(grid);
export const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02,1.02,1.02)), new THREE.LineBasicMaterial({ color:0xffffff }));
ghost.visible = false; scene.add(ghost);
export const mark = new THREE.LineSegments(ghost.geometry, new THREE.LineBasicMaterial({ color:0x7fd36a })); mark.visible = false; scene.add(mark);
export function resize() { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } // размер холста, а не окна: стоя он ниже полоски у камеры (style.css)
addEventListener('resize', resize); resize();
new ResizeObserver(() => { if (canvas.clientHeight && Math.abs(cam.aspect - canvas.clientWidth / canvas.clientHeight) > 1e-4) resize(); }).observe(canvas); // вырез экрана приходит позже поворота
export function applyGfx() {
  if (gfx.res) pr = MAXR * gfx.res; else if (pr > MAXR || pr < PRMIN) pr = MAXR;
  renderer.setPixelRatio(pr); resize();
  scene.fog = dist() ? new THREE.Fog(scene.background as THREE.Color, ...edgeOf(dist())) : null; { const a = lit.litAir.value, [z, w] = edgeOf(dist() || 1e9); a.z = z; a.w = dist() ? 1 / (w - z) : 0; } // край дальности — в дымку, а не обрывом
  askew.k = anisoNow(); askew.mips = gfx.mips ?? 4; lit.litSoft.value = gfx.ao === false ? 0 : 1; pace.ms = Math.max(1, (gfx.fadeIn ?? 1.8) * 1000); document.documentElement.style.setProperty('--mb', (gfx.blur ?? 5) + 'px'); $('fps').hidden = !gfx.fps; applyShadows();
  document.documentElement.classList.toggle('noanim', !gfx.anim); // анимации интерфейса выключены
}
export const genEl = $('gen');
const loadEl = $('load'); export const fpsEl = $('fps'); export let fpsN = 0, fpsT = performance.now(); let fpsMax = 0, fpsLast = performance.now();
// динамический FPS (как мод Dynamic FPS): 2 с ничего не трогаешь и сцена не меняется — 10 кадров в секунду вместо 60+
// (телефон не греется и не садится). Любое касание, колёсико, клавиша, движение камеры или пересборка — снова полный FPS
let active = performance.now(), idleSec = false, idleLast = 0;
export const wake = () => { active = performance.now(); };
/** когда игрок последний раз что-то нажал */ let touched = performance.now();
for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'mousemove']) addEventListener(e, () => { active = touched = performance.now(); }, { capture: true, passive: true });
/** предел кадров (FramerateLimitTracker): выбранный, а минуту без дела — 30, десять минут — 10 */
let due = 0; const limit = (now: number) => { const own = gfx.limit ?? 260, away = walker && (gfx.idle ?? 'afk') === 'afk' && !held.size ? now - touched : 0; return Math.min(own >= 260 ? Infinity : own, away > 6e5 ? 10 : away > 6e4 ? 30 : Infinity); };
/** рано рисовать; кадры экрана идут ровно, поэтому долг копится, а не теряется: 50 на экране 60 Гц — это 50, а не 30 */
const early = (t: number) => { const step = 1000 / limit(performance.now()); if (!step) return false; if (t < due - 1.5) return true; due = Math.max(due + step, t); return false; };
// палец (кнопка мыши) зажат — игрок действует, даже если не двигает: кисть рисует на месте, «держать — ломать подряд». Не засыпаем
const held = new Set<number>();
addEventListener('pointerdown', e => held.add(e.pointerId), { capture: true, passive: true });
for (const e of ['pointerup', 'pointercancel', 'lostpointercapture']) addEventListener(e, (ev: Event) => held.delete((ev as PointerEvent).pointerId), { capture: true, passive: true });
addEventListener('blur', () => held.clear());
// Ctrl + колёсико браузер понимает как «масштаб страницы» — на ПК бежишь (Ctrl) и листаешь предметы, а экран то больше, то меньше. Запрещаем
// (само колёсико работает как обычно: предметы, приближение камеры; щипок на тачпаде тоже приходит так — тоже без масштаба страницы)
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { capture: true, passive: false });
controls.addEventListener('change', wake);
// ошибка в кадре не должна останавливать сцену: three.js при исключении больше не зовёт следующий кадр (сцена замирает, а меню работает).
// Ловим, пишем в консоль и один раз показываем текст ошибки внизу — чтобы прислать его разработчику
/** время показа кадра (аргумент requestAnimationFrame) — кадры идут ровно, а performance.now() в расчёте гуляет на миллисекунды, и на скорости это видно как дрожь.
 *  У некоторых браузеров своя точка отсчёта — тогда обычное время */
export const frameTime = (t: number) => { const n = performance.now(); return Math.abs(n - t) < 200 ? t : n; };
let frameErr = '';
// ОЧЕРЕДЬ КАДРОВ: видеокарта не успевает — браузер копил по пять готовых кадров, и движение пальца доходило до экрана через 170 мс (замер на телефоне пользователя 2026-12-26).
// После кадра ставим метку; пока ждут двое, новый не начинаем (было трое; замер после #683: длина 2, 3 или 4 — FPS тот же, а задержка с ней растёт). Метка застряла — через четверть секунды не ждём
const gl2 = renderer.getContext() as WebGL2RenderingContext, waiting: { s: WebGLSync, t: number }[] = [];
/** сколько кадров ещё у видеокарты */
function pending() { const now = performance.now(); while (waiting.length && (now - waiting[0].t > 250 || gl2.isContextLost() || gl2.getSyncParameter(waiting[0].s, gl2.SYNC_STATUS) === gl2.SIGNALED)) { const w = waiting.shift()!; gl2.deleteSync(w.s); shown.lag += now - w.t; shown.lags++; } return waiting.length; }
/** когда рисовать: по такту или как освободится место (turn.ts) */ export const turn = new Turn(); let asking = 0, drawnAt = 0;
/** нарисованные кадры — для замера: такты экрана (requestAnimationFrame) идут и тогда, когда новый кадр не рисуется. lag — от конца кадра на странице до готовности в видеокарте */
export const shown = { n: 0, /** тактов без нового кадра: видеокарта занята */ full: 0, lag: 0, lags: 0 };
/** чтобы кадры шли ровно, а не то густо, то пусто */ export const even = new Even();
/** готовые программы видеокарты не выбрасываем: three.js удаляет программу с последним материалом (ушёл последний моб, погасли частицы), а при возвращении собирает заново — на Redmi кадр по 100 мс.
 *  Разных программ около сорока, памяти это не стоит */
const pinned = new WeakSet<object>(); let pins = -1;
function pin() { const l = renderer.info.programs as unknown as { id: number, usedTimes: number }[]; const last = l.length ? l[l.length - 1].id : -1; if (last === pins) return; pins = last; for (const p of l) if (!pinned.has(p)) { pinned.add(p); p.usedTimes++; } }
function queued() { const s = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0); if (s) { waiting.push({ s, t: performance.now() }); gl2.flush(); } shown.n++; if (even.step) setTimeout(() => { if (!waiting.length || gl2.getSyncParameter(waiting[waiting.length - 1].s, gl2.SYNC_STATUS) === gl2.SIGNALED) even.ready(); }, even.soon); }
/** место освободилось между тактами — рисуем сразу; не освободилось до следующего такта — он решит сам */
function ask() { if (document.hidden) return; if (pending() < turn.most) { turn.between(); shown.full--; draw(performance.now()); } else asking = window.setTimeout(ask, 1); }
renderer.setAnimationLoop(t => { clearTimeout(asking); if (!bench.on && !bench.fed && early(t)) return; if (!gfx.even) even.step = 0; /* по умолчанию выключено: иначе не видно, сколько кадров выходит на самом деле (решено пользователем 2026-12-27) */ else if (even.tick(t) && !bench.on && !bench.fed) return;
  const n = pending(), w = turn.tick(n); if (w === 'draw') return draw(t); shown.full++; if (n >= turn.most) even.full(); if (w === 'wait' && !even.step) asking = window.setTimeout(ask, 1); });
function draw(t: number) { try { const n = shown.n; drawnAt = Math.max(drawnAt, frameTime(t)); frame(drawnAt); if (shown.n > n) even.draw(t); } catch (e: any) {
  console.error(e); const m = String(e?.message || e);
  if (m !== frameErr) { frameErr = m; const el = document.createElement('div'); el.className = 'frameErr'; el.textContent = '⚠ ' + m + ' — ' + String(e?.stack || '').split('\n').slice(1, 3).map(l => l.trim()).join(' / ');
    Object.assign(el.style, { position: 'fixed', left: '8px', right: '8px', bottom: '8px', zIndex: '99', background: '#7a1f1f', color: '#fff', padding: '8px 10px', borderRadius: '8px', font: '12px system-ui', userSelect: 'text' });
    el.onclick = () => el.remove(); document.body.append(el); }
} }
/** анимации каждого кадра (предметы на земле): true — ещё что-то движется, кадры не реже обычного */
export const frameHooks: (((now: number) => boolean) & { tag?: string })[] = []; // tag — имя для замера
/** кадры подряд, мс — для графика F3+2; fps — за последнюю секунду */ export const frameLog = { ms: new Float32Array(240), n: 0, fps: 0 };
/** счётчик: FPS — раз в секунду, а где стоишь — в том же кадре, как перешёл на другой блок (раньше — вместе с FPS, с опозданием до секунды; заметил пользователь 2026-12-29). Остальное — третьим */
const fpsOut = [0, 1, 2].map(() => document.createTextNode('')); let spot = [NaN, NaN, NaN];
function whereabouts() {
  if (!fpsOut[0].isConnected) fpsEl.replaceChildren(...fpsOut); const w = walker; if (!w) { if (fpsOut[1].data) { fpsOut[1].data = ''; spot = [NaN, NaN, NaN]; } return; }
  const x = Math.floor(w.x + .5 + 1e-4), y = Math.floor(w.y + .5 + 1e-4), z = Math.floor(w.z + .5 + 1e-4); if (x !== spot[0] || y !== spot[1] || z !== spot[2]) { spot = [x, y, z]; fpsOut[1].data = ` · ${x} ${y} ${z}`; } // те же числа, что у /tp
}
/** последние кадры под экраном загрузки: рисуем без пропусков, и вся видимая земля уходит видеокарте разом — рывка там не видно (start.ts, ground.ts) */ export const veiled = { on: false };
function frame(at: number) { if (!genEl.hidden) return; // под экраном загрузки сцену не рисуем — мини-игре вся мощность
  const now = performance.now(); if (st.paused && now > st.redraw && !bench.on) { fpsLast = fpsT = now; fpsN = 0; return; } // пауза: на экране — последний кадр
  for (const h of frameHooks) { const t = performance.now(); if (h(now)) active = now; took(h.tag ?? 'мелочи', t); }
  if (SOLO && !loadEl.hidden && !veiled.on && now - fpsLast < 1500) return; // мир грузится под экраном загрузки: картинку не рисуем, время — кускам
  if (bench.on || held.size) active = now;
  if (gfx.dyn && !walker && !renderer.shadowMap.needsUpdate && now - active > 2000) { idleSec = true; if (now - idleLast < 95) return; idleLast = now; fpsLast = now; }
  frameLog.ms[frameLog.n++ % frameLog.ms.length] = Math.min(9999, now - fpsLast); fpsN++; fpsMax = Math.max(fpsMax, now - fpsLast); fpsLast = now; // самый долгий кадр за секунду — видно рывки
  if (now - fpsT >= 1000) { whereabouts(); // кадров за последнюю секунду
    const fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now; frameLog.fps = fps;
    // чёткость под 60 кадров: 2 с подряд меньше 50 FPS — на ступень (0.25) ниже, но не ниже PRMIN; 6 с подряд 58+ — на ступень выше, но не выше
    // «потолка»: чёткости, на которой уже не тянуло (иначе качели: поднял — упало — опустил). Потолок раз в 30 спокойных секунд — на ступень выше.
    // Раньше снижали только ниже 30 FPS — а телефон, которому чуть не хватает на 60, показывает ровно 30 (экран берёт каждый второй кадр) и так и оставался
    if (st.rebuilt && fps >= 25 || idleSec) prBad = 0; else prBad = fps < 50 ? prBad + 1 : 0; st.rebuilt = false;
    if (fps >= 58 && !idleSec && ++prCalm >= 30) { prCalm = 0; prCap = Math.min(MAXR, prCap + .25); } else if (fps < 58) prCalm = 0;
    let npr = pr;
    if (!gfx.res && !bench.on) {
      if (prBad >= 2 && pr > PRMIN) { npr = fps < 25 ? PRMIN : Math.max(PRMIN, pr - .25); prCap = npr; } // совсем плохо — сразу вниз; земля в мире без краёв собирается всё время, это не повод ждать (заметил пользователь 2026-12-25: 3 FPS при 91%)
      else if (fps >= 58 && pr < Math.min(MAXR, prCap) && ++prGood >= 6) npr = Math.min(MAXR, prCap, pr + .25);
    }
    if (fps < 58 || idleSec) prGood = 0;
    if (npr !== pr) { pr = npr; prGood = prBad = 0; renderer.setPixelRatio(pr); resize(); }
    fpsOut[0].data = fps + ' FPS'; fpsOut[2].data = (SOLO && walker ? ' · проверить ▸' : '') + (idleSec ? ' · 💤' : '') + (pr < MAXR && !gfx.res ? ' · ' + Math.round(pr / MAXR * 100) + '%' : '') + (fpsMax > 60 ? ' · ⚡' + Math.round(fpsMax) + ' мс' + ((w => w ? ' (' + w + ')' : '')(worst())) : ''); fpsMax = 0; idleSec = false;
  }
  let t0 = performance.now(); lod(); took('lod', t0);
  t0 = performance.now(); if (walker) { walkFrame(at); whereabouts(); took('игрок', t0); } else { controls.update(); keepAbove(); }
  if (shadowsOn) walkSun();
  // камера под землёй (влетели в постройку): пол под блоками виден изнутри, а тень на нём там пятнами — прячем её
  const cp = cam.position; shadowFloor.visible = shadowsOn && cp.y > world.top(Math.round(cp.x), Math.round(cp.z)) + .5;
  gridMat.uniforms.R.value = Math.max(40, cam.position.distanceTo(controls.target) * 3); placeRulerLabel(); t0 = performance.now(); if (!bench.still) tickAnims(t0); flushArr(renderer); took('текстуры', t0);
  t0 = performance.now(); cull(); took('видимое', t0); paintLight(); t0 = performance.now(); sortTranslucent(); took('сортировка', t0);
  const sh = renderer.shadowMap.needsUpdate; t0 = performance.now(); renderer.render(scene, cam); took(sh ? 'тени+кадр' : 'кадр', t0); renderer.shadowMap.needsUpdate = false; // тени выключены — three.js сам не сбрасывает, и редактор никогда не отдыхал
  gaze(renderer); if (hand.on) { hand.cam.aspect = cam.aspect; hand.cam.updateProjectionMatrix(); drawHand(); } pin(); queued(); }
// рука от первого лица (render/player.ts): своя сцена поверх мира — как в игре, глубина очищена, своё поле зрения 70° (GameRenderer.renderItemInHand)
/** рука — поверх мира: ей отдана ближняя пятидесятая часть глубины. Мира там почти нет: это первые 2 % расстояния до ближней границы камеры. Раньше перед рукой стирали глубину всего экрана — видеокарта телефона посреди кадра делает это дорого (Mali-G57: рука стоила 6,8 мс из 38, 2026-12-27) */
export function drawHand() { const gl = renderer.getContext(); renderer.autoClear = false; gl.depthRange(0, .02); lit.litAt.value.w = 1; renderer.render(hand.scene, hand.cam); lit.litAt.value.w = 0; gl.depthRange(0, 1); renderer.autoClear = true; }
export const hand = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(70, 1, .05, 10), on: false };
hand.scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9590, 0.5 * Math.PI), new THREE.DirectionalLight(0xfff4e0, 0.55 * Math.PI));

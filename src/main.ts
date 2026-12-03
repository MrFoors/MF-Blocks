import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { buildSchem, readNBT, parseSchem } from './nbt.ts';
import * as mc from './mc.ts';
import { Walker, TICK } from './walk.ts';
import { KINDS, generate, preview } from './terrain.ts';
import { Runner } from './runner.ts';
import { World, CH, type Dump } from './world.ts';

// ─── ТЕКСТЫ ──────────────────────────────────────────────────────────────
const T = {
  ru: { use:'Нажать', pasted:'Вставлено:', ruler:'Линейка', select:'Выделить', copy:'Копировать', cutSel:'Вырезать', del:'Удалить', paste:'Вставить', firstCorner:'Тапни первый угол', icons:'Готовлю блоки', stick:'Палочка', tapBlock:'Зажми блок и веди палец к стороне', brush:'Кисть', line:'Линия', box:'Куб', second:'Тапни вторую точку', rmb:'ПКМ — вторая точка', grow:'Колёсико над гранью — растянуть или сжать', big:'Слишком большая область', place:'Ставить', break:'Ломать', pick:'Пипетка', paint:'Заменить', new:'Новая постройка', imp:'Открыть .schem', exp:'Сохранить .schem', ver:'Версия: ', lang:'Язык: Русский', set:'Настройки', sTheme:'Тема', dark:'Тёмная', light:'Светлая', sPreset:'Сразу всё', pFast:'Быстро', pBal:'Баланс', pHi:'Качество', sDist:'Дальность', sDistH:'Дальше — не рисуется: подлетай ближе', all2:'Всё', sRes:'Чёткость', auto:'Авто', sShadow:'Тени', on:'Вкл', off:'Выкл', sDeco:'Трава и цветы вдали', show:'Видно', hide:'Скрыть', sFps:'Счётчик FPS', tplTitle:'Новая постройка', tplHeavy:'256×256 — до 150 тыс. блоков: на слабом телефоне может тормозить', k_empty:'Пусто', k_grass:'Луг', k_river:'Река', k_desert:'Пустыня', k_island:'Остров', k_mountains:'Горы', k_forest:'Лес', reroll:'Другой вариант', tplMine:'Мои шаблоны', tplFromScene:'эта сцена', tplName:'Название шаблона', tplDelQ:'Удалить шаблон «%»?', genTerrain:'Генерирую рельеф…', genPlace:'Расставляю блоки…', genTex:'Загружаю текстуры…', genReady:'Мир готов!', genGo:'В мир', genTap:'Тап — прыжок, держи — выше', close:'Закрыть', image:'Картинка', imgPickUrl:'Ссылка', imgPickFile:'Файлы', imgUrlHint:'Ссылка или картинка из буфера', imgClip:'Вставить из буфера', clipEmpty:'В буфере нет картинки — сначала скопируй фото', clipDenied:'Браузер не дал доступ к буферу — разреши его, когда спросит, или добавь картинку через «Файлы»', imgPage:'Это ссылка на страницу, а не на картинку. Скопируй само фото и нажми «Вставить из буфера»', imgAdd:'Добавить', imgFile:'Картинка с устройства', imgUrl:'Картинка по ссылке', imgAsk:'Ссылка на картинку', imgFail:'Картинка не загрузилась: сайт её не отдаёт. Скачай её и добавь с устройства', imgHint:'Изменить картинку потом: «Выделить» → тап по ней', imgMove:'Двигать', imgRot:'Крутить', imgSize:'Размер', imgOp:'Прозр.', imgDone:'Готово', walk:'Прогуляться', walkHelp:'WASD — идти, двойное W или Shift — бег, пробел — прыжок, мышь — смотреть, Esc — выйти', pb:'Ставить / Ломать', ori:'Ориентация: ', ori_portrait:'вертикально', ori_landscape:'горизонтально', oriFail:'Телефон не дал повернуть экран', oriTap:'Экран ляжет после первого касания', save:'Сохранить проект', projs:'Проекты', pname:'Название проекта', none:'Нет сохранённых проектов', psaved:'Проект сохранён', lose:'Несохранённые изменения пропадут. Открыть?', delq:'Удалить проект «%»?', untitled:'Постройка', cut:'Слой', all:'все', q:'Поиск блока…', n:'блоков', hint:'Тап по сетке — поставить блок. Один палец — вращать, два — зум и сдвиг. Блок встаёт по направлению камеры, как в игре.', sure:'Очистить постройку?', bad:'Не удалось прочитать файл', loaded:'Загружено блоков: ', saved:'Файл сохранён', loading:'Загружаю ресурсы Minecraft ', fail:'Не удалось загрузить ресурсы. Нужен интернет.', recent:'Недавние', every:'Все блоки' },
  uk: { use:'Тиснути', pasted:'Вставлено:', ruler:'Лінійка', select:'Виділити', copy:'Копіювати', cutSel:'Вирізати', del:'Видалити', paste:'Вставити', firstCorner:'Тапни перший кут', icons:'Готую блоки', stick:'Паличка', tapBlock:'Затисни блок і веди палець до сторони', brush:'Пензель', line:'Лінія', box:'Куб', second:'Тапни другу точку', rmb:'ПКМ — друга точка', grow:'Коліщатко над гранню — розтягнути або стиснути', big:'Завелика область', place:'Ставити', break:'Ламати', pick:'Піпетка', paint:'Замінити', new:'Нова будівля', imp:'Відкрити .schem', exp:'Зберегти .schem', ver:'Версія: ', lang:'Мова: Українська', set:'Налаштування', sTheme:'Тема', dark:'Темна', light:'Світла', sPreset:'Одразу все', pFast:'Швидко', pBal:'Баланс', pHi:'Якість', sDist:'Дальність', sDistH:'Далі — не малюється: підлітай ближче', all2:'Все', sRes:'Чіткість', auto:'Авто', sShadow:'Тіні', on:'Увімк', off:'Вимк', sDeco:'Трава й квіти вдалині', show:'Видно', hide:'Сховати', sFps:'Лічильник FPS', tplTitle:'Нова будівля', tplHeavy:'256×256 — до 150 тис. блоків: на слабкому телефоні може гальмувати', k_empty:'Порожньо', k_grass:'Луг', k_river:'Річка', k_desert:'Пустеля', k_island:'Острів', k_mountains:'Гори', k_forest:'Ліс', reroll:'Інший варіант', tplMine:'Мої шаблони', tplFromScene:'ця сцена', tplName:'Назва шаблону', tplDelQ:'Видалити шаблон «%»?', genTerrain:'Генерую рельєф…', genPlace:'Розставляю блоки…', genTex:'Завантажую текстури…', genReady:'Світ готовий!', genGo:'У світ', genTap:'Тап — стрибок, тримай — вище', close:'Закрити', image:'Картинка', imgPickUrl:'Посилання', imgPickFile:'Файли', imgUrlHint:'Посилання або картинка з буфера', imgClip:'Вставити з буфера', clipEmpty:'У буфері немає картинки — спершу скопіюй фото', clipDenied:'Браузер не дав доступ до буфера — дозволь його, коли спитає, або додай картинку через «Файли»', imgPage:'Це посилання на сторінку, а не на картинку. Скопіюй саме фото й натисни «Вставити з буфера»', imgAdd:'Додати', imgFile:'Картинка з пристрою', imgUrl:'Картинка за посиланням', imgAsk:'Посилання на картинку', imgFail:'Картинка не завантажилась: сайт її не віддає. Завантаж її та додай з пристрою', imgHint:'Змінити картинку потім: «Виділити» → тап по ній', imgMove:'Рухати', imgRot:'Крутити', imgSize:'Розмір', imgOp:'Прозор.', imgDone:'Готово', walk:'Прогулятися', walkHelp:'WASD — йти, подвійне W або Shift — біг, пробіл — стрибок, миша — дивитися, Esc — вийти', pb:'Ставити / Ламати', ori:'Орієнтація: ', ori_portrait:'вертикально', ori_landscape:'горизонтально', oriFail:'Телефон не дав повернути екран', oriTap:'Екран ляже після першого дотику', save:'Зберегти проєкт', projs:'Проєкти', pname:'Назва проєкту', none:'Немає збережених проєктів', psaved:'Проєкт збережено', lose:'Незбережені зміни зникнуть. Відкрити?', delq:'Видалити проєкт «%»?', untitled:'Будівля', cut:'Шар', all:'усі', q:'Пошук блоку…', n:'блоків', hint:'Тап по сітці — поставити блок. Один палець — обертати, два — зум і зсув. Блок стає за напрямком камери, як у грі.', sure:'Очистити будівлю?', bad:'Не вдалося прочитати файл', loaded:'Завантажено блоків: ', saved:'Файл збережено', loading:'Завантажую ресурси Minecraft ', fail:'Не вдалося завантажити ресурси. Потрібен інтернет.', recent:'Нещодавні', every:'Усі блоки' },
  en: { use:'Use', pasted:'Pasted:', ruler:'Ruler', select:'Select', copy:'Copy', cutSel:'Cut', del:'Delete', paste:'Paste', firstCorner:'Tap the first corner', icons:'Preparing blocks', stick:'Debug', tapBlock:'Hold a block and slide to a side', brush:'Brush', line:'Line', box:'Box', second:'Tap the second point', rmb:'Right-click — second point', grow:'Scroll over a face to grow or shrink', big:'Area too large', place:'Place', break:'Break', pick:'Pick', paint:'Replace', new:'New build', imp:'Open .schem', exp:'Save .schem', ver:'Version: ', lang:'Language: English', set:'Settings', sTheme:'Theme', dark:'Dark', light:'Light', sPreset:'All at once', pFast:'Fast', pBal:'Balanced', pHi:'Quality', sDist:'Render distance', sDistH:'Beyond it nothing is drawn: fly closer', all2:'All', sRes:'Sharpness', auto:'Auto', sShadow:'Shadows', on:'On', off:'Off', sDeco:'Far grass & flowers', show:'Show', hide:'Hide', sFps:'FPS counter', tplTitle:'New build', tplHeavy:'256×256 — up to 150k blocks: may lag on a weak phone', k_empty:'Empty', k_grass:'Meadow', k_river:'River', k_desert:'Desert', k_island:'Island', k_mountains:'Mountains', k_forest:'Forest', reroll:'Another variant', tplMine:'My templates', tplFromScene:'this scene', tplName:'Template name', tplDelQ:'Delete template “%”?', genTerrain:'Generating terrain…', genPlace:'Placing blocks…', genTex:'Loading textures…', genReady:'World ready!', genGo:'Enter', genTap:'Tap — jump, hold — higher', close:'Close', image:'Image', imgPickUrl:'Link', imgPickFile:'Files', imgUrlHint:'Link or image from clipboard', imgClip:'Paste from clipboard', clipEmpty:'No image in the clipboard — copy a photo first', clipDenied:"Browser didn't allow clipboard access — allow it when asked, or add the image via Files", imgPage:'This is a page link, not an image. Copy the photo itself and tap Paste from clipboard', imgAdd:'Add', imgFile:'Image from device', imgUrl:'Image from link', imgAsk:'Image link', imgFail:"Image didn't load: the site doesn't share it. Download it and add from device", imgHint:'Edit the image later: Select → tap it', imgMove:'Move', imgRot:'Rotate', imgSize:'Size', imgOp:'Opacity', imgDone:'Done', walk:'Walk around', walkHelp:'WASD — move, double W or Shift — sprint, Space — jump, mouse — look, Esc — exit', pb:'Place / Break', ori:'Orientation: ', ori_portrait:'portrait', ori_landscape:'landscape', oriFail:"Phone didn't allow rotation", oriTap:'Screen will turn on your first touch', save:'Save project', projs:'Projects', pname:'Project name', none:'No saved projects', psaved:'Project saved', lose:'Unsaved changes will be lost. Open?', delq:'Delete project “%”?', untitled:'Build', cut:'Layer', all:'all', q:'Search block…', n:'blocks', hint:'Tap the grid to place a block. One finger rotates, two zoom and pan. Blocks face the camera like in game.', sure:'Clear the build?', bad:"Couldn't read the file", loaded:'Loaded blocks: ', saved:'File saved', loading:'Loading Minecraft assets ', fail:"Couldn't load assets. Internet needed.", recent:'Recent', every:'All blocks' },
};
const store = { get(k){ try { return localStorage.getItem(k); } catch { return null; } }, set(k,v){ try { localStorage.setItem(k,v); } catch {} } };
const nav = (navigator.language || 'en').slice(0,2);
let lang = store.get('mfb-lang') || (nav === 'uk' ? 'uk' : nav === 'ru' ? 'ru' : 'en');
const version = mc.VERSIONS.includes(store.get('mfb-ver')) ? store.get('mfb-ver') : mc.VERSIONS[0];
const t = k => T[lang][k];
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;

// ─── СЦЕНА ───────────────────────────────────────────────────────────────
const canvas = $('c');
// на плотном экране (телефоны 2.75–3×) сглаживание краёв не видно, а видеокарте оно стоит как ещё полкартинки
const renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2 });
const MAXR = Math.min(devicePixelRatio, 3); let pr = MAXR, prGood = 0;
renderer.setPixelRatio(pr); // полная чёткость экрана, без растягивания картинки
// графика (Настройки): dist — дальность в блоках (0 — всё), res — доля чёткости (0 — авто по FPS)
type Gfx = { dist: number, res: number, shadow: string, deco: string, fps: boolean };
const gfx: Gfx = { dist: 0, res: 0, shadow: 'auto', deco: 'near', fps: true, ...(() => { try { return JSON.parse(store.get('mfb-gfx')); } catch { return null; } })() };
// тень не пересчитывается каждый кадр: солнце стоит на месте — карту тени рисуем заново только после правки мира
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x16181d);
// ближняя граница не впритык — точнее глубина вдали (меньше мерцания); в прогулке — .05
const cam = new THREE.PerspectiveCamera(55, 1, .15, 2000); cam.position.set(9, 8, 12);
const controls = new OrbitControls(cam, canvas);
controls.enableDamping = true;
// мышь как в Blender: колёсико зажать — вращать, Shift+колёсико — сдвиг, крутить — зум; левая/правая — инструменты
controls.mouseButtons = { LEFT:-1 as THREE.MOUSE, MIDDLE:THREE.MOUSE.ROTATE, RIGHT:-1 as THREE.MOUSE };
// солнце с тенями + мягкий свет неба (без пересвета: верх ≈ 1, бока темнее, тень ≈ 0.4)
// в three.js яркость = сила / π, поэтому всё × PI
scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9590, 0.5 * Math.PI));
const SUN = new THREE.Vector3(0.55, 1, 0.35).normalize();
const sun = new THREE.DirectionalLight(0xfff4e0, 0.55 * Math.PI);
const DESK = matchMedia('(min-width:900px) and (pointer:fine)'); const LAND = matchMedia('(orientation:landscape) and (max-height:560px) and (pointer:coarse)'); // телефон лёжа // ПК: целый масштаб интерфейса, тени детальнее
sun.castShadow = true; sun.shadow.mapSize.set(DESK.matches ? 4096 : 2048, DESK.matches ? 4096 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI/2), new THREE.ShadowMaterial({ opacity:.35 }));
shadowFloor.position.y = -.5; shadowFloor.receiveShadow = true; scene.add(shadowFloor);
function fitSun(mn, mx) { // тень покрывает всю постройку
  const c = new THREE.Vector3().addVectors(mn, mx).multiplyScalar(.5), R = Math.max(8, mn.distanceTo(mx) / 2 + 3);
  sun.target.position.copy(c); sun.position.copy(c).addScaledVector(SUN, R * 2);
  Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: .1, far: R * 4 });
  sun.shadow.camera.updateProjectionMatrix();
}
// сетка шейдером: линии со сглаживанием (не рябят), вдали плавно исчезают, а не сливаются в «песок»
const gridMat = new THREE.ShaderMaterial({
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
const grid = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI/2), gridMat);
grid.position.y = -.499; grid.renderOrder = -1; scene.add(grid);
const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02,1.02,1.02)), new THREE.LineBasicMaterial({ color:0xffffff }));
ghost.visible = false; scene.add(ghost);
const mark = new THREE.LineSegments(ghost.geometry, new THREE.LineBasicMaterial({ color:0x7fd36a })); mark.visible = false; scene.add(mark);
function resize() { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth/innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
function applyGfx() {
  if (gfx.res) pr = MAXR * gfx.res; else if (pr > MAXR || pr < 1.5) pr = MAXR;
  renderer.setPixelRatio(pr); resize();
  scene.fog = gfx.dist ? new THREE.Fog(scene.background as THREE.Color, gfx.dist * .6, gfx.dist) : null; // край дальности — в дымку, а не обрывом
  $('fps').hidden = !gfx.fps; applyShadows();
}
const genEl = $('gen');
const fpsEl = $('fps'); let fpsN = 0, fpsT = performance.now();
renderer.setAnimationLoop(() => { if (!genEl.hidden) return; // под экраном загрузки сцену не рисуем — мини-игре вся мощность
  fpsN++; const now = performance.now(); if (now - fpsT >= 1000) { // кадров за последнюю секунду
    const fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now;
    // тяжело (меньше 30) — рисуем чуть меньше точек (не ниже 1.5×); 5 с подряд легко — возвращаем чёткость
    const npr = gfx.res ? pr : fps < 30 && pr > 1.5 ? Math.max(1.5, pr - .5) : fps >= 55 && pr < MAXR && ++prGood >= 5 ? Math.min(MAXR, pr + .5) : pr;
    if (fps < 55) prGood = 0;
    if (npr !== pr) { pr = npr; prGood = 0; renderer.setPixelRatio(pr); resize(); }
    fpsEl.textContent = fps + ' FPS' + (pr < MAXR && !gfx.res ? ' · ' + Math.round(pr / MAXR * 100) + '%' : '');
  }
  lod();
  if (walker) walkFrame(); else controls.update(); gridMat.uniforms.R.value = Math.max(40, cam.position.distanceTo(controls.target) * 3); placeRulerLabel(); renderer.render(scene, cam); });

// ─── ДАННЫЕ, ОТМЕНА ──────────────────────────────────────────────────────
// мир — куски 64×64 (world.ts): после правки пересобираются только задетые куски, куски вне кадра не рисуются
const world = new World(); // "x,y,z" -> "minecraft:oak_stairs[facing=east,...]"
const K = (x,y,z) => x+','+y+','+z;
const P = k => k.split(',').map(Number);
let hist = [], fut = [], tool = 'place', cutY = Infinity, rep = false; // rep — режим «Заменить» вместе с другими инструментами
let hotbar = (() => { try { const h = JSON.parse(store.get('mfb-hotbar')); if (h?.length === 9) return h; if (h?.length === 8) return [...h, '']; } catch {} return ['stone_bricks','oak_planks','oak_log','glass','oak_stairs','oak_slab','oak_fence','torch','lantern']; })();
let slot = 0, cur = hotbar[0];
function saveBar() { store.set('mfb-hotbar', JSON.stringify(hotbar)); cur = hotbar[slot]; ui(); }
function choose(n) { const i = hotbar.indexOf(n); if (i >= 0) slot = i; else hotbar[slot] = n; saveBar(); }
let recent = (() => { try { return JSON.parse(store.get('mfb-recent')) || []; } catch { return []; } })();

function run(ch, back?) {
  for (const [k,b,a] of back ? [...ch].reverse() : ch) { const v = back ? b : a; v ? world.set(k, v) : world.delete(k); }
  dirty();
}
function apply(ch) { if (!ch.length) return; run(ch); hist.push(ch); if (hist.length > 300) hist.shift(); fut = []; }
function undo() { const c = hist.pop(); if (c) { run(c, true); fut.push(c); } }
function redo() { const c = fut.pop(); if (c) { run(c); hist.push(c); } }

// list: [[key, state|null]] — плюс пересчёт соединений заборов/стен у соседей
const SIDES = { north:[0,-1], south:[0,1], west:[-1,0], east:[1,0] };
function edit(list: any[], raw?) { // raw — без пересчёта соединений (палочка отладки)
  const over = new Map<string, any>(list), get = (k: string) => over.has(k) ? over.get(k) : world.get(k);
  const touched = new Set<string>();
  for (const [k] of list) { touched.add(k); const p = P(k); for (const d of Object.values(SIDES)) touched.add(K(p[0]+d[0], p[1], p[2]+d[1])); }
  if (!raw) for (const k of touched) {
    const s = get(k); if (!s) continue;
    const p = P(k), nb = {};
    for (const [n, d] of Object.entries(SIDES)) nb[n] = get(K(p[0]+d[0], p[1], p[2]+d[1]));
    let c = mc.connect(s, nb);
    if (/chest$/.test(c) || c.includes('chest[')) { // пара сундуков: смотрим и пару партнёра, чтобы третий сундук не цеплялся
      c = mc.chestPair(c, nb);
      const pt = mc.parse(c).props.type;
      if (pt !== 'single') { const d = SIDES[{ left: { north:'east', east:'south', south:'west', west:'north' }, right: { north:'west', east:'north', south:'east', west:'south' } }[pt][mc.parse(c).props.facing]];
        const pk = K(p[0]+d[0], p[1], p[2]+d[1]), ps = get(pk); if (ps) { const want = mc.str(mc.parse(ps).name, { ...mc.parse(ps).props, type: pt === 'left' ? 'right' : 'left' }); if (want !== ps) { over.set(pk, want); touched.add(pk); } } }
    }
    if (c !== s) over.set(k, c);
  }
  const ch = [];
  for (const k of touched) { const b = world.get(k) || null, a = get(k) || null; if (a !== b) ch.push([k, b, a]); }
  apply(ch);
}

let queued = false, allDirty = true, maxY = 0, shadowsOn = true, tris = 0;
// тень — это вся сцена ещё раз (и расчёт тени на каждой точке): «Авто» — только у небольших построек
function applyShadows() {
  const on = gfx.shadow === 'on' || (gfx.shadow === 'auto' && tris < 600000);
  sun.castShadow = on; shadowFloor.visible = on; // без тени у солнца шейдеры вообще не считают тень
  shadowsOn = on; for (const l of chunkMeshes.values()) for (const m of l) m.castShadow = casts(m);
  renderer.shadowMap.needsUpdate = true;
}
// трава и цветы тень не бросают: от них только рябь, а это тысячи вырезанных картинок в карте тени
function casts(m: THREE.Mesh) { return shadowsOn && !(m.material as THREE.Material).transparent && !m.userData.deco;
}
const chunkMeshes = new Map<number, THREE.Mesh[]>(), pending = new Set<number>();
const M4 = new THREE.Matrix4();
function dirty() { if (!queued) { queued = true; requestAnimationFrame(rebuild); } }
function dirtyAll() { allDirty = true; dirty(); } // всё заново: слой
// куски собираются по нескольку за кадр (≈8 мс) — большой мир не замораживает экран и мини-игру
function rebuild() {
  queued = false;
  { // новые модели ещё грузятся — оставляем старую картинку, перестроим, когда всё готово (без мигания)
    const miss = world.states().filter(s => !mc.READY.has(s));
    if (miss.length) { queued = true; Promise.all(miss.map(s => mc.template(s).catch(() => mc.READY.set(s, { parts: [], quads: [], full: false })))).then(() => { queued = false; dirty(); }); return; }
  }
  if (allDirty) { for (const c of world.chunks.keys()) pending.add(c); for (const c of chunkMeshes.keys()) pending.add(c); allDirty = false; }
  for (const c of world.touched) pending.add(c); world.touched.clear();
  const T = world.pal.map(s => mc.READY.get(s)), O = Uint8Array.from(T, t => t?.opaque ? 1 : 0), C = Uint8Array.from(T, t => t?.cube ? 1 : 0), t0 = performance.now();
  for (const c of pending) { pending.delete(c); buildChunk(c, T, O, C); if (performance.now() - t0 > 8) break; }
  if (pending.size) return dirty();
  tris = 0; for (const l of chunkMeshes.values()) for (const m of l) tris += (m.geometry.index?.count ?? 0) / 3 * ((m as THREE.InstancedMesh).count ?? 1);
  applyShadows();
  maxY = world.maxY();
  const bb = world.bounds(world.size < 20000); // высота для «Слоя» и тень: на небольших — точно, на огромных — по кускам
  const cut = $<HTMLInputElement>('cut');
  cut.max = String(maxY); if (cutY === Infinity) cut.value = String(maxY);
  if (bb) fitSun(new THREE.Vector3(bb[0], 0, bb[2]), new THREE.Vector3(bb[3], bb[4], bb[5]));
  ui();
  saveWorld();
}
// сплошные блоки (и вода) — одна сетка на материал, только грани, которые видно; остальное (ступеньки, цветы…) — копиями модели
// по номеру палитры: O — сплошной непрозрачный (за ним грань не видна), C — собирается гранями; между одинаковыми (стекло, вода, листва) грань тоже не нужна
function buildChunk(k: number, T: any[], O: Uint8Array, C: Uint8Array) {
  drop(k);
  const c = world.chunks.get(k); if (!c || far(k, 48)) return; // за дальностью — не собираем: соберётся, когда подлетишь
  type G = { p: Float32Array, n: Float32Array, u: Float32Array, v: number }; // v — вершин записано; массивы растут вдвое
  const groups = new Map<THREE.Material, G>(), grow = (g: G) => { for (const [a, w] of [['p', 3], ['n', 3], ['u', 2]] as const) { const b = new Float32Array(g[a].length * 2 || 4096 * w); b.set(g[a]); g[a] = b; } }, inst = new Map<number, number[]>(), nb = [0, 0, 0, 0, 0, 0], runs = new Map<number, any>();
  const emit = (q: any, x: number, y: number, z: number, lift: boolean, len: number, az: boolean) => { // грань (или полоса из len граней вдоль x или z)
    let g = groups.get(q.mat); if (!g) groups.set(q.mat, g = { p: new Float32Array(0), n: new Float32Array(0), u: new Float32Array(0), v: 0 });
    if ((g.v + 4) * 3 > g.p.length) grow(g);
    for (let v = 0, j = g.v * 3, w = g.v * 2; v < 4; v++, j += 3, w += 2) {
      const px = q.p[v * 3], py = q.p[v * 3 + 1], pz = q.p[v * 3 + 2], e = len > 1 && (az ? pz : px) > 0 ? len - 1 : 0, gr = az ? q.gz : q.gx;
      g.p[j] = px + x + (az ? 0 : e); g.p[j + 1] = (lift && py > .3 ? .5 : py) + y; g.p[j + 2] = pz + z + (az ? e : 0); g.n[j] = q.n[0]; g.n[j + 1] = q.n[1]; g.n[j + 2] = q.n[2];
      g.u[w] = q.u[v * 2] + (e && gr[0] * e); g.u[w + 1] = q.u[v * 2 + 1] + (e && gr[1] * e);
    }
    g.v += 4;
  };
  for (const [y, l] of c.layers) {
    if (y > cutY) continue;
    const up = y + 1 > cutY ? null : c.layers.get(y + 1), dn = c.layers.get(y - 1);
    for (let i = 0; i < l.length; i++) {
      const id = l[i]; if (!id) continue;
      const lx = i & 63, lz = i >> 6;
      if (!C[id]) { let a = inst.get(id); if (!a) inst.set(id, a = []); a.push(c.x * CH + lx, y, c.z * CH + lz); continue; }
      // соседи; -1 — за краем куска (смотрим в соседний). Внутри земли ничего не видно — таких большинство, отсекаем сразу
      const a0 = lx < 63 ? l[i + 1] : -1, a1 = lx ? l[i - 1] : -1, a2 = up ? up[i] : 0, a3 = dn ? dn[i] : 0, a4 = lz < 63 ? l[i + 64] : -1, a5 = lz ? l[i - 64] : -1;
      if (a0 > 0 && a1 > 0 && a4 > 0 && a5 > 0 && O[a0] & O[a1] & O[a2] & O[a3] & O[a4] & O[a5]) continue;
      const x = c.x * CH + lx, z = c.z * CH + lz, t = T[id];
      nb[0] = a0 < 0 ? world.idAt(x + 1, y, z) : a0; nb[1] = a1 < 0 ? world.idAt(x - 1, y, z) : a1; nb[2] = a2; nb[3] = a3;
      nb[4] = a4 < 0 ? world.idAt(x, y, z + 1) : a4; nb[5] = a5 < 0 ? world.idAt(x, y, z - 1) : a5;
      if (O[nb[0]] && O[nb[1]] && O[nb[2]] && O[nb[3]] && O[nb[4]] && O[nb[5]]) continue;
      const lift = t.liquid && nb[2] === id; // вода под водой — до самого верха, без щелей
      for (let qi = 0; qi < t.quads.length; qi++) {
        const q = t.quads[qi];
        if (q.di >= 0) { const o = nb[q.di]; if (o && (O[o] || o === id)) continue; }
        // одинаковые грани подряд — одной полосой (текстура повторяется): по x, а боковые east/west — по z. Детали те же, треугольников в разы меньше
        const az = !q.gx && q.gz; if (!q.gx && !az) { emit(q, x, y, z, lift, 1, false); continue; }
        const key = (((id * 64 + qi) * 2 + (lift ? 1 : 0)) * 65) + (az ? lx + 1 : 0), r = runs.get(key), at = az ? lz : lx; // по z — своя полоса на каждый столбец x
        if (r && r.nx === at && r.y === y && (az ? r.x === x : r.z === z)) { r.len++; r.nx++; continue; }
        if (r) emit(r.q, r.x, r.y, r.z, r.lift, r.len, r.az);
        runs.set(key, { q, x, y, z, lift, len: 1, nx: at + 1, az });
      }
    }
  }
  for (const r of runs.values()) emit(r.q, r.x, r.y, r.z, r.lift, r.len, r.az);
  const list: THREE.Mesh[] = [];
  for (const [mat, g] of groups) {
    const geo = new THREE.BufferGeometry(), n = g.v, idx = new Uint32Array(n / 4 * 6);
    for (let q = 0, v = 0; v < n; v += 4) { idx[q++] = v; idx[q++] = v + 3; idx[q++] = v + 2; idx[q++] = v; idx[q++] = v + 2; idx[q++] = v + 1; }
    geo.setAttribute('position', new THREE.BufferAttribute(g.p.slice(0, n * 3), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(g.n.slice(0, n * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(g.u.slice(0, n * 2), 2)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = casts(m); scene.add(m); list.push(m);
  }
  for (const [id, ps] of inst) for (const part of T[id]?.parts || []) {
    const m = new THREE.InstancedMesh(part.geo, part.mat, ps.length / 3); m.userData.deco = !T[id].boxes?.length; // трава, цветы, факелы
    for (let j = 0; j < ps.length; j += 3) m.setMatrixAt(j / 3, M4.makeTranslation(ps[j], ps[j + 1], ps[j + 2]));
    m.computeBoundingSphere(); m.castShadow = casts(m); m.receiveShadow = true;
    scene.add(m); list.push(m);
  }
  chunkMeshes.set(k, list);
}
// мелочь (трава, цветы, факелы) в дальних кусках не рисуется: издалека её не видно, а это тысячи вырезанных картинок
function drop(k: number) { for (const m of chunkMeshes.get(k) || []) { scene.remove(m); if ((m as any).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); else m.geometry.dispose(); } chunkMeshes.delete(k); } // модель блока общая — её не трогаем
// от камеры до коробки куска (по высоте — от земли до верха мира)
function chunkDist(k: number) {
  const x0 = (Math.floor(k / 65536) - 32768) * CH, z0 = (k % 65536 - 32768) * CH, p = cam.position;
  return Math.hypot(Math.max(x0 - p.x, 0, p.x - x0 - CH), Math.max(-p.y, 0, p.y - maxY), Math.max(z0 - p.z, 0, p.z - z0 - CH));
}
const far = (k: number, pad: number) => gfx.dist > 0 && chunkDist(k) > gfx.dist + pad;
// дальность: подлетел — кусок собирается, улетел — убирается из памяти (с запасом, чтобы не мигал на границе)
function lod() {
  for (const k of world.chunks.keys()) if (!chunkMeshes.has(k) && !pending.has(k) && !far(k, 16)) { pending.add(k); dirty(); }
  for (const [k, l] of chunkMeshes) {
    if (far(k, 64)) { drop(k); continue; }
    const d = chunkDist(k), on = d < (gfx.dist || Infinity), deco = on && (gfx.deco === 'all' || d < 100);
    for (const m of l) m.visible = m.userData.deco ? deco : on;
  }
}
// постройка — в большом хранилище браузера, по кускам: правка одного блока переписывает один кусок, а не весь мир
let wSaveT: ReturnType<typeof setTimeout>;
const WKEY = 'https://mfb.local/world';
function saveWorld() { clearTimeout(wSaveT); wSaveT = setTimeout(async () => {
  const cs = [...world.unsaved]; world.unsaved.clear();
  for (const c of cs) { const d = world.chunkData(c); if (d) await dPut(WKEY + '/' + c, JSON.stringify(d)); }
  if (await dPut(WKEY + '/i', JSON.stringify({ pal: world.pal, c: [...world.chunks.keys()] }))) { store.set('mfb-world', ''); dataBox.then(b => b?.delete(WKEY)); } // старая запись одним списком больше не нужна
  else store.set('mfb-world', JSON.stringify(world.dump()));
}, 500); }
async function loadWorld() {
  const old = store.get('mfb-world') || '', i = await dGet(WKEY + '/i'); // в localStorage — если хранилища не было (или старая версия)
  if (old) return world.load(toDump(JSON.parse(old)));
  if (i) { const { pal, c } = JSON.parse(i), cs = await Promise.all(c.map((k: number) => dGet(WKEY + '/' + k))); world.load({ pal, c: cs.filter(Boolean).map(s => JSON.parse(s)) }); world.unsaved.clear(); return; }
  world.load(toDump(JSON.parse(await dGet(WKEY) || '[]'))); // мир старой версии — одним списком
}
// старый формат (список [ключ, состояние] или [x,y,z,имя]) → Dump; имена без состояния → состояние по умолчанию
const norm = (n: string) => !n ? '' : n.includes(':') ? n : mc.BLOCKS[n] ? mc.defaultState(n) : '';
function toDump(d: any): Dump {
  if (!Array.isArray(d)) return { ...d, pal: d.pal.map(norm) };
  const w = new World(); for (const e of d) if (e.length === 4) w.setId(e[0], e[1], e[2], w.id(norm(e[3]))); else w.set(e[0], norm(e[1]));
  return w.dump();
}
// мир целиком заменяется (новый, проект, импорт) — без отмены: история на миллион блоков не влезла бы в память
function replaceWorld(d: any) { world.load(toDump(d)); hist = []; fut = []; allDirty = true; dirty(); }

// ─── ВВОД ────────────────────────────────────────────────────────────────
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function aim(e) { const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left)/r.width*2 - 1, -(e.clientY - r.top)/r.height*2 + 1); ray.setFromCamera(ndc, cam); }
// луч по сетке блоков (шагами от клетки к клетке) — быстро на любом размере мира; у неполных блоков — точно по модели
const probe = new THREE.Mesh();
function cast(e) {
  aim(e);
  const o = ray.ray.origin, d = ray.ray.direction, tg = d.y < 0 && o.y > -.5 ? (-.5 - o.y) / d.y : Infinity, maxT = Math.min(tg, 1500);
  let x = Math.round(o.x), y = Math.round(o.y), z = Math.round(o.z), t = 0, f = null;
  const s = [Math.sign(d.x), Math.sign(d.y), Math.sign(d.z)], dt = [Math.abs(1 / d.x), Math.abs(1 / d.y), Math.abs(1 / d.z)];
  const tm = [d.x ? (x + s[0] * .5 - o.x) / d.x : Infinity, d.y ? (y + s[1] * .5 - o.y) / d.y : Infinity, d.z ? (z + s[2] * .5 - o.z) / d.z : Infinity];
  while (t <= maxT) {
    const id = f && y >= 0 && y <= cutY ? world.idAt(x, y, z) : 0;
    if (id) {
      const tp = mc.READY.get(world.pal[id]);
      if (!tp || tp.cube) { const point = o.clone().addScaledVector(d, t); return { key: K(x, y, z), pos: new THREE.Vector3(x, y, z), normal: f, point, dist: t }; }
      let best = null; probe.position.set(x, y, z); probe.updateMatrixWorld();
      for (const p of tp.parts) { probe.geometry = p.geo; probe.material = p.mat; const h = ray.intersectObject(probe, false)[0]; if (h && (!best || h.distance < best.distance)) best = h; }
      if (best) { const n = best.face.normal; return { key: K(x, y, z), pos: new THREE.Vector3(x, y, z), normal: mc.DIR[mc.dirOf([n.x, n.y, n.z])], point: best.point, dist: best.distance }; }
    }
    const a = tm[0] < tm[1] ? (tm[0] < tm[2] ? 0 : 2) : (tm[1] < tm[2] ? 1 : 2);
    t = tm[a]; tm[a] += dt[a]; if (a === 0) x += s[0]; else if (a === 1) y += s[1]; else z += s[2];
    f = [0, 0, 0]; f[a] = -s[a];
  }
  if (tg === Infinity) return null;
  const p = o.clone().addScaledVector(d, tg);
  return { pos: new THREE.Vector3(Math.round(p.x), 0, Math.round(p.z)), normal: [0, 1, 0], point: p, dist: tg };
}
const target = h => h.key ? h.pos.clone().add(new THREE.Vector3(...h.normal)) : h.pos;
const ctx = h => ({ normal:h.normal, look:cam.getWorldDirection(new THREE.Vector3()).toArray(), hitY:h.point.y - h.pos.y + .5 });
function partner(k) { // вторая половина двери / кровати / высокого цветка
  const { props } = mc.parse(world.get(k)), p = P(k);
  if (props.half === 'lower' || props.half === 'upper') return K(p[0], p[1] + (props.half === 'lower' ? 1 : -1), p[2]);
  if (props.part) { const d = mc.DIR[props.facing], s = props.part === 'foot' ? 1 : -1; return K(p[0]+d[0]*s, p[1], p[2]+d[2]*s); }
}
function pickBlock(k) { // как средняя кнопка мыши: блок с постройки — в текущий слот
  let n = mc.parse(world.get(k)).name; if (!mc.PALETTE.includes(n)) n = n.replace('wall_', '');
  choose(n);
}
function act(e, tl) {
  if (holo) return; // пока висит голограмма — тапы не ставят блоки
  if (tl === 'select' || imgEdit) { // картинки выбираются только «Выделить» (или пока одну правим) — строить сквозь них не мешают
    aim(e); const hi = ray.intersectObjects(imgMeshes(), false)[0], hb = cast(e); aim(e);
    if (hi && (!hb || hi.distance < hb.dist)) return editImg(hi.object as THREE.Mesh);
    if (imgEdit) return;
  }
  if (!cur && /place|line|box|paint/.test(tl)) return;
  const h = cast(e); if (!h) return;
  if (tl === 'ruler') { // линейка: два блока → длины по осям (с обоими крайними блоками) и расстояние
    const b = h.key ? h.pos : target(h);
    if (!ruler || ruler.b) { ruler = { a: b.clone(), b: null }; mark.position.copy(b); mark.visible = true; rulerLine.visible = false; $('rulerL').hidden = true; toast(t('second')); }
    else { ruler.b = b.clone(); mark.visible = false; showRuler(); }
    return;
  }
  if (tl === 'select' || tl === 'sel2') { // два угла области
    const b = h.key ? h.pos : target(h);
    if (e.pointerType === 'mouse') { // как в Axiom: ЛКМ — первая точка, ПКМ — вторая
      if (tl === 'sel2') sel = { a: sel?.a ?? b.clone(), b: b.clone() };
      else sel = { a: b.clone(), b: sel?.b ?? null };
      mark.position.copy(sel.a); mark.visible = !sel.b;
      toast(t(sel.b ? 'grow' : 'rmb'));
    } else if (!sel || sel.b) { sel = { a: b.clone(), b: null }; mark.position.copy(b); mark.visible = true; toast(t('second')); }
    else { sel.b = b.clone(); mark.visible = false; }
    showSel(); return ui();
  }
  if (tl === 'place' && rep) tl = 'paint'; // режим «Заменить»
  if (tl === 'place') {
    if (h.key) { // плита на плиту — двойная
      const { name, props } = mc.parse(world.get(h.key)), up = h.normal[1];
      if (name === cur && mc.BLOCKS[name]?.props.type?.includes('double') && ((props.type === 'bottom' && up > 0) || (props.type === 'top' && up < 0)))
        return edit([[h.key, mc.str(name, { ...props, type:'double' })]]);
    }
    const b = target(h); if (b.y < 0) return;
    const list = mc.place(cur, ctx(h)).map(([dx,dy,dz,s]) => [K(b.x+dx, b.y+dy, b.z+dz), s]);
    if (list.some(([k]) => world.has(k) || P(k)[1] < 0)) return;
    edit(list); used(cur); return;
  }
  if (tl === 'line' || tl === 'box') {
    const b = rep ? (h.key ? h.pos : null) : target(h); if (!b || b.y < 0) return; // с заменой — точки на самих блоках
    if (!mark.visible) { mark.position.copy(b); mark.visible = true; toast(t('second')); return; }
    mark.visible = false;
    const a = mark.position, s = mc.place(cur, ctx(h))[0][3];
    if (tl === 'box' && (Math.abs(a.x-b.x)+1) * (Math.abs(a.y-b.y)+1) * (Math.abs(a.z-b.z)+1) > 200000) return toast(t('big'));
    const list = (tl === 'line' ? line(a, b) : cube(a, b)).filter(([x,y,z]) => y >= 0 && world.has(K(x,y,z)) === rep).map(([x,y,z]) => [K(x,y,z), s]);
    if (list.length) { edit(list); used(cur); }
    return;
  }
  if (!h.key) return;
  if (tl === 'use') { // как правая кнопка: дверь — обе половины
    const ns = mc.use(world.get(h.key)); if (!ns) return;
    const list = [[h.key, ns]], o = partner(h.key);
    if (o && world.has(o) && 'open' in mc.parse(ns).props) { const os = mc.use(world.get(o)); if (os) list.push([o, os]); }
    return edit(list, true);
  }
  if (tl === 'break') { const o = partner(h.key); edit([[h.key, null], ...(o && world.has(o) ? [[o, null]] : [])]); }
  if (tl === 'paint') edit([[h.key, mc.place(cur, ctx(h))[0][3]]]);
  if (tl === 'pick') { pickBlock(h.key); if (tool === 'pick') setTool('place'); }
}
function line(a, b) {
  const n = Math.max(Math.abs(b.x-a.x), Math.abs(b.y-a.y), Math.abs(b.z-a.z)), out = [];
  for (let i = 0; i <= n; i++) { const f = n ? i/n : 0; out.push([Math.round(a.x+(b.x-a.x)*f), Math.round(a.y+(b.y-a.y)*f), Math.round(a.z+(b.z-a.z)*f)]); }
  return out;
}
function cube(a, b) {
  const out = [], [x0,x1] = [a.x,b.x].sort((p,q)=>p-q), [y0,y1] = [a.y,b.y].sort((p,q)=>p-q), [z0,z1] = [a.z,b.z].sort((p,q)=>p-q);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) out.push([x,y,z]);
  return out;
}
// кисть: ведёшь пальцем — блоки ставятся по слою, где начал
let stroke = null;
const plane = new THREE.Plane(), hitP = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function brushAt(e) {
  if (stroke.rep) { // кисть + замена: меняем блоки под пальцем
    const h = cast(e); if (!h?.key) return;
    stroke.s ||= mc.place(cur, ctx(h))[0][3];
    if (!stroke.orig.has(h.key)) { stroke.orig.set(h.key, world.get(h.key)); world.set(h.key, stroke.s); dirty(); }
    return;
  }
  let c;
  if (!stroke.s) {
    const h = cast(e); if (!h) return;
    c = target(h); if (c.y < 0) return;
    stroke.y = c.y; stroke.s = mc.place(cur, ctx(h))[0][3];
  } else {
    aim(e); plane.set(UP, -stroke.y);
    if (!ray.ray.intersectPlane(plane, hitP)) return;
    c = new THREE.Vector3(Math.round(hitP.x), stroke.y, Math.round(hitP.z));
  }
  for (const [x,y,z] of stroke.last ? line(stroke.last, c) : [[c.x,c.y,c.z]]) {
    const k = K(x,y,z); if (!world.has(k)) { world.set(k, stroke.s); stroke.cells.push([k, stroke.s]); }
  }
  stroke.last = c; dirty();
}
function endStroke() { // одним шагом в историю
  if (stroke.rep) { const o = stroke.orig, s0 = stroke.s; stroke = null; for (const [k, v] of o) world.set(k, v); if (o.size) { edit([...o.keys()].map(k => [k, s0])); used(cur); } else dirty(); return; }
  const cells = stroke.cells; stroke = null;
  for (const [k] of cells) world.delete(k);
  if (cells.length) { edit(cells); used(cur); } else dirty();
}
let down = null;
canvas.addEventListener('pointerdown', e => {
  if (e.isPrimary) down = { x:e.clientX, y:e.clientY, t:performance.now(), n:1, b:e.button }; else if (down) down.n++;
  if (stroke && !e.isPrimary) endStroke();
  else if (e.isPrimary && tool === 'brush' && e.button === 0 && cur) { stroke = { cells:[], rep, orig:new Map() }; brushAt(e); }
});
canvas.addEventListener('pointercancel', e => { if (stroke && e.isPrimary) endStroke(); });
canvas.addEventListener('pointerup', e => {
  if (stroke && e.isPrimary) { endStroke(); down = null; return; }
  if (!e.isPrimary || !down) return;
  const d = down; down = null;
  if (d.n > 1 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 500) return;
  act(e, d.b === 2 ? (tool === 'select' ? 'sel2' : 'break') : d.b === 1 ? 'pick' : tool);
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointermove', e => {
  if (stroke && e.isPrimary) return brushAt(e);
  if (e.pointerType !== 'mouse' || e.buttons) { ghost.visible = false; return; }
  const h = cast(e); ghost.visible = !!h;
  if (h) ghost.position.copy(/place|brush|line|box/.test(tool) && !rep ? target(h) : h.pos);
});
// виды с цифрового блока как в Blender
let mouseAt = null;
canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') mouseAt = e; });
function viewFrom(dir) { const d = cam.position.distanceTo(controls.target); cam.position.copy(controls.target).addScaledVector(dir.normalize(), d); controls.update(); }
function orbit(yaw, pitch) {
  const o = cam.position.clone().sub(controls.target), s = new THREE.Spherical().setFromVector3(o);
  s.theta += yaw; s.phi = Math.min(Math.PI - .01, Math.max(.01, s.phi + pitch));
  cam.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s)); controls.update();
}
function frameAll() {
  const b = world.bounds(); if (!b) return;
  const mn = new THREE.Vector3(b[0], b[1], b[2]), mx = new THREE.Vector3(b[3], b[4], b[5]);
  const c = mn.clone().add(mx).multiplyScalar(.5), R = mn.distanceTo(mx) / 2 + 2, dir = cam.position.clone().sub(controls.target).normalize();
  controls.target.copy(c); cam.position.copy(c).addScaledVector(dir, Math.min(R / Math.tan(cam.fov * Math.PI / 360), gfx.dist ? gfx.dist * .6 : Infinity)); controls.update(); // с ограниченной дальностью — не дальше её
}
const typing = (e: Event) => { const el = e.target as HTMLElement; return el?.tagName === 'INPUT' || el?.isContentEditable; }; // печатают в поле — горячие клавиши молчат
addEventListener('keydown', e => {
  if (typing(e)) return;
  if (e.code.startsWith('Numpad') || e.code === 'Home') {
    const back = e.ctrlKey ? -1 : 1, st = Math.PI / 12;
    ({ Numpad1: () => viewFrom(new THREE.Vector3(0, 0, back)), Numpad3: () => viewFrom(new THREE.Vector3(back, 0, 0)), Numpad7: () => viewFrom(new THREE.Vector3(0, back, back * .0001)),
       Numpad4: () => orbit(-st, 0), Numpad6: () => orbit(st, 0), Numpad8: () => orbit(0, -st), Numpad2: () => orbit(0, st),
       NumpadDecimal: () => { const h = mouseAt && cast(mouseAt); if (h) { controls.target.copy(h.key ? h.pos : h.point); controls.update(); } },
       Home: frameAll })[e.code]?.(); // по code: при выключенном NumLock Numpad7 приходит как key=Home
    e.preventDefault(); return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); redo(); }
  else if (/^[0-9]$/.test(e.key) && $('tools').children[(+e.key + 9) % 10]) ($('tools').children[(+e.key + 9) % 10] as HTMLElement).click();
  else if (e.key === 'Escape') { menu.hidden = true; $('proj').hidden = true; if (!inv.hidden) closeInv(); }
  else if (e.key === 'e' || e.key === 'у') inv.hidden ? openInv() : closeInv();
});

// ─── ИКОНКИ ──────────────────────────────────────────────────────────────
const ir = new THREE.WebGLRenderer({ alpha:true, antialias:true, preserveDrawingBuffer:true }); ir.setSize(128, 128);
const iscene = new THREE.Scene(); // свет иконок как в инвентаре игры: верх 1, левый бок ~0.8, правый ~0.6
iscene.add(new THREE.AmbientLight(0xffffff, .43 * Math.PI)); { const l = new THREE.DirectionalLight(0xffffff, .66 * Math.PI); l.position.set(-.5, 1, -.3); iscene.add(l); }
const icam = new THREE.OrthographicCamera(-.9, .9, .9, -.9, .1, 10); icam.position.set(-2, 1.7, -2); icam.lookAt(0, 0, 0);
const icons = new Map(), ready = new Map(); let iq: Promise<unknown> = Promise.resolve();
const ICON_V = 9, iconKey = n => `https://mfb.local/icon/${version}/${ICON_V}/${n}`; // ICON_V менять, когда меняется отрисовка иконок
function icon(n) {
  if (!icons.has(n)) icons.set(n, mc.cacheGet(iconKey(n)).then(hit => hit ? (ready.set(n, hit), hit) : drawIcon(n)));
  return icons.get(n);
}
function drawIcon(n) {
  const src = mc.iconSource(n);
  return (iq = iq.then(async () => {
    const s = await src;
    if (s.flat) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(s.flat, 0, 0, s.flat.width, s.flat.width, 0, 0, 128, 128); return c.toDataURL(); }
    const g = new THREE.Group(); for (const p of s.tpl.parts) g.add(new THREE.Mesh(p.geo, p.mat));
    iscene.add(g); ir.render(iscene, icam); iscene.remove(g);
    return ir.domElement.toDataURL();
  }).catch(() => '')).then(u => { ready.set(n, u); if (u) mc.cachePut(iconKey(n), u); return u; });
}

// ─── ИНТЕРФЕЙС ───────────────────────────────────────────────────────────
const menu = $('menu'), TOOLS = ['place','brush','line','box','select','ruler','use','stick','paint','image']; // «Ломать» — та же кнопка, что «Ставить»: переключение большой кнопкой / ПКМ
const TI = {
  place:'<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 9v6M9 12h6"/>',
  brush:'<path d="M4 20c3 0 5-2 5-4.5 0-1.4-1.1-2.5-2.5-2.5S4 14 4 15.5z"/><path d="M8.5 13.5L19 3l2 2-10.5 10.5"/>',
  line:'<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M6.5 17.5l11-11"/>',
  box:'<path d="M4 7.5L12 3l8 4.5v9L12 21l-8-4.5z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  break:'<path d="M4 9a12 12 0 0 1 16 0"/><path d="M12 6.5V21"/>',
  stick:'<path d="M4 20L16 8"/><path d="M18 2v3M22 6h-3M20.5 3.5l-1.5 1.5M14 6l4 4"/>',
  ruler:'<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
  use:'<path d="M9 11V5a1.5 1.5 0 0 1 3 0v5"/><path d="M12 10V8.5a1.5 1.5 0 0 1 3 0V11"/><path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 15.5a1.5 1.5 0 0 1 2.5-1.7L9 16"/>',
  select:'<rect x="4" y="4" width="16" height="16" stroke-dasharray="3 3"/>',
  pick:'<path d="M14 4l6 6-2 2-6-6z"/><path d="M13 9l-8 8v3h3l8-8"/>',
  paint:'<path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2"/><path d="M20 4v5h-5M4 20v-5h5"/>',
  image:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 3 3 3-4 5 6"/>',
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
};
$('tools').innerHTML = TOOLS.map((k, i) => `<button data-t="${k}"><svg viewBox="0 0 24 24">${TI[k]}</svg><span></span><kbd>${(i + 1) % 10}</kbd></button>`).join('');
const TOOLS_ICON = '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>'; // гаечный ключ
let lastBuild = 'place'; // к чему вернуться из «Ломать»
// окно инструментов растекается из 🔧 волнами и стекает обратно: форма — clip-path polygon, считается каждый кадр
const toolsEl = $('tools');
const morphSt = new WeakMap<HTMLElement, { p: number, raf: number }>(); // ход анимации каждого окна
const clamp01 = x => Math.min(1, Math.max(0, x));
const back = x => { const c = 1.4; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; }; // с перелётом, как жидкость
function toolsShape(p: number, W: number, H: number, now: number) {
  const b = 46, hp = back(clamp01(p / .6)), wp = back(clamp01((p - .25) / .75)); // сперва вверх полосой, потом вширь
  const w = Math.min(W, b + (W - b) * wp), h = Math.min(H, b + (H - b) * hp);
  const A = 9 * Math.sin(Math.PI * clamp01(p)) ** 1.5, ph = now / 70, r = Math.min(18 + 5 * (1 - p), w / 2, h / 2);
  const top = H - h, pts: string[] = [], P = (x, y) => pts.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
  const arc = (cx, cy, a0) => { for (let i = 0; i <= 5; i++) { const a = a0 + i * Math.PI / 10; P(cx + r * Math.cos(a), cy + r * Math.sin(a)); } };
  arc(r, top + r, Math.PI);                                                          // левый верхний угол
  for (let x = r; x <= w - r; x += 7) P(x, top + A * Math.sin(x / 16 - ph) * Math.sin(Math.PI * (x - r) / Math.max(1, w - 2 * r))); // верхний край — волна
  arc(w - r, top + r, -Math.PI / 2);                                                 // правый верхний
  for (let y = top + r; y <= H - r; y += 7) P(w + A * Math.sin((H - y) / 16 - ph) * Math.sin(Math.PI * (y - top - r) / Math.max(1, h - 2 * r)), y); // правый край — волна
  arc(w - r, H - r, 0); arc(r, H - r, Math.PI / 2);                                  // нижние углы
  return `polygon(${pts.join(',')})`;
}
function morph(el: HTMLElement, open: boolean, done?: () => void, from?: number) { // окно растекается из левого нижнего угла волной / стекает обратно
  const st = morphSt.get(el) || { p: 0, raf: 0 }; morphSt.set(el, st); cancelAnimationFrame(st.raf); if (from != null) st.p = from;
  const W = el.offsetWidth, H = el.offsetHeight, T = open ? 700 : 480, p0 = st.p, t0 = performance.now();
  const frame = (now: number) => {
    const k = clamp01((now - t0) / T);
    st.p = open ? p0 + (1 - p0) * k : p0 * (1 - (1 - (1 - k) ** 2)); // закрытие — с разгоном
    el.style.clipPath = toolsShape(st.p, W, H, now);
    if (k < 1) st.raf = requestAnimationFrame(frame);
    else if (!open) { el.classList.remove('closing'); el.style.clipPath = ''; done?.(); }
  };
  el.style.clipPath = toolsShape(st.p, W, H, t0); // сразу, чтобы не мелькнуло целое окно
  st.raf = requestAnimationFrame(frame);
}
function morphTools(open: boolean) { morph(toolsEl, open, () => { if (chipPending) { chipPending = false; setTimeout(showChips, 80); } }); }
function openTools() { toolsEl.classList.remove('closing'); toolsEl.classList.add('open'); morphTools(true); }
function closeTools() {
  if (!toolsEl.classList.contains('open')) return;
  toolsEl.classList.replace('open', 'closing'); morphTools(false);
}
// кружки справа от 🔧: включённый инструмент (кроме «Ставить») и режим «Заменить»; тап — выключить
let chipKey = '', chipT: ReturnType<typeof setTimeout>, chipPending = false;
function showChips() {
  if (toolsEl.classList.contains('open') || toolsEl.classList.contains('closing')) { chipPending = true; return; } // сперва окно втянется в 🔧
  const list = [...(lastBuild !== 'place' ? [['tool', lastBuild]] : []), ...(rep ? [['rep', 'paint']] : [])], key = list.map(c => c[1]).join();
  if (key === chipKey) return; chipKey = key;
  const el = $('chips'), want = new Set(list.map(([k, ic]) => k + ':' + ic)); clearTimeout(chipT);
  const gone = [...el.children as HTMLCollectionOf<HTMLElement>].filter(b => !want.has(b.dataset.id));
  gone.forEach(b => b.classList.add('gone'));                     // лишние кружки тают
  el.classList.toggle('on', list.length > 0); el.style.maxWidth = list.length * 41 + 'px'; // таблетка плавно тянется / сжимается
  const build = () => {
    const have = new Set([...el.children as HTMLCollectionOf<HTMLElement>].filter(b => !b.classList.contains('gone')).map(b => b.dataset.id));
    el.innerHTML = list.map(([k, ic]) => `<button data-c="${k}" data-id="${k}:${ic}"${have.has(k + ':' + ic) ? ' class="stay"' : ''} aria-label="${esc(t(ic))}"><svg viewBox="0 0 24 24">${TI[ic]}</svg></button>`).join('');
  };
  if (gone.length) chipT = setTimeout(build, 280); else build();  // оставшиеся не появляются заново (.stay)
}
$('chips').onclick = e => {
  const c = (e.target as HTMLElement).closest<HTMLElement>('[data-c]'); if (!c) return;
  if (c.dataset.c === 'tool') setTool('place'); else { rep = false; toast(t('paint') + ' ✗'); ui(); }
};
$('toolB').onclick = () => toolsEl.classList.contains('open') ? closeTools() : openTools();
// любое касание вне окна только закрывает его — блок не ставится, кнопка не нажимается
addEventListener('pointerdown', e => {
  const pick = $('imgPick'), on = toolsEl.classList.contains('open') || pick.classList.contains('open'), tg = e.target as Node;
  if (!on || pick.contains(tg) || (toolsEl.contains(tg) && !pick.classList.contains('open')) || $('toolB').contains(tg)) return;
  closePick(); closeTools(); e.stopPropagation(); e.preventDefault();
  const eat = (ev: Event) => { ev.stopPropagation(); ev.preventDefault(); }; // и click от этого же касания
  addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 600);
}, { capture: true });
$('modeB').onclick = () => setTool(tool === 'break' ? lastBuild : 'break');
$('cutB').onclick = () => { $('cutW').hidden = !$('cutW').hidden; menu.hidden = true; };
$('tools').onclick = e => { const b = (e.target as HTMLInputElement).closest('button'); if (!b) return;
  if (b.dataset.t === 'image') return openPick(b); // картинка — не инструмент: из кнопки растекается окошко «Ссылка / Файлы»
  if (b.dataset.t === 'paint') { rep = !rep; toast(t('paint') + (rep ? ' ✓' : ' ✗')); mark.visible = false; if (rep && /break|pick|stick/.test(tool)) setTool('place'); else ui(); } else { if (/break|pick|stick/.test(b.dataset.t)) rep = false; setTool(b.dataset.t); } closeTools(); };
function setTool(k) { tool = k; if (!/break|pick/.test(k)) lastBuild = k; ghost.visible = mark.visible = false; toast(t(k)); if (k === 'stick') toast(t(k) + ' — ' + t('tapBlock')); if (k !== 'select') { sel = null; showSel(); endHolo(); } if (k !== 'ruler') { ruler = null; rulerLine.visible = false; $('rulerL').hidden = true; } else if (!holo) toast(t(k) + ' — ' + t('firstCorner')); controls.touches.ONE = k === 'brush' ? -1 as THREE.TOUCH : THREE.TOUCH.ROTATE; ui(); }
function used(n) { recent = [n, ...recent.filter(x => x !== n)].slice(0, 12); store.set('mfb-recent', JSON.stringify(recent)); }
let toastT, uiT;
function toast(s) { const el = $('toast'); el.textContent = s; el.style.opacity = '1'; clearTimeout(toastT); toastT = setTimeout(() => el.style.opacity = '0', 2200); }
function ui() {
  for (const b of $('tools').children as HTMLCollectionOf<HTMLElement>) { b.querySelector('span').textContent = b.title = t(b.dataset.t === 'place' ? 'pb' : b.dataset.t); b.setAttribute('aria-label', b.title); b.classList.toggle('on', b.dataset.t === 'paint' ? rep : b.dataset.t === 'place' ? /place|break/.test(tool) : b.dataset.t === tool); }
  hud(); selBar();
  $('toolB').firstElementChild.innerHTML = TOOLS_ICON; showChips();
  $('modeB').firstElementChild.innerHTML = tool === 'break' ? TI.break : TI.place; $('modeB').classList.toggle('brk', tool === 'break');
  if ($('curName').dataset.n !== cur) { // название над хотбаром на 2 секунды, как в игре
    const el = $('curName'); el.dataset.n = cur; el.textContent = cur ? mc.nameOf(cur) : ''; el.style.opacity = cur ? '1' : '0';
    clearTimeout(uiT); uiT = setTimeout(() => el.style.opacity = '0', 2000);
  }
  $('cnt').textContent = world.size + ' ' + t('n');
  $('hint').textContent = world.size ? '' : t('hint');
  $('cutB').textContent = t('cut') + ': ' + (cutY === Infinity ? t('all') : cutY); $('cutB').classList.toggle('on', cutY !== Infinity);
  $('newB').textContent = t('new'); $('impB').textContent = t('imp'); $('expB').textContent = t('exp');
  $('verB').textContent = t('ver') + version; $('langB').textContent = t('lang'); $('genGo').textContent = t('genGo'); $('genHint').textContent = t('genTap'); $('genReadyT').textContent = t('genReady'); $('walkB').title = t('walk'); $('saveB').textContent = t('save'); $('projB').textContent = t('projs'); $('title').textContent = proj?.name || 'MF-Blocks'; $('setB').textContent = t('set'); $('oriB').textContent = t('ori') + t('ori_' + ori);
  for (const id of ['undo','redo']) $(id).style.opacity = (id === 'undo' ? hist : fut).length ? '1' : '.4';
  document.documentElement.lang = lang;
}
const esc = s => s.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
// ─── ХОТБАР НА ЭКРАНЕ (текстуры игры) ────────────────────────────────────
// тёмный интерфейс: текстуры из Default Dark Mode (nebulr, CC BY-NC-SA 4.0) лежат в public/ddm, остальное — из игры
const DARK = new Set(['sprites/hud/hotbar', 'sprites/hud/hotbar_selection', 'container/creative_inventory/tab_items', 'container/creative_inventory/tab_item_search', 'sprites/container/creative_inventory/scroller', 'sprites/container/creative_inventory/scroller_disabled', ...[1,2,3,4,5,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_top_${k}${i}`))]);
let dark = store.get('mfb-theme') !== 'light'; document.documentElement.classList.toggle('light', !dark);
const G = p => dark && DARK.has(p) ? './ddm/' + p + '.png' : mc.texUrl('gui/' + p);
let hudKey = '';
function hud() {
  const k = hotbar.join() + slot; if (k === hudKey) return; hudKey = k;
  $('hud').innerHTML = `<img class="bg px" src="${G('sprites/hud/hotbar')}" alt=""><img class="sel px" style="left:${20 * slot - 1}px" src="${G('sprites/hud/hotbar_selection')}" alt="">` +
    hotbar.map((n, i) => `<img class="it" data-i="${i}" style="left:${3 + 20 * i}px" alt="">`).join('');
  hotbar.forEach((n, i) => n && icon(n).then(u => { const im = $('hud').querySelector<HTMLImageElement>(`[data-i="${i}"]`); if (im && hotbar[i] === n) im.src = u; }));
}
function sizeHud() {
  // телефон лёжа: по бокам кнопки под большие пальцы (~90 px с каждой стороны), хотбар не выше ~50 px — место под постройку
  const land = LAND.matches, avail = innerWidth - (land ? 2 * 96 : 8) - $('more').offsetWidth - 4, dpr = devicePixelRatio; // целый масштаб в точках экрана — все пиксели одного размера
  const want = Math.min(avail / 182, land ? 50 / 22 : 3); // вверх, если влезает и не выше предела
  let S = Math.max(1, Math.ceil(want * dpr)) / dpr; if (182 * S > avail || (land && 22 * S > 50)) S = Math.max(1, Math.floor(want * dpr)) / dpr;
  $('hud').style.transform = `scale(${S})`; $('hudW').style.width = 182 * S + 'px'; $('hudW').style.height = 22 * S + 'px';
  document.documentElement.style.setProperty('--fh', document.querySelector('footer').offsetHeight + 'px');
}
addEventListener('resize', () => { sizeHud(); if (!inv.hidden) openInv(); });
$('hud').addEventListener('pointerdown', e => {
  const r = $('hud').getBoundingClientRect(), i = Math.min(8, Math.max(0, Math.floor(((e.clientX - r.left) / r.width * 182 - 1) / 20)));
  slot = i; cur = hotbar[i]; if (/break|pick/.test(tool)) setTool(lastBuild); else ui();
});

// ─── ИНВЕНТАРЬ КАК В ТВОРЧЕСКОМ ─────────────────────────────────────────
// окно 195×136, сетка 9×5 с шагом 18 от (9,18), хотбар на y=112, полоса прокрутки x=175
const inv = $('inv'), box = $('invBox'), SEARCH = 5;
let invTab = Math.min(+store.get('mfb-tab') || 0, SEARCH), pos = 0, list = [], carried = null, S = 2, g = null;
const tabX = i => i < SEARCH ? 27 * i : 195 - 27 + 1;
const rows = () => Math.max(0, Math.ceil(list.length / 9) - 5);
const clampPos = v => Math.min(rows(), Math.max(0, v));
// плавная прокрутка: pos — в рядах (дробный); после свайпа — инерция, в конце — доводка до целого ряда
let vel = 0, goal = null, raf = 0;
function scrollStep() {
  raf = 0;
  if (goal != null) { pos += (goal - pos) * .3; if (Math.abs(goal - pos) < .01) { pos = goal; goal = null; } }
  else if (Math.abs(vel) > .005) { pos += vel; vel *= .93; if (clampPos(pos) !== pos) { pos = clampPos(pos); vel = 0; } }
  else { vel = 0; if (Math.round(pos) === pos) return fillInv(); goal = Math.round(pos); }
  fillInv(); raf = requestAnimationFrame(scrollStep);
}
const scrollAnim = () => { if (!raf) raf = requestAnimationFrame(scrollStep); };
const stopScroll = () => { cancelAnimationFrame(raf); raf = 0; vel = 0; goal = null; };
function invList() {
  if (invTab !== SEARCH) return mc.tabItems(mc.TABS[invTab]);
  const q = ($<HTMLInputElement>('q')?.value || '').trim().toLowerCase();
  return mc.PALETTE.filter(n => !q || n.includes(q.replace(/ /g, '_')) || mc.nameOf(n).toLowerCase().includes(q));
}
function openInv() {
  menu.hidden = true; inv.hidden = false;
  S = Math.min((innerWidth - 12) / 195, (innerHeight - 24) / 168); // окно 136 + вкладки 28 + чуть воздуха S = DESK.matches ? Math.max(1, Math.min(4, Math.floor(S))) : Math.max(1, Math.floor(S * devicePixelRatio)) / devicePixelRatio;
  box.style.transform = `scale(${S})`;
  const dp = v => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; // ровно по точкам экрана — без полупикселей
  box.style.left = dp((innerWidth - 195 * S) / 2); box.style.top = dp((innerHeight - 136 * S) / 2 + 14 * S);
  renderInv();
}
function closeInv() { inv.hidden = true; carried = null; $('drag').hidden = true; g = null; stopScroll(); ui(); }
let renderTok = 0;
async function renderInv() { // собираем окно в стороне, ждём картинки и только потом показываем — без мигания
  const my = ++renderTok;
  const tabs = [...mc.TABS.map(tb => ({ title: mc.NAMES['itemGroup.' + tb.id] || tb.id, icon: tb.icon })), { title: mc.NAMES['itemGroup.search'] || 'Search', icon: null }];
  const tabHtml = (tb, i) => `<div class="tab" data-tab="${i}" style="left:${tabX(i)}px;top:-28px"><img class="t px" src="${G(`sprites/container/creative_inventory/tab_top_${i === invTab ? '' : 'un'}selected_${i < SEARCH ? i + 1 : 7}`)}" alt="">` +
    (tb.icon ? `<img class="i" data-icon="${tb.icon}" alt="">` : `<img class="i px" style="left:7px;top:11px;width:12px;height:12px" src="${G('sprites/icon/search')}" alt="">`) + '</div>';
  const search = invTab === SEARCH, q = $<HTMLInputElement>('q')?.value || '';
  const bg = G('container/creative_inventory/tab_' + (search ? 'item_search' : 'items'));
  const tpl = document.createElement('div');
  tpl.innerHTML = tabs.map((tb, i) => i === invTab ? '' : tabHtml(tb, i)).join('') +
    `<div class="bgw"><img class="px" src="${bg}" alt=""></div>` + tabHtml(tabs[invTab], invTab) +
    (search ? `<input id="q" autocomplete="off" spellcheck="false" value="${esc(q)}">` : `<div id="invTitle">${esc(tabs[invTab].title)}</div>`) +
    // 6 рядов ячеек (5 видно + 1 при прокрутке); рамка ячейки вырезана из той же текстуры окна — едет вместе с блоком
    `<div id="gclip"><div id="gin" style="--slot:url('${bg}')">` +
    Array.from({ length: 54 }, (_, i) => `<div class="sl" data-g="${i}" style="left:${i % 9 * 18}px;top:${(i / 9 | 0) * 18}px"><img alt=""></div>`).join('') + '</div></div>' +
    Array.from({ length: 9 }, (_, i) => `<div class="sl" data-h="${i}" style="left:${9 + i * 18}px;top:112px"><img alt=""></div>`).join('') +
    `<img id="scroller" class="px" alt="">`;
  for (const im of tpl.querySelectorAll<HTMLImageElement>('[data-icon]')) setIcon(im, im.dataset.icon);
  list = invList(); pos = clampPos(pos); fillInv(tpl);
  await Promise.all([...tpl.querySelectorAll('img')].map(im => im.getAttribute('src') ? im.decode().catch(() => {}) : null));
  if (my !== renderTok) return; // пока ждали — уже переключили вкладку
  box.replaceChildren(...tpl.childNodes);
  if (search) { const qi = $('q'); qi.oninput = () => { stopScroll(); pos = 0; list = invList(); fillInv(); }; }
}
function setIcon(im, n) { // готовая иконка — сразу, иначе слот пуст, пока грузится (раньше висела старая)
  n = n || ''; if (im.dataset.n === n && (!n || im.getAttribute('src'))) return; // уже стоит — не трогаем (прокрутка 60 раз в секунду)
  im.dataset.n = n; if (!n) return im.removeAttribute('src');
  if (ready.has(n)) im.src = ready.get(n); else { im.removeAttribute('src'); icon(n).then(u => { if (im.dataset.n === n) im.src = u; }); }
}
function fillInv(root: HTMLElement = box) {
  const gin = root.querySelector<HTMLElement>('#gin'); if (!gin) return;
  const base = Math.floor(pos);
  gin.style.transform = `translateY(${-(pos - base) * 18}px)`;
  for (const el of root.querySelectorAll<HTMLElement>('[data-g]')) setIcon(el.firstChild, list[base * 9 + +el.dataset.g]);
  for (const el of root.querySelectorAll<HTMLElement>('[data-h]')) setIcon(el.firstChild, hotbar[+el.dataset.h]);
  const sc = root.querySelector<HTMLImageElement>('#scroller'), m = rows(), src = G('sprites/container/creative_inventory/scroller' + (m ? '' : '_disabled'));
  if (sc.getAttribute('src') !== src) sc.src = src;
  sc.style.top = 18 + (m ? (112 - 15) * pos / m : 0) + 'px';
}
function showDrag(n, x, y) { const d = $('drag'); if (!n) { d.hidden = true; return; } setIcon(d, n); d.style.width = d.style.height = 16 * S + 'px'; d.style.left = x + 'px'; d.style.top = y + 'px'; d.hidden = false; }
const itemOf = el => el?.dataset.g != null ? list[Math.floor(pos) * 9 + +el.dataset.g] : el?.dataset.h != null ? hotbar[+el.dataset.h] : null;
inv.addEventListener('pointerdown', e => {
  if (!box.contains(e.target as Node) && e.target === inv) { g = { out: true }; return; }
  if ((e.target as HTMLInputElement).id === 'q') return;
  stopScroll(); // тап во время инерции — остановить, как в телефоне
  const t = (e.target as HTMLInputElement).closest<HTMLElement>('[data-g],[data-h],[data-tab]') || ((e.target as HTMLInputElement).id === 'scroller' ? e.target as HTMLElement : null);
  g = { x: e.clientX, y: e.clientY, t, pos0: pos, mode: null, lt: performance.now(), v: 0 };
  const bx = box.getBoundingClientRect(), nx = (e.clientX - bx.left) / S, ny = (e.clientY - bx.top) / S;
  if (nx > 172 && ny > 16 && ny < 132) g.mode = 'bar';
  if (t?.dataset.g != null || t?.dataset.h != null) g.timer = setTimeout(() => { // долгое нажатие — тащить предмет
    const n = itemOf(t); if (g && !g.mode && n) { g.mode = 'drag'; g.item = n; showDrag(n, g.lx ?? g.x, g.ly ?? g.y); navigator.vibrate?.(10); }
  }, 280);
  inv.setPointerCapture(e.pointerId); e.preventDefault();
});
inv.addEventListener('pointermove', e => {
  if (carried && !g?.mode) showDrag(carried, e.clientX, e.clientY);
  if (!g || g.out) return;
  g.lx = e.clientX; g.ly = e.clientY;
  const dy = e.clientY - g.y;
  if (g.mode === 'drag') return showDrag(g.item, e.clientX, e.clientY);
  if (g.mode === 'bar') { const r = box.getBoundingClientRect(); pos = Math.min(1, Math.max(0, ((e.clientY - r.top) / S - 18 - 7.5) / 97)) * rows(); return fillInv(); }
  if (!g.mode && Math.hypot(e.clientX - g.x, dy) > 8) { clearTimeout(g.timer); g.mode = 'scroll'; g.y = e.clientY; g.pos0 = pos; return; }
  if (g.mode === 'scroll') { // палец тащит ряды 1:1, скорость — для инерции
    const now = performance.now(), np = clampPos(g.pos0 - dy / (18 * S));
    g.v = g.v * .5 + (np - pos) / Math.max(1, now - g.lt) * 16.7 * .5; g.lt = now; pos = np; fillInv();
  }
});
inv.addEventListener('pointerup', e => {
  if (!g) return; clearTimeout(g.timer);
  const G0 = g; g = null;
  if (G0.out) return e.target === inv && closeInv();
  if (G0.mode === 'drag') { // отпустил над слотом хотбара — кладём; вынес из хотбара — убираем
    const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-h]');
    const from = G0.t.dataset.h != null ? +G0.t.dataset.h : null;
    if (to) { const i = +to.dataset.h; if (from != null) [hotbar[i], hotbar[from]] = [G0.item, hotbar[i]]; else hotbar[i] = G0.item; }
    else if (from != null) hotbar[from] = '';
    showDrag(carried, e.clientX, e.clientY); saveBar(); return fillInv();
  }
  if (G0.mode === 'scroll') { vel = performance.now() - G0.lt > 80 ? 0 : G0.v; return scrollAnim(); } // палец остановился перед отпусканием — без инерции
  if (G0.mode === 'bar') return scrollAnim();
  if (G0.mode) return;
  const t = G0.t;
  if (t?.dataset.tab != null) { if (+t.dataset.tab === invTab) return; invTab = +t.dataset.tab; store.set('mfb-tab', invTab); stopScroll(); pos = 0; return renderInv(); }
  if (t?.dataset.g != null) carried = carried ? null : itemOf(t) || null; // взять / выбросить взятое
  else if (t?.dataset.h != null) { const i = +t.dataset.h, old = hotbar[i]; hotbar[i] = carried || ''; carried = old || null; saveBar(); }
  showDrag(carried, e.clientX, e.clientY); fillInv();
});
inv.addEventListener('wheel', e => { goal = clampPos(Math.round(goal ?? pos) + Math.sign(e.deltaY)); vel = 0; scrollAnim(); }, { passive: true });
$('more').onclick = openInv;
// ─── ЛИНЕЙКА ─────────────────────────────────────────────────────────────
let ruler = null;
const rulerLine = new THREE.Group(); rulerLine.visible = false; scene.add(rulerLine);
function showRuler() {
  rulerLine.clear();
  const { a, b } = ruler, Y = new THREE.LineBasicMaterial({ color:0xffd54a, depthTest:false });
  rulerLine.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), Y));
  for (const p of [a, b]) { const e = new THREE.LineSegments(ghost.geometry, Y); e.position.copy(p); rulerLine.add(e); }
  rulerLine.renderOrder = 5; rulerLine.visible = true;
  const d = b.clone().sub(a), n = v => Math.abs(v) + 1;
  $('rulerL').textContent = `X ${n(d.x)} · Y ${n(d.y)} · Z ${n(d.z)} · ↗ ${+d.length().toFixed(1)}`;
  $('rulerL').hidden = false;
}
const rv = new THREE.Vector3();
function placeRulerLabel() {
  if (!ruler?.b) return;
  rv.copy(ruler.a).add(ruler.b).multiplyScalar(.5).project(cam);
  const el = $('rulerL'), r = canvas.getBoundingClientRect();
  el.style.left = (rv.x + 1) / 2 * r.width + r.left + 'px'; el.style.top = (1 - rv.y) / 2 * r.height + r.top + 'px';
  el.style.visibility = rv.z < 1 ? 'visible' : 'hidden';
}

// ─── ВЫДЕЛЕНИЕ, БУФЕР, ГОЛОГРАММА (как Axiom) ────────────────────────────
let sel = null, clip = null, holo = null;
const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color:0x4fc3ff }));
selBox.visible = false; scene.add(selBox);
const tc = new TransformControls(cam, renderer.domElement);
tc.setTranslationSnap(1); tc.setSize(1.4); scene.add(tc);
tc.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });
const selRange = () => [sel.a.clone().min(sel.b), sel.a.clone().max(sel.b)];
function showSel() {
  if (!sel?.b) { selBox.visible = false; return; }
  const [mn, mx] = selRange();
  selBox.position.copy(mn).add(mx).multiplyScalar(.5); selBox.scale.set(mx.x - mn.x + 1.04, mx.y - mn.y + 1.04, mx.z - mn.z + 1.04); selBox.visible = true;
}
// колёсико над гранью выделения: вверх — грань наружу, вниз — внутрь (раньше зума камеры)
canvas.addEventListener('wheel', e => {
  if (tool !== 'select' || !sel?.b || holo || e.shiftKey) return;
  const [mn, mx] = selRange();
  aim(e);
  const p = ray.ray.intersectBox(new THREE.Box3(mn.clone().subScalar(.5), mx.clone().addScalar(.5)), new THREE.Vector3());
  if (!p) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const d = -Math.sign(e.deltaY);
  let best = Infinity, ax = 'x', hi = true; // грань, ближе всего к точке попадания
  for (const a of ['x', 'y', 'z'] as const) for (const [isHi, v] of [[false, mn[a] - .5], [true, mx[a] + .5]] as const) {
    const dist = Math.abs(p[a] - v); if (dist < best) { best = dist; ax = a; hi = isHi; }
  }
  if (hi) mx[ax] = Math.max(mn[ax], mx[ax] + d); else mn[ax] = Math.min(mx[ax], mn[ax] - d);
  sel = { a: mn, b: mx }; showSel(); ui();
}, { capture: true, passive: false });
function selKeys() {
  const [mn, mx] = selRange();
  return [...world.keysIn(mn.toArray(), mx.toArray())];
}
function copySel() { // блоки относительно центра — чтобы вертеть вокруг середины
  const [mn, mx] = selRange(), c = mn.clone().add(mx).multiplyScalar(.5).round();
  clip = selKeys().map(k => { const p = P(k); return [p[0] - c.x, p[1] - c.y, p[2] - c.z, world.get(k)]; });
  return c;
}
const ghostMats = new Map();
const ghostMat = m => { if (!ghostMats.has(m)) { const g = m.clone(); g.transparent = true; g.opacity = .55; g.depthWrite = false; ghostMats.set(m, g); } return ghostMats.get(m); };
async function startHolo(pos) {
  endHolo(); if (!clip?.length) return;
  const g = new THREE.Group(), groups = new Map();
  g.position.copy(pos);
  for (const b of clip) { let l = groups.get(b[3]); if (!l) groups.set(b[3], l = []); l.push(b); }
  for (const [s, list] of groups) {
    const tpl = await mc.template(s);
    for (const part of tpl.parts) {
      const m = new THREE.InstancedMesh(part.geo, ghostMat(part.mat), list.length);
      list.forEach(([x, y, z], i) => m.setMatrixAt(i, M4.makeTranslation(x, y, z)));
      m.computeBoundingSphere(); g.add(m);
    }
  }
  scene.add(g); tc.attach(g); holo = { g };
  sel = null; showSel(); ui();
}
function endHolo() {
  if (!holo) return;
  tc.detach(); scene.remove(holo.g); holo.g.traverse(o => o.isInstancedMesh && o.dispose()); holo = null; ui();
}
function pasteHolo() {
  const k = ((Math.round(holo.g.rotation.y / (Math.PI / 2)) % 4) + 4) % 4, p = holo.g.position;
  const list = clip.map(([x, y, z, s]) => { let rx = x, rz = z; for (let i = 0; i < k; i++) [rx, rz] = [rz, -rx]; return [K(Math.round(p.x + rx), Math.round(p.y + y), Math.round(p.z + rz)), mc.rotate(s, k)]; })
    .filter(([key]) => P(key)[1] >= 0);
  edit(list); toast(t('pasted') + ' ' + list.length); // голограмма остаётся — можно вставлять дальше, закрыть — ✕
}
function selAction(a) {
  if (a[0] === 'i' && imgAction(a)) return;
  if (a === 'copy') startHolo(copySel());
  if (a === 'cut') { const c = copySel(); edit(selKeys().map(k => [k, null])); startHolo(c); }
  if (a === 'del') { edit(selKeys().map(k => [k, null])); sel = null; showSel(); }
  if (a === 'paste') startHolo(sel?.b ? selBox.position.clone().round() : controls.target.clone().round().setY(Math.max(0, Math.round(controls.target.y))));
  if (a === 'rotl') holo.g.rotation.y += Math.PI / 2;
  if (a === 'rotr') holo.g.rotation.y -= Math.PI / 2;
  if (a === 'put') pasteHolo();
  if (a === 'close') { endHolo(); sel = null; showSel(); mark.visible = false; }
  ui();
}
const IMG_I = {
  move: '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',
  rot: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
  size: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
  op: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  del: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  cut: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8 16.5L18 4M16 16.5L6 4"/>',
  paste: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  rotl: '<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v5h5"/>',
  rotr: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
};
function selBar() {
  // правка картинки — капсула с иконками и короткими подписями (влезает и на узкий телефон), текущий режим подсвечен
  const ib = (a: string, icon: string, l: string, cls = '') => `<button data-a="${a}" class="${cls}"><svg viewBox="0 0 24 24">${icon}</svg><span>${esc(l)}</span></button>`;
  const html = imgEdit ? ib('imove', IMG_I.move, t('imgMove'), tc.mode === 'translate' ? 'on' : '') + ib('irot', IMG_I.rot, t('imgRot'), tc.mode === 'rotate' ? 'on' : '') + ib('isize', IMG_I.size, t('imgSize'), tc.mode === 'scale' ? 'on' : '')
      + ib('iop', IMG_I.op, Math.round(imgEdit.userData.img.op * 100) + '%') + ib('idel', IMG_I.del, t('del'), 'del') + ib('idone', IMG_I.ok, t('imgDone'), 'ok')
    : holo ? ib('rotl', IMG_I.rotl, '90°') + ib('rotr', IMG_I.rotr, '90°') + ib('put', IMG_I.paste, t('paste'), 'ok') + ib('close', IMG_I.x, t('close'))
    : tool === 'select' && sel?.b ? ib('copy', IMG_I.copy, t('copy')) + ib('cut', IMG_I.cut, t('cutSel')) + ib('del', IMG_I.del, t('del'), 'del') + (clip ? ib('paste', IMG_I.paste, t('paste')) : '') + ib('close', IMG_I.x, t('close'))
    : tool === 'select' && clip ? ib('paste', IMG_I.paste, t('paste'), 'ok') : '';
  $('selBar').innerHTML = html; $('selBar').hidden = !html; $('selBar').classList.add('img'); // все панели действий — одной капсулой с иконками
}
$('selBar').onclick = e => { const b = (e.target as HTMLInputElement).closest('button'); if (b) selAction(b.dataset.a); };
addEventListener('keydown', e => {
  if (typing(e) || !(e.ctrlKey || e.metaKey || e.key === 'Delete' || e.key === 'Enter')) return;
  if (e.code === 'KeyC' && sel?.b) selAction('copy');
  else if (e.code === 'KeyX' && sel?.b) selAction('cut');
  else if (e.code === 'KeyV' && clip) { setTool('select'); selAction('paste'); }
  else if (e.key === 'Delete' && sel?.b) selAction('del');
  else if (e.key === 'Enter' && holo) selAction('put');
});

// ─── ПАЛОЧКА: РАДИАЛЬНОЕ МЕНЮ ───────────────────────────────────────────
// зажал блок → вокруг пальца стороны (где они в мире с этого ракурса), ведёшь, отпускаешь
const PN = {
  ru: { half:'Половина', shape:'Форма', type:'Тип', open:'Открыто', hinge:'Петли', powered:'Запитан', face:'Крепление', attachment:'Крепление', lit:'Горит', hanging:'Висит', part:'Часть', age:'Возраст', snowy:'Снег', level:'Уровень', occupied:'Занято', inverted:'Инверсия', mode:'Режим', delay:'Задержка', locked:'Заблокирован', extended:'Выдвинут', triggered:'Сработал', enabled:'Включён', bottom:'Низ', candles:'Свечи', layers:'Слои', bites:'Кусочки', rotation:'Поворот' },
  uk: { half:'Половина', shape:'Форма', type:'Тип', open:'Відчинено', hinge:'Завіси', powered:'Живлення', face:'Кріплення', attachment:'Кріплення', lit:'Горить', hanging:'Висить', part:'Частина', age:'Вік', snowy:'Сніг', level:'Рівень', occupied:'Зайнято', inverted:'Інверсія', mode:'Режим', delay:'Затримка', locked:'Заблоковано', extended:'Висунуто', triggered:'Спрацював', enabled:'Увімкнено', bottom:'Низ', candles:'Свічки', layers:'Шари', bites:'Шматочки', rotation:'Поворот' },
  en: {},
};
const VN = {
  ru: { top:'Верх', bottom:'Низ', upper:'Верх', lower:'Низ', left:'Слева', right:'Справа', straight:'Прямая', inner_left:'Внутр. ←', inner_right:'Внутр. →', outer_left:'Внешн. ←', outer_right:'Внешн. →', double:'Двойная', floor:'Пол', wall:'Стена', ceiling:'Потолок', single:'Один', head:'Голова', foot:'Ноги', low:'Низко', tall:'Высоко', none:'Нет', single_wall:'Стена', double_wall:'Две стены' },
  uk: { top:'Верх', bottom:'Низ', upper:'Верх', lower:'Низ', left:'Ліворуч', right:'Праворуч', straight:'Пряма', inner_left:'Внутр. ←', inner_right:'Внутр. →', outer_left:'Зовн. ←', outer_right:'Зовн. →', double:'Подвійна', floor:'Підлога', wall:'Стіна', ceiling:'Стеля', single:'Один', head:'Голова', foot:'Ноги', low:'Низько', tall:'Високо', none:'Ні', single_wall:'Стіна', double_wall:'Дві стіни' },
  en: {},
};
const SHORT = { ru:{ north:'С', south:'Ю', west:'З', east:'В', up:'↑', down:'↓' }, uk:{ north:'Пн', south:'Пд', west:'Зх', east:'Сх', up:'↑', down:'↓' }, en:{ north:'N', south:'S', west:'W', east:'E', up:'↑', down:'↓' } };
const SKIP = /^(waterlogged|distance|persistent)$/;
const val = (p, v) => v === 'true' ? (PN[lang][p] || p) + ' ✓' : v === 'false' ? (PN[lang][p] || p) + ' ✗' : VN[lang][v] || v;
let rad = null;
function screen(v) { const q = v.clone().project(cam), r = canvas.getBoundingClientRect(); return [(q.x + 1) / 2 * r.width + r.left, (1 - q.y) / 2 * r.height + r.top]; }
function openRadial(key, cx, cy) {
  const { name, props } = mc.parse(world.get(key)), V = mc.BLOCKS[name]?.props || {};
  const c = new THREE.Vector3(...P(key)), [bx, by] = screen(c), el = $('radial'), items = [];
  el.innerHTML = `<div class="rt">${esc(mc.nameOf(name))}</div><div class="rc" style="left:${cx}px;top:${cy}px"></div>`;
  const item = (label, on, change, small?) => { const d = document.createElement('div'); d.className = 'ri' + (on ? ' on' : '') + (small ? ' sm' : ''); d.textContent = label; items.push({ d, change }); return d; };
  const at = (d, v, R) => { // ставим кнопку в ту сторону, куда смотрит направление на экране
    const [ex, ey] = screen(c.clone().add(v)); let dx = ex - bx, dy = ey - by; const L = Math.hypot(dx, dy) || 1;
    d.style.left = cx + dx / L * R + 'px'; d.style.top = cy + dy / L * R + 'px'; el.append(d);
  };
  const dv = n => new THREE.Vector3(...mc.DIR[n]), R = n => n === 'up' || n === 'down' ? 125 : 95;
  const rows = [];
  for (const [p, vs] of Object.entries(V)) {
    if (SKIP.test(p)) continue;
    if (mc.DIR[p]) { // стороны забора/стены/панели/лозы
      const on = props[p] !== 'false' && props[p] !== 'none';
      at(item(SHORT[lang][p], on, { [p]: vs.includes('true') ? String(!on) : on ? 'none' : (vs.includes('low') ? 'low' : vs[1]) }), dv(p), R(p));
    } else if (p === 'facing') for (const v of vs) at(item(SHORT[lang][v], props[p] === v, { [p]: v }), dv(v), R(v));
    else if (p === 'axis') for (const v of vs) { const d = { x:'east', y:'up', z:'south' }[v]; at(item(v.toUpperCase(), props[p] === v, { [p]: v }), dv(d), R(d)); }
    else if (p === 'rotation') for (const v of vs) { const a = +v * Math.PI / 8; at(item('', props[p] === v, { [p]: v }, true), new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), 110); }
    else rows.push([p, vs]);
  }
  const up = cy > innerHeight / 2 ? -1 : 1;
  rows.forEach(([p, vs], i) => {
    const w = document.createElement('div'); w.className = 'rw';
    for (const v of vs) w.append(item(val(p, v), String(props[p]) === v, { [p]: v }));
    el.append(w);
    const half = w.offsetWidth / 2;
    w.style.left = Math.min(Math.max(cx, half + 8), innerWidth - half - 8) + 'px';
    w.style.top = cy + up * (185 + i * 48) + 'px';
  });
  el.hidden = false;
  for (const it of items) { const b = it.d.getBoundingClientRect(); it.x = b.left + b.width / 2; it.y = b.top + b.height / 2; }
  rad = { key, name, props, items, hv: null };
  controls.enabled = false;
}
function hoverRadial(e) {
  let best = null, bd = 48;
  for (const it of rad.items) { const d = Math.hypot(e.clientX - it.x, e.clientY - it.y); if (d < bd) { bd = d; best = it; } }
  if (best !== rad.hv) { rad.hv?.d.classList.remove('hv'); best?.d.classList.add('hv'); rad.hv = best; navigator.vibrate?.(8); }
}
function closeRadial(apply) {
  if (apply && rad.hv && world.has(rad.key)) edit([[rad.key, mc.str(rad.name, { ...rad.props, ...rad.hv.change })]], true);
  rad = null; $('radial').hidden = true; controls.enabled = true;
}
let holdT = null, holdE = null;
canvas.addEventListener('pointerdown', e => {
  clearTimeout(holdT);
  if (tool === 'brush' || !e.isPrimary || e.button !== 0) return;
  holdE = e;
  holdT = setTimeout(() => { // палочка — радиальное меню; остальные инструменты — зажал блок = скопировать в слот
    if (!down || down.n > 1 || holo || tc.dragging) return;
    const h = cast(holdE); if (!h?.key) return;
    if (tool === 'stick') return openRadial(h.key, down.x, down.y);
    pickBlock(h.key); navigator.vibrate?.(15); down = null;
  }, tool === 'stick' ? 280 : 550);
});
canvas.addEventListener('pointermove', e => {
  if (rad) return hoverRadial(e);
  if (holdT && e.isPrimary && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) { clearTimeout(holdT); holdT = null; }
});
canvas.addEventListener('pointerup', e => { clearTimeout(holdT); holdT = null; if (rad && e.isPrimary) closeRadial(true); });
canvas.addEventListener('pointercancel', () => { clearTimeout(holdT); if (rad) closeRadial(false); });
canvas.addEventListener('pointerdown', () => { menu.hidden = true; $('cutW').hidden = true; closeTools(); });
$('menuB').onclick = () => { menu.hidden = !menu.hidden; $('cutW').hidden = true; };
$('undo').onclick = undo; $('redo').onclick = redo;
$('cut').oninput = e => { const v = +(e.target as HTMLInputElement).value; cutY = v >= +(e.target as HTMLInputElement).max ? Infinity : v; dirtyAll(); };
$('langB').onclick = async () => { lang = { ru:'uk', uk:'en', en:'ru' }[lang]; store.set('mfb-lang', lang); await mc.loadNames(lang).catch(() => {}); ui(); };
// ─── ОРИЕНТАЦИЯ ──────────────────────────────────────────────────────────
// вертикально — как при входе (загрузка всегда вертикальная, манифест: portrait); горизонтально — после загрузки экран ложится.
// lock() Chrome разрешает установленному приложению, а если откажет — в полноэкранном режиме (нужен тап)
const ORI = ['portrait', 'landscape'];
let ori = store.get('mfb-ori') === 'landscape' ? 'landscape' : 'portrait', oriOk = false;
let oriErr = '';
async function applyOri(gesture: boolean, quiet = false) {
  const so = window.screen.orientation as any; if (!so?.lock) return;
  try { await Promise.race([so.lock(ori), new Promise(r => setTimeout(r, 1500))]); oriOk = true; return; } catch (e) { // lock ждёт поворота — не дольше 1.5 с
    if (gesture && !document.fullscreenElement && document.documentElement.requestFullscreen) { // полноэкранный режим — нужен тап
      try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions); await Promise.race([so.lock(ori), new Promise(r => setTimeout(r, 1500))]); oriOk = true; return; } catch (e2) { e = e2; }
    }
    oriErr = e?.name || String(e); oriOk = false;
    if (!quiet) toast(t('oriFail') + ' (' + oriErr + ')');
  }
}
// горизонтально сразу после загрузки: Chrome иногда отказывает в первые мгновения — пробуем несколько раз, и при возврате из фона
async function oriStartup() {
  if (ori !== 'landscape' || DESK.matches) return;
  for (const ms of [0, 250, 600, 1200, 2500]) { await new Promise(r => setTimeout(r, ms)); if (ori !== 'landscape') return; await applyOri(false, true); if (oriOk) return; }
  if (!store.get('mfb-ori-told')) { store.set('mfb-ori-told', '1'); toast(t('oriTap') + ' (' + oriErr + ')'); } // один раз скажем причину
}
let oriTapTried = false;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { oriOk = oriTapTried = false; oriStartup(); } });
addEventListener('pointerdown', () => { if (ori === 'landscape' && !oriOk && !oriTapTried && !DESK.matches) { oriTapTried = true; applyOri(true, true); } }, { capture: true }); // запасной путь — с первого касания, в момент нажатия
$('oriB').onclick = () => { ori = ORI[(ORI.indexOf(ori) + 1) % ORI.length]; store.set('mfb-ori', ori); menu.hidden = true; ui(); applyOri(true); };
// ─── НАСТРОЙКИ ───────────────────────────────────────────────────────────
// тема и графика: каждый подстраивает под своё устройство (слабый телефон — быстрее, ПК — качество)
const PRESETS: Record<string, Partial<Gfx>> = { pFast: { dist: 128, res: .75, shadow: 'off', deco: 'near' }, pBal: { dist: 0, res: 0, shadow: 'auto', deco: 'near' }, pHi: { dist: 0, res: 1, shadow: 'on', deco: 'all' } };
const ROWS: [string, string, [any, string][]][] = [ // [название, что меняет, [значение, подпись][]]
  ['sTheme', 'theme', [[true, 'dark'], [false, 'light']]],
  ['sDist', 'dist', [[64, '64'], [128, '128'], [256, '256'], [0, 'all2']]],
  ['sRes', 'res', [[0, 'auto'], [1, '100%'], [.75, '75%'], [.5, '50%']]],
  ['sShadow', 'shadow', [['auto', 'auto'], ['on', 'on'], ['off', 'off']]],
  ['sDeco', 'deco', [['near', 'hide'], ['all', 'show']]],
  ['sFps', 'fps', [[true, 'on'], [false, 'off']]],
];
function showSet() {
  const pre = Object.entries(PRESETS).find(([, p]) => Object.entries(p).every(([k, v]) => gfx[k] === v))?.[0];
  $('setBox').innerHTML = `<div class="ph"><b>${esc(t('set'))}</b><button data-x aria-label="close">✕</button></div>
    <div class="row"><span>${esc(t('sPreset'))}</span><div class="seg">${Object.keys(PRESETS).map(k => `<button data-pre="${k}"${k === pre ? ' class="on"' : ''}>${esc(t(k))}</button>`).join('')}</div></div>` +
    ROWS.map(([name, key, opts], r) => `<div class="row"><span>${esc(t(name))}</span><div class="seg">${opts.map(([v, l], i) =>
      `<button data-r="${r}" data-i="${i}"${(key === 'theme' ? dark : gfx[key]) === v ? ' class="on"' : ''}>${esc(T[lang][l] ?? l)}</button>`).join('')}</div>${key === 'dist' ? `<small>${esc(t('sDistH'))}</small>` : ''}</div>`).join('');
  $('set').hidden = false;
}
$('setB').onclick = () => { menu.hidden = true; showSet(); };
$('set').onclick = e => {
  const el = e.target as HTMLElement, b = el.closest<HTMLElement>('button');
  if (el === $('set') || b?.hasAttribute('data-x')) { $('set').hidden = true; return; }
  if (!b) return;
  if (b.dataset.pre) Object.assign(gfx, PRESETS[b.dataset.pre]);
  else { const [, key, opts] = ROWS[+b.dataset.r], v = opts[+b.dataset.i][0];
    if (key === 'theme') { dark = v; store.set('mfb-theme', dark ? 'dark' : 'light'); document.documentElement.classList.toggle('light', !dark); ui(); }
    else gfx[key] = v; }
  store.set('mfb-gfx', JSON.stringify(gfx)); applyGfx(); showSet();
};
applyGfx();

$('verB').onclick = () => { store.set('mfb-ver', mc.VERSIONS[(mc.VERSIONS.indexOf(version) + 1) % mc.VERSIONS.length]); location.reload(); };
$('newB').onclick = () => { menu.hidden = true; showTpl(); };

// ─── ПРОЕКТЫ ─────────────────────────────────────────────────────────────
// список (название, дата, блоки, миниатюра) — в localStorage, сами блоки — в хранилище браузера (Cache API)
type Proj = { id: string, name: string, t: number, n: number, img: string, cam?: number[] }; // cam — где стояла камера при сохранении: позиция + точка взгляда
const projList = (): Proj[] => { try { return JSON.parse(store.get('mfb-projects')) || []; } catch { return []; } };
const projSave = (l: Proj[]) => store.set('mfb-projects', JSON.stringify(l));
const pkey = (id: string) => 'https://mfb.local/project/' + id;
// проекты и картинки — в своём хранилище браузера, общем для всех версий игры (раньше проекты лежали в кэше версии и «пропадали» при её смене)
const dataBox: Promise<Cache | null> = globalThis.caches?.open('mfb-data').catch(() => null) ?? Promise.resolve(null);
const dPut = async (k: string, v: string) => { const c = await dataBox; if (c) await c.put(k, new Response(v)).catch(() => {}); return !!c; };
const dGet = async (k: string) => { const c = await dataBox, r = c && await c.match(k).catch(() => null); return r ? r.text() : null; };
const pPut = async (id: string, s: string) => { if (!await dPut(pkey(id), s)) store.set('mfb-p-' + id, s); };
const pGet = async (id: string) => (await dGet(pkey(id))) ?? (await mc.cacheGet(pkey(id))) ?? store.get('mfb-p-' + id); // старые — в кэше версии
let proj: Proj | null = projList().find(p => p.id === store.get('mfb-proj')) || null;
function setProj(p: Proj | null) { proj = p; store.set('mfb-proj', p?.id || ''); ui(); }
function thumb() { // снимок всей постройки 160×100, камера потом возвращается
  const cp = cam.position.clone(), tg = controls.target.clone(), gv = ghost.visible;
  frameAll(); ghost.visible = false; renderer.render(scene, cam);
  cam.position.copy(cp); controls.target.copy(tg); controls.update(); ghost.visible = gv;
  const c = document.createElement('canvas'); c.width = 160; c.height = 100;
  const s = renderer.domElement, k = Math.min(s.width / 160, s.height / 100);
  c.getContext('2d').drawImage(s, (s.width - 160 * k) / 2, (s.height - 100 * k) / 2, 160 * k, 100 * k, 0, 0, 160, 100);
  return c.toDataURL('image/jpeg', .7);
}
$('saveB').onclick = async () => {
  menu.hidden = true;
  const name = prompt(t('pname'), proj?.name || t('untitled') + ' ' + new Date().toLocaleDateString())?.trim(); if (!name) return;
  const l = projList(), old = proj && proj.name === name ? l.find(p => p.id === proj.id) : null; // другое название — новый проект
  const p: Proj = { id: old?.id || Date.now().toString(36), name, t: Date.now(), n: world.size, img: thumb(), cam: [...cam.position.toArray(), ...controls.target.toArray()].map(v => Math.round(v * 1000) / 1000) };
  await pPut(p.id, projData());
  projSave([p, ...l.filter(x => x.id !== p.id)]); setProj(p); toast(t('psaved'));
};
$('projB').onclick = () => { menu.hidden = true; showProjs(); };
$('proj').onclick = async e => {
  const el = e.target as HTMLElement, row = el.closest<HTMLElement>('[data-id]');
  if (el === $('proj') || el.closest('#projX')) { $('proj').hidden = true; return; }
  if (!row) return;
  const p = projList().find(x => x.id === row.dataset.id); if (!p) return;
  if (el.closest('.del')) {
    if (!confirm(t('delq').replace('%', p.name))) return;
    projSave(projList().filter(x => x.id !== p.id)); store.set('mfb-p-' + p.id, ''); dataBox.then(c => c?.delete(pkey(p.id))); if (proj?.id === p.id) setProj(null);
    return showProjs();
  }
  if ((world.size || images.length) && projData() !== (proj ? await pGet(proj.id) : '[]') && !confirm(t('lose'))) return;
  let data: any = [], imgs = []; try { const d = JSON.parse(await pGet(p.id) || '[]'); if (Array.isArray(d) || d.pal) data = d; else { data = d.w; imgs = d.img || []; } } catch {} // старые проекты — просто список блоков
  setImages(imgs); replaceWorld(data);
  setProj(p); $('proj').hidden = true;
  if (p.cam) { cam.position.fromArray(p.cam); controls.target.fromArray(p.cam, 3); controls.update(); } else frameAll(); // камера — как была при сохранении
};
function showProjs() {
  const l = projList();
  $('proj').innerHTML = `<div id="projBox"><div class="ph"><b>${esc(t('projs'))}</b><button id="projX">✕</button></div>` +
    (l.length ? l.map(p => `<div class="pr${p.id === proj?.id ? ' on' : ''}" data-id="${p.id}"><img src="${p.img}" alt=""><div><b>${esc(p.name)}</b><small>${p.n} ${t('n')} · ${new Date(p.t).toLocaleString()}</small></div><button class="del" aria-label="delete">🗑</button></div>`).join('')
      : `<p>${esc(t('none'))}</p>`) + '</div>';
  $('proj').hidden = false;
}
async function readSchem(f: Blob) { // .schem → блоки с центром в (0,0)
  let buf = await f.arrayBuffer(); const u = new Uint8Array(buf);
  if (u[0] === 0x1f && u[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const { W, H, L, blocks } = parseSchem(readNBT(buf));
  const list: [number, number, number, string][] = blocks.map(([x, y, z, s]) => { const { name, props } = mc.parse(s); return [x - (W >> 1), y, z - (L >> 1), mc.str(name, props)]; });
  return { W, H, L, list };
}
$('impB').onclick = () => { menu.hidden = true; $('file').click(); };
$('file').onchange = async e => {
  const f = (e.target as HTMLInputElement).files[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try {
    const { W, H, L, list: blocks } = await readSchem(f);
    replaceWorld(blocks);
    controls.target.set(0, H/3, 0); cam.position.set(W*.9 + 6, H*.9 + 6, L*.9 + 6);
    toast(t('loaded') + blocks.length);
  } catch (err) { console.error(err); toast(t('bad')); }
};
$('expB').onclick = async () => {
  menu.hidden = true; if (!world.size) return;
  const nbt = buildSchem([...world].map(([k,s]) => [...P(k), s]), mc.DATA_VERSION);
  const gz = await new Response(new Blob([nbt]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
  const a = document.createElement('a'); a.href = URL.createObjectURL(gz); a.download = 'mf-build.schem';
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(t('saved'));
};

// ─── СТАРТ ───────────────────────────────────────────────────────────────
async function start() {
  $('loadT').textContent = t('loading') + version + '…'; $('retry').hidden = true; ($('prog').firstChild as HTMLElement).style.width = '0';
  try { await mc.load(version, lang); }
  catch (err) { console.error(err); $('loadT').textContent = t('fail'); $('retry').hidden = false; return; }
  try { await loadWorld(); } catch (err) { console.error(err); }
  hotbar = hotbar.map(n => n && mc.BLOCKS[n] ? n : ''); cur = hotbar[slot];
  // всё сразу: иконки всех блоков (из хранилища — мгновенно), модели блоков постройки, текстуры интерфейса
  const all = [...new Set([...mc.PALETTE, ...mc.TABS.map(tb => tb.icon)])];
  let done = 0;
  const step = () => { $('loadT').textContent = `${t('icons')} ${done} / ${all.length}`; ($('prog').firstChild as HTMLElement).style.width = done / all.length * 100 + '%'; };
  step();
  for (const g of ['sprites/hud/hotbar', 'sprites/hud/hotbar_selection', 'container/creative_inventory/tab_items', 'container/creative_inventory/tab_item_search', 'sprites/container/creative_inventory/scroller', 'sprites/container/creative_inventory/scroller_disabled', 'sprites/icon/search', ...[1,2,3,4,5,7].flatMap(i => ['selected_', 'unselected_'].map(k => `sprites/container/creative_inventory/tab_top_${k}${i}`))]) { new Image().src = G(g); new Image().src = mc.texUrl('gui/' + g); } // обе темы — переключение мгновенное
  await Promise.all(world.states().map(s => mc.template(s).catch(() => {})));
  for (let i = 0; i < all.length; i += 32) { await Promise.all(all.slice(i, i + 32).map(n => icon(n).then(() => { done++; }))); step(); }
  $('load').hidden = true;
  oriStartup(); // загрузка прошла вертикально — теперь кладём экран
  rebuild(); sizeHud();
}
// ─── ПРОГУЛКА ────────────────────────────────────────────────────────────
// от первого лица по своей постройке: физика как в игре (walk.ts), столкновения — по частям моделей блоков
let walker: Walker | null = null, walkAcc = 0, walkLast = 0, walkSaved = null, lastW = 0, wLatch = false;
const wKeys = new Set<string>(), wIn = { fwd: 0, side: 0, jump: false, sprint: false }, stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 }, looks = new Map<number, [number, number]>();
const FULL_BOX = [[-.5, -.5, -.5, .5, .5, .5]];
function boxesAt(x: number, y: number, z: number) {
  const st = world.at(x, y, z); if (!st) return null;
  const bs = (mc.READY.get(st) as any)?.boxes ?? FULL_BOX; // модель ещё не готова — как целый блок
  return bs.map(b => [b[0] + x, b[1] + y, b[2] + z, b[3] + x, b[4] + y, b[5] + z]);
}
function enterWalk() {
  if (imgEdit) editImg(null); closeTools(); menu.hidden = true; ghost.visible = false;
  walkSaved = { pos: cam.position.clone(), target: controls.target.clone(), fov: cam.fov };
  const w = new Walker(boxesAt), tx = Math.round(controls.target.x), tz = Math.round(controls.target.z);
  let top = -.5; // встаём на самый верх столбика, на который смотрела камера (цветы и трава не в счёт)
  for (let y = world.top(tx, tz); y >= 0 && top < 0; y--) for (const b of boxesAt(tx, y, tz) || []) top = Math.max(top, b[4]);
  w.place(tx, top, tz);
  const d = controls.target.clone().sub(cam.position); w.yaw = Math.atan2(-d.x, d.z) * 180 / Math.PI; w.pitch = 0;
  walker = w; cam.near = .05; cam.updateProjectionMatrix(); walkAcc = 0; walkLast = performance.now(); controls.enabled = false;
  wKeys.clear(); stick.id = -1; looks.clear(); Object.assign(wIn, { fwd: 0, side: 0, jump: false, sprint: false });
  document.body.classList.add('walking'); $('walkUI').hidden = false; $('stick').hidden = true;
  $('walkHelp').textContent = DESK.matches ? t('walkHelp') : '';
  if (DESK.matches) $('walkUI').requestPointerLock?.();
}
function exitWalk() {
  if (!walker) return; walker = null;
  cam.position.copy(walkSaved.pos); controls.target.copy(walkSaved.target); cam.fov = walkSaved.fov; cam.near = .15; cam.rotation.z = 0; cam.updateProjectionMatrix();
  controls.enabled = true; controls.update();
  document.body.classList.remove('walking'); $('walkUI').hidden = true;
  if (document.pointerLockElement) document.exitPointerLock();
}
function walkInput() {
  const k = (c: string) => wKeys.has(c) ? 1 : 0;
  let fwd = k('KeyW') - k('KeyS'), side = k('KeyA') - k('KeyD'), sprint = k('ShiftLeft') || k('ShiftRight') || (wLatch && k('KeyW'));
  if (stick.id >= 0) { fwd = -stick.dy; side = -stick.dx; sprint = Math.hypot(stick.dx, stick.dy) > .95 && fwd > .8 ? 1 : 0; } // стик до края — бег
  wIn.fwd = fwd; wIn.side = side; wIn.sprint = !!sprint; wIn.jump = k('Space') === 1 || $('jumpB').classList.contains('on');
  $('knob').classList.toggle('run', !!(stick.id >= 0 && sprint));
  return wIn;
}
function walkFrame() {
  const now = performance.now(); walkAcc += Math.min(250, now - walkLast); walkLast = now;
  while (walkAcc >= TICK) { walker.tick(walkInput()); walkAcc -= TICK; } // 20 тиков в секунду, как в игре
  const v = walker.view(walkAcc / TICK), R = Math.PI / 180;
  cam.position.set(v.x, v.y, v.z); cam.rotation.order = 'YXZ';
  cam.rotation.set(-(walker.pitch + v.bobPitch) * R, (180 - walker.yaw) * R, v.bobRoll * R);
  cam.translateX(v.bobX); cam.translateY(v.bobY);
  const fov = 70 * v.fov; if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
}
const look = (dx: number, dy: number, k: number) => { walker.yaw += dx * k; walker.pitch = Math.max(-90, Math.min(90, walker.pitch + dy * k)); };
$('walkB').onclick = enterWalk;
$('walkX').onclick = exitWalk;
addEventListener('keydown', e => { // в прогулке клавиши редактора не работают
  if (!walker) return; e.stopImmediatePropagation();
  if (e.code === 'Escape') return exitWalk();
  if (e.code === 'KeyW' && !e.repeat) { const n = performance.now(); wLatch = n - lastW < 300; lastW = n; } // двойное W — бег
  wKeys.add(e.code); if (/Space|Arrow/.test(e.code)) e.preventDefault();
}, { capture: true });
addEventListener('keyup', e => { if (!walker) return; wKeys.delete(e.code); if (e.code === 'KeyW') wLatch = false; }, { capture: true });
document.addEventListener('pointerlockchange', () => { if (walker && DESK.matches && !document.pointerLockElement) exitWalk(); }); // Esc снял захват мыши — выходим
document.addEventListener('mousemove', e => { if (walker && document.pointerLockElement) look(e.movementX, e.movementY, .15); });
const wui = $('walkUI');
wui.addEventListener('pointerdown', e => {
  const tg = e.target as HTMLElement;
  if (tg.closest('#walkX')) return;
  e.preventDefault();
  if (tg.closest('#jumpB')) { $('jumpB').classList.add('on'); $('jumpB').dataset.id = String(e.pointerId); return; }
  if (e.pointerType === 'mouse') { if (!document.pointerLockElement) wui.requestPointerLock?.(); return; }
  if (stick.id < 0 && e.clientX < innerWidth * .45 && e.clientY > innerHeight * .35) { // левая нижняя часть — джойстик там, где коснулся
    Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
    const s = $('stick'); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.hidden = false; $('knob').style.transform = '';
  } else looks.set(e.pointerId, [e.clientX, e.clientY]);                // остальное — смотреть
  wui.setPointerCapture(e.pointerId);
});
wui.addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) {
    const R = 52; let dx = (e.clientX - stick.x) / R, dy = (e.clientY - stick.y) / R; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    stick.dx = dx; stick.dy = dy; $('knob').style.transform = `translate(${dx * R}px,${dy * R}px)`;
  } else if (looks.has(e.pointerId)) { const [x, y] = looks.get(e.pointerId); look(e.clientX - x, e.clientY - y, .32); looks.set(e.pointerId, [e.clientX, e.clientY]); }
});
const wEnd = (e: PointerEvent) => {
  if (e.pointerId === stick.id) { stick.id = -1; stick.dx = stick.dy = 0; $('stick').hidden = true; }
  looks.delete(e.pointerId);
  if ($('jumpB').dataset.id === String(e.pointerId)) $('jumpB').classList.remove('on');
};
wui.addEventListener('pointerup', wEnd); wui.addEventListener('pointercancel', wEnd);

// ─── КАРТИНКИ-ОБРАЗЦЫ ────────────────────────────────────────────────────
// картинка с устройства или по ссылке встаёт в сцену плоскостью: двигать, крутить, размер, прозрачность. Блоки ставятся сквозь неё
type Img = { id: string, src: string, pos: number[], rot: number[], s: number, op: number, ar: number }; // s — ширина в блоках, ar — высота/ширина
let images: Img[] = [], imgEdit: THREE.Mesh | null = null, imgPrevS = 1;
const imgGroup = new THREE.Group(); scene.add(imgGroup);
const imgMeshes = () => imgGroup.children;
const imgKey = (id: string) => 'https://mfb.local/img/' + id;
function saveImages() { store.set('mfb-images', JSON.stringify(images.map(i => ({ ...i, src: i.src.startsWith('data:') || i.src.startsWith('cache:') ? 'cache:' + i.id : i.src })))); }
function imgMesh(im: Img, el: HTMLImageElement) {
  const tex = new THREE.Texture(el); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true; tex.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true, opacity: im.op, depthWrite: im.op >= 1 }));
  m.position.fromArray(im.pos); m.rotation.fromArray(im.rot as any); m.scale.set(im.s, im.s * im.ar, 1); m.userData.img = im; imgGroup.add(m); return m;
}
function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, no) => { const el = new Image(); el.crossOrigin = 'anonymous'; el.onload = () => ok(el); el.onerror = no; el.src = src; });
}
async function setImages(list: Img[]) {
  if (imgEdit) editImg(null); for (const m of [...imgMeshes()]) { imgGroup.remove(m); ((m as THREE.Mesh).material as any).map.dispose(); } images = [];
  for (const im of list) {
    let src = im.src; if (src.startsWith('cache:')) src = await dGet(imgKey(im.id)) || '';
    const it = { ...im, src: src || im.src }; images.push(it); // не загрузилась — не теряем, просто не видна
    const el = src && await loadImg(src).catch(() => null); if (el) imgMesh(it, el);
  }
  saveImages();
}
async function addImage(src: string) {
  menu.hidden = true;
  let el = await loadImg(src).catch(() => null);
  if (!el && !src.startsWith('data:')) { const px = 'https://images.weserv.nl/?url=' + encodeURIComponent(src); el = await loadImg(px).catch(() => null); if (el) src = px; } // сайт не отдаёт — через посредника
  if (!el) return toast(t(/\.(png|jpe?g|webp|gif|bmp|svg|avif)(\?|#|$)/i.test(src) || src.startsWith('data:') ? 'imgFail' : 'imgPage'));
  const id = Date.now().toString(36), ar = el.naturalHeight / el.naturalWidth, s = 8, tg = controls.target;
  const im: Img = { id, src, ar, s, op: 1, pos: [tg.x, Math.max(tg.y, s * ar / 2 - .5), tg.z], rot: [0, Math.atan2(cam.position.x - tg.x, cam.position.z - tg.z), 0] }; // стоит на полу, лицом к камере
  if (src.startsWith('data:')) await dPut(imgKey(id), src);
  images.push(im); saveImages(); editImg(imgMesh(im, el)); toast(t('imgHint'));
}
function editImg(m: THREE.Mesh | null) {
  imgEdit = m;
  if (m) { tc.attach(m); tc.setMode('translate'); tc.setTranslationSnap(null); tc.setRotationSnap(Math.PI / 12); imgPrevS = m.scale.x; }
  else if (!holo) { tc.detach(); tc.setTranslationSnap(1); tc.setRotationSnap(null); }
  ui();
}
tc.addEventListener('objectChange', () => { // размер — с сохранением пропорций; запоминаем положение
  const m = imgEdit; if (!m || tc.object !== m) return; const im = m.userData.img as Img;
  if (tc.mode === 'scale') { const u = Math.max(.25, Math.abs(m.scale.x - imgPrevS) >= Math.abs(m.scale.y / im.ar - imgPrevS) ? m.scale.x : m.scale.y / im.ar); m.scale.set(u, u * im.ar, 1); imgPrevS = u; im.s = u; }
  im.pos = m.position.toArray(); im.rot = [m.rotation.x, m.rotation.y, m.rotation.z]; saveImages();
});
function imgAction(a: string) {
  const m = imgEdit; if (!m) return false; const im = m.userData.img as Img;
  if (a === 'imove') tc.setMode('translate');
  if (a === 'irot') tc.setMode('rotate');
  if (a === 'isize') tc.setMode('scale');
  if (a === 'iop') { im.op = im.op > .9 ? .6 : im.op > .5 ? .3 : 1; const mt = m.material as THREE.MeshBasicMaterial; mt.opacity = im.op; mt.depthWrite = im.op >= 1; saveImages(); }
  if (a === 'idel') { images = images.filter(i => i !== im); imgGroup.remove(m); (m.material as any).map.dispose(); saveImages(); editImg(null); return true; }
  if (a === 'idone') { editImg(null); return true; }
  ui(); return true;
}
const pick = $('imgPick');
function placePick(x: number, bottom: number) { pick.style.top = ''; pick.style.left = Math.max(8, Math.min(x, innerWidth - pick.offsetWidth - 8)) + 'px'; pick.style.bottom = bottom + 'px'; }
function openPick(btn: HTMLElement) {
  pick.innerHTML = `<button data-p="url"><svg viewBox="0 0 24 24">${TI.link}</svg>${esc(t('imgPickUrl'))}</button><button data-p="file"><svg viewBox="0 0 24 24">${TI.folder}</svg>${esc(t('imgPickFile'))}</button>`;
  const r = btn.getBoundingClientRect(); pick.classList.remove('closing'); pick.classList.add('open');
  placePick(r.left, innerHeight - r.bottom); morph(pick, true, undefined, 0);             // растекается из кнопки «Картинка»
}
function closePick(then?: () => void) { if (!pick.classList.contains('open')) return then?.(); pick.classList.replace('open', 'closing'); morph(pick, false, then); }
pick.onclick = e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-p]'); if (!b) return;
  if (b.dataset.p === 'file') { closePick(); closeTools(); $<HTMLInputElement>('imgFile').click(); } // сразу к файлам
  if (b.dataset.p === 'url') {                                    // окошко превращается в поле для ссылки — повыше, чтобы не закрыла клавиатура
    // «богатое» поле (contenteditable): клавиатура (Gboard) вставляет в него картинки из своего буфера — в обычное <input> не даёт
    pick.innerHTML = `<div id="imgUrl" contenteditable="true" inputmode="url" spellcheck="false" autocapitalize="off" data-ph="${esc(t('imgUrlHint'))}"></div><div class="two"><button data-p="clip">${esc(t('imgClip'))}</button><button data-p="add" class="p">${esc(t('imgAdd'))}</button></div>`;
    pick.style.bottom = ''; pick.style.top = 'calc(70px + env(safe-area-inset-top))'; pick.style.left = Math.max(8, (innerWidth - pick.offsetWidth) / 2) + 'px';
    morph(pick, true, undefined, .3); setTimeout(() => $('imgUrl').focus(), 250);
  }
  if (b.dataset.p === 'add') addFromPick();
  if (b.dataset.p === 'clip') { closePick(); closeTools(); addFromClipboard(); } // светло-серая кнопка рядом с «Добавить»
};
pick.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement).id === 'imgUrl') { e.preventDefault(); addFromPick(); } });
// картинка с клавиатуры: Chrome либо шлёт её файлом (beforeinput / paste — ловим ниже), либо вставляет <img> в поле — тогда берём из него
pick.addEventListener('beforeinput', (e: InputEvent) => {
  const f = [...(e.dataTransfer?.files || [])].find(x => x.type.startsWith('image/')); if (!f) return;
  e.preventDefault(); closePick(); closeTools(); addImageBlob(f);
});
pick.addEventListener('input', async e => {
  const box = e.target as HTMLElement; if (box.id !== 'imgUrl') return;
  const im = box.querySelector('img'); if (!im) return;
  const src = im.src; box.textContent = '';
  const blob = await fetch(src).then(r => r.blob()).catch(() => null);
  closePick(); closeTools(); if (blob?.type.startsWith('image/')) addImageBlob(blob); else addImage(src);
});
function addFromPick() {
  let u = ($('imgUrl').textContent || '').trim();
  if (!u) { closePick(); closeTools(); return addFromClipboard(); } // поле пустое — берём картинку (или ссылку) из буфера
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  closePick(); closeTools(); addImage(u);
}
const projData = () => JSON.stringify(images.length ? { w: world.dump(), img: images } : world.dump()); // проект: блоки + картинки
async function addImageBlob(f: Blob) {
  const bmp = await createImageBitmap(f).catch(() => null); if (!bmp) return toast(t('imgFail'));
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); // до 1600 px — чтобы проект не раздувался
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  addImage(c.toDataURL(/png|gif|webp/.test(f.type) ? 'image/png' : 'image/jpeg', .9));
}
$<HTMLInputElement>('imgFile').onchange = e => { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (f) addImageBlob(f); };
// из буфера: скопировал фото (например, на Pinterest «Копировать изображение») — и вставил сюда
async function addFromClipboard() {
  try {
    for (const it of await navigator.clipboard.read()) {
      const ty = it.types.find(x => x.startsWith('image/')); if (ty) return addImageBlob(await it.getType(ty));
      if (it.types.includes('text/plain')) { const u = (await (await it.getType('text/plain')).text()).trim(); if (/^https?:\/\/\S+$/i.test(u)) return addImage(u); }
    }
    toast(t('clipEmpty'));
  } catch { toast(t('clipDenied')); } // не дали доступ — подскажем запасной путь
}
addEventListener('paste', e => { // запасной путь: «Вставить» в поле ссылки (или Ctrl+V на ПК), если в буфере картинка
  const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/')); if (!f) return;
  e.preventDefault(); closePick(); closeTools(); addImageBlob(f);
});
try { setImages(JSON.parse(store.get('mfb-images') || '[]')); } catch {}

// ─── ШАБЛОНЫ МИРА ────────────────────────────────────────────────────────
// «Новая постройка» — галерея: встроенные (рельеф из шума, размер 32…256, 🎲 — другой вариант) и свои (из .schem или текущей сцены)
const SIZES = [32, 64, 128, 256];
let tplSize = SIZES.includes(+store.get('mfb-tsize')) ? +store.get('mfb-tsize') : 64;
const tplSeeds = new Map<string, number>(), seedOf = (k: string) => { if (!tplSeeds.has(k)) tplSeeds.set(k, Math.floor(Math.random() * 1e9)); return tplSeeds.get(k); };
type Tpl = { id: string, name: string, img: string, n: number };
const tplList = (): Tpl[] => { try { return JSON.parse(store.get('mfb-tpls')) || []; } catch { return []; } };
const tplSave = (l: Tpl[]) => store.set('mfb-tpls', JSON.stringify(l));
const tkey = (id: string) => 'https://mfb.local/tpl/' + id;
const tplEl = $('tpl');
function showTpl() {
  tplEl.innerHTML = `<div id="tplBox"><div class="ph"><b>${esc(t('tplTitle'))}</b><button data-x aria-label="close">✕</button></div>
    <div class="sizes">${SIZES.map(n => `<button data-size="${n}"${n === tplSize ? ' class="on"' : ''}>${n}×${n}</button>`).join('')}</div>
    ${tplSize === 256 ? `<p class="warn">${esc(t('tplHeavy'))}</p>` : ''}
    <div class="cards">${KINDS.map(k => `<div class="card" data-kind="${k}"><canvas></canvas><b>${esc(t('k_' + k))}</b>${k !== 'empty' ? `<button class="dice" data-reroll="${k}" aria-label="${esc(t('reroll'))}">🎲</button>` : ''}</div>`).join('')}</div>
    <div class="sec">${esc(t('tplMine'))}</div>
    <div class="cards">${tplList().map(p => `<div class="card" data-tpl="${p.id}"><img src="${p.img}" alt=""><b>${esc(p.name)}</b><small>${p.n} ${t('n')}</small><button class="dice" data-tdel="${p.id}" aria-label="delete">🗑</button></div>`).join('')}
      <button class="card add" data-add="schem">＋ .schem</button><button class="card add" data-add="scene">＋ ${esc(t('tplFromScene'))}</button></div></div>`;
  tplEl.hidden = false;
  const cards = [...tplEl.querySelectorAll<HTMLElement>('[data-kind]')]; let i = 0;
  const step = () => { const c = cards[i++]; if (!c || tplEl.hidden) return; drawPrev(c); setTimeout(step, 0); }; step(); // превью по одному — окно не подвисает
}
function drawPrev(card: HTMLElement) { const k = card.dataset.kind as any; card.querySelector('canvas').replaceWith(preview(k, tplSize, seedOf(k), 96)); }
tplEl.onclick = async e => {
  const el = e.target as HTMLElement, c = el.closest<HTMLElement>('[data-size],[data-reroll],[data-tdel],[data-kind],[data-tpl],[data-add],[data-x]');
  if (el === tplEl || c?.hasAttribute('data-x')) { tplEl.hidden = true; return; }
  if (!c) return;
  if (c.dataset.size) { tplSize = +c.dataset.size; store.set('mfb-tsize', String(tplSize)); return showTpl(); }
  if (c.dataset.reroll) { tplSeeds.set(c.dataset.reroll, Math.floor(Math.random() * 1e9)); return drawPrev(c.closest<HTMLElement>('[data-kind]')); }
  if (c.dataset.tdel) { const p = tplList().find(x => x.id === c.dataset.tdel); if (p && confirm(t('tplDelQ').replace('%', p.name))) { tplSave(tplList().filter(x => x.id !== p.id)); dataBox.then(b => b?.delete(tkey(p.id))); showTpl(); } return; }
  if (c.dataset.add === 'schem') return $<HTMLInputElement>('tplFile').click();
  if (c.dataset.add === 'scene') {
    if (!world.size) return; const name = prompt(t('tplName'), proj?.name || t('untitled'))?.trim(); if (!name) return;
    await saveTpl(name, world.dump(), world.size); return showTpl();
  }
  if (world.size && !confirm(t('sure'))) return;
  if (c.dataset.kind) { const k = c.dataset.kind as any, N = tplSize, seed = seedOf(k); return newWorld(() => genAsync(k, N, seed), `${t('k_' + k)} · ${N}×${N}`); }
  if (c.dataset.tpl) { const p = tplList().find(x => x.id === c.dataset.tpl); return newWorld(async () => JSON.parse(await dGet(tkey(p.id)) || '[]'), p.name); }
};
async function saveTpl(name: string, data: any, n: number) {
  const id = Date.now().toString(36); await dPut(tkey(id), JSON.stringify(data));
  tplSave([{ id, name, img: thumb(), n }, ...tplList()]);
}
$<HTMLInputElement>('tplFile').onchange = async e => {
  const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
  try {
    const { list } = await readSchem(f), name = prompt(t('tplName'), f.name.replace(/\.schem$/i, ''))?.trim() || f.name;
    if (world.size && !confirm(t('sure'))) return;
    newWorld(async () => list, name, () => saveTpl(name, list, list.length)); // показываем — и сразу снимаем миниатюру для галереи
  } catch (err) { console.error(err); toast(t('bad')); }
};
function genAsync(kind: any, N: number, seed: number): Promise<Dump> { // в отдельном потоке — мини-игра не подвисает
  return new Promise(ok => {
    try {
      const w = new Worker(new URL('./genWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = e => { ok(e.data); w.terminate(); }; w.onerror = () => { ok(generate(kind, N, seed).dump()); w.terminate(); };
      w.postMessage({ kind, N, seed });
    } catch { ok(generate(kind, N, seed).dump()); }
  });
}
const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
async function worldReady() { // все модели загружены и сцена перестроена
  for (;;) { await new Promise(r => setTimeout(r, 120)); if (!queued && world.states().every(s => mc.READY.has(s))) break; }
  await nextFrame();
}
// экран загрузки с мини-игрой: мир готов — сверху уведомление; если не играл или проиграл — сразу в мир
const runner = new Runner($<HTMLCanvasElement>('runner'));
let genFinish: (() => void) | null = null;
$('genGo').onclick = () => genFinish?.();
async function newWorld(get: () => Promise<any>, label: string, after?: () => any) {
  tplEl.hidden = true; menu.hidden = true; if (walker) exitWalk(); if (imgEdit) editImg(null);
  const gen = $('gen'), stage = (k: string) => $('genStage').textContent = t(k);
  $('genTitle').textContent = label; $('genReady').hidden = true; gen.hidden = false; stage('genTerrain');
  let ready = false;
  genFinish = () => { genFinish = null; runner.stop(); runner.onDeath = null; gen.hidden = true; };
  runner.onDeath = () => { if (ready) setTimeout(() => genFinish?.(), 700); };
  runner.start();
  const blocks = await get();
  stage('genPlace'); await nextFrame();
  replaceWorld(blocks);
  setProj(null); setImages([]); sel = null; showSel();
  stage('genTex'); await worldReady(); frameAll(); await nextFrame();
  await after?.();
  ready = true; stage('genReady');
  if (!runner.played || runner.dead) return genFinish?.();
  $('genReady').hidden = false;
}

$('retry').onclick = start;
start();
navigator.serviceWorker?.register('sw.js').catch(() => {}); // обновления сайта приходят сразу

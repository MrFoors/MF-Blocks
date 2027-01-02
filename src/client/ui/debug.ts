// Экран отладки F3 и сочетания с ним, как в 26.3: DebugScreenOverlay и debug/DebugEntry… (строки), debugchart (графики, круг), KeyboardHandler.handleDebugKeys,
// DebugOptionsScreen (F3+F6 — какие строки показывать). Слова строк — английские, как в самой игре: их она не переводит.
// Телефон (просил пользователь 2027-01-02): кнопка F3 — коснулся: экран, зажал — круг с сочетаниями, как в Rust: повёл и отпустил; пока держишь, слот хотбара — цифра.
// Нет строк, которым у нас нечего показать: сеть, метки блоков (tags), сложность места, счёт появления мобов
import { store, st, DIM } from '../state.ts';
import * as mc from '../../core/assets/mc.ts';
import { $, version } from '../text.ts';
import { N, tell } from './chat.ts';
import { G } from './hotbar.ts';
import { BUILD, esc } from './options.ts';
import { gpuName } from './gpu.ts';
import { frame } from './grid.ts';
import { desk } from './scale.ts';
import { widthOf } from './font.ts';
import { sound } from '../sound.ts';
import { bench, frameLog, renderer, dist, wake, LAND, DESK } from '../../render/scene.ts';
import { gfx } from '../../render/gfx.ts';
import { sums, beat } from '../../render/prof.ts';
import { early } from '../../render/lit.ts';
import { cullStats } from '../../render/cull.ts';
import { lightNear } from '../../render/lightGrid.ts';
import { flecks } from '../../render/particles.ts';
import { drops } from '../../render/ents.ts';
import { mobs, mobAt } from '../../render/mobs.ts';
import { gizmos } from '../../render/gizmos.ts';
import { sendTicks, tickHook, world } from '../../editor/edit.ts';
import { aim, canvasBox, castRay, ray, thruFluid } from '../input.ts';
import { dayTime } from '../day.ts';
import { guiS, hold, walker } from '../walk.ts';

type Put = { /** важная строка: слева или справа, где короче */ top: (s: string) => void, line: (s: string) => void, group: (g: string, ...s: string[]) => void };
type Mode = 'always' | 'overlay' | 'never';
const MB = (n: number) => Math.round(n / 1048576), f = (n: number, d: number) => n.toFixed(d), turn = (a: number) => ((a + 180) % 360 + 360) % 360 - 180;
/** ноги, как в игре */ const feet = () => { const w = walker!; return [w.x + .5, w.y + .5, w.z + .5]; }, block = () => feet().map(v => Math.floor(v + 1e-7));
let heap = [0, 0, 0];
const look = (fluid: boolean) => { const r = canvasBox(); aim({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); return castRay(fluid ? undefined : thruFluid, 20); };
function target(put: Put, fluid: boolean) {
  const h = look(fluid); if (!h?.key) return; const s = world.get(h.key); if (!s || fluid && !/^minecraft:(water|lava)\b/.test(s)) return; const [id, props] = s.replace(/\]$/, '').split('[');
  put.group(fluid ? 'fluid' : 'block', `§n${fluid ? 'Targeted Fluid' : 'Targeted Block'}: ${h.key.split(',').join(', ')}`, id, ...(props?.split(',').map(p => { const [k, v] = p.split('='); return `${k}: ${v === 'true' ? '§a' : v === 'false' ? '§c' : ''}${v}`; }) ?? []));
}
const ENTRIES: Record<string, ((p: Put) => void) | null> = {
  '3d_crosshair': null, chunk_borders: null, entity_hitboxes: null,
  game_version: p => p.top(`Minecraft ${version} (MF-Blocks ${BUILD})`),
  fps: p => p.top(`${frameLog.fps} fps T: ${gfx.limit && gfx.limit < 260 ? gfx.limit : 'inf'}`),
  tps: p => p.line(`Integrated server @ ${f(tps.smooth, 1)}/${f(beat.ms, 1)} ms`),
  memory: p => { const m = (performance as any).memory; if (!m) return; const now = performance.now(), used = m.usedJSHeapSize, max = m.jsHeapSizeLimit; if (now - heap[0] > 500) heap = [now, used, used > heap[1] && heap[0] ? (used - heap[1]) * 1000 / (now - heap[0]) : heap[2]];
    p.group('memory', `Mem: ${Math.floor(used * 100 / max)}% ${MB(used)}/${MB(max)}MiB`, `Allocation rate: ${MB(heap[2])}MiB/s`, `Allocated: ${Math.floor(m.totalJSHeapSize * 100 / max)}% ${MB(m.totalJSHeapSize)}MiB`); },
  system_specs: p => { const c = renderer.domElement; p.group('system', `Browser: ${/(Firefox|Edg|Chrome|Version)\/[\d]+/.exec(navigator.userAgent)?.[0].replace('/', ' ').replace('Version', 'Safari') ?? '?'}`, `CPU: ${navigator.hardwareConcurrency}x`, `Display: ${c.width}x${c.height}`, `Window: ${innerWidth}x${innerHeight} (${f(devicePixelRatio, 2)}x pixel density)`, gpuName(), 'WebGL 2'); },
  looking_at_block_state: p => target(p, false), looking_at_fluid_state: p => target(p, true),
  looking_at_entity: p => { look(false); const m = mobAt(ray.ray, walker!.life ? 3 : 5); if (m) p.group('entity', '§nTargeted Entity', 'minecraft:' + m.type); },
  chunk_render_stats: p => p.line(`C: ${cullStats.seen}/${cullStats.cells} D: ${dist() || '-'}, draws: ${renderer.info.render.calls}`),
  entity_render_stats: p => { let n = 0; for (const v of mobs.values()) if (v.obj.visible) n++; p.line(`E: ${n}/${mobs.size + drops.size}`); },
  particle_render_stats: p => p.line('P: ' + flecks()),
  player_position: p => { const [x, y, z] = feet(), [bx, by, bz] = block(), [cx, cy, cz] = [bx >> 4, by >> 4, bz >> 4], yaw = turn(walker!.yaw), d = (Math.round(yaw / 90) + 4) % 4;
    p.group('position', `XYZ: ${f(x, 3)} / ${f(y, 5)} / ${f(z, 3)}`, `Block: ${bx} ${by} ${bz}`, `Chunk: ${cx} ${cy} ${cz} [${cx & 31} ${cz & 31} in r.${cx >> 5}.${cz >> 5}.mca]`, `Facing: ${['south', 'west', 'north', 'east'][d]} (Towards ${['positive Z', 'negative X', 'negative Z', 'positive X'][d]}) (${f(yaw, 1)} / ${f(walker!.pitch, 1)})`, `minecraft:${DIM} FC: 0`); },
  player_section_position: p => p.group('position', 'Section-relative: ' + block().map(v => String(v & 15).padStart(2, '0')).join(' ')),
  player_speed: p => p.group('position', `Speed: ${f(Math.hypot(walker!.vx, walker!.vy, walker!.vz), 3)} blocks/tick`),
  light_levels: p => { const [x, y, z] = block(), [sky, blk] = lightNear(x, y, z); p.group('light', `Client Light: ${Math.max(sky, blk)} (${sky} sky, ${blk} block)`); },
  heightmap: p => { const [x, , z] = block(); p.group('heightmaps', `CH S: ${world.top(x, z) + 1}`); },
  biome: p => { const [x, y, z] = block(); p.line('Biome: minecraft:' + world.biomeAt(x, y, z).replace('minecraft:', '')); },
  day_count: p => p.line('Day #' + Math.floor(dayTime() / 24000)),
  simple_performance_impactors: p => p.line(`${gfx.clouds === false ? '' : gfx.clouds === 'fast' ? 'fast-clouds ' : 'fancy-clouds '}B: ${gfx.blend ?? 2}`),
};
const PROFILE: Record<string, Record<string, Mode>> = {
  default: Object.fromEntries(['3d_crosshair', 'game_version', 'tps', 'fps', 'memory', 'system_specs', 'player_position', 'player_section_position', 'simple_performance_impactors'].map(k => [k, 'overlay'])),
  performance: { tps: 'overlay', fps: 'always', memory: 'overlay', simple_performance_impactors: 'overlay' },
};
let profile = 'default', modes: Record<string, Mode> = { ...PROFILE.default }, shown = false; const chart = { pie: false, fps: false };
try { const s = JSON.parse(store.get('mfb-f3') || 'null'); if (PROFILE[s?.profile]) modes = { ...PROFILE[profile = s.profile] }; else if (s?.custom) { profile = ''; modes = s.custom; } } catch { /* испорчено — как новый */ }
const live = (k: string) => modes[k] === 'always' || shown && modes[k] === 'overlay';
const save = () => store.set('mfb-f3', JSON.stringify(profile ? { profile } : { custom: modes }));
function set(k: string, m: Mode) { modes[k] = m; profile = ''; save(); apply(); }
/** DebugScreenEntryList.toggleStatus */
const flip = (k: string) => { const on = modes[k] === 'always' || shown && modes[k] === 'overlay'; set(k, on ? 'never' : shown ? 'overlay' : 'always'); return !on; };

// ─── НА ЭКРАНЕ ───
const el = document.createElement('div'); el.id = 'f3'; el.hidden = true; el.innerHTML = '<div class="l"></div><div class="r"></div><canvas class="cross"></canvas><canvas class="fps"></canvas><canvas class="tps"></canvas><div class="pie"><canvas></canvas><div></div></div>'; $('walkUI').append(el);
const q = <E extends HTMLElement>(s: string) => el.querySelector(s) as E, left = q('.l'), right = q('.r'), cross = q<HTMLCanvasElement>('.cross'), fpsC = q<HTMLCanvasElement>('.fps'), tpsC = q<HTMLCanvasElement>('.tps'), pieW = q('.pie'), pieC = q<HTMLCanvasElement>('.pie canvas');
let textAt = 0, drawnAt = 0; const wrote = ['', '', ''];
function apply() {
  gizmos.boxes = live('entity_hitboxes'); gizmos.chunks = live('chunk_borders'); el.hidden = !Object.keys(ENTRIES).some(k => ENTRIES[k] && live(k)) && !shown && !live('3d_crosshair'); document.body.classList.toggle('f3', shown); document.body.classList.toggle('f3x', live('3d_crosshair'));
  const need = shown && (chart.fps || chart.pie || modes.tps === 'overlay') || modes.tps === 'always'; if (need !== tps.on) { tps.on = need; sendTicks(need); tps.by = {}; }
  const pie = shown && chart.pie; if (pie && !sums.on) { mine = sums.on = new Map(); pieT = performance.now(); } else if (!pie && mine) { if (sums.on === mine) sums.on = null; mine = null; slices = null; }
  textAt = drawnAt = 0; wake(); if (st.paused && walker) paint();
}
/** масштаб: половина «Авто» окна, но не крупнее интерфейса (options.debugGuiScale — «Авто»); на телефоне — чтобы влезли оба столбца */
function scale() { const D = devicePixelRatio || 1, S = guiS(); if (!DESK.matches) return Math.max(1 / D, Math.min(S, Math.floor(Math.min(innerWidth, innerHeight * 2) / 420 * D * 2) / 2 / D, LAND.matches ? innerHeight / 260 : S)); const l = desk(innerWidth, innerHeight, D); return Math.min(S, Math.max(1, Math.floor(l.length / 2)) / D); }
const PAINT: Record<string, string> = { a: '#55ff55', c: '#ff5555' };
const html = (s: string) => s ? `<p><span${s.startsWith('§n') ? ' style="text-decoration:underline"' : ''}>${s.replace(/^§n/, '').split('§').map((v, i) => i ? `<b style="color:${PAINT[v[0]]}">${esc(v.slice(1))}</b>` : esc(v)).join('')}</span></p>` : '<p></p>';
function text() {
  const l: string[] = [], r: string[] = [], plain: string[] = [], groups = new Map<string, string[]>();
  const put: Put = { top: s => (l.length > r.length ? r : l).push(s), line: s => plain.push(s), group: (g, ...s) => { const q = groups.get(g); if (q) q.push(...s); else groups.set(g, s); } };
  for (const k of Object.keys(ENTRIES).sort()) if (live(k)) ENTRIES[k]?.(put);
  for (const q of [l, r]) if (q.length) q.push(''); if (plain.length) { const m = plain.length + 1 >> 1; l.push(...plain.slice(0, m), ''); r.push(...plain.slice(m)); if (m < plain.length) r.push(''); }
  const g = [...groups.values()].filter(x => x.length); g.forEach((x, i) => (i < g.length + 1 >> 1 ? l : r).push(...x, ''));
  if (shown) { const c = (n: string, name: string, on: boolean) => `[F3+${n}] ${name} ${on ? 'visible' : 'hidden'}`; l.push('', `Debug charts: ${c('1', 'Profiler', chart.pie)}; ${c('2', 'fps + tps', chart.fps)}`, 'To edit: press [F3+F6]'); }
  const a = l.map(html).join(''), b = r.map(html).join(''); if (wrote[0] !== a) left.innerHTML = wrote[0] = a; if (wrote[1] !== b) right.innerHTML = wrote[1] = b;
}
/** холст в точках интерфейса */
function pad(c: HTMLCanvasElement, w: number, h: number, S: number) { const D = devicePixelRatio || 1, W = Math.round(w * S * D), H = Math.round(h * S * D); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = w * S + 'px'; c.style.height = h * S + 'px'; } const g = c.getContext('2d')!; g.setTransform(S * D, 0, 0, S * D, 0, 0); g.clearRect(0, 0, w, h); g.imageSmoothingEnabled = false; g.font = "8px 'MF Minecraft','Pixelify Sans',monospace"; g.textBaseline = 'top'; return g; }
const SHADE = 'rgba(80,80,80,.565)', INK = '#e0e0e0', mix = (v: number, a: number, m: number, b: number) => { v = Math.max(a, Math.min(b, v)); return v < m ? `rgb(${Math.round(255 * (v - a) / (m - a))},255,0)` : `rgb(255,${Math.round(255 * (1 - (v - m) / (b - m)))},0)`; };
/** AbstractDebugChart: 60 в высоту, столбик на образец, над рамкой — меньше всего, среднее, больше всего */
function graph(c: HTMLCanvasElement, S: number, vals: number[], tags: [string, number][], bar: (g: CanvasRenderingContext2D, x: number, i: number, y: number) => void, line?: number) {
  const w = Math.min(242, Math.floor(innerWidth / S / 2)), g = pad(c, w, 69, S), n = Math.min(vals.length, w - 2), from = vals.length - n, v = vals.slice(from), y = 69; g.fillStyle = SHADE; g.fillRect(0, 9, w, 60); g.save(); g.beginPath(); g.rect(0, 9, w, 60); g.clip(); for (let i = 0; i < n; i++) bar(g, 1 + i, from + i, y); g.restore();
  g.fillStyle = '#fff'; g.fillRect(0, 9, w, 1); g.fillRect(0, 68, w, 1); g.fillRect(0, 9, 1, 60); g.fillRect(w - 1, 9, 1, 60); if (line) { g.fillRect(0, y - line, w, 1); }
  if (n) { const ms = (x: number, s: string) => `${Math.round(x)} ms ${s}`, a = ms(v.reduce((p, q) => p + q, 0) / n, 'avg'), b = ms(Math.max(...v), 'max'); g.fillStyle = INK; g.fillText(ms(Math.min(...v), 'min'), 2, 0); g.fillText(a, Math.floor((w - widthOf(a)) / 2), 0); g.fillText(b, w - widthOf(b) - 2, 0); }
  for (const [s, h] of tags) { g.fillStyle = SHADE; g.fillRect(1, y - h + 1, widthOf(s) + 1, 9); g.fillStyle = INK; g.fillText(s, 2, y - h + 2); }
}
const tps = { on: false, smooth: 0, ms: [] as number[], land: [] as number[], by: {} as Record<string, number> };
tickHook.f = e => { for (let i = 0; i < e.ms.length; i++) { tps.ms.push(e.ms[i] + e.land[i]); tps.land.push(e.land[i]); tps.smooth = tps.smooth * .8 + e.ms[i] * .2; } for (const a of [tps.ms, tps.land]) if (a.length > 240) a.splice(0, a.length - 240); for (const k in e.by) tps.by[k] = (tps.by[k] ?? 0) + e.by[k]; };
// ─── КРУГ (ProfilerPieChart): страница и ядро, внутри — из чего они. Цифра без F3 — войти в кусок, 0 — назад ───
type Slice = { name: string, ms: number }; let mine: typeof sums.on = null, pieT = 0, path = '', slices: { page: Slice[], core: Slice[] } | null = null;
function gather() {
  if (!mine) return; if (sums.on !== mine) { if (sums.on) return; sums.on = mine; } const now = performance.now(); if (now - pieT < 1000) return; pieT = now; const sort = (l: Slice[]) => l.filter(s => s.ms > .01).sort((a, b) => b.ms - a.ms);
  slices = { page: sort([...mine].map(([name, s]) => ({ name, ms: s.ms }))), core: sort(Object.entries(tps.by).filter(([k]) => k !== 'в том числе свет').map(([name, ms]) => ({ name, ms }))) }; tps.by = {}; mine.clear();
}
const sumOf = (l: Slice[]) => l.reduce((a, s) => a + s.ms, 0), nodes = (): Slice[] => !slices ? [] : path ? slices[path as 'page'] : [{ name: 'page', ms: sumOf(slices.page) }, { name: 'core', ms: sumOf(slices.core) }].sort((a, b) => b.ms - a.ms);
const WORD: Record<string, string> = { page: 'страница', core: 'ядро мира' };
/** ResultField.getColor */ const paintOf = (s: string) => { let h = 0; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return (h & 0xaaaaaa) + 0x444444 & 0xffffff; };
function pie(S: number, low: number) {
  const l = nodes(), all = slices ? sumOf(slices.page) + sumOf(slices.core) : 0, sum = sumOf(l), g = pad(pieC, 260, 119, S), css = (c: number) => '#' + c.toString(16).padStart(6, '0'), dim = (c: number) => (c >> 1) & 0x7f7f7f, at = (p: number) => [130 + Math.sin(p * Math.PI * 2) * 105, 55 + Math.cos(p * Math.PI * 2) * 52.5];
  pieW.style.bottom = low * S + 'px'; pieW.style.fontSize = 8 * S + 'px'; pieW.style.width = 260 * S + 'px'; let from = 0; const cut = l.map(s => { const k = sum ? s.ms / sum : 0, a = from; from += k; return { a, k, c: paintOf(s.name) }; });
  for (const { a, k, c } of cut) { const n = Math.floor(k * 25) + 1; g.fillStyle = css(dim(c)); for (let j = 0; j < n; j++) { const [x0, y0] = at(a + k * j / n), [x1, y1] = at(a + k * (j + 1) / n); if ((y0 + y1) / 2 < 55) continue; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineTo(x1, y1 + 10); g.lineTo(x0, y0 + 10); g.fill(); } }
  for (const { a, k, c } of cut) { const n = Math.floor(k * 25) + 1; g.fillStyle = css(c); g.beginPath(); g.moveTo(130, 55); for (let j = 0; j <= n; j++) g.lineTo(...at(a + k * j / n) as [number, number]); g.fill(); }
  const pct = (a: number, b: number) => f(b ? a * 100 / b : 0, 2) + '%', row = (a: string, b: string, c: string, col: string, i?: number) => `<p style="color:${col}"${i != null ? ` data-n="${i}"` : ''}><span>${esc(a)}</span><span>${b}</span><span>${c}</span></p>`;
  const h = row(path ? `[0] ${WORD[path]}` : 'root', '', pct(sum, all), '#fff', path ? 0 : undefined) + l.map((s, i) => row(`[${i + 1}] ${WORD[s.name] ?? s.name}`, pct(s.ms, sum), pct(s.ms, all), css(paintOf(s.name)), i + 1)).join(''), d = pieW.lastElementChild!; if (wrote[2] !== h) d.innerHTML = wrote[2] = h;
}
function enter(n: number) { if (n === 0) path = ''; else if (!path) path = nodes()[n - 1]?.name ?? ''; drawnAt = 0; }
pieW.addEventListener('pointerdown', e => { const p = (e.target as HTMLElement).closest<HTMLElement>('[data-n]'); if (!p) return; e.stopPropagation(); enter(+p.dataset.n!); });
/** оси вместо прицела: красная — X, зелёная — Y, синяя — Z (DebugCrosshairRenderer) */
function axes() {
  const S = guiS(), c = pad(cross, 28, 28, S), R = Math.PI / 180, y = walker!.yaw * R, p = walker!.pitch * R; c.lineCap = 'butt';
  const to = ([x, h, z]: number[]) => [14 - 10 * (x * Math.cos(y) + z * Math.sin(y)), 14 - 10 * (h * Math.cos(p) + (z * Math.cos(y) - x * Math.sin(y)) * Math.sin(p))], ax: [number[], string][] = [[[1, 0, 0], '#f00'], [[0, 1, 0], '#0f0'], [[0, 0, 1], '#7f7fff']];
  for (const thick of [true, false]) for (const [v, col] of ax) { c.strokeStyle = thick ? '#000' : col; c.lineWidth = (thick ? 4 : 2) / 2 / S; c.beginPath(); c.moveTo(14, 14); c.lineTo(...to(v) as [number, number]); c.stroke(); }
}
function paint(now = performance.now()) {
  if (el.hidden || !walker || bench.on) return; cross.hidden = !live('3d_crosshair') || !$('walkUI').querySelector('#cross'); if (!cross.hidden) axes();
  if (now - textAt > 90) { textAt = now; el.style.setProperty('--s', String(scale())); text(); }
  fpsC.hidden = tpsC.hidden = !(shown && chart.fps); pieW.hidden = !(shown && chart.pie); if (now - drawnAt < 45) return; drawnAt = now; const S = scale();
  if (!fpsC.hidden) {
    const n = Math.min(frameLog.n, 240), v = Array.from({ length: n }, (_, i) => frameLog.ms[(frameLog.n - n + i) % 240]), H = 60 / (1000 / 30), cap = gfx.limit && gfx.limit <= 250 ? gfx.limit : 0, T = 60 / 50;
    graph(fpsC, S, v, [['30 fps', 60], ['60 fps', 30]], (g, x, i, y) => { const h = Math.round(v[i] * H); g.fillStyle = mix(v[i], 0, 28, 56); g.fillRect(x, y - h, 1, h); if (cap) { g.fillStyle = '#0ff'; g.fillRect(x, y - Math.round(1000 / cap * H) - 1, 1, 1); } }, 30);
    graph(tpsC, S, tps.ms, [['20.0 tps', 60]], (g, x, i, y) => { const a = Math.round((tps.ms[i] - tps.land[i]) * T), b = Math.round(tps.land[i] * T); g.fillStyle = '#99114f'; g.fillRect(x, y - a, 1, a); g.fillStyle = '#ba995f'; g.fillRect(x, y - a - b, 1, b); });
  }
  if (!pieW.hidden) { gather(); pie(S, chart.fps ? 74 : 15); }
}
early.push(() => paint());

// ─── СОЧЕТАНИЯ ───
/** строка в чат: «[Отладка]: …» */
const say = (k: string, d: string) => tell([[N('debug.prefix', '[Debug]:'), 'yel'], [' ' + N(k, d)]]);
const on = (b: boolean, k: string, a: string) => say(`debug.${k}.${b ? 'on' : 'off'}`, `${a}: ${b ? 'shown' : 'hidden'}`);
/** что делает прогулка: выбор режима (F3+F4), наблюдатель (F3+N) */ export const f3Hook = { modes: () => { }, watch: () => { }, clear: () => { } };
mc.tipMore.on = store.get('mfb-tips') === '1';
const KEYS: Record<string, [label: string, name: string, act: () => void, lit?: () => boolean]> = {
  Digit1: ['1', 'Профайлер', () => { chart.pie = !shown || !chart.pie; if (chart.pie) shown = true; apply(); }, () => shown && chart.pie],
  Digit2: ['2', 'Графики FPS', () => { chart.fps = !shown || !chart.fps; if (chart.fps) shown = true; apply(); }, () => shown && chart.fps],
  KeyB: ['B', 'Хитбоксы', () => on(flip('entity_hitboxes'), 'show_hitboxes', 'Hitboxes'), () => live('entity_hitboxes')],
  KeyG: ['G', 'Границы чанков', () => on(flip('chunk_borders'), 'chunk_boundaries', 'Chunk borders'), () => live('chunk_borders')],
  KeyH: ['H', 'Подсказки', () => { mc.tipMore.on = !mc.tipMore.on; store.set('mfb-tips', mc.tipMore.on ? '1' : ''); on(mc.tipMore.on, 'advanced_tooltips', 'Advanced tooltips'); }, () => mc.tipMore.on],
  KeyC: ['C', 'Где я', () => { const [x, y, z] = feet(), w = walker!; navigator.clipboard?.writeText(`/execute in minecraft:${DIM} run tp @s ${[x, y, z, turn(w.yaw), w.pitch].map(v => f(v, 2)).join(' ')}`).catch(() => { }); say('debug.copy_location.message', 'Copied location to clipboard'); }],
  KeyD: ['D', 'Очистить чат', () => f3Hook.clear()],
  KeyN: ['N', 'Наблюдатель', () => f3Hook.watch()],
  F4: ['F4', 'Режим игры', () => f3Hook.modes()],
  F6: ['F6', 'Строки экрана', () => optEl.hidden ? openOpts() : closeOpts()],
};
/** F3 сейчас зажата; сочетание уже было — отпустил: экран не трогаем */ export const f3 = { down: false, used: false };
/** нажали клавишу: true — наша */
export function f3Key(e: KeyboardEvent): boolean {
  if (e.code === 'F3') { e.preventDefault(); if (!e.repeat) { f3.down = true; f3.used = false; } return true; }
  if (!f3.down) { if (shown && chart.pie && /^Digit\d$/.test(e.code) && !e.repeat) enter(+e.code[5]); return false; }
  const k = KEYS[e.code]; if (!k || !optEl.hidden && e.code !== 'F6' && e.code !== 'KeyH') return false; e.preventDefault(); f3.used = true; if (!e.repeat || e.code === 'F4') k[2](); return true;
}
export function f3Up() { if (!f3.down) return; f3.down = false; if (!f3.used && optEl.hidden) { shown = !shown; apply(); } }
addEventListener('blur', () => { f3.down = false; });
/** вышел из прогулки */ export function f3Off() { shown = false; f3.down = false; wheel.hidden = true; if (!optEl.hidden) closeOpts(); apply(); }

// ─── ТЕЛЕФОН: кнопка и круг ───
const btn = document.createElement('button'); btn.id = 'f3B'; btn.setAttribute('aria-label', 'F3'); btn.innerHTML = '<svg viewBox="0 0 18 16"><path d="M3 4h6v2h-4v2h3v2h-3v3h-2zM10 4h5v9h-5v-2h3v-1h-2v-2h2v-2h-3z"/></svg>'; $('topB').insertBefore(btn, $('walkX'));
const wheel = document.createElement('div'); wheel.id = 'f3W'; wheel.hidden = true; $('walkUI').append(wheel); const LIST = Object.keys(KEYS); let pick = -1, press: { id: number, timer: ReturnType<typeof setTimeout> } | null = null;
function openWheel() {
  const d = Math.max(150, Math.min(Math.min(innerWidth, innerHeight) * .64, 172 * guiS())) /* размеры ниже — в точках интерфейса: круг и надписи растут вместе с ним, но не мельче пальца и не на хотбар */, n = LIST.length, R = 85, r = 41, P = (a: number, k: number) => `${(Math.sin(a) * k).toFixed(2)} ${(-Math.cos(a) * k).toFixed(2)}`; pick = -1; f3.used = true; navigator.vibrate?.(10);
  wheel.innerHTML = `<svg viewBox="-86 -86 172 172" style="width:${d}px;height:${d}px">` + LIST.map((k, i) => { const a = (i - .5) / n * Math.PI * 2 + .012, b = (i + .5) / n * Math.PI * 2 - .012, m = (i / n) * Math.PI * 2, [x, y] = P(m, 64).split(' '), lit = KEYS[k][3]?.();
    return `<g data-i="${i}"${lit ? ' class="lit"' : ''}><path d="M${P(a, r)}L${P(a, R)}A${R} ${R} 0 0 1 ${P(b, R)}L${P(b, r)}A${r} ${r} 0 0 0 ${P(a, r)}Z"/><text x="${x}" y="${y}">${KEYS[k][0]}</text></g>`; }).join('') + '<text class="t" y="-5">F3</text><text class="n" y="6"></text></svg>'; wheel.hidden = false; aimWheel(-1, -1);
}
function aimWheel(x: number, y: number) {
  const b = wheel.firstElementChild!.getBoundingClientRect(), dx = x - b.left - b.width / 2, dy = y - b.top - b.height / 2, l = Math.hypot(dx, dy) / (b.width / 2), was = pick; pick = x < 0 || l < .35 || l > 1.15 ? -1 : Math.round((Math.atan2(dx, -dy) / Math.PI / 2 + 1) * LIST.length) % LIST.length;
  if (pick !== was && pick >= 0) navigator.vibrate?.(5); wheel.querySelectorAll('g').forEach((g, i) => g.classList.toggle('on', i === pick)); wheel.querySelector('.t')!.textContent = pick < 0 ? 'F3' : 'F3+' + KEYS[LIST[pick]][0]; wheel.querySelector('.n')!.innerHTML = pick < 0 ? '' : KEYS[LIST[pick]][1].split(' ').map((w, i) => `<tspan x="0" y="${6 + i * 10}">${w}</tspan>`).join('');
}
btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (press) return; btn.setPointerCapture(e.pointerId); btn.classList.add('on'); f3.down = true; f3.used = false; press = { id: e.pointerId, timer: setTimeout(openWheel, 250) }; });
btn.addEventListener('pointermove', e => { if (press?.id === e.pointerId && !wheel.hidden) aimWheel(e.clientX, e.clientY); });
const lift = (e: PointerEvent, go: boolean) => { if (press?.id !== e.pointerId) return; clearTimeout(press.timer); press = null; btn.classList.remove('on'); const open = !wheel.hidden; wheel.hidden = true; if (!go) { f3.down = false; return; } f3Up(); if (open && pick >= 0) KEYS[LIST[pick]][2](); };
btn.addEventListener('pointerup', e => lift(e, true)); btn.addEventListener('pointercancel', e => lift(e, false));
/** пока держишь F3, слот хотбара — цифра */
$('hud').addEventListener('pointerdown', e => { if (!press) return; e.stopImmediatePropagation(); e.preventDefault(); const r = $('hud').getBoundingClientRect(), i = Math.floor(((e.clientX - r.left) / r.width * 182 - 1) / 20) + 1; clearTimeout(press.timer); wheel.hidden = true; f3.used = true; KEYS['Digit' + i]?.[2](); }, true);

// ─── F3+F6: КАКИЕ СТРОКИ ПОКАЗЫВАТЬ (DebugOptionsScreen) ───
export const optEl = document.createElement('div'); optEl.id = 'f3O'; optEl.hidden = true; document.body.append(optEl); let find = '';
function openOpts() { if (!walker || walker.life?.dead) return; find = ''; optEl.hidden = false; if (!st.paused) hold(true); drawOpts(); if (document.pointerLockElement) document.exitPointerLock(); }
export function closeOpts() { optEl.hidden = true; if ($('pauseW')?.hidden !== false) hold(false); }
function drawOpts() {
  const D = devicePixelRatio || 1, S = Math.max(1, Math.floor(Math.min(guiS(), innerWidth / 320) * D)) / D, { W, x } = frame(S); for (const n of ['', '_highlighted', '_disabled']) optEl.style.setProperty('--b' + n, `url("${G('sprites/widget/button' + n)}")`); optEl.style.setProperty('--f', `url("${G('sprites/widget/text_field')}")`);
  optEl.style.setProperty('--s', String(S)); const b = (k: string, text: string, w: number, off = false) => `<button data-o="${k}" style="width:${w}px"${off ? ' disabled' : ''}>${esc(text)}</button>`;
  optEl.innerHTML = `<div class="o" style="left:${x}px;width:${W}px;height:${innerHeight / S}px"><div class="hd"><h1>${esc(N('debug.options.title', 'Debug Options'))}</h1><input type="search" placeholder="${esc(N('debug.options.search', 'Search...'))}" autocomplete="off"></div><h2>${esc(N('debug.options.warning', 'Warning: This is for testing purposes only'))}</h2><div class="ls"></div><div class="ft">${b('default', N('debug.options.profile.default', 'Default'), 92, profile === 'default')}${b('performance', N('debug.options.profile.performance', 'Performance'), 146, profile === 'performance')}${b('done', N('gui.done', 'Done'), 60)}</div></div>`;
  const inp = optEl.querySelector('input')!; inp.value = find; inp.oninput = () => { find = inp.value.trim().toLowerCase(); rows(); }; rows();
}
function rows() {
  const W: [Mode, string, string, string][] = [['never', 'options.off', 'OFF', '#fff'], ['overlay', 'debug.entry.overlay', 'In F3', '#ffff55'], ['always', 'debug.entry.always', 'Always', '#df5050']];
  /* два раздела, как в игре (DebugEntryCategory): строки экрана и то, что рисуется в мире */ const sect = (drawn: boolean, key: string, d: string) => { const ks = Object.keys(ENTRIES).sort().filter(k => (ENTRIES[k] === null) === drawn && k.includes(find)); return ks.length ? `<div class="ct">${esc(N(key, d))}</div>` + ks.map(row).join('') : ''; };
  const row = (k: string) => `<div><span>${k}</span>${W.map(([m, t, d, c]) => `<button data-k="${k}" data-m="${m}" style="width:60px;color:${(modes[k] ?? 'never') === m ? c : '#bababa'}">${esc(N(t, d))}</button>`).join('')}</div>`;
  optEl.querySelector('.ls')!.innerHTML = sect(false, 'debug.options.category.text', 'Screen Text') + sect(true, 'debug.options.category.renderer', 'Renderers');
}
optEl.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; sound('ui.button.click', .25);
  if (b.dataset.k) { set(b.dataset.k, b.dataset.m as Mode); rows(); for (const x of optEl.querySelectorAll<HTMLButtonElement>('.ft button')) x.disabled = false; } else if (b.dataset.o === 'done') closeOpts(); else { profile = b.dataset.o!; modes = { ...PROFILE[profile] }; save(); apply(); drawOpts(); } });
export function optKey(e: KeyboardEvent) { if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeOpts(); } else e.stopPropagation(); }
addEventListener('resize', () => { if (!optEl.hidden) drawOpts(); });

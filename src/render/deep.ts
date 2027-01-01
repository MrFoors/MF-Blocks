// Полная проверка скорости в одиночном мире: тап по счётчику FPS — на месте, где стоит игрок, по очереди убирает каждую деталь кадра и смотрит, сколько времени
// она стоила (просил пользователь 2026-12-25: «полную проверку каждой детали»). Время — настоящее: после кадра ждём видеокарту (readPixels), экран с его 60 кадрами не мешает.
// ponytail: только по-русски — это инструмент для разработки, снимок шлют разработчику
import { st } from '../client/state.ts';
import * as THREE from 'three';
import { $ } from '../client/text.ts';
import { me } from '../client/item/item.ts';
import { dayTime } from '../client/day.ts';
import { levels } from '../client/weather.ts';
import { corePerf, sendPause, world } from '../editor/edit.ts';
import { ck, ckXZ } from '../core/world/world.ts';
import { landLeft, made, making, pair } from '../client/tiles.ts';
import { DECOR, SITES } from '../core/tally.ts';
import { auditText } from './audit.ts';
import { MAXR, even, shown, turn, bench, cam, dist, drawHand, gfx, grid, hand, pr, renderer, resize, scene, shadowFloor, sun } from './scene.ts';
import { built, chunkMeshes, matOf, slabCache, dirty, undone } from './chunks.ts';
import { compose, order, span } from './cull.ts';
import { grid as light } from './lightGrid.ts';
import { flush, regions, sent as ground, type Slot } from './ground.ts';
import { vram } from './vram.ts';
import { animAgain, arrStat, askew, flushArr, relook } from './texarr.ts';
import { lit } from './lit.ts';
import { jobStats } from './meshJobs.ts';
import * as mc from '../core/assets/mc.ts';
import { mobs } from './mobs.ts';
import { prof, sums } from './prof.ts';

const frame = () => new Promise<number>(r => requestAnimationFrame(r)), ms = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v))) + ' мс', gl = renderer.getContext(), px = new Uint8Array(4);
const count = { calls: 0, tris: 0 }, draw = () => { compose(); /* что прячет проверка — в общих сетках */ renderer.render(scene, cam); count.calls = renderer.info.render.calls; count.tris = renderer.info.render.triangles; if (hand.on) drawHand();  };
const mid = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1];
/** время кадра: всего и из него — работа процессора; before — перед каждым кадром */
function time(before?: () => void, how = draw) {
  const all: number[] = [], own: number[] = [], one = () => { before?.(); const t = performance.now(); how(); const c = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); all.push(performance.now() - t); own.push(c - t); };
  one(); one(); all.length = own.length = 0; const t0 = performance.now(); while (all.length < 3 || all.length < 40 && performance.now() - t0 < 450) one(); return { all: mid(all), own: mid(own) };
}
/** кадр так, как он идёт в игре: пачка кадров подряд, видеокарту ждём один раз в конце. time() ждёт после каждого — к цене кадра прибавляется сама остановка, у быстрого телефона это больше половины. own — работа страницы:
 *  если она почти равна кадру, упирается процессор, а не видеокарта */
function flow(before?: () => void, how = draw) {
  const all: number[] = [], own: number[] = [], wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), run = (n: number) => { const t = performance.now(); for (let i = 0; i < n; i++) { before?.(); how(); } const c = performance.now(); wait(); return [(performance.now() - t) / n, (c - t) / n]; };
  wait(); run(2); let n = Math.max(4, Math.min(40, Math.round(200 / Math.max(1, run(4)[0])))); for (let i = 0; i < 3; i++) { const [a, o] = run(n); all.push(a); own.push(o); } return { all: mid(all), own: mid(own) };
}
/** что страница отправляет видеокарте: сколько раз, сколько байт, сколько ждала сам вызов */
const SENDS: [kind: string, names: string[]][] = [['буферы', ['bufferData', 'bufferSubData', 'copyBufferSubData']], ['картинки', ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'generateMipmap']]];
function meter() {
  const g = gl as any, by = new Map(SENDS.map(([k]) => [k, { n: 0, kb: 0, ms: 0, max: 0 }])); for (const [kind, names] of SENDS) for (const name of names) { const f = g[name], o = by.get(kind)!; g[name] = function (...a: any[]) { const t = performance.now(), r = f.apply(gl, a), v = performance.now() - t; o.n++; o.ms += v; o.max = Math.max(o.max, v); const d = a.find(x => ArrayBuffer.isView(x)) as Uint8Array | undefined, w = name === 'texSubImage2D' ? a[4] * a[5] * 4 : name === 'texSubImage3D' ? a[5] * a[6] * a[7] * 4 : 0; if (d && w) o.kb += Math.min(w, d.byteLength) / 1024; /* из большой картинки берётся только участок */ else if (d) o.kb += (name === 'bufferSubData' && a[4] ? a[4] * (d.BYTES_PER_ELEMENT ?? 1) : d.byteLength) / 1024; return r; }; }
  return { by, stop() { for (const [, names] of SENDS) for (const name of names) delete g[name]; } };
}
function parts(): [string, THREE.Object3D[]][] {
  const l = [...chunkMeshes.values()].flat(), known = new Set<THREE.Object3D>([...l, shadowFloor, grid, sun, sun.target]), mat = matOf, beasts = [...mobs.values()].map(v => v.obj), named = (n: string) => scene.children.filter(o => o.name === n); for (const o of [...beasts, ...named('sky'), ...named('clouds'), ...named('particles'), ...named('куски'), /* общие буферы земли: её строки уже есть выше, а тут она считалась второй раз */ ...[...regions.values()].map(r => r.mesh)]) known.add(o);
  const plain = l.filter(m => !m.userData.deco && !m.userData.twig);
  return [['Земля, камни, блоки листвы', plain.filter(m => !mat(m).transparent && !(mat(m).alphaTest > 0))], ['Блоки с вырезами: лианы, бока травы', plain.filter(m => !mat(m).transparent && mat(m).alphaTest > 0)], ['Трава, цветы, факелы', l.filter(m => m.userData.deco)], ['Веточки пышной листвы', l.filter(m => m.userData.twig)], ['Вода и стекло', plain.filter(m => mat(m).transparent)],
    ['Мобы', beasts], ['Небо, солнце, звёзды', named('sky')], ['Облака', named('clouds')], ['Частицы', named('particles')], ['Пол сцены и сетка', [shadowFloor, grid]], ['Предметы, рамки, надписи и прочее', scene.children.filter(o => !known.has(o) && !(o as THREE.Light).isLight)]];
}
function gpuName() { const e = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).replace(/^ANGLE \((.*)\)$/, '$1').slice(0, 60); }

/** сколько памяти держит сама игра: видеокарта — всё, что мы у неё попросили (сама она может держать больше), страница — вершины кусков и копия мира. Потоки отсюда не видны */
function memory() {
  const M = (b: number) => Math.round(b / 1048576), l = [...vram()].sort((a, b) => b[1].b - a[1].b), full = [...regions.values()].reduce((s, q) => { for (const m of q.pieces) s += (m.userData.slot as Slot).n * (q.own ? 104 : 80); return s; }, 0);
  const sum = (it: Iterable<ArrayBufferView | undefined>) => { const seen = new Set<ArrayBufferLike>(); let b = 0; for (const a of it) if (a && !seen.has(a.buffer)) { seen.add(a.buffer); b += a.buffer.byteLength; } return b; };
  const cells = [...slabCache.values()].flatMap(c => [...c.values()].flatMap(s => [s.groups, ...s.twigs, s.deco].flatMap(m => [...m.values()].flatMap(g => [g.p, g.u, g.c, g.n])))), own = [...chunkMeshes.values()].flat().filter(m => m.userData.slot).flatMap(m => (m.userData.bits as ArrayBufferView[][]).flat());
  return `земля: ${auditText()}; память игры: видеокарта ${M(l.reduce((s, e) => s + e[1].b, 0))} МБ (${l.filter(e => e[1].b > 1048576).map(([k, o]) => `${k} ${M(o.b)}`).join(', ')}; из буферов земли занято ${M(full)}; картинок ${arrStat()}); страница: вершины ${M(sum([...cells, ...own]))} МБ, мир ${M(sum([...world.chunks.values()].flatMap(c => [...c.layers.values()])))} МБ`;
}

/** обычная игра len мс: кадры и из чего они; move — что делает игрок в долю пути k */
const footer = (at: number[]) => { const heap = (performance as any).memory?.usedJSHeapSize;
  return ['', `${gpuName()} · ядер ${navigator.hardwareConcurrency} · память ${(navigator as any).deviceMemory ?? '?'} ГБ · экран ${gl.drawingBufferWidth}×${gl.drawingBufferHeight} · страница ${heap ? Math.round(heap / 1048576) + ' МБ' : '?'}`, `мобов ${mobs.size} · светящихся рядом ${lit.litN.value} · время ${Math.round(dayTime() % 24000)} (0 — утро, 6000 — полдень, 18000 — полночь) · дальность ${dist()} · тени ${gfx.sunShade ? 'от солнца' : 'нет'} · листва ${gfx.leaves} · трава ${gfx.deco} · место ${at.slice(0, 3).map(Math.round)}`, memory()]; };
async function measure(out: string[], name: string, len: number, move?: (k: number) => void, /** над чем сейчас игрок — разложить кадры по местам */ where?: () => string) {
  const sent = meter(), g0 = { ...ground }; try {
  await corePerf(true); /* что ядро накопило до этого — не считать */ prof.clear(); sums.on = new Map(); const made0 = made.n, by0 = { ...made.by }, away0 = jobStats.away, pair0 = pair.ms, read0 = made.read, t0 = performance.now(); let n = 0, ticks = 0, last = await frame(), worst = 0, seen = shown.n; const full0 = shown.full, lag0 = shown.lag, lags0 = shown.lags; const start = last, gaps: number[] = [];
  /** работа страницы по кадрам: чем занят каждый долгий */ const all = () => new Map([...[...sums.on!].map(([k, v]): [string, number] => [k, v.ms]), ['приём земли', made.put], ['приём сеток', jobStats.ms]]), long: [number, string][] = []; let was = all();
  /** что ушло видеокарте и чего она ждала: сколько тактов занята, КБ, программ */ const load0 = () => [ticks, shown.full, [...sent.by.values()].reduce((a, o) => a + o.kb, 0), (ground.grow + ground.fresh) / 1024, renderer.info.programs?.length ?? 0]; let had = load0();
  /** два прошлых кадра: видеокарта отстаёт на них, и ждём мы того, что отправили тогда, а не сейчас. Без них выходило «ушло 16 КБ, а занята три такта» */ let past: string[] = [];
  type Spot = { n: number, ms: number, long: number, worst: number, page: number, kb: number, full: number, tk: number }; const spots = new Map<string, Spot>();
  let tick = last, idle = 0; // меню паузы: игра не рисует — это не рывок. Раньше пауза в секунду выходила «худшим кадром 1265 мс» (отчёт с Redmi 2026-12-29)
  for (;;) { move?.(Math.min(1, (performance.now() - t0) / len)); const now = await frame(), gone = now - tick; tick = now; if (st.paused) { idle += gone; last += gone; if (now - start >= len) break; continue; } ticks++; if (shown.n === seen) { if (now - start >= len) break; continue; } seen = shown.n; n++; gaps.push(now - last); { const a = all(), gap = now - last, h = load0(), [tk, full, kb, grow, prog] = h.map((v, i) => v - had[i]); had = h; const load = `${Math.round(kb)} КБ${grow > 1 ? `, новые и растущие буферы ${Math.round(grow)} КБ` : ''}${prog > 0 ? `, новых программ ${prog}` : ''}`, l = [...a].map(([k, v]): [string, number] => [k, v - (was.get(k) ?? 0)]).filter(e => e[1] >= 1).sort((p, q) => q[1] - p[1]), here = where?.();
    if (here) { let o = spots.get(here); if (!o) spots.set(here, o = { n: 0, ms: 0, long: 0, worst: 0, page: 0, kb: 0, full: 0, tk: 0 }); o.n++; o.ms += gap; if (gap > 34) o.long++; o.worst = Math.max(o.worst, gap); for (const [k, v] of a) o.page += v - (was.get(k) ?? 0); o.kb += kb; o.full += full; o.tk += tk; }
    if (gap > 34) { const own = l.reduce((s, e) => s + e[1], 0); long.push([gap, [...here ? [here] : [], ...l.slice(0, 4).map(([k, v]) => `${k} ${Math.round(v)}`), `ждала ${Math.round(Math.max(0, gap - own))} (тактов ${tk}, видеокарта занята ${full}; ушло ${load}${past.length ? '; до этого ' + past.join(', ещё раньше ') : ''})`].join(', ')]); } past = [load + (l.length && l[0][1] >= 3 ? ` (${l[0][0]} ${Math.round(l[0][1])} мс)` : ''), ...past].slice(0, 2); was = a; } worst = Math.max(worst, now - last); last = now; if (now - start >= len) break; }
  const s = sums.on, sec = (last - start - idle) / 1000, js = [...s.values()].reduce((a, v) => a + v.ms, 0) / n, sh = sun.castShadow ? s.get('тени+кадр')?.n ?? 0 : 0; sums.on = null;
  if (idle > 100) out.push(`(игра стояла на паузе ${(idle / 1000).toFixed(1)} с — в замер не вошло)`);
  out.push(`■ ${name}: ${(n / sec).toFixed(1)} FPS, кадр ${ms(mid(gaps))}, худший ${ms(worst)}`, `  тактов экрана ${(ticks / sec).toFixed(0)} в секунду, из них пропущено, потому что видеокарта занята, ${Math.round((shown.full - full0) / ticks * 100)}%; кадр готов через ${ms((shown.lag - lag0) / Math.max(1, shown.lags - lags0))}${even.step && !bench.on && !bench.fed ? `; ровный шаг ${Math.round(1000 / even.step)} FPS` : ''}`, `  страница считает ${ms(js)} на кадр; тени перерисованы ${sh} из ${n} кадров; новых кусков земли ${made.n - made0}, готовых ${made.read - read0}`,
    '  ' + [...s].sort((a, b) => b[1].ms - a[1].ms).filter(e => e[1].max >= 2).slice(0, 6).map(([k, v]) => `${k} ${ms(v.ms / n)} (до ${Math.round(v.max)})`).join(', '));
  { const tact = 1000 / (ticks / sec), l = new Map<number, number>(); for (const g of gaps) { const k = Math.min(6, Math.max(1, Math.round(g / tact))); l.set(k, (l.get(k) ?? 0) + 1); } out.push('  кадр держится на экране: ' + [...l].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k === 6 ? '6 тактов и больше' : k + (k === 1 ? ' такт' : k < 5 ? ' такта' : ' тактов')} — ${Math.round(v / n * 100)}%`).join(', ')); }
  out.push('  видеокарте за кадр: ' + [...sent.by].map(([k, o]) => `${k} ${(o.n / n).toFixed(1)} раза, ${Math.round(o.kb / n)} КБ, ${ms(o.ms / n)} (до ${Math.round(o.max)})`).join('; '), `  земля за кадр: вершины ${Math.round((ground.land - g0.land) / 1024 / n)} КБ, порядок граней ${Math.round((ground.order - g0.order) / 1024 / n)} КБ, рост буферов ${Math.round((ground.grow - g0.grow) / 1024 / n)} КБ, новые буферы ${Math.round((ground.fresh - g0.fresh) / 1024 / n)} КБ`);
  if (spots.size) out.push('  где летел:', ...[...spots].sort((a, b) => b[1].ms - a[1].ms).map(([k, o]) => `    ${k}: ${(o.ms / 1000).toFixed(0)} с, ${(o.n * 1000 / o.ms).toFixed(1)} FPS, рывков ${o.long}, худший ${ms(o.worst)}; страница ${ms(o.page / o.n)}, видеокарта занята ${Math.round(o.full / Math.max(1, o.tk) * 100)}%, ушло ${Math.round(o.kb / o.n)} КБ на кадр`));
  if (long.length) out.push(`  кадров дольше 34 мс — ${long.length}; самые долгие, мс:`, ...long.sort((a, b) => b[0] - a[0]).slice(0, 6).map(([v, what]) => `    ${Math.round(v)}: ${what}`));
  { const g = mid(gaps); if (g > 16 && g < 17.4 && n / sec > 57 && n / sec < 62) out.push('  кадр ровно 1/60 секунды — похоже, экран работал на 60 Гц: игра могла бы и больше'); }
  const load = (deco: boolean) => Object.entries(made.by).map(([k, v]): [string, number] => [k, v - (by0[k] ?? 0)]).filter(e => e[0].startsWith(DECOR) === deco && e[1] > 0).sort((a, b) => b[1] - a[1]), line = (what: string, l: [string, number][], lines: number) => { const s = l.reduce((a, e) => a + e[1], 0); if (s > 0) out.push(`  ${what}: заняты ${Math.min(100, Math.round(s / 10 / sec / lines))}%; ` + l.map(([k, v]) => `${k.replace(DECOR, '')} ${Math.round(v / s * 100)}%`).join(', ')); }; // участок отчитывается, когда готов: часть работы могла начаться до замера
  line(`потоки земли (${made.lines || 1}, оба работали ${Math.round((pair.ms - pair0) / 10 / sec)}% времени)`, [...load(false), ['сборка сеток', jobStats.away - away0] as [string, number]].filter(e => e[1] > 0), made.lines || 1); line('поток украшений', load(true), 1);
  { const v = (made.by[SITES] ?? 0) - (by0[SITES] ?? 0), n = made.n - made0; if (v > 0) out.push(`  поиск и сборка построек: ${Math.round(v)} мс` + (n ? `, на новый кусок — ${ms(v / n)}` : '')); }
  const c = await corePerf(true); if (c.land.n) out.push(`  ядро: земля пришла и ушла ${c.land.n} раз по ${ms(c.land.ms / c.land.n)}, худший ${ms(c.land.max)}`); if (c.n) out.push(`  ядро занято ${Math.min(100, Math.round((c.ms + c.land.ms) / 10 / sec))}%`); if (c.n) out.push(`  ядро: тик ${ms(c.ms / c.n)}, худший ${ms(c.max)} (надо меньше 50); из них ` + Object.entries(c.by).sort((a, b) => b[1] - a[1]).filter(e => e[1] / c.n >= .3).map(([k, v]) => `${k} ${ms(v / c.n)}`).join(', '));
  const peak = Object.entries(c.worst ?? {}).filter(e => e[1] >= 1).sort((a, b) => b[1] - a[1]); if (peak.length) out.push(`  худший тик, ${ms(c.max)}: ` + peak.map(([k, v]) => `${k.startsWith('моб:') ? 'один моб — ' + ((mc.NAMES as any)['entity.minecraft.' + k.slice(4)] || k.slice(4)) : k} ${ms(v)}`).join(', '));
  const beasts = Object.entries(c.kinds ?? {}).sort((a, b) => b[1][1] - a[1][1]).slice(0, 6); if (beasts.length) out.push('  дороже всех мобы (за тик): ' + beasts.map(([k, [q, v]]) => `${(mc.NAMES as any)['entity.minecraft.' + k] || k} ×${Math.max(1, Math.round(q / c.n))} ${ms(v / c.n)}`).join(', '));
  return n / sec; } finally { sent.stop(); }
}
/** показать отчёт с кнопками «Скопировать» и «Закрыть» */
function report(out: string[]) {
  const box = $('bench'); box.classList.remove('walk'); box.hidden = false;
  box.onclick = null; const text = out.join('\n'); box.textContent = text; box.classList.add('deep'); const b = (name: string, f: () => void) => { const e = document.createElement('button'); e.textContent = name; e.onclick = f; box.append(e); return e; }; box.append('\n');
  const c = b('Скопировать', () => { navigator.clipboard?.writeText(text).then(() => { c.textContent = 'Скопировано'; }, () => { c.textContent = 'Не вышло — пришли снимок'; }); }); b('Закрыть', () => { box.hidden = true; box.classList.remove('deep'); });
}
/** тап по счётчику FPS: какую проверку */
export function askCheck() {
  if (bench.on || roaming || !me.w) return; const box = $('bench'); box.onclick = null; box.classList.remove('deep', 'walk'); box.textContent = 'Проверка скорости\n'; box.hidden = false;
  for (const [name, f] of [['Поиграть самому, 1 минута', () => runWalk()], ['Как на сервере, 1 минута', () => runWalk(true)], ['Полная, 1–2 минуты, сама', runDeep], ['Полёт: что мешает, 3 минуты, сама', () => runFlight()], ['Кадр: что тяжело, 1,5 минуты, сама', () => runFlight(true)], ['Закрыть', () => { box.hidden = true; }]] as [string, () => void][]) { const e = document.createElement('button'); e.textContent = name; e.onclick = ev => { ev.stopPropagation(); f(); }; box.append(e); }
}
let roaming = false;
/** над каким биомом игрок (просил пользователь 2026-12-29): у поверхности, а не на высоте полёта; под землёй — биом вокруг него. Спрашиваем четыре раза в секунду */
function placeOf(w: { x: number, y: number, z: number }) {
  let t = 0, name = ''; const seen = { lo: Infinity, hi: -Infinity }; return Object.assign(() => { seen.lo = Math.min(seen.lo, w.y); seen.hi = Math.max(seen.hi, w.y); const now = performance.now(); if (now - t < 250) return name; t = now; const x = Math.floor(w.x + .5), z = Math.floor(w.z + .5);
    if (!world.chunks.has(ck(x >> 6, z >> 6))) return name = 'земли ещё нет'; const top = world.top(x, z), under = w.y < top - 6, id = world.biomeAt(x, under ? Math.floor(w.y) : top, z); return name = ((mc.NAMES as Record<string, string>)['biome.minecraft.' + id] ?? id) + (under ? ' (под землёй)' : ''); }, { seen });
}
/** игрок играет как обычно, проверка только записывает (просил пользователь 2026-12-27: в полной управление отключено, а без касаний телефон снижает частоту экрана) */
/** fed — телефон только рисует: ядро стоит (мобы, вода, механизмы), земля — готовая, с устройства, как если бы её прислал сервер. Вопрос пользователя 2026-12-27: пойдёт ли на сервере быстрее */
async function runWalk(fed = false) {
  const w = me.w; if (bench.on || roaming || !w) return; roaming = true; const box = $('bench'), out: string[] = [], LEN = 60000; let way = 0, x = w.x, z = w.z, sec = -1; const at = [w.x, w.y, w.z].map(Math.round), place = placeOf(w); box.classList.add('walk');
  try { if (fed) { bench.fed = true; sendPause(true); for (let i = 0; making() && i < 40; i++) { box.textContent = 'Подожди, доделывается земля…'; await new Promise(r => setTimeout(r, 250)); } }
    await measure(out, fed ? 'Как на сервере' : 'Играешь сам', LEN, k => { way += Math.hypot(w.x - x, w.z - z); x = w.x; z = w.z; const s = Math.ceil(LEN / 1000 * (1 - k)); if (s !== sec) box.textContent = `${fed ? 'Лети назад, где уже был. Блоки не трогай: мир стоит' : 'Играй как обычно: ходи, смотри вокруг, ломай'}. Ещё ${sec = s} с`; }, place); out.push(`  пройдено ${Math.round(way)} блоков, от ${at.join(', ')} до ${[w.x, w.y, w.z].map(Math.round).join(', ')}, высота ${Math.round(place.seen.lo)}–${Math.round(place.seen.hi)}; ${(t => t < 12500 || t > 23500 ? 'день' : 'ночь')((dayTime() % 24000 + 24000) % 24000)}, ${(([wet, storm]) => storm > .5 ? 'гроза' : wet > .5 ? 'дождь или снег' : 'ясно')(levels())}; чёткость ${Math.round(renderer.getPixelRatio() / MAXR * 100)}%`, ...footer([w.x, w.y, w.z])); }
  catch (e) { out.push('Ошибка: ' + ((e as Error)?.message ?? e)); } finally { sums.on = null; void corePerf(); if (fed) { bench.fed = false; sendPause(false); } roaming = false; }
  report(out);
}
let stop = false;
/** ПОЛЁТ, ГДЕ ПО ОЧЕРЕДИ ВЫКЛЮЧЕНО ПО ОДНОМУ. «Полная» разбирает стоящий кадр, а в полёте FPS ниже: убрали две трети отправок — не вырос (Redmi, 2026-12-29). Телефон летает туда и обратно над одним местом, взгляд прежний; обычный полёт повторяется между остальными — видно, сколько прибавил нагрев */
async function runFlight(/** не полёт, а стоящий кадр: без чего видеокарте легче */ still1 = false) {
  const w = me.w; if (bench.on || roaming || !w) return; bench.on = true; stop = false; const box = $('bench'), out: string[] = [], tail: string[] = [], pr = renderer.getPixelRatio();
  document.body.classList.add('benching'); box.classList.remove('deep'); box.hidden = false; box.onclick = () => { stop = true; }; let step = 0; const TOTAL = still1 ? 22 : 21, HEAD = still1 ? 'Кадр' : 'Полёт';
  const at = [w.x, w.y, w.z, w.yaw, w.pitch], fly = w.flying, a = at[3] * Math.PI / 180, dir = [-Math.sin(a), Math.cos(a)], go = (d: number, turn = 0, up = 0) => { w.flying = true; w.place(at[0] + dir[0] * d, at[1] + up, at[2] + dir[1] * d); w.yaw = at[3] + turn; w.pitch = at[4]; }, V = 19;
  const say = async (what: string) => { if (stop) throw 0; box.textContent = `${HEAD}: ${Math.min(99, Math.round(step++ / TOTAL * 100))}%\n▶ ${what}\nНе трогай экран, управление отключено. Тап сюда — остановить`; await frame(); await frame(); };
  /** один заход: секунду разогнаться, потом мерить */
  const leg = async (name: string, len: number, way: (t: number) => number, set?: () => void, off?: () => void, /** поворот камеры, градусы */ turn: (t: number) => number = () => 0, /** на сколько выше */ up: (t: number) => number = () => 0) => {
    await say(name); try { set?.(); const t0 = performance.now(), move = () => { const t = (performance.now() - t0) / 1000; go(way(t), turn(t), up(t)); }; while (performance.now() - t0 < 1200) { move(); await frame(); } const l: string[] = []; await measure(l, name, len, move);
      const take = (re: RegExp) => { for (const s of l) { const m = re.exec(s); if (m) return m[1]; } return '?'; }; out.push(`  ${take(/: ([\d.]+) FPS/)} FPS — ${name}: кадр готов через ${take(/кадр готов через ([^;]+)/)}, видеокарта занята ${take(/занята, (\d+%)/)}, страница ${take(/страница считает ([\d.,]+ мс)/)}, ушло ${take(/буферы [\d.]+ раза, (\d+ КБ)/)} и картинок ${take(/картинки [\d.]+ раза, (\d+ КБ)/)}`); if (!still1 && (step === 3 || way === ahead)) tail.push('', ...l); } finally { off?.(); } };
  /** туда и обратно на 48 блоков: новой земли нет */ const swing = (t: number) => { const s = t * V % 96; return s < 48 ? s : 96 - s; }, still = () => 0, /** крутит головой, как играет человек: то медленно, то рывком, и полный круг за заход (пользователь, 2026-12-29: взгляд в одну сторону показывал FPS выше, чем в игре) */ spin = (t: number) => 60 * t + 70 * Math.sin(t * 2.3); /** вверх на 20 блоков и вниз, с быстротой полёта: сразу всё вместе — так играет человек, и тогда FPS ниже всего (пользователь, 2026-12-31) */ const hop = (t: number) => { const s = t * 7.5 % 40; return s < 20 ? s : 40 - s; }; let far = 0; const ahead = (t: number) => far = t * V;
  try {
    { const t = performance.now(); let n = -1, calm = 0; while (calm < 5 && performance.now() - t < 60000) { step = 0; await say(`Жду, пока появится вся земля: ещё ${landLeft()}`); await new Promise(r => setTimeout(r, 400)); calm = landLeft() || making() || undone() > 4 && built.n !== n ? 0 : calm + 1; n = built.n; /* одну-две клетки ждёт всегда: растёт бамбук, течёт вода, — из-за них проверка стояла минуту с «ещё 0» (заметил пользователь, 2026-12-29) */ } } step = 1; const L = 6000;
    if (still1) { await weigh(out, (name, set, off) => leg(name, 3500, still, set, off)); go(0); out.push(...footer(at)); } else {
    out.push('■ Полёт: что мешает (по 6 секунд)'); await leg('стоишь', 4000, still); await leg('летаешь туда-обратно, всё включено', L, swing);
    await leg('стоишь и крутишь камерой', L, still, undefined, undefined, spin); await leg('летаешь и крутишь камерой', L, swing, undefined, undefined, spin);
    await leg('вверх-вниз на месте', L, still, undefined, undefined, undefined, hop); await leg('летаешь, крутишь камерой, вверх-вниз', L, swing, undefined, undefined, spin, hop); await leg('то же, без обновления света', L, swing, () => { bench.dim = true; }, () => { bench.dim = false; }, spin, hop);
    await leg('крутишь камерой, без света, мобов и сборки земли', L, swing, () => { bench.dim = bench.hold = true; sendPause(true); }, () => { bench.dim = bench.hold = false; sendPause(false); dirty(); }, spin);
    await leg('без обновления света', L, swing, () => { bench.dim = true; }, () => { bench.dim = false; });
    await leg('без мобов, воды и механизмов', L, swing, () => sendPause(true), () => sendPause(false));
    await leg('всё включено, ещё раз', L, swing);
    await leg('без пересборки земли', L, swing, () => { bench.hold = true; }, () => { bench.hold = false; dirty(); });
    await leg('без картинок воды и огня', L, swing, () => { bench.still = true; }, () => { bench.still = false; });
    await leg('без всего этого сразу', L, swing, () => { bench.dim = bench.hold = bench.still = true; sendPause(true); }, () => { bench.dim = bench.hold = bench.still = false; sendPause(false); dirty(); });
    await leg('всё включено, третий раз', L, swing);
    await leg('чёткость вдвое меньше', L, swing, () => { renderer.setPixelRatio(pr / 2); resize(); }, () => { renderer.setPixelRatio(pr); resize(); });
    await leg('летишь только вперёд, земля приходит', 9000, ahead); { const from = far; await leg('обратно тем же путём', 9000, t => Math.max(0, from - t * V)); }
    await leg('стоишь, в конце', 4000, still); go(0); out.push(...tail, ...footer(at)); if (!world.endless) out.push('(мир не бесконечный: новой земли в нём нет)'); }
  } catch (e) { out.push(stop ? 'Остановлено' : 'Ошибка: ' + ((e as Error)?.message ?? e)); }
  finally { bench.dim = bench.hold = bench.still = false; sendPause(false); dirty(); sums.on = null; void corePerf(); renderer.setPixelRatio(pr); resize(); w.place(at[0], at[1], at[2]); w.yaw = at[3]; w.pitch = at[4]; w.flying = fly; bench.on = false; document.body.classList.remove('benching'); }
  report(out);
}
/** КАДР НА ВЕСАХ. Полный кадр — между каждыми двумя опытами: телефон греется, и сравнивать надо с соседним. Прячем слоями (layers): видимость сеток игра меняет сама */
async function weigh(out: string[], leg: (name: string, set?: () => void, off?: () => void) => Promise<void>) {
  const hide = (pick: (o: THREE.Object3D) => boolean) => { let was: [THREE.Object3D, number][] = []; return [() => { was = []; for (const o of scene.children.filter(pick)) o.traverse(q => { was.push([q, q.layers.mask]); }); for (const [q] of was) q.layers.mask = 0; }, () => { for (const [q, m] of was) q.layers.mask = m; }] as const; };
  const land = new Map([...regions.values()].map(r => [r.mesh as THREE.Object3D, r.mesh.material as THREE.Material])), weeds = new Set([...chunkMeshes.values()].flat().filter(m => m.userData.deco).map(m => matOf(m)));
  const pr = renderer.getPixelRatio(), sharp = (k: number) => { renderer.setPixelRatio(pr * k); resize(); }, all = () => leg('кадр как есть');
  out.push('■ Кадр: что тяжело (стоишь, по 3,5 секунды; сравнивай с соседним «как есть»)'); await all();
  // «кадры подряд, без ожидания экрана» здесь были и убраны: на Redmi так выходило 34–50 мс, медленнее самой игры (25) — замер врал (30.12, 21:14)
  await leg('очередь кадров как до этого: место проверяем только по такту', () => { turn.late = false; }, () => { turn.late = true; });
  await all();
  await leg('без травы, цветов и лиан', ...hide(o => weeds.has(land.get(o)!)));
  await leg('без неба и облаков', ...hide(o => o.name === 'sky' || o.name === 'clouds'));
  await leg('без мобов и частиц', ...hide(o => o.name === 'мобы' || o.name === 'particles')); await all();
  const look = (name: string, off: string) => leg(name, () => relook(off), () => relook());
  await look('земля: только картинка, без света, дымки и перевода цвета', 'p'); await look('земля: без дымки', 'h'); await look('земля: без света клеток', 'm'); await look('земля: без дымки и света клеток', 'hm'); await all();
  for (const k of [.75, .85, 1]) if (Math.abs(MAXR * k - pr) > .02) await leg(`чёткость ${Math.round(k * 100)} %`, () => sharp(MAXR * k / pr), () => sharp(1));
  await all(); await leg('чёткость вдвое меньше', () => sharp(.5), () => sharp(1));
  await leg('без воды и стекла', ...hide(o => !!land.get(o)?.transparent));
  await leg('одна земля: без растений, неба, мобов, воды', ...hide(o => o.name === 'sky' || o.name === 'clouds' || o.name === 'мобы' || o.name === 'particles' || weeds.has(land.get(o)!) || !!land.get(o)?.transparent));
  await leg('совсем без земли', ...hide(o => land.has(o))); await all();
}
export async function runDeep() {
  const w = me.w; if (bench.on || !w) return; bench.on = true; stop = false; const box = $('bench'), out: string[] = [], costs: [string, number][] = [];
  document.body.classList.add('benching'); box.classList.remove('deep'); box.hidden = false; box.onclick = () => { stop = true; };
  let total = 1, step = 0; const say = async (what: string) => { if (stop) throw 0; box.textContent = `Проверка скорости: ${Math.min(99, Math.round(step++ / total * 100))}%\n▶ ${what}\nНе трогай экран, управление отключено. Тап сюда — остановить`; await frame(); await frame(); };
  const at = [w.x, w.y, w.z, w.yaw, w.pitch], fly = w.flying, back = () => { w.place(at[0], at[1], at[2]); w.yaw = at[3]; w.pitch = at[4]; w.flying = fly; };
  const play = async (name: string, len: number, move?: (k: number) => void) => { await say(name); return measure(out, name, len, move); };
  try {
    const list = parts().filter(p => p[1].some(o => o.visible)); total = list.length + 22; let base = 0; { const t = performance.now(); let n = -1, calm = 0; while (calm < 5 && performance.now() - t < 60000) { step = 0; await say(`Жду, пока появится вся земля: ещё ${landLeft()}`); await new Promise(r => setTimeout(r, 400)); calm = landLeft() || making() || undone() > 4 && built.n !== n ? 0 : calm + 1; n = built.n; /* одну-две клетки ждёт всегда: растёт бамбук, течёт вода, — из-за них проверка стояла минуту с «ещё 0» (заметил пользователь, 2026-12-29) */ } } await corePerf(true);
    await play('Стоишь на месте', 4000); bench.still = true; try { await play('Стоишь, картинки воды и огня замерли', 4000); } finally { bench.still = false; } await play('Смотришь вокруг', 5000, k => { w.yaw = at[3] + 360 * k; }); const plays = out.length; back(); await frame();
    await say('Кадр целиком'); const lone = time(), first = flow(), info = { ...count }; base = first.all;
    out.push(`■ Один кадр, как в игре (подряд): ${ms(base)} — это не больше ${Math.round(1000 / base)} FPS. Из них страница ${ms(first.own)}`, `  с остановкой после каждого кадра (так считали до этой проверки): ${ms(lone.all)}`, `  команд ${info.calls}, треугольников ${Math.round(info.tris / 1000)} тыс., кусков ${chunkMeshes.size} (не созданы ещё ${landLeft()})`);
    /** без этого — на сколько быстрее; рядом всегда свежий полный кадр: телефон греется и замедляется */
    const cost = async (name: string, off: () => void, on: () => void, more = '') => { await say(name); let q; try { off(); q = flow(); } finally { on(); } const was = base; base = flow().all; costs.push([name + more, (was + base) / 2 - q.all]); return q.all; };
    for (const [name] of list) { const objs = parts().find(p => p[0] === name)![1], seen = () => objs.filter(o => o.visible); let was: THREE.Object3D[] = [], c = 0, tr = 0; await cost(name, () => { was = seen(); draw(); c = count.calls; tr = count.tris; for (const o of was) o.visible = false; draw(); c -= count.calls; tr -= count.tris; }, () => { for (const o of was) o.visible = true; }); costs[costs.length - 1][0] += ` (команд ${c}, ${Math.round(tr / 1000)} тыс. треуг.)`; }
    if (hand.on) await cost('Рука', () => { hand.on = false; }, () => { hand.on = true; });
    if (lit.litOn.value) await cost('Свет и темнота', () => { lit.litOn.value = 0; }, () => { lit.litOn.value = 1; });
    if (lit.litN.value) { const n = lit.litN.value; await cost(`Свет от предметов и мобов (${n})`, () => { lit.litN.value = 0; }, () => { lit.litN.value = n; }); }
    if (sun.castShadow) await cost('Тени на земле', () => { sun.castShadow = false; }, () => { sun.castShadow = true; });
    { const f = scene.fog; if (f) await cost('Дымка вдали', () => { scene.fog = null; }, () => { scene.fog = f; }); }
    { const k = askew.k, was = base; await say('Чёткость вдали'); let v = 0; try { askew.k = k > 1 ? 1 : 8; flushArr(renderer); v = flow().all; } finally { askew.k = k; flushArr(renderer); } base = flow().all; const d = (v - (was + base) / 2) * (k > 1 ? -1 : 1); out.push(`  «Чёткость вдали» ×8 ${k > 1 ? 'стоит' : 'стоила бы'} ${d < .3 ? '≈0' : ms(d)}`); }
    const sharp = async (k: number) => { let v = 0; await say(`Чёткость ${Math.round(k * 100)}%`); try { renderer.setPixelRatio(pr * k); resize(); v = flow().all; } finally { renderer.setPixelRatio(pr); resize(); } return v; };
    const half = await sharp(.5), dot = await sharp(.05); base = flow().all;
    let redraw = 0; if (sun.castShadow) { await say('Перерисовка теней'); redraw = flow(() => { renderer.shadowMap.needsUpdate = true; }).all - base; renderer.shadowMap.needsUpdate = false; }
    // цена самого замера: сцены нет, только очистка экрана
    await say('Пустой кадр'); const blank = new THREE.Scene(), bare = () => renderer.render(blank, cam), none = flow(undefined, bare), noneLone = time(undefined, bare).all;
    // вдвое ближе: чего стоят далёкие вершины
    await say('Земля только до 64 блоков'); let near = 0, nearTris = 0; { const p = cam.position, hid: THREE.Object3D[] = []; for (const [k, l] of chunkMeshes) { const [x, z] = ckXZ(k); if (Math.hypot(Math.max(x * 64 - p.x, 0, p.x - x * 64 - 64), Math.max(z * 64 - p.z, 0, p.z - z * 64 - 64)) >= 64) for (const m of l) if (m.visible) { m.visible = false; hid.push(m); } } try { near = flow().all; nearTris = count.tris; } finally { for (const o of hid) o.visible = true; } } const full = flow().all;
    // отрезки земли (cull.ts, runs): меньше отрезков — больше лишних граней. Что дешевле, скажет сама видеокарта
    const cuts: string[] = []; await say('Отрезки земли'); { const was = span.gap, lay = () => { for (const l of chunkMeshes.values()) for (const m of l) if (m.userData.slot && !m.userData.tc && !m.userData.raw) order(m, m.userData.part.on); }; try { for (const g of [0, 48, 512, 1e9, 48]) { span.gap = g; lay(); const f = flow(); let n = 0; for (const r of regions.values()) n += r.draw.n; cuts.push(`${n} шт (пропуск ${g < 1e9 ? g : 'любой'}) ${ms(f.all)}, страница ${ms(f.own)}, ${Math.round(count.tris / 1000)} тыс. треугольников`); } } finally { span.gap = was; lay(); } }
    // те же данные ещё раз перед каждым кадром: картинка не меняется, а видеокарта ещё читает то, что переписываем
    const again = async (name: string, f: () => void): Promise<[string, number, number]> => { await say('Отправка: ' + name); const w = flow(f), b = flow(); return [name, w.all - b.all, w.own - b.own]; }, sends: [string, number, number][] = [];
    if (lit.litT.value !== lit.none) sends.push(await again('свет, 8 коробок', () => light.again(8)));
    { const n = animAgain(renderer); if (n) sends.push(await again(`картинки воды, лавы, огня, ${n} шт`, () => { animAgain(renderer); })); }
    { const l = scene.children.filter(o => o.visible && /^(мобы|particles)$/.test(o.name)).flatMap(o => { const r: THREE.Mesh[] = []; o.traverse(q => { if ((q as THREE.Mesh).geometry && q.visible) r.push(q as THREE.Mesh); }); return r; }); if (l.length) sends.push(await again('мобы и частицы целиком', () => { for (const m of l) for (const a of Object.values(m.geometry.attributes)) (a as THREE.BufferAttribute).needsUpdate = true; })); }
    out.push('', '■ Проверка догадок', `  пустой кадр ${ms(none.all)}, с остановкой ${ms(noneLone)} — это цена самого замера`, `  земля только до 64 блоков: ${ms(near)} вместо ${ms(full)} (${Math.round(nearTris / 1000)} тыс. треугольников)`, `  отрезки земли: ${cuts.join('; ')}`, ...sends.map(([k, v, o]) => `  отправка «${k}»: ${v < .3 ? '≈0' : 'ещё ' + ms(v)}, из них страница ${o < .1 ? '≈0' : ms(o)}`));
    out.push('', '■ Сколько стоит каждая деталь в этом кадре', ...costs.sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${v < .3 ? '≈0' : ms(v)} — ${k}`));
    out.push('', '■ Из чего складывается кадр', `  закраска точек экрана ${ms(Math.max(0, base - dot))}, всё остальное ${ms(dot)}`, `  с чёткостью вдвое меньше — ${ms(half)} вместо ${ms(base)}`, ...(sun.castShadow ? [`  перерисовать тени — ещё ${ms(redraw)} (когда меняется земля и каждые 16 блоков пути)`] : []), `  полный кадр в начале ${ms(first.all)}, в конце ${ms(base)}${base > first.all * 1.25 ? ' — телефон нагрелся' : ''}`, '');
    await play('Летишь быстро', 8000, k => { w.flying = true; const a = at[3] * Math.PI / 180, d = 160 * k; w.place(at[0] - Math.sin(a) * d, Math.max(at[1], world.top(Math.round(at[0] - Math.sin(a) * d), Math.round(at[2] + Math.cos(a) * d)) + 1) + 10, at[2] + Math.cos(a) * d); w.yaw = at[3]; w.pitch = 15; });
    out.push(...out.splice(0, plays)); const top = costs.filter(c => c[1] > base * .08).slice(0, 4).map(([k, v]) => `${k.replace(/ \(.*/, '')} ${Math.round(v / base * 100)}%`);
    out.unshift(`ГЛАВНОЕ: ${top.join(', ') || 'ни одна деталь отдельно не тяжёлая'}`, '');
    out.push(...footer(at));
  } catch (e) { out.push(stop ? 'Остановлено' : 'Ошибка: ' + ((e as Error)?.message ?? e)); }
  finally { sums.on = null; void corePerf(); back(); renderer.shadowMap.needsUpdate = true; bench.on = false; document.body.classList.remove('benching'); }
  report(out);
}

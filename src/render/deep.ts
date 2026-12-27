// Полная проверка скорости в одиночном мире: тап по счётчику FPS — на месте, где стоит игрок, по очереди убирает каждую деталь кадра и смотрит, сколько времени
// она стоила (просил пользователь 2026-12-25: «полную проверку каждой детали»). Время — настоящее: после кадра ждём видеокарту (readPixels), экран с его 60 кадрами не мешает.
// ponytail: только по-русски — это инструмент для разработки, снимок шлют разработчику
import * as THREE from 'three';
import { $ } from '../client/text.ts';
import { me } from '../client/item/item.ts';
import { corePerf, world } from '../editor/edit.ts';
import { landLeft, made } from '../client/tiles.ts';
import { DECOR } from '../core/tally.ts';
import { MAXR, even, shown, bench, cam, dist, drawHand, gfx, grid, hand, pr, renderer, resize, scene, shadowFloor, sun } from './scene.ts';
import { built, chunkMeshes, matOf } from './chunks.ts';
import { compose } from './cull.ts';
import { lit } from './lit.ts';
import { jobStats } from './meshJobs.ts';
import * as mc from '../core/assets/mc.ts';
import { mobs } from './mobs.ts';
import { prof, sums } from './prof.ts';

const frame = () => new Promise<number>(r => requestAnimationFrame(r)), ms = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v))) + ' мс', gl = renderer.getContext(), px = new Uint8Array(4);
const count = { calls: 0, tris: 0 }, draw = () => { compose(); /* что прячет проверка — в общих сетках */ renderer.render(scene, cam); count.calls = renderer.info.render.calls; count.tris = renderer.info.render.triangles; if (hand.on) drawHand();  };
const mid = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1];
/** время кадра: всего и из него — работа процессора; before — перед каждым кадром */
function time(before?: () => void) {
  const all: number[] = [], own: number[] = [], one = () => { before?.(); const t = performance.now(); draw(); const c = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); all.push(performance.now() - t); own.push(c - t); };
  one(); one(); all.length = own.length = 0; const t0 = performance.now(); while (all.length < 3 || all.length < 40 && performance.now() - t0 < 450) one(); return { all: mid(all), own: mid(own) };
}
function parts(): [string, THREE.Object3D[]][] {
  const l = [...chunkMeshes.values()].flat(), known = new Set<THREE.Object3D>([...l, shadowFloor, grid, sun, sun.target]), mat = matOf, beasts = [...mobs.values()].map(v => v.obj), named = (n: string) => scene.children.filter(o => o.name === n); for (const o of [...beasts, ...named('sky'), ...named('clouds'), ...named('particles')]) known.add(o);
  const plain = l.filter(m => !m.userData.deco && !m.userData.twig);
  return [['Земля, камни, блоки листвы', plain.filter(m => !mat(m).transparent && !(mat(m).alphaTest > 0))], ['Блоки с вырезами: лианы, бока травы', plain.filter(m => !mat(m).transparent && mat(m).alphaTest > 0)], ['Трава, цветы, факелы', l.filter(m => m.userData.deco)], ['Веточки пышной листвы', l.filter(m => m.userData.twig)], ['Вода и стекло', plain.filter(m => mat(m).transparent)],
    ['Мобы', beasts], ['Небо, солнце, звёзды', named('sky')], ['Облака', named('clouds')], ['Частицы', named('particles')], ['Пол сцены и сетка', [shadowFloor, grid]], ['Предметы, рамки, надписи и прочее', scene.children.filter(o => !known.has(o) && !(o as THREE.Light).isLight)]];
}
function gpuName() { const e = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).replace(/^ANGLE \((.*)\)$/, '$1').slice(0, 60); }

/** обычная игра len мс: кадры и из чего они; move — что делает игрок в долю пути k */
const footer = (at: number[]) => { const heap = (performance as any).memory?.usedJSHeapSize;
  return ['', `${gpuName()} · ядер ${navigator.hardwareConcurrency} · память ${(navigator as any).deviceMemory ?? '?'} ГБ · экран ${gl.drawingBufferWidth}×${gl.drawingBufferHeight} · страница ${heap ? Math.round(heap / 1048576) + ' МБ' : '?'}`, `мобов ${mobs.size} · дальность ${dist()} · тени ${gfx.shadow} · листва ${gfx.leaves} · трава ${gfx.deco} · место ${at.slice(0, 3).map(Math.round)}`]; };
async function measure(out: string[], name: string, len: number, move?: (k: number) => void) {
  await corePerf(true); /* что ядро накопило до этого — не считать */ prof.clear(); sums.on = new Map(); const made0 = made.n, by0 = { ...made.by }, away0 = jobStats.away, t0 = performance.now(); let n = 0, ticks = 0, last = await frame(), worst = 0, seen = shown.n; const full0 = shown.full, lag0 = shown.lag, lags0 = shown.lags; const start = last, gaps: number[] = [];
  /** работа страницы по кадрам: чем занят каждый долгий */ const all = () => new Map([...[...sums.on!].map(([k, v]): [string, number] => [k, v.ms]), ['приём земли', made.put], ['приём сеток', jobStats.ms]]), long: [number, string][] = []; let was = all();
  for (;;) { move?.(Math.min(1, (performance.now() - t0) / len)); const now = await frame(); ticks++; if (shown.n === seen) { if (now - start >= len) break; continue; } seen = shown.n; n++; gaps.push(now - last); { const a = all(), gap = now - last; if (gap > 34) { const l = [...a].map(([k, v]): [string, number] => [k, v - (was.get(k) ?? 0)]).filter(e => e[1] >= 1).sort((p, q) => q[1] - p[1]), own = l.reduce((s, e) => s + e[1], 0); long.push([gap, [...l.slice(0, 4).map(([k, v]) => `${k} ${Math.round(v)}`), `ждала ${Math.round(Math.max(0, gap - own))}`].join(', ')]); } was = a; } worst = Math.max(worst, now - last); last = now; if (now - start >= len) break; }
  const s = sums.on, sec = (last - start) / 1000, js = [...s.values()].reduce((a, v) => a + v.ms, 0) / n, sh = sun.castShadow ? s.get('тени+кадр')?.n ?? 0 : 0; sums.on = null;
  out.push(`■ ${name}: ${(n / sec).toFixed(1)} FPS, кадр ${ms(mid(gaps))}, худший ${ms(worst)}`, `  тактов экрана ${(ticks / sec).toFixed(0)} в секунду, из них пропущено, потому что видеокарта занята, ${Math.round((shown.full - full0) / ticks * 100)}%; кадр готов через ${ms((shown.lag - lag0) / Math.max(1, shown.lags - lags0))}${even.step ? `; ровный шаг ${Math.round(1000 / even.step)} FPS` : ''}`, `  страница считает ${ms(js)} на кадр; тени перерисованы ${sh} из ${n} кадров; новых кусков земли ${made.n - made0}`,
    '  ' + [...s].sort((a, b) => b[1].ms - a[1].ms).filter(e => e[1].max >= 2).slice(0, 6).map(([k, v]) => `${k} ${ms(v.ms / n)} (до ${Math.round(v.max)})`).join(', '));
  if (long.length) out.push(`  кадров дольше 34 мс — ${long.length}; самые долгие, мс:`, ...long.sort((a, b) => b[0] - a[0]).slice(0, 3).map(([v, what]) => `    ${Math.round(v)}: ${what}`));
  { const g = mid(gaps); if (g > 16 && g < 17.4 && n / sec > 57 && n / sec < 62) out.push('  кадр ровно 1/60 секунды — похоже, экран работал на 60 Гц: игра могла бы и больше'); }
  const load = (deco: boolean) => Object.entries(made.by).map(([k, v]): [string, number] => [k, v - (by0[k] ?? 0)]).filter(e => e[0].startsWith(DECOR) === deco && e[1] > 0).sort((a, b) => b[1] - a[1]), line = (what: string, l: [string, number][], lines: number) => { const s = l.reduce((a, e) => a + e[1], 0); if (s > 0) out.push(`  ${what}: заняты ${Math.min(100, Math.round(s / 10 / sec / lines))}%; ` + l.map(([k, v]) => `${k.replace(DECOR, '')} ${Math.round(v / s * 100)}%`).join(', ')); }; // участок отчитывается, когда готов: часть работы могла начаться до замера
  line(`потоки земли (${made.lines || 1})`, [...load(false), ['сборка сеток', jobStats.away - away0] as [string, number]].filter(e => e[1] > 0), made.lines || 1); line('поток украшений', load(true), 1);
  const c = await corePerf(true); if (c.land.n) out.push(`  ядро: земля пришла и ушла ${c.land.n} раз по ${ms(c.land.ms / c.land.n)}, худший ${ms(c.land.max)}`); if (c.n) out.push(`  ядро занято ${Math.min(100, Math.round((c.ms + c.land.ms) / 10 / sec))}%`); if (c.n) out.push(`  ядро: тик ${ms(c.ms / c.n)}, худший ${ms(c.max)} (надо меньше 50); из них ` + Object.entries(c.by).sort((a, b) => b[1] - a[1]).filter(e => e[1] / c.n >= .3).map(([k, v]) => `${k} ${ms(v / c.n)}`).join(', '));
  const beasts = Object.entries(c.kinds ?? {}).sort((a, b) => b[1][1] - a[1][1]).slice(0, 6); if (beasts.length) out.push('  дороже всех мобы (за тик): ' + beasts.map(([k, [q, v]]) => `${(mc.NAMES as any)['entity.minecraft.' + k] || k} ×${Math.max(1, Math.round(q / c.n))} ${ms(v / c.n)}`).join(', '));
  return n / sec;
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
  for (const [name, f] of [['Поиграть самому, 30 секунд', runWalk], ['Полная, 1–2 минуты, сама', runDeep], ['Закрыть', () => { box.hidden = true; }]] as [string, () => void][]) { const e = document.createElement('button'); e.textContent = name; e.onclick = ev => { ev.stopPropagation(); f(); }; box.append(e); }
}
let roaming = false;
/** игрок играет как обычно, проверка только записывает (просил пользователь 2026-12-27: в полной управление отключено, а без касаний телефон снижает частоту экрана) */
async function runWalk() {
  const w = me.w; if (bench.on || roaming || !w) return; roaming = true; const box = $('bench'), out: string[] = [], LEN = 30000; let way = 0, x = w.x, z = w.z, sec = -1; box.classList.add('walk');
  try { await measure(out, 'Играешь сам', LEN, k => { way += Math.hypot(w.x - x, w.z - z); x = w.x; z = w.z; const s = Math.ceil(LEN / 1000 * (1 - k)); if (s !== sec) box.textContent = `Играй как обычно: ходи, смотри вокруг, ломай. Ещё ${sec = s} с`; }); out.push(`  пройдено ${Math.round(way)} блоков, чёткость ${Math.round(renderer.getPixelRatio() / MAXR * 100)}%`, ...footer([w.x, w.y, w.z])); }
  catch (e) { out.push('Ошибка: ' + ((e as Error)?.message ?? e)); } finally { sums.on = null; void corePerf(); roaming = false; }
  report(out);
}
let stop = false;
export async function runDeep() {
  const w = me.w; if (bench.on || !w) return; bench.on = true; stop = false; const box = $('bench'), out: string[] = [], costs: [string, number][] = [];
  document.body.classList.add('benching'); box.classList.remove('deep'); box.hidden = false; box.onclick = () => { stop = true; };
  let total = 1, step = 0; const say = async (what: string) => { if (stop) throw 0; box.textContent = `Проверка скорости: ${Math.min(99, Math.round(step++ / total * 100))}%\n▶ ${what}\nНе трогай экран, управление отключено. Тап сюда — остановить`; await frame(); await frame(); };
  const at = [w.x, w.y, w.z, w.yaw, w.pitch], fly = w.flying, back = () => { w.place(at[0], at[1], at[2]); w.yaw = at[3]; w.pitch = at[4]; w.flying = fly; };
  const play = async (name: string, len: number, move?: (k: number) => void) => { await say(name); return measure(out, name, len, move); };
  try {
    const list = parts().filter(p => p[1].some(o => o.visible)); total = list.length + 16; let base = 0; { const t = performance.now(); let n = -1, calm = 0; while (calm < 5 && performance.now() - t < 60000) { step = 0; await say(`Жду, пока появится вся земля: ещё ${landLeft()}`); await new Promise(r => setTimeout(r, 400)); calm = landLeft() || built.n !== n ? 0 : calm + 1; n = built.n; } } await corePerf(true);
    await play('Стоишь на месте', 4000); await play('Смотришь вокруг', 5000, k => { w.yaw = at[3] + 360 * k; }); const plays = out.length; back(); await frame();
    await say('Кадр целиком'); const first = time(), info = { ...count }; base = first.all;
    out.push(`■ Один кадр: ${ms(base)} — это не больше ${Math.round(1000 / base)} FPS. Процессор ${ms(first.own)}, остальное — видеокарта`, `  команд ${info.calls}, треугольников ${Math.round(info.tris / 1000)} тыс., кусков ${chunkMeshes.size} (не созданы ещё ${landLeft()})`);
    /** без этого — на сколько быстрее; рядом всегда свежий полный кадр: телефон греется и замедляется */
    const cost = async (name: string, off: () => void, on: () => void, more = '') => { await say(name); let q; try { off(); q = time(); } finally { on(); } const was = base; base = time().all; costs.push([name + more, (was + base) / 2 - q.all]); return q.all; };
    for (const [name] of list) { const objs = parts().find(p => p[0] === name)![1], seen = () => objs.filter(o => o.visible); let was: THREE.Object3D[] = [], c = 0, tr = 0; await cost(name, () => { was = seen(); draw(); c = count.calls; tr = count.tris; for (const o of was) o.visible = false; draw(); c -= count.calls; tr -= count.tris; }, () => { for (const o of was) o.visible = true; }); costs[costs.length - 1][0] += ` (команд ${c}, ${Math.round(tr / 1000)} тыс. треуг.)`; }
    if (hand.on) await cost('Рука', () => { hand.on = false; }, () => { hand.on = true; });
    if (lit.litOn.value) await cost('Свет и темнота', () => { lit.litOn.value = 0; }, () => { lit.litOn.value = 1; });
    if (lit.litN.value) { const n = lit.litN.value; await cost(`Свет от предметов и мобов (${n})`, () => { lit.litN.value = 0; }, () => { lit.litN.value = n; }); }
    if (sun.castShadow) await cost('Тени на земле', () => { sun.castShadow = false; }, () => { sun.castShadow = true; });
    { const f = scene.fog; if (f) await cost('Дымка вдали', () => { scene.fog = null; }, () => { scene.fog = f; }); }
    const sharp = async (k: number) => { let v = 0; await say(`Чёткость ${Math.round(k * 100)}%`); try { renderer.setPixelRatio(pr * k); resize(); v = time().all; } finally { renderer.setPixelRatio(pr); resize(); } return v; };
    const half = await sharp(.5), dot = await sharp(.05); base = time().all;
    let redraw = 0; if (sun.castShadow) { await say('Перерисовка теней'); redraw = time(() => { renderer.shadowMap.needsUpdate = true; }).all - base; renderer.shadowMap.needsUpdate = false; }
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

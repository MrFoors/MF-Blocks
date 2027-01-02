// Титры после победы над драконом (WinScreen): стихи, имена создателей, послесловие — поверх переливов портала Края. Тексты — только из файлов игры, у нас их нет.
// Пробел — быстрее, с Ctrl — ещё быстрее, стрелка вверх — назад, Esc — пропустить. На телефоне: держать палец — быстрее, крестик — пропустить
import * as mc from '../core/assets/mc.ts';
import { script } from './creditsText.ts';
import { stage } from './music.ts';
import { t } from './text.ts';
import { logo } from './titleArt.ts';
import { widthOf } from './ui/font.ts';
import { guiS } from './walk.ts';

/** переливы портала Края (rendertype_end_portal): небо и 15 слоёв звёзд — каждый своего цвета, повёрнут, уменьшен и едет со своей скоростью */
const TONES = [.022087, .098399, .110818, .011892, .095924, .089485, .027636, .101689, .100326, .046564, .109883, .114838, .064901, .117696, .097189, .063761, .086895, .123646, .084817, .111994, .16638, .097489, .15412, .091064, .106152, .131144, .195191, .097721, .110188, .187229, .133516, .138278, .148582, .070006, .243332, .235792, .196766, .142899, .214696, .047281, .315338, .32197, .204675, .39001, .302066];
async function stars(c: HTMLCanvasElement): Promise<((time: number) => void) | null> {
  const g = c.getContext('webgl', { alpha: false, antialias: false }); if (!g) return null; const pics = await Promise.all(['environment/end_sky', 'entity/end_portal/end_portal'].map(mc.picture)), p = g.createProgram()!;
  for (const [k, s] of [[g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}'], [g.FRAGMENT_SHADER, `precision highp float;varying vec2 v;uniform sampler2D sky,dots;uniform float time;uniform vec3 tone[15];
void main(){vec3 o=texture2D(sky,v).rgb*tone[0];for(int i=0;i<15;i++){float n=float(i+1),a=radians(mod((n*n*4321.+n*9.)*2.,360.)),s=(4.5-n/4.)*2.;vec2 u=vec2(cos(a)*v.x-sin(a)*v.y,sin(a)*v.x+cos(a)*v.y)*s+vec2(17./n,(2.+n/1.5)*time*1.5);o+=texture2D(dots,u*.5+.25).rgb*tone[i];}gl_FragColor=vec4(o,1.);}`]] as [number, string][]) { const h = g.createShader(k)!; g.shaderSource(h, s); g.compileShader(h); g.attachShader(p, h); }
  g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return null; g.useProgram(p); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); const a = g.getAttribLocation(p, 'a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
  pics.forEach((im, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, im); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST); g.uniform1i(g.getUniformLocation(p, i ? 'dots' : 'sky'), i); });
  g.uniform3fv(g.getUniformLocation(p, 'tone'), TONES); const time = g.getUniformLocation(p, 'time'); return now => { if (c.width !== c.clientWidth || c.height !== c.clientHeight) { c.width = c.clientWidth; c.height = c.clientHeight; g.viewport(0, 0, c.width, c.height); } g.uniform1f(time, now); g.drawArrays(g.TRIANGLES, 0, 3); };
}

/** показать титры; ответ — когда кончились или пропущены. Файлов нет (без сети) — сразу */
export async function credits(): Promise<void> {
  const file = async (n: string) => { const r = await mc.cfetch(mc.texUrl('').replace(/textures\/\.png$/, 'texts/' + n)); if (!r.ok) throw Error(n + ': ' + r.status); return r.text(); };
  const el = document.createElement('div'); el.id = 'endRoll'; el.innerHTML = `<canvas></canvas><i></i><div><img alt="MF-Blocks" src="${logo()}"></div><button aria-label="${t('close')}">✕</button>`; document.body.append(el);
  const box = el.querySelector('div')!, sky = el.querySelector('canvas')!, was = { ...stage }; let end = () => { }; const over = new Promise<void>(ok => { end = ok; }), ac = new AbortController(), on = { signal: ac.signal, capture: true }; let back = false, fast = false, run = true; const boost = new Set<string>();
  (el.querySelector('i') as HTMLElement).style.backgroundImage = `url("${mc.texUrl('misc/credits_vignette')}")`; stage.now = () => ['music.credits', 0, 0, true]; stage.volume = () => 1; stage.ready = () => true; el.querySelector('button')!.onclick = () => end();
  addEventListener('keydown', e => { e.preventDefault(); e.stopImmediatePropagation(); if (e.code === 'Escape') end(); else if (e.code === 'ArrowUp') back = true; else if (e.code === 'Space') fast = true; else if (/^Control/.test(e.code)) boost.add(e.code); }, on);
  addEventListener('keyup', e => { if (e.code === 'ArrowUp') back = false; else if (e.code === 'Space') fast = false; else boost.delete(e.code); }, on);
  let held = !!document.pointerLockElement; document.addEventListener('pointerlockchange', () => { if (held && !document.pointerLockElement) end(); held = !!document.pointerLockElement; }, on); // первый Esc браузер тратит на мышь
  el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') fast = true; }, on); for (const n of ['pointerup', 'pointercancel'] as const) addEventListener(n, () => { fast = false; }, on);
  try {
    const [poem, names, after, paint] = await Promise.all([file('end.txt'), file('credits.json').then(JSON.parse), file('postcredits.txt'), stars(sky).catch(() => null)]), lines = script(poem, names, after, t('pName'), widthOf), rows = new Map<number, HTMLElement>(), full = lines.length * 12;
    let y = 0, last = performance.now(), time = 0;
    const frame = (now: number) => {
      if (!run) return; const ticks = Math.min(5, (now - last) / 50), S = Math.min(guiS(), innerWidth / 264) /* строка — 256: на узком экране мельче */, H = innerHeight / S; last = now; time += ticks; y = Math.max(0, y + ticks * .5 * (fast ? 5 + boost.size * 15 : 1) * (back ? -1 : 1)); if (y > full + H * 2 + 24) return end();
      const top = H + 150, y1 = Math.min(y, top + (lines.length - 1) * 12 - (H / 2 - 6)), a = Math.max(0, Math.floor((y1 - top) / 12) - 1), b = Math.min(lines.length - 1, Math.ceil((y1 - top + H) / 12)); el.style.setProperty('--s', String(S)); box.style.top = (H + 50) * S + 'px'; box.style.transform = `translate(-50%,${-y1 * S}px)`; // последняя строка встаёт по середине
      for (const [i, r] of rows) if (i < a || i > b) { r.remove(); rows.delete(i); }
      for (let i = a; i <= b; i++) if (!rows.has(i) && lines[i].bits.length) { const r = document.createElement('p'); r.style.top = `calc(${100 + i * 12}px*var(--s))`; if (lines[i].mid) r.className = 'mid'; for (const q of lines[i].bits) { const s = document.createElement('span'); s.textContent = q.s; s.style.color = q.c; s.style.textShadow = `calc(1px*var(--s)) calc(1px*var(--s)) 0 ${'#' + q.c.slice(1).replace(/../g, v => (parseInt(v, 16) >> 2).toString(16).padStart(2, '0'))}`; if (q.k) s.className = 'rune'; r.append(s); } box.append(r); rows.set(i, r); }
      for (const s of box.querySelectorAll('.rune')) s.textContent = [...s.textContent!].map(() => 'ABCDEFGHJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 25)]).join(''); // §k: знаки той же ширины
      paint?.((time + 6000) % 24000 / 24000); requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame); await over;
  } catch (e) { mc.noteErr(e); } finally { run = false; ac.abort(); Object.assign(stage, was); stage.cut(true); el.remove(); sky.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext(); }
}

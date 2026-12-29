import * as THREE from 'three';
import { ANIMS } from '../core/assets/mc.ts';
import type { Mip } from '../core/assets/mips.ts';
import { animLayer, blend, live, turn } from './texarr.ts';

// ─── АНИМАЦИЯ ТЕКСТУР ────────────────────────────────────────────────────
// как SpriteContents.AnimationState в игре: 20 тиков в секунду; кадр держится свои тики и сменяется следующим по кругу;
// interpolate — между кадрами плавно (смесь текущего и следующего по доле прошедших тиков). Новый кадр — в текстуру модели
// (предметы, частицы); в кусках мира кадры лежат все сразу, меняется только номер (texarr.ts, seat)
let last = 0, acc = 0;
export function tickAnims(now: number) {
  if (!last) last = now;
  acc += Math.min(1000, now - last); last = now;
  let n = 0; while (acc >= 50) { acc -= 50; n++; }
  if (!n) return;
  for (const t of ANIMS) {
    const a = t.userData.anim; let moved = false;
    for (let k = 0; k < n; k++) if (++a.sub >= a.seq[a.at].t) { a.at = (a.at + 1) % a.seq.length; a.sub = 0; moved = true; }
    if (moved || a.interp || !a.shown) a.oldArr = a.oldTex = true; a.shown = true;
    // Кадр не на экране — не считаем и не пишем: появится — получит текущий. В кусках мира — по видимым клеткам (cull.ts); сама картинка (фонари, предметы) — пока прошлую запись кто-то забирает:
    // three.js пишет её в видеокарту, только когда рисует (onUpdate)
    if (!t.onUpdate) { a.took = true; (t as any).onUpdate = () => { a.took = true; }; }
    if (a.oldArr && turn(t)) a.oldArr = false; // кадры уже в видеокарте
    const arr = a.oldArr && live.has(t), tex = a.oldTex && a.took; if (!arr && !tex) continue;
    const cur: Mip[] = a.frames.get(a.seq[a.at].i);
    let lv = cur;
    if (a.interp) { // плавный переход: смесь с кадром, который будет следующим
      lv = blend(t, cur, a.frames.get(a.seq[(a.at + 1) % a.seq.length].i), a.sub / a.seq[a.at].t) as Mip[];
    }
    if (tex) { (t as any).image.data.set(lv[0].data); t.mipmaps = lv as any; t.needsUpdate = true; a.took = a.oldTex = false; }
    if (arr) { animLayer(t, lv); a.oldArr = false; }
  }
}

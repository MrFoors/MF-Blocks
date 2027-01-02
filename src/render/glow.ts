// Динамический свет: предмет в руках, вещи на земле и в рамках, мобы с ношей, всё горящее. Не блоки света, а список ближних источников для шейдера (lit.ts):
// светят оттуда, где нарисованы, поэтому едут плавно и ничего не пересчитывают. На мобов и растения не влияет — это только картинка
// ponytail: стены не загораживают; грань, повёрнутая от источника, темнее — этого хватает, пока он не за тонкой стеной в соседней комнате. Мешает — считать клетки вокруг источника
import * as THREE from 'three';
import { coatGlow, itemGlow } from '../core/world/itemGlow.ts';
import { fluidOf } from '../core/world/fluid.ts';
import { world } from '../editor/edit.ts';
import { held, me, offHeld } from '../client/item/item.ts';
import { DIR } from '../core/world/entities.ts';
import { drops, ents, takeTo } from './ents.ts';
import { lit, SOURCES } from './lit.ts';
import { mobs } from './mobs.ts';
import { shining } from './texarr.ts';
import { cam, frameHooks, gfx } from './scene.ts';

type Src = { p: THREE.Vector3, /** сколько светит и сколько уже видно */ w: number, cur: number, seen: number };
const all = new Map<string, Src>(); let live: Src[] = [], turn = 0, last = 0, frames: [string, number[], number][] = [], framesAt = -1e9;
const wet = (p: THREE.Vector3, up = 0) => fluidOf(world.at(Math.round(p.x), Math.round(p.y + up), Math.round(p.z)))?.t === 'water';
function put(k: string, p: THREE.Vector3, up: number, w: number) { if (!(w > 0)) return; let s = all.get(k); if (!s) all.set(k, s = { p: new THREE.Vector3(), w, cur: 0, seen: 0 }); s.p.copy(p); s.p.y += up; s.w = w; s.seen = turn; }
/** для замера: свои источники вместо настоящих */
export const glow = { test: null as THREE.Vector3[] | null, count: () => live.length };

function collect(now: number) {
  if (glow.test) { glow.test.forEach((p, i) => put('t' + i, p, 0, 14)); return; }
  const w = me.w, at = takeTo.f?.();
  if (w && at) { const water = w.eyeInWater(); put('me', at, .3, w.fire > 0 ? 15 : Math.max(itemGlow(held(), water), itemGlow(offHeld(), water))); }
  for (const [id, d] of drops) if (d.item) { const p = d.o.position, fly = d.item === 'minecraft:fire_charge' && d.dir; put('i' + id, p, .3, fly ? 15 : itemGlow(d.item, wet(p, .2))); }
  for (const [id, v] of mobs) { const p = v.obj.position, g = v.act & 2 && v.flame ? 15 : v.coat && coatGlow(v.coat, false) + coatGlow(v.coat, true) ? coatGlow(v.coat, wet(p, .5)) : 0; /* воду ищем, только если есть чему светить */ put('m' + id, p, v.baby ? .5 : 1, g); }
  if (now - framesAt > 500) { framesAt = now; frames = []; for (const e of ents.values()) if (e.item) { const d = DIR[e.facing], g = itemGlow(e.item, wet(new THREE.Vector3(...e.pos))); if (g) frames.push(['f' + e.id, e.pos.map((c, i) => c - d[i] * .4), g]); } }
  for (const [k, p, g] of frames) put(k, V.set(p[0], p[1], p[2]), 0, g);
}
const V = new THREE.Vector3();
/** шар вокруг всех источников: дальше него свет от них не достаёт */
function ball() { const b = lit.litBall.value; if (!live.length) { b.w = 0; return; } V.set(0, 0, 0); for (const s of live) V.addScaledVector(s.p, 1 / live.length); let r = 0; for (const s of live) r = Math.max(r, s.p.distanceTo(V) + s.cur); b.set(V.x, V.y, V.z, r * r); }
frameHooks.push(Object.assign(now => {
  const dt = Math.min(100, now - last) / 1000; last = now;
  if (!lit.litOn.value || gfx.glow === false && !glow.test) { if (all.size) { all.clear(); live = []; } lit.litN.value = 0; shining(false); return false; }
  turn++; collect(now); for (const s of all.values()) if (s.seen !== turn) s.w = 0; // исчез (подобрали, погас) — тает на месте
  const near = [...all.values()].filter(s => s.w).sort((a, b) => score(b) - score(a)).slice(0, SOURCES), want = new Set(near); let busy = false;
  for (const s of near) if (!live.includes(s) && live.length < SOURCES) live.push(s); // мест нет — ждёт, пока дальний погаснет
  for (const s of live) { const to = want.has(s) ? s.w : 0; if (s.cur !== to) { busy = true; s.cur = s.cur < to ? Math.min(to, s.cur + dt * 60) : Math.max(to, s.cur - dt * 60); } }
  live = live.filter(s => s.cur > 0 || want.has(s)); for (const [k, s] of all) if (!s.w && !s.cur) all.delete(k);
  live.forEach((s, i) => lit.litSrc.value[i].set(s.p.x, s.p.y, s.p.z, s.cur / 15)); lit.litN.value = live.length; ball(); shining(live.length > 0); return busy;
}, { tag: 'свет предметов' }));
/** кто нужнее: ярче и ближе; кто уже светит — чуть важнее, чтобы два равных не мигали по очереди */
const score = (s: Src) => s.w - s.p.distanceTo(cam.position) + (s.cur ? 1 : 0);

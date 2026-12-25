// Полёт на элитрах (Walker.glide, core/player/physics.ts) — против записи игры: сцена glide.json, стойки для брони на элитрах (у них та же LivingEntity.travelFallFlying)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Walker } from '../src/core/player/physics.ts';

const read = (p: string) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8')), rec = 'data/game/26.3/scenes/glide.json', off = { fwd: 0, side: 0, jump: false, sprint: false };
const fly = (a: number[]) => { const w = new Walker(() => null); w.floor = false; w.wings = () => true; w.mayfly = false; w.place(a[2] - .5, a[3] - .5, a[4] - .5); [w.yaw, w.pitch, w.vx, w.vy, w.vz] = a.slice(5); w.gliding = true; return w; };
test('траектории — как в игре, до миллионных', { skip: !existsSync(new URL('../' + rec, import.meta.url)) && 'нет записи' }, () => {
  const sc = read('tests/scenes/glide.json').actions as any[][], r = read(rec), n = r.ents.length, starts = sc.filter(a => a[1] === 'glide'), boost = sc.find(a => a[1] === 'boost')!, life = +r.spawns.flat().find((s: any[]) => s[1] === 'firework_rocket')[8].split(':')[1];
  const ids = [...new Set<number>(r.ents.flat().filter((e: any[]) => e[1] === 'armor_stand').map((e: any[]) => e[0]))].sort((a, b) => a - b); assert.equal(ids.length, starts.length);
  starts.forEach((a, i) => { const w = fly(a); let far = 0; for (let t = a[0] - 1; t < n; t++) { if (i === boost[2] && t === boost[0] - 1) w.boosts.push({ left: life, first: true, end: () => { } }); if (Math.abs(w.vx) < .003) w.vx = 0; if (Math.abs(w.vz) < .003) w.vz = 0; /* у стойки мелочь гасится по осям, у игрока — вместе */ w.tick(off); const e = r.ents[t].find((e: any[]) => e[0] === ids[i]); if (!e) break; far = Math.max(far, Math.hypot(w.x + .5 - e[2], w.y + .5 - e[3], w.z + .5 - e[4])); } assert.ok(far < 1e-5, `полёт ${i}: ${far}`); });
});
test('раскрыть прыжком в воздухе, сложить на земле; износ раз в 20 тиков; без элитр — нет', () => {
  const w = new Walker((x, y, z) => y === 0 ? [[x - .5, -.5, z - .5, x + .5, .5, z + .5]] : null); w.mayfly = false; w.place(0, 30, 0); let worn = 0; w.onWear = () => worn++;
  const jump = () => { w.tick({ ...off, jump: true }); w.tick(off); }; jump(); assert.equal(w.gliding, false); w.wings = () => true; jump(); assert.equal(w.gliding, true); assert.equal(w.height(), .6);
  for (let i = 0; i < 37; i++) w.tick(off); assert.equal(worn, 1); w.tick(off); w.tick(off); assert.equal(worn, 2); for (let i = 0; i < 1500 && w.gliding; i++) w.tick(off); w.tick(off); assert.equal(w.onGround, true); assert.equal(w.gliding, false);
});

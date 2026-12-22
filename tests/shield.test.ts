// Щит (Core.strike): стрела точно в лоб принята при любом повороте (косинус чуть больше 1 не ломает угол), сзади — ранит, сбоку до 90° — принята; неуязвимый — ничего. Ровно 180° — причуда игры: тот же NaN, закрыт
import test from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';

test('щит: спереди принимает, сзади нет', () => {
  const sent: any[] = [], core = new Core({ boxes: () => null, full: () => true, variants: () => new Map(), random: () => .5 }, m => { if (m.t === 'hit') sent.push(m); });
  const hit = (yaw: number, from: number, inv = false) => { sent.length = 0; core.handle({ t: 'player', box: [-.3, 100, -.3, .3, 101.8, .3], guard: { inv, eye: 1.62, shield: yaw } }); core.stop();
    const r = -from * Math.PI / 180; (core as any).strike('arrow', 3, { x: Math.sin(r), z: Math.cos(r) }, {}); return sent[0]?.blocked; };
  for (let y = -180; y < 180; y += 1) { assert.equal(hit(y, y), true, 'в лоб ' + y); assert.equal(hit(y, y + 89), true, 'сбоку ' + y); assert.equal(hit(y, y + 91), false, 'чуть сзади ' + y); assert.equal(hit(y, y + 179), false, 'в спину ' + y); }
  assert.equal(hit(0, 0, true), undefined, 'в творческом — ничего');
});

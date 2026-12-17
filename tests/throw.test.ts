// Проверка: npm test — бросок игрока в пустом мире: снаряд падает на пол редактора (ниже мира блока нет) — снежок разбивается,
// стрела втыкается; ядро не падает (баг #351: попадание в пол без блока ломало тик).
import assert from 'node:assert/strict';
import { Core } from '../src/server/core.ts';
import { collisionOf } from '../src/core/world/collision.ts';

const core = new Core({ boxes: s => collisionOf(s) ?? null, full: () => true, variants: () => new Map(), random: () => .5 }, () => {});
const at = { pos: [.5, 0, .5], eye: 1.62, yaw: 0, pitch: 60, move: [0, 0, 0], onGround: true };
core.handle({ t: 'throw', what: 'snowball', ...at });
core.handle({ t: 'throw', what: 'bow', ...at, held: 20 });
assert.doesNotThrow(() => core.tick(40));
const left = core.sim.filter(e => !e.removed);
assert.equal(left.filter(e => e.kind === 'bottle').length, 0, 'снежок разбился о пол');
const arrow = left.find(e => e.kind === 'arrow') as any;
assert.ok(arrow?.inGround, 'стрела воткнулась в пол');
assert.ok(Math.abs(arrow.y - .05) < 1e-6, 'стрела — на 0.05 над полом');
console.log('ok — бросок и лук: пол редактора');

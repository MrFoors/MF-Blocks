// Наездники (Mobs.mount, ride, getDown): как часто появляются, едут вместе, слезают, переживают сохранение. Ход — сцены mob-jockey-*
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../src/core/world/world.ts';
import { Core } from '../src/server/core.ts';
import { makeEnv } from '../src/server/env.ts';

const make = () => { const w = new World(); for (let x = -16; x < 16; x++) for (let z = -16; z < 16; z++) w.set(`${x},0,${z}`, 'minecraft:stone'); const sent: any[] = [], c = new Core(makeEnv(() => undefined, () => [], () => new Map()), m => sent.push(m)); c.handle({ t: 'load', world: w.dump(), bes: [] } as any); c.stop(); return { c, sent }; };
const mobs = (c: Core) => c.sim.filter(e => e.kind === 'mob' && !e.removed) as any[], step = (c: Core, n: number) => { for (let i = 0; i < n; i++) { c.tick(1); c.stop(); } };

test('паук со скелетом — примерно каждый сотый, маленький зомби на курице — редко, страйдер с седоком — чаще', () => {
  const { c } = make(), n: Record<string, number> = {}; for (let i = 0; i < 6000; i++) { const t = ['spider', 'zombie', 'strider'][i % 3]; c.mobs.hatch(t, [.5, 1, .5], 0, true); if (mobs(c).some(e => e.aboard !== undefined)) n[t] = (n[t] ?? 0) + 1; for (const e of mobs(c)) { const v = mobs(c).find(o => o.id === e.aboard); if (e.aboard !== undefined) assert.ok(v?.crew.includes(e.id)); } for (const e of c.sim) e.removed = true; c.sim.length = 0; }
  assert.ok(n.spider > 6 && n.spider < 45, `паук ${n.spider}`); assert.ok(n.zombie > 0 && n.zombie < 30, `зомби ${n.zombie}`); assert.ok(n.strider > 170 && n.strider < 350, `страйдер ${n.strider}`);
});
test('седок — на спине; того не стало — слез и живёт дальше; седок погиб — тот свободен', () => {
  const { c } = make(), v = c.mobs.spawn('chicken', .5, 1, .5, 0) as any, e = c.mobs.spawn('zombie', .5, 1, .5, 0) as any; c.mobs.setAge(e, -1); v.jockey = true; c.mobs.mount(e, v); step(c, 20); assert.ok(Math.abs(e.y - v.y - .5125) < 1e-6, `${e.y - v.y}`); assert.ok(c.mobs.pack(e)[14] & 1 << 25);
  c.mobs.remove(v); step(c, 5); assert.equal(e.aboard, undefined); assert.ok(e.onGround && !e.removed); assert.ok(!(c.mobs.pack(e)[14] & 1 << 25));
  const s = c.mobs.spawn('spider', 5.5, 1, .5, 0) as any, k = c.mobs.spawn('skeleton', 5.5, 1, .5, 0) as any; c.mobs.mount(k, s); step(c, 6); assert.ok(c.mobs.brain(s).driven); c.mobs.remove(k); step(c, 6); assert.equal(s.crew, undefined); assert.ok(!c.mobs.brain(s).driven);
});
test('сохранили и открыли — всё ещё верхом', () => {
  const { c, sent } = make(), v = c.mobs.spawn('spider', .5, 1, .5, 0) as any, e = c.mobs.spawn('skeleton', .5, 1, .5, 0) as any; c.mobs.mount(e, v); step(c, 5); c.handle({ t: 'liveDump' } as any); const live = JSON.parse(JSON.stringify(sent.filter(m => m.t === 'live').at(-1).live));
  const { c: d } = make(); d.handle({ t: 'load', world: c.world.dump(), bes: [], live } as any); d.stop(); step(d, 10); const l = mobs(d), k = l.find(e => e.type === 'skeleton'), s = l.find(e => e.type === 'spider'); assert.equal(k.aboard, s.id); assert.ok(Math.abs(k.y - s.y - .065) < 1e-6, `${k.y - s.y}`);
});
test('появившиеся монстры — с бронёй и оружием (код однажды оказался в комментарии)', () => {
  const { c } = make(); let worn = 0, tool = 0; c.handle({ t: 'player', box: [9, 1, 9, 9.6, 2.8, 9.6], guard: { diff: 3 } } as any); c.stop(); for (let i = 0; i < 1500; i++) { const e = c.mobs.hatch('zombie', [.5, 1, .5], 0, true) as any; if (e.worn?.some(Boolean)) worn++; if (e.tool) tool++; for (const q of [...c.sim]) if (q.kind === 'mob') c.mobs.remove(q); } assert.ok(worn > 0 && tool > 0, `броня ${worn}, оружие ${tool}`);
});

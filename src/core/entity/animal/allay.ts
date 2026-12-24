// Тихоня (Allay, AllayAi): ум с памятью. Летает; дали предмет — ищет такие же вокруг и приносит тому, кто дал, а услышала нотный блок — 30 секунд носит к нему.
// Танцует у проигрывателя (block/entity/jukebox.ts), тогда от осколка аметиста раздваивается. Что держит — grip, что собрала — pack.
// ponytail: слух свой, без шерсти между ней и нотным блоком, — перевести на world/vibrations.ts, когда хранитель попадёт в main
import { f32, type Ent } from '../base.ts';
import type { Item } from '../items.ts';
import type { Kind, Mob } from '../mob.ts';
import { maxStack } from '../../world/containers.ts';
import { same } from '../../world/block/entity/box.ts';
import { mcos, msin } from '../../mth.ts';
import { state, type Brain } from '../ai/brain.ts';
import { air, glide } from '../ai/goal/fly.ts';
import { gate, lasting, mindOf, nothing, onCell, onEnt, once, type Act, type Plan, type Sensor, type Spot } from '../ai/mind.ts';
import { hurt, idleSensor, living } from '../ai/sensor.ts';
import { countdown, glance, panic } from '../ai/behavior/animal.ts';
import { follow, lookOut } from '../ai/behavior/look.ts';
import { swim, walkOut } from '../ai/behavior/walk.ts';
import { born, think } from '../monster/hoglin.ts';

const FLY = f32(.1), D = f32(Math.PI / 180), DANCE = 64;
const PITCHES = [.5625, .625, .75, .9375, 1, 1, 1.125, 1.25, 1.5, 1.875, 2, 2.25, 2.5, 3, 3.75, 4];
type Note = { at: number[], far: number, t: number };
const S = state(() => ({ /** танцует; у какого проигрывателя */ party: false, disc: null as number[] | null, /** нота: услышана, летит к ней — сколько тиков осталось */ heard: null as Note | null, wave: null as Note | null, left: 0, /** последняя рана */ blow: null as { at: number, who: number | null } | null }));
/** клетка, где глаза, — ею слышит */
const ear = (b: Brain) => [b.e.x, b.e.y + b.eye, b.e.z].map(Math.floor), apart = (a: number[], c: number[]) => (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2 + (a[2] - c[2]) ** 2;
const itemOf = (i: Ent) => (i as Ent & { item: Item }).item, potion = (i: Item) => JSON.stringify((i.components as Record<string, unknown> | undefined)?.['minecraft:potion_contents'] ?? null);
/** wantsToPickUp: такой же предмет (зелье — то же) и есть место */
function wants(e: Mob, it: Item) { const p = e.pack?.[0]; return !!e.grip && it.id === e.grip.id && potion(it) === potion(e.grip) && (!p || same(p, it) && p.count < maxStack(p.id)); }

/** куда нести: к любимому нотному блоку, а нет его — к тому, кто дал предмет (не дальше 64) */
function goal(b: Brain): Spot | null {
  const m = mindOf(b), n = m.get('noteAt'), { env } = b, c = b.cell();
  if (n) { if (Math.max(...n.map((v, i) => Math.abs(v - c[i]))) <= 1024 && env.get(n[0], n[1], n[2])?.startsWith('minecraft:note_block') && m.has('noteCd')) return onCell([n[0], n[1] + 1, n[2]]); m.forget('noteAt'); }
  const p = m.has('liked') && !env.taped() ? env.player() : null; return p && b.far(p) < 4096 ? onEnt(b, p) : null; // игрока записи игра по номеру не находит
}
/** GoToWantedItem */
const fetch = (b: Brain) => once(b, ['item'], (_t, m) => {
  const i = m.get('item')!; if (m.has('grabCd') || !(b.far(i) < 1024) || !b.e.grip) return false; m.set('look', onEnt(b, i)); m.set('walk', { to: onEnt(b, i, false), speed: 1.75, near: 0 }); return true;
});
/** GoAndGiveItemsToTarget: подлетела — бросает по одному */
function bring(b: Brain): Act {
  const { e, env } = b, can = () => !!e.pack?.length && !!goal(b);
  return lasting(b, [], {
    min: 20, can, keep: can, start: () => { const to = goal(b), m = mindOf(b); if (to) { m.set('look', to); m.set('walk', { to, speed: 2.25, near: 3 }); } },
    tick: t => {
      const p = goal(b)?.at(), m = mindOf(b), s = e.pack?.[0]; if (!p || !s || !(Math.sqrt((p[0] - e.x) ** 2 + (p[1] - e.y - b.eye) ** 2 + (p[2] - e.z) ** 2) < 3)) return;
      const v = [p[0] - e.x, p[1] + 1 - e.y, p[2] - e.z], l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), k = l < f32(1e-5) ? 0 : 1, { Slot: _, ...it } = s;
      if (--s.count <= 0) e.pack = undefined; env.toss({ ...it, count: 1 }, [e.x, e.y + b.eye - f32(.2), e.z], 10, v.map((q, i) => k && q / l * f32(i === 1 ? .3 : .2)) as [number, number, number]);
      if (t % 7 === 0 && m.lvl.double() < .9) env.sound(e, 'entity.allay.throw', 1, PITCHES[m.lvl.int(16)]); m.set('grabCd', 60);
    },
  });
}
/** StayCloseToTarget: дальше 16 — догоняет */
const stay = (b: Brain) => once(b, [], (_t, m) => { const to = goal(b); if (!to || m.has('item')) return false; const p = to.at(); if ((p[0] - b.e.x) ** 2 + (p[1] - b.e.y) ** 2 + (p[2] - b.e.z) ** 2 < 256) return false; m.set('look', to); m.set('walk', { to, speed: 2.25, near: 4 }); return true; });
/** RandomStroll.fly: по воздуху, больше туда, куда смотрит */
const roam = (b: Brain) => once(b, ['!walk'], (_t, m) => { const { e } = b, a = f32(-e.head * D), c = mcos(f32(e.pitch * D)), p = air(b, { x: f32(msin(a) * c), z: f32(mcos(a) * c), h: 10, v: 7, up: -2 }); m.set('walk', p && { to: onCell(p), speed: 1, near: 0 }); return true; });
/** NearestItemSensor: ближний нужный предмет на виду — до 32 блоков */
const finds = (b: Brain): Sensor => ({ rate: 20, run: () => mindOf(b).set('item', b.env.loose(b.e, 32, 16, true).sort((p, q) => b.far(p) - b.far(q)).find(i => wants(b.e, itemOf(i)) && b.far(i) < 1024 && b.see(i))) });
const plan = (b: Brain): Plan => ({
  sensors: [living(b), idleSensor(), hurt(b, () => S(b).blow), finds(b)], needs: {}, day: [[0, 'idle']], first: [['idle', []]],
  acts: [
    ['core', [[0, swim(b, () => b.e.water > 0 || b.e.lava > 0)], [1, panic(b, 2.5)], [2, lookOut(b)], [3, walkOut(b)], [4, countdown(b, 'noteCd')], [5, countdown(b, 'grabCd')]]],
    ['idle', [[0, fetch(b)], [1, bring(b)], [2, stay(b)], [3, glance(b, 6, [30, 60], () => true)], [4, gate(b, [], [[roam(b), 2], [follow(b, 1, 3), 2], [nothing(b, 30, 60), 1]])]]],
  ],
});
const stop = (b: Brain) => { const s = S(b); s.party = false; s.disc = null; };
/** hearNoteblock: любит один блок — тот, что услышала первым, пока не забудет */
function hear(b: Brain, at: number[]) { const m = mindOf(b), n = m.get('noteAt'); if (!n) m.set('noteAt', at); else if (apart(n, at)) return; m.set('noteCd', 600); }

export const allay: Kind = {
  w: f32(.35), h: f32(.6), eye: f32(.36), hp: 20, speed: FLY, trek: 48, quiet: 80, vol: f32(.4), xp: 0, loot: [], swims: true, noFall: true, aloof: true, drifts: true, glides: 'steered', nav: 'fly',
  goals: () => {}, value: () => 0, begin: born(plan), think: b => { think(b).choose(); }, steer: b => glide(b, 20, FLY, FLY), tread: () => {},
  live: (w, e, b) => { // Mob.aiStep: подбирает; Allay.aiStep: лечится, танец, отдых после раздвоения
    if (e.hp > 0 && e.grip && !mindOf(b).has('grabCd')) for (const i of w.env.loose(e, 1, 1)) { const it = itemOf(i); if (i.removed || !wants(e, it)) continue; const p = e.pack?.[0], n = Math.min(it.count, maxStack(it.id) - (p?.count ?? 0)), one = { ...it }; w.env.grab(e, i, n); if (p) p.count += n; else e.pack = [{ Slot: 0, ...one, count: n }]; w.changed.add(e); }
    const s = S(b), d = s.disc; if (e.hp > 0 && e.tickCount % 10 === 0) e.hp = Math.min(20, e.hp + 1);
    if (s.party && e.tickCount % 20 === 0 && !(d && (d[0] + .5 - e.x) ** 2 + (d[1] + .5 - e.y) ** 2 + (d[2] + .5 - e.z) ** 2 < 100 && w.env.get(d[0], d[1], d[2])?.startsWith('minecraft:jukebox'))) stop(b);
    if (e.life! > 0) e.life!--;
  },
  tick: (_w, _e, b) => { // VibrationSystem.Ticker: ближайшая нота прошлых тиков летит по тику на блок
    const s = S(b); if (!s.wave && s.heard && s.heard.t < b.env.time()) { s.wave = s.heard; s.heard = null; s.left = Math.floor(s.wave.far); } if (s.wave && --s.left <= 0) { hear(b, s.wave.at); s.wave = null; }
    if (b.panicking) s.party = false;
  },
  tune: (_e, b, at, what) => { // нота — до 16 блоков, проигрыватель — до 10
    const s = S(b), d = apart(ear(b), at); if (what !== 'note') { if (d > 100) return; if (what === 'play') { if (!s.party) { s.disc = at; s.party = !b.panicking; } } else if (!s.disc || !apart(s.disc, at)) stop(b); return; }
    const n = mindOf(b)?.get('noteAt'), far = f32(Math.sqrt((at[0] + .5 - b.e.x) ** 2 + (at[1] + .5 - b.e.y - b.eye) ** 2 + (at[2] + .5 - b.e.z) ** 2)), t = b.env.time(); if (d > 256 || s.wave || n && apart(n, at)) return;
    if (!s.heard || s.heard.t === t && far < s.heard.far) s.heard = { at, far, t };
  },
  use: (w, e, item, b, it) => {
    const none = !item || item === 'air', m = mindOf(b), { env } = w, say = (ev: string) => env.sound(e, ev, 2, 1);
    if (S(b).party && item === 'amethyst_shard' && !e.life) { const c = w.born('allay', e.x, e.y, e.z); c.rot = c.head; c.life = e.life = 6000; env.hearts(e, 3); say('block.amethyst_block.chime'); return 'fed'; }
    if (!e.grip && !none) { e.grip = { ...(it ?? { id: 'minecraft:' + item }), count: 1 }; say('entity.allay.item_given'); m?.set('liked', true); return 'fed'; }
    if (!e.grip || !none) return null; const p = env.player(), had = e.grip; e.grip = undefined; say('entity.allay.item_taken'); b.swings++; m?.forget('liked');
    for (const { Slot: _, ...q } of e.pack ?? []) { env.toss(q, [e.x, e.y + b.eye - f32(.3), e.z], 10, [0, 0, 0]); } e.pack = undefined; if (p && !b.env.taped()) env.toss(had, [p.x, p.y + .2, p.z], 0, [0, 0, 0]); return 'sit'; // предмет — сразу в руки игроку
  },
  hurt: (_e, by, b, harm) => { if ((by.player || by.by === -1) && mindOf(b)?.has('liked')) return false; const ok = harm(); if (ok) S(b).blow = { at: b.env.time(), who: by.player ? -1 : by.by ?? null }; return ok; },
  dies: (w, e) => { for (const q of [...e.pack ?? [], ...e.grip ? [e.grip] : []]) { const { Slot: _, ...it } = q as Item & { Slot?: number }; w.env.toss(it, [e.x, e.y, e.z], 10); } e.pack = e.grip = undefined; },
  sound: (e, _b, what) => 'allay.' + (what === 'ambient' ? e.grip ? 'ambient_with_item' : 'ambient_without_item' : what), coat: e => e.grip ? JSON.stringify({ id: e.grip.id, ...(e.grip.components ? { components: e.grip.components } : {}) }) : '', act: (_e, b) => S(b).party ? DANCE : 0,
};

// Компас, возвратный компас, часы (CompassItem, LodestoneTracker): стрелка — render/item/needle.ts. Компас показывает на точку появления мира,
// привязанный к магнетиту — на него (сломали — крутится), возвратный — где игрок умер в последний раз, часы — где солнце
// ponytail: в редакторе (не в «Прогулке») стрелка стоит; у чужих компасов на земле и в рамках — тоже
import { sunAngle } from '../../core/world/day.ts';
import { bare, type It } from '../../core/player/inventory.ts';
import { ck } from '../../core/world/world.ts';
import { world } from '../../editor/edit.ts';
import { icon } from '../../render/icons.ts';
import { Wobbler, bearing, facing, frameOf, model, needles } from '../../render/item/needle.ts';
import { dayTime } from '../day.ts';
import { tapDone } from '../feats.ts';
import { give, own, pinv, toBar, usedNow } from '../inv.ts';
import { sound } from '../sound.ts';
import { DIM, store } from '../state.ts';
import { spawnAt } from '../tiles.ts';
import { me, type Item } from './item.ts';

const TRACK = 'minecraft:lodestone_tracker', NEEDLE = /^(compass|recovery_compass|clock)(?![a-z_])/, IMGS = ['compass', 'recovery_compass', 'clock'].flatMap(n => [`img[data-n="${n}"]`, `img[data-n^="${n}#"]`]).join();
/** у обычного, привязанного и возвратного — свои качания, как в игре */
const sway = { compass: new Wobbler(.8), stone: new Wobbler(.8), recovery_compass: new Wobbler(.8) }, lost = new Wobbler(.8), day = new Wobbler(.9); let live = false, buried = false;
const died = (): any[] | null => { try { return JSON.parse(store.get('mfb-death') || 'null'); } catch { return null; } };
/** клетка, на которую показывает (координаты сцены): x, z */
function aim(n: string): number[] | null {
  if (n === 'recovery_compass') { const d = died(); return d && (d[3] ?? 'overworld') === DIM ? [d[0], d[2]] : null; } const at = /#@(.*)$/.exec(n); if (at) { const c = at[1].split(','); return c.length > 2 && (c[3] ?? 'overworld') === DIM ? [+c[0], +c[2]] : null; }
  if (!world.endless) return me.spawn(); if (DIM !== 'overworld') return null; /* в Незере стрелка блуждает */ const p = spawnAt(); return [p[0], p[1]];
}
needles.now = n => {
  if (!live || !NEEDLE.test(n) || !me.w) return undefined; if (n === 'clock') return model(n, frameOf(day.turn, 64));
  const kind = n.startsWith('rec') ? 'recovery_compass' : 'compass', to = aim(n), dx = to && to[0] - me.w.x, dz = to && to[1] - me.w.z; return model(kind, frameOf(to && dx! ** 2 + dz! ** 2 > 1e-5 ? bearing(dx!, dz!) + sway[n.includes('#@') ? 'stone' : kind].turn : lost.turn, 32));
};
/** сколько иконок было в прошлый раз */ let shown = 0;
/** все видимые иконки — на нужный кадр */
function show() {
  shown = 0;  for (const im of document.querySelectorAll<HTMLImageElement>(IMGS)) { shown++; const n = im.dataset.n!, m = needles.now(n), f = m ?? ''; if ((im.dataset.f ?? '') === f) continue; im.dataset.f = f; icon(m ? n.split('#')[0] + '>' + m : n).then((u: string) => { if (u && im.dataset.n === n && im.dataset.f === f) im.src = u; }); }
}
/** магнетита на месте нет — привязка теряет цель (LodestoneTracker.tick) */
function check() {
  let gone = false; for (const it of pinv.items) { const t = it && (it.components as any)?.[TRACK], p = t?.target?.pos; if (!p || t.tracked === false || (t.target.dimension ?? 'minecraft:overworld') !== 'minecraft:' + DIM || world.endless && !world.chunks.has(ck(p[0] >> 6, p[2] >> 6))) continue; if (!world.get(p.join())?.startsWith('minecraft:lodestone')) { (it.components as any)[TRACK] = { tracked: true } /* цели больше нет */; gone = true; } }
  if (gone) toBar();
}
let n = 0;
export const compass: Item = {
  block: (h, s) => {
    if (!s.startsWith('minecraft:lodestone')) return false; const it = pinv.items[pinv.selected]; if (!it || bare(it.id) !== 'compass') return false; const pos = h.key!.split(',').map(Number), one: NonNullable<It> = { ...it, count: 1, components: { ...it.components as object, [TRACK]: { target: { pos, dimension: 'minecraft:' + DIM }, tracked: true } } };
    sound('item.lodestone_compass.lock', 1, 1, pos); tapDone(it, h.key!); usedNow(); if (own.survival && it.count === 1) pinv.items[pinv.selected] = one; else { if (own.survival) pinv.shrink(pinv.selected, 1); give(one); } toBar(); return true;
  },
  once: true,
  tick: () => {
    const w = me.w!; live = true; for (const k in sway) sway[k as 'stone'].tick(facing(w.yaw)); lost.tick(Math.random()); day.tick(DIM === 'overworld' ? sunAngle(dayTime()) / 360 : Math.random()); n++; if (shown || n % 5 === 0) show(); if (n % 20 === 0) check(); // нет на экране ни компаса, ни часов — ищем их раз в четверть секунды, а не каждый тик
    if (w.life?.dead) { if (!buried) store.set('mfb-death', JSON.stringify([...[w.x, w.y, w.z].map(Math.round), DIM])); buried = true; } else buried = false;
  },
  leave: () => { live = false; show(); },
};

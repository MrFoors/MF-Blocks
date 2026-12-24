// Лама (Llama) и лама торговца (TraderLlama): приручается верхом, но управлять нельзя; носит сундук (3 места за каждую силу) и ковёр; обидели или рядом дикий волк — плюёт.
// ponytail: поводков нет — каравана тоже; лама торговца сама не исчезает (торговца пока нет)
import { box, f32 } from '../base.ts';
import { drop, shaky, tone, type Kind, type Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';
import { DYES } from '../../world/gen/items.ts';
import { state } from '../ai/brain.ts';
import { breed, followParent, tempt } from '../ai/goal/animal.ts';
import { ranged } from '../ai/goal/attack.ts';
import { idle, watch } from '../ai/goal/look.ts';
import { float, panic, stroll } from '../ai/goal/move.ts';
import { avenge, prey } from '../ai/goal/target.ts';
import { crazy, feed, full, genHp, heal, mad, parent, S as horseS, steed, traits } from './horse.ts';

const S = state(() => ({ /** плюнула — обида прошла */ spat: false })), HAY = /^hay_block$/, FEED = { wheat: [2, 10, 3], hay_block: [10, 90, 6] }, SKINS = ['creamy', 'white', 'brown', 'gray'], carpet = (item: string) => { const c = /^(\w+)_carpet$/.exec(item)?.[1]; return c && DYES[c + '_dye'] ? c : undefined; };
const might = (e: Mob) => e.might ?? 1;

export const llama: Kind = {
  ...steed, tread: undefined, fell: (e, w) => { const n = Math.floor((e.fall + 1e-6 - 6) * .5); if (n > 0 && e.hp > 0) { if (e.rider) w.env.riderFell(n); w.hurt(e, n, { fall: true }); } },
  w: f32(.9), h: f32(1.87), eye: f32(1.7765), baby: [f32(f32(.9) * .5), f32(f32(1.87) * .5), f32(f32(1.7765) * .5)], seat: 1.37, seatBack: .3, speed: f32(.175), leap: .5, trek: 40, loot: [drop('leather', 0, 2)],
  goals: b => {
    const s = S(b), trader = b.e.type === 'trader_llama';
    float(b); crazy(b, 1, 1.2, 30); ranged(b, 3, 1.25, 40, 20); panic(b, 1.2, undefined, undefined, 3); breed(b, 4, 1, o => parent(b.e) && parent(o), undefined, trader ? /^trader_llama$/ : /^(trader_)?llama$/); tempt(b, 5, 1.25, HAY);
    followParent(b, 6, 1); stroll(b, 7, .7); watch(b, 8, 6); idle(b, 9); if (trader) panic(b, 2);
    avenge(b, 1, false, undefined, undefined, () => s.spat && !(s.spat = false)); prey(b, 2, /^wolf$/, false, 8, undefined, o => !o.tame, 4);
    if (trader) { prey(b, 2, /^(zombie|husk|drowned|zombie_villager)$/); prey(b, 2, /^(vindicator|pillager)$/); }
  },
  throws: (w, e, t, b) => { w.env.lob(e, t, 'llama_spit'); w.env.sound(e, 'entity.llama.spit', 1, shaky(b.rnd)); S(b).spat = true; },
  use: (w, e, item, b) => {
    if (e.rider) return null; const color = carpet(item);
    if (item === 'shears' && e.barding) { w.env.drop(e, 1.37, e.barding + '_carpet', 1); e.barding = undefined; w.env.sound(e, 'item.llama_carpet.unequip', 1, 1); return 'shear'; }
    if (item in FEED) return feed(w, e, b, item, FEED, HAY, 30) ? 'fed' : null; if (item && !e.tame) { mad(w, e, b); return 'sit'; }
    if (item === 'chest' && !e.pack) { e.pack = []; w.env.sound(e, 'entity.llama.chest', 1, shaky(b.rnd)); return 'fed'; }
    if (e.age < 0) return null; if (color && !e.barding) { e.barding = color; w.env.sound(e, 'entity.llama.swag', 1, 1); b.rnd.double(); return 'fed'; }
    return 'ride';
  },
  live: (_w, e, b) => { if (e.hp > 0 && b.rnd.int(900) === 0) heal(e, 1); },
  hurt: (_e, _by, b, harm) => { const ok = harm(); if (ok) b.rnd.int(3); return ok; },
  dies: (w, e) => { if (e.barding) w.env.drop(e, 0, e.barding + '_carpet', 1); e.barding = undefined; steed.dies!(w, e); },
  hatch: (w, e) => { const R = w.env.random, int = (n: number) => Math.floor(R() * n); e.might = 1 + int(R() < .04 ? 5 : 3); e.skin = SKINS[int(4)]; e.full = e.hp = genHp(int); },
  child: (_w, a, o, r) => { const t = traits(a, o, r); let n = r.int(Math.max(might(a), might(o))) + 1; if (r.float() < f32(.03)) n++; return { ...t, might: Math.min(5, n), skin: (r.int(2) ? a : o).skin }; },
  voice: 'llama', maxHp: full,
};
export const trader_llama: Kind = { ...llama };

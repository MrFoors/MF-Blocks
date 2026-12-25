// Кристалл Края (EndCrystal): стоит и лечит дракона, от любого удара взрывается силой 6 (от взрыва — просто пропадает). Не живой: тика и ума нет.
// У нас он среди мобов — так его уже умеют бить, показывать и сохранять
import type { Kind, Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';

export const end_crystal: Kind = {
  w: 2, h: 2, eye: 1.7, hp: 1, quiet: 1e9, mute: true, loot: [], xp: 0, speed: 0, swims: false, noFall: true, silent: true, aloof: true, fireproof: true, ghostly: true, airy: true, thing: true, goals: () => {},
  begin: (w: Mobs, e: Mob) => { const at = [Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)]; if (w.env.bout?.(e) && !w.env.get(at[0], at[1], at[2])) w.env.set(at[0], at[1], at[2], 'minecraft:fire[age=0,east=false,north=false,south=false,up=false,west=false]'); return true; },
  hurt: (e, by, b) => { // hurtServer: дракону — неуязвим; луч держат кристаллы возрождения — тоже (mem.safe)
    if (e.removed || e.mem?.safe || (by.by ?? -1) >= 0 && b.env.find(by.by!)?.type === 'ender_dragon') return false; b.env.remove(e);
    if (!by.blast) b.env.explode(e, 6); const hosts = b.env.kin(e, 400, 400, /^ender_dragon$/); const bout = b.env.bout?.(e); if (bout) bout.broke(e, !!by.player); else for (const d of hosts) b.env.gemGone(d, e, !!by.player); return true;
  },
  /** «луч куда:подставка» */ coat: e => `${e.mem?.beam?.join(',') ?? ''}:${e.mem?.bare ? 0 : 1}`,
};

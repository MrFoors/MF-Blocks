// Жители в набеге: бегут к колоколу и звонят, прячутся по домам, победили — праздник с фейерверками, герою — подарки (RingBell, SetRaidStatus, LocateHidingPlace, SetHiddenState, CelebrateVillagersSurvivedRaid, GiveGiftToHero)
import { DYES } from '../../../world/gen/items.ts';
import { shuffled } from '../../../worldgen/trees.ts';
import { f32, type Ent } from '../../base.ts';
import type { Brain } from '../brain.ts';
import { lasting, mindOf, onCell, onEnt, once, within, type Act } from '../mind.ts';
import { kind } from './look.ts';
import { folk } from './trade.ts';

const now = (b: Brain) => b.env.raids.near(b.cell()), apart = (a: number[], c: number[]) => (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2 + (a[2] - c[2]) ** 2;
export const raidOn = (b: Brain) => now(b)?.status === 'on', raidWon = (b: Brain) => now(b)?.status === 'won';
/** ReactToBell: колокол — прячется; в набеге у него и так свои дела */
export const react = (b: Brain) => once(b, ['heard'], (_t, m) => { if (!now(b)) m.begin('hide'); return true; });
/** SetRaidStatus: рядом набег — готовится, волна пришла — спасается */
export const alarm = (b: Brain) => once(b, [], (_t, m) => { if (m.lvl.int(20) !== 0) return false; const r = now(b); if (r) m.begin(m.base = r.wave > 0 && !(r.alive === 0 && r.cool > 0) ? 'raid' : 'pre_raid'); return true; });
/** ResetRaidStatus: набега нет или он проигран — как обычно */
export const allClear = (b: Brain) => once(b, [], (t, m) => { if (m.lvl.int(20) !== 0) return false; const r = now(b); if (!r || r.status === 'lost') { m.base = 'idle'; m.schedule(t); } return true; });
export const ringBell = (b: Brain) => once(b, ['meeting'], (_t, m) => { if (m.lvl.float() <= f32(.95)) return false; const c = m.get('meeting')!; if (apart(c, b.cell()) < 9) b.env.chime(c); return true; });
/** hasNoBlocksAbove */
const clear = (b: Brain, c: number[]) => b.env.sky(c[0], c[1], c[2]) && b.env.roof(c[0], c[2]) <= b.e.y;
/** MoveToSkySeeingSpot: из-под крыши — туда, где видно небо */
export const toSky = (b: Brain, speed: number) => once(b, ['!walk'], (_t, m) => {
  const c = b.cell(), r = b.rnd; if (b.env.sky(c[0], c[1], c[2])) return false;
  for (let i = 0; i < 10; i++) { const p = [c[0] + r.int(20) - 10, c[1] + r.int(6) - 3, c[2] + r.int(20) - 10]; if (clear(b, p)) { m.set('walk', { to: onCell(p), speed: f32(speed), near: 0 }); break; } } return true;
});
/** LocateHidingPlace: кровать под боком, любая в far блоках или своя */
export const hideIn = (b: Brain, far: number, speed: number, near: number) => once(b, ['!walk'], (_t, m) => {
  const c = b.cell(), pl = b.env.places, by = pl.within(c, near + 1, 'home')[0], p = by && within(b, by, near) ? by : shuffled(pl.within(c, far, 'home'), b.rnd)[0] ?? m.get('home'); if (!p) return true;
  m.forget('path', 'look', 'breed', 'mate'); m.set('hide', p); if (!within(b, p, near)) m.set('walk', { to: onCell(p), speed: f32(speed), near }); return true;
});
/** SetHiddenState: спрятался — сидит 15 секунд; за 15 секунд не добежал — бросает */
export function hidden(b: Brain, sec: number, near: number): Act {
  let n = 0; return once(b, ['hide', 'heard'], (t, m) => { if (n <= sec * 20 && m.get('heard')! + 300 > t) { if (apart(m.get('hide')!, b.cell()) < near * near) n++; } else { m.forget('heard', 'hide'); m.schedule(t); n = 0; } return true; });
}
export function celebrate(b: Brain): Act {
  const { env, rnd: r } = b, paint = Object.values(DYES); let raid: ReturnType<typeof now>;
  return lasting(b, [], {
    min: 600, max: 600, can: () => { raid = now(b); return raid?.status === 'won' && clear(b, b.cell()); }, keep: () => !!raid && raid.status !== 'stop', stop: t => { raid = undefined; mindOf(b).schedule(t); },
    tick: () => { if (r.int(100) === 0) env.say(b.e, 'entity.villager.celebrate'); if (r.int(200) === 0 && clear(b, b.cell())) { const c = paint[r.int(16)][1], n = r.int(3); env.rocket(b.e, { 'minecraft:fireworks': { flight_duration: n, explosions: [{ shape: 'burst', colors: [c] }] } }); } },
  });
}

/** подарки герою (loot_table/gameplay/hero_of_the_village): поровну из списка; лучнику — чаще простые стрелы */
const TIPS = ['swiftness', 'slowness', 'strength', 'healing', 'harming', 'leaping', 'regeneration', 'fire_resistance', 'water_breathing', 'invisibility', 'night_vision', 'weakness', 'poison'];
const GIFTS: Record<string, string> = {
  armorer: 'chainmail_helmet chainmail_chestplate chainmail_leggings chainmail_boots', butcher: 'cooked_rabbit cooked_chicken cooked_porkchop cooked_beef cooked_mutton', cartographer: 'map paper', cleric: 'redstone lapis_lazuli', farmer: 'bread pumpkin_pie cookie', fisherman: 'cod salmon',
  leatherworker: 'leather', librarian: 'book', mason: 'clay', shepherd: Object.keys(DYES).map(d => d.replace('_dye', '_wool')).join(' '), toolsmith: 'stone_pickaxe stone_axe stone_hoe stone_shovel', weaponsmith: 'stone_axe golden_axe iron_axe' };
export function giftOf(job: string, baby: boolean, int: (n: number) => number): { id: string, count: number, components?: unknown } | null {
  const it = (id: string, components?: unknown) => ({ id: 'minecraft:' + id, count: 1, ...(components ? { components } : {}) }); if (baby) return it('poppy');
  if (job === 'fletcher') { const n = int(39); if (n < 26) return it('arrow'); return int(2) ? it('tipped_arrow', { 'minecraft:potion_contents': { potion: 'minecraft:' + TIPS[n - 26] } }) : null; }
  const l = (GIFTS[job] ?? 'wheat_seeds').split(' '); return it(l[int(l.length)]);
}
/** GiveGiftToHero: раз в полминуты — шесть минут бросает герою подарок с пяти блоков */
export function gift(b: Brain): Act {
  let wait = 600, from = 0, done = false; const { e, env } = b, hero = (): Ent | undefined => env.heroic() ? mindOf(b).get('seen')?.first(kind('player')) : undefined;
  return lasting(b, [], {
    min: 100, max: 100, can: () => { if (!hero()) return false; if (wait > 0) { wait--; return false; } return true; }, keep: () => !done && !!hero(),
    start: t => { done = false; from = t; const m = mindOf(b), p = hero()!; m.set('mate', p); m.set('look', onEnt(b, p)); },
    tick: t => {
      const p = env.player(), m = mindOf(b); if (!p) return; m.set('look', onEnt(b, p)); if (apart(b.cell(), [p.x, p.y, p.z].map(Math.floor)) >= 25) { m.set('walk', { to: onEnt(b, p, false), speed: .5, near: 5 }); return; } if (t - from <= 20) return; done = true;
      const it = giftOf(folk(e).job, e.age < 0, n => m.lvl.int(n)); if (!it) return; const v = [p.x - e.x, p.y - e.y, p.z - e.z], l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); env.toss(it, [e.x, e.y + b.eye - f32(.3), e.z], 10, v.map(q => l < 1e-5 ? 0 : q / l * f32(.3)) as [number, number, number]);
    },
    stop: () => { const m = mindOf(b); wait = 600 + m.lvl.int(6001); m.forget('mate', 'walk', 'look'); },
  });
}

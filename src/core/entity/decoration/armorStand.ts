// Стойка для брони (ArmorStand): держит шлем, нагрудник, поножи, ботинки. Живая, но без ума: падает и тонет, её не сдвинуть. Ломается с двух быстрых ударов (первый — качнулась),
// от стрелы, трезубца и шара — сразу, от взрыва — без стойки (вещи выпадают), в огне горит. У нас она среди мобов (thing), как подушка.
// ponytail: руки, маленькая, невидимая и свои позы (в игре — только командой) — нет; щепок при поломке не видно
import { equipSlot } from '../../player/inventory.ts';
import { boxesNear, f32, box } from '../base.ts';
import type { Brain } from '../ai/brain.ts';
import type { Kind, Mob } from '../mob.ts';
import type { Mobs } from '../mobs.ts';

type It = { id: string, count: number, components?: unknown };
/** ботинки, поножи, нагрудник, шлем */
export const wornOf = (e: Mob) => e.worn ??= [null, null, null, null];
/** куда нажали (getClickedSlot): y — от ног стойки; −1 — там пусто */
const spotAt = (l: (It | null)[], y: number) => y >= .1 && y < .55 && l[0] ? 0 : y >= .9 && y < 1.6 && l[2] ? 2 : y >= .4 && y < 1.2 && l[1] ? 1 : y >= 1.6 && l[3] ? 3 : -1;
/** нажали: надеть, снять или поменять (interact, swapItem). Ответ — что теперь в руке; undefined — ничего не вышло */
export function dress(w: Mobs, e: Mob, it: It | undefined, y: number): It | null | undefined {
  const l = wornOf(e), i = it ? equipSlot(it.id) - 36 : spotAt(l, y); if (i < 0 || i > 3) return undefined; const was = l[i], put = (v: It | null) => { l[i] = v; w.changed.add(e); if (v) w.env.noise('equip', [e.x, e.y, e.z], e); };
  if (it && !was && w.env.rich()) { put({ ...it, count: 1 }); return it; }
  if (!it || it.count <= 1) { put(it ?? null); return was; }
  if (was) return undefined; put({ ...it, count: 1 }); return { ...it, count: it.count - 1 };
}
/** ArmorStandItem.useOn: стоит в середине клетки, повёрнута к игроку с шагом 45°; занято блоком или кем угодно — null */
export function stand(w: Mobs, x: number, y: number, z: number, yaw: number): Mob | null {
  const { get, minY, list } = w.env, b = [x - .25, y, z - .25, x + .25, y + f32(1.975), z + .25], cross = (q: number[]) => [0, 1, 2].every(i => q[i] < b[i + 3] && q[i + 3] > b[i]), p = w.env.player();
  if (boxesNear(get, minY, b, [0, 0, 0]).some(cross) || list.some(e => !e.removed && cross(box(e))) || p && cross(box(p))) return null;
  const e = w.spawn('armor_stand', x, y, z, Math.floor(((((yaw - 180 + 180) % 360 + 360) % 360) - 180 + 22.5) / 45) * 45)!; w.env.sound(e, 'entity.armor_stand.place', .75, .8); return e;
}
function fall(e: Mob, env: Brain['env'], own: boolean, gear = true) { // brokenByPlayer, brokenByAnything
  const [x, y, z] = [e.x, e.y, e.z].map(Math.floor); if (own) env.pop(x, y, z, { id: 'minecraft:armor_stand', count: 1, ...(e.name ? { components: { 'minecraft:custom_name': e.name } } : {}) });
  env.sound(e, 'entity.armor_stand.break', 1, 1); if (gear) for (const it of wornOf(e)) if (it) env.pop(x, y + 1, z, it); e.worn = undefined; env.remove(e); env.noise('entity_die', [e.x, e.y, e.z], e);
}
export const armor_stand: Kind = {
  w: .5, h: f32(1.975), eye: f32(1.7775), hp: 20, quiet: 1e9, mute: true, loot: [], xp: 0, speed: 0, swims: false, noFall: true, aloof: true, thing: true, rooted: () => true, still: () => true, turn: b => { b.e.head = b.e.rot = b.e.yaw; }, goals: () => {},
  hurt: (e, by, b, _harm, dmg) => {
    if (e.removed) return false; const env = b.env, burn = (d: number) => { const h = f32(e.hp - d); if (h <= .5) fall(e, env, false); else { e.hp = h; env.noise('entity_damage', [e.x, e.y, e.z], e); } };
    if (by.blast) { fall(e, env, false); return false; }
    if (by.fire === 'in') { if (e.fire! > 0) burn(f32(.15)); else e.fire = 100; return false; }
    if (by.fire === 'on') { if (e.hp > .5) burn(4); return false; }
    const kills = by.shot && !by.bullet && !by.magic && dmg > 0; if (!kills && (!by.player || by.shot)) return false;
    if (!kills && env.rich()) { fall(e, env, false, false); return true; }
    const now = env.time(), last = e.mem?.hit ?? -100; if (now - last > 5 && !kills) { e.mem = { ...e.mem, hit: now }; b.swings++; env.sound(e, 'entity.armor_stand.hit', .3, 1); env.noise('entity_damage', [e.x, e.y, e.z], e); return true; }
    fall(e, env, true); return true;
  },
  zapped: () => true, coat: e => e.worn?.some(Boolean) ? JSON.stringify(e.worn) : '',
};

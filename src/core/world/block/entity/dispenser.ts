// Раздатчик и выбрасыватель (DispenserBlock, DropperBlock, DispenseItemBehavior): что делают с предметом, когда сработали
import { hurt } from '../../../player/gear.ts';
import { maxStack, unpackItems } from '../../containers.ts';
import { brewIn } from '../../potion.ts';
import { solid } from '../../fluid.ts';
import { bothHalves, parse, toolUse } from '../../blocks.ts';
import { FLAG, info } from '../../game.ts';
import { golemReady, witherReady } from '../pattern.ts';
import { equipSlot } from '../../../player/inventory.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { D, OPP, base, same, type Item, type Part } from './box.ts';

const SHOT = /^(wind_charge|fire_charge|firework_rocket|experience_bottle|((spectral|tipped)_)?arrow|snowball|egg|blue_egg|brown_egg|splash_potion|lingering_potion)$/; // ProjectileDispenseBehavior
const FISH = /^(cod|salmon|tropical_fish|pufferfish|axolotl|tadpole)_bucket$/, WORN = /^saddle$|_(horse_armor|nautilus_armor|carpet|harness)$|^wolf_armor$/, AIR = /^(cave_|void_)?air$/;
/** что раздатчик делает с мобами и огнём — даёт ядро; x, y, z — клетка перед ним; ответ — вышло ли */
export type Hands = {
  /** огниво: серный куб с TNT, огонь, костёр, свеча, TNT */ light: (x: number, y: number, z: number) => boolean,
  /** надеть на моба, стойку или игрока */ wear: (x: number, y: number, z: number, it: Item) => boolean,
  /** яйцо призыва; up — раздатчик смотрит вверх */ hatch: (x: number, y: number, z: number, type: string, it: Item, up: boolean) => boolean,
  /** моб из ведра */ pour: (x: number, y: number, z: number, type: string, it: Item) => void,
  stand: (x: number, y: number, z: number, yaw: number, it: Item) => void, chest: (x: number, y: number, z: number) => boolean, shear: (x: number, y: number, z: number) => boolean, brush: (x: number, y: number, z: number) => boolean,
  /** никто не мешает поставить блок (isUnobstructed) */ clear: (x: number, y: number, z: number) => boolean, /** тыква или череп: поставить — и собрать голема */ head: (x: number, y: number, z: number, s: string) => void, /** мирная сложность */ calm: () => boolean, sound: (x: number, y: number, z: number, ev: string) => void,
};
/** getRandomSlot: случайный непустой слот (каждый следующий непустой — с шансом 1/n); в сверке — лента ['slot'] из записи игры */
function pick(r: BlockEntities, p: Part) { const rnd = r.env.lootRnd?.(p.x, p.y, p.z, 'slot'); let slot = -1, odds = 1; for (let i = 0; i < 9; i++) if (r.read(p, i) && (rnd ? rnd.int(odds++) : Math.floor(r.env.random() * odds++)) === 0) slot = i; return slot; }
/** insertItem: в пустой или такой же слот; не влезло — остаток выпадет */
function insert(r: BlockEntities, p: Part, it: Item) {
  let n = it.count;
  for (let i = 0; i < 9 && n > 0; i++) { const cur = r.read(p, i); if (cur && !same(cur, it)) continue; const t = Math.min(n, Math.min(99, maxStack(it.id)) - (cur?.count || 0)); if (t <= 0) continue; if (!cur) { r.write(p, i, { ...it, count: t }); r.notify(p); } else r.write(p, i, { ...cur, count: cur.count + t }); n -= t; }
  return n > 0 ? { ...it, count: n } : null;
}
/** тик сработавшего раздатчика или выбрасывателя (через 4 тика после сигнала) */
export function dispense(r: BlockEntities, p: Part, s: string) {
  const { env } = r, { x, y, z } = p, say = (ev: string, pitch: number) => env.sound?.(x, y, z, 'block.dispenser.' + ev, pitch), slot = pick(r, p); if (slot < 0) return void say('fail', 1.2); // пусто — щелчок
  const st = r.read(p, slot)!, facing = parse(s).props.facing || 'north', d = D[facing] || D.north, [fx, fy, fz] = [x + d[0], y + d[1], z + d[2]], less: Item = { ...st, count: st.count - 1 }; let rest: Item | null;
  if (p.block === 'dropper') { // контейнер перед ним — переложить один; нет — выбросить
    const into = r.containerAt(fx, fy, fz);
    if (into) rest = r.addStack({ parts: [p], size: 9 }, into, { id: st.id, count: 1, components: st.components }, OPP[facing]) ? st : less; else { rest = less; env.spawnItem(x, y, z, d, { ...st, count: 1 }); env.shot?.(x, y, z, d); say('dispense', 1); }
  } else { rest = behave(r, p, st, less, fx, fy, fz, d); env.shot?.(x, y, z, d); const fly = SHOT.test(base(st.id)), fail = rest === st; if (base(st.id) === 'firework_rocket') env.sound?.(x, y, z, 'entity.firework_rocket.shoot', 1.2); else say(fly ? 'launch' : fail ? 'fail' : 'dispense', fly || fail ? 1.2 : 1); }
  r.write(p, slot, rest); r.notify(p); // setItem → setChanged
}
/** DispenseItemBehavior: что останется в слоте; less — без одного; x, y, z — клетка перед раздатчиком */
function behave(r: BlockEntities, me: Part, st: Item, less: Item, x: number, y: number, z: number, d: number[]): Item | null {
  const { env } = r, id = base(st.id), front = env.get(x, y, z), f = front ? parse(front) : null, fn = f ? base(f.name) : undefined, fluidHere = fn === 'water' || fn === 'lava', full = f?.props.level === '0';
  const drop = () => { env.spawnItem(me.x, me.y, me.z, d, { ...st, count: 1 }); return less; }; // DefaultDispenseItemBehavior: выбросить один
  const swap = (to: string, components?: unknown): Item => { const it: Item = { id: 'minecraft:' + to, count: 1, ...(components ? { components } : {}) }; if (less.count <= 0) return it; const left = insert(r, me, it); if (left) env.spawnItem(me.x, me.y, me.z, d, left); return less; }; // consumeWithRemainder
  if (/(^|_)(minecart|boat|raft)$/.test(id) && env.spawnCart?.(me.x, me.y, me.z, d, id)) return less;
  if (SHOT.test(id) && env.spawnXp) { env.spawnXp(me.x, me.y, me.z, d, id, st.components); return less; }
  if (id === 'tnt') { if (env.cube?.(x, y, z, id)) return less; if (env.spawnTnt?.(x, y, z) === false) return st; return less; } // подожжённый TNT в клетке перед раздатчиком
  const H = env.hands, at = (a: number, b: number, c: number) => env.get(a, b, c), empty = !front || AIR.test(fn!), school = FISH.test(id);
  if (id === 'water_bucket' || id === 'lava_bucket' || school) { // BucketItem.emptyContents: в воздух, в текучую жидкость; вода — в блок, что берёт воду
    const fluid = id === 'lava_bucket' ? 'lava' : 'water', src = `minecraft:${fluid}[level=0]`;
    if (!front || fluidHere && !full) env.place(x, y, z, src); else if (fn === fluid) { /* там уже такой источник — вылилось «в него» */ }
    else if (fluid === 'water' && f!.props.waterlogged === 'false') env.place(x, y, z, front.replace('waterlogged=false', 'waterlogged=true'));
    else if (!solid(front) && !fluidHere) { env.destroy?.(x, y, z); env.place(x, y, z, src); } // canBeReplaced(жидкость): трава, цветы… — destroyBlock(pos, true): ломается с добычей, потом жидкость
    else return drop(); if (school) H?.pour(x, y, z, id.slice(0, -7), st); return swap('bucket');
  }
  if (id === 'bucket') { // BucketPickup: источник жидкости — в воздух; блок с водой — без воды
    if (fluidHere && full) { env.place(x, y, z, null); return swap(fn + '_bucket'); } if (f?.props.waterlogged === 'true') { env.place(x, y, z, front!.replace('waterlogged=true', 'waterlogged=false')); return swap('water_bucket'); }
    if (fn === 'powder_snow') { env.place(x, y, z, null); return swap('powder_snow_bucket'); } return drop();
  }
  if (id === 'powder_snow_bucket') { if (!empty) return drop(); env.place(x, y, z, 'minecraft:powder_snow'); H?.sound(x, y, z, 'item.bucket.empty_powder_snow'); return swap('bucket'); }
  if (id === 'sulfur_cube_bucket' && H) { H.pour(x, y, z, 'sulfur_cube', st); return swap('bucket'); } // без воды — выливается всегда
  if (id === 'shears') return env.harvest?.(x, y, z, id) || H?.shear(x, y, z) ? hurt(st, 1) : st; // ShearsDispenseItemBehavior: соты, поводок, шерсть; не вышло — ножницы остаются
  if (id === 'glass_bottle') { if (env.harvest?.(x, y, z, id)) return swap('honey_bottle'); if (fn === 'water' || f?.props.waterlogged === 'true') return swap('potion', { 'minecraft:potion_contents': { potion: 'minecraft:water' } }); return drop(); }
  if (id === 'potion') { if (brewIn(st.components).id !== 'water' || !/^(dirt|coarse_dirt|rooted_dirt)$/.test(fn ?? '')) return drop(); env.place(x, y, z, 'minecraft:mud'); return swap('glass_bottle'); } // вода на землю — грязь
  if (id === 'bone_meal') return env.bonemeal(x, y, z) ? less : st; // не выросло — мука остаётся
  if (!H) return drop();
  if (id === 'flint_and_steel') return H.light(x, y, z) ? hurt(st, 1) : st; // изнашивается и впустую — как в игре
  if (id === 'brush') return H.brush(x, y, z) ? hurt(st, 16) : st;
  if (id === 'armor_stand') { H.stand(x, y, z, d[2] > 0 ? 0 : d[0] < 0 ? 90 : d[2] < 0 ? 180 : -90, st); return less; }
  if (id === 'chest') return H.chest(x, y, z) ? less : drop();
  if (id.endsWith('_spawn_egg')) return H.hatch(x, y, z, id.slice(0, -10), st, d[1] > 0) ? less : st;
  if (id === 'honeycomb') { const to = toolUse(id, front ?? undefined, undefined, 'up'); if (!to) return drop(); for (const [k, s] of bothHalves(at, x, y, z, to)) { const [a, b, c] = k.split(',').map(Number); if (at(a, b, c) !== s) env.place(a, b, c, s); } H.sound(x, y, z, 'item.honeycomb.wax_on'); return less; }
  if (id === 'glowstone') { if (fn !== 'respawn_anchor') return drop(); const n = +f!.props.charges; if (n === 4) return st; env.place(x, y, z, front!.replace(/charges=\d/, 'charges=' + (n + 1))); H.sound(x, y, z, 'block.respawn_anchor.charge'); return less; }
  if (/(^|_)shulker_box$/.test(id)) { // ShulkerBoxDispenseBehavior: ставит; под клеткой пусто — крышкой от раздатчика, иначе вверх; не встал — остаётся
    if (front && !((info(front)?.flags ?? 0) & FLAG.replaceable) || !H.clear(x, y, z)) return st; const under = at(x, y - 1, z), face = !under || AIR.test(base(parse(under).name)) ? Object.keys(D).find(k => D[k].every((v, i) => v === d[i]))! : 'up';
    env.place(x, y, z, `minecraft:${id}[facing=${face}]`); const Items = unpackItems(st.components); if (Items?.length) env.setData(`${x},${y},${z}`, { Items } as never); return less;
  }
  const head = id === 'wither_skeleton_skull', golem = id === 'carved_pumpkin'; // череп и тыква: блоком, если фигура ждёт голову, иначе — на голову
  if (head && empty && !H.calm() && y >= (env.min?.() ?? 0) + 2 && witherReady(at, x, y, z)) { H.head(x, y, z, `minecraft:${id}[powered=false,rotation=${d[1] || d[2] > 0 ? 0 : d[0] < 0 ? 4 : d[2] < 0 ? 8 : 12}]`); return less; }
  if (golem && empty && golemReady(at, x, y, z)) { H.head(x, y, z, `minecraft:${id}[facing=north]`); return less; }
  if (equipSlot(st.id) >= 36 || WORN.test(id)) return H.wear(x, y, z, st) ? less : head || golem ? st : drop(); // EquipmentDispenseItemBehavior
  return env.cube?.(x, y, z, id) ? less : drop(); // SulfurCubeBlockDispenseItemBehavior: блок — серному кубу в клетке
}

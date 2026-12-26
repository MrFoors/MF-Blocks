// Раздатчик и выбрасыватель (DispenserBlock, DropperBlock, DispenseItemBehavior): что делают с предметом, когда сработали
import { parse } from '../../blocks.ts';
import { hurt } from '../../../player/gear.ts';
import { maxStack } from '../../containers.ts';
import { brewIn } from '../../potion.ts';
import { solid } from '../../fluid.ts';
import type { BlockEntities } from '../../blockEntities.ts';
import { D, OPP, base, same, type Item, type Part } from './box.ts';

const SHOT = /^(wind_charge|firework_rocket|experience_bottle|((spectral|tipped)_)?arrow|snowball|egg|blue_egg|brown_egg|splash_potion|lingering_potion)$/; // ProjectileDispenseBehavior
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
  if (env.cube?.(x, y, z, id)) return less; // SulfurCubeBlockDispenseItemBehavior: блок – серному кубу в клетке
  if (id === 'tnt') { env.spawnTnt?.(x, y, z); return less; } // подожжённый TNT в клетке перед раздатчиком
  if (id === 'water_bucket' || id === 'lava_bucket') { // BucketItem.emptyContents: в воздух, в текучую жидкость; вода — в блок, что берёт воду
    const fluid = id === 'water_bucket' ? 'water' : 'lava', src = `minecraft:${fluid}[level=0]`;
    if (!front || fluidHere && !full) env.place(x, y, z, src); else if (fn === fluid) { /* там уже такой источник — вылилось «в него» */ }
    else if (fluid === 'water' && f!.props.waterlogged === 'false') env.place(x, y, z, front.replace('waterlogged=false', 'waterlogged=true'));
    else if (!solid(front) && !fluidHere) { env.destroy?.(x, y, z); env.place(x, y, z, src); } // canBeReplaced(жидкость): трава, цветы… — destroyBlock(pos, true): ломается с добычей, потом жидкость
    else return drop(); return swap('bucket');
  }
  if (id === 'bucket') { // BucketPickup: источник жидкости — в воздух; блок с водой — без воды
    if (fluidHere && full) { env.place(x, y, z, null); return swap(fn + '_bucket'); } if (f?.props.waterlogged === 'true') { env.place(x, y, z, front!.replace('waterlogged=true', 'waterlogged=false')); return swap('water_bucket'); } return drop();
  }
  if (id === 'shears') return env.harvest?.(x, y, z, id) ? hurt(st, 1) : st; // ShearsDispenseItemBehavior: соты; не вышло — ножницы остаются. ponytail: овец раздатчик пока не стрижёт
  if (id === 'glass_bottle') { if (env.harvest?.(x, y, z, id)) return swap('honey_bottle'); if (fn === 'water' || f?.props.waterlogged === 'true') return swap('potion', { 'minecraft:potion_contents': { potion: 'minecraft:water' } }); return drop(); }
  if (id === 'potion') { if (brewIn(st.components).id !== 'water' || !/^(dirt|coarse_dirt|rooted_dirt)$/.test(fn ?? '')) return drop(); env.place(x, y, z, 'minecraft:mud'); return swap('glass_bottle'); } // вода на землю — грязь
  if (id === 'bone_meal') return env.bonemeal(x, y, z) ? less : st; // не выросло — мука остаётся
  return drop();
}

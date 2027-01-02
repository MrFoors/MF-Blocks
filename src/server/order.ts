// Команды, которым нужен весь мир: /kill, /effect, /tp на сущность, /summon, /setblock, /fill (пакет server/commands, 26.3).
// Клиент разобрал строку и прислал аргументы (client/commands.ts); здесь — кто подошёл и что с ним сделали. Про самого игрока ядро только говорит «он тоже», слова ответа пишет клиент
import { BLOCKS } from '../core/world/gen/states.ts';
import { parse, str } from '../core/world/blocks.ts';
import { Err } from '../core/player/brigadier.ts';
import { point, type BlockIn, type Coords } from '../core/player/coords.ts';
import { select, type Selector, type Who } from '../core/player/select.ts';
import { KIN } from '../core/world/gen/items.ts';
import { MOBS } from '../core/entity/kinds.ts';
import { secTouch, type Ent } from '../core/entity/base.ts';
import type { Mob } from '../core/entity/mob.ts';
import type { Mobs } from '../core/entity/mobs.ts';
import type { Cart, Minecarts } from '../core/entity/minecart.ts';
import { alight } from '../core/entity/vehicle/cartCrew.ts';
import type { Level } from '../core/world/level.ts';

export type Named = { type: string, name?: string };
export type Order = { run: string, args: Record<string, any>, path: string[], /** кто пишет: ноги по игре */ me: Who, /** сколько блоков за раз (max_block_modifications) */ limit: number };
/** done — с кем вышло (кроме игрока), self — игрок среди выбранных, n — сколько блоков, to — куда перенести, turn — поворот и наклон, wrong — ошибка */
export type Done = { run: string, args: Record<string, any>, path: string[], done: Named[], self?: boolean, n?: number, /** на кого смотреть */ id?: number, to?: number[], turn?: number[], dest?: Named, wrong?: [string, string, ...unknown[]] };
export type OrderEnv = { sim: () => Ent[], mobs: Mobs, carts: Minecarts, level: Level, remove: (e: Ent) => void, cart: (type: string, at: number[]) => void, tnt: (at: number[]) => void, bolt: (at: number[]) => void, orb: (at: number[]) => void, diff: () => number, /** блоки сменились */ changed: (keys: string[]) => void };

const typeOf = (e: any): string => e.kind === 'mob' || e.kind === 'minecart' ? e.type : e.kind === 'xp' ? 'experience_orb' : e.kind === 'falling' ? 'falling_block' : e.kind === 'hook' ? 'fishing_bobber' : e.kind === 'arrow' ? e.trident ? 'trident' : /spectral/.test(e.ammo?.id) ? 'spectral_arrow' : 'arrow' : e.kind === 'thrown' ? e.what : e.kind;
const sight = (e: Ent): Who => ({ id: e.id, type: typeOf(e), name: (e as Mob).name, x: e.x, y: e.y, z: e.z, wide: e.wide ? e.wide * 2 : .25, tall: e.tall ?? .25, yaw: (e as Mob).yaw ?? 0, pitch: (e as Mob).pitch ?? 0 });
const T = 'minecraft:', /** дальше мира не бывает */ OUT = 30000000;

/** свойства блока по умолчанию — из данных игры */
function usual(name: string) { const [props, , , def] = BLOCKS[name], out: Record<string, string> = {}; for (let i = props.length - 1, d = def; i >= 0; i--) { const [k, ...v] = props[i]; out[k] = v[d % v.length]; d = Math.floor(d / v.length); } return out; }

export function order(a: Order, w: OrderEnv): Done {
  const out: Done = { run: a.run, args: a.args, path: a.path, done: [] };
  try { carry(a, w, out); } catch (e) { if (!(e instanceof Err)) throw e; out.wrong = [e.key, e.def, ...e.args]; } return out;
}
function carry({ run, args, path, me, limit }: Order, w: OrderEnv, out: Done) {
  /** кто подошёл; никого — ошибка */
  const live = (e: Ent) => !e.removed && !((e as Mob).hp <= 0 && e.kind === 'mob'), find = (s: Selector) => { const by = new Map(w.sim().filter(live).map(e => [e.id, e])), l = select(s, [me, ...[...by.values()].map(sight)], me); if (!l.length) throw s.mobs ? new Err('argument.entity.notfound.entity', 'No entity was found') : new Err('argument.entity.notfound.player', 'No player was found'); return l.map(q => q === me ? null : by.get(q.id)!); };
  const each = (f: (e: Ent) => boolean, s = args.targets as Selector | undefined) => { for (const e of s ? find(s) : [null]) if (!e) out.self = true; else if (f(e)) out.done.push({ type: typeOf(e), name: (e as Mob).name }); };
  const at = (c: Coords) => point(c, [me.x, me.y, me.z], [me.yaw, me.pitch]), cell = (c: Coords) => at(c).map(Math.floor) as [number, number, number], L = w.level, W = L.w;
  switch (run) {
    case 'kill': each(e => { if (e.kind !== 'mob' || MOBS[(e as Mob).type].thing) { w.remove(e); return true; } const m = e as Mob; if (m.type === 'ender_dragon') { w.mobs.remove(m); w.mobs.env.bout?.(m)?.killed(m); return true; } /* EnderDragon.kill: без долгой смерти, но бой выигран */ m.cd = m.last = 0; m.hp = Math.min(m.hp, 1); w.mobs.hurt(m, 1e9, { magic: true, mild: true }); if (m.hp > 0) w.mobs.remove(m); return true; }); break; // ponytail: кто от урона уклонился (иссушитель при рождении, шалкер), — просто исчезает
    case 'fxGive': { const id = args.effect as string, now = /^instant_/.test(id), amp = args.amplifier ?? 0, t = path.includes('infinite') ? 2 ** 30 : args.seconds === undefined ? now || id === 'saturation' ? 1 : 600 : now || id === 'saturation' ? args.seconds : args.seconds * 20;
      each(e => { const m = e as Mob; if (e.kind !== 'mob' || MOBS[m.type].thing) return false; if (now) { w.mobs.jolt(m, id, 1, amp); return true; } if (!w.mobs.takes(m, id)) return false; const had = m.fx?.has(id) ? [m.fx.left(id), m.fx.level(id)].join() : ''; w.mobs.afflict(m, id, t, amp); w.mobs.changed.add(m); return had !== [m.fx!.left(id), m.fx!.level(id)].join(); }); break; }
    case 'fxClear': { const id = args.effect as string | undefined; each(e => { const m = e as Mob, had = e.kind === 'mob' && (id ? !!m.fx?.has(id) : !!m.fx?.list.length); if (had) { m.fx!.clear(id); w.mobs.changed.add(m); } return had; }); break; }
    case 'tp': case 'tpTo': {
      const goal = args.destination ? find(args.destination)[0] : undefined, to = args.location ? at(args.location) : goal ? [goal.x, goal.y, goal.z] : [me.x, me.y, me.z]; if (args.destination) out.dest = goal ? { type: typeOf(goal), name: (goal as Mob).name } : { type: 'player' };
      if (Math.abs(to[0]) > OUT || Math.abs(to[2]) > OUT || Math.abs(to[1]) >= 2e7) throw new Err('commands.teleport.invalidPosition', 'Invalid position for teleport'); out.to = to;
      const r = args.rotation as Coords['v'] | undefined, from = goal ? sight(goal) : me, turn = r ? r.map((q, i) => q.n + (q.rel ? [me.yaw, me.pitch][i] : 0)) : args.destination ? [from.yaw, from.pitch] : undefined; // к кому-то — и смотрит, как он (teleportToEntity)
      if (turn) out.turn = [((turn[0] + 180) % 360 + 360) % 360 - 180, Math.max(-90, Math.min(90, turn[1]))];
      each(e => { const m = e as Mob; if (e.kind === 'mob' && m.aboard !== undefined) { const v = w.sim().find(q => q.id === m.aboard) as Mob | Cart | undefined; if (v?.kind === 'minecart') alight(w.mobs, w.carts, v, m); else if (v) w.mobs.getDown(m, v); } e.x = e.xo = to[0]; e.y = e.yo = to[1]; e.z = e.zo = to[2]; e.vx = e.vy = e.vz = 0; e.onGround = false; if (e.kind === 'mob') { m.fall = 0; m.path = []; if (out.turn) { m.rot = m.head = out.turn[0]; m.pitch = out.turn[1]; } w.mobs.changed.add(m); } secTouch(e); return true; }); break; }
    case 'spectate': { const e = find(args.target)[0]; if (!e) throw new Err('commands.spectate.self', 'Cannot spectate yourself'); if (e.kind !== 'mob' && e.kind !== 'minecart') throw new Err('commands.spectate.cannot_spectate', '%s cannot be spectated', typeOf(e)); out.id = e.id; out.done.push({ type: typeOf(e), name: (e as Mob).name }); break; }
    case 'summon': {
      const type = args.entity as string, p = args.pos ? at(args.pos) : [me.x, me.y, me.z]; if (Math.abs(p[0]) >= OUT || Math.abs(p[2]) >= OUT || Math.abs(p[1]) >= 2e7) throw new Err('commands.summon.invalidPosition', 'Invalid position for summon');
      if (KIN[type] === 'monster' && !w.diff()) throw new Err('commands.summon.failed.peaceful', 'Monsters cannot be summoned in Peaceful difficulty');
      if (MOBS[type]) { if (MOBS[type].thing) w.mobs.spawn(type, p[0], p[1], p[2], 0); else w.mobs.hatch(type, p, 0, true); } else if (type === 'tnt') w.tnt(p); else if (type === 'lightning_bolt') w.bolt(p); else if (type === 'experience_orb') w.orb(p); else w.cart(type, p); out.done.push({ type }); break; }
    case 'setblock': case 'fill': {
      const f = cell(args.from ?? args.pos), g = args.to ? cell(args.to) : f, lo = f.map((v, i) => Math.min(v, g[i])), hi = f.map((v, i) => Math.max(v, g[i])), area = [0, 1, 2].reduce((n, i) => n * (hi[i] - lo[i] + 1), 1);
      if (lo[1] < W.min || hi[1] > W.max || Math.max(-lo[0], -lo[2], hi[0], hi[2]) >= OUT) throw new Err('argument.pos.outofworld', 'That position is out of this world!');
      for (let x = lo[0] >> 6; x <= hi[0] >> 6; x += (hi[0] >> 6) - (lo[0] >> 6) || 1) for (let z = lo[2] >> 6; z <= hi[2] >> 6; z += (hi[2] >> 6) - (lo[2] >> 6) || 1) if (W.endless && !W.chunks.has((x + 32768) * 65536 + z + 32768)) throw new Err('argument.pos.unloaded', 'That position is not loaded');
      if (run === 'fill' && area > limit) throw new Err('commands.fill.toobig', 'Too many blocks in the specified area (maximum %s, specified %s)', limit, area);
      const has = (w: string) => path.includes(w), b = args.block as BlockIn, full = /^(cave_|void_)?air$/.test(b.name) ? 0 : L.id(str(b.name, { ...usual(b.name), ...b.props })), strict = has('strict'), only = args.filter as BlockIn | undefined, air = (s: number) => L.isAir(s);
      const fits = (s: number) => { if (!only) return true; const q = parse(W.pal[s] || T + 'air'); return q.name === only.name && Object.entries(only.props).every(([k, v]) => q.props[k] === v); };
      const put: [number, number, number, number][] = [], broke = new Set<string>(); let kept = 0;
      for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) { // порядок — BlockPos.betweenClosed: x, y, z
        const s = W.idAt(x, y, z); if (!fits(s) || has('keep') && !air(s)) continue; if (has('destroy') && L.destroyBlock(x, y, z)) broke.add(x + ',' + y + ',' + z);
        const rim = x === lo[0] || x === hi[0] || y === lo[1] || y === hi[1] || z === lo[2] || z === hi[2]; if (has('outline') && !rim) continue; if (has('destroy') && air(full) && air(W.idAt(x, y, z))) { kept++; continue; } put.push([x, y, z, has('hollow') && !rim ? 0 : full]);
      }
      const same = put.filter(([x, y, z, s]) => broke.has(x + ',' + y + ',' + z) && W.idAt(x, y, z) === s).length; out.n = L.fill(put, strict) + kept + same; w.changed([...new Set([...broke, ...put.map(p => p.slice(0, 3).join())])]);
      if (!out.n) throw run === 'fill' ? new Err('commands.fill.failed', 'No blocks were filled') : new Err('commands.setblock.failed', 'Could not set the block'); break; }
  }
}
